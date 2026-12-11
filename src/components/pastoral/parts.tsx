import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card, Chip, Icon, IconButton, Row, Txt } from '@/components/ui';
import { PastorOnly } from '@/components/workshop/parts';
import type { PrayerRequest } from '@/lib/data';
import { formatTime24, timeAgo, WEEKDAYS } from '@/lib/format';
import { dueLabel, isPaused, isQuiet, morningNote, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral } from '@/lib/pastoral/store';
import type { Person, Reminder } from '@/lib/pastoral/types';
import { radius, space, useTheme } from '@/lib/theme';
import { usePreps } from '@/lib/workshop/preps';

/** A Pastor's Desk page: for pastors only, and wider than usual on a computer. */
export function DeskScreen({ children, maxWidth = 760 }: { children: ReactNode; maxWidth?: number }) {
  const { colors } = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: space.xxl * 2 }} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth, alignSelf: 'center', padding: space.lg }}>
        <PastorOnly>{children}</PastorOnly>
      </View>
    </ScrollView>
  );
}

export function DayChips({ value, onChange, days, allowNone, noneLabel = 'None' }: { value: number | null; onChange: (d: number | null) => void; days?: number[]; allowNone?: boolean; noneLabel?: string }) {
  return (
    <Row wrap>
      {allowNone ? <Chip label={noneLabel} selected={value === null} onPress={() => onChange(null)} /> : null}
      {(days ?? [0, 1, 2, 3, 4, 5, 6]).map((d) => (
        <Chip key={d} label={WEEKDAYS[d].slice(0, 3)} selected={value === d} onPress={() => onChange(d)} />
      ))}
    </Row>
  );
}

export function PersonRow({ p, requests = [], onPrayed, last }: { p: Person; requests?: PrayerRequest[]; onPrayed?: () => void; last?: boolean }) {
  const { colors } = useTheme();
  const prayed = p.last_prayed === ymd(new Date());
  return (
    <View style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      {onPrayed ? (
        <Pressable onPress={onPrayed} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: prayed }} aria-checked={prayed} accessibilityLabel={`Prayed for ${p.name}`}>
          <Icon name={prayed ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={prayed ? colors.success : colors.textMuted} />
        </Pressable>
      ) : null}
      <Pressable style={{ flex: 1, gap: 2 }} onPress={() => router.push({ pathname: '/pastor/people/[id]', params: { id: p.id } })}>
        <Txt variant="h3">{p.name}</Txt>
        {p.household ? <Txt variant="small">{p.household}</Txt> : null}
        {p.notes ? <Txt variant="small" color={colors.text} numberOfLines={2}>{p.notes}</Txt> : null}
        {requests.map((r) => (
          <Txt key={r.id} variant="small" color={colors.accent} numberOfLines={2}>Asked {timeAgo(r.created_at)}: {r.body}</Txt>
        ))}
      </Pressable>
      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </View>
  );
}

export function ReminderRow({ r, person, onDone, onPress, onDelete, last }: { r: Reminder; person?: Person | null; onDone: () => void; onPress?: () => void; onDelete?: () => void; last?: boolean }) {
  const { colors } = useTheme();
  const bits = [r.done_at ? `Done ${dueLabel(r.done_at.slice(0, 10))}` : dueLabel(r.due), r.time && !r.done_at ? formatTime24(r.time) : '', r.repeat !== 'none' ? (r.repeat === 'weekly' ? 'every week' : 'every month') : '', person?.name ?? ''].filter(Boolean);
  return (
    <View style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <Pressable onPress={onDone} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: !!r.done_at }} aria-checked={!!r.done_at} accessibilityLabel={`Done: ${r.title}`}>
        <Icon name={r.done_at ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={r.done_at ? colors.success : colors.textMuted} />
      </Pressable>
      <Pressable style={{ flex: 1 }} onPress={onPress} disabled={!onPress}>
        <Txt variant="h3" style={r.done_at ? { color: colors.textMuted, textDecorationLine: 'line-through' } : null}>{r.title}</Txt>
        <Txt variant="small">{bits.join(' · ')}</Txt>
        {r.notes ? <Txt variant="small" color={colors.text} numberOfLines={2}>{r.notes}</Txt> : null}
      </Pressable>
      {onDelete ? <IconButton name="trash-outline" size={18} color={colors.textMuted} label="Delete reminder" onPress={onDelete} /> : null}
    </View>
  );
}

export function Pill({ label, color }: { label: string; color?: string }) {
  const { colors } = useTheme();
  const c = color ?? colors.accent;
  return (
    <View style={{ borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1, backgroundColor: c + '22', alignSelf: 'flex-start' }}>
      <Txt variant="small" color={c} style={{ fontWeight: '700', fontSize: 11 }}>{label}</Txt>
    </View>
  );
}

/** On the Home tab, for pastors: today in a sentence or two, opening the Pastor's Desk. */
export function DeskCard() {
  const { people, reminders, rhythm, ready } = usePastoral();
  const { preps } = usePreps();
  const { colors } = useTheme();
  if (!ready) return null;
  const now = new Date();
  const quiet = isQuiet(rhythm, now);
  const note = quiet ? null : morningNote(now, { people, reminders, preps, rhythm });
  return (
    <Card style={{ marginTop: space.md }} onPress={() => router.push('/pastor')}>
      <Row>
        <Icon name="sunny-outline" size={20} color={colors.accent} />
        <Txt variant="h3" style={{ flex: 1 }}>Pastor’s Desk</Txt>
        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
      </Row>
      <Txt variant="small" color={colors.text} style={{ marginTop: 4 }}>
        {quiet ? (isPaused(rhythm, now) ? 'Paused for now. Everything is here when you want it.' : 'Your day off. Everything is here if you want it.') : note!.title.replace(/^\w+ · /, '')}
      </Txt>
      {note?.body ? <Txt variant="small" numberOfLines={3}>{note.body}</Txt> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 12, paddingHorizontal: space.lg },
});
