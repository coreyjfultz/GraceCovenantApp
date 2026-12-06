import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DayPicker, ReminderForm, ReminderRow } from '@/components/closet/parts';
import { LiveField } from '@/components/LiveField';
import { Button, Card, Chip, Empty, Field, Group, Icon, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { useCloset } from '@/lib/closet/store';
import { daysLabel, ymd } from '@/lib/closet/today';
import type { Entry, Reminder } from '@/lib/closet/types';
import { CATEGORIES } from '@/lib/closet/types';
import { confirm } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

export default function EntryScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prayer' }} />
      <EntryEditor />
    </Screen>
  );
}

const day = (d: string) => formatDate(parseLocalDate(d), { year: true });

function EntryEditor() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const { entries, reminders, ready, update, remove, addReminder, toggleReminder, addJournal, togglePrayed } = useCloset();
  const { colors } = useTheme();
  const [remind, setRemind] = useState<Reminder | 'new' | null>(null);
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState('');
  const e = entries.find((x) => x.id === id);
  if (!ready) return <Loading />;
  if (!e) return <Empty icon="hand-left-outline" title="This isn’t on your list" message="It may have been deleted on another device." action={<Button title="My prayer list" onPress={() => router.replace('/closet/list')} />} />;

  const set = (patch: Partial<Entry>) => update<Entry>(e.id, (x) => ({ ...x, ...patch }));
  const mine = reminders.filter((r) => r.entry_id === e.id && !r.done_at);
  const prayedToday = e.last_prayed === ymd(new Date());
  const markAnswered = async (alsoJournal: boolean) => {
    const now = new Date().toISOString();
    await set({ answered_at: now, answer: answer.trim() });
    setAnswering(false);
    if (alsoJournal) {
      const j = await addJournal({ title: `Answered: ${e.title}`, body: answer.trim(), entry_id: e.id });
      router.push({ pathname: '/closet/journal/[id]', params: { id: j.id } });
    }
  };
  const del = async () => {
    if (!(await confirm('Delete this from your list?', e.title, 'Delete', true))) return;
    for (const r of reminders.filter((x) => x.entry_id === e.id)) remove(r.id);
    await remove(e.id);
    router.back();
  };

  return (
    <>
      <LiveField label="Who or what" value={e.title} onCommit={(t) => set({ title: t.trim() || e.title })} autoFocus={fresh === '1' && !e.notes} />

      {e.answered_at ? (
        <Card style={{ marginBottom: space.lg }}>
          <Row gap={6}>
            <Icon name="sparkles" size={18} color={colors.success} />
            <Txt variant="h3" color={colors.success}>Answered {day(e.answered_at.slice(0, 10))}</Txt>
          </Row>
          <LiveField value={e.answer} onCommit={(t) => set({ answer: t })} multiline placeholder="How God answered" style={{ minHeight: 70, marginTop: space.sm }} />
          <Button small variant="ghost" icon="refresh" title="Not answered yet: back on my list" style={{ alignSelf: 'flex-start' }} onPress={() => set({ answered_at: null })} />
        </Card>
      ) : (
        <Row wrap style={{ marginBottom: space.lg }}>
          <Button small variant={prayedToday ? 'secondary' : 'primary'} icon={prayedToday ? 'checkmark' : 'hand-left-outline'} title={prayedToday ? 'Prayed today' : 'I prayed for this'} onPress={() => togglePrayed(e)} />
          <Button small variant="secondary" icon="sparkles-outline" title="God answered" onPress={() => setAnswering(true)} />
        </Row>
      )}

      {answering ? (
        <Card style={{ marginBottom: space.lg }}>
          <Txt variant="h3">“O give thanks unto the LORD; for he is good.”</Txt>
          <Field value={answer} onChangeText={setAnswer} multiline placeholder="How did God answer? (optional)" style={{ minHeight: 80, marginTop: space.sm }} />
          <Row wrap>
            <Button small icon="checkmark" title="Answered" onPress={() => markAnswered(false)} />
            <Button small variant="secondary" icon="book-outline" title="Answered, and write it in my journal" onPress={() => markAnswered(true)} />
            <Button small variant="ghost" title="Cancel" onPress={() => setAnswering(false)} />
          </Row>
        </Card>
      ) : null}

      <Txt variant="label" style={{ marginBottom: 6 }}>Kind</Txt>
      <Row wrap style={{ marginBottom: space.lg }}>
        {CATEGORIES.map((c) => <Chip key={c} label={c} selected={e.category === c} onPress={() => set({ category: e.category === c ? '' : c })} />)}
      </Row>

      <Txt variant="label" style={{ marginBottom: 6 }}>Pray on · {daysLabel(e.days)}</Txt>
      <DayPicker days={e.days} onChange={(days) => set({ days })} />
      <View style={{ height: space.lg }} />

      <LiveField label="What to pray for" value={e.notes} onCommit={(t) => set({ notes: t })} multiline placeholder="What is going on, what to ask, a verse to pray" style={{ minHeight: 120 }} />

      {e.request_text ? (
        <Card style={{ marginBottom: space.lg }}>
          <Txt variant="label">From the church prayer list{e.request_from ? ` · ${e.request_from}` : ''}</Txt>
          <Txt variant="serif" style={{ marginTop: space.xs }}>{e.request_text}</Txt>
        </Card>
      ) : null}

      <Section title="Reminders" action={!remind ? <Button small variant="ghost" icon="add" title="Add" onPress={() => setRemind('new')} /> : undefined}>
        {remind ? (
          <ReminderForm
            initial={remind === 'new' ? { title: `Pray for ${e.title}` } : { ...remind }}
            saveLabel={remind === 'new' ? 'Add reminder' : 'Save'}
            onCancel={() => setRemind(null)}
            onSave={async (f) => {
              if (remind === 'new') await addReminder({ ...f, entry_id: e.id });
              else await update<Reminder>(remind.id, (r) => ({ ...r, ...f, done_at: null }));
              setRemind(null);
            }}
          />
        ) : mine.length ? (
          <Group>
            {mine.map((r, i) => <ReminderRow key={r.id} r={r} onDone={() => toggleReminder(r)} onPress={() => setRemind(r)} onDelete={() => remove(r.id)} last={i === mine.length - 1} />)}
          </Group>
        ) : (
          <Txt variant="small">For a day that matters, like a surgery or an interview: a reminder to pray, at a time if you like.</Txt>
        )}
      </Section>

      <Txt variant="small" style={{ marginTop: space.xl }}>
        Added {day(e.created_at.slice(0, 10))}
        {e.prayed_count ? ` · prayed for on ${e.prayed_count} day${e.prayed_count === 1 ? '' : 's'}` : ''}
        {e.last_prayed ? `, last ${day(e.last_prayed)}` : ''}
      </Txt>
      <Button variant="ghost" icon="trash-outline" title="Delete" style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={del} />
    </>
  );
}
