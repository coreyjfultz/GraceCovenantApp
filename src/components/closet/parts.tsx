import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Field, Icon, IconButton, Row, Segmented, Txt } from '@/components/ui';
import { useCloset } from '@/lib/closet/store';
import { addDays, daysLabel, entriesFor, remindersFor, ymd } from '@/lib/closet/today';
import type { Entry, Reminder, Repeat } from '@/lib/closet/types';
import { EVERY_DAY, SUGGESTED_WEEK } from '@/lib/closet/types';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { formatTime24 } from '@/lib/format';
import { dueLabel } from '@/lib/pastoral/rhythm';
import { space, useTheme } from '@/lib/theme';

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Someone or something on the prayer list, with a tick for "I prayed today". */
export function EntryRow({ e, last, onToggle, showDays }: { e: Entry; last?: boolean; onToggle?: () => void; showDays?: boolean }) {
  const { colors } = useTheme();
  const prayed = e.last_prayed === ymd(new Date());
  const sub = [e.category, showDays ? daysLabel(e.days) : '', e.request_from ? `from ${e.request_from}` : ''].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      {onToggle ? (
        <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: prayed }} aria-checked={prayed} accessibilityLabel={`Prayed for ${e.title}`}>
          <Icon name={prayed ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={prayed ? colors.success : colors.textMuted} />
        </Pressable>
      ) : null}
      <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/closet/entry/[id]', params: { id: e.id } })}>
        <Txt variant="h3" style={prayed ? { color: colors.textMuted } : null}>{e.title}</Txt>
        {sub ? <Txt variant="small">{sub}</Txt> : null}
        {e.notes ? <Txt variant="small" color={colors.text} numberOfLines={2}>{e.notes}</Txt> : null}
      </Pressable>
      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </View>
  );
}

