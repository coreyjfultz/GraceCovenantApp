-- Tasks for the pastor and admins, and reminders for serving dates and events.
--
-- Reminders: whoever makes a serving date or an event chooses one or several ("7 days before",
-- "3 days before", "1 day before", "2 hours before"), and the time of day the "days before" ones
-- go out. The server sends them (supabase/functions/reminders, every ten minutes), so they reach
-- a phone even if the app hasn't been opened. docs/SERVING.md, docs/TASKS.md.
--
-- Tasks: a pastor's or admin's own things to do, in lists (Church, Sermon, Home…). They can give
-- one to a member, who sees it, is told about it, and checks it off.

-- ───────────────────────────── reminders ─────────────────────────────
-- '7d': 7 days before (at remind_time), '0d': on the day, '2h': 2 hours before.
create or replace function public.valid_reminders(r text[]) returns boolean
language sql immutable as $$
  select coalesce(array_length(r, 1), 0) <= 8 and array_position(r, null) is null
    and not exists (select 1 from unnest(r) x where x !~ '^([0-9]{1,2}d|[1-9][0-9]?h)$');
$$;

-- When a reminder goes out. Days are the church's days: "1 day before, 7 PM" is 7 PM there.
create or replace function public.reminder_at(starts timestamptz, reminder text, at_time text, tz text) returns timestamptz
language sql stable as $$
  select case when right(reminder, 1) = 'h'
    then starts - make_interval(hours => left(reminder, -1)::int)
    else ((starts at time zone tz)::date - left(reminder, -1)::int + at_time::time) at time zone tz end;
$$;

