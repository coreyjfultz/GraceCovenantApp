-- A sermon preparation the pastor has closed as finished. The Workshop lists finished ones under
-- "Completed" (folded away) apart from those being worked on and those not yet begun.
-- Null: still open. Private to its pastor, like the rest of the preparation.
alter table public.sermon_preps add column if not exists completed_at timestamptz;
