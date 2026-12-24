import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FinanceScreen, Stat, Stepper } from '@/components/finance/parts';
import { Button, Empty, ErrorNote, Field, Group, ListItem, Loading, Note, Row, Segmented, Txt } from '@/components/ui';
import { finance, usd, type Gift } from '@/lib/finance';
import { formatDate, MONTHS, parseLocalDate } from '@/lib/format';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

type By = 'gifts' | 'people' | 'fund' | 'month';
const METHOD = { online: 'online', cash: 'cash', check: 'check', other: 'other' } as const;

export default function Giving() {
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Giving' }} />
      <Page />
    </FinanceScreen>
  );
}

function Page() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [by, setBy] = useState<By>('gifts');
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<{ label: string; keep: (g: Gift) => boolean } | null>(null);
  const [shown, setShown] = useState(60);
  const gifts = useAsync(() => finance.gifts(year), [year], ['finance']);
  const all = gifts.data ?? [];
  const sum = (l: Gift[]) => l.reduce((n, g) => n + g.amount, 0);
  const fees = all.reduce((n, g) => n + g.fee, 0);

  // One person: the same email address, or (with none) the same name.
  const who = (g: Gift) => (g.giver_email || g.giver_name.trim()).toLowerCase();
  const group = (key: (g: Gift) => string, label: (g: Gift) => string) => {
    const m = new Map<string, { key: string; label: string; list: Gift[] }>();
    for (const g of all) {
      const k = key(g);
      const x = m.get(k) ?? { key: k, label: label(g), list: [] };
      x.list.push(g);
      m.set(k, x);
    }
    return [...m.values()];
  };
  const groups =
    by === 'people' ? group(who, (g) => g.giver_name || g.giver_email || 'No name (offerings)').sort((a, b) => a.label.localeCompare(b.label))
    : by === 'fund' ? group((g) => g.fund.trim().toLowerCase(), (g) => g.fund || 'Not said').sort((a, b) => sum(b.list) - sum(a.list))
    : by === 'month' ? group((g) => g.date.slice(0, 7), (g) => MONTHS[Number(g.date.slice(5, 7)) - 1])
    : [];
  const wanted = q.trim().toLowerCase();
  const list = all.filter((g) => (!only || only.keep(g)) && (!wanted || [g.giver_name, g.giver_email, g.fund, g.note].some((x) => x.toLowerCase().includes(wanted))));
  const keyOf = { people: who, fund: (g: Gift) => g.fund.trim().toLowerCase(), month: (g: Gift) => g.date.slice(0, 7), gifts: () => '' }[by];

  return (
    <>
      <Stepper label={String(year)} onStep={(n) => { setYear(year + n); setOnly(null); }} canNext={year < now.getFullYear()} />
      {gifts.error ? <ErrorNote message={gifts.error} onRetry={gifts.reload} /> : null}
      {!gifts.data ? gifts.loading ? <Loading /> : null : (
        <>
          <Row wrap style={{ marginVertical: space.md }}>
            <Stat label="Given" value={usd(sum(all), false)} />
            <Stat label="Gifts" value={String(all.length)} />
            <Stat label="Card fees" value={usd(fees, false)} />
          </Row>
          <Row wrap style={{ marginBottom: space.md }}>
            <Button small icon="add" title="Add cash or a check" onPress={() => router.push({ pathname: '/finance/gift/[id]', params: { id: 'new' } })} />
          </Row>
          <Segmented<By> value={by} onChange={(v) => { setBy(v); setOnly(null); }} options={[{ value: 'gifts', label: 'Gifts' }, { value: 'people', label: 'People' }, { value: 'fund', label: 'Fund' }, { value: 'month', label: 'Month' }]} style={{ marginBottom: space.md }} />
          {by !== 'gifts' && !only ? (
            groups.length ? (
              <Group>
                {groups.map((g, i) => (
                  <ListItem key={g.key || '-'} title={g.label} subtitle={`${g.list.length} gift${g.list.length === 1 ? '' : 's'}`} right={<Txt variant="h3">{usd(sum(g.list))}</Txt>} onPress={() => setOnly({ label: g.label, keep: (x) => keyOf(x) === g.key })} last={i === groups.length - 1} />
                ))}
              </Group>
            ) : <Empty icon="heart-outline" title="No gifts yet" />
          ) : (
            <View>
              {only ? (
                <Row style={{ marginBottom: space.sm }}>
                  <Button small variant="ghost" icon="chevron-back" title="Back" onPress={() => setOnly(null)} />
                  <Txt variant="h3" style={{ flex: 1 }}>{only.label}</Txt>
                  <Txt variant="h3">{usd(sum(list))}</Txt>
                </Row>
              ) : all.length > 10 ? <Field value={q} onChangeText={setQ} placeholder="Find a name or fund" autoCorrect={false} /> : null}
              {list.length ? (
                <Group>
                  {list.slice(0, shown).map((g, i, a) => (
                    <ListItem
                      key={g.id}
                      title={g.giver_name || g.giver_email || (g.note || 'No name')}
                      subtitle={[formatDate(parseLocalDate(g.date)), g.fund, METHOD[g.method], g.refunded ? `${usd(g.refunded)} given back` : ''].filter(Boolean).join(' · ')}
                      right={<Txt variant="h3">{usd(g.amount)}</Txt>}
                      onPress={() => router.push({ pathname: '/finance/gift/[id]', params: { id: g.id, year } })}
                      last={i === a.length - 1}
                    />
                  ))}
                </Group>
              ) : <Empty icon="heart-outline" title={wanted ? 'None like that' : 'No gifts yet'} message={wanted ? undefined : 'Online gifts come in by themselves once Stripe is connected (Accounts & connections).'} />}
              {list.length > shown ? <Button variant="ghost" title={`Show more (${list.length - shown})`} onPress={() => setShown(shown + 200)} /> : null}
            </View>
          )}
          <Note icon="lock-closed-outline">Who gave what is private to the pastor and treasurer. ChurchTrac is still where giving statements for taxes come from. The budget counts gifts when they reach the bank, so nothing here is counted twice.</Note>
        </>
      )}
    </>
  );
}
