import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { DropTile, FinanceScreen, monthLabel, monthRange, PlacePicker, Stepper, TxRow } from '@/components/finance/parts';
import { Button, Card, Chip, Empty, ErrorNote, Field, Group, Loading, Row, Segmented, Txt } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { finance, fullName, offered, payeeKey, subsOf, usd, useAccounts, usedInAll, usePlan, type Place, type Tx } from '@/lib/finance';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Transactions() {
  return (
    <FinanceScreen maxWidth={1160}>
      <Stack.Screen options={{ title: 'Transactions' }} />
      <List />
    </FinanceScreen>
  );
}

function List() {
  const params = useLocalSearchParams<{ category?: string; only?: string; year?: string; month?: string; account?: string }>();
  const now = new Date();
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= 900;
  const [tab, setTab] = useState<'sort' | 'all'>(params.category || params.account ? 'all' : 'sort');
  const [at, setAt] = useState({ year: Number(params.year) || now.getFullYear(), month: Number(params.month) || now.getMonth() + 1 });
  // From the budget's Year page: the whole year.
  const [whole, setWhole] = useState(!!params.year && !params.month);
  const [category, setCategory] = useState<string | undefined>(params.category);
  // Only what isn't in one of its subcategories.
  const [only, setOnly] = useState(!!params.only);
  const [account, setAccount] = useState<string | undefined>(params.account);
  const [q, setQ] = useState('');
  const [picking, setPicking] = useState<Tx | null>(null);
  const [always, setAlways] = useState<{ key: string; where: Exclude<Place, null>; name: string } | null>(null);
  const [shown, setShown] = useState(100);

  const plan = usePlan(at.year);
  const accounts = useAccounts();
  const search = q.trim();
  const range = search ? {} : whole ? { from: `${at.year}-01-01`, to: `${at.year}-12-31` } : monthRange(at.year, at.month);
  const cats = plan.data?.categories ?? [];
  const catOf = (id: string | null) => cats.find((c) => c.id === id);
  const chosen = catOf(category ?? null);
  const within = category ? [category, ...(chosen && !only ? subsOf(chosen, cats).map((c) => c.id) : [])] : undefined;
  const txs = useAsync(
    () => finance.transactions(tab === 'sort' ? { unsorted: true, account } : { ...range, account, categories: within, search }),
    [tab, at.year, at.month, whole, within?.join(), account, search],
    ['finance'],
  );
  const list = txs.data ?? [];

  const put = async (t: Tx, where: Place) => {
    // Off the list at once; the reload confirms it.
    if (tab === 'sort' && where) txs.setData(list.filter((x) => x.id !== t.id));
    const ok = await attempt(() => finance.place([t.id], where).then(() => true));
    invalidate('finance');
    if (!ok || !where) return setAlways(null);
    const key = payeeKey(t.payee);
    const rules = await finance.rules().catch(() => []);
    const known = rules.some((r) => t.payee.toLowerCase().includes(r.match.trim().toLowerCase()));
    setAlways(key && !known ? { key, where, name: 'transfer' in where ? 'Not counted' : (fullName(catOf(where.category_id), cats) ?? '') } : null);
  };
  const drop = (where: Place) => (id: string) => {
    const t = list.find((x) => x.id === id);
    if (t) put(t, where);
  };

  const main = (
    <>
      <Segmented value={tab} onChange={(v) => { setTab(v); setShown(100); }} options={[{ value: 'sort', label: 'To sort' }, { value: 'all', label: 'All' }]} style={{ marginBottom: space.md }} />
      {tab === 'all' ? (
        <>
          {!search ? (
            <Stepper
              label={whole ? String(at.year) : monthLabel(at.year, at.month)}
              onStep={(by) => setAt((x) => { if (whole) return { ...x, year: x.year + by }; const d = new Date(x.year, x.month - 1 + by, 1); return { year: d.getFullYear(), month: d.getMonth() + 1 }; })}
            />
          ) : null}
          <Field value={q} onChangeText={setQ} placeholder="Find a payee, on any date" autoCapitalize="none" autoCorrect={false} />
          <Row wrap style={{ marginBottom: space.md }}>
            {category ? <Chip label={`${fullName(chosen, cats) ?? 'One category'}${only ? ', not in a subcategory' : ''}`} selected icon="close" onPress={() => setCategory(undefined)} /> : null}
            <Chip label="Whole year" selected={whole} onPress={() => setWhole(!whole)} />
          </Row>
        </>
      ) : null}
      {(accounts.data?.length ?? 0) > 1 ? (
        <Row wrap style={{ marginBottom: space.md }}>
          <Chip label="Every account" selected={!account} onPress={() => setAccount(undefined)} />
          {accounts.data!.map((a) => <Chip key={a.id} label={a.name} icon={a.kind === 'card' ? 'card-outline' : 'business-outline'} selected={account === a.id} onPress={() => setAccount(account === a.id ? undefined : a.id)} />)}
        </Row>
      ) : null}
      {always ? (
        <Card style={{ marginBottom: space.md }}>
          <Txt variant="h3">Always put “{always.key}” in {always.name}?</Txt>
          <Txt variant="small">New ones will go there by themselves, along with any others still waiting.</Txt>
          <Row wrap style={{ marginTop: space.sm }}>
            <Button small icon="checkmark" title="Yes, always" onPress={async () => { await attempt(() => finance.saveRule(always.key, always.where)); setAlways(null); invalidate('finance'); }} />
            <Button small variant="ghost" title="Just this one" onPress={() => setAlways(null)} />
          </Row>
        </Card>
      ) : null}
      {txs.error ? <ErrorNote message={txs.error} onRetry={txs.reload} /> : null}
      {!txs.data && txs.loading ? <Loading /> : null}
      {list.length ? (
        <>
          {tab === 'sort' ? <Txt variant="small" style={{ marginBottom: space.sm }}>{list.length} to sort. {wide ? 'Drag each onto its category, or click Choose.' : 'Tap Choose to put each in its category.'}</Txt> : null}
          <Group>
            {list.slice(0, shown).map((t, i, a) => (
              <TxRow key={t.id} t={t} category={fullName(catOf(t.category_id), cats)} account={accounts.data?.find((x) => x.id === t.account_id)?.name} drag={wide} onSort={() => setPicking(t)} last={i === a.length - 1} />
            ))}
          </Group>
          {list.length > shown ? <Button variant="ghost" title={`Show more (${list.length - shown})`} onPress={() => setShown(shown + 200)} /> : null}
        </>
      ) : txs.data ? (
        <Empty
          icon={tab === 'sort' ? 'checkmark-done-outline' : 'receipt-outline'}
          title={tab === 'sort' ? 'Everything is sorted' : 'Nothing here'}
          message={accounts.data && !accounts.data.length ? 'Add the church’s bank and cards first, under Accounts & connections.' : undefined}
          action={accounts.data && !accounts.data.length ? <Button title="Accounts & connections" onPress={() => router.push('/finance/accounts')} /> : undefined}
        />
      ) : null}
      <Row wrap style={{ marginTop: space.lg }}>
        {accounts.data?.length ? <Button small variant="secondary" icon="add" title="Add one by hand" onPress={() => router.push({ pathname: '/finance/[id]', params: { id: 'new' } })} /> : null}
        <Button small variant="ghost" icon="git-branch-outline" title="Sorting rules" onPress={() => router.push('/finance/rules')} />
      </Row>
    </>
  );

  const month = at.month;
  return (
    <>
      <View style={wide ? { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' } : null}>
        <View style={wide ? { flex: 1, minWidth: 0 } : null}>{main}</View>
        {wide && plan.data ? (
          <View style={{ width: 330, position: 'sticky' as 'relative', top: space.lg, maxHeight: 'calc(100vh - 100px)' as unknown as number, overflow: 'auto' as 'scroll' }}>
            <Txt variant="label" style={{ marginBottom: space.sm }}>Drop onto a category · {whole ? at.year : monthLabel(at.year, month)}</Txt>
            {(['expense', 'income'] as const).map((kind) => (
              <View key={kind} style={{ marginBottom: space.md }}>
                <Txt variant="small" style={{ marginBottom: 4 }}>{kind === 'expense' ? 'Money out' : 'Money in'}</Txt>
                {offered(cats, kind).map((c) => (
                  <DropTile key={c.id} name={c.name} inside={!!c.parent_id} detail={usd(usedInAll(c, plan.data!, whole ? 1 : month, whole ? 12 : month), false)} onDrop={drop({ category_id: c.id })} onPress={() => { setCategory(c.id); setOnly(false); setTab('all'); }} />
                ))}
              </View>
            ))}
            <DropTile name="Not counted: between our accounts" icon="swap-horizontal-outline" onDrop={drop({ transfer: true })} />
            {tab === 'all' ? <DropTile name="Back to “to sort”" icon="arrow-undo-outline" onDrop={drop(null)} /> : null}
          </View>
        ) : null}
      </View>
      <PlacePicker
        visible={!!picking}
        title={picking ? `${picking.payee || 'This'} · ${usd(Math.abs(picking.amount))}` : ''}
        categories={cats}
        moneyIn={!!picking && picking.amount > 0}
        canClear={!!picking && (!!picking.category_id || picking.transfer)}
        onClose={() => setPicking(null)}
        onPick={(p) => picking && put(picking, p)}
      />
    </>
  );
}
