-- Sermon Workshop: a pastor's preparation of a sermon, step by step (docs/sermon-workbook/).
--
-- Each preparation is private to the pastor who made it: no other pastor, admin or member
-- can read it. Only approved pastors can use the Workshop at all.

create table public.sermon_preps (
  id uuid primary key,                       -- made on the device, so it can be saved offline
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null default '' check (char_length(title) <= 300),
  passage text not null default '' check (char_length(passage) <= 200),   -- the text, "Romans 8:28"
  unit text not null default '' check (char_length(unit) <= 200),         -- the preaching unit, "Romans 8:14–39"
  preach_on date,
  quick boolean not null default false,      -- show only the steps never to skip
  -- step number → { status, fields, clips, photos, updated_at }; status is one of
  -- not-started, in-progress, done, paper (done on paper) or skipped
  steps jsonb not null default '{}' check (octet_length(steps::text) <= 2000000),
  insights jsonb,                            -- what Claude suggested for this passage, kept with the prep
  sermon_id text,                            -- the sermon it became (an app sermon id or a website 'wp-…' id)
  deleted boolean not null default false,    -- kept briefly so a deletion reaches the pastor's other devices
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.sermon_preps (user_id, updated_at);

alter table public.sermon_preps enable row level security;
create policy "pastor reads own preps" on public.sermon_preps for select using (user_id = auth.uid() and is_pastor());
create policy "pastor adds own preps" on public.sermon_preps for insert with check (user_id = auth.uid() and is_pastor());
create policy "pastor changes own preps" on public.sermon_preps for update
  using (user_id = auth.uid() and is_pastor()) with check (user_id = auth.uid() and is_pastor());
create policy "pastor deletes own preps" on public.sermon_preps for delete using (user_id = auth.uid() and is_pastor());

-- What Claude found in a passage (doctrines, key words, cross references, questions),
-- shared by every pastor so the same passage isn't asked about twice. Written only by the
-- sermon-assist function (service role); pastors read it.
create table public.passage_insights (
  ref_key text not null check (ref_key ~ '^[1-3A-Z]{3}\.\d{1,3}(\.\d{1,3})?(-\d{1,3}(\.\d{1,3})?)?$'),
  kind text not null default 'passage',
  model text,
  data jsonb not null,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (ref_key, kind)
);
alter table public.passage_insights enable row level security;
create policy "pastors read insights" on public.passage_insights for select using (is_pastor());

-- One row per request to Claude, so the function can keep each pastor to a daily limit.
create table public.sermon_assist_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null,
  ref_key text,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index on public.sermon_assist_log (user_id, created_at);
alter table public.sermon_assist_log enable row level security;
create policy "pastor sees own usage" on public.sermon_assist_log for select using (user_id = auth.uid() and is_pastor());

-- Photos of handwritten pages, kept with the step they belong to. Private bucket; each
-- pastor's files live under a folder named with their user id: "<uid>/<prep id>/<file>".
insert into storage.buckets (id, name, public) values ('sermon-prep', 'sermon-prep', false) on conflict do nothing;
create policy "pastor reads own prep photos" on storage.objects for select
  using (bucket_id = 'sermon-prep' and public.is_pastor() and split_part(name, '/', 1) = auth.uid()::text);
create policy "pastor uploads own prep photos" on storage.objects for insert
  with check (bucket_id = 'sermon-prep' and public.is_pastor() and split_part(name, '/', 1) = auth.uid()::text);
create policy "pastor replaces own prep photos" on storage.objects for update
  using (bucket_id = 'sermon-prep' and public.is_pastor() and split_part(name, '/', 1) = auth.uid()::text);
create policy "pastor deletes own prep photos" on storage.objects for delete
  using (bucket_id = 'sermon-prep' and public.is_pastor() and split_part(name, '/', 1) = auth.uid()::text);
