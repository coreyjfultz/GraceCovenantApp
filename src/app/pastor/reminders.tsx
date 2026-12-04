import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { DeskScreen, ReminderRow } from '@/components/pastoral/parts';
import { Button, Card, Chip, Field, Group, Loading, Row, Section, Segmented, Txt } from '@/components/ui';
import { confirm, notify } from '@/lib/dialogs';
import { formatTime24 } from '@/lib/format';
import { addDays, dueLabel, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Reminder, Repeat } from '@/lib/pastoral/types';
import { space } from '@/lib/theme';

export default function Reminders() {
  return (
    <>
      <Stack.Screen options={{ title: 'Reminders' }} />
      <DeskScreen>
        <ReminderList />
      </DeskScreen>
    </>
  );
}

const WHEN = [
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
  { label: 'In a month', days: 30 },
];
const TIMES = ['09:00', '12:00', '15:00', '19:00'];

type Form = { title: string; notes: string; due: string; time: string; repeat: Repeat; person_id: string | null; request_id: string | null };

function ReminderList() {
  usePastoralSync();
  const params = useLocalSearchParams<{ title?: string; person_id?: string; request_id?: string; edit?: string }>();
  const { reminders, people, ready, addReminder, update, remove, toggleReminder } = usePastoral();
  const blank = (): Form => ({ title: '', notes: '', due: ymd(addDays(new Date(), 1)), time: '', repeat: 'none', person_id: null, request_id: null });
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  // Opened from a person, a prayer request or the Today page.
  useEffect(() => {
    if (!ready) return;
    if (params.edit) {
      const r = reminders.find((x) => x.id === params.edit);
      if (r) {
        setEditing(r.id);
        setForm({ title: r.title, notes: r.notes, due: r.due, time: r.time ?? '', repeat: r.repeat, person_id: r.person_id, request_id: r.request_id });
      }
    } else if (params.title || params.person_id) {
      setForm({ ...blank(), title: params.title ?? '', person_id: params.person_id || null, request_id: params.request_id || null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, params.edit, params.title, params.person_id, params.request_id]);

  if (!ready) return <Loading />;
  const today = ymd(new Date());
  const open = reminders.filter((r) => !r.done_at);
  const now = open.filter((r) => r.due <= today);
  const later = open.filter((r) => r.due > today);
  const done = reminders.filter((r) => r.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)).slice(0, 30);
  const person = (id: string | null) => people.find((p) => p.id === id) ?? null;
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const saveForm = async () => {
    if (!form?.title.trim()) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.due)) return notify('Which day?', 'Use the form 2026-12-13.');
    if (form.time && !/^\d{1,2}:\d{2}$/.test(form.time)) return notify('What time?', 'Use the form 14:30, or leave it empty for the morning note.');
    const fields = { title: form.title.trim(), notes: form.notes.trim(), due: form.due, time: form.time ? form.time.padStart(5, '0') : null, repeat: form.repeat, person_id: form.person_id, request_id: form.request_id };
    if (editing) await update<Reminder>(editing, (r) => ({ ...r, ...fields, done_at: null }));
    else await addReminder(fields);
    setForm(null);
    setEditing(null);
  };
  const edit = (r: Reminder) => {
    setEditing(r.id);
    setForm({ title: r.title, notes: r.notes, due: r.due, time: r.time ?? '', repeat: r.repeat, person_id: r.person_id, request_id: r.request_id });
  };
  const del = async (r: Reminder) => {
    if (await confirm('Delete this reminder?', r.title, 'Delete', true)) remove(r.id);
  };
  const row = (list: Reminder[]) => (
    <Group>
      {list.map((r, i) => <ReminderRow key={r.id} r={r} person={person(r.person_id)} onDone={() => toggleReminder(r)} onPress={() => edit(r)} onDelete={() => del(r)} last={i === list.length - 1} />)}
    </Group>
  );

  return (
    <>
      <Txt variant="muted">
        Things to do and people to check on. A reminder with a time sends a notification then; one without a time is mentioned in your morning note that day.
      </Txt>
      {!form ? <Button icon="add" title="New reminder" style={{ marginTop: space.md }} onPress={() => { setEditing(null); setForm(blank()); }} /> : null}

      {form ? (
        <Card style={{ marginTop: space.md }}>
          <Field label="Remind me to" value={form.title} onChangeText={(t) => set({ title: t })} placeholder="Call Ruth Bennett after her surgery" autoFocus={!form.title} />
          {form.person_id && person(form.person_id) ? <Txt variant="small" style={{ marginTop: -space.md, marginBottom: space.md }}>About {person(form.person_id)!.name}</Txt> : null}
          <Txt variant="label" style={{ marginBottom: 6 }}>When</Txt>
          <Row wrap>
            {WHEN.map((w) => {
              const d = ymd(addDays(new Date(), w.days));
              return <Chip key={w.label} label={w.label} selected={form.due === d} onPress={() => set({ due: d })} />;
            })}
          </Row>
          <Field value={form.due} onChangeText={(t) => set({ due: t })} placeholder="YYYY-MM-DD" hint={/^\d{4}-\d{2}-\d{2}$/.test(form.due) ? dueLabel(form.due) : 'Or type a date'} style={{ marginTop: space.sm }} />
          <Txt variant="label" style={{ marginBottom: 6 }}>Time</Txt>
          <Row wrap>
            <Chip label="In the morning note" selected={!form.time} onPress={() => set({ time: '' })} />
            {TIMES.map((t) => <Chip key={t} label={formatTime24(t)} selected={form.time === t} onPress={() => set({ time: t })} />)}
          </Row>
          <Field value={form.time} onChangeText={(t) => set({ time: t })} placeholder="Or a time, e.g. 14:30" style={{ marginTop: space.sm }} />
          <Txt variant="label" style={{ marginBottom: 6 }}>Repeat</Txt>
          <Segmented value={form.repeat} onChange={(v) => set({ repeat: v })} options={[{ value: 'none', label: 'Once' }, { value: 'weekly', label: 'Every week' }, { value: 'monthly', label: 'Every month' }]} style={{ marginBottom: space.lg }} />
          <Field label="Notes (optional)" value={form.notes} onChangeText={(t) => set({ notes: t })} multiline style={{ minHeight: 80 }} />
          <Row>
            <Button title={editing ? 'Save' : 'Add reminder'} icon="checkmark" onPress={saveForm} disabled={!form.title.trim()} />
            <Button title="Cancel" variant="ghost" onPress={() => { setForm(null); setEditing(null); }} />
          </Row>
        </Card>
      ) : null}

      {now.length ? <Section title="Today">{row(now)}</Section> : null}
      {later.length ? <Section title="Coming up">{row(later)}</Section> : null}
      {!open.length && !form ? <Txt variant="small" style={{ marginTop: space.xl }}>Nothing to remember. Add a reminder here, or from someone’s page or a prayer request.</Txt> : null}
      {done.length ? (
        <Section title="Done" action={<Button small variant="ghost" title={showDone ? 'Hide' : 'Show'} onPress={() => setShowDone(!showDone)} />}>
          {showDone ? row(done) : null}
        </Section>
      ) : null}
    </>
  );
}
