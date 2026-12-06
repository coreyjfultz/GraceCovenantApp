-- The church always keeps at least one pastor: the last pastor can't be made a member or admin,
-- or lose approval, in the app (make someone else pastor first). Fixes from the SQL editor still work.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- service role / SQL editor
  if (new.role is distinct from old.role or new.approved is distinct from old.approved) and not is_admin() then
    raise exception 'Only church administrators can change roles or approval';
  end if;
  if (new.role = 'pastor' or old.role = 'pastor') and new.role is distinct from old.role and not is_pastor() then
    raise exception 'Only the pastor can grant or remove the pastor role';
  end if;
  if old.role = 'pastor' and old.approved and (new.role <> 'pastor' or not new.approved)
     and not exists (select 1 from profiles where role = 'pastor' and approved and id <> old.id) then
    raise exception 'The church needs a pastor in the app: make someone else pastor first';
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'id and email cannot be changed here';
  end if;
  return new;
end $$;
