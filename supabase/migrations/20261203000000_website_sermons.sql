-- Sermons from the church website.
-- The app reads the sermon list live from the church's WordPress site; those sermons have
-- ids like 'wp-3834'. A sermons row with website_id holds what the website doesn't: the
-- pastor's outline, summary and notes for that website sermon.
alter table public.sermons add column if not exists website_id text unique;

-- Members' notes can belong to a website sermon too, so sermon_id becomes text: either a
-- sermons row's id or a website sermon's 'wp-…' id.
alter table public.notes drop constraint if exists notes_sermon_id_fkey;
alter table public.notes alter column sermon_id type text using sermon_id::text;
create index if not exists notes_sermon_id_idx on public.notes (sermon_id);

-- Deleting an app sermon still keeps members' notes, just unlinked (as before).
create or replace function public.unlink_notes_from_sermon() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update notes set sermon_id = null where sermon_id = old.id::text;
  return old;
end $$;
drop trigger if exists unlink_notes on public.sermons;
create trigger unlink_notes after delete on public.sermons
  for each row execute function public.unlink_notes_from_sermon();
