import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { MemberGate } from '@/components/MemberGate';
import { ReminderPicker } from '@/components/ReminderPicker';
import { MemberPicker } from '@/components/serve/parts';
import { toggleTask } from '@/components/tasks/parts';
import { Button, Card, Chip, Empty, ErrorNote, Field, Icon, Loading, Row, Screen, Segmented, Txt } from '@/components/ui';
import { api, type NewTask, type Task } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { formatLongDate, nextSunday, parseLocalDate, toYMD } from '@/lib/format';
import { addDays } from '@/lib/pastoral/rhythm';
import { remindersLine } from '@/lib/reminders';
import { useSession } from '@/lib/session';
import { listsOf, useTasks } from '@/lib/tasks';
import { space, useTheme } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function TaskPage() {
  const { id, title, list } = useLocalSearchParams<{ id: string; title?: string; list?: string }>();
  const isNew = id === 'new';
  const { isAdmin } = useSession();
  const { all, me, data, error, loading, reload } = useTasks();
  const t = all.find((x) => x.id === id);
  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'New task' : 'Task' }} />
      <MemberGate what="tasks">
        {error && !data ? <ErrorNote message={error} onRetry={reload} />
          : !data ? <Loading />
          : t && t.created_by !== me ? <Given t={t} />
          : (t || isNew) && isAdmin ? <Editor key={t?.id ?? 'new'} t={t} title={title} list={list} lists={listsOf(all)} me={me} />
          : loading ? <Loading />
          : <Empty icon="checkbox-outline" title="This task isn’t here any more" />}
      </MemberGate>
    </Screen>
  );
}

const back = () => (router.canGoBack() ? router.back() : router.replace('/tasks'));

/** A task someone gave me: what it is, and checking it off. */
function Given({ t }: { t: Task }) {
  const { colors } = useTheme();
  const line = t.due && !t.done_at ? remindersLine(t.reminders, t.remind_time) : null;
  return (
    <>
      <Txt variant="label" color={colors.accent}>{t.list}</Txt>
      <Txt variant="title">{t.title}</Txt>
      <Card style={{ marginTop: space.lg, gap: space.sm }}>
        <Row><Icon name="person-outline" size={18} color={colors.accent} /><Txt>From {t.creator_name ?? 'the church'}</Txt></Row>
        {t.due ? <Row><Icon name="calendar-outline" size={18} color={colors.accent} /><Txt>Due {formatLongDate(parseLocalDate(t.due))}</Txt></Row> : null}
        {line ? <Row><Icon name="alarm-outline" size={18} color={colors.accent} /><Txt variant="small" style={{ flex: 1 }}>Reminders: {line}</Txt></Row> : null}
      </Card>
      {t.notes ? <Txt style={{ marginTop: space.lg }}>{t.notes}</Txt> : null}
      <Button style={{ marginTop: space.xl }} icon={t.done_at ? 'refresh' : 'checkmark'} variant={t.done_at ? 'secondary' : 'primary'} title={t.done_at ? 'Not done after all' : 'Done'} onPress={() => toggleTask(t)} />
      {!t.done_at ? <Txt variant="small" style={{ marginTop: space.sm }}>{t.creator_name ?? 'They'} will be told when you check it off.</Txt> : null}
    </>
  );
}

const WHEN: { label: string; day: () => string | null }[] = [
  { label: 'No date', day: () => null },
  { label: 'Today', day: () => toYMD(new Date()) },
  { label: 'Tomorrow', day: () => toYMD(addDays(new Date(), 1)) },
  { label: 'Sunday', day: () => nextSunday(new Date()) },
  { label: 'In a week', day: () => toYMD(addDays(new Date(), 7)) },
  { label: 'In a month', day: () => toYMD(addDays(new Date(), 30)) },
];

