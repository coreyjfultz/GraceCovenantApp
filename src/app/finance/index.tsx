import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FinanceScreen, Meter, monthLabel, Stat, Stepper } from '@/components/finance/parts';
import { Button, Card, ErrorNote, Group, Icon, ListItem, Loading, Note, Row, Section, Segmented, Txt, type IconName } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { budgetCsv, budgetLines, budgetOf, goalIn, inYear, usd, used, usedInAll, usePlan, type Category, type Plan } from '@/lib/finance';
import { toYMD } from '@/lib/format';
import { saveFile } from '@/lib/saveFile';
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
  const exportYear = () => {
    const today = toYMD(new Date());
    const past = year < Number(today.slice(0, 4));
    return attempt(() => saveFile(past ? `Budget ${year}.csv` : `Budget ${year} as of ${today}.csv`, budgetCsv(plan, year, past), 'text/csv', 'public.comma-separated-values-text'));
  };
  const see = (c: Category, rest: boolean) => router.push({ pathname: '/finance/transactions', params: { category: c.id, year, ...(span === 'month' ? { month } : {}), ...(rest ? { only: '1' } : {}) } });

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
            {budgetLines(plan, kind, from, to).map(({ c, rest }, i, a) => (
              <CategoryRow key={c.id + rest} c={c} rest={rest} plan={plan} from={from} to={to} last={i === a.length - 1} onPress={full ? () => see(c, rest) : undefined} />
            ))}
          </Group>
        </Section>
      ))}
      <Button small variant="secondary" icon="download-outline" title={`Export ${year}: budget and actual (CSV)`} style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={exportYear} />
      <Txt variant="small" style={{ marginTop: 4 }}>Opens in Excel or Google Sheets: each category’s budget, what was spent, and what is left for the year.</Txt>
    </>
  );
}

/** A category, one of its subcategories, or (rest) what is in it but in none of them. */
function CategoryRow({ c, rest, plan, from, to, last, onPress }: { c: Category; rest: boolean; plan: Plan; from: number; to: number; last: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const inside = rest || !!c.parent_id;
  const v = rest ? used(c, plan.summary, from, to) : usedInAll(c, plan, from, to);
  const b = rest ? undefined : budgetOf(c, plan);
  const month = from === to;
  const part = month && b ? goalIn(b, to) : null;
  // Measured over a longer stretch than the month on the page.
  const longer = part?.words ?? '';
  const soFar = longer ? usedInAll(c, plan, part!.from, to) : v;
  const goal = !b ? null : part ? part.amount : inYear(b);
  const over = c.kind === 'expense' && goal !== null && soFar > goal + 0.004;
  const words =
    goal === null ? null
    : over ? `${usd(soFar - goal)} over`
    : c.kind === 'expense' ? `${usd(goal - soFar)} left${longer && ` ${longer}`}`
    : soFar >= goal ? 'Reached' : `${usd(goal - soFar)} to go${longer && ` ${longer}`}`;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.cat, inside && styles.inside, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
      <Row style={{ alignItems: 'baseline' }}>
        <Txt variant={inside ? 'body' : 'h3'} color={rest ? colors.textMuted : undefined} style={{ flex: 1 }} numberOfLines={1}>{rest ? 'Not in a subcategory' : c.name}</Txt>
        <Txt variant={inside ? 'body' : 'h3'}>{usd(v)}</Txt>
        {goal !== null && !longer ? <Txt variant="small">of {usd(goal, goal % 1 !== 0)}</Txt> : null}
      </Row>
      {goal !== null ? (
        <>
          <Meter value={soFar} of={goal} over={over} label={c.name} />
          <Row gap={4}>
            {over ? <Icon name="alert-circle" size={14} color={colors.danger} /> : null}
            <Txt variant="small" color={over ? colors.danger : undefined} style={over ? { fontWeight: '700' } : null}>{words}</Txt>
            {longer ? <Txt variant="small">· {usd(soFar)} of {usd(goal, goal % 1 !== 0)}{over ? ` ${longer}` : ''}</Txt> : null}
          </Row>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({ cat: { paddingVertical: 12, paddingHorizontal: space.lg, gap: 6 }, inside: { paddingLeft: space.lg + 22, paddingVertical: 9 } });
