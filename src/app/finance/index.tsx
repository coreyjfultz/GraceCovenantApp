import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FinanceScreen, Meter, monthLabel, Stat, Stepper } from '@/components/finance/parts';
import { Card, ErrorNote, Group, Icon, ListItem, Loading, Note, Row, Section, Segmented, Txt, type IconName } from '@/components/ui';
import { planned, usd, used, usePlan, type Category, type Plan } from '@/lib/finance';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';

export default function Finances() {
  return (
    <FinanceScreen to="budget">
      <Stack.Screen options={{ title: 'Finances' }} />
      <BudgetPage />
    </FinanceScreen>
  );
}

function BudgetPage() {
  const { can } = useSession();
  const { colors } = useTheme();
  const full = can('finance');
  const now = new Date();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const [at, setAt] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const plan = usePlan(at.year);
  const step = (by: number) =>
    setAt((x) => {
      if (span === 'year') return { ...x, year: x.year + by };
      const d = new Date(x.year, x.month - 1 + by, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });
  const isNow = at.year === now.getFullYear() && (span === 'year' || at.month === now.getMonth() + 1);
  const links: { title: string; subtitle: string; icon: IconName; href: Href }[] = [
    { title: 'Transactions', subtitle: 'What came in and went out; put each in its category', icon: 'swap-vertical-outline', href: '/finance/transactions' },
    { title: 'Invoices & receipts', subtitle: 'Upload them; each finds its payment', icon: 'document-attach-outline', href: '/finance/invoices' },
    { title: 'Giving', subtitle: 'Who gave, how much, and what for', icon: 'heart-outline', href: '/finance/giving' },
    { title: 'Set the budget', subtitle: 'Categories, and the amount for each', icon: 'options-outline', href: '/finance/budget' },
    { title: 'Accounts & connections', subtitle: 'The bank, the cards, online giving', icon: 'card-outline', href: '/finance/accounts' },
    { title: 'My alerts', subtitle: 'What you’re told about on your phone', icon: 'notifications-outline', href: '/finance/alerts' },
  ];

  return (
    <>
      <Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} style={{ marginBottom: space.sm }} />
      <Stepper label={span === 'month' ? monthLabel(at.year, at.month) : String(at.year)} onStep={step} canNext={!isNow} />
      {plan.error ? <ErrorNote message={plan.error} onRetry={plan.reload} /> : null}
      {plan.data ? <Totals plan={plan.data} span={span} month={at.month} year={at.year} full={full} /> : plan.loading ? <Loading /> : null}
      {full ? (
        <Section title="The treasurer’s work">
          <Group>
            {links.map((l, i) => <ListItem key={l.title} {...l} iconColor={colors.accent} onPress={() => router.push(l.href)} last={i === links.length - 1} />)}
          </Group>
        </Section>
      ) : null}
    </>
  );
}

