import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Empty, Group, Icon, IconButton, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { openBible } from '@/lib/bible/state';
import { formatLongDate, sameDay } from '@/lib/format';
import { planDayForDate, usePlan, usePlanProgress, type PlanReading } from '@/lib/plans';
import { space, useTheme } from '@/lib/theme';

export default function PlanScreen() {
  const { id = 'mcheyne' } = useLocalSearchParams<{ id: string }>();
  const plan = usePlan(id);
  const { colors } = useTheme();
  const [date, setDate] = useState(() => new Date());
  const progress = usePlanProgress(id, date.getFullYear());

  const day = plan ? planDayForDate(plan, date) : null;
  const shift = (n: number) => setDate((d) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  });

  const behind = useMemo(() => {
    if (!plan || !progress.count) return [];
    // Only look back as far as the first reading this person has checked off.
    const started = Math.min(...Object.keys(progress.done).map((k) => Number(k.split(':')[0])));
    const today = new Date();
    const list: { date: Date; missing: number }[] = [];
    for (let i = 1; i <= 30; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      if (d.getFullYear() !== today.getFullYear()) break;
      const pd = planDayForDate(plan, d);
      if (pd.day < started) break;
      const missing = pd.readings.filter((r) => !progress.isDone(pd.day, r.track)).length;
      if (missing) list.push({ date: d, missing });
    }
    return list;
  }, [plan, progress]);

  if (plan === undefined) return <Loading />;
  if (!plan || !day) return <Empty title="Reading plan not found" />;

  const total = plan.days.reduce((n, d) => n + d.readings.length, 0);
  const pct = Math.round((progress.count / total) * 100);
  const isToday = sameDay(date, new Date());
  const allDone = day.readings.every((r) => progress.isDone(day.day, r.track));

  const open = (r: PlanReading) => openBible({ book: r.book, chapter: r.chapter, verse: r.startVerse, endVerse: r.endChapter ? undefined : r.endVerse });

  return (
    <Screen>
      <Stack.Screen options={{ title: plan.title.replace(' Bible Reading Calendar', '') }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <IconButton name="chevron-back" label="Previous day" onPress={() => shift(-1)} />
        {/* Between the arrows, never pushing them off: a long date ("Wednesday, September 30") goes onto a second line. */}
        <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
          <Txt variant="label">{isToday ? 'Today' : `Day ${day.day}`}</Txt>
          <Txt variant="title" style={{ textAlign: 'center' }}>{formatLongDate(date)}</Txt>
        </View>
        <IconButton name="chevron-forward" label="Next day" onPress={() => shift(1)} />
      </Row>
      {!isToday ? <Button title="Back to today" variant="ghost" small onPress={() => setDate(new Date())} /> : null}

      {(['Family', 'Secret'] as const).map((label) => {
        const tracks = plan.tracks.filter((t) => t.label === label).map((t) => t.id);
        const readings = day.readings.filter((r) => tracks.includes(r.track));
        if (!readings.length) return null;
        return (
          <Section key={label} title={label === 'Family' ? 'Family worship' : 'Secret (private) reading'}>
            <Group>
              {readings.map((r, i) => {
                const done = progress.isDone(day.day, r.track);
                return (
                  <View key={r.track} style={[styles.reading, { borderBottomColor: colors.border, borderBottomWidth: i === readings.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                    <Pressable onPress={() => progress.toggle(day.day, r.track)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: done }} aria-checked={done} accessibilityLabel={`Mark ${r.label} as read`}>
                      <Icon name={done ? 'checkmark-circle' : 'ellipse-outline'} size={28} color={done ? colors.success : colors.textMuted} />
                    </Pressable>
                    <Pressable style={{ flex: 1 }} onPress={() => open(r)}>
                      <Txt variant="h3" style={done ? { color: colors.textMuted, textDecorationLine: 'line-through' } : undefined}>{r.label}</Txt>
                    </Pressable>
                    {r.extra?.map((x) => (
                      <Button key={x.chapter} small variant="secondary" title={`Ch. ${x.chapter}`} onPress={() => openBible(x)} />
                    ))}
                    <Button small variant="secondary" title="Read" icon="book-outline" onPress={() => open(r)} />
                  </View>
                );
              })}
            </Group>
          </Section>
        );
      })}

      {allDone ? (
        <Card style={{ marginTop: space.lg, alignItems: 'center' }}>
          <Icon name="checkmark-done-circle" size={34} color={colors.success} />
          <Txt variant="h3" style={{ marginTop: 6 }}>All four readings done</Txt>
          <Txt variant="muted" style={{ textAlign: 'center' }}>“Thy word is a lamp unto my feet, and a light unto my path.”</Txt>
        </Card>
      ) : null}

      <Section title="This year">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="h3">{progress.count} of {total} readings</Txt>
            <Txt variant="h3" color={colors.accent}>{pct}%</Txt>
          </Row>
          <View style={[styles.bar, { backgroundColor: colors.cardAlt }]}>
            <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.accent }]} />
          </View>
        </Card>
      </Section>

      {behind.length ? (
        <Section title="Catch up (last 30 days)">
          <Group>
            {behind.slice(0, 10).map((b, i) => (
              <Pressable key={b.date.toISOString()} onPress={() => setDate(b.date)} style={[styles.reading, { borderBottomColor: colors.border, borderBottomWidth: i === Math.min(9, behind.length - 1) ? 0 : StyleSheet.hairlineWidth }]}>
                <Txt variant="body" style={{ flex: 1 }}>{formatLongDate(b.date)}</Txt>
                <Txt variant="small">{b.missing} left</Txt>
                <Icon name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))}
          </Group>
        </Section>
      ) : null}

      <Section title="About this plan">
        <Txt variant="muted">{plan.description}</Txt>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  reading: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  bar: { height: 8, borderRadius: 4, marginTop: space.md, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
