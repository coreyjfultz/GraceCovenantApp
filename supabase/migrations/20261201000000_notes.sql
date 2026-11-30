-- Sermon outlines and personal notes.

-- The pastor's outline, as plain text (the app turns it into points and links the Scripture).
alter table public.sermons add column if not exists outline text;

-- Personal notes. Private to their author — not even the pastor or admins can read them.
-- The app saves notes on the device first and syncs them here, so ids are made on the device.
create table public.notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null default '' check (char_length(title) <= 500),
  body text not null default '' check (char_length(body) <= 100000),
  sermon_id uuid references public.sermons on delete set null,
  refs jsonb not null default '[]',          -- passages the member attached
  point_notes jsonb not null default '{}',   -- notes under each outline point, keyed by point number
  links jsonb not null default '[]',         -- where the note shows in the Bible (worked out by the app)
  deleted boolean not null default false,    -- kept briefly so deletions reach the member's other devices
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.notes (user_id, updated_at);

alter table public.notes enable row level security;
create policy "read my notes" on public.notes for select using (user_id = auth.uid());
create policy "add my notes" on public.notes for insert with check (user_id = auth.uid());
create policy "change my notes" on public.notes for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete my notes" on public.notes for delete using (user_id = auth.uid());
