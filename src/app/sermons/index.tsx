import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';

import { church } from '@/church.config';
import { Button, Chip, Empty, ErrorNote, Field, Group, ListItem, Loading, Row, Screen, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { confirm } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { downloadsSupported, formatMB, removeAllDownloads, useSermonDownloads } from '@/lib/sermons/downloads';
import { websiteSermons, websiteSermonsEnabled } from '@/lib/sermons/website';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Sermons() {
  const { can } = useSession();
  const isAdmin = can('sermons');
  const { data, error, loading, reload } = useAsync(() => api.listSermons(), [], ['sermons']);
  const { saved } = useSermonDownloads();
  const [q, setQ] = useState('');
  const [series, setSeries] = useState<string | null>(null);
  const [onlySaved, setOnlySaved] = useState(false);
  // Pulling down asks the church website for anything new right away.
  const refresh = () => (websiteSermonsEnabled ? websiteSermons(true).catch(() => null).then(reload) : reload());

  const allSeries = Array.from(new Set((data ?? []).map((s) => s.series).filter(Boolean))) as string[];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter(
      (x) => (!onlySaved || saved[x.id]) && (!series || x.series === series) && (!s || [x.title, x.preacher, x.scripture, x.series].join(' ').toLowerCase().includes(s)),
    );
  }, [data, q, series, onlySaved, saved]);
  const savedCount = Object.keys(saved).length;
  const savedBytes = Object.values(saved).reduce((n, x) => n + (x.bytes || 0), 0);

  return (
    <Screen refreshing={loading && !!data} onRefresh={refresh}>
      <Stack.Screen options={{ title: 'Sermons' }} />
      {isAdmin ? (
        <Button
          title={websiteSermonsEnabled ? 'Post a sermon outline' : 'Add sermon'}
          icon="add"
          variant="secondary"
          small
          style={{ alignSelf: 'flex-end', marginBottom: space.md }}
          onPress={() => router.push('/admin/sermon')}
        />
      ) : null}
      <Field value={q} onChangeText={setQ} placeholder="Search by title, passage or preacher" />
      {allSeries.length || savedCount ? (
        <Row wrap style={{ marginBottom: space.md }}>
          <Chip label="All" selected={!series && !onlySaved} onPress={() => { setSeries(null); setOnlySaved(false); }} />
          {downloadsSupported && savedCount ? <Chip label={`Downloaded (${savedCount})`} selected={onlySaved} onPress={() => setOnlySaved(!onlySaved)} /> : null}
          {allSeries.map((s) => <Chip key={s} label={s} selected={series === s} onPress={() => setSeries(series === s ? null : s)} />)}
        </Row>
      ) : null}
      {onlySaved && savedCount ? (
        <Row style={{ marginBottom: space.md, alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt variant="small">{savedCount} on this phone · {formatMB(savedBytes)}</Txt>
          <Button
            small
            variant="ghost"
            icon="trash-outline"
            title="Remove all"
            onPress={async () => {
              if (await confirm('Remove all downloaded sermons?', 'They stay on the church website and can be downloaded again.', 'Remove', true)) {
                await removeAllDownloads();
                setOnlySaved(false);
              }
            }}
          />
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
              icon={saved[s.id] ? 'cloud-done-outline' : s.audio_url ? 'play-circle-outline' : s.video_url ? 'videocam-outline' : 'document-text-outline'}
              title={s.title}
              subtitle={[s.scripture, s.preacher, formatDate(parseLocalDate(s.preached_on), { year: true }), saved[s.id] ? 'Downloaded' : null].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/sermons/[id]', params: { id: s.id } })}
              last={i === list.length - 1}
            />
          ))}
        </Group>
      ) : null}
      {websiteSermonsEnabled && data?.length ? (
        <Txt variant="small" style={{ marginTop: space.md, textAlign: 'center' }}>
          From {church.sermonsWebsite.url.replace(/^https?:\/\//, '')} · pull down for the latest
        </Txt>
      ) : null}
    </Screen>
  );
}
