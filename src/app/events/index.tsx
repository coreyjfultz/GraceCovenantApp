import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Empty, ErrorNote, Group, ListItem, Loading, Screen, Section, Segmented } from '@/components/ui';
import { api, type ChurchEvent } from '@/lib/data';
import { formatDate, formatLongDate, formatTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Events() {
  const { can } = useSession();
  const isAdmin = can('events');
  const [tab, setTab] = useState<'upcoming' | 'mine'>('upcoming');
  const [[from, to]] = useState(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return [start, new Date(start.getTime() + 180 * 86400000)] as const;
  });
  const { data, error, loading, reload } = useAsync(() => api.listEvents(from.toISOString(), to.toISOString()), [], ['events']);
  const list = (data ?? []).filter((e) => tab === 'upcoming' || e.my_signup);

  const byDay = new Map<string, ChurchEvent[]>();
  list.forEach((e) => {
    const k = new Date(e.starts_at).toDateString();
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  });

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ title: 'Events' }} />
      <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
        <Segmented style={{ flex: 1 }} value={tab} onChange={setTab} options={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'mine', label: 'My sign-ups' }]} />
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button small variant="secondary" icon="today-outline" title="Calendar view" onPress={() => router.push('/calendar')} />
        {isAdmin ? <Button small variant="secondary" icon="add" title="New event" onPress={() => router.push('/admin/event')} /> : null}
      </View>
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !list.length ? <Empty icon="calendar-outline" title={tab === 'mine' ? 'You haven’t signed up for anything yet' : 'No upcoming events'} /> : null}
      {[...byDay.entries()].map(([day, events]) => (
        <Section key={day} title={formatLongDate(new Date(day))}>
          <Group>
            {events.map((e, i) => (
              <ListItem
                key={e.id}
                icon={e.my_signup ? 'checkmark-circle' : e.signup_enabled ? 'create-outline' : 'calendar-outline'}
                title={e.title}
                subtitle={[formatTime(new Date(e.starts_at)), e.location, e.signup_enabled ? (e.my_signup ? 'You’re signed up' : 'Sign-up open') : null].filter(Boolean).join(' · ')}
                onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
                last={i === events.length - 1}
              />
            ))}
          </Group>
        </Section>
      ))}
      {data?.length ? <ListItem title="" subtitle={`Showing events through ${formatDate(to, { year: true })}`} /> : null}
    </Screen>
  );
}
