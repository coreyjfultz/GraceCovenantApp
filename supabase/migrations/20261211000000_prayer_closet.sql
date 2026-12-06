-- Prayer closet: every member's own private prayer life. "But thou, when thou prayest, enter into
-- thy closet, and when thou hast shut thy door, pray to thy Father which is in secret." Matt. 6:6
--
-- Private to the member who wrote it, like notes and Bible studies: not even the pastor or the
-- admins can read it. The app keeps a copy on each device and syncs it here.
--
--   kind = 'entry'     someone or something on the member's prayer list, the days to pray for
--                      it, and how God answered
--   kind = 'reminder'  a reminder on a day, at a time if wanted
--   kind = 'journal'   a prayer journal entry
--   kind = 'settings'  the daily prayer reminder and other choices. One per member; its id is the
--                      member's id.

create table public.prayer_items (
  id uuid primary key,                       -- made on the device, so it can be saved offline
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  kind text not null check (kind in ('entry', 'reminder', 'journal', 'settings')),
  data jsonb not null default '{}' check (octet_length(data::text) <= 200000),
  deleted boolean not null default false,    -- kept briefly so a deletion reaches the member's other devices
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.prayer_items (user_id, updated_at);

alter table public.prayer_items enable row level security;
create policy "read my prayer items" on public.prayer_items for select using (user_id = auth.uid());
create policy "add my prayer items" on public.prayer_items for insert with check (user_id = auth.uid());
create policy "change my prayer items" on public.prayer_items for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete my prayer items" on public.prayer_items for delete using (user_id = auth.uid());
