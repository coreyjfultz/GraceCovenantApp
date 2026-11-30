-- Notes made in a library book or devotional remember where: book/devotional, chapter or
-- day, and paragraph — so a note can take its author back to that spot.
alter table public.notes add column if not exists location jsonb;
