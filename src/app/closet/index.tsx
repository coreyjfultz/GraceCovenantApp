import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EntryRow, ReminderRow, SuggestedWeek } from '@/components/closet/parts';
import { Button, Card, Chip, Field, Group, Icon, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { openBible } from '@/lib/bible/state';
import { allowClosetNotifications } from '@/lib/closet/alerts';
import { useCloset } from '@/lib/closet/store';
import { entriesFor, GUIDE, psalmFor, remindersFor, ymd } from '@/lib/closet/today';
import { formatLongDate, formatTime24 } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

export default function Closet() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prayer closet' }} />
      <Today />
    </Screen>
  );
}

function Today() {
  const { entries, reminders, journal, settings, ready, uid, addEntry, togglePrayed, toggleReminder, setSettings } = useCloset();
  const { colors } = useTheme();
  const [adding, setAdding] = useState('');
  if (!ready) return <Loading />;
  const now = new Date();
  const today = ymd(now);
  const list = entriesFor(now, entries);
  const prayed = list.filter((e) => e.last_prayed === today).length;
  const due = remindersFor(now, reminders);
  const open = entries.filter((e) => !e.answered_at);
  const answered = entries.length - open.length;
  const psalm = psalmFor(now);
  const add = async () => {
    const title = adding.trim();
    if (!title) return;
    setAdding('');
    const e = await addEntry({ title });
    router.push({ pathname: '/closet/entry/[id]', params: { id: e.id, fresh: '1' } });
  };

  return (
    <>
      <Txt variant="label" color={colors.accent}>Prayer closet</Txt>
      <Txt variant="title">{formatLongDate(now)}</Txt>
      <Txt variant="serif" style={{ marginTop: space.sm }}>
        “But thou, when thou prayest, enter into thy closet, and when thou hast shut thy door, pray to thy Father which is in secret.” Matthew 6:6
      </Txt>
      <Row gap={4} style={{ marginTop: space.sm }}>
        <Icon name="lock-closed" size={12} color={colors.textMuted} />
        <Txt variant="small">{uid ? 'Private: only you can read what is here, not even the pastor.' : 'Private, and kept on this device. Sign in to keep it on your other devices too.'}</Txt>
      </Row>

      <Row wrap style={{ marginTop: space.md }}>
        <Chip icon="list-outline" label={`My prayer list · ${open.length}`} onPress={() => router.push('/closet/list')} />
        <Chip icon="book-outline" label={`Journal${journal.length ? ` · ${journal.length}` : ''}`} onPress={() => router.push('/closet/journal')} />
        <Chip icon="sparkles-outline" label={`Answered${answered ? ` · ${answered}` : ''}`} onPress={() => router.push('/closet/answered')} />
        <Chip icon="alarm-outline" label="Reminders" onPress={() => router.push('/closet/reminders')} />
        <Chip icon="options-outline" label="Settings" onPress={() => router.push('/closet/settings')} />
      </Row>

      {settings.guide_on ? (
        <Section title="A way to pray">
          <Card>
            {GUIDE.map((g, i) => (
              <View key={g.title} style={{ marginTop: i ? space.sm : 0 }}>
                <Txt variant="h3">{g.title}</Txt>
                <Txt variant="small" color={colors.text}>{g.text} <Txt variant="small" color={colors.accent}>{g.ref}</Txt></Txt>
              </View>
            ))}
            <Row wrap style={{ marginTop: space.md }}>
              <Button small variant="secondary" icon="book-outline" title={`Pray ${psalm.label}`} onPress={() => openBible(psalm)} />
            </Row>
          </Card>
        </Section>
      ) : null}

      {due.length ? (
        <Section title="Reminders">
          <Group>
            {due.map((r, i) => <ReminderRow key={r.id} r={r} onDone={() => toggleReminder(r)} onPress={() => router.push(r.entry_id ? { pathname: '/closet/entry/[id]', params: { id: r.entry_id } } : '/closet/reminders')} last={i === due.length - 1} />)}
          </Group>
        </Section>
      ) : null}

      <Section title={list.length ? `Today’s prayer list · ${prayed} of ${list.length}` : 'Today’s prayer list'}>
        {list.length ? (
          <Group>
            {list.map((e, i) => <EntryRow key={e.id} e={e} onToggle={() => togglePrayed(e)} last={i === list.length - 1} />)}
          </Group>
        ) : (
          <Txt variant="small">
            {entries.length
              ? 'No one is on today’s list. Choose days for the people and things on your list, or pray through the whole list.'
              : 'Add the people and things you pray for: family, friends, those who don’t yet know Christ, the church, missionaries, your own needs. Each can be on every day’s list, or on certain days.'}
          </Txt>
        )}
        {list.length && prayed === list.length ? (
          <Row gap={6} style={{ marginTop: space.sm }}>
            <Icon name="sparkles" size={16} color={colors.success} />
            <Txt variant="small" color={colors.success} style={{ fontWeight: '600' }}>Amen. “The effectual fervent prayer of a righteous man availeth much.” James 5:16</Txt>
          </Row>
        ) : null}
        {!open.length ? <SuggestedWeek /> : null}
        <Row style={{ marginTop: space.md, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field value={adding} onChangeText={setAdding} placeholder="Add someone or something to pray for" onSubmitEditing={add} returnKeyType="done" style={{ marginBottom: 0 }} />
          </View>
          <Button icon="add" title="Add" onPress={add} disabled={!adding.trim()} />
        </Row>
      </Section>

      <Row wrap style={{ marginTop: space.lg }}>
        <Button variant="secondary" icon="create-outline" title="Write in my journal" onPress={() => router.push({ pathname: '/closet/journal/[id]', params: { id: 'new' } })} />
        {!settings.daily_on ? (
          <Button
            variant="ghost"
            icon="alarm-outline"
            title={`Remind me to pray each day at ${formatTime24(settings.daily_time)}`}
            onPress={async () => {
              if (await allowClosetNotifications()) await setSettings((s) => ({ ...s, daily_on: true }));
              router.push('/closet/settings');
            }}
          />
        ) : null}
      </Row>
    </>
  );
}
