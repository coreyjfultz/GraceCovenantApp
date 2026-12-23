-- Editing prayer requests after they are sent (to fix a misspelled name, add news, change who
-- sees it). The author could already update and delete their own request (RLS), but nothing
-- limited what they changed. Now an author may change only the words, who sees it, whether it is
-- anonymous, and whether it is answered (with its praise report); not the pastor's "hidden",
-- the prayed count, the author or the date. A changed request is marked edited.

alter table public.prayer_requests add column if not exists edited_at timestamptz;

create or replace function public.prayer_request_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Only requests through the app's API are limited; the database's own functions (pray_for
  -- counts prayers as its owner) are not.
  if current_user = 'authenticated' and not is_pastor() then
    if new.user_id is distinct from old.user_id or new.created_at is distinct from old.created_at
       or new.hidden is distinct from old.hidden or new.prayed_count is distinct from old.prayed_count then
      raise exception 'Only the words of a prayer request, who sees it and whether it is answered can be changed';
    end if;
    if not is_approved() then raise exception 'Members only'; end if;
  end if;
  new.edited_at := case when new.body is distinct from old.body then now() else old.edited_at end;
  return new;
end $$;

drop trigger if exists prayer_request_guard on public.prayer_requests;
create trigger prayer_request_guard before update on public.prayer_requests
  for each row execute function public.prayer_request_guard();

-- The church prayer list shows when a request was edited (the new column goes at the end).
create or replace view public.prayer_list as
  select r.id, r.user_id = auth.uid() as is_mine,
         case when r.is_anonymous then null else p.full_name end as author_name,
         null::uuid as user_id, r.body, r.visibility, r.is_anonymous, r.status, r.answer_note,
         r.hidden, r.prayed_count, r.created_at,
         exists (select 1 from prayer_prayed x where x.request_id = r.id and x.user_id = auth.uid()) as i_prayed,
         r.edited_at
  from prayer_requests r join profiles p on p.id = r.user_id
  where r.visibility = 'public' and not r.hidden and is_approved();
grant select on public.prayer_list to authenticated;
revoke select on public.prayer_list from anon;
