import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MemberGate } from '@/components/MemberGate';
import { OpportunityCard, statusWord, StatusIcon, SupplyCard, weekLabel, whenLabel, amount } from '@/components/serve/parts';
import { Button, Card, Chip, Empty, ErrorNote, Icon, Loading, Row, Screen, Segmented, Txt } from '@/components/ui';
import { api, type VolunteerOpportunity } from '@/lib/data';
import { comingLine } from '@/lib/reminders';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

type Tab = 'needs' | 'mine' | 'supplies';

export default function Serve() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'mine' || params.tab === 'supplies' ? params.tab : 'needs');
  const { can } = useSession();
  const isAdmin = can('serving');
  const opps = useAsync(() => api.listOpportunities(), [], ['volunteer']);
  const supplies = useAsync(() => api.listSupplyNeeds(), [], ['supplies']);
  const asked = (opps.data ?? []).filter((o) => o.my_status === 'asked').length;

  return (
    <Screen refreshing={(opps.loading && !!opps.data) || (supplies.loading && !!supplies.data)} onRefresh={() => { opps.reload(); supplies.reload(); }}>
      <Stack.Screen options={{ title: 'Serve' }} />
      <Txt variant="muted" style={{ marginBottom: space.md }}>“As every man hath received the gift, even so minister the same one to another.” 1 Peter 4:10</Txt>
      {isAdmin ? (
        <Row wrap style={{ marginBottom: space.md }}>
          <Button small variant="secondary" icon="calendar-outline" title="Serving schedule" onPress={() => router.push('/admin/schedule')} />
          <Button small variant="secondary" icon="add" title="New need" onPress={() => router.push('/admin/opportunity')} />
          <Button small variant="secondary" icon="gift-outline" title="New supply need" onPress={() => router.push('/admin/supply')} />
        </Row>
      ) : null}
      <MemberGate what="serving and supplies">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'needs', label: 'Serve' },
            { value: 'mine', label: asked ? `My schedule (${asked})` : 'My schedule' },
            { value: 'supplies', label: 'Supplies' },
          ]}
          style={{ marginBottom: space.lg }}
        />
        {tab === 'needs' ? <Needs list={opps.data} loading={opps.loading} error={opps.error} reload={opps.reload} /> : null}
        {tab === 'mine' ? <Mine list={opps.data} supplies={supplies.data} /> : null}
        {tab === 'supplies' ? (
          <>
            {supplies.error ? <ErrorNote message={supplies.error} onRetry={supplies.reload} /> : null}
            {!supplies.data && supplies.loading ? <Loading /> : null}
            {supplies.data && !supplies.data.length ? <Empty icon="gift-outline" title="Nothing needed right now" message="When the church needs supplies given, they are listed here." /> : null}
            {(supplies.data ?? []).map((n) => <SupplyCard key={n.id} n={n} />)}
            {supplies.data?.length ? (
              <Button small variant="ghost" icon="heart-outline" title="Rather give money? Give online" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/giving')} />
            ) : null}
          </>
        ) : null}
      </MemberGate>
    </Screen>
  );
}

function Needs({ list, loading, error, reload }: { list?: VolunteerOpportunity[]; loading: boolean; error: string | null; reload: () => void }) {
  const [ministry, setMinistry] = useState<string | null>(null);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!list && loading) return <Loading />;
  if (list && !list.length) return <Empty icon="people-outline" title="No needs posted" message="Check back soon, or talk to a deacon about ways to serve." />;
  const ministries = [...new Set((list ?? []).map((o) => o.ministry || '').filter(Boolean))].sort();
  const shown = (list ?? []).filter((o) => !ministry || o.ministry === ministry);
  const weeks = new Map<string, VolunteerOpportunity[]>();
  for (const o of shown) {
    const k = weekLabel(o.starts_at);
    weeks.set(k, [...(weeks.get(k) ?? []), o]);
  }
  return (
    <>
      {ministries.length > 1 ? (
        <Row wrap style={{ marginBottom: space.md }}>
          <Chip label="All" selected={!ministry} onPress={() => setMinistry(null)} />
          {ministries.map((m) => <Chip key={m} label={m} selected={ministry === m} onPress={() => setMinistry(m)} />)}
        </Row>
      ) : null}
      {[...weeks.entries()].map(([week, os]) => (
        <View key={week}>
          <Txt variant="label" style={{ marginBottom: space.sm }}>{week}</Txt>
          {os.map((o) => <OpportunityCard key={o.id} o={o} />)}
        </View>
      ))}
    </>
  );
}

function Mine({ list, supplies }: { list?: VolunteerOpportunity[]; supplies?: { id: string; title: string; unit?: string | null; my_pledge?: { quantity: number; received_at?: string | null } | null }[] }) {
  const { colors } = useTheme();
  if (!list) return <Loading />;
  const mine = list.filter((o) => o.my_status);
  const asked = mine.filter((o) => o.my_status === 'asked');
  const rest = mine.filter((o) => o.my_status !== 'asked');
  const bringing = (supplies ?? []).filter((n) => n.my_pledge && !n.my_pledge.received_at);
  return (
    <>
      {asked.length ? (
        <>
          <Txt variant="label" style={{ marginBottom: space.sm }}>Asked to serve · please answer</Txt>
          {asked.map((o) => <OpportunityCard key={o.id} o={o} />)}
        </>
      ) : null}
      {rest.length ? (
        <>
          <Txt variant="label" style={{ marginBottom: space.sm, marginTop: asked.length ? space.md : 0 }}>Coming up</Txt>
          {rest.map((o) => (
            <Card key={o.id} style={{ marginBottom: space.sm, opacity: o.my_status === 'declined' ? 0.6 : 1 }}>
              <Row gap={6}>
                <StatusIcon status={o.my_status!} />
                <Txt variant="h3" style={{ flex: 1 }}>{o.title}</Txt>
              </Row>
              <Txt variant="small">{whenLabel(o)}{o.location ? ` · ${o.location}` : ''}</Txt>
              <Txt variant="small" color={o.my_status === 'declined' ? colors.danger : colors.text}>
                {statusWord(o.my_status!)}{o.volunteers && o.volunteers.length > 1 && o.my_status === 'confirmed' ? ` · with ${o.volunteers.filter((v) => v).length - 1} other${o.volunteers.length === 2 ? '' : 's'}` : ''}
              </Txt>
              {o.my_status === 'confirmed' && comingLine(new Date(o.starts_at), o.reminders, o.remind_time) ? (
                <Txt variant="small"><Icon name="alarm-outline" size={12} /> Reminders: {comingLine(new Date(o.starts_at), o.reminders, o.remind_time)}</Txt>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}
      {bringing.length ? (
        <>
          <Txt variant="label" style={{ marginBottom: space.sm, marginTop: space.md }}>You’re bringing</Txt>
          {bringing.map((n) => (
            <Card key={n.id} style={{ marginBottom: space.sm }}>
              <Txt variant="h3">{n.title}</Txt>
              <Txt variant="small">{amount(n.my_pledge!.quantity, n.unit)}</Txt>
            </Card>
          ))}
        </>
      ) : null}
      {!mine.length && !bringing.length ? (
        <Empty icon="calendar-outline" title="Nothing on your schedule" message="When you sign up to serve, or someone puts you on the schedule, it shows here." />
      ) : null}
    </>
  );
}
