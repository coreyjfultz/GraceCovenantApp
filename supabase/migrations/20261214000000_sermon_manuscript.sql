-- The sermon written out in full at the Workshop's writing desk (src/lib/workshop/manuscript.ts):
-- a small, safe subset of HTML. Private to its pastor, like the rest of the preparation.
alter table public.sermon_preps add column if not exists manuscript text
  check (manuscript is null or char_length(manuscript) <= 1000000);
