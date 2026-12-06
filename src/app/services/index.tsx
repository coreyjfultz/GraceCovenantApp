import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DeskScreen } from '@/components/pastoral/parts';
import { leadersLine, ServiceCard, usePlanService, whenLabel } from '@/components/services/summary';
import { Button, Card, Chip, Group, ListItem, Loading, Row, Section, Txt } from '@/components/ui';
import { ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { ServiceType } from '@/lib/pastoral/types';
import { PAIRINGS, ROTATION } from '@/lib/services/banks';
import { nextPairing, nextWeek, nextWeekday, SERVICE_TYPES, typeInfo, upcoming } from '@/lib/services/plan';
import { space, useTheme } from '@/lib/theme';

export default function Services() {
  return (
    <>
      <Stack.Screen options={{ title: 'Services' }} />
      <DeskScreen maxWidth={1100}>
        <Dashboard />
      </DeskScreen>
    </>
  );
}

function Dashboard() {
  usePastoralSync();
  const { services, ready, rhythm } = usePastoral();
  const plan = usePlanService();
  const { colors } = useTheme();
  const [other, setOther] = useState(false);
  if (!ready) return <Loading />;
  const today = ymd(new Date());
  const coming = services.filter((s) => s.date >= today);
  const past = services.filter((s) => s.date < today).reverse();
  const featured = (['prayer', 'lords-day'] as ServiceType[]).map((t) => ({ type: t, ...upcoming(services, t) }));
  const featuredIds = new Set(featured.map((f) => f.planned?.id));
  const later = coming.filter((s) => !featuredIds.has(s.id));

  return (
    <>
      <Txt variant="label" color={colors.accent}>Services</Txt>
      <Txt variant="title">Plan and lead the services</Txt>
      <Txt variant="muted" style={{ marginTop: 4 }}>
        Each plan starts from your order of service, with the week’s passage and the burdens for the two men filled in from the rotations. The times are a guide, not a stopwatch.
      </Txt>
      <Row wrap style={{ marginTop: space.md }}>
        <Chip icon="people-outline" label={`Praying men · ${rhythm.praying_men.length}`} onPress={() => router.push('/services/men')} />
        <Chip icon="add" label="Another service" selected={other} onPress={() => setOther(!other)} />
      </Row>
      {other ? (
        <Card style={{ marginTop: space.md }}>
          <Txt variant="h3">Plan another service</Txt>
          <Txt variant="small" style={{ marginBottom: space.sm }}>You can change its date and name in the plan.</Txt>
          <Row wrap>
            {SERVICE_TYPES.map((t) => (
              <Button
                key={t.type}
                small
                variant="secondary"
                title={t.label}
                onPress={() => {
                  setOther(false);
                  plan(t.type, t.weekday != null ? ymd(nextWeekday(t.weekday)) : today);
                }}
              />
            ))}
          </Row>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginTop: space.lg }}>
        {featured.map((f) => (
          <View key={f.type} style={{ flexGrow: 1, flexBasis: 320 }}>
            <Txt variant="label" style={{ marginBottom: space.sm }}>Next {typeInfo(f.type).label.toLowerCase()}</Txt>
            {f.planned ? <ServiceCard s={f.planned} /> : <NotPlanned type={f.type} date={f.next!} onPlan={() => plan(f.type, f.next!)} />}
          </View>
        ))}
      </View>

      {later.length ? (
        <Section title="Also planned">
          <Group>
            {later.map((s, i) => <ListItem key={s.id} icon="calendar-outline" title={s.title} subtitle={whenLabel(s)} onPress={() => router.push({ pathname: '/services/[id]', params: { id: s.id } })} last={i === later.length - 1} />)}
          </Group>
        </Section>
      ) : null}

      {past.length ? (
        <Section title="Before">
          <Group>
            {past.slice(0, 15).map((s, i) => {
              const took = s.run?.ended_at ? Math.round((new Date(s.run.ended_at).getTime() - new Date(s.run.started_at).getTime()) / 60000) : null;
              const bits = [whenLabel(s), s.theme, leadersLine(s), took != null ? `took ${took} min` : ''].filter(Boolean);
              return <ListItem key={s.id} icon="checkmark-done-outline" iconColor={colors.textMuted} title={s.title} subtitle={bits.join(' · ')} onPress={() => router.push({ pathname: '/services/[id]', params: { id: s.id } })} last={i === Math.min(past.length, 15) - 1} />;
            })}
          </Group>
        </Section>
      ) : null}
    </>
  );
}

function NotPlanned({ type, date, onPlan }: { type: ServiceType; date: string; onPlan: () => void }) {
  const { services } = usePastoral();
  const week = type === 'prayer' ? nextWeek(services, date) : null;
  const pair = type === 'prayer' ? PAIRINGS.find((p) => p.id === nextPairing(services, date))! : null;
  return (
    <Card>
      <Txt variant="h3">{typeInfo(type).title}</Txt>
      <Txt variant="small">{whenLabel({ date, time: typeInfo(type).time })} · not planned yet</Txt>
      {week ? (
        <View style={{ marginTop: space.sm, gap: 2 }}>
          <Txt variant="small">Week {week} of the rotation: {ROTATION[week - 1].theme}, {ROTATION[week - 1].passage}</Txt>
          <Txt variant="small">Burdens: {pair!.first}; {pair!.second.charAt(0).toLowerCase() + pair!.second.slice(1)}</Txt>
        </View>
      ) : null}
      <Button small icon="add" title="Plan it" style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={onPlan} />
    </Card>
  );
}
