-- Listening to the NASB 1995 (docs/NASB.md): counted beside the chapters read, with the same daily
-- limit of its own, so reading along doesn't use the day's chapters twice as fast.
alter table public.nasb_use add column listened int not null default 0;

create or replace function public.count_nasb_audio() returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return false; end if;
  insert into nasb_use as u (user_id, listened) values (auth.uid(), 1)
    on conflict (user_id, day) do update set listened = least(u.listened + 1, 100000)
    returning listened into n;
  return n <= 150;
end $$;
revoke all on function public.count_nasb_audio() from public, anon;
grant execute on function public.count_nasb_audio() to authenticated;
