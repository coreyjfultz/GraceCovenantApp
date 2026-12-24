-- Finances: the budget, bank and card transactions, invoices, and giving (docs/FINANCES.md).
--
-- Who sees it: pastors, and anyone given a role that allows it. Administrators don't, unless they
-- have such a role, and only a pastor can make or give one, so no one can let themselves in.
--   finance  everything: transactions, invoices, who gave what, the budget (the "Treasurer" role)
--   budget   the budget page only: totals by category, no names and no transactions
--
-- Also the deacon: an administrator by another name, who (like any administrator) sees no money.
--
-- Nothing here can move money. Bank and card transactions come in from Plaid (read-only) or a file
-- downloaded from the bank; gifts come in from Stripe (a read-only key). The budget counts money
-- when it reaches the bank, so gifts are details beside it and nothing is counted twice.

-- ───────────────────────────── the deacon ─────────────────────────────
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('guest', 'member', 'deacon', 'admin', 'pastor'));

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved and role in ('deacon', 'admin', 'pastor') from profiles where id = auth.uid()), false);
$$;

-- ───────────────────────────── who may see money ─────────────────────────────
create or replace function public.valid_permissions(p text[]) returns boolean
language sql immutable as $$
  select p <@ array['sermons', 'events', 'serving', 'resources', 'livestream', 'directory', 'attendance', 'finance', 'budget']::text[];
$$;

create or replace function public.can(permission text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when permission in ('finance', 'budget') then public.is_pastor() else public.is_admin() end
    or (public.is_approved() and exists (
      select 1 from member_roles mr join custom_roles r on r.id = mr.role_id
      where mr.user_id = auth.uid()
        and (permission = any (r.permissions) or (permission = 'budget' and 'finance' = any (r.permissions)))));
$$;

create or replace function public.my_permissions() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p order by p), '{}'::text[])
  from unnest(array['sermons', 'events', 'serving', 'resources', 'livestream', 'directory', 'attendance', 'finance', 'budget']::text[]) p
  where public.can(p);
$$;

