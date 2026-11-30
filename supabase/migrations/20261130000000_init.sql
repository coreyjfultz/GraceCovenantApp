-- Grace Covenant church app — database schema
-- Apply with:  supabase db push   (or paste into the Supabase SQL editor)
--
-- Roles:   member  – an approved church member
--          admin   – manages sermons, events, volunteers, groups, resources and members
--          pastor  – everything an admin can do, plus reads every prayer request
-- New accounts start unapproved; an admin approves them. The very first account
-- created becomes the pastor automatically so the church can bootstrap itself.


-- ───────────────────────────── profiles ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role text not null default 'member' check (role in ('member', 'admin', 'pastor')),
  approved boolean not null default false,
  avatar_url text,
  created_at timestamptz not null default now()
);

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved from profiles where id = auth.uid()), false);
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved and role in ('admin', 'pastor') from profiles where id = auth.uid()), false);
$$;
create or replace function public.is_pastor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved and role = 'pastor' from profiles where id = auth.uid()), false);
$$;

-- Create a profile for every new sign-up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  insert into profiles (id, full_name, email, role, approved)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    case when first_user then 'pastor' else 'member' end,
    first_user
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Members may edit their own name/phone, but only admins change roles or approval,
-- and only the pastor can grant or remove the pastor role.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- service role / SQL editor
  if (new.role is distinct from old.role or new.approved is distinct from old.approved) and not is_admin() then
    raise exception 'Only church administrators can change roles or approval';
  end if;
  if (new.role = 'pastor' or old.role = 'pastor') and new.role is distinct from old.role and not is_pastor() then
    raise exception 'Only the pastor can grant or remove the pastor role';
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'id and email cannot be changed here';
  end if;
  return new;
end $$;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

alter table public.profiles enable row level security;
create policy "see own profile" on public.profiles for select using (id = auth.uid());
create policy "approved members see the directory" on public.profiles for select using (is_approved() and (approved or is_admin()));
create policy "edit own profile" on public.profiles for update using (id = auth.uid());
create policy "admins edit profiles" on public.profiles for update using (is_admin());

-- ───────────────────────────── sermons ─────────────────────────────
create table public.sermons (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  preacher text not null,
  preached_on date not null,
  series text,
  scripture text,
  description text,
  audio_url text,
  video_url text,
  notes text,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index on public.sermons (preached_on desc);
alter table public.sermons enable row level security;
-- Sermons are public so visitors can listen without an account.
create policy "anyone can read sermons" on public.sermons for select using (true);
create policy "admins manage sermons" on public.sermons for all using (is_admin()) with check (is_admin());

-- ───────────────────────────── events ─────────────────────────────
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  location text,
  category text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  signup_enabled boolean not null default false,
  capacity int check (capacity is null or capacity > 0),
  signup_count int not null default 0,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index on public.events (starts_at);
alter table public.events enable row level security;
create policy "anyone can read events" on public.events for select using (true);
create policy "admins manage events" on public.events for all using (is_admin()) with check (is_admin());

create table public.event_signups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  guests int not null default 0 check (guests between 0 and 20),
  note text,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
alter table public.event_signups enable row level security;
create policy "see own sign-ups" on public.event_signups for select using (user_id = auth.uid() or is_admin());
create policy "sign myself up" on public.event_signups for insert with check (user_id = auth.uid() and is_approved());
create policy "change my sign-up" on public.event_signups for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "cancel my sign-up" on public.event_signups for delete using (user_id = auth.uid() or is_admin());

-- Keep events.signup_count (people incl. guests) current and enforce capacity.
create or replace function public.event_signup_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev uuid := coalesce(new.event_id, old.event_id);
declare total int; cap int; enabled boolean;
begin
  select coalesce(sum(1 + guests), 0) into total from event_signups where event_id = ev;
  select capacity, signup_enabled into cap, enabled from events where id = ev;
  if tg_op <> 'DELETE' and not enabled then raise exception 'Sign-ups are not open for this event'; end if;
  if tg_op <> 'DELETE' and cap is not null and total > cap then raise exception 'Sorry, this event is full'; end if;
  update events set signup_count = total where id = ev;
  return null;
end $$;
create trigger event_signup_count after insert or update or delete on public.event_signups
  for each row execute function public.event_signup_count();

-- ───────────────────────────── volunteering ─────────────────────────────
create table public.volunteer_opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  ministry text,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  slots int not null default 1 check (slots > 0),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.volunteer_opportunities enable row level security;
create policy "members see opportunities" on public.volunteer_opportunities for select using (is_approved());
create policy "admins manage opportunities" on public.volunteer_opportunities for all using (is_admin()) with check (is_admin());

create table public.volunteer_signups (
  opportunity_id uuid not null references public.volunteer_opportunities on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (opportunity_id, user_id)
);
alter table public.volunteer_signups enable row level security;
create policy "members see who is serving" on public.volunteer_signups for select using (is_approved());
create policy "withdraw" on public.volunteer_signups for delete using (user_id = auth.uid() or is_admin());

-- Sign up through this function so two people can't take the last spot at once.
create or replace function public.volunteer_for(opportunity uuid) returns void
language plpgsql security definer set search_path = public as $$
declare taken int; cap int;
begin
  if not is_approved() then raise exception 'Members only'; end if;
  select slots into cap from volunteer_opportunities where id = opportunity for update;
  if cap is null then raise exception 'Opportunity not found'; end if;
  select count(*) into taken from volunteer_signups where opportunity_id = opportunity;
  if taken >= cap then raise exception 'This spot is already full'; end if;
  insert into volunteer_signups (opportunity_id, user_id) values (opportunity, auth.uid()) on conflict do nothing;
end $$;

-- ───────────────────────────── prayer ─────────────────────────────
create table public.prayer_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(body) between 3 and 2000),
  visibility text not null default 'public' check (visibility in ('public', 'pastor')),
  is_anonymous boolean not null default false,
  status text not null default 'open' check (status in ('open', 'answered')),
  answer_note text,
  hidden boolean not null default false,
  prayed_count int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.prayer_requests (created_at desc);
