-- Pictures of handwritten notes, kept with a note (docs/NOTES.md). As private as the notes:
-- only their author can see them. The picture's file is "<user id>/<picture id>".

-- Which pictures a note has: [{ id, w, h, added_at }]. Empty for apps from before this.
alter table public.notes add column if not exists photos jsonb;

-- An older app sends notes without their pictures. That must not take the pictures off.
create or replace function public.keep_note_photos() returns trigger
language plpgsql set search_path = public as $$
begin
  new.photos := coalesce(new.photos, old.photos);
  return new;
end $$;
drop trigger if exists keep_note_photos on public.notes;
create trigger keep_note_photos before update on public.notes for each row execute function public.keep_note_photos();

-- Members and guests may store pictures, within reason. While an account waits for approval its
-- pictures stay on the person's own device (so deleting a waiting account leaves nothing behind).
create or replace function public.may_add_note_photo() returns boolean
language sql stable security definer set search_path = public, storage as $$
  select coalesce((
    select (p.approved or p.role = 'guest')
      and (select count(*) from storage.objects o where o.bucket_id = 'note-photos' and o.name like p.id::text || '/%')
          < case when p.approved then 5000 else 200 end
    from public.profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.may_add_note_photo() from public, anon;
grant execute on function public.may_add_note_photo() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('note-photos', 'note-photos', false, 12000000, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
  on conflict (id) do nothing;
drop policy if exists "read my note photos" on storage.objects;
create policy "read my note photos" on storage.objects for select to authenticated
  using (bucket_id = 'note-photos' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "add my note photos" on storage.objects;
create policy "add my note photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'note-photos' and split_part(name, '/', 1) = auth.uid()::text and public.may_add_note_photo());
drop policy if exists "replace my note photos" on storage.objects;
create policy "replace my note photos" on storage.objects for update to authenticated
  using (bucket_id = 'note-photos' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'note-photos' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "delete my note photos" on storage.objects;
create policy "delete my note photos" on storage.objects for delete to authenticated
  using (bucket_id = 'note-photos' and split_part(name, '/', 1) = auth.uid()::text);