-- Only a pastor makes, changes or deletes a role that shows money, or gives one to someone.
-- (Taking one away is allowed to any administrator, as removing someone's approval is.)
create or replace function public.guard_money_role() returns trigger
language plpgsql security definer set search_path = public as $$
declare money boolean := false;
begin
  if auth.uid() is null or public.is_pastor() then return coalesce(new, old); end if; -- the server, or a pastor
  if tg_table_name = 'custom_roles' then
    if tg_op <> 'INSERT' then money := old.permissions && array['finance', 'budget']::text[]; end if;
    if tg_op <> 'DELETE' then money := money or new.permissions && array['finance', 'budget']::text[]; end if;
  else
    money := exists (select 1 from custom_roles where id = new.role_id and permissions && array['finance', 'budget']::text[]);
  end if;
  if money then raise exception 'Only a pastor can give access to the church’s finances'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists guard_money_role on public.custom_roles;
create trigger guard_money_role before insert or update or delete on public.custom_roles for each row execute function public.guard_money_role();
drop trigger if exists guard_money_role on public.member_roles;
create trigger guard_money_role before insert or update on public.member_roles for each row execute function public.guard_money_role();

insert into public.custom_roles (name, permissions) values ('Treasurer', '{finance}') on conflict (name) do nothing;

-- ───────────────────────────── the server's own ─────────────────────────────
-- Banks and cards linked through Plaid. token_enc is encrypted with a key kept in the functions'
-- settings, not in the database. No policies: only the server's finance function reads these.
create table if not exists public.finance_links (
  id uuid primary key default gen_random_uuid(),
  item_id text not null unique,
  institution text not null default '',
  token_enc text not null,
  cursor text,
  ready boolean not null default false,  -- its past transactions are all in (no alerts until then)
  synced_at timestamptz,
  error text,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.finance_links enable row level security;
-- Linking under way: opened on Plaid's page, not finished yet.
create table if not exists public.finance_link_sessions (
  link_token text primary key,
  link_id uuid references public.finance_links on delete cascade,  -- signing in again to one already linked
  created_by uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.finance_link_sessions enable row level security;
create table if not exists public.finance_state (
  id int primary key default 1 check (id = 1),
  stripe_synced_at timestamptz,
  stripe_through timestamptz,       -- the past, brought in a month at a time, so far
  stripe_full_at timestamptz,       -- the last look back for refunds; none until the past is all in
  stripe_error text
);
insert into public.finance_state (id) values (1) on conflict do nothing;
alter table public.finance_state enable row level security;

-- ───────────────────────────── categories and the budget ─────────────────────────────
create table if not exists public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null default 'expense' check (kind in ('income', 'expense')),
  sort int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (kind, name)
);
insert into public.finance_categories (name, kind, sort)
  select * from (values
    ('Tithes & offerings', 'income', 1), ('Designated gifts', 'income', 2), ('Other income', 'income', 3),
    ('Pastor & staff', 'expense', 1), ('Building & property', 'expense', 2), ('Utilities', 'expense', 3), ('Insurance', 'expense', 4),
    ('Office & supplies', 'expense', 5), ('Ministry & events', 'expense', 6), ('Missions & benevolence', 'expense', 7),
    ('Technology & streaming', 'expense', 8), ('Bank & card fees', 'expense', 9)) v(name, kind, sort)
  where not exists (select 1 from public.finance_categories);

create table if not exists public.finance_budgets (
  category_id uuid not null references public.finance_categories on delete cascade,
  year int not null check (year between 2000 and 2100),
  amount numeric(12,2) not null check (amount >= 0),
  per text not null default 'year' check (per in ('month', 'year')),
  primary key (category_id, year)
);

-- ───────────────────────────── accounts and transactions ─────────────────────────────
create table if not exists public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null default 'bank' check (kind in ('bank', 'card')),
  institution text not null default '',
  last4 text not null default '' check (last4 ~ '^[0-9A-Za-z]{0,4}$'),   -- never the whole number
  link_id uuid references public.finance_links on delete set null,
  external_id text unique,
  from_date date,                   -- linked after it was already kept by hand or from files: nothing before this comes in twice
  balance numeric(14,2),            -- a card's: what is owed
  balance_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.finance_accounts on delete cascade,
  external_id text,
  source text not null default 'hand' check (source in ('hand', 'file', 'bank')),
  date date not null,
  amount numeric(12,2) not null,    -- money in is above zero; money out, below
  payee text not null default '' check (char_length(payee) <= 300),
  note text not null default '' check (char_length(note) <= 2000),
  category_id uuid references public.finance_categories on delete set null,
  transfer boolean not null default false,  -- between the church's own accounts (paying the card): not counted
  sorted_by text check (sorted_by in ('auto', 'rule', 'person')),
  pair_id uuid references public.finance_transactions on delete set null,
  pending boolean not null default false,
  alerted_at timestamptz,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (account_id, external_id)
);
create index if not exists finance_transactions_date on public.finance_transactions (date desc);
create index if not exists finance_transactions_category on public.finance_transactions (category_id, date);
create index if not exists finance_transactions_unsorted on public.finance_transactions (date) where category_id is null and not transfer;
create index if not exists finance_transactions_new on public.finance_transactions (created_at) where alerted_at is null;

-- "Anything from Duke Energy is Utilities."
create table if not exists public.finance_rules (
  id uuid primary key default gen_random_uuid(),
  match text not null check (char_length(btrim(match)) between 2 and 120),
  category_id uuid references public.finance_categories on delete cascade,
  transfer boolean not null default false,
  created_at timestamptz not null default now(),
  check (transfer <> (category_id is not null))
);
create unique index if not exists finance_rules_match on public.finance_rules (lower(btrim(match)));

-- ───────────────────────────── invoices and receipts ─────────────────────────────
create table if not exists public.finance_receipts (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references public.finance_transactions on delete set null,
  path text not null default '',      -- in the private "finance" storage bucket
  name text not null default '',
  mime text not null default '',
  payee text not null default '' check (char_length(payee) <= 300),
  amount numeric(12,2) check (amount > 0),
  date date,
  category_id uuid references public.finance_categories on delete set null,
  note text not null default '' check (char_length(note) <= 2000),
  auto boolean not null default true, -- may be matched by itself (off once a person takes it off a transaction)
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists finance_receipts_transaction on public.finance_receipts (transaction_id);

insert into storage.buckets (id, name, public) values ('finance', 'finance', false) on conflict (id) do nothing;
drop policy if exists "finance files" on storage.objects;
create policy "finance files" on storage.objects for all
  using (bucket_id = 'finance' and public.can('finance')) with check (bucket_id = 'finance' and public.can('finance'));

-- ───────────────────────────── gifts ─────────────────────────────
create table if not exists public.finance_gifts (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,            -- Stripe's
  source text not null default 'hand' check (source in ('hand', 'stripe')),
  date date not null,
  amount numeric(12,2) not null check (amount >= 0),  -- less anything refunded
  fee numeric(12,2) not null default 0,
  refunded numeric(12,2) not null default 0,
  method text not null default 'online' check (method in ('online', 'cash', 'check', 'other')),
  fund text not null default '' check (char_length(fund) <= 120),
  giver_name text not null default '' check (char_length(giver_name) <= 200),
  giver_email text not null default '',
  note text not null default '' check (char_length(note) <= 2000),
  alerted_at timestamptz,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists finance_gifts_date on public.finance_gifts (date desc);

-- ───────────────────────────── alerts ─────────────────────────────
-- What each person with access wants to hear about. No row yet: everything.
create table if not exists public.finance_alert_prefs (
  user_id uuid primary key default auth.uid() references public.profiles on delete cascade,
  gift boolean not null default true,
  expense boolean not null default true,
  deposit boolean not null default true,
  over_budget boolean not null default true,
  min_amount numeric(12,2) not null default 0 check (min_amount >= 0),  -- purchases smaller than this: no alert
  updated_at timestamptz not null default now()
);
create table if not exists public.finance_over_sends (
  category_id uuid not null references public.finance_categories on delete cascade,
  period text not null,
  sent_at timestamptz not null default now(),
  primary key (category_id, period)
);
alter table public.finance_over_sends enable row level security;  -- the server only

-- ───────────────────────────── the rules of who ─────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['finance_accounts', 'finance_rules', 'finance_receipts', 'finance_gifts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "treasurers" on public.%I', t);
    execute format('create policy "treasurers" on public.%I for all using (public.can(''finance'')) with check (public.can(''finance''))', t);
  end loop;
  foreach t in array array['finance_categories', 'finance_budgets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "treasurers" on public.%I', t);
    execute format('create policy "treasurers" on public.%I for all using (public.can(''finance'')) with check (public.can(''finance''))', t);
    execute format('drop policy if exists "budget viewers" on public.%I', t);
    execute format('create policy "budget viewers" on public.%I for select using (public.can(''budget''))', t);
  end loop;
end $$;
alter table public.finance_transactions enable row level security;
drop policy if exists "treasurers see" on public.finance_transactions;
create policy "treasurers see" on public.finance_transactions for select using (public.can('finance'));
drop policy if exists "treasurers add" on public.finance_transactions;
create policy "treasurers add" on public.finance_transactions for insert with check (public.can('finance') and source <> 'bank');
drop policy if exists "treasurers change" on public.finance_transactions;
create policy "treasurers change" on public.finance_transactions for update using (public.can('finance')) with check (public.can('finance'));
-- What came from the bank stays; what was typed in or read from a file can be deleted.
drop policy if exists "treasurers delete" on public.finance_transactions;
create policy "treasurers delete" on public.finance_transactions for delete using (public.can('finance') and source <> 'bank');

alter table public.finance_alert_prefs enable row level security;
drop policy if exists "my alerts" on public.finance_alert_prefs;
create policy "my alerts" on public.finance_alert_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can('finance'));

-- ───────────────────────────── sorting by itself ─────────────────────────────
-- The rule for a payee: the longest one that fits.
create or replace function public.finance_rule_for(payee text) returns public.finance_rules
language sql stable security definer set search_path = public as $$
  select r from finance_rules r where position(lower(btrim(r.match)) in lower($1)) > 0 order by char_length(r.match) desc, r.created_at limit 1;
$$;
revoke all on function public.finance_rule_for(text) from public, anon, authenticated;

create or replace function public.finance_sort() returns trigger
language plpgsql security definer set search_path = public as $$
declare r finance_rules; card boolean;
begin
  if tg_op = 'UPDATE' then
    if auth.uid() is not null then
      new.source := old.source; new.external_id := old.external_id; new.alerted_at := old.alerted_at;
      if new.created_by is not null then new.created_by := old.created_by; end if; -- (cleared when their account is deleted)
      -- The bank's own figures aren't changed by hand.
      if old.source = 'bank' then new.amount := old.amount; new.date := old.date; new.account_id := old.account_id; new.pending := old.pending; end if;
    end if;
  elsif new.category_id is null and not new.transfer then
    select kind = 'card' into card from finance_accounts where id = new.account_id;
    r := finance_rule_for(new.payee);
    if r.id is not null then
      new.category_id := r.category_id; new.transfer := r.transfer; new.sorted_by := 'rule';
    -- Paying the card, seen from the card, and from the bank (if the card's own purchases are here).
    elsif card and new.amount > 0 and new.payee ~* '(payment|autopay|auto pay|pymt|thank you)' then
      new.transfer := true; new.sorted_by := 'auto';
    elsif not card and new.amount < 0 and exists (select 1 from finance_accounts where kind = 'card')
      and new.payee ~* '(amex|american express|credit ?card|crcard|crd|cardmember).*(pay|pmt|pymt|ach)|(pay|pmt|pymt).*(amex|american express|credit ?card|crcard|cardmember)' then
      new.transfer := true; new.sorted_by := 'auto';
    end if;
  end if;
  if new.transfer then new.category_id := null; end if;
  if new.category_id is null and not new.transfer then new.sorted_by := null; end if;
  return new;
end $$;
drop trigger if exists finance_sort on public.finance_transactions;
create trigger finance_sort before insert or update on public.finance_transactions for each row execute function public.finance_sort();

-- Matching: a card payment with the same payment seen at the bank, and invoices with the payment
-- for the same amount. Only when there is exactly one it could be.
create or replace function public.finance_match() returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in
    select c.id as card_row, min(b.id::text)::uuid as bank_row
      from finance_transactions c join finance_accounts ca on ca.id = c.account_id and ca.kind = 'card'
      join finance_transactions b on b.amount = -c.amount and b.date between c.date - 6 and c.date + 6 and b.pair_id is null
        and (b.transfer or b.category_id is null) and b.sorted_by is distinct from 'person'
      join finance_accounts ba on ba.id = b.account_id and ba.kind = 'bank'
      where c.transfer and c.amount > 0 and c.pair_id is null
      group by c.id having count(*) = 1
  loop
    if exists (select 1 from finance_transactions where id = x.bank_row and pair_id is not null) then continue; end if;
    update finance_transactions set pair_id = x.card_row, transfer = true, sorted_by = coalesce(sorted_by, 'auto') where id = x.bank_row;
    update finance_transactions set pair_id = x.bank_row where id = x.card_row;
  end loop;

  for x in
    select r.id as receipt, r.category_id, min(t.id::text)::uuid as paid_by
      from finance_receipts r join finance_transactions t on t.amount = -r.amount and not t.transfer
        and t.date between coalesce(r.date, r.created_at::date) - 5 and coalesce(r.date, r.created_at::date) + 60
        and not exists (select 1 from finance_receipts o where o.transaction_id = t.id)
      where r.transaction_id is null and r.auto and r.amount is not null
      group by r.id, r.category_id having count(*) = 1
  loop
    if exists (select 1 from finance_receipts where transaction_id = x.paid_by) then continue; end if;
    update finance_receipts set transaction_id = x.paid_by where id = x.receipt;
  end loop;
end $$;
revoke all on function public.finance_match() from public, anon, authenticated;

create or replace function public.finance_match_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() < 2 and coalesce(current_setting('church.finance_bulk', true), '') <> 'on' then perform finance_match(); end if;
  return null;
end $$;
drop trigger if exists finance_match_after on public.finance_transactions;
create trigger finance_match_after after insert on public.finance_transactions for each statement execute function public.finance_match_after();
drop trigger if exists finance_match_after on public.finance_receipts;
create trigger finance_match_after after insert or update on public.finance_receipts for each statement execute function public.finance_match_after();

-- An invoice carries its category to the payment, if that isn't sorted yet.
create or replace function public.finance_receipt_sorts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.transaction_id is not null and new.category_id is not null then
    update finance_transactions set category_id = new.category_id, sorted_by = 'auto'
      where id = new.transaction_id and category_id is null and not transfer;
  end if;
  return null;
end $$;
drop trigger if exists finance_receipt_sorts on public.finance_receipts;
create trigger finance_receipt_sorts after insert or update of transaction_id, category_id on public.finance_receipts for each row execute function public.finance_receipt_sorts();

-- A new rule sorts what is waiting, too.
create or replace function public.finance_rule_applies() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update finance_transactions set category_id = new.category_id, transfer = new.transfer, sorted_by = 'rule'
    where category_id is null and not transfer and position(lower(btrim(new.match)) in lower(payee)) > 0;
  return null;
end $$;
drop trigger if exists finance_rule_applies on public.finance_rules;
create trigger finance_rule_applies after insert or update on public.finance_rules for each row execute function public.finance_rule_applies();

-- ───────────────────────────── the budget page ─────────────────────────────
-- Totals only, so it can be shown to people who mayn't see the transactions.
create or replace function public.finance_summary(for_year int)
returns table (category_id uuid, month int, money_in boolean, total numeric, n bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.can('budget') then raise exception 'You don’t have access to the budget'; end if;
  return query
    select t.category_id, extract(month from t.date)::int, t.amount > 0, sum(t.amount), count(*)
      from finance_transactions t
      where not t.transfer and t.date >= make_date(for_year, 1, 1) and t.date < make_date(for_year + 1, 1, 1)
      group by 1, 2, 3;
end $$;
revoke all on function public.finance_summary(int) from public, anon;
grant execute on function public.finance_summary(int) to authenticated;

-- ───────────────────────────── what the server brings in ─────────────────────────────
-- Transactions from Plaid. A purchase that was pending keeps its category when it goes through.
-- quiet: the past, when an account is first linked (no alerts).
create or replace function public.finance_take_transactions(rows jsonb, gone text[], quiet boolean) returns int
language plpgsql security definer set search_path = public as $$
declare x record; added int := 0; hit uuid;
begin
  perform set_config('church.finance_bulk', 'on', true); -- match once, at the end
  for x in select * from jsonb_to_recordset(rows) as r(account text, id text, was text, date date, amount numeric, payee text, pending boolean, card_payment boolean) loop
    hit := null;
    update finance_transactions t set external_id = x.id, date = x.date, amount = x.amount, payee = left(x.payee, 300), pending = x.pending
      from finance_accounts a where a.id = t.account_id and a.external_id = x.account and t.external_id in (x.id, x.was)
      returning t.id into hit;
    if hit is null then
      insert into finance_transactions (account_id, external_id, source, date, amount, payee, pending, transfer, sorted_by, alerted_at, created_by)
        select a.id, x.id, 'bank', x.date, x.amount, left(x.payee, 300), coalesce(x.pending, false), paying, case when paying then 'auto' end, case when quiet then now() end, null
          from finance_accounts a, lateral (select coalesce(x.card_payment, false) and (finance_rule_for(x.payee)).id is null
            and (a.kind = 'card' or exists (select 1 from finance_accounts where kind = 'card')) as paying) p
          where a.external_id = x.account and (a.from_date is null or x.date >= a.from_date)
        returning id into hit;
      if hit is not null then added := added + 1; end if;
    end if;
  end loop;
  delete from finance_transactions where source = 'bank' and external_id = any (gone);
  perform set_config('church.finance_bulk', '', true);
  perform finance_match();
  return added;
end $$;
revoke all on function public.finance_take_transactions(jsonb, text[], boolean) from public, anon, authenticated;
grant execute on function public.finance_take_transactions(jsonb, text[], boolean) to service_role;

-- Gifts from Stripe. The fund a person typed in here is kept.
create or replace function public.finance_take_gifts(rows jsonb, quiet boolean) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with put as (
    insert into finance_gifts as g (external_id, source, date, amount, fee, refunded, fund, giver_name, giver_email, note, alerted_at, created_by)
      select r.id, 'stripe', r.date, r.amount, r.fee, r.refunded, left(r.fund, 120), left(r.name, 200), r.email, left(r.note, 2000), case when quiet then now() end, null
        from jsonb_to_recordset(rows) as r(id text, date date, amount numeric, fee numeric, refunded numeric, fund text, name text, email text, note text)
      on conflict (external_id) do update set amount = excluded.amount, fee = excluded.fee, refunded = excluded.refunded,
        fund = case when g.fund = '' then excluded.fund else g.fund end
      returning (xmax = 0) as fresh)
  select count(*) filter (where fresh) into n from put;
  return n;
end $$;
revoke all on function public.finance_take_gifts(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.finance_take_gifts(jsonb, boolean) to service_role;

-- Everyone who may see the finances, whatever they've chosen to hear about.
create or replace function public.finance_people() returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from profiles p where p.approved and p.role <> 'guest' and (p.role = 'pastor' or exists (
    select 1 from member_roles mr join custom_roles r on r.id = mr.role_id where mr.user_id = p.id and 'finance' = any (r.permissions)));
$$;
revoke all on function public.finance_people() from public, anon, authenticated;

-- The alerts to send now, each once, gathered so a busy day is one message of each kind. No
-- giver's name: these show on a phone's locked screen. No one is told of what they put in themselves.
create or replace function public.take_finance_alerts(tz text, moment timestamptz default now())
returns table (user_id uuid, kind text, n int, total numeric, label text, account text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare today date := (moment at time zone tz)::date;
begin
  return query
  with new_gifts as (
    update finance_gifts set alerted_at = moment where alerted_at is null
      returning amount, date, fund, created_by, created_at
  ), new_moves as (
    update finance_transactions set alerted_at = moment where alerted_at is null
      returning account_id, amount, date, payee, transfer, created_by, created_at
  ), items as (
    select 'gift'::text as kind, g.amount, g.fund as label, ''::text as account, g.created_by from new_gifts g
      where g.amount > 0 and g.date >= today - 14 and g.created_at > moment - interval '1 day'
    union all
    select case when m.amount < 0 then 'expense' else 'deposit' end, abs(m.amount), m.payee, a.name, m.created_by
      from new_moves m join finance_accounts a on a.id = m.account_id
      where not m.transfer and m.amount <> 0 and (m.amount < 0 or a.kind = 'bank') and m.date >= today - 14 and m.created_at > moment - interval '1 day'
  ), people as (
    select p.id, coalesce(c.gift, true) as gift, coalesce(c.expense, true) as expense, coalesce(c.deposit, true) as deposit,
        coalesce(c.over_budget, true) as over_budget, coalesce(c.min_amount, 0) as min_amount
      from finance_people() p(id) left join finance_alert_prefs c on c.user_id = p.id
  ), over as (
    insert into finance_over_sends (category_id, period, sent_at)
      select b.category_id, case b.per when 'month' then to_char(today, 'YYYY-MM') else b.year::text end, moment
        from finance_budgets b join finance_categories c on c.id = b.category_id and c.kind = 'expense'
        where b.year = extract(year from today)::int and b.amount > 0 and b.amount < (
          select -coalesce(sum(t.amount), 0) from finance_transactions t where t.category_id = b.category_id and not t.transfer
            and t.date between date_trunc(b.per, today)::date and today)
      on conflict do nothing
      returning category_id, period
  )
  select p.id, i.kind, count(*)::int, sum(i.amount), min(i.label), min(i.account)
    from items i join people p on case i.kind when 'gift' then p.gift when 'expense' then p.expense and i.amount >= p.min_amount else p.deposit end
    where i.created_by is distinct from p.id
    group by p.id, i.kind
  union all
  select p.id, 'over', 1, b.amount, c.name, b.per
    from over o join finance_categories c on c.id = o.category_id join finance_budgets b on b.category_id = o.category_id and b.year = extract(year from today)::int
    join people p on p.over_budget;
end $$;
revoke all on function public.take_finance_alerts(text, timestamptz) from public, anon, authenticated;
grant execute on function public.take_finance_alerts(text, timestamptz) to service_role;