function Totals({ plan, span, month, year, full }: { plan: Plan; span: 'month' | 'year'; month: number; year: number; full: boolean }) {
  const { colors } = useTheme();
  const [from, to] = span === 'month' ? [month, month] : [1, 12];
  const rows = plan.summary.filter((s) => s.month >= from && s.month <= to);
  // Money in and out as the bank sees it, less what came back to a spending category (a refund).
  const byId = new Map(plan.categories.map((c) => [c.id, c]));
  const kindOf = (s: (typeof rows)[number]) => (s.category_id ? byId.get(s.category_id)?.kind : undefined) ?? (s.money_in ? 'income' : 'expense');
  const sum = (kind: 'income' | 'expense') => rows.filter((s) => kindOf(s) === kind).reduce((n, s) => n + s.total, 0);
  const into = sum('income');
  const out = -sum('expense') || 0;
  const waiting = plan.summary.filter((s) => !s.category_id).reduce((n, s) => n + s.n, 0);
  const waitingHere = rows.filter((s) => !s.category_id).reduce((n, s) => n + s.n, 0);
  const shown = (c: Category) => !c.archived || !!used(c, plan.summary, from, to);
  const list = (kind: 'income' | 'expense') => plan.categories.filter((c) => c.kind === kind && shown(c));

  return (
    <>
      <Row wrap style={{ marginTop: space.md }}>
        <Stat label="Came in" value={usd(into, false)} icon="arrow-down-outline" />
        <Stat label="Went out" value={usd(out, false)} icon="arrow-up-outline" />
        <Stat label={into - out < 0 ? 'More out than in' : 'Left over'} value={usd(Math.abs(into - out), false)} icon={into - out < 0 ? 'alert-circle-outline' : 'wallet-outline'} color={into - out < 0 ? colors.danger : undefined} />
      </Row>
      {full && waiting ? (
        <Card style={{ marginTop: space.md }} onPress={() => router.push('/finance/transactions')}>
          <Row>
            <Icon name="file-tray-outline" size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Txt variant="h3">{waiting} transaction{waiting === 1 ? '' : 's'} to sort</Txt>
              <Txt variant="small">Counted in the totals above, but not in a category yet.</Txt>
            </View>
            <Icon name="chevron-forward" size={18} color={colors.textMuted} />
          </Row>
        </Card>
      ) : !full && waitingHere ? (
        <Note>{waitingHere} transaction{waitingHere === 1 ? ' isn’t' : 's aren’t'} in a category yet, so the categories don’t add up to the totals.</Note>
      ) : null}
      {!plan.budgets.length ? <Note icon="options-outline">{full ? `No budget is set for ${year} yet. Set one below to see how each category is doing.` : `No budget is set for ${year} yet.`}</Note> : null}
      {(['expense', 'income'] as const).map((kind) => (
        <Section key={kind} title={kind === 'expense' ? 'Spending' : 'Income'}>
          <Group>
            {list(kind).map((c, i, a) => (
              <CategoryRow key={c.id} c={c} plan={plan} from={from} to={to} last={i === a.length - 1} onPress={full ? () => router.push({ pathname: '/finance/transactions', params: { category: c.id, year, ...(span === 'month' ? { month } : {}) } }) : undefined} />
            ))}
          </Group>
        </Section>
      ))}
    </>
  );
}

function CategoryRow({ c, plan, from, to, last, onPress }: { c: Category; plan: Plan; from: number; to: number; last: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const v = used(c, plan.summary, from, to);
  const b = plan.budgets.find((x) => x.category_id === c.id);
  const p = planned(b, to - from + 1);
  // A yearly amount isn't spent evenly: in a month, measure it against what is left of the year.
  const yearly = b?.per === 'year' && from === to;
  const soFar = yearly ? used(c, plan.summary, 1, to) : v;
  const goal = yearly ? b.amount : p;
  const over = c.kind === 'expense' && goal !== null && soFar > goal + 0.004;
  const words =
    goal === null ? null
    : over ? `${usd(soFar - goal)} over`
    : c.kind === 'expense' ? `${usd(goal - soFar)} left${yearly ? ' this year' : ''}`
    : soFar >= goal ? 'Reached' : `${usd(goal - soFar)} to go${yearly ? ' this year' : ''}`;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.cat, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
      <Row style={{ alignItems: 'baseline' }}>
        <Txt variant="h3" style={{ flex: 1 }} numberOfLines={1}>{c.name}</Txt>
        <Txt variant="h3">{usd(v)}</Txt>
        {p !== null && !yearly ? <Txt variant="small">of {usd(p, p % 1 !== 0)}</Txt> : null}
      </Row>
      {goal !== null ? (
        <>
          <Meter value={soFar} of={goal} over={over} label={c.name} />
          <Row gap={4}>
            {over ? <Icon name="alert-circle" size={14} color={colors.danger} /> : null}
            <Txt variant="small" color={over ? colors.danger : undefined} style={over ? { fontWeight: '700' } : null}>{words}</Txt>
            {yearly ? <Txt variant="small">· {usd(soFar)} of {usd(goal, goal % 1 !== 0)} this year</Txt> : null}
          </Row>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({ cat: { paddingVertical: 12, paddingHorizontal: space.lg, gap: 6 } });