export function ReminderRow({ r, onDone, onPress, onDelete, last }: { r: Reminder; onDone: () => void; onPress?: () => void; onDelete?: () => void; last?: boolean }) {
  const { colors } = useTheme();
  const repeat = { none: '', daily: 'every day', weekly: 'every week', monthly: 'every month' }[r.repeat];
  const bits = [r.done_at ? `Done ${dueLabel(r.done_at.slice(0, 10))}` : dueLabel(r.due), r.time && !r.done_at ? formatTime24(r.time) : '', repeat].filter(Boolean);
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

/** Every day, some weekdays, or not on a day. */
export function DayPicker({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  const every = days.length === 7;
  const toggle = (d: number) => {
    // From "every day", tapping a day means "just this day".
    if (every) return onChange([d]);
    onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  };
  return (
    <View>
      <Row wrap>
        <Chip label="Every day" selected={every} onPress={() => onChange([...EVERY_DAY])} />
        {SHORT.map((label, d) => <Chip key={d} label={label} selected={!every && days.includes(d)} onPress={() => toggle(d)} />)}
        <Chip label="Not on a day" selected={!days.length} onPress={() => onChange([])} />
      </Row>
    </View>
  );
}

const WHEN = [
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
  { label: 'In a month', days: 30 },
];
const TIMES = ['07:00', '12:00', '18:00', '21:00'];

export type ReminderFields = { title: string; notes: string; due: string; time: string | null; repeat: Repeat };

/** Add or change a reminder. */
export function ReminderForm({ initial, onSave, onCancel, saveLabel = 'Add reminder' }: { initial: Partial<ReminderFields>; onSave: (f: ReminderFields) => void; onCancel: () => void; saveLabel?: string }) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [due, setDue] = useState(initial.due ?? ymd(new Date()));
  const [time, setTime] = useState(initial.time ?? '');
  const [repeat, setRepeat] = useState<Repeat>(initial.repeat ?? 'none');
  const save = () => {
    if (!title.trim()) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return notify('Which day?', 'Use the form 2026-12-13.');
    if (time && !/^\d{1,2}:\d{2}$/.test(time)) return notify('What time?', 'Use the form 14:30, or leave it empty.');
    onSave({ title: title.trim(), notes: notes.trim(), due, time: time ? time.padStart(5, '0') : null, repeat });
  };
  return (
    <Card>
      <Field label="Remind me to" value={title} onChangeText={setTitle} placeholder="Pray for Mom before her surgery" autoFocus={!title} />
      <Txt variant="label" style={{ marginBottom: 6 }}>When</Txt>
      <Row wrap>
        {WHEN.map((w) => {
          const d = ymd(addDays(new Date(), w.days));
          return <Chip key={w.label} label={w.label} selected={due === d} onPress={() => setDue(d)} />;
        })}
      </Row>
      <Field value={due} onChangeText={setDue} placeholder="YYYY-MM-DD" hint={/^\d{4}-\d{2}-\d{2}$/.test(due) ? dueLabel(due) : 'Or type a date'} style={{ marginTop: space.sm }} />
      <Txt variant="label" style={{ marginBottom: 6 }}>Time</Txt>
      <Row wrap>
        <Chip label="No notification" selected={!time} onPress={() => setTime('')} />
        {TIMES.map((t) => <Chip key={t} label={formatTime24(t)} selected={time === t} onPress={() => setTime(t)} />)}
      </Row>
      <Field value={time} onChangeText={setTime} placeholder="Or a time, e.g. 14:30" hint={time ? 'A notification comes then.' : 'It shows on Today that day.'} style={{ marginTop: space.sm }} />
      <Txt variant="label" style={{ marginBottom: 6 }}>Repeat</Txt>
      <Segmented value={repeat} onChange={setRepeat} options={[{ value: 'none', label: 'Once' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} style={{ marginBottom: space.lg }} />
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline style={{ minHeight: 70 }} />
      <Row>
        <Button title={saveLabel} icon="checkmark" onPress={save} disabled={!title.trim()} />
        <Button title="Cancel" variant="ghost" onPress={onCancel} />
      </Row>
    </Card>
  );
}

/** On the Home tab: today's prayer list in a line, opening the prayer closet. */
export function ClosetCard() {
  const { entries, reminders, ready } = useCloset();
  const { colors } = useTheme();
  if (!ready) return null;
  const now = new Date();
  const list = entriesFor(now, entries);
  const prayed = list.filter((e) => e.last_prayed === ymd(now)).length;
  const due = remindersFor(now, reminders).length;
  const line = !entries.length
    ? 'Your own private prayer list, reminders and journal.'
    : list.length
      ? prayed === list.length
        ? `All ${list.length} on today’s list prayed for. Amen.`
        : `${list.length - prayed} of ${list.length} on today’s list still to pray for.`
      : 'No one on today’s list.';
  return (
    <Card style={{ marginTop: space.md }} onPress={() => router.push('/closet')}>
      <Row>
        <Icon name="lock-closed-outline" size={18} color={colors.accent} />
        <Txt variant="h3" style={{ flex: 1 }}>Prayer closet</Txt>
        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
      </Row>
      <Txt variant="small" color={colors.text} style={{ marginTop: 4 }}>
        {line}
        {due ? ` ${due} reminder${due === 1 ? '' : 's'} today.` : ''}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.lg },
});

/**
 * "Start with a suggested week": one or two subjects for each day (SUGGESTED_WEEK), added to the
 * member's list in one tap. Shown while the list is empty; `compact` is the small link for a list
 * that already has things on it.
 */
export function SuggestedWeek({ compact }: { compact?: boolean }) {
  const { colors } = useTheme();
  const { entries, addSuggestedWeek } = useCloset();
  const [busy, setBusy] = useState(false);
  const have = new Set(entries.filter((e) => !e.answered_at).map((e) => e.title.trim().toLowerCase()));
  const missing = SUGGESTED_WEEK.filter((s) => !have.has(s.title.toLowerCase()));
  if (!missing.length) return null;
  const add = async () => {
    if (compact && !(await confirm('Add the suggested week?', `${missing.length} subject${missing.length === 1 ? '' : 's'}, one or two for each day of the week. Anything already on your list isn’t added twice.`, 'Add them'))) return;
    setBusy(true);
    const n = await attempt(addSuggestedWeek);
    setBusy(false);
    if (n) notify(`Added ${n} to your list`, 'Each is on its own day of the week. Tap one to change its day, add a note, or remove it.');
  };
  if (compact) return <Button variant="ghost" icon="calendar-outline" title="Add the suggested week" onPress={add} disabled={busy} style={{ alignSelf: 'flex-start' }} />;
  const byDay = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, titles: SUGGESTED_WEEK.filter((s) => s.days.includes(d)).map((s) => s.title) }));
  return (
    <Card style={{ marginTop: space.md }}>
      <Txt variant="h3">Start with a suggested week</Txt>
      <Txt variant="small" style={{ marginTop: 4 }}>One or two things to pray for each day, the same rhythm our pastor prays through. Add your own people alongside them.</Txt>
      <View style={{ marginTop: space.sm, gap: 4 }}>
        {byDay.map(({ d, titles }) => (
          <Row key={d} gap={8} style={{ alignItems: 'flex-start' }}>
            <Txt variant="small" color={colors.accent} style={{ width: 34, fontWeight: '600' }}>{SHORT[d]}</Txt>
            <Txt variant="small" color={colors.text} style={{ flex: 1 }}>{titles.join('; ')}</Txt>
          </Row>
        ))}
      </View>
      <Row wrap style={{ marginTop: space.md }}>
        <Button icon="add" title="Add these to my list" onPress={add} disabled={busy} />
      </Row>
    </Card>
  );
}
