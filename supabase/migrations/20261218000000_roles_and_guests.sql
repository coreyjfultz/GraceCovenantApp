-- Custom roles and guests (docs/ROLES.md).
--
-- Custom roles: admins make roles such as "Sermon uploader" or "Livestream team", each allowing
-- some of the admin jobs below, and give them to approved members. A member with such a role
-- does that job and nothing else an admin can do.
--
-- Guests: people who use the app without being members of the church. They have the free
-- features (the Bible, library, hymnal, devotionals, their own notes and prayer closet, sermons,
-- events) but nothing personal of other people: no directory, prayer list or messages. They
-- don't wait for approval, and can ask to become members.

-- ── Guests ─────────────────────────────────────────────────────────────────────────────────
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('guest', 'member', 'admin', 'pastor'));

-- An approved member: never a guest, whatever "approved" says.
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved and role <> 'guest' from profiles where id = auth.uid()), false);
$$;

-- New accounts: the first is the pastor; someone who signed up as a guest is a guest; everyone
-- else waits for approval as a member.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  insert into profiles (id, full_name, email, role, approved)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), ''),
    new.email,
    case when first_user then 'pastor'
         when coalesce(new.raw_user_meta_data ->> 'guest', '') = 'true' then 'guest'
         else 'member' end,
    first_user
  );
  return new;
end $$;

-- As before (keep_a_pastor), and: a guest is never approved; someone waiting for approval may
-- choose to be a guest, and a guest may ask to become a member (and waits for approval).
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'guest' then new.approved := false; end if;
  if auth.uid() is null then return new; end if; -- service role / SQL editor
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'id and email cannot be changed here';
  end if;
  if (new.role is distinct from old.role or new.approved is distinct from old.approved) and not is_admin() then
    if not (new.id = auth.uid() and not old.approved and not new.approved
            and ((old.role = 'member' and new.role = 'guest') or (old.role = 'guest' and new.role = 'member'))) then
      raise exception 'Only church administrators can change roles or approval';
    end if;
  end if;
  if (new.role = 'pastor' or old.role = 'pastor') and new.role is distinct from old.role and not is_pastor() then
    raise exception 'Only the pastor can grant or remove the pastor role';
  end if;
  if old.role = 'pastor' and old.approved and (new.role <> 'pastor' or not new.approved)
     and not exists (select 1 from profiles where role = 'pastor' and approved and id <> old.id) then
    raise exception 'The church needs a pastor in the app: make someone else pastor first';
  end if;
  return new;
end $$;

-- ── Custom roles ───────────────────────────────────────────────────────────────────────────
-- What a role can allow. Keep in step with PERMISSIONS in src/lib/permissions.ts.
--   sermons     post and change sermons, outlines and sermon audio
--   events      add and change events, and see who signed up
--   serving     the serving schedule, needs to serve, and supply needs
--   resources   the Resources page links
--   livestream  live streaming: OBS settings, the platforms, going live
create or replace function public.valid_permissions(p text[]) returns boolean
language sql immutable as $$
  select p <@ array['sermons', 'events', 'serving', 'resources', 'livestream']::text[];
$$;

create table if not exists public.custom_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  permissions text[] not null default '{}' check (public.valid_permissions(permissions)),
  created_at timestamptz not null default now()
);
alter table public.custom_roles enable row level security;
drop policy if exists "members see the roles" on public.custom_roles;
create policy "members see the roles" on public.custom_roles for select using (public.is_approved());
drop policy if exists "admins manage roles" on public.custom_roles;
create policy "admins manage roles" on public.custom_roles for all using (public.is_admin()) with check (public.is_admin());

create table if not exists public.member_roles (
  user_id uuid not null references public.profiles on delete cascade,
  role_id uuid not null references public.custom_roles on delete cascade,
  primary key (user_id, role_id)
);
alter table public.member_roles enable row level security;
drop policy if exists "see my roles" on public.member_roles;
create policy "see my roles" on public.member_roles for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "admins give roles" on public.member_roles;
create policy "admins give roles" on public.member_roles for all using (public.is_admin()) with check (public.is_admin());

-- May the person signed in do this? Admins and the pastor may do everything; an approved member
-- may do what their custom roles allow. Guests and people waiting for approval may do none of it.
create or replace function public.can(permission text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_approved() and exists (
    select 1 from member_roles mr join custom_roles r on r.id = mr.role_id
    where mr.user_id = auth.uid() and permission = any (r.permissions)));
$$;

-- What the person signed in may do (the app shows and hides admin screens by it).
create or replace function public.my_permissions() returns text[]
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then array['sermons', 'events', 'serving', 'resources', 'livestream']::text[]
    when not public.is_approved() then '{}'::text[]
    else coalesce((select array_agg(distinct p order by p) from member_roles mr join custom_roles r on r.id = mr.role_id,
                   unnest(r.permissions) p where mr.user_id = auth.uid()), '{}'::text[])
  end;
