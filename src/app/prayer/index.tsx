import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { MemberGate } from '@/components/MemberGate';
import { PrayerCard } from '@/components/PrayerCard';
import { Button, Empty, ErrorNote, Loading, Screen, Segmented, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Prayer() {
  const [tab, setTab] = useState<'public' | 'mine'>('public');
  const { data, error, loading, reload } = useAsync(() => api.listPrayerRequests(tab), [tab], ['prayer']);
  const open = (data ?? []).filter((p) => p.status === 'open');
  const answered = (data ?? []).filter((p) => p.status === 'answered');

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ title: 'Prayer Requests' }} />
      <MemberGate what="the prayer list">
        <Button title="Share a prayer request" icon="add" onPress={() => router.push('/prayer/new')} />
        <Txt variant="small" style={{ marginTop: space.sm, textAlign: 'center' }}>Requests are sent to the pastor. You choose whether the church family sees them too, or keep one just between you and the Lord.</Txt>
        <Button small variant="ghost" icon="lock-closed-outline" title="My prayer closet" style={{ alignSelf: 'center', marginBottom: space.md }} onPress={() => router.push('/closet')} />
        <Segmented value={tab} onChange={setTab} options={[{ value: 'public', label: 'Church prayer list' }, { value: 'mine', label: 'My requests' }]} style={{ marginBottom: space.lg }} />
        {error ? <ErrorNote message={error} onRetry={reload} /> : null}
        {!data && loading ? <Loading /> : null}
        {data && !data.length ? <Empty icon="hand-left-outline" title="No prayer requests yet" message="“Bear ye one another’s burdens.” — Galatians 6:2" /> : null}
        {open.map((p) => <PrayerCard key={p.id} p={p} mine={tab === 'mine'} />)}
        {answered.length ? <Txt variant="label" style={{ marginVertical: space.md }}>Answered prayer</Txt> : null}
        {answered.map((p) => <PrayerCard key={p.id} p={p} mine={tab === 'mine'} />)}
      </MemberGate>
    </Screen>
  );
}
