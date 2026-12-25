import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { dayHint, FileButtons, FinanceScreen, InvoiceFile } from '@/components/finance/parts';
import { Button, Card, Chip, Empty, ErrorNote, Field, Group, ListItem, Loading, Row, Section, Txt } from '@/components/ui';
import { attempt, confirm } from '@/lib/dialogs';
import { finance, fullName, isDate, offered, parseAmount, usd, usePlan, type Category, type Invoice } from '@/lib/finance';
import { formatDate, parseLocalDate, toYMD } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function InvoicePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Invoice' }} />
      <Load key={id} id={id} />
    </FinanceScreen>
  );
}

function Load({ id }: { id: string }) {
  const q = useAsync(() => finance.invoice(id), [id], ['finance']);
  const plan = usePlan(new Date().getFullYear());
  if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
  if (q.data === undefined || !plan.data) return <Loading />;
  if (!q.data) return <Empty icon="document-outline" title="This isn’t here any more" />;
  return <Edit i={q.data} categories={plan.data.categories} />;
}

function Edit({ i, categories }: { i: Invoice; categories: Category[] }) {
  const [payee, setPayee] = useState(i.payee);
  const [amount, setAmount] = useState(i.amount ? i.amount.toFixed(2) : '');
  const [date, setDate] = useState(i.date ?? '');
  const [note, setNote] = useState(i.note);
  const [category, setCategory] = useState(i.category_id);
  const [busy, setBusy] = useState(false);
  const n = parseAmount(amount);
  // Its own is shown even if it has been put away since.
  const open = offered(categories, 'expense');
  const choices = [...open, ...categories.filter((c) => c.id === i.category_id && !open.includes(c))];
  const good = (!amount.trim() || (!!n && n > 0)) && (!date.trim() || isDate(date.trim()));
  const changed = payee.trim() !== i.payee || (n ?? null) !== i.amount || (date.trim() || null) !== i.date || note.trim() !== i.note || category !== i.category_id;
  const save = async () => {
    setBusy(true);
    await attempt(() => finance.saveInvoice({ id: i.id, payee: payee.trim(), amount: n, date: date.trim() || null, note: note.trim(), category_id: category }));
    setBusy(false);
    invalidate('finance');
  };
  return (
    <>
      <InvoiceFile i={i} />
      {!i.path ? <FileButtons onFile={async (f) => { await attempt(() => finance.saveInvoice({ id: i.id }, f)); invalidate('finance'); }} /> : null}
      <Section title="Details">
        <Field label="From" value={payee} onChangeText={setPayee} placeholder="Who it is from" maxLength={300} />
        <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" hint="The whole amount paid, tax and all. This is how it finds its payment." />
        <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" hint={dayHint(date)} />
        <Txt variant="label" style={{ marginBottom: 6 }}>Category</Txt>
        <Row wrap style={{ marginBottom: space.lg }}>
          {choices.map((c) => <Chip key={c.id} label={fullName(c, categories)!} selected={category === c.id} onPress={() => setCategory(category === c.id ? null : c.id)} />)}
        </Row>
        <Field label="Note" value={note} onChangeText={setNote} placeholder="What it was for" multiline maxLength={2000} style={{ minHeight: 70 }} />
        <Row wrap>
          <Button title={changed ? 'Save' : 'Saved'} icon="checkmark" disabled={!good || !changed} loading={busy} onPress={save} />
          <Button
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              if (!(await confirm('Delete this invoice?', 'Its file is deleted too. The payment stays.', 'Delete', true))) return;
              if (await attempt(() => finance.deleteInvoice(i).then(() => true))) {
                invalidate('finance');
                router.back();
              }
            }}
          />
        </Row>
      </Section>
      <Payment i={i} />
    </>
  );
}

function Payment({ i }: { i: Invoice }) {
  const [finding, setFinding] = useState(false);
  const paid = useAsync(() => (i.transaction_id ? finance.transaction(i.transaction_id) : Promise.resolve(null)), [i.transaction_id], ['finance']);
  const around = i.date ?? i.created_at.slice(0, 10);
  const shift = (days: number) => { const d = parseLocalDate(around); d.setDate(d.getDate() + days); return toYMD(d); };
  const near = useAsync(() => (finding ? finance.transactions({ from: shift(-14), to: shift(75) }) : Promise.resolve([])), [finding, around], ['finance']);
  const list = (near.data ?? [])
    .filter((t) => t.amount < 0 && !t.transfer)
    .sort((a, b) => Math.abs(-a.amount - (i.amount ?? 0)) - Math.abs(-b.amount - (i.amount ?? 0)))
    .slice(0, 12);
  if (i.transaction_id)
    return (
      <Section title="Payment">
        {paid.data ? (
          <Group>
            <ListItem icon="checkmark-done-outline" title={paid.data.payee} subtitle={`${usd(-paid.data.amount)} · ${formatDate(parseLocalDate(paid.data.date), { year: true })}`} onPress={() => router.push({ pathname: '/finance/[id]', params: { id: paid.data!.id } })} last />
          </Group>
        ) : null}
        <Button small variant="ghost" title="Not this payment" style={{ alignSelf: 'flex-start', marginTop: 4 }} onPress={async () => { await attempt(() => finance.attach(i.id, null)); invalidate('finance'); }} />
      </Section>
    );
  return (
    <Section title="Payment">
      <Card>
        <Txt variant="small">{i.amount ? `Waiting for a payment of ${usd(i.amount)}. If only one fits, it’s found by itself.` : 'Put in the amount, and the payment is found by itself.'}</Txt>
        <Button small variant="secondary" icon="search-outline" title="Choose the payment" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => setFinding(!finding)} />
      </Card>
      {finding && near.data ? (
        list.length ? (
          <Group style={{ marginTop: space.sm }}>
            {list.map((t, n) => (
              <ListItem key={t.id} title={t.payee || 'Payment'} subtitle={`${usd(-t.amount)} · ${formatDate(parseLocalDate(t.date))}`} onPress={async () => { await attempt(() => finance.attach(i.id, t.id)); invalidate('finance'); }} last={n === list.length - 1} />
            ))}
          </Group>
        ) : <Txt variant="small" style={{ marginTop: space.sm }}>No payments around that date yet.</Txt>
      ) : null}
    </Section>
  );
}