$$;

-- ── The jobs a role can allow ──────────────────────────────────────────────────────────────
-- sermons
drop policy if exists "admins manage sermons" on public.sermons;
create policy "admins manage sermons" on public.sermons for all using (public.can('sermons')) with check (public.can('sermons'));
drop policy if exists "admins upload sermons" on storage.objects;
create policy "admins upload sermons" on storage.objects for insert with check (bucket_id = 'sermons' and public.can('sermons'));
drop policy if exists "admins update sermons" on storage.objects;
create policy "admins update sermons" on storage.objects for update using (bucket_id = 'sermons' and public.can('sermons'));
drop policy if exists "admins delete sermons" on storage.objects;
create policy "admins delete sermons" on storage.objects for delete using (bucket_id = 'sermons' and public.can('sermons'));

-- events
drop policy if exists "admins manage events" on public.events;
create policy "admins manage events" on public.events for all using (public.can('events')) with check (public.can('events'));
drop policy if exists "see own sign-ups" on public.event_signups;
create policy "see own sign-ups" on public.event_signups for select using (user_id = auth.uid() or public.can('events'));
drop policy if exists "cancel my sign-up" on public.event_signups;
create policy "cancel my sign-up" on public.event_signups for delete using (user_id = auth.uid() or public.can('events'));

-- serving and supplies
drop policy if exists "admins manage opportunities" on public.volunteer_opportunities;
create policy "admins manage opportunities" on public.volunteer_opportunities for all using (public.can('serving')) with check (public.can('serving'));
drop policy if exists "withdraw" on public.volunteer_signups;
create policy "withdraw" on public.volunteer_signups for delete using (user_id = auth.uid() or public.can('serving'));
drop policy if exists "admins put people on" on public.volunteer_signups;
create policy "admins put people on" on public.volunteer_signups for insert with check (public.can('serving'));
drop policy if exists "admins change the schedule" on public.volunteer_signups;
create policy "admins change the schedule" on public.volunteer_signups for update using (public.can('serving')) with check (public.can('serving'));
drop policy if exists "admins manage supply needs" on public.supply_needs;
create policy "admins manage supply needs" on public.supply_needs for all using (public.can('serving')) with check (public.can('serving'));
drop policy if exists "admins mark what came in" on public.supply_pledges;
create policy "admins mark what came in" on public.supply_pledges for update using (public.can('serving')) with check (public.can('serving'));
drop policy if exists "withdraw a pledge" on public.supply_pledges;
create policy "withdraw a pledge" on public.supply_pledges for delete using ((user_id = auth.uid() and received_at is null) or public.can('serving'));

-- resources
drop policy if exists "admins manage resources" on public.resources;
create policy "admins manage resources" on public.resources for all using (public.can('resources')) with check (public.can('resources'));

-- live streaming
drop policy if exists "admins read the live settings" on public.live_settings;
create policy "admins read the live settings" on public.live_settings for select using (public.can('livestream'));
drop policy if exists "admins change the live settings" on public.live_settings;
create policy "admins change the live settings" on public.live_settings for update using (public.can('livestream')) with check (public.can('livestream'));
drop policy if exists "admins manage live destinations" on public.live_destinations;
create policy "admins manage live destinations" on public.live_destinations for all using (public.can('livestream')) with check (public.can('livestream'));
drop policy if exists "admins read the live status" on public.live_status;
create policy "admins read the live status" on public.live_status for select using (public.can('livestream'));

create or replace function public.live_new_key() returns text
language plpgsql security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.can('livestream') then raise exception 'Only the livestream team can change the stream key'; end if;
  update live_settings set stream_key = k, updated_at = now() where id = 1;
  return k;
end $$;
revoke execute on function public.live_new_key() from public, anon;
grant execute on function public.live_new_key() to authenticated;

-- Watching: hidden from members, guests and the website until the livestream team turns it on.
alter table public.live_settings add column if not exists shown boolean not null default false;

drop function if exists public.live_now();
create function public.live_now()
returns table (is_live boolean, started_at timestamptz, title text, playback_url text, shown boolean)
language sql stable security definer set search_path = public as $$
  select
    (st.is_live and st.updated_at > now() - interval '2 minutes') and (se.shown or public.can('livestream')),
    case when se.shown or public.can('livestream') then st.started_at end,
    se.title,
    case when se.shown or public.can('livestream') then se.playback_url else '' end,
    se.shown
  from live_settings se, live_status st
  where se.id = 1 and st.id = 1;
$$;
grant execute on function public.live_now() to anon, authenticated;
