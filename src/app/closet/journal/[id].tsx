import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';

import { LiveField } from '@/components/LiveField';
import { Button, Chip, Empty, Loading, Row, Screen, Txt } from '@/components/ui';
import { parseReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { useCloset } from '@/lib/closet/store';
import { addDays, ymd } from '@/lib/closet/today';
import type { JournalEntry } from '@/lib/closet/types';
import { confirm } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

export default function JournalScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Journal' }} />
      <Editor />
    </Screen>
  );
}

function Editor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { journal, entries, ready, addJournal, update, remove } = useCloset();
  const { colors } = useTheme();
  const made = useRef(false);

  // "new": make the entry, then show it in place of this screen.
  useEffect(() => {
    if (id !== 'new' || !ready || made.current) return;
    made.current = true;
    addJournal().then((j) => router.replace({ pathname: '/closet/journal/[id]', params: { id: j.id } }));
  }, [id, ready, addJournal]);

  const j = journal.find((x) => x.id === id);
  if (!ready || id === 'new') return <Loading />;
  if (!j) return <Empty icon="book-outline" title="This entry isn’t here" message="It may have been deleted on another device." action={<Button title="Journal" onPress={() => router.replace('/closet/journal')} />} />;

  const set = (patch: Partial<JournalEntry>) => update<JournalEntry>(j.id, (x) => ({ ...x, ...patch }));
  const entry = j.entry_id ? entries.find((e) => e.id === j.entry_id) : null;
  const ref = j.passage ? parseReference(j.passage) : null;
  const today = ymd(new Date());
  const yesterday = ymd(addDays(new Date(), -1));
  const del = async () => {
    if (!(await confirm('Delete this entry?', j.title || formatDate(parseLocalDate(j.date), { year: true }), 'Delete', true))) return;
    await remove(j.id);
    router.back();
  };
  // A journal entry nobody wrote in is removed when you leave it.
  const blank = !j.title.trim() && !j.body.trim() && !j.passage.trim();

  return (
    <>
      <Txt variant="label" color={colors.accent}>{formatDate(parseLocalDate(j.date), { weekday: true, year: true })}</Txt>
      <Row wrap style={{ marginTop: space.xs, marginBottom: space.md }}>
        <Chip label="Today" selected={j.date === today} onPress={() => set({ date: today })} />
        <Chip label="Yesterday" selected={j.date === yesterday} onPress={() => set({ date: yesterday })} />
      </Row>
      <LiveField value={j.title} onCommit={(t) => set({ title: t })} placeholder="Title (optional)" />
      <LiveField value={j.body} onCommit={(t) => set({ body: t })} multiline autoFocus={blank} placeholder="Write your prayer, or what is on your heart…" style={{ minHeight: 320, fontSize: 17, lineHeight: 25 }} />
      <LiveField label="A passage (optional)" value={j.passage} onCommit={(t) => set({ passage: t.trim() })} placeholder="Psalm 62" />
      <Row wrap>
        {ref ? <Button small variant="secondary" icon="book-outline" title={`Open ${j.passage}`} onPress={() => openBible(ref)} /> : null}
        {entry ? <Button small variant="secondary" icon="hand-left-outline" title={entry.title} onPress={() => router.push({ pathname: '/closet/entry/[id]', params: { id: entry.id } })} /> : null}
      </Row>
      <Row style={{ marginTop: space.xl }}>
        <Button variant="secondary" icon="checkmark" title="Done" onPress={() => (blank ? remove(j.id).then(() => router.back()) : router.back())} />
        <Button variant="ghost" icon="trash-outline" title="Delete" onPress={del} />
      </Row>
      <Txt variant="small" style={{ marginTop: space.md }}>Saved as you write. Only you can read it.</Txt>
    </>
  );
}
