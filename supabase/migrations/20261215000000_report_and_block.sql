-- Reporting a message and blocking a member. Apps where people post things others see must let
-- them report offensive content and block abusive users (App Store guideline 1.2), and the
-- church's terms of use promise both.
--
-- Blocking someone hides what they write from you (in every chat, and in the chat list), and
-- neither of you can write to the other in a private chat. In a group you both stay members;
-- the group just doesn't show you their messages.
--
-- A report goes to the pastor and administrators (a notification, and a line on More while it's
-- open). It keeps a copy of the message, so deleting the message doesn't lose what was said.

-- ───────────────────────────── blocks ─────────────────────────────
create table public.user_blocks (
  blocker_id uuid not null default auth.uid() references public.profiles on delete cascade,
  blocked_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
create policy "see whom I've blocked" on public.user_blocks for select using (blocker_id = auth.uid());
create policy "block someone" on public.user_blocks for insert with check (blocker_id = auth.uid() and is_approved());
create policy "unblock someone" on public.user_blocks for delete using (blocker_id = auth.uid());

-- Whether I've blocked this person.
create or replace function public.i_blocked(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_blocks where blocker_id = auth.uid() and blocked_id = other);
$$;

-- What someone you've blocked writes is hidden from you.
drop policy if exists "read messages in my conversations" on public.messages;
create policy "read messages in my conversations" on public.messages for select
  using (is_approved() and is_member_of(conversation_id) and not i_blocked(sender_id));

-- No writing in a private chat when either person has blocked the other.
create or replace function public.check_not_blocked() returns trigger
language plpgsql security definer set search_path = public as $$
declare other uuid;
begin
  select m.user_id into other from conversations c join conversation_members m on m.conversation_id = c.id
    where c.id = new.conversation_id and c.kind = 'direct' and m.user_id <> new.sender_id limit 1;
  if other is null then return new; end if;
  if exists (select 1 from user_blocks where blocker_id = new.sender_id and blocked_id = other) then
    raise exception 'You’ve blocked this member. Unblock them to send a message.';
  end if;
  if exists (select 1 from user_blocks where blocker_id = other and blocked_id = new.sender_id) then
    raise exception 'You can’t send messages to this member.';
  end if;
  return new;
end $$;
drop trigger if exists messages_not_blocked on public.messages;
create trigger messages_not_blocked before insert on public.messages for each row execute function public.check_not_blocked();

-- The chat list: leave out blocked people's messages (the last message and the unread count),
-- and give a private chat's other person, so the chat can offer to block them.
drop function if exists public.my_conversations();
create function public.my_conversations()
returns table (id uuid, kind text, name text, description text, is_public boolean, member_count int, is_member boolean, last_message jsonb, unread int, other_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind,
    case when c.kind = 'direct' then coalesce((select p.full_name from conversation_members m join profiles p on p.id = m.user_id
                                               where m.conversation_id = c.id and m.user_id <> auth.uid() limit 1), 'Conversation')
         else c.name end,
    c.description, c.is_public,
    (select count(*)::int from conversation_members m where m.conversation_id = c.id),
    true,
    (select jsonb_build_object('body', x.body, 'created_at', x.created_at, 'sender_name', p.full_name)
       from messages x join profiles p on p.id = x.sender_id
       where x.conversation_id = c.id and not i_blocked(x.sender_id) order by x.created_at desc limit 1),
    (select count(*)::int from messages x where x.conversation_id = c.id and x.created_at > me.last_read_at
       and x.sender_id <> auth.uid() and not i_blocked(x.sender_id)),
    case when c.kind = 'direct' then (select m.user_id from conversation_members m where m.conversation_id = c.id and m.user_id <> auth.uid() limit 1) end
  from conversations c
  join conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  where is_approved()
  order by (select max(x.created_at) from messages x where x.conversation_id = c.id and not i_blocked(x.sender_id)) desc nulls last;
$$;

-- ───────────────────────────── reports ─────────────────────────────
create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles on delete set null,
  message_id uuid references public.messages on delete set null,
  conversation_id uuid references public.conversations on delete set null,
  reported_user_id uuid references public.profiles on delete set null,
  body text not null, -- the message as it was when reported
  sent_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles on delete set null,
  outcome text check (outcome in ('removed', 'dismissed'))
);
create index on public.message_reports (created_at desc) where resolved_at is null;
alter table public.message_reports enable row level security;
-- Made only through report_message (below). The pastor and administrators read and settle them.
create policy "admins read reports" on public.message_reports for select using (is_admin());
-- Settled through settle_report (below).

create or replace function public.report_message(message uuid, why text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m messages; rid uuid;
begin
  if not is_approved() then raise exception 'Members only'; end if;
  select * into m from messages where id = message;
  if m.id is null or not is_member_of(m.conversation_id) then raise exception 'Message not found'; end if;
  if m.sender_id = auth.uid() then raise exception 'That’s your own message.'; end if;
  -- One open report per person per message.
  select id into rid from message_reports where message_id = message and reporter_id = auth.uid() and resolved_at is null;
  if rid is not null then return rid; end if;
  insert into message_reports (reporter_id, message_id, conversation_id, reported_user_id, body, sent_at, reason)
    values (auth.uid(), m.id, m.conversation_id, m.sender_id, m.body, m.created_at, nullif(trim(why), ''))
    returning id into rid;
  return rid;
end $$;

-- The open reports, with names, for the pastor and administrators.
create or replace function public.open_reports()
returns table (id uuid, message_id uuid, conversation_id uuid, conversation_name text, reported_user_id uuid, reported_name text,
               reporter_name text, body text, sent_at timestamptz, reason text, created_at timestamptz, message_exists boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.message_id, r.conversation_id,
    case when c.kind = 'group' then c.name when c.id is not null then 'Private chat' else 'Deleted chat' end,
    r.reported_user_id, coalesce(u.full_name, 'Former member'), coalesce(rep.full_name, 'Former member'),
    r.body, r.sent_at, r.reason, r.created_at, r.message_id is not null
  from message_reports r
  left join conversations c on c.id = r.conversation_id
  left join profiles u on u.id = r.reported_user_id
  left join profiles rep on rep.id = r.reporter_id
  where is_admin() and r.resolved_at is null
  order by r.created_at;
$$;

-- Settle a report: remove the message (from a private chat too, which administrators can't
-- otherwise see) or leave it. Every open report on the same message is settled with it.
create or replace function public.settle_report(report uuid, remove boolean) returns void
language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if not is_admin() then raise exception 'Only the pastor and administrators can do this'; end if;
  select message_id into mid from message_reports where id = report;
  update message_reports set resolved_at = now(), resolved_by = auth.uid(), outcome = case when remove then 'removed' else 'dismissed' end
    where resolved_at is null and (id = report or (mid is not null and message_id = mid));
  if remove and mid is not null then delete from messages where id = mid; end if;
end $$;
