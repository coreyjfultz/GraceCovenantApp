-- Bible study: anyone's own in-depth study of a passage (Bible → tap verses → Study → Study in
-- depth). Guided questions (what it says of God, of man, sin to forsake, what God requires of me,
-- …) with the member's answers and what they clipped from commentaries, books and the Bible.
--
-- Private to the member who made it, like notes: not even the pastor or admins can read it.
-- The app saves studies on the device first and syncs them here, so ids are made on the device.
create table public.bible_studies (
  id uuid primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null default '' check (char_length(title) <= 300),
  passage text not null default '' check (char_length(passage) <= 200),   -- "Romans 8:28–30"
  answers jsonb not null default '{}' check (octet_length(answers::text) <= 500000),  -- question id → answer
  clips jsonb not null default '[]' check (octet_length(clips::text) <= 1000000),     -- [{ id, q, text, source, from, added_at }]
  deleted boolean not null default false,    -- kept briefly so a deletion reaches the member's other devices
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.bible_studies (user_id, updated_at);

alter table public.bible_studies enable row level security;
create policy "read my studies" on public.bible_studies for select using (user_id = auth.uid());
create policy "add my studies" on public.bible_studies for insert with check (user_id = auth.uid());
create policy "change my studies" on public.bible_studies for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete my studies" on public.bible_studies for delete using (user_id = auth.uid());