-- Serving keeps what the app did before (7 PM the evening before) unless it is changed.
alter table public.volunteer_opportunities
  add column if not exists reminders text[] not null default '{1d}' check (valid_reminders(reminders)),
  add column if not exists remind_time text not null default '19:00' check (remind_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
-- Events had none: those already on the calendar still don't.
alter table public.events
  add column if not exists reminders text[] not null default '{}' check (valid_reminders(reminders)),
  add column if not exists remind_time text not null default '19:00' check (remind_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- ───────────────────────────── tasks ─────────────────────────────
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  notes text not null default '' check (char_length(notes) <= 5000),
  list text not null default 'Church' check (char_length(list) between 1 and 60),
  due date,
  reminders text[] not null default '{0d}' check (valid_reminders(reminders)),
  remind_time text not null default '08:00' check (remind_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  created_by uuid not null default auth.uid() references public.profiles on delete cascade,
  assigned_to uuid references public.profiles on delete set null,  -- null: the person who made it
  done_at timestamptz,
  last_done_at timestamptz,                                        -- a repeating task: when it was last done
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_created_by on public.tasks (created_by);
create index if not exists tasks_assigned_to on public.tasks (assigned_to);
create index if not exists tasks_due on public.tasks (due) where done_at is null;

create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.created_by := old.created_by; end if;
  if new.assigned_to = new.created_by then new.assigned_to := null; end if;
  if new.assigned_to is not null and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (select 1 from profiles where id = new.assigned_to and approved and role <> 'guest') then
    raise exception 'Tasks can only be given to approved members';
  end if;
  if new.due is null then new.repeat := 'none'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_task on public.tasks;
create trigger guard_task before insert or update on public.tasks for each row execute function public.guard_task();

alter table public.tasks enable row level security;
-- Private: only who made it and who it was given to, not the other admins.
drop policy if exists "see my tasks" on public.tasks;
create policy "see my tasks" on public.tasks for select using (public.is_approved() and (created_by = auth.uid() or assigned_to = auth.uid()));
drop policy if exists "admins make tasks" on public.tasks;
create policy "admins make tasks" on public.tasks for insert with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "admins change their tasks" on public.tasks;
create policy "admins change their tasks" on public.tasks for update
  using (public.is_admin() and created_by = auth.uid()) with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "delete my tasks" on public.tasks;
create policy "delete my tasks" on public.tasks for delete using (created_by = auth.uid());

-- Check a task off, or put it back. Whoever it was given to can do only this. A repeating task
-- moves to its next day instead. "today" is the day where the person is.
create or replace function public.task_done(task uuid, done boolean, today date default current_date) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks; step interval; next date; n int := 0;
begin
  select * into t from tasks where id = task and is_approved() and (created_by = auth.uid() or assigned_to = auth.uid()) for update;
  if not found then raise exception 'This task isn’t here any more'; end if;
  if done and t.repeat <> 'none' and t.due is not null then
    step := case t.repeat when 'daily' then interval '1 day' when 'weekly' then interval '1 week' else interval '1 month' end;
    today := least(greatest(today, current_date - 1), current_date + 1);
    -- The first date after today (a month after January 31 is the last day of February).
    loop
      n := n + 1;
      next := (t.due + step * n)::date;
      exit when next > today or n > 4000;
    end loop;
    update tasks set due = next, last_done_at = now() where id = task;
  else
    update tasks set done_at = case when done then coalesce(done_at, now()) end where id = task;
  end if;
end $$;
revoke all on function public.task_done(uuid, boolean, date) from public, anon;
grant execute on function public.task_done(uuid, boolean, date) to authenticated;

-- ───────────────────────────── sending them ─────────────────────────────
-- What has been sent, so nothing goes out twice. A date that moves is reminded about again.
create table if not exists public.reminder_sends (
  kind text not null,
  ref uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  remind_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (kind, ref, user_id, remind_at)
);
alter table public.reminder_sends enable row level security;  -- the server only

-- The reminders due now, each given out once. One missed by more than three hours (the server was
-- off) is left out: a late "tomorrow" is worse than none. Nor is anyone reminded of what was
-- already past when they signed up.
create or replace function public.take_due_reminders(tz text, moment timestamptz default now())
returns table (user_id uuid, kind text, ref uuid, title text, starts_at timestamptz, days int, location text, status text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  delete from reminder_sends s where s.sent_at < moment - interval '1 year';
  return query
  with things as (
    select 'serving'::text as kind, o.id as ref, s.user_id, o.title, o.starts_at, o.location, s.status, o.remind_time, s.created_at as since, unnest(o.reminders) as reminder
      from volunteer_signups s join volunteer_opportunities o on o.id = s.opportunity_id
      where s.status <> 'declined' and o.starts_at between moment and moment + interval '101 days'
    union all
    select 'event', e.id, s.user_id, e.title, e.starts_at, e.location, 'confirmed', e.remind_time, s.created_at, unnest(e.reminders)
      from event_signups s join events e on e.id = s.event_id
      where e.starts_at between moment and moment + interval '101 days'
    union all
    -- A task is due by the end of its day.
    select 'task', t.id, coalesce(t.assigned_to, t.created_by), t.title, (t.due + time '23:59') at time zone tz, null, 'confirmed', t.remind_time, t.updated_at, unnest(t.reminders)
      from tasks t
      where t.done_at is null and t.due between (moment at time zone tz)::date and (moment at time zone tz)::date + 101
  ), due as (
    select x.*, reminder_at(x.starts_at, x.reminder, x.remind_time, tz) as at from things x
  ), taken as (
    insert into reminder_sends (kind, ref, user_id, remind_at)
      select distinct d.kind, d.ref, d.user_id, d.at from due d join profiles p on p.id = d.user_id and p.approved and p.role <> 'guest'
      where d.at <= moment and d.at > moment - interval '3 hours' and d.at < d.starts_at and d.at > d.since
      on conflict do nothing
      returning kind, ref, user_id, remind_at
  )
  select distinct k.user_id, k.kind, k.ref, d.title, d.starts_at, (d.starts_at at time zone tz)::date - (moment at time zone tz)::date, d.location, d.status
    from taken k join due d on d.kind = k.kind and d.ref = k.ref and d.user_id = k.user_id and d.at = k.remind_at;
end $$;
revoke all on function public.take_due_reminders(text, timestamptz) from public, anon, authenticated;
grant execute on function public.take_due_reminders(text, timestamptz) to service_role;

-- ───────────────────────────── whose phone it is ─────────────────────────────
-- A phone belongs to whoever signed in on it last. (Before, a phone that changed hands kept
-- getting the first person's notifications.)
create or replace function public.register_push_token(device_token text, device_platform text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into push_tokens (token, user_id, platform, updated_at) values (device_token, auth.uid(), device_platform, now())
    on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end $$;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
