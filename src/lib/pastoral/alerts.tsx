/**
 * The Pastor's Desk notifications, on whichever device the pastor turns them on:
 *
 * - Phones: the next two weeks of morning notes, and reminders with a time, are scheduled on
 *   the phone itself (like the daily verse), and rescheduled whenever something changes.
 * - Computers (the Windows app, or a browser): the app checks every half minute while it is
 *   open and shows a notification when the morning note or a reminder is due, and when a new
 *   prayer request comes in. The Windows app can keep running in the tray so this works with
 *   its window closed (Rhythm → This computer).
 */
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { api } from '../data';
import { ensurePermission } from '../notifications';
import { useSession } from '../session';
import { readStored, useStoredState, writeStored } from '../storage';
import { usePrepSync, usePreps } from '../workshop/preps';
import { addDays, isQuiet, morningNote, ymd } from './rhythm';
import { usePastoral, usePastoralSync } from './store';
import type { Reminder } from './types';

type DesktopBridge = {
  show(): void;
  getBackground(): Promise<boolean>;
  setBackground(on: boolean): Promise<boolean>;
  /** Google/Microsoft sign-in, finished in the browser, comes back as a gracecovenant://auth-callback link (newer Windows apps only). */
  onSignInLink?(cb: (link: string) => void): () => void;
};
declare global {
  interface Window {
    /** Set by the Windows app (desktop/preload.cjs). */
    desktop?: DesktopBridge;
  }
}
export const desktop: DesktopBridge | null = Platform.OS === 'web' && typeof window !== 'undefined' ? window.desktop ?? null : null;

/** Whether this device shows the Pastor's Desk notifications (each device chooses for itself). */
export const deviceKey = (uid: string | null | undefined) => `pastoral-device:${uid ?? 'guest'}`;
export function useDeviceAlerts() {
  const { profile } = useSession();
  return useStoredState<boolean>(deviceKey(profile?.id), false);
}

/** Ask for permission to show notifications on this device. */
export async function allowNotifications(): Promise<boolean> {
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
      desktop?.show();
      window.focus();
      router.push(url as never);
      n.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker; the page still shows everything.
  }
}

const at = (dayYmd: string, hhmm: string) => {
  const [y, m, d] = dayYmd.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0);
};
const reminderUrl = (r: Reminder) => (r.person_id ? `/pastor/people/${r.person_id}` : '/pastor/reminders');
const PREFIX = 'pastor-';

/** Mounted once, in the app's root layout. Does nothing unless a pastor turns it on for this device. */
export function PastoralAlerts() {
  const { isPastor } = useSession();
  return isPastor ? <Alerts /> : null;
}

function Alerts() {
  usePastoralSync();
  usePrepSync();
  const { people, reminders, rhythm, ready, uid } = usePastoral();
  const { preps } = usePreps();
  const [on, , loaded] = useDeviceAlerts();
  const latest = useRef({ people, reminders, rhythm, preps, on });
  useEffect(() => {
    latest.current = { people, reminders, rhythm, preps, on };
  });

  // Phones: schedule the next two weeks.
  useEffect(() => {
    if (Platform.OS === 'web' || !ready || !loaded) return;
    const t = setTimeout(() => scheduleOnPhone(on, { people, reminders, rhythm, preps }).catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, [on, ready, loaded, people, reminders, rhythm, preps]);

  // Computers: check every half minute while the app is open.
  useEffect(() => {
    if (Platform.OS !== 'web' || !ready || !loaded || !uid) return;
    let lastPoll = 0;
    const tick = async () => {
      const { people, reminders, rhythm, preps, on } = latest.current;
      if (!on || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const now = new Date();
      const today = ymd(now);
      const quiet = isQuiet(rhythm, now);

      // The morning note: once a day, any time in the six hours after it is due.
      const stateKey = `pastoral-alerted:${uid}`;
      const state = await readStored<{ morning?: string; shown: string[]; requestsSince?: string }>(stateKey, { shown: [] });
      const next = { ...state, shown: [...state.shown] };
      const am = at(today, rhythm.morning_time);
      if (rhythm.morning_on && !quiet && state.morning !== today && now >= am && now.getTime() - am.getTime() < 6 * 3600000) {
        const note = morningNote(now, { people, reminders, preps, rhythm });
        if (note) showOnComputer(note.title, note.body, '/pastor', `morning-${today}`);
        next.morning = today;
      }
      // Reminders with a time, within twelve hours of it.
      if (!isPausedOnly(rhythm, now)) {
        for (const r of reminders) {
          if (r.done_at || !r.time || r.due > today) continue;
          const when = at(r.due, r.time);
          const key = `${r.id}@${r.due}T${r.time}`;
          if (now >= when && now.getTime() - when.getTime() < 12 * 3600000 && !next.shown.includes(key)) {
            showOnComputer(r.title, r.notes || 'Reminder', reminderUrl(r), key);
            next.shown.push(key);
          }
        }
      }
      // New prayer requests, every five minutes. (Phones get these by push from the server.)
      if (rhythm.request_alerts && api.mode === 'supabase' && Date.now() - lastPoll > 5 * 60000) {
        lastPoll = Date.now();
        try {
          const list = await api.listPrayerRequests('pastor');
          const since = state.requestsSince;
          const fresh = since ? list.filter((p) => p.created_at > since && p.user_id !== uid) : [];
          for (const p of fresh.slice(0, 3))
            showOnComputer(`${p.visibility === 'pastor' ? 'Private prayer request' : 'Prayer request'} from ${p.author_name ?? 'a member'}`, p.body.slice(0, 180), '/pastor', `request-${p.id}`);
          next.requestsSince = list.reduce((m, p) => (p.created_at > m ? p.created_at : m), since ?? new Date().toISOString());
        } catch {
          // Offline: try again next time.
        }
      }
      next.shown = next.shown.slice(-200);
      writeStored(stateKey, next);
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [ready, loaded, uid]);

  return null;
}

/** Reminders you set with a time still come on your day off; only a pause silences them. */
const isPausedOnly = (r: { pause_until: string | null }, d: Date) => !!r.pause_until && ymd(d) <= r.pause_until;

async function scheduleOnPhone(on: boolean, ctx: Parameters<typeof morningNote>[1]) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!on || !(await ensurePermission())) return;
  const now = Date.now();
  const r = ctx.rhythm;
  if (r.morning_on) {
    for (let i = 0; i < 14; i++) {
      const day = addDays(new Date(), i);
      const when = at(ymd(day), r.morning_time);
      if (when.getTime() <= now) continue;
      const note = morningNote(when, ctx);
      if (!note) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}am-${ymd(day)}`,
        content: { title: note.title, body: note.body, data: { url: '/pastor' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
    }
  }
  // Phones allow a limited number of scheduled notifications, so only the next thirty reminders.
  const timed = ctx.reminders.filter((x) => !x.done_at && x.time && at(x.due, x.time).getTime() > now && !isPausedOnly(r, at(x.due, x.time!))).slice(0, 30);
  for (const x of timed) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}r-${x.id}`,
      content: { title: x.title, body: x.notes || 'Reminder', data: { url: reminderUrl(x) } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at(x.due, x.time!) },
    });
  }
}
