import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { FileButtons, FinanceScreen } from '@/components/finance/parts';
import { Button, Card, Empty, ErrorNote, Group, ListItem, Loading, Section, Txt } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { finance, usd, type Invoice, type PickedFile } from '@/lib/finance';
import { formatDate, parseLocalDate, toYMD } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Invoices() {
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Invoices & receipts' }} />
      <List />
    </FinanceScreen>
  );
}

function List() {
  const q = useAsync(() => finance.invoices(), [], ['finance']);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(50);
  const add = async (f: PickedFile) => {
    setBusy(true);
    const id = await attempt(() => finance.saveInvoice({ date: toYMD(new Date()) }, f));
    setBusy(false);
    invalidate('finance');
    if (id) router.push({ pathname: '/finance/invoice/[id]', params: { id } });
  };
  const waiting = (q.data ?? []).filter((i) => !i.transaction_id);
  const paid = (q.data ?? []).filter((i) => i.transaction_id);
  const rows = (list: Invoice[]) => (
    <Group>
      {list.map((i, n) => (
        <ListItem
          key={i.id}
          icon={i.transaction_id ? 'checkmark-done-outline' : 'time-outline'}
          title={i.payee || i.name || 'Invoice'}
          subtitle={[i.amount ? usd(i.amount) : 'No amount yet', i.date ? formatDate(parseLocalDate(i.date), { year: true }) : '', i.note].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/finance/invoice/[id]', params: { id: i.id } })}
          last={n === list.length - 1}
        />
      ))}
    </Group>
  );
  return (
    <>
      <Card>
        <Txt variant="small" style={{ marginBottom: space.sm }}>Upload an invoice and put in its amount. When a payment for that amount comes through, the two are put together, and the payment takes the invoice’s category.</Txt>
        {busy ? <Loading /> : <FileButtons onFile={add} />}
      </Card>
      {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
      {!q.data && q.loading ? <Loading /> : null}
      {waiting.length ? <Section title={`No payment yet (${waiting.length})`}>{rows(waiting)}</Section> : null}
      {paid.length ? (
        <Section title={`With a payment (${paid.length})`}>
          {rows(paid.slice(0, shown))}
          {paid.length > shown ? <Button variant="ghost" title="Show more" onPress={() => setShown(shown + 100)} /> : null}
        </Section>
      ) : null}
      {q.data && !q.data.length ? <Empty icon="document-attach-outline" title="No invoices yet" /> : null}
    </>
  );
}
