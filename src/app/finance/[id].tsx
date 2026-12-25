import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { dayHint, FileButtons, FinanceScreen, InvoiceFile, PlacePicker } from '@/components/finance/parts';
import { Button, Card, Chip, Empty, ErrorNote, Field, Group, ListItem, Loading, Note, Row, Section, Segmented, Txt } from '@/components/ui';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { finance, fullName, isDate, offered, parseAmount, payeeKey, signedUsd, usd, useAccounts, usePlan, type Account, type Category, type PickedFile, type Tx } from '@/lib/finance';
import { formatDate, formatLongDate, parseLocalDate, toYMD } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Transaction() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: id === 'new' ? 'Add a transaction' : 'Transaction' }} />
      <Load key={id} id={id} />
    </FinanceScreen>
  );
}

function Load({ id }: { id: string }) {
  const plan = usePlan(new Date().getFullYear());
  const accounts = useAccounts();
  const t = useAsync(() => (id === 'new' ? Promise.resolve(null) : finance.transaction(id)), [id], ['finance']);
  const error = plan.error ?? accounts.error ?? t.error;
  if (error) return <ErrorNote message={error} onRetry={() => invalidate('finance')} />;
  if (!plan.data || !accounts.data || t.data === undefined) return <Loading />;
  if (id === 'new') return <Form accounts={accounts.data} categories={plan.data.categories} />;
  if (!t.data) return <Empty icon="receipt-outline" title="This isn’t here any more" />;
  return <Detail t={t.data} accounts={accounts.data} categories={plan.data.categories} />;
}

function Detail({ t, accounts, categories }: { t: Tx; accounts: Account[]; categories: Category[] }) {
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(t.note);
  const [match, setMatch] = useState(payeeKey(t.payee) || t.payee);
  const account = accounts.find((a) => a.id === t.account_id);
  const category = categories.find((c) => c.id === t.category_id);
  const where = t.transfer ? 'Not counted: between our own accounts' : (fullName(category, categories) ?? 'Not in a category yet');
  const by = t.sorted_by === 'rule' ? 'Put there by a sorting rule' : t.sorted_by === 'auto' ? 'Put there by itself' : null;
  const rules = useAsync(() => finance.rules(), [], ['finance']);
  const rule = (rules.data ?? []).find((r) => t.payee.toLowerCase().includes(r.match.trim().toLowerCase()));

  if (editing) return <Form t={t} accounts={accounts} categories={categories} done={() => setEditing(false)} />;
  return (
    <>
      <Txt variant="display">{signedUsd(t.amount)}</Txt>
      <Txt variant="h2" selectable>{t.payee || (t.amount > 0 ? 'Money in' : 'Money out')}</Txt>
      <Txt variant="muted">
        {formatLongDate(parseLocalDate(t.date))}, {t.date.slice(0, 4)} · {account?.name}
        {t.pending ? ' · pending: the amount may still change' : ''}
      </Txt>

      <Section title="Category">
        <Card>
          <Txt variant="h3">{where}</Txt>
          {by ? <Txt variant="small">{by}</Txt> : null}
          <Button small variant={category || t.transfer ? 'secondary' : 'primary'} icon="pricetag-outline" title={category || t.transfer ? 'Change' : 'Choose a category'} style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => setPicking(true)} />
        </Card>
        {(category || t.transfer) && !rule && match ? (
          <Card style={{ marginTop: space.sm }}>
            <Field label="Always do this when the payee has" value={match} onChangeText={setMatch} autoCapitalize="none" autoCorrect={false} maxLength={120} />
            <Button
              small
              icon="git-branch-outline"
              title={`Always: ${t.transfer ? 'not counted' : category!.name}`}
              disabled={match.trim().length < 2}
              onPress={async () => {
                const ok = await attempt(() => finance.saveRule(match, t.transfer ? { transfer: true } : { category_id: t.category_id! }).then(() => true));
                invalidate('finance');
                if (ok) notify('Done', 'New ones will go there by themselves.');
              }}
            />
          </Card>
        ) : rule ? (
          <Txt variant="small" style={{ marginTop: space.sm }}>A rule sorts payees with “{rule.match}” (Transactions → Sorting rules).</Txt>
        ) : null}
      </Section>

      {t.amount < 0 && !t.transfer ? <Invoices t={t} /> : null}

      <Section title="Note">
        <Field value={note} onChangeText={setNote} placeholder="What it was for" multiline maxLength={2000} style={{ minHeight: 70 }} />
        {note.trim() !== t.note ? <Button small icon="checkmark" title="Save the note" style={{ alignSelf: 'flex-start' }} onPress={async () => { await attempt(() => finance.saveNote(t.id, note)); invalidate('finance'); }} /> : null}
      </Section>

      {t.source !== 'bank' ? (
        <Row wrap style={{ marginTop: space.lg }}>
          <Button small variant="secondary" icon="create-outline" title="Change" onPress={() => setEditing(true)} />
          <Button
            small
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              if (!(await confirm('Delete this transaction?', 'It no longer counts in the budget. An invoice on it is kept.', 'Delete', true))) return;
              if (await attempt(() => finance.deleteTransaction(t.id).then(() => true))) {
                invalidate('finance');
                router.back();
              }
            }}
          />
        </Row>
      ) : (
        <Txt variant="small" style={{ marginTop: space.lg }}>From the bank, so its amount and date can’t be changed here.</Txt>
      )}
      <PlacePicker
        visible={picking}
        title={`${t.payee || 'This'} · ${usd(Math.abs(t.amount))}`}
        categories={categories}
        moneyIn={t.amount > 0}
        canClear={!!category || t.transfer}
        onClose={() => setPicking(false)}
        onPick={async (p) => { await attempt(() => finance.place([t.id], p)); invalidate('finance'); }}
      />
    </>
  );
}

