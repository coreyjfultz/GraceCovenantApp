import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { dayHint, FinanceScreen } from '@/components/finance/parts';
import { Button, Chip, Empty, ErrorNote, Field, Loading, Note, Row, Segmented, Txt } from '@/components/ui';
import { attempt, confirm } from '@/lib/dialogs';
import { finance, isDate, parseAmount, usd, type Gift, type Method } from '@/lib/finance';
import { formatLongDate, nextSunday, parseLocalDate, toYMD } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function GiftPage() {
  const { id, year } = useLocalSearchParams<{ id: string; year?: string }>();
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: id === 'new' ? 'Add a gift' : 'Gift' }} />
      <Load key={id} id={id} year={Number(year) || new Date().getFullYear()} />
    </FinanceScreen>
  );
}

function Load({ id, year }: { id: string; year: number }) {
  const q = useAsync(() => finance.gifts(year), [year], ['finance']);
  if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading />;
  const g = q.data.find((x) => x.id === id);
  if (id !== 'new' && !g) return <Empty icon="heart-outline" title="This isn’t here any more" />;
  const funds = [...new Set(q.data.map((x) => x.fund.trim()).filter(Boolean))].slice(0, 12);
  return <Edit g={g} funds={funds} />;
}

/** The Sunday just past (or today, on a Sunday): when most offerings are given. */
const lastSunday = () => {
  const now = new Date();
  if (now.getDay() === 0) return toYMD(now);
  const d = parseLocalDate(nextSunday(now));
  d.setDate(d.getDate() - 7);
  return toYMD(d);
};

function Edit({ g, funds }: { g?: Gift; funds: string[] }) {
  const stripe = g?.source === 'stripe';
  const [method, setMethod] = useState<Method>(g?.method ?? 'cash');
  const [amount, setAmount] = useState(g ? g.amount.toFixed(2) : '');
  const [date, setDate] = useState(g?.date ?? lastSunday());
  const [name, setName] = useState(g?.giver_name ?? '');
  const [fund, setFund] = useState(g?.fund ?? '');
  const [note, setNote] = useState(g?.note ?? '');
  const [busy, setBusy] = useState(false);
  const n = parseAmount(amount);
  const good = !!n && n > 0 && isDate(date.trim());
  const save = async (another: boolean) => {
    setBusy(true);
    const ok = await attempt(() => finance.saveGift({ id: g?.id, source: g?.source ?? 'hand', method, amount: n!, date: date.trim(), giver_name: name.trim(), fund: fund.trim(), note: note.trim() }).then(() => true));
    setBusy(false);
    if (!ok) return;
    invalidate('finance');
    if (another) {
      setAmount('');
      setName('');
      setNote('');
    } else router.back();
  };
  return (
    <>
      {stripe ? (
        <>
          <Txt variant="display">{usd(g.amount)}</Txt>
          <Txt variant="h2">{g.giver_name || 'No name'}</Txt>
          {g.giver_email ? <Txt variant="muted" selectable>{g.giver_email}</Txt> : null}
          <Txt variant="muted">{formatLongDate(parseLocalDate(g.date))}, {g.date.slice(0, 4)} · online</Txt>
          <Txt variant="small" style={{ marginBottom: space.lg }}>
            {usd(g.fee)} went to card fees{g.refunded ? `, and ${usd(g.refunded)} was given back` : ''}.
          </Txt>
        </>
      ) : (
        <>
          <Segmented<Method> value={method} onChange={setMethod} options={[{ value: 'cash', label: 'Cash' }, { value: 'check', label: 'Check' }, { value: 'other', label: 'Other' }]} style={{ marginBottom: space.lg }} />
          <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" />
          <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" hint={dayHint(date)} />
          <Field label="From" value={name} onChangeText={setName} placeholder="Leave empty for a whole offering" maxLength={200} />
        </>
      )}
      <Field label="For" value={fund} onChangeText={setFund} placeholder="General, Missions, Building…" maxLength={120} style={{ marginBottom: 0 }} />
      {funds.length ? <Row wrap style={{ marginBottom: space.lg }}>{funds.map((f) => <Chip key={f} label={f} selected={f === fund.trim()} onPress={() => setFund(f)} />)}</Row> : null}
      <Field label="Note" value={note} onChangeText={setNote} multiline maxLength={2000} style={{ minHeight: 70 }} />
      <Row wrap>
        <Button title="Save" icon="checkmark" disabled={!good} loading={busy} onPress={() => save(false)} />
        {!g ? <Button variant="secondary" title="Save and add another" disabled={!good || busy} onPress={() => save(true)} /> : null}
        {g && !stripe ? (
          <Button
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              if (!(await confirm('Delete this gift?', '', 'Delete', true))) return;
              if (await attempt(() => finance.deleteGift(g.id).then(() => true))) {
                invalidate('finance');
                router.back();
              }
            }}
          />
        ) : null}
      </Row>
      {!g ? <Note>This is a record of who gave and what for. The budget counts the money when the deposit reaches the bank.</Note> : null}
    </>
  );
}