alter table public.prayer_requests enable row level security;
-- The base table is visible only to its author and the pastor. Members read the
-- church prayer list through the prayer_list view, which hides who posted anonymously.
create policy "author and pastor read" on public.prayer_requests for select using (user_id = auth.uid() or is_pastor());
create policy "members submit" on public.prayer_requests for insert with check (user_id = auth.uid() and is_approved());
create policy "author, pastor and admins update" on public.prayer_requests for update using (user_id = auth.uid() or is_pastor() or is_admin());
create policy "author and pastor delete" on public.prayer_requests for delete using (user_id = auth.uid() or is_pastor());

create table public.prayer_prayed (
  request_id uuid not null references public.prayer_requests on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (request_id, user_id)
);
alter table public.prayer_prayed enable row level security;
create policy "see my own" on public.prayer_prayed for select using (user_id = auth.uid());

create or replace view public.prayer_list as
  select r.id, r.user_id = auth.uid() as is_mine,
         case when r.is_anonymous then null else p.full_name end as author_name,
         null::uuid as user_id, r.body, r.visibility, r.is_anonymous, r.status, r.answer_note,
         r.hidden, r.prayed_count, r.created_at,
         exists (select 1 from prayer_prayed x where x.request_id = r.id and x.user_id = auth.uid()) as i_prayed
  from prayer_requests r join profiles p on p.id = r.user_id
  where r.visibility = 'public' and not r.hidden and is_approved();
-- The view runs with its owner's rights (to see past the base-table policy) and does its own filtering above.
grant select on public.prayer_list to authenticated;
revoke select on public.prayer_list from anon;

