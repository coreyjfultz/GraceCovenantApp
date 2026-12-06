-- Sign in with Google, Microsoft or Apple: those accounts give the person's name as "full_name"
-- or "name" (and Apple only the first time). Take whichever is there for the new profile.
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
    case when first_user then 'pastor' else 'member' end,
    first_user
  );
  return new;
end $$;
