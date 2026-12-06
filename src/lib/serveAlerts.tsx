/**
 * On a phone, a reminder the evening before each time someone is serving: scheduled on the phone
 * itself from their schedule, so it works without push notifications from the server.
 */
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { api, type VolunteerOpportunity } from './data';
import { formatTime } from './format';
import { ensurePermission } from './notifications';
import { useSession } from './session';
import { useAsync } from './useAsync';

const PREFIX = 'serve-';

/** Mounted once, in the app's root layout. */
export function ServingAlerts() {
  const { profile } = useSession();
  const on = Platform.OS !== 'web' && !!profile?.approved;
  const { data } = useAsync(() => (on ? api.listOpportunities() : Promise.resolve([] as VolunteerOpportunity[])), [on], ['volunteer']);
  useEffect(() => {
    if (!on || !data) return;
    schedule(data).catch(() => {});
  }, [on, data]);
  return null;
}

async function schedule(list: VolunteerOpportunity[]) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const mine = scheduled.filter((n) => n.identifier.startsWith(PREFIX));
  const now = Date.now();
  // 7 PM the evening before; for something early the next morning that is still the right time.
  const upcoming = list
    .filter((o) => o.my_status === 'confirmed')
    .map((o) => {
      const at = new Date(o.starts_at);
      const when = new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1, 19, 0, 0);
      return { o, at, when };
    })
    .filter((x) => x.when.getTime() > now)
    .slice(0, 20);
  if (!mine.length && !upcoming.length) return;
  await Promise.all(mine.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!upcoming.length || !(await ensurePermission())) return;
  for (const { o, at, when } of upcoming) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${o.id}`,
      content: { title: 'Tomorrow you’re serving', body: `${o.title} at ${formatTime(at)}${o.location ? `, ${o.location}` : ''}`, data: { url: '/volunteer?tab=mine' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  }
}
