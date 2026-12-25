-- Subcategories in the budget (docs/FINANCES.md): Utilities can be divided into Electric, Gas and
-- Water. One level only. A category's total includes its subcategories.

alter table public.finance_categories add column if not exists parent_id uuid references public.finance_categories;
create index if not exists finance_categories_parent on public.finance_categories (parent_id) where parent_id is not null;

-- Two categories may each have an "Other".
alter table public.finance_categories drop constraint if exists finance_categories_kind_name_key;
create unique index if not exists finance_categories_one_name on public.finance_categories (kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'), name);

create or replace function public.finance_category_fits() returns trigger
language plpgsql security definer set search_path = public as $$
declare p finance_categories;
begin
  if new.parent_id is not null then
    select * into p from finance_categories where id = new.parent_id;
    if p.id = new.id or p.parent_id is not null then raise exception 'A subcategory can’t have its own subcategories'; end if;
    if p.kind <> new.kind then raise exception 'A subcategory is the same kind as its category'; end if;
    if exists (select 1 from finance_categories where parent_id = new.id) then raise exception 'Move its subcategories first'; end if;
  end if;
  if tg_op = 'UPDATE' and new.kind <> old.kind and exists (select 1 from finance_categories where parent_id = new.id) then
    raise exception 'A subcategory is the same kind as its category';
  end if;
  return new;
end $$;
revoke all on function public.finance_category_fits() from public, anon, authenticated;
drop trigger if exists finance_category_fits on public.finance_categories;
create trigger finance_category_fits before insert or update of parent_id, kind on public.finance_categories for each row execute function public.finance_category_fits();

-- Over budget: a category's own amount is measured with what is in its subcategories.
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
          select -coalesce(sum(t.amount), 0) from finance_transactions t join finance_categories tc on tc.id = t.category_id
            where (tc.id = b.category_id or tc.parent_id = b.category_id) and not t.transfer
            and t.date between date_trunc(b.per, today)::date and today)
      on conflict do nothing
      returning category_id, period
  )
  select p.id, i.kind, count(*)::int, sum(i.amount), min(i.label), min(i.account)
    from items i join people p on case i.kind when 'gift' then p.gift when 'expense' then p.expense and i.amount >= p.min_amount else p.deposit end
    where i.created_by is distinct from p.id
    group by p.id, i.kind
  union all
  select p.id, 'over', 1, b.amount, coalesce(up.name || ': ', '') || c.name, b.per
    from over o join finance_categories c on c.id = o.category_id left join finance_categories up on up.id = c.parent_id join finance_budgets b on b.category_id = o.category_id and b.year = extract(year from today)::int
    join people p on p.over_budget;
end $$;
