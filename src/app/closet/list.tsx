import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EntryRow, SuggestedWeek } from '@/components/closet/parts';
import { Button, Field, Group, Loading, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { useCloset } from '@/lib/closet/store';
import type { Entry } from '@/lib/closet/types';
import { WEEKDAYS } from '@/lib/format';
import { space } from '@/lib/theme';

export default function PrayerList() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'My prayer list' }} />
      <List />
    </Screen>
  );
}

function List() {
  const { entries, ready, addEntry, togglePrayed } = useCloset();
  const [by, setBy] = useState<'day' | 'category'>('day');
  const [adding, setAdding] = useState('');
  const [q, setQ] = useState('');
  if (!ready) return <Loading />;
  const open = entries.filter((e) => !e.answered_at).filter((e) => !q.trim() || `${e.title} ${e.notes} ${e.category}`.toLowerCase().includes(q.trim().toLowerCase()));
  const add = async () => {
    const title = adding.trim();
    if (!title) return;
    setAdding('');
    const e = await addEntry({ title });
    router.push({ pathname: '/closet/entry/[id]', params: { id: e.id, fresh: '1' } });
  };

  const groups: { title: string; list: Entry[] }[] =
    by === 'day'
      ? [
          { title: 'Every day', list: open.filter((e) => e.days.length === 7) },
          ...WEEKDAYS.map((name, d) => ({ title: `${name}s`, list: open.filter((e) => e.days.length < 7 && e.days.includes(d)) })),
          { title: 'Not on a day', list: open.filter((e) => !e.days.length) },
        ]
      : [...new Set(open.map((e) => e.category || 'Other'))].sort().map((c) => ({ title: c, list: open.filter((e) => (e.category || 'Other') === c) }));

  return (
    <>
      <Txt variant="muted">Everyone and everything you pray for. Choose the days for each: every day, or one or two days a week so a long list is prayed through each week.</Txt>
      <Row style={{ marginTop: space.md, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field value={adding} onChangeText={setAdding} placeholder="Add someone or something to pray for" onSubmitEditing={add} returnKeyType="done" style={{ marginBottom: 0 }} />
        </View>
        <Button icon="add" title="Add" onPress={add} disabled={!adding.trim()} />
      </Row>
      {entries.length > 8 ? <Field value={q} onChangeText={setQ} placeholder="Search your list" style={{ marginTop: space.md, marginBottom: 0 }} /> : null}
      <Segmented value={by} onChange={setBy} options={[{ value: 'day', label: 'By day' }, { value: 'category', label: 'By kind' }]} style={{ marginTop: space.md }} />

      {groups
        .filter((g) => g.list.length)
        .map((g) => (
          <Section key={g.title} title={`${g.title} · ${g.list.length}`}>
            <Group>
              {g.list.map((e, i) => <EntryRow key={e.id} e={e} onToggle={() => togglePrayed(e)} showDays={by === 'category'} last={i === g.list.length - 1} />)}
            </Group>
          </Section>
        ))}
      {!open.length && q ? <Txt variant="small" style={{ marginTop: space.xl }}>Nothing matches.</Txt> : null}
      {!open.length && !q ? (
        <>
          <Txt variant="small" style={{ marginTop: space.xl }}>Your list is empty. Add the first name above, or start with a suggested week.</Txt>
          <SuggestedWeek />
        </>
      ) : null}
      <Row wrap style={{ marginTop: space.lg }}>
        <Button variant="ghost" icon="sparkles-outline" title="Answered prayers" onPress={() => router.push('/closet/answered')} />
        {open.length && !q ? <SuggestedWeek compact /> : null}
      </Row>
    </>
  );
}
