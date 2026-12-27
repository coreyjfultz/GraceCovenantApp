-- An account waiting for approval can be deleted by an admin or pastor: a duplicate, or a stranger
-- (docs/ROLES.md). Only while it waits: a member's or guest's account can't be deleted this way.
create or replace function public.delete_waiting_account(account uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can delete an account.'; end if;
  if account = auth.uid() then raise exception 'Delete your own account from My Profile.'; end if;
  -- (locked, so it can't be approved by someone else in the same moment)
  perform 1 from public.profiles where id = account and role = 'member' and not approved for update;
  if not found then raise exception 'That account isn’t waiting for approval any more.'; end if;
  delete from auth.users where id = account;
end $$;
revoke all on function public.delete_waiting_account(uuid) from public, anon;
grant execute on function public.delete_waiting_account(uuid) to authenticated;