function Editor({ t, title, list, lists, me }: { t?: Task; title?: string; list?: string; lists: string[]; me?: string }) {
  const { colors } = useTheme();
  const [f, setF] = useState<NewTask>({
    title: t?.title ?? title ?? '', notes: t?.notes ?? '', list: t?.list ?? (list || lists[0]), due: t?.due ?? null,
    reminders: t?.reminders ?? ['0d'], remind_time: t?.remind_time ?? '08:00', repeat: t?.repeat ?? 'none', assigned_to: t?.assigned_to ?? null,
  });
  const [forName, setForName] = useState(t?.assignee_name ?? '');
  const [date, setDate] = useState(t?.due ?? '');
  const [newList, setNewList] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<NewTask>) => setF((x) => ({ ...x, ...patch }));
  const setDay = (d: string | null) => {
    setDate(d ?? '');
    set({ due: d });
  };
  const chips = [...new Set([...lists, f.list])];

  const save = async () => {
    const day = date.trim();
    if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || toYMD(parseLocalDate(day)) !== day)) return notify('Which day?', 'Use a date like 2027-03-15.');
    setBusy(true);
    const ok = await attempt(() => api.saveTask({ ...f, id: t?.id, title: f.title.trim(), notes: f.notes.trim(), list: newList?.trim() || f.list, due: day || null, repeat: day ? f.repeat : 'none' }).then(() => true));
    setBusy(false);
    if (!ok) return;
    invalidate('tasks');
    back();
  };

  return (
    <>
      <Field label="What’s to be done" value={f.title} onChangeText={(v) => set({ title: v })} placeholder="Order communion cups" maxLength={300} autoFocus={!t && !f.title} />

      <Txt variant="label" style={{ marginBottom: 6 }}>List</Txt>
      <Row wrap style={{ marginBottom: space.lg }}>
        {chips.map((l) => (
          <Chip key={l} label={l} selected={newList === null && f.list === l} onPress={() => { setNewList(null); set({ list: l }); }} />
        ))}
        <Chip icon="add" label="New list" selected={newList !== null} onPress={() => setNewList(newList === null ? '' : null)} />
      </Row>
      {newList !== null ? <Field value={newList} onChangeText={setNewList} placeholder="Name of the list: Missions, Building…" maxLength={60} autoFocus /> : null}

      <Txt variant="label" style={{ marginBottom: 6 }}>Who it’s for</Txt>
      <Row wrap style={{ marginBottom: space.lg }}>
        <Chip icon="person-outline" label="Me" selected={!f.assigned_to} onPress={() => set({ assigned_to: null })} />
        {f.assigned_to ? <Chip icon="checkmark" label={forName || 'A member'} selected onPress={() => setPicking(true)} /> : null}
        <Chip icon="person-add-outline" label={f.assigned_to ? 'Someone else' : 'Give it to someone'} onPress={() => setPicking(true)} />
      </Row>
      {f.assigned_to ? <Txt variant="small" style={{ marginTop: -space.sm, marginBottom: space.lg }}>They’ll see it in their app and be notified. You’ll be told when it’s done.</Txt> : null}

      <Txt variant="label" style={{ marginBottom: 6 }}>Due</Txt>
      <Row wrap>
        {WHEN.map((w) => <Chip key={w.label} label={w.label} selected={(date || null) === w.day()} onPress={() => setDay(w.day())} />)}
      </Row>
      <Field value={date} onChangeText={(v) => { setDate(v); set({ due: v.trim() || null }); }} placeholder="Or a date: YYYY-MM-DD" hint={/^\d{4}-\d{2}-\d{2}$/.test(date) ? formatLongDate(parseLocalDate(date)) : undefined} style={{ marginTop: space.sm }} />

      {date ? (
        <>
          <ReminderPicker
            value={f.reminders}
            time={f.remind_time}
            onChange={(reminders) => set({ reminders })}
            onTime={(remind_time) => set({ remind_time })}
            choices={['7d', '3d', '1d', '0d']}
            hint={f.assigned_to ? 'They’re notified on their phone.' : 'You’re notified on your phone.'}
          />
          <Txt variant="label" style={{ marginBottom: 6 }}>Repeat</Txt>
          <Segmented value={f.repeat} onChange={(repeat) => set({ repeat })} options={[{ value: 'none', label: 'Once' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} style={{ marginBottom: space.lg }} />
        </>
      ) : null}

      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} multiline maxLength={5000} style={{ minHeight: 80 }} />
      <Row wrap>
        <Button title={t ? 'Save' : 'Add'} icon="checkmark" disabled={!f.title.trim() || busy} loading={busy} onPress={save} />
        {t ? <Button variant="secondary" icon={t.done_at ? 'refresh' : 'checkmark-circle-outline'} title={t.done_at ? 'Not done after all' : 'Mark done'} onPress={async () => { await toggleTask(t); back(); }} /> : null}
        {t ? (
          <Button
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              if (!(await confirm('Delete this task?', t.title, 'Delete', true))) return;
              if (!(await attempt(() => api.deleteTask(t.id).then(() => true)))) return;
              invalidate('tasks');
              back();
            }}
          />
        ) : null}
      </Row>
      {t?.last_done_at && !t.done_at ? <Txt variant="small" color={colors.textMuted} style={{ marginTop: space.md }}>Last done {formatLongDate(new Date(t.last_done_at))}.</Txt> : null}
      <MemberPicker
        visible={picking}
        title="Give it to"
        empty="Only people with an approved account in the app can be given a task."
        exclude={[me ?? '', f.assigned_to ?? '']}
        onPick={(p) => {
          set({ assigned_to: p.id });
          setForName(p.full_name);
        }}
        onClose={() => setPicking(false)}
      />
    </>
  );
}
