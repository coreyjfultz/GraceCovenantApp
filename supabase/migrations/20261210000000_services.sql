-- Services: the pastor's plans for the prayer meeting, the Lord's Day and other services.
--
-- They are kept with the rest of the Pastor's Desk (pastoral_items), private to the pastor who
-- made them and synced to his devices:
--
--   kind = 'service'   one planned service: its date, its order (each part with its minutes,
--                      hymn, passage, the brother asked to lead and his subject), the prayer
--                      requests to bring, and how long each part took when it was led.

alter table public.pastoral_items drop constraint if exists pastoral_items_kind_check;
alter table public.pastoral_items add constraint pastoral_items_kind_check
  check (kind in ('person', 'reminder', 'rhythm', 'service'));
