/**
 * Reminders for serving, events and tasks normally come from the church's server, so they arrive
 * whether or not the app has been opened (supabase/functions/reminders). On a phone the server
 * can't reach (or while the server hasn't been updated), the phone sets the same reminders itself
 * from what it knows. Never both, so nothing comes twice.
 */
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { api, type ChurchEvent, type Task, type VolunteerOpportunity } from './data';
import { formatDate, formatTime, parseLocalDate } from './format';
import { ensurePermission, pushRegistered } from './notifications';
import { awayWord, comingReminders, DEFAULT_REMINDERS, daysAway } from './reminders';
import { useSession } from './session';
import { useAsync } from './useAsync';

const PREFIX = 'serve-';
/** A phone holds only so many (64 on an iPhone, shared with the verse of the day and the prayer closet). */
const MOST = 24;

type Mine = { serving: VolunteerOpportunity[]; events: ChurchEvent[]; tasks: Task[] };

/** Mounted once, in the app's root layout. */
export function ServingAlerts() {
  const { profile, isApproved } = useSession();
  const on = Platform.OS !== 'web' && isApproved;
  const me = profile?.id;
  const { data } = useAsync(() => (on ? load() : Promise.resolve(null)), [on, me], ['volunteer', 'events', 'tasks']);
  useEffect(() => {
    if (on && me && data) schedule(data, me).catch(() => {});
  }, [on, me, data]);
  return null;
}

async function load(): Promise<Mine> {
  const now = new Date();
  const [serving, events, tasks] = await Promise.all([
    api.listOpportunities(),
    api.listEvents(now.toISOString(), new Date(now.getTime() + 60 * 86400000).toISOString()).catch(() => []),
    api.listTasks().catch(() => []),
  ]);
  return { serving, events, tasks };
}

async function schedule({ serving, events, tasks }: Mine, me: string) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const old = scheduled.filter((n) => n.identifier.startsWith(PREFIX));
  // A server that knows about reminders says so on each date.
  const fromServer = (await pushRegistered()) && serving.every((o) => o.reminders);
  const list = fromServer ? [] : upcoming(serving, events, tasks, me);
  if (!old.length && !list.length) return;
  await Promise.all(old.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!list.length || !(await ensurePermission())) return;
  for (const { id, when, title, body, url } of list) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${id}-${when.getTime()}`,
      content: { title, body, data: { url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  }
}

function upcoming(serving: VolunteerOpportunity[], events: ChurchEvent[], tasks: Task[], me: string) {
  const each = (id: string, start: Date, reminders: string[] | undefined, time: string | undefined, say: (away: string) => { title: string; body: string; url: string }) =>
    comingReminders(start, reminders, time).map((when) => ({ id, when, ...say(awayWord(daysAway(when, start))) }));
  const at = (start: Date, x: { title: string; location?: string | null }) => `${x.title}, ${formatDate(start, { weekday: true })}, ${formatTime(start)}${x.location ? `, ${x.location}` : ''}`;
  return [
    ...serving
      .filter((o) => o.my_status === 'confirmed' || o.my_status === 'asked')
      .flatMap((o) => {
        const start = new Date(o.starts_at);
        const title = (away: string) => (o.my_status === 'asked' ? `Can you serve ${away}?` : `You’re serving ${away}`);
        return each(o.id, start, o.reminders ?? DEFAULT_REMINDERS, o.remind_time, (away) => ({ title: title(away), body: at(start, o), url: '/volunteer?tab=mine' }));
      }),
    ...events
      .filter((e) => e.my_signup)
      .flatMap((e) => {
        const start = new Date(e.starts_at);
        return each(e.id, start, e.reminders, e.remind_time, (away) => ({ title: `You’re signed up: ${away}`, body: at(start, e), url: `/events/${e.id}` }));
      }),
    ...tasks
      .filter((t) => t.due && !t.done_at && (t.assigned_to ?? t.created_by) === me)
      .flatMap((t) => {
        const end = parseLocalDate(t.due!);
        end.setHours(23, 59);
        return each(t.id, end, t.reminders, t.remind_time, (away) => ({ title: `Due ${away}`, body: t.title, url: `/tasks/${t.id}` }));
      }),
  ]
    .sort((a, b) => a.when.getTime() - b.when.getTime())
    .slice(0, MOST);
}
