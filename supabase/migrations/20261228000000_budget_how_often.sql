-- How often a budgeted amount comes: every week, every 2 weeks, monthly, quarterly, twice a year,
-- annually, or one time (docs/FINANCES.md).
alter table public.finance_budgets drop constraint if exists finance_budgets_per_check;
alter table public.finance_budgets add constraint finance_budgets_per_check check (per in ('week', '2weeks', 'month', 'quarter', 'half', 'year', 'once'));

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
  ), limits as (
    -- A weekly amount is watched by the month; the others over their own stretch of the year.
    select b.category_id,
        case b.per when 'week' then round(b.amount * 52 / 12, 2) when '2weeks' then round(b.amount * 26 / 12, 2) else b.amount end as most,
        case when b.per in ('week', '2weeks', 'month') then date_trunc('month', today)::date
          when b.per = 'quarter' then date_trunc('quarter', today)::date
          when b.per = 'half' and extract(month from today) > 6 then make_date(b.year, 7, 1)
          else make_date(b.year, 1, 1) end as since,
        case when b.per in ('week', '2weeks', 'month') then to_char(today, 'YYYY-MM')
          when b.per = 'quarter' then to_char(today, 'YYYY-"Q"Q')
          when b.per = 'half' then b.year || case when extract(month from today) > 6 then '-H2' else '-H1' end
          else b.year::text end as period,
        case when b.per in ('week', '2weeks', 'month') then 'month' when b.per = 'quarter' then 'quarter' when b.per = 'half' then 'half of the year' else 'year' end as word
      from finance_budgets b join finance_categories c on c.id = b.category_id and c.kind = 'expense'
      where b.year = extract(year from today)::int and b.amount > 0
  ), over as (
    insert into finance_over_sends (category_id, period, sent_at)
      select l.category_id, l.period, moment from limits l
        where l.most < (
          select -coalesce(sum(t.amount), 0) from finance_transactions t join finance_categories tc on tc.id = t.category_id
            where (tc.id = l.category_id or tc.parent_id = l.category_id) and not t.transfer and t.date between l.since and today)
      on conflict do nothing
      returning category_id, period
  )
  select p.id, i.kind, count(*)::int, sum(i.amount), min(i.label), min(i.account)
    from items i join people p on case i.kind when 'gift' then p.gift when 'expense' then p.expense and i.amount >= p.min_amount else p.deposit end
    where i.created_by is distinct from p.id
    group by p.id, i.kind
  union all
  select p.id, 'over', 1, l.most, coalesce(up.name || ': ', '') || c.name, l.word
    from over o join limits l on l.category_id = o.category_id join finance_categories c on c.id = o.category_id left join finance_categories up on up.id = c.parent_id
    join people p on p.over_budget;
end $$;
