import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { amount, Progress } from '@/components/serve/parts';
import { Button, Card, Chip, Field, Group, IconButton, Row, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { api, type SupplyNeed } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

const UNITS = ['rolls', 'packs', 'boxes', 'cans', 'bags', 'bottles', 'dozen'];

export default function SupplyForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const all = useAsync(() => api.listSupplyNeeds(true), [], ['supplies']);
  const n = id ? all.data?.find((x) => x.id === id) : undefined;
  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Supply need' : 'New supply need' }} />
      <Allowed to="serving">
        {id && !n ? <Txt variant="muted">{all.loading ? 'Loading…' : 'This isn’t here any more.'}</Txt> : <Editor key={n?.id ?? 'new'} n={n} />}
        {!id && all.data?.some((x) => x.closed) ? <Closed list={all.data.filter((x) => x.closed)} /> : null}
      </Allowed>
    </Screen>
  );
}

function Editor({ n }: { n?: SupplyNeed }) {
  const { colors } = useTheme();
  const [f, setF] = useState({
    title: n?.title ?? '',
    details: n?.details ?? '',
    quantity: n?.quantity ? String(n.quantity) : '',
    unit: n?.unit ?? '',
    needed_by: n?.needed_by ?? '',
    ministry: n?.ministry ?? '',
    closed: n?.closed ?? false,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const run = async (fn: () => Promise<void>) => {
    await attempt(fn);
    invalidate('supplies');
  };

  const save = async () => {
    if (f.needed_by && !/^\d{4}-\d{2}-\d{2}$/.test(f.needed_by)) return notify('Needed by when?', 'Use a date like 2026-12-20, or leave it empty.');
    setBusy(true);
    const ok = await attempt(async () => {
      await api.saveSupplyNeed({
        id: n?.id,
        title: f.title.trim(),
        details: f.details.trim() || null,
        quantity: Number(f.quantity) > 0 ? Math.round(Number(f.quantity)) : null,
        unit: f.unit.trim() || null,
        needed_by: f.needed_by || null,
        ministry: f.ministry.trim() || null,
        closed: f.closed,
      });
      return true;
    });
    setBusy(false);
    if (!ok) return;
    invalidate('supplies');
    router.back();
  };

  return (
    <>
      <Field label="What’s needed" value={f.title} onChangeText={set('title')} placeholder="Paper towels" />
      <Row gap={space.md}>
        <Field label="How many (optional)" value={f.quantity} onChangeText={set('quantity')} keyboardType="number-pad" placeholder="12" style={{ minWidth: 110 }} />
        <Field label="Of what" value={f.unit} onChangeText={set('unit')} placeholder="rolls" style={{ minWidth: 140 }} />
      </Row>
      <Row wrap style={{ marginTop: -space.sm, marginBottom: space.lg }}>
        {UNITS.map((u) => <Chip key={u} label={u} selected={f.unit === u} onPress={() => set('unit')(u)} />)}
      </Row>
      <Field label="Needed by (optional)" value={f.needed_by} onChangeText={set('needed_by')} placeholder="YYYY-MM-DD" hint={/^\d{4}-\d{2}-\d{2}$/.test(f.needed_by) ? formatDate(parseLocalDate(f.needed_by), { weekday: true, year: true }) : undefined} />
      <Field label="Ministry (optional)" value={f.ministry} onChangeText={set('ministry')} placeholder="Facilities, Hospitality, Kitchen…" />
      <Field label="Details (optional)" value={f.details} onChangeText={set('details')} multiline placeholder="Brand, size, where to leave it" />
      {n ? (
        <Group style={{ marginBottom: space.lg }}>
          <ToggleRow label="Closed" hint="Off the members’ list: we have enough, or it’s no longer needed." value={f.closed} onChange={set('closed')} last />
        </Group>
      ) : null}
      <Button title={n ? 'Save' : 'Post it'} icon="checkmark" disabled={!f.title.trim() || busy} loading={busy} onPress={save} />

      {n ? (
        <Section title="Who’s bringing what">
          {n.quantity ? (
            <View style={{ marginBottom: space.md }}>
              <Progress value={n.pledged ?? 0} total={n.quantity} />
              <Txt variant="small" style={{ marginTop: 4 }}>
                {n.pledged ?? 0} of {amount(n.quantity, n.unit)} promised · {n.received ?? 0} received
              </Txt>
            </View>
          ) : null}
          {n.pledges?.length ? (
            <Card>
              {n.pledges.map((p) => (
                <Row key={p.id} style={{ paddingVertical: 6 }}>
                  <IconButton
                    name={p.received_at ? 'checkmark-circle' : 'ellipse-outline'}
                    color={p.received_at ? colors.success : colors.textMuted}
                    label={p.received_at ? 'Received' : 'Mark received'}
                    onPress={() => run(() => api.markPledgeReceived(p.id, !p.received_at))}
                  />
                  <View style={{ flex: 1 }}>
                    <Txt variant="h3">{p.name} · {amount(p.quantity, n.unit)}</Txt>
                    <Txt variant="small">{p.received_at ? `Received ${formatDate(new Date(p.received_at))}` : 'Not received yet'}{p.note ? ` · “${p.note}”` : ''}</Txt>
                  </View>
                  <IconButton
                    name="close"
                    size={18}
                    color={colors.textMuted}
                    label={`Take ${p.name}’s promise off`}
                    onPress={async () => {
                      if (await confirm(`Take ${p.name}’s promise off?`, n.title, 'Take off')) run(() => api.removePledge(p.id));
                    }}
                  />
                </Row>
              ))}
            </Card>
          ) : (
            <Txt variant="small">No one yet.</Txt>
          )}
          <Txt variant="small" style={{ marginTop: space.sm }}>Tap the circle when something comes in.</Txt>
        </Section>
      ) : null}

      {n ? (
        <Button
          variant="ghost"
          icon="trash-outline"
          title="Delete"
          style={{ alignSelf: 'flex-start', marginTop: space.lg }}
          onPress={async () => {
            if (!(await confirm('Delete this supply need?', 'The promises made for it are deleted too. To keep them, close it instead.', 'Delete', true))) return;
            if (await attempt(() => api.deleteSupplyNeed(n.id).then(() => true))) {
              invalidate('supplies');
              router.back();
            }
          }}
        />
      ) : null}
    </>
  );
}

function Closed({ list }: { list: SupplyNeed[] }) {
  return (
    <Section title="Closed">
      {list.map((n) => (
        <Card key={n.id} style={{ marginBottom: space.sm }} onPress={() => router.push({ pathname: '/admin/supply', params: { id: n.id } })}>
          <Txt variant="h3">{n.title}</Txt>
          <Txt variant="small">{amount(n.received ?? 0, n.unit)} received from {n.pledges?.length ?? 0} {n.pledges?.length === 1 ? 'person' : 'people'}</Txt>
        </Card>
      ))}
    </Section>
  );
}