function Invoices({ t }: { t: Tx }) {
  const on = useAsync(() => finance.invoices({ transaction_id: t.id }), [t.id], ['finance']);
  const all = useAsync(() => finance.invoices(), [], ['finance']);
  const [busy, setBusy] = useState(false);
  const waiting = (all.data ?? []).filter((i) => !i.transaction_id);
  const add = async (f: PickedFile) => {
    setBusy(true);
    await attempt(() => finance.saveInvoice({ transaction_id: t.id, payee: t.payee, amount: Math.abs(t.amount), date: t.date, category_id: t.category_id }, f));
    setBusy(false);
    invalidate('finance');
  };
  return (
    <Section title="Invoice or receipt">
      {(on.data ?? []).map((i) => (
        <Card key={i.id} style={{ marginBottom: space.sm }}>
          <InvoiceFile i={i} />
          <Row wrap style={{ marginTop: space.sm }}>
            <Button small variant="ghost" title="Details" onPress={() => router.push({ pathname: '/finance/invoice/[id]', params: { id: i.id } })} />
            <Button small variant="ghost" title="Take it off this payment" onPress={async () => { await attempt(() => finance.attach(i.id, null)); invalidate('finance'); }} />
          </Row>
        </Card>
      ))}
      {busy ? <Loading /> : <FileButtons onFile={add} />}
      {waiting.length ? (
        <View style={{ marginTop: space.md }}>
          <Txt variant="small" style={{ marginBottom: 4 }}>Or one already uploaded that has no payment yet:</Txt>
          <Group>
            {waiting.slice(0, 8).map((i, n, a) => (
              <ListItem key={i.id} icon="document-outline" title={i.payee || i.name || 'Invoice'} subtitle={[i.amount ? usd(i.amount) : '', i.date ? formatDate(parseLocalDate(i.date)) : ''].filter(Boolean).join(' · ')} onPress={async () => { await attempt(() => finance.attach(i.id, t.id)); invalidate('finance'); }} last={n === a.length - 1} />
            ))}
          </Group>
        </View>
      ) : null}
    </Section>
  );
}

function Form({ t, accounts, categories, done }: { t?: Tx; accounts: Account[]; categories: Category[]; done?: () => void }) {
  const [out, setOut] = useState<'out' | 'in'>(t && t.amount > 0 ? 'in' : 'out');
  const [payee, setPayee] = useState(t?.payee ?? '');
  const [amount, setAmount] = useState(t ? Math.abs(t.amount).toFixed(2) : '');
  const [date, setDate] = useState(t?.date ?? toYMD(new Date()));
  const [note, setNote] = useState(t?.note ?? '');
  const [account, setAccount] = useState(t?.account_id ?? accounts[0]?.id);
  const [category, setCategory] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = parseAmount(amount);
  const good = !!account && !!n && n > 0 && isDate(date);
  const linked = accounts.find((a) => a.id === account)?.link_id;
  if (!accounts.length) return <Empty icon="card-outline" title="Add an account first" action={<Button title="Accounts & connections" onPress={() => router.push('/finance/accounts')} />} />;
  const save = async () => {
    setBusy(true);
    const id = await attempt(() => finance.saveTransaction({ id: t?.id, account_id: account!, date, amount: out === 'out' ? -n! : n!, payee, note, category_id: category }));
    setBusy(false);
    if (!id) return;
    invalidate('finance');
    if (done) done();
    else router.replace({ pathname: '/finance/[id]', params: { id } });
  };
  return (
    <>
      <Segmented value={out} onChange={setOut} options={[{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }]} style={{ marginBottom: space.lg }} />
      <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" />
      <Field label={out === 'out' ? 'Paid to' : 'From'} value={payee} onChangeText={setPayee} maxLength={300} />
      <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" hint={dayHint(date)} />
      <Txt variant="label" style={{ marginBottom: 6 }}>Account</Txt>
      <Row wrap style={{ marginBottom: space.lg }}>
        {accounts.map((a) => <Chip key={a.id} label={a.name} selected={account === a.id} onPress={() => setAccount(a.id)} />)}
      </Row>
      {!t && linked ? <Note>This account’s transactions come in by themselves. Adding one by hand could count it twice.</Note> : null}
      {!t ? (
        <>
          <Txt variant="label" style={{ marginBottom: 6 }}>Category</Txt>
          <Row wrap style={{ marginBottom: space.lg }}>
            {offered(categories, out === 'out' ? 'expense' : 'income').map((c) => <Chip key={c.id} label={fullName(c, categories)!} selected={category === c.id} onPress={() => setCategory(category === c.id ? null : c.id)} />)}
          </Row>
        </>
      ) : null}
      <Field label="Note" value={note} onChangeText={setNote} multiline maxLength={2000} style={{ minHeight: 70 }} />
      <Row wrap>
        <Button title="Save" icon="checkmark" disabled={!good} loading={busy} onPress={save} />
        {done ? <Button variant="ghost" title="Cancel" onPress={done} /> : null}
      </Row>
    </>
  );
}
