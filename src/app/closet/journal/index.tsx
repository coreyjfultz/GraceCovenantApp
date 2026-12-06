import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Field, Loading, Screen, Section, Txt } from '@/components/ui';
import { useCloset } from '@/lib/closet/store';
import type { JournalEntry } from '@/lib/closet/types';
import { formatDate, MONTHS, parseLocalDate } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

export default function Journal() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prayer journal' }} />
      <Entries />
    </Screen>
  );
}

function Entries() {
  const { journal, ready } = useCloset();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  if (!ready) return <Loading />;
  const shown = journal.filter((j) => !q.trim() || `${j.title} ${j.body} ${j.passage}`.toLowerCase().includes(q.trim().toLowerCase()));
  // By month, newest first.
  const months = new Map<string, JournalEntry[]>();
  for (const j of shown) {
    const d = parseLocalDate(j.date);
    const k = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    months.set(k, [...(months.get(k) ?? []), j]);
  }

  return (
    <>
      <Txt variant="muted">Write your prayers, what God is teaching you, and how He answers. Only you can read it.</Txt>
      <Button icon="create-outline" title="New entry" style={{ marginTop: space.md }} onPress={() => router.push({ pathname: '/closet/journal/[id]', params: { id: 'new' } })} />
      {journal.length > 5 ? <Field value={q} onChangeText={setQ} placeholder="Search your journal" style={{ marginTop: space.md, marginBottom: 0 }} /> : null}
      {[...months.entries()].map(([month, list]) => (
        <Section key={month} title={month}>
          {list.map((j) => (
            <Card key={j.id} style={{ marginBottom: space.sm }} onPress={() => router.push({ pathname: '/closet/journal/[id]', params: { id: j.id } })}>
              <Txt variant="small" color={colors.accent}>{formatDate(parseLocalDate(j.date), { weekday: true })}{j.passage ? ` · ${j.passage}` : ''}</Txt>
              <Txt variant="h3" numberOfLines={1}>{j.title || j.body.split('\n')[0] || 'Untitled'}</Txt>
              {j.body && j.title ? <Txt variant="small" color={colors.text} numberOfLines={3}>{j.body}</Txt> : null}
            </Card>
          ))}
        </Section>
      ))}
      {!journal.length ? (
        <Txt variant="small" style={{ marginTop: space.xl }}>
          Nothing yet. Many have found it a help to write their prayers down: it keeps the mind from wandering, and in time it becomes a record of God’s faithfulness.
        </Txt>
      ) : null}
      {journal.length && !shown.length ? <Txt variant="small" style={{ marginTop: space.lg }}>Nothing matches.</Txt> : null}
    </>
  );
}
