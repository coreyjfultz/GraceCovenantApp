-- Pastor's Desk: a pastor's own congregation prayer list, reminders and weekly rhythm.
--
-- Everything here is private to the pastor who made it, like sermon preparations: no other
-- pastor, admin or member can read it. The app keeps a copy on each device and syncs it.
--
--   kind = 'person'    someone (or a household) on the pastor's prayer list, with private notes
--   kind = 'reminder'  something to do or someone to check on, on a day (and optionally a time)
--   kind = 'rhythm'    the pastor's settings: prayer subjects for each weekday, the sermon week,
--                      the morning note, a day off. One per pastor; its id is the pastor's id.

create table public.pastoral_items (
  id uuid primary key,                       -- made on the device, so it can be saved offline
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  kind text not null check (kind in ('person', 'reminder', 'rhythm')),
  data jsonb not null default '{}' check (octet_length(data::text) <= 100000),
  deleted boolean not null default false,    -- kept briefly so a deletion reaches the pastor's other devices
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.pastoral_items (user_id, updated_at);

alter table public.pastoral_items enable row level security;
create policy "pastor reads own items" on public.pastoral_items for select using (user_id = auth.uid() and is_pastor());
create policy "pastor adds own items" on public.pastoral_items for insert with check (user_id = auth.uid() and is_pastor());
create policy "pastor changes own items" on public.pastoral_items for update
  using (user_id = auth.uid() and is_pastor()) with check (user_id = auth.uid() and is_pastor());
create policy "pastor deletes own items" on public.pastoral_items for delete using (user_id = auth.uid() and is_pastor());
