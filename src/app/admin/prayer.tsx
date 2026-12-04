import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { PrayerCard } from '@/components/PrayerCard';
import { Button, Empty, ErrorNote, Loading, Row, Screen, Segmented } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function PastorInbox() {
  const { isPastor } = useSession();
  const [filter, setFilter] = useState<'open' | 'private' | 'answered'>('open');
  const { data, error, loading, reload } = useAsync(() => (isPastor ? api.listPrayerRequests('pastor') : Promise.resolve([])), [isPastor], ['prayer']);
  if (!isPastor) return <Empty icon="lock-closed-outline" title="For the pastor only" />;
  const list = (data ?? []).filter((p) => (filter === 'answered' ? p.status === 'answered' : filter === 'private' ? p.visibility === 'pastor' && p.status === 'open' : p.status === 'open'));

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ title: 'Prayer Inbox' }} />
      <Segmented value={filter} onChange={setFilter} style={{ marginBottom: space.lg }} options={[{ value: 'open', label: 'Open' }, { value: 'private', label: 'Private' }, { value: 'answered', label: 'Answered' }]} />
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !list.length ? <Empty icon="mail-open-outline" title="Nothing here" /> : null}
      {list.map((p) => (
        <Row key={p.id} style={{ flexDirection: 'column', alignItems: 'stretch' }} gap={0}>
          <PrayerCard p={{ ...p, author_name: p.author_name ? `${p.author_name}${p.is_anonymous ? ' (posted anonymously)' : ''}` : 'Member' }} />
          <Row style={{ marginTop: -space.sm, marginBottom: space.md }} wrap>
            {p.status === 'open' ? <Button small variant="ghost" icon="sparkles-outline" title="Mark answered" onPress={async () => { await attempt(() => api.markAnswered(p.id)); invalidate('prayer'); }} /> : null}
            {p.status === 'open' ? <Button small variant="ghost" icon="alarm-outline" title="Remind me" onPress={() => router.push({ pathname: '/pastor/reminders', params: { title: `Check on ${p.author_name ?? 'this request'}`, request_id: p.id } })} /> : null}
            {p.visibility === 'public' ? (
              <Button small variant="ghost" icon={p.hidden ? 'eye-outline' : 'eye-off-outline'} title={p.hidden ? 'Show on prayer list' : 'Hide from prayer list'} onPress={async () => { await attempt(() => api.setPrayerHidden(p.id, !p.hidden)); invalidate('prayer'); }} />
            ) : null}
          </Row>
        </Row>
      ))}
    </Screen>
  );
}
