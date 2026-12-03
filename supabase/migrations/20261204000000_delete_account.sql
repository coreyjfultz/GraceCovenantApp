-- Members can delete their own account from the app (required by Apple and Google).
-- Deleting the sign-in removes the profile, and with it everything that belongs to the member
-- (prayer requests, messages, sign-ups, notes, push tokens — all "on delete cascade"); things
-- they created for the church (events, sermons, groups) stay, with no author ("set null").
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  me uuid := auth.uid();
  my_role text;
begin
  if me is null then
    raise exception 'Not signed in.';
  end if;
  select role into my_role from public.profiles where id = me;
  -- the church must always keep a pastor: they receive private prayer requests and approve members
  if my_role = 'pastor' and not exists (select 1 from public.profiles where role = 'pastor' and id <> me) then
    raise exception 'You are the only pastor. Make another member pastor before deleting this account.';
  end if;
  delete from auth.users where id = me;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
