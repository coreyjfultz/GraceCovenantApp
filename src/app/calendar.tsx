import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, Group, IconButton, ListItem, Row, Screen, Section, Txt } from '@/components/ui';
import { church } from '@/church.config';
import { api, type ChurchEvent } from '@/lib/data';
import { formatLongDate, formatTime, formatTime24, MONTHS, sameDay } from '@/lib/format';
import { radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function CalendarScreen() {
  const { colors } = useTheme();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selected, setSelected] = useState(() => new Date());

  const start = new Date(month);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0, 23, 59, 59);
  const { data } = useAsync(() => api.listEvents(start.toISOString(), end.toISOString()), [month.getTime()], ['events']);

  // Six weeks of seven days, each week a row of its own: seven cells of a seventh of the width each can
  // round to more than the width on a phone, and Saturday then falls to the next line.
  const weeks = useMemo(() => {
    const first = new Date(month);
    first.setDate(1 - first.getDay());
    return Array.from({ length: 6 }, (_, w) =>
      Array.from({ length: 7 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + w * 7 + i)),
    );
  }, [month]);

  const eventsOn = (d: Date) => (data ?? []).filter((e) => sameDay(new Date(e.starts_at), d));
  const servicesOn = (d: Date) => church.serviceTimes.filter((s) => s.day === d.getDay());
  const dayEvents = eventsOn(selected);
  const dayServices = servicesOn(selected);
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Calendar' }} />
      <Card style={{ padding: space.md }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
          <IconButton name="chevron-back" label="Previous month" onPress={() => shift(-1)} />
          <Txt variant="h2" style={{ flex: 1, textAlign: 'center' }}>{MONTHS[month.getMonth()]} {month.getFullYear()}</Txt>
          <IconButton name="chevron-forward" label="Next month" onPress={() => shift(1)} />
        </Row>
        <View style={styles.week}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <Text key={i} style={[styles.dow, { color: colors.textMuted }]}>{d}</Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week[0].toISOString()} style={styles.week}>
            {week.map((d) => {
              const inMonth = d.getMonth() === month.getMonth();
              const isSel = sameDay(d, selected);
              const isToday = sameDay(d, new Date());
              const n = eventsOn(d).length;
              return (
                <Pressable key={d.toISOString()} onPress={() => setSelected(d)} style={styles.cell} accessibilityLabel={formatLongDate(d)}>
                  <View style={[styles.day, isSel && { backgroundColor: colors.primary }, !isSel && isToday && { borderWidth: 1.5, borderColor: colors.primary }]}>
                    <Text style={{ color: isSel ? colors.primaryText : inMonth ? colors.text : colors.textMuted + '88', fontWeight: isToday ? '700' : '400' }}>{d.getDate()}</Text>
                  </View>
                  <View style={styles.dots}>
                    {servicesOn(d).length && inMonth ? <View style={[styles.dot, { backgroundColor: colors.textMuted + '77' }]} /> : null}
                    {n ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        <Row style={{ justifyContent: 'center', marginTop: space.sm }} gap={space.lg}>
          <Row gap={4}><View style={[styles.dot, { backgroundColor: colors.textMuted + '77' }]} /><Txt variant="small">Weekly services</Txt></Row>
          <Row gap={4}><View style={[styles.dot, { backgroundColor: colors.accent }]} /><Txt variant="small">Events</Txt></Row>
        </Row>
      </Card>

      <Section title={formatLongDate(selected)}>
        <Group>
          {dayServices.map((s, i) => (
            <ListItem key={`s${i}`} icon="time-outline" iconColor={colors.textMuted} title={s.label} subtitle={formatTime24(s.time)} last={!dayEvents.length && i === dayServices.length - 1} />
          ))}
          {dayEvents.map((e: ChurchEvent, i) => (
            <ListItem
              key={e.id}
              icon={e.signup_enabled ? 'create-outline' : 'calendar-outline'}
              iconColor={colors.accent}
              title={e.title}
              subtitle={[formatTime(new Date(e.starts_at)), e.location].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
              last={i === dayEvents.length - 1}
            />
          ))}
          {!dayEvents.length && !dayServices.length ? <ListItem title="Nothing scheduled" last /> : null}
        </Group>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  dow: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  day: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
