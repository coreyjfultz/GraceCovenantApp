-- The NASB 1995, by license from The Lockman Foundation through YouVersion (docs/NASB.md).
--
-- Counts the chapters each person opens in a day (never which chapters), for two of the license's
-- terms: copying out the whole Bible must be impractical, so there is a daily limit; and Lockman is
-- told each February how many people the text went to the year before.
create table public.nasb_use (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default current_date,
  chapters int not null default 0,
  primary key (user_id, day)
);
create index on public.nasb_use (day);
-- No policies: only the two functions below reach it.
alter table public.nasb_use enable row level security;

-- Called by the bible function as the reader: counts one more chapter, and says whether it is
-- within the day's limit (150 chapters; the Bible has 1,189).
create or replace function public.count_nasb_chapter() returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return false; end if;
  insert into nasb_use as u (user_id, chapters) values (auth.uid(), 1)
    on conflict (user_id, day) do update set chapters = least(u.chapters + 1, 100000)
    returning chapters into n;
  return n <= 150;
end $$;
revoke all on function public.count_nasb_chapter() from public, anon;
grant execute on function public.count_nasb_chapter() to authenticated;

-- For the yearly report: how many people read the NASB in a year, and how many chapters.
create or replace function public.nasb_report(for_year int) returns table (readers bigint, chapters bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only administrators can see this'; end if;
  return query select count(distinct u.user_id), coalesce(sum(u.chapters), 0)::bigint from nasb_use u
    where u.day >= make_date(for_year, 1, 1) and u.day < make_date(for_year + 1, 1, 1);
end $$;
revoke all on function public.nasb_report(int) from public, anon;
grant execute on function public.nasb_report(int) to authenticated;
