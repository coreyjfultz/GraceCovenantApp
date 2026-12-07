-- Prayer requests are the pastor's alone: church administrators manage the directory, events and
-- sign-ups, not prayer. Admins could never read requests (only their author and the pastor can);
-- now they can't change them either (hide one from the prayer list or mark it answered).
drop policy if exists "author, pastor and admins update" on public.prayer_requests;
create policy "author and pastor update" on public.prayer_requests for update using (user_id = auth.uid() or is_pastor());
