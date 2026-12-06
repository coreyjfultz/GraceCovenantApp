import { router } from 'expo-router';
import { View } from 'react-native';

import { Pill } from '@/components/pastoral/parts';
import { Button, Card, Icon, Row, Section, Txt } from '@/components/ui';
import { formatDate, formatTime24, parseLocalDate } from '@/lib/format';
import { ymd } from '@/lib/pastoral/rhythm';
import { usePastoral } from '@/lib/pastoral/store';
import type { Service, ServiceType } from '@/lib/pastoral/types';
import { newService, readiness, totalMinutes, typeInfo, upcoming } from '@/lib/services/plan';
import { space, useTheme } from '@/lib/theme';

export const whenLabel = (s: Pick<Service, 'date' | 'time'>) =>
  `${formatDate(parseLocalDate(s.date), { weekday: true, year: parseLocalDate(s.date).getFullYear() !== new Date().getFullYear() })}${s.time ? ` · ${formatTime24(s.time)}` : ''}`;

/** Who leads, in a line: "Tom Reed and Ben Ellis". */
export const leadersLine = (s: Service) =>
  s.parts
    .filter((p) => p.kind === 'assigned')
    .map((p) => p.leader?.name)
    .filter(Boolean)
    .join(' and ');

/** Make a plan for a service and open it. */
export function usePlanService() {
  const { services, rhythm, save } = usePastoral();
  return async (type: ServiceType, date: string) => {
    const s = await save(newService(type, date, { services, rhythm }));
    router.push({ pathname: '/services/[id]', params: { id: s.id } });
  };
}

/** The bulletin for the coming Lord's Day, planning that service first if it isn't yet. */
export function useOpenBulletin() {
  const { services, rhythm, save } = usePastoral();
  return async () => {
    const { planned, next } = upcoming(services, 'lords-day');
    const s = planned ?? (next ? await save(newService('lords-day', next, { services, rhythm })) : null);
    if (s) router.push({ pathname: '/services/[id]/bulletin', params: { id: s.id } });
  };
}

export function ServiceCard({ s, compact }: { s: Service; compact?: boolean }) {
  const { colors } = useTheme();
  const todo = readiness(s);
  const scripture = s.parts.find((p) => (p.kind === 'scripture' || p.kind === 'call') && p.passage);
  const sermon = s.parts.find((p) => p.kind === 'sermon' && p.passage);
  const leaders = leadersLine(s);
  const open = () => router.push({ pathname: '/services/[id]', params: { id: s.id } });
  const isToday = s.date === ymd(new Date());
  return (
    <Card onPress={open}>
      <Row gap={6}>
        <Txt variant="h3" style={{ flex: 1 }}>{s.title}</Txt>
        {todo.length ? <Pill label={`${todo.length} to do`} /> : <Pill label="Ready" color={colors.success} />}
      </Row>
      <Txt variant="small">{whenLabel(s)} · {totalMinutes(s.parts)} min</Txt>
      <View style={{ marginTop: space.sm, gap: 3 }}>
        {s.theme ? <Txt variant="small" color={colors.text}><Icon name="bookmark-outline" size={13} color={colors.accent} /> {s.theme}{s.week ? ` · week ${s.week}` : ''}</Txt> : null}
        {scripture ? <Txt variant="small" color={colors.text}><Icon name="book-outline" size={13} color={colors.accent} /> {scripture.passage}</Txt> : null}
        {sermon ? <Txt variant="small" color={colors.text}><Icon name="mic-outline" size={13} color={colors.accent} /> {sermon.passage}</Txt> : null}
        {leaders ? <Txt variant="small" color={colors.text}><Icon name="people-outline" size={13} color={colors.accent} /> {leaders}</Txt> : null}
      </View>
      {!compact && todo.length ? (
        <View style={{ marginTop: space.sm, gap: 2 }}>
          {todo.slice(0, 4).map((t) => <Txt key={t} variant="small">• {t}</Txt>)}
          {todo.length > 4 ? <Txt variant="small">• and {todo.length - 4} more</Txt> : null}
        </View>
      ) : null}
      <Row wrap style={{ marginTop: space.md }}>
        <Button small variant="secondary" icon="create-outline" title="Open the plan" onPress={open} />
        {isToday || s.run ? <Button small icon="play" title={s.run && !s.run.ended_at ? 'Back to leading' : 'Lead it'} onPress={() => router.push({ pathname: '/services/[id]/lead', params: { id: s.id } })} /> : null}
      </Row>
    </Card>
  );
}

/** On the Pastor's Desk: the services of the coming week, and what is left to do for them. */
export function ServicesWeek() {
  const { services } = usePastoral();
  const plan = usePlanService();
  const now = new Date();
  const soon = ymd(new Date(now.getTime() + 7 * 86400000));
  const items = (['prayer', 'lords-day'] as ServiceType[])
    .map((t) => ({ type: t, ...upcoming(services, t, now) }))
    .filter((x) => (x.planned ? x.planned.date <= soon : x.next && x.next <= soon))
    .sort((a, b) => (a.planned?.date ?? a.next!).localeCompare(b.planned?.date ?? b.next!));
  if (!items.length) return null;
  return (
    <Section title="Services this week" action={<Button small variant="ghost" title="Services" onPress={() => router.push('/services')} />}>
      <View style={{ gap: space.sm }}>
        {items.map((x) =>
          x.planned ? (
            <ServiceCard key={x.type} s={x.planned} compact />
          ) : (
            <Card key={x.type}>
              <Txt variant="h3">{typeInfo(x.type).title}</Txt>
              <Txt variant="small">{whenLabel({ date: x.next!, time: typeInfo(x.type).time })} · not planned yet</Txt>
              <Button small icon="add" title="Plan it" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => plan(x.type, x.next!)} />
            </Card>
          ),
        )}
      </View>
    </Section>
  );
}
