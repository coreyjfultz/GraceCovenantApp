-- A member's own reading progress and settings, kept in step between their phone, computer and
-- the web app: the reading plan's check marks, Bible highlights and bookmarks, where they were
-- reading, how far they are in library books, and a few settings (src/lib/memberSync.ts).
--
-- One row for each kind of thing (key), holding all of it: e.g. 'plan-progress:mcheyne:2026'
-- or 'bible-highlights'. Only the member can read or change their own rows.

create table public.member_state (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  key text not null check (key ~ '^[A-Za-z0-9:._-]{1,100}$'),
  value jsonb not null check (octet_length(value::text) <= 1000000),
  -- Set by the server, so "what changed since I last looked" doesn't depend on a device's clock.
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index on public.member_state (user_id, updated_at);

create function public.touch_member_state() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger member_state_touch before insert or update on public.member_state
  for each row execute function public.touch_member_state();

alter table public.member_state enable row level security;
create policy "read my state" on public.member_state for select using (user_id = auth.uid());
create policy "add my state" on public.member_state for insert with check (user_id = auth.uid());
create policy "change my state" on public.member_state for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete my state" on public.member_state for delete using (user_id = auth.uid());
