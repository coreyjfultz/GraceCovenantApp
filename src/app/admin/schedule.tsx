import * as Clipboard from 'expo-clipboard';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { FillPill, StatusIcon } from '@/components/serve/parts';
import { Button, Card, Chip, Empty, ErrorNote, Icon, Loading, Note, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type VolunteerOpportunity } from '@/lib/data';
import { notify } from '@/lib/dialogs';
import { formatDate, formatLongDate, formatTime } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Schedule() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Serving schedule' }} />
      <Allowed to="serving">
        <Dashboard />
      </Allowed>
    </Screen>
  );
}

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** The schedule as text, for the bulletin, an email or a group message. */
function scheduleText(list: VolunteerOpportunity[]) {
  const days = new Map<string, VolunteerOpportunity[]>();
  for (const o of list) days.set(dayKey(o.starts_at), [...(days.get(dayKey(o.starts_at)) ?? []), o]);
  return [...days.values()]
    .map((os) => `${formatLongDate(new Date(os[0].starts_at))}\n${os.map((o) => `  ${formatTime(new Date(o.starts_at))}  ${o.title}: ${o.volunteers?.length ? o.volunteers.join(', ') : '(needed)'}`).join('\n')}`)
    .join('\n\n');
}

function Dashboard() {
  const { colors } = useTheme();
  const { data, error, reload } = useAsync(() => api.listOpportunities(), [], ['volunteer']);
  const [weeks, setWeeks] = useState<'2' | '4' | '8' | 'all'>('4');
  const [ministry, setMinistry] = useState<string | null>(null);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const now = new Date().getTime();
  const until = weeks === 'all' ? Infinity : now + Number(weeks) * 7 * 86400000;
  const inRange = data.filter((o) => new Date(o.starts_at).getTime() <= until);
  const ministries = [...new Set(data.map((o) => o.ministry || '').filter(Boolean))].sort();
  const shown = inRange.filter((o) => !ministry || o.ministry === ministry);
  const open = shown.reduce((n, o) => n + Math.max(0, o.slots - (o.filled ?? 0)), 0);
  const waiting = shown.flatMap((o) => (o.people ?? []).filter((p) => p.status === 'asked'));
  const cant = shown.flatMap((o) => (o.people ?? []).filter((p) => p.status === 'declined').map((p) => ({ p, o })));
  const soon = shown.filter((o) => new Date(o.starts_at).getTime() < now + 7 * 86400000 && (o.filled ?? 0) < o.slots);
  const days = new Map<string, VolunteerOpportunity[]>();
  for (const o of shown) days.set(dayKey(o.starts_at), [...(days.get(dayKey(o.starts_at)) ?? []), o]);
  const open_ = (o: VolunteerOpportunity) => router.push({ pathname: '/admin/opportunity', params: { id: o.id } });

  return (
    <>
      <Row wrap>
        <Button icon="add" title="New need" onPress={() => router.push('/admin/opportunity')} />
        <Button variant="secondary" icon="gift-outline" title="Supplies" onPress={() => router.push({ pathname: '/volunteer', params: { tab: 'supplies' } })} />
        <Button
          variant="secondary"
          icon="copy-outline"
          title="Copy the schedule"
          disabled={!shown.length}
          onPress={async () => {
            await Clipboard.setStringAsync(scheduleText(shown));
            notify('Copied', 'Paste it into the bulletin, an email or a group message.');
          }}
        />
      </Row>

      <Segmented value={weeks} onChange={setWeeks} options={[{ value: '2', label: '2 weeks' }, { value: '4', label: '4 weeks' }, { value: '8', label: '8 weeks' }, { value: 'all', label: 'All' }]} style={{ marginTop: space.lg }} />
      {ministries.length > 1 ? (
        <Row wrap style={{ marginTop: space.md }}>
          <Chip label="All ministries" selected={!ministry} onPress={() => setMinistry(null)} />
          {ministries.map((m) => <Chip key={m} label={m} selected={ministry === m} onPress={() => setMinistry(m)} />)}
        </Row>
      ) : null}

      <Row wrap style={{ marginTop: space.md }} gap={space.sm}>
        <Stat label="needs" value={shown.length} />
        <Stat label={open === 1 ? 'spot open' : 'spots open'} value={open} color={open ? colors.danger : colors.success} />
        <Stat label="no answer yet" value={waiting.length} color={waiting.length ? colors.accent : undefined} />
        <Stat label="can’t make it" value={cant.length} color={cant.length ? colors.danger : undefined} />
      </Row>

      {soon.length || cant.length ? (
        <Section title="Needs attention">
          {soon.map((o) => (
            <Note key={o.id} icon="alert-circle-outline">
              {o.title}, {formatDate(new Date(o.starts_at), { weekday: true })}: {o.slots - (o.filled ?? 0)} more needed.
            </Note>
          ))}
          {cant.map(({ p, o }) => (
            <Note key={`${o.id}-${p.user_id}`} icon="close-circle-outline">
              {p.name} can’t make {o.title}, {formatDate(new Date(o.starts_at), { weekday: true })}.
            </Note>
          ))}
        </Section>
      ) : null}

      {!shown.length ? <Empty icon="calendar-outline" title="Nothing on the schedule" message="Add a need, once or repeating: nursery every Sunday, greeters, the sound desk, cleaning." /> : null}

      {[...days.values()].map((os) => (
        <Section key={dayKey(os[0].starts_at)} title={formatLongDate(new Date(os[0].starts_at))}>
          <Card style={{ paddingVertical: 4 }}>
            {os.map((o, i) => (
              <Pressable key={o.id} onPress={() => open_(o)} style={({ pressed }) => [styles.row, { borderBottomColor: colors.border, borderBottomWidth: i === os.length - 1 ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.6 : 1 }]}>
                <Txt variant="small" style={{ width: 64 }}>{formatTime(new Date(o.starts_at))}</Txt>
                <View style={{ flex: 1 }}>
                  <Row gap={6}>
                    <Txt variant="h3" style={{ flex: 1 }}>{o.title}</Txt>
                    <FillPill o={o} />
                  </Row>
                  {o.people?.length || o.others?.length ? (
                    <Row wrap gap={10} style={{ marginTop: 2 }}>
                      {(o.people ?? []).map((p) => (
                        <Row key={p.user_id} gap={3}>
                          <StatusIcon status={p.status} />
                          <Txt variant="small" color={p.status === 'declined' ? colors.textMuted : colors.text} style={p.status === 'declined' ? { textDecorationLine: 'line-through' } : null}>{p.name}</Txt>
                        </Row>
                      ))}
                      {(o.others ?? []).map((n) => (
                        <Row key={n} gap={3}>
                          <StatusIcon status="confirmed" />
                          <Txt variant="small" color={colors.text}>{n}</Txt>
                        </Row>
                      ))}
                    </Row>
                  ) : (
                    <Txt variant="small" color={colors.danger}>No one yet</Txt>
                  )}
                </View>
                <Icon name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))}
          </Card>
        </Section>
      ))}
      <Txt variant="small" style={{ marginTop: space.lg }}>
        <StatusIcon status="confirmed" /> serving · <StatusIcon status="asked" /> asked, no answer yet · <StatusIcon status="declined" /> can’t make it
      </Txt>
    </>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color?: string }) {
  const { colors } = useTheme();
  return (
    <Card style={{ paddingVertical: space.sm, paddingHorizontal: space.md, flexBasis: '40%', flexGrow: 1 }}>
      <Txt variant="h2" color={color ?? colors.text}>{value}</Txt>
      <Txt variant="small">{label}</Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 10 },
});
