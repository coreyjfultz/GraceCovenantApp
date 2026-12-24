import { router, Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';

import { FinanceScreen } from '@/components/finance/parts';
import { Button, Card, ErrorNote, Field, Group, Icon, ListItem, Loading, Note, Row, Section, Segmented, Txt } from '@/components/ui';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { finance, usd, useAccounts, type Account, type BankLink } from '@/lib/finance';
import { timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Accounts() {
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Accounts & connections' }} />
      <Page />
    </FinanceScreen>
  );
}

function Page() {
  const { colors } = useTheme();
  const accounts = useAccounts();
  const con = useAsync(() => finance.connections(), [], ['finance']);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [page, setPage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const start = async (id?: string) => {
    setBusy('link');
    const url = await attempt(() => finance.startLink(id));
    setBusy(null);
    if (url) setPage(url);
  };
  const finish = async () => {
    setBusy('finish');
    const r = await attempt(() => finance.finishLink());
    setBusy(null);
    if (!r) return;
    invalidate('finance');
    if (r.problem) notify('Not linked', r.problem);
    if (r.linked.length) notify(`${r.linked.join(', ')} linked`, 'The past transactions come in over the next few minutes, or a few hours for a busy account.');
    if (r.linked.length || r.problem) setPage(null);
    else if (r.waiting) notify('Not finished yet', 'Finish on the bank’s sign-in page first, until it says you’re done.');
    else setPage(null);
  };
  const sync = async () => {
    setBusy('sync');
    const r = await attempt(() => finance.syncNow());
    setBusy(null);
    invalidate('finance');
    if (r) notify('Up to date', `${r.transactions} new transaction${r.transactions === 1 ? '' : 's'}, ${r.gifts} new gift${r.gifts === 1 ? '' : 's'}.`);
  };
  const unlink = async (l: BankLink) => {
    if (!(await confirm(`Unlink ${l.institution || 'this bank'}?`, 'New transactions stop coming in. What is already here stays.', 'Unlink', true))) return;
    await attempt(() => finance.unlink(l.id));
    invalidate('finance');
  };
  const c = con.data;

  return (
    <>
      <Section title="Accounts" style={{ marginTop: 0 }} action={<Button small variant="ghost" icon="add" title="Add" onPress={() => setEditing('new')} />}>
        {accounts.error ? <ErrorNote message={accounts.error} onRetry={accounts.reload} /> : null}
        {editing ? <Editor key={editing === 'new' ? 'new' : editing.id} a={editing === 'new' ? undefined : editing} done={() => setEditing(null)} /> : null}
        {accounts.data?.map((a) => (
          <Card key={a.id} style={{ marginBottom: space.sm }}>
            <Row>
              <Icon name={a.kind === 'card' ? 'card-outline' : 'business-outline'} size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Txt variant="h3">{a.name}{a.last4 ? ` …${a.last4}` : ''}</Txt>
                <Txt variant="small">{a.link_id ? 'Comes in by itself' : 'By hand, or from the bank’s file'}</Txt>
              </View>
              {a.balance !== null && a.link_id ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt variant="h3">{usd(a.balance)}</Txt>
                  <Txt variant="small">{a.kind === 'card' ? 'owed' : 'balance'}</Txt>
                </View>
              ) : null}
            </Row>
            <Row wrap style={{ marginTop: space.sm }}>
              <Button small variant="ghost" title="Transactions" onPress={() => router.push({ pathname: '/finance/transactions', params: { account: a.id } })} />
              {!a.link_id ? <Button small variant="ghost" icon="cloud-upload-outline" title="Read a bank file" onPress={() => router.push({ pathname: '/finance/import', params: { account: a.id } })} /> : null}
              <Button small variant="ghost" title="Change" onPress={() => setEditing(a)} />
            </Row>
          </Card>
        ))}
        {accounts.data && !accounts.data.length && !editing ? <Txt variant="small">Link the bank and cards below and they appear here, or add them and read in the files you download from the bank.</Txt> : null}
      </Section>

      {con.error ? <ErrorNote message={con.error} onRetry={con.reload} /> : null}
      {!c ? con.loading ? <Loading /> : null : (
        <>
          <Section title="Bank and cards">
            {c.bank.test && c.bank.on ? <Note icon="flask-outline">Test mode: only Plaid’s pretend banks can be linked.</Note> : null}
            {page ? (
              <Card style={{ marginBottom: space.sm }}>
                <Txt variant="h3">Sign in to the bank</Txt>
                <Txt variant="small" style={{ marginBottom: space.sm }}>This opens Plaid’s own secure page, where you choose the bank or American Express and sign in. The church’s app never sees the password, and it can only look: it can’t move money.</Txt>
                <Row wrap>
                  <Button small icon="lock-closed-outline" title="Open the sign-in page" onPress={() => WebBrowser.openBrowserAsync(page).catch(() => {})} />
                  <Button small variant="secondary" icon="checkmark" title="I’ve finished" loading={busy === 'finish'} onPress={finish} />
                  <Button small variant="ghost" title="Cancel" onPress={() => setPage(null)} />
                </Row>
              </Card>
            ) : null}
            {c.bank.links.length ? (
              <Group style={{ marginBottom: space.sm }}>
                {c.bank.links.map((l, i, all) => (
                  <ListItem
                    key={l.id}
                    icon={l.error ? 'alert-circle-outline' : 'link-outline'}
                    iconColor={l.error ? colors.danger : undefined}
                    title={l.institution || 'Bank'}
                    subtitle={l.error === 'signin' ? 'The bank wants you to sign in again' : (l.error ?? (l.synced_at ? `Last checked ${timeAgo(l.synced_at)}` : 'Not checked yet'))}
                    right={
                      <Row gap={0}>
                        {l.error === 'signin' ? <Button small title="Sign in" onPress={() => start(l.id)} /> : null}
                        <Button small variant="ghost" title="Unlink" onPress={() => unlink(l)} />
                      </Row>
                    }
                    last={i === all.length - 1}
                  />
                ))}
              </Group>
            ) : null}
            {c.bank.on ? (
              !page ? <Button small icon="add" title="Link a bank or card" loading={busy === 'link'} style={{ alignSelf: 'flex-start' }} onPress={() => start()} /> : null
            ) : (
              <Note>Linking isn’t turned on yet: it needs the church’s Plaid account on the server (docs/FINANCES.md). Until then, download a CSV file from the bank or card’s website and use “Read a bank file” above.</Note>
            )}
          </Section>

          <Section title="Online giving">
            <Group>
              <ListItem
                icon={c.stripe.error ? 'alert-circle-outline' : 'heart-outline'}
                iconColor={c.stripe.error ? colors.danger : undefined}
                title={c.stripe.on ? 'Stripe is connected' : 'Stripe isn’t connected yet'}
                subtitle={c.stripe.error ?? (c.stripe.on ? `${c.stripe.test ? 'Test gifts only. ' : ''}${c.stripe.synced_at ? `Last checked ${timeAgo(c.stripe.synced_at)}` : 'The first gifts come in within ten minutes'}` : 'Needs a read-only key from the church’s Stripe on the server (docs/FINANCES.md)')}
                last
              />
            </Group>
          </Section>
          {c.stripe.on || c.bank.links.length ? <Button small variant="secondary" icon="refresh" title="Check for new ones now" loading={busy === 'sync'} style={{ alignSelf: 'flex-start', marginTop: space.lg }} onPress={sync} /> : null}
        </>
      )}
    </>
  );
}

function Editor({ a, done }: { a?: Account; done: () => void }) {
  const [name, setName] = useState(a?.name ?? '');
  const [kind, setKind] = useState<Account['kind']>(a?.kind ?? 'bank');
  const [last4, setLast4] = useState(a?.last4 ?? '');
  const save = async () => {
    if (!(await attempt(() => finance.saveAccount({ id: a?.id, name, kind, last4 }).then(() => true)))) return;
    invalidate('finance');
    done();
  };
  return (
    <Card style={{ marginBottom: space.md }}>
      {!a?.link_id ? <Segmented<Account['kind']> value={kind} onChange={setKind} options={[{ value: 'bank', label: 'Bank account' }, { value: 'card', label: 'Credit card' }]} style={{ marginBottom: space.md }} /> : null}
      <Field label="Name" value={name} onChangeText={setName} placeholder={kind === 'card' ? 'American Express' : 'Church checking'} maxLength={80} />
      {!a?.link_id ? <Field label="Last four digits" value={last4} onChangeText={(v) => setLast4(v.replace(/[^0-9A-Za-z]/g, '').slice(0, 4))} placeholder="1005" maxLength={4} hint="Only these four, never the whole number. If you link it later, it’s known by them." /> : null}
      <Row wrap>
        <Button small title="Save" icon="checkmark" disabled={!name.trim()} onPress={save} />
        <Button small variant="ghost" title="Cancel" onPress={done} />
        {a && !a.link_id ? (
          <Button
            small
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              if (!(await confirm(`Delete ${a.name}?`, 'All of its transactions are deleted too, and no longer count in the budget. This can’t be undone.', 'Delete', true))) return;
              await attempt(() => finance.deleteAccount(a.id));
              invalidate('finance');
              done();
            }}
          />
        ) : null}
      </Row>
    </Card>
  );
}
