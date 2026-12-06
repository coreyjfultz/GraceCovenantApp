-- Serving schedules and supply needs.
--
-- Serving: admins (and the pastor) post needs, once or repeating ("Nursery, every Sunday"), and
-- either members sign up or an admin puts people on the schedule. Someone put on is "asked"
-- until they confirm or say they can't make it; everyone sees their own schedule. People without
-- an app account can be written in by name.
--
-- Supplies: things the church needs given (paper towels, coffee, communion cups). Members say
-- what they'll bring; admins mark it received.

-- ───────────────────────────── serving ─────────────────────────────
alter table public.volunteer_opportunities
  add column if not exists location text,
  add column if not exists series_id uuid,                            -- the same need, repeating
  add column if not exists others text[] not null default '{}';       -- names without an app account
create index if not exists volunteer_opportunities_starts on public.volunteer_opportunities (starts_at);
create index if not exists volunteer_opportunities_series on public.volunteer_opportunities (series_id, starts_at);

alter table public.volunteer_signups
  add column if not exists status text not null default 'confirmed' check (status in ('confirmed', 'asked', 'declined')),
  add column if not exists assigned_by uuid references public.profiles on delete set null,
  add column if not exists answered_at timestamptz;

drop policy if exists "admins put people on" on public.volunteer_signups;
create policy "admins put people on" on public.volunteer_signups for insert with check (is_admin());
drop policy if exists "admins change the schedule" on public.volunteer_signups;
create policy "admins change the schedule" on public.volunteer_signups for update using (is_admin()) with check (is_admin());

-- Sign up through this function so two people can't take the last spot at once. Someone who was
-- asked, or said they couldn't come, can still take a spot.
create or replace function public.volunteer_for(opportunity uuid) returns void
language plpgsql security definer set search_path = public as $$
declare taken int; cap int; extra int;
begin
  if not is_approved() then raise exception 'Members only'; end if;
  select slots, coalesce(array_length(others, 1), 0) into cap, extra from volunteer_opportunities where id = opportunity for update;
  if cap is null then raise exception 'Opportunity not found'; end if;
  select count(*) into taken from volunteer_signups
    where opportunity_id = opportunity and status <> 'declined' and user_id <> auth.uid();
  if taken + extra >= cap then raise exception 'This spot is already full'; end if;
  insert into volunteer_signups (opportunity_id, user_id, status, answered_at) values (opportunity, auth.uid(), 'confirmed', now())
    on conflict (opportunity_id, user_id) do update set status = 'confirmed', answered_at = now();
end $$;

-- Someone who was put on the schedule says yes, or that they can't make it.
create or replace function public.answer_serving(opportunity uuid, yes boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update volunteer_signups set status = case when yes then 'confirmed' else 'declined' end, answered_at = now()
    where opportunity_id = opportunity and user_id = auth.uid();
  if not found then raise exception 'You aren''t on the schedule for this'; end if;
end $$;

-- ───────────────────────────── supplies ─────────────────────────────
create table if not exists public.supply_needs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),   -- "Paper towels"
  details text check (char_length(details) <= 2000),
  quantity int check (quantity > 0),                                  -- how many are needed; null: any amount
  unit text check (char_length(unit) <= 40),                          -- "rolls", "packs", "dozen"
  needed_by date,
  ministry text,
  closed boolean not null default false,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.supply_needs enable row level security;
drop policy if exists "members see supply needs" on public.supply_needs;
create policy "members see supply needs" on public.supply_needs for select using (is_approved());
drop policy if exists "admins manage supply needs" on public.supply_needs;
create policy "admins manage supply needs" on public.supply_needs for all using (is_admin()) with check (is_admin());

create table if not exists public.supply_pledges (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.supply_needs on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  quantity int not null default 1 check (quantity > 0),
  note text check (char_length(note) <= 500),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  unique (need_id, user_id)
);
create index if not exists supply_pledges_need on public.supply_pledges (need_id);
alter table public.supply_pledges enable row level security;
drop policy if exists "members see who is bringing what" on public.supply_pledges;
create policy "members see who is bringing what" on public.supply_pledges for select using (is_approved());
drop policy if exists "members say what they will bring" on public.supply_pledges;
create policy "members say what they will bring" on public.supply_pledges for insert
  with check (user_id = auth.uid() and is_approved() and received_at is null);
drop policy if exists "members change what they will bring" on public.supply_pledges;
create policy "members change what they will bring" on public.supply_pledges for update
  using (user_id = auth.uid() and received_at is null) with check (user_id = auth.uid() and received_at is null);
drop policy if exists "admins mark what came in" on public.supply_pledges;
create policy "admins mark what came in" on public.supply_pledges for update using (is_admin()) with check (is_admin());
drop policy if exists "withdraw a pledge" on public.supply_pledges;
create policy "withdraw a pledge" on public.supply_pledges for delete using ((user_id = auth.uid() and received_at is null) or is_admin());
