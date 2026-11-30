import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Empty, Field, Icon, Row, Screen, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { api } from '@/lib/data';
import { formatDate, parseLocalDate, timeAgo } from '@/lib/format';
import { useNotes, type Note } from '@/lib/notes';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

type Filter = 'all' | 'sermon' | 'bible' | 'general';
const kindOf = (n: Note): Filter => (n.sermon_id ? 'sermon' : n.links.length ? 'bible' : 'general');

export default function NotesList() {
  const { colors } = useTheme();
  const { notes } = useNotes();
  const sermons = useAsync(() => api.listSermons(), [], ['sermons']);
  const sermonById = useMemo(() => new Map((sermons.data ?? []).map((s) => [s.id, s])), [sermons.data]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const list = notes.filter((n) => {
    if (filter !== 'all' && kindOf(n) !== filter) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [n.title, n.body, ...Object.values(n.point_notes), sermonById.get(n.sermon_id ?? '')?.title ?? ''].join(' ').toLowerCase().includes(s);
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'My Notes' }} />
      <Row>
        <Button title="New note" icon="create-outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/notes/[id]', params: { id: 'new' } })} />
        <Button title="Sermon notes" icon="headset-outline" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/sermons')} />
      </Row>
      <View style={{ marginTop: space.lg }}>
        <Field value={q} onChangeText={setQ} placeholder="Search my notes" />
      </View>
      <Row wrap style={{ marginBottom: space.md }}>
        {(
          [
            ['all', 'All'],
            ['sermon', 'Sermons'],
            ['bible', 'Bible'],
            ['general', 'Other'],
          ] as const
        ).map(([v, l]) => (
          <Chip key={v} label={l} selected={filter === v} onPress={() => setFilter(v)} />
        ))}
      </Row>

      {!notes.length ? (
        <Empty
          icon="create-outline"
          title="No notes yet"
          message="Take notes during the sermon (open it from Sermons), or tap a verse in the Bible and choose “Note”."
        />
      ) : !list.length ? (
        <Empty title="No matching notes" />
      ) : null}

      {list.map((n) => {
        const sermon = n.sermon_id ? sermonById.get(n.sermon_id) : null;
        const points = Object.values(n.point_notes).filter((v) => v.trim()).length;
        const preview = (n.body.trim() || Object.values(n.point_notes).find((v) => v.trim()) || '').replace(/\s+/g, ' ');
        const passages = Array.from(new Set(n.links.filter((l) => !l.label).map((l) => formatReference(l.ref)))).slice(0, 3);
        return (
          <Card key={n.id} style={{ marginBottom: space.md }} onPress={() => router.push({ pathname: '/notes/[id]', params: { id: n.id } })}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6}>
                <Icon name={n.sermon_id ? 'headset-outline' : n.links.length ? 'book-outline' : 'document-text-outline'} size={14} color={colors.accent} />
                <Txt variant="label" color={colors.accent}>
                  {n.sermon_id ? `Sermon${sermon ? ` · ${formatDate(parseLocalDate(sermon.preached_on), { year: true })}` : ''}` : passages.length ? passages.join(' · ') : 'Note'}
                </Txt>
              </Row>
              <Txt variant="small">{timeAgo(n.updated_at)}</Txt>
            </Row>
            <Txt variant="h3" style={{ marginTop: 4 }}>{sermon?.title ?? (n.title || 'Untitled note')}</Txt>
            {preview ? <Txt variant="muted" numberOfLines={2} style={{ marginTop: 2 }}>{preview}</Txt> : null}
            {n.sermon_id && points ? <Txt variant="small" style={{ marginTop: 4 }}>Notes on {points} outline point{points > 1 ? 's' : ''}</Txt> : null}
          </Card>
        );
      })}
    </Screen>
  );
}
