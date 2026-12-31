-- The ESV, from Crossway's ESV API (docs/ESV.md).
--
-- Counts the chapters opened in a day (never which chapters). Crossway allows the church 5,000
-- questions a day in all, so each person has a daily limit and so does the whole church; the limit
-- also keeps copying out the Bible impractical, as Crossway asks.
create table public.esv_use (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default current_date,
  chapters int not null default 0,
  primary key (user_id, day)
);
create index on public.esv_use (day);
-- No policies: only the function below reaches it.
alter table public.esv_use enable row level security;

-- Called by the bible function as the reader: counts one more chapter, and says whether it is
-- within the day's limits.
create or replace function public.count_esv_chapter() returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return false; end if;
  insert into esv_use as u (user_id, chapters) values (auth.uid(), 1)
    on conflict (user_id, day) do update set chapters = least(u.chapters + 1, 100000)
    returning chapters into n;
  return n <= 150 and (select sum(least(u.chapters, 150)) from esv_use u where u.day = current_date) <= 4500;
end $$;
revoke all on function public.count_esv_chapter() from public, anon;
grant execute on function public.count_esv_chapter() to authenticated;
