/**
 * The prayer closet's notifications: the daily reminder to pray, and reminders with a time.
 *
 * - Phones: the next two weeks are scheduled on the phone itself, and rescheduled whenever
 *   something changes. No server is involved, so nothing private leaves the phone.
 * - Computers (a browser or the Windows app): shown while the app is open.
 */
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { ensurePermission } from '../notifications';
import { readStored, writeStored } from '../storage';
import { useCloset, useClosetSync } from './store';
import { addDays, dailyNote, ymd } from './today';
import type { ClosetSettings, Entry, Reminder } from './types';

const PREFIX = 'closet-';

const at = (dayYmd: string, hhmm: string) => {
  const [y, m, d] = dayYmd.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0);
};
const reminderUrl = (r: Reminder) => (r.entry_id ? `/closet/entry/${r.entry_id}` : '/closet/reminders');

/** Ask for permission to show notifications on this device. */
export async function allowClosetNotifications(): Promise<boolean> {
  if (Platform.OS !== 'web') return ensurePermission();
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

function showOnComputer(title: string, body: string, url: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body, tag, icon: '/favicon.ico' });
    n.onclick = () => {
      window.desktop?.show();
      window.focus();
      router.push(url as never);
      n.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker; the page still shows everything.
  }
}

type Ctx = { entries: Entry[]; reminders: Reminder[]; settings: ClosetSettings };

/** Mounted once, in the app's root layout: keeps the closet in sync and its notifications scheduled. */
export function ClosetAlerts() {
  useClosetSync();
  const { entries, reminders, settings, ready, uid } = useCloset();
  const latest = useRef<Ctx>({ entries, reminders, settings });
  useEffect(() => {
    latest.current = { entries, reminders, settings };
  });

  // Phones: schedule the next two weeks.
  useEffect(() => {
    if (Platform.OS === 'web' || !ready) return;
    const t = setTimeout(() => scheduleOnPhone({ entries, reminders, settings }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [ready, entries, reminders, settings]);

  // Computers: check every half minute while the app is open.
  useEffect(() => {
    if (Platform.OS !== 'web' || !ready) return;
    const tick = async () => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const { entries, reminders, settings } = latest.current;
      const now = new Date();
      const today = ymd(now);
      const key = `closet-alerted:${uid ?? 'guest'}`;
      const state = await readStored<{ daily?: string; shown: string[] }>(key, { shown: [] });
      const next = { ...state, shown: [...state.shown] };
      const daily = at(today, settings.daily_time);
      if (settings.daily_on && settings.daily_days.includes(now.getDay()) && state.daily !== today && now >= daily && now.getTime() - daily.getTime() < 3 * 3600000) {
        const note = dailyNote(now, entries, reminders, settings);
        showOnComputer(note.title, note.body, '/closet', `closet-daily-${today}`);
        next.daily = today;
      }
      for (const r of reminders) {
        if (r.done_at || !r.time || r.due > today) continue;
        const when = at(r.due, r.time);
        const id = `${r.id}@${r.due}T${r.time}`;
        if (now >= when && now.getTime() - when.getTime() < 12 * 3600000 && !next.shown.includes(id)) {
          showOnComputer(r.title, r.notes || 'Prayer reminder', reminderUrl(r), id);
          next.shown.push(id);
        }
      }
      next.shown = next.shown.slice(-200);
      writeStored(key, next);
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [ready, uid]);

  return null;
}

async function scheduleOnPhone({ entries, reminders, settings }: Ctx) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const mine = scheduled.filter((n) => n.identifier.startsWith(PREFIX));
  const timed = reminders.filter((x) => !x.done_at && x.time && at(x.due, x.time).getTime() > Date.now()).slice(0, 30);
  // Nothing to schedule and nothing scheduled: don't ask for permission.
  if (!mine.length && !settings.daily_on && !timed.length) return;
  await Promise.all(mine.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if ((!settings.daily_on && !timed.length) || !(await ensurePermission())) return;
  const now = Date.now();
  if (settings.daily_on) {
    for (let i = 0; i < 14; i++) {
      const day = addDays(new Date(), i);
      if (!settings.daily_days.includes(day.getDay())) continue;
      const when = at(ymd(day), settings.daily_time);
      if (when.getTime() <= now) continue;
      const note = dailyNote(when, entries, reminders, settings);
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}day-${ymd(day)}`,
        content: { title: note.title, body: note.body, data: { url: '/closet' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
    }
  }
  // Phones allow a limited number of scheduled notifications, so only the next thirty reminders.
  for (const x of timed) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}r-${x.id}`,
      content: { title: x.title, body: x.notes || 'Prayer reminder', data: { url: reminderUrl(x) } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at(x.due, x.time!) },
    });
  }
}
