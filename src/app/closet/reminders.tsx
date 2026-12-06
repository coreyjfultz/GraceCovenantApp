import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { ReminderForm, ReminderRow } from '@/components/closet/parts';
import { Button, Group, Loading, Screen, Section, Txt } from '@/components/ui';
import { useCloset } from '@/lib/closet/store';
import { ymd } from '@/lib/closet/today';
import type { Reminder } from '@/lib/closet/types';
import { confirm } from '@/lib/dialogs';
import { space } from '@/lib/theme';

export default function Reminders() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prayer reminders' }} />
      <List />
    </Screen>
  );
}

function List() {
  const { reminders, ready, addReminder, update, remove, toggleReminder } = useCloset();
  const [form, setForm] = useState<Reminder | 'new' | null>(null);
  const [showDone, setShowDone] = useState(false);
  if (!ready) return <Loading />;
  const today = ymd(new Date());
  const open = reminders.filter((r) => !r.done_at);
  const now = open.filter((r) => r.due <= today);
  const later = open.filter((r) => r.due > today);
  const done = reminders.filter((r) => r.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)).slice(0, 30);
  const del = async (r: Reminder) => {
    if (await confirm('Delete this reminder?', r.title, 'Delete', true)) remove(r.id);
  };
  const press = (r: Reminder) => (r.entry_id ? router.push({ pathname: '/closet/entry/[id]', params: { id: r.entry_id } }) : setForm(r));
  const rows = (list: Reminder[]) => (
    <Group>
      {list.map((r, i) => <ReminderRow key={r.id} r={r} onDone={() => toggleReminder(r)} onPress={() => press(r)} onDelete={() => del(r)} last={i === list.length - 1} />)}
    </Group>
  );

  return (
    <>
      <Txt variant="muted">
        For days that matter and things you mean to do: pray before a hard conversation, fast on a Friday, write to a missionary. With a time, a notification comes then; without one, it shows on Today. The daily reminder to pray is in Settings.
      </Txt>
      {form ? (
        <Section>
          <ReminderForm
            initial={form === 'new' ? {} : form}
            saveLabel={form === 'new' ? 'Add reminder' : 'Save'}
            onCancel={() => setForm(null)}
            onSave={async (f) => {
              if (form === 'new') await addReminder(f);
              else await update<Reminder>(form.id, (r) => ({ ...r, ...f, done_at: null }));
              setForm(null);
            }}
          />
        </Section>
      ) : (
        <Button icon="add" title="New reminder" style={{ marginTop: space.md }} onPress={() => setForm('new')} />
      )}
      {now.length ? <Section title="Today">{rows(now)}</Section> : null}
      {later.length ? <Section title="Coming up">{rows(later)}</Section> : null}
      {!open.length && !form ? <Txt variant="small" style={{ marginTop: space.xl }}>No reminders. Add one here, or from something on your prayer list.</Txt> : null}
      {done.length ? (
        <Section title="Done" action={<Button small variant="ghost" title={showDone ? 'Hide' : 'Show'} onPress={() => setShowDone(!showDone)} />}>
          {showDone ? rows(done) : null}
        </Section>
      ) : null}
    </>
  );
}
