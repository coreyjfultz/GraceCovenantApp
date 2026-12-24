import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { FinanceScreen } from '@/components/finance/parts';
import { Button, Card, Empty, ErrorNote, Group, ListItem, Loading, Note, Row, Txt } from '@/components/ui';
import { attempt, notify } from '@/lib/dialogs';
import { finance, signedUsd, useAccounts, type ImportRow } from '@/lib/finance';
import { readStatement } from '@/lib/finance/csv';
import { pickStatement } from '@/lib/finance/files';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function Import() {
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Read a bank file' }} />
      <Page />
    </FinanceScreen>
  );
}

function Page() {
  const { account: id } = useLocalSearchParams<{ account: string }>();
  const accounts = useAccounts();
  const [file, setFile] = useState<{ name: string; rows: ImportRow[]; unread: number } | null>(null);
  const [busy, setBusy] = useState(false);
  if (accounts.error) return <ErrorNote message={accounts.error} onRetry={accounts.reload} />;
  if (!accounts.data) return <Loading />;
  const a = accounts.data.find((x) => x.id === id);
  if (!a || a.link_id) return <Empty icon="card-outline" title={a ? 'This account comes in by itself' : 'Choose an account first'} action={<Button title="Accounts" onPress={() => router.replace('/finance/accounts')} />} />;

  const pick = () =>
    attempt(async () => {
      const f = await pickStatement();
      if (f) setFile({ name: f.name, ...readStatement(f.text, a.kind) });
    });
  const add = async () => {
    setBusy(true);
    const r = await attempt(() => finance.importRows(a.id, file!.rows));
    setBusy(false);
    invalidate('finance');
    if (!r) return;
    notify(`${r.added} added`, r.skipped ? `${r.skipped} ${r.skipped === 1 ? 'was' : 'were'} already here.` : '');
    router.replace('/finance/transactions');
  };
  const days = (file?.rows ?? []).map((r) => r.date).sort();
  return (
    <>
      <Txt variant="h2">{a.name}</Txt>
      <Card style={{ marginTop: space.md }}>
        <Txt variant="small" style={{ marginBottom: space.sm }}>On the {a.kind === 'card' ? 'card company' : 'bank'}’s website, find the transactions and choose Download or Export, as CSV. Then choose that file here. It’s fine if it overlaps one you’ve read before: nothing is added twice.</Txt>
        <Button small icon="cloud-upload-outline" title={file ? 'Choose another file' : 'Choose the file'} variant={file ? 'secondary' : 'primary'} style={{ alignSelf: 'flex-start' }} onPress={pick} />
      </Card>
      {file ? (
        <>
          <Txt variant="h3" style={{ marginTop: space.lg }}>{file.rows.length} transactions, {formatDate(parseLocalDate(days[0]), { year: true })} to {formatDate(parseLocalDate(days[days.length - 1]), { year: true })}</Txt>
          <Txt variant="small" style={{ marginBottom: space.sm }}>Check the first few: {a.kind === 'card' ? 'purchases' : 'money going out'} should have a minus sign.</Txt>
          <Group>
            {file.rows.slice(0, 6).map((r, i, l) => <ListItem key={i} title={r.payee || '(no name)'} subtitle={formatDate(parseLocalDate(r.date))} right={<Txt variant="h3">{signedUsd(r.amount)}</Txt>} last={i === l.length - 1} />)}
          </Group>
          {file.unread ? <Note icon="alert-circle-outline">{file.unread} line{file.unread === 1 ? '' : 's'} couldn’t be read and won’t be added.</Note> : null}
          <Row wrap style={{ marginTop: space.md }}>
            <Button icon="checkmark" title={`Add them to ${a.name}`} loading={busy} onPress={add} />
            <Button variant="ghost" icon="swap-vertical-outline" title="The signs are backwards" onPress={() => setFile({ ...file, rows: file.rows.map((r) => ({ ...r, amount: -r.amount })) })} />
          </Row>
        </>
      ) : null}
    </>
  );
}
