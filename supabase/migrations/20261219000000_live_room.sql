-- The in-building feed (docs/LIVE_STREAMING.md): the live stream less than a second behind, for
-- phones, TVs and overflow rooms on the church's own network. The relay makes it; MediaMTX plays
-- it over WebRTC at http://<server's address on the church network>:8889/room.
-- install-live.sh fills in the address; admins (and the livestream role) can change it in the app.

alter table public.live_settings add column if not exists room_url text not null default '';
alter table public.live_settings drop constraint if exists live_settings_room_url_check;
alter table public.live_settings add constraint live_settings_room_url_check
  check (room_url = '' or room_url ~* '^https?://[^\s]+$');

-- live_now() also says where the in-building feed is, under the same rule as the stream itself:
-- only once watching is shown to everyone, or to those who run the stream.
drop function if exists public.live_now();
create function public.live_now()
returns table (is_live boolean, started_at timestamptz, title text, playback_url text, shown boolean, room_url text)
language sql stable security definer set search_path = public as $$
  select
    (st.is_live and st.updated_at > now() - interval '2 minutes') and (se.shown or public.can('livestream')),
    case when se.shown or public.can('livestream') then st.started_at end,
    se.title,
    case when se.shown or public.can('livestream') then se.playback_url else '' end,
    se.shown,
    case when se.shown or public.can('livestream') then se.room_url else '' end
  from live_settings se, live_status st
  where se.id = 1 and st.id = 1;
$$;
grant execute on function public.live_now() to anon, authenticated;
