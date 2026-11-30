import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';

import { Button, Chip, Empty, ErrorNote, Field, Group, ListItem, Loading, Row, Screen } from '@/components/ui';
import { api } from '@/lib/data';
import { formatDate, parseLocalDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Sermons() {
  const { isAdmin } = useSession();
  const { data, error, loading, reload } = useAsync(() => api.listSermons(), [], ['sermons']);
  const [q, setQ] = useState('');
  const [series, setSeries] = useState<string | null>(null);

  const allSeries = Array.from(new Set((data ?? []).map((s) => s.series).filter(Boolean))) as string[];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter((x) => (!series || x.series === series) && (!s || [x.title, x.preacher, x.scripture, x.series].join(' ').toLowerCase().includes(s)));
  }, [data, q, series]);

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ title: 'Sermons' }} />
      {isAdmin ? <Button title="Add sermon" icon="add" variant="secondary" small style={{ alignSelf: 'flex-end', marginBottom: space.md }} onPress={() => router.push('/admin/sermon')} /> : null}
      <Field value={q} onChangeText={setQ} placeholder="Search by title, passage or preacher" />
      {allSeries.length ? (
        <Row wrap style={{ marginBottom: space.md }}>
          <Chip label="All" selected={!series} onPress={() => setSeries(null)} />
          {allSeries.map((s) => <Chip key={s} label={s} selected={series === s} onPress={() => setSeries(series === s ? null : s)} />)}
        </Row>
      ) : null}
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !list.length ? <Empty icon="headset-outline" title="No sermons yet" /> : null}
      {list.length ? (
        <Group>
          {list.map((s, i) => (
            <ListItem
              key={s.id}
              icon={s.audio_url ? 'play-circle-outline' : s.video_url ? 'videocam-outline' : 'document-text-outline'}
              title={s.title}
              subtitle={[s.scripture, s.preacher, formatDate(parseLocalDate(s.preached_on), { year: true })].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/sermons/[id]', params: { id: s.id } })}
              last={i === list.length - 1}
            />
          ))}
        </Group>
      ) : null}
    </Screen>
  );
}