create or replace function public.pray_for(request uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_approved() then raise exception 'Members only'; end if;
  if not exists (select 1 from prayer_requests where id = request and (visibility = 'public' or is_pastor())) then
    raise exception 'Request not found';
  end if;
  insert into prayer_prayed (request_id, user_id) values (request, auth.uid()) on conflict do nothing;
  if found then update prayer_requests set prayed_count = prayed_count + 1 where id = request; end if;
end $$;

-- ───────────────────────────── chat ─────────────────────────────
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  name text not null default '',
  description text,
  is_public boolean not null default false,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create table public.conversation_members (
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index on public.conversation_members (user_id);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.messages (conversation_id, created_at desc);

create or replace function public.is_member_of(conversation uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members where conversation_id = conversation and user_id = auth.uid());
$$;

alter table public.conversations enable row level security;
create policy "members see their conversations and open groups" on public.conversations for select
  using (is_approved() and (is_member_of(id) or (kind = 'group' and (is_public or is_admin()))));
create policy "admins edit groups" on public.conversations for update using (is_admin() and kind = 'group');
create policy "admins delete groups" on public.conversations for delete using (is_admin() and kind = 'group');

alter table public.conversation_members enable row level security;
create policy "see fellow members" on public.conversation_members for select using (is_member_of(conversation_id) or is_admin());
create policy "admins add people to groups" on public.conversation_members for insert
  with check (is_admin() and exists (select 1 from conversations c where c.id = conversation_id and c.kind = 'group'));
create policy "admins update membership" on public.conversation_members for update using (is_admin());
create policy "leave, or admins remove" on public.conversation_members for delete using (user_id = auth.uid() or is_admin());

alter table public.messages enable row level security;
create policy "read messages in my conversations" on public.messages for select using (is_approved() and is_member_of(conversation_id));
create policy "send to my conversations" on public.messages for insert
  with check (sender_id = auth.uid() and is_approved() and is_member_of(conversation_id));
create policy "delete my own messages" on public.messages for delete using (sender_id = auth.uid() or is_admin());

create or replace function public.start_direct_conversation(other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not is_approved() then raise exception 'Members only'; end if;
  if other = auth.uid() then raise exception 'Choose someone else'; end if;
  if not exists (select 1 from profiles where id = other and approved) then raise exception 'Member not found'; end if;
  select c.id into cid from conversations c
    where c.kind = 'direct'
      and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = auth.uid())
      and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = other)
    limit 1;
  if cid is null then
    insert into conversations (kind) values ('direct') returning id into cid;
    insert into conversation_members (conversation_id, user_id) values (cid, auth.uid()), (cid, other);
  end if;
  return cid;
end $$;

create or replace function public.create_group(group_name text, group_description text, public_group boolean, member_ids uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not is_admin() then raise exception 'Only administrators can create groups'; end if;
  insert into conversations (kind, name, description, is_public) values ('group', group_name, group_description, public_group) returning id into cid;
  insert into conversation_members (conversation_id, user_id)
    select cid, u from unnest(array_append(coalesce(member_ids, '{}'), auth.uid())) u
    where exists (select 1 from profiles where id = u and approved)
    on conflict do nothing;
  return cid;
end $$;

create or replace function public.join_group(conversation uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_approved() then raise exception 'Members only'; end if;
  if not exists (select 1 from conversations where id = conversation and kind = 'group' and (is_public or is_admin())) then
    raise exception 'This group is invite-only';
  end if;
  insert into conversation_members (conversation_id, user_id) values (conversation, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.mark_conversation_read(conversation uuid) returns void
language sql security definer set search_path = public as $$
  update conversation_members set last_read_at = now() where conversation_id = conversation and user_id = auth.uid();
$$;

-- Conversation list with last message and unread count, for the Connect tab.
create or replace function public.my_conversations()
returns table (id uuid, kind text, name text, description text, is_public boolean, member_count int, is_member boolean, last_message jsonb, unread int)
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
       where x.conversation_id = c.id order by x.created_at desc limit 1),
    (select count(*)::int from messages x where x.conversation_id = c.id and x.created_at > me.last_read_at and x.sender_id <> auth.uid())
  from conversations c
  join conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  where is_approved()
  order by (select max(x.created_at) from messages x where x.conversation_id = c.id) desc nulls last;
$$;

create or replace function public.joinable_groups()
returns table (id uuid, kind text, name text, description text, is_public boolean, member_count int, is_member boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.name, c.description, c.is_public,
    (select count(*)::int from conversation_members m where m.conversation_id = c.id), false
  from conversations c
  where is_approved() and c.kind = 'group' and (c.is_public or is_admin()) and not is_member_of(c.id)
  order by c.name;
$$;

-- Live chat
alter publication supabase_realtime add table public.messages;

-- ───────────────────────────── resources, daily verse, push ─────────────────────────────
create table public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  url text not null,
  category text not null default 'General',
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.resources enable row level security;
create policy "anyone can read resources" on public.resources for select using (true);
create policy "admins manage resources" on public.resources for all using (is_admin()) with check (is_admin());

-- Optional: an admin can choose the verse for a particular day; otherwise the
-- built-in rotation is used. The daily-verse function records what it sent here.
create table public.daily_verses (
  day date primary key,
  reference text not null,
  text text not null,
  sent_at timestamptz
);
alter table public.daily_verses enable row level security;
create policy "anyone can read daily verses" on public.daily_verses for select using (true);
create policy "admins choose daily verses" on public.daily_verses for all using (is_admin()) with check (is_admin());

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
create policy "manage my devices" on public.push_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Sermon audio uploads (public bucket; only admins upload).
insert into storage.buckets (id, name, public) values ('sermons', 'sermons', true) on conflict do nothing;
create policy "admins upload sermons" on storage.objects for insert with check (bucket_id = 'sermons' and public.is_admin());
create policy "admins update sermons" on storage.objects for update using (bucket_id = 'sermons' and public.is_admin());
create policy "admins delete sermons" on storage.objects for delete using (bucket_id = 'sermons' and public.is_admin());
