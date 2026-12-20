-- The church directory of families, and attendance (docs/DIRECTORY.md).
--
-- Families: each household with its head, wife (or husband), children and anyone else living
-- there, with addresses, phone numbers and birthdays. People don't need the app to be in it; an
-- entry can be linked to someone's app account.
--
-- Attendance: who was at each service, by the people in the directory, with a count of visitors.
--
-- Both are kept by the pastor and administrators, and by members given a role that allows it
-- ('directory' to keep the families, 'attendance' to take attendance, which also shows the
-- names). Other members and guests see none of it. The pastor's prayer notes on a family stay in
-- his private Pastor's Desk; only the family's facts are here.

-- ── The jobs a role can allow: two more ──────────────────────────────────────────────────────
--   directory   the church directory of families: add and change families
--   attendance  take attendance at services, and see the attendance records
create or replace function public.valid_permissions(p text[]) returns boolean
language sql immutable as $$
  select p <@ array['sermons', 'events', 'serving', 'resources', 'livestream', 'directory', 'attendance']::text[];
$$;

create or replace function public.my_permissions() returns text[]
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then array['sermons', 'events', 'serving', 'resources', 'livestream', 'directory', 'attendance']::text[]
    when not public.is_approved() then '{}'::text[]
    else coalesce((select array_agg(distinct p order by p) from member_roles mr join custom_roles r on r.id = mr.role_id,
                   unnest(r.permissions) p where mr.user_id = auth.uid()), '{}'::text[])
  end;
$$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ── Families ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  -- "The Reed family", or "Margaret Ellis" for someone living alone.
  name text not null check (char_length(btrim(name)) between 1 and 120),
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  -- Seen by everyone who keeps the directory (not the pastor's private prayer notes).
  notes text not null default '',
  -- Moved away: kept, but off the lists.
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  first_name text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name text not null default '',
  -- Their place in the household.
  relation text not null default 'other' check (relation in ('head', 'wife', 'husband', 'son', 'daughter', 'child', 'other')),
  -- In the church: a member, a regular attender who isn't a member, or a visitor.
  status text not null default 'member' check (status in ('member', 'attender', 'visitor')),
  birth_date date,
  phone text not null default '',
  email text not null default '',
  -- Their app account, if they have one.
  member_id uuid references public.profiles on delete set null,
  -- Moved out, or died: kept with the family's history, but off the attendance list.
  archived boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists household_members_household on public.household_members (household_id);

drop trigger if exists households_touch on public.households;
create trigger households_touch before update on public.households for each row execute function public.touch_updated_at();
drop trigger if exists household_members_touch on public.household_members;
create trigger household_members_touch before update on public.household_members for each row execute function public.touch_updated_at();

alter table public.households enable row level security;
alter table public.household_members enable row level security;

drop policy if exists "directory keepers and attendance takers read families" on public.households;
create policy "directory keepers and attendance takers read families" on public.households
  for select using (public.can('directory') or public.can('attendance'));
drop policy if exists "directory keepers change families" on public.households;
create policy "directory keepers change families" on public.households
  for all using (public.can('directory')) with check (public.can('directory'));

drop policy if exists "directory keepers and attendance takers read people" on public.household_members;
create policy "directory keepers and attendance takers read people" on public.household_members
  for select using (public.can('directory') or public.can('attendance'));
drop policy if exists "directory keepers change people" on public.household_members;
create policy "directory keepers change people" on public.household_members
  for all using (public.can('directory')) with check (public.can('directory'));

-- Someone at the door adds a visiting family while taking attendance.
drop policy if exists "attendance takers add visiting families" on public.households;
create policy "attendance takers add visiting families" on public.households
  for insert with check (public.can('attendance'));
drop policy if exists "attendance takers add visitors" on public.household_members;
create policy "attendance takers add visitors" on public.household_members
  for insert with check (public.can('attendance') and status = 'visitor');

-- ── Attendance ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.attendance_services (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  kind text not null check (kind in ('lords-day-am', 'lords-day-pm', 'prayer', 'other')),
  -- For 'other': "Christmas Eve", "Members' meeting".
  title text not null default '',
  -- Visitors not in the directory: how many, and any names given.
  visitors int not null default 0 check (visitors >= 0),
  visitor_names text not null default '',
  -- The number in the room, if someone counted heads.
  headcount int check (headcount is null or headcount >= 0),
  notes text not null default '',
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (date, kind, title)
);
create index if not exists attendance_services_date on public.attendance_services (date desc);

create table if not exists public.attendance_marks (
  service_id uuid not null references public.attendance_services on delete cascade,
  person_id uuid not null references public.household_members on delete cascade,
  marked_at timestamptz not null default now(),
  primary key (service_id, person_id)
);
create index if not exists attendance_marks_person on public.attendance_marks (person_id);

drop trigger if exists attendance_services_touch on public.attendance_services;
create trigger attendance_services_touch before update on public.attendance_services for each row execute function public.touch_updated_at();

alter table public.attendance_services enable row level security;
alter table public.attendance_marks enable row level security;

drop policy if exists "attendance takers keep services" on public.attendance_services;
create policy "attendance takers keep services" on public.attendance_services
  for all using (public.can('attendance')) with check (public.can('attendance'));
drop policy if exists "attendance takers mark people" on public.attendance_marks;
create policy "attendance takers mark people" on public.attendance_marks
  for all using (public.can('attendance')) with check (public.can('attendance'));
