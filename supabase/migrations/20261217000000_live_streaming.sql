-- Live streaming (docs/LIVE_STREAMING.md).
--
-- OBS sends one stream to the church server. The server's relay (deploy/selfhost/live) sends it
-- on to every destination switched on here (YouTube, Facebook, Twitch, any RTMP address), and
-- serves it for the app and the website. Admins manage it from the app; the relay reads these
-- tables with the service key and keeps live_status up to date.

-- The church's settings: one row.
create table if not exists public.live_settings (
  id smallint primary key default 1 check (id = 1),
  -- What viewers see as the stream's name.
  title text not null default 'Lord''s Day Worship' check (char_length(title) between 1 and 120),
  -- What OBS connects to, e.g. rtmp://192.168.4.81:1935 (shown to admins for OBS's settings).
  ingest_url text not null default '' check (char_length(ingest_url) <= 300),
  -- The public address of the stream for the app and the website (an .m3u8 address).
  playback_url text not null default '' check (playback_url = '' or (playback_url ~ '^https://' and char_length(playback_url) <= 500)),
  -- OBS's stream key. Only admins (and the relay) can read it.
  stream_key text not null default replace(gen_random_uuid()::text, '-', '') check (char_length(stream_key) between 16 and 100),
  updated_at timestamptz not null default now()
);
insert into public.live_settings (id) values (1) on conflict (id) do nothing;
alter table public.live_settings enable row level security;
drop policy if exists "admins read the live settings" on public.live_settings;
create policy "admins read the live settings" on public.live_settings for select using (public.is_admin());
drop policy if exists "admins change the live settings" on public.live_settings;
create policy "admins change the live settings" on public.live_settings for update using (public.is_admin()) with check (public.is_admin());

-- Where the stream is sent on to.
create table if not exists public.live_destinations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  platform text not null default 'custom' check (platform in ('youtube', 'facebook', 'twitch', 'vimeo', 'x', 'kick', 'custom')),
  url text not null check (url ~ '^rtmps?://[^\s]+$' and char_length(url) <= 300),
  stream_key text not null default '' check (char_length(stream_key) <= 500),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.live_destinations enable row level security;
drop policy if exists "admins manage live destinations" on public.live_destinations;
create policy "admins manage live destinations" on public.live_destinations for all using (public.is_admin()) with check (public.is_admin());

-- What the relay reports: one row, written only by the relay (service key).
create table if not exists public.live_status (
  id smallint primary key default 1 check (id = 1),
  is_live boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  -- destination id → { "state": "starting" | "live" | "retrying" | "off", "message": "…", "since": "…" }
  destinations jsonb not null default '{}'::jsonb,
  -- The relay reports at least every 30 seconds while it runs.
  updated_at timestamptz not null default now()
);
insert into public.live_status (id) values (1) on conflict (id) do nothing;
alter table public.live_status enable row level security;
drop policy if exists "admins read the live status" on public.live_status;
create policy "admins read the live status" on public.live_status for select using (public.is_admin());

-- Make a new stream key (when the old one may have been seen by someone it shouldn't).
create or replace function public.live_new_key() returns text
language plpgsql security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then raise exception 'Only admins can change the stream key'; end if;
  update public.live_settings set stream_key = k, updated_at = now() where id = 1;
  return k;
end $$;
revoke execute on function public.live_new_key() from public, anon;
grant execute on function public.live_new_key() to authenticated;

-- Is the church live now? For everyone: the app's Home screen and the website's player. Live only
-- counts while the relay is still reporting, so a server that stops doesn't leave it "live".
create or replace function public.live_now()
returns table (is_live boolean, started_at timestamptz, title text, playback_url text)
language sql stable security definer set search_path = public as $$
  select s.is_live and s.updated_at > now() - interval '2 minutes', s.started_at, t.title, t.playback_url
  from public.live_status s cross join public.live_settings t
  where s.id = 1 and t.id = 1
$$;
grant execute on function public.live_now() to anon, authenticated;
