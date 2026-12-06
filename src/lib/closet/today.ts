/** What the prayer closet shows on a day, and the words of its daily reminder. No React here. */
import type { BibleRef } from '../bible/books';
import { parseLocalDate, toYMD, WEEKDAYS } from '../format';
import type { ClosetSettings, Entry, Reminder } from './types';
import { EVERY_DAY } from './types';

export const ymd = (d: Date) => toYMD(d);
export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export function defaultSettings(id: string): ClosetSettings {
  const now = new Date(0).toISOString();
  return { id, kind: 'settings', daily_on: false, daily_time: '07:00', daily_days: [...EVERY_DAY], daily_names: false, guide_on: true, deleted: false, created_at: now, updated_at: now };
}

/** Still being prayed for. */
export const open = (e: Entry) => !e.answered_at;

/** The entries to pray for on a day: every-day ones, then that weekday's. */
export function entriesFor(d: Date, entries: Entry[]) {
  const day = d.getDay();
  return entries.filter((e) => open(e) && e.days.includes(day)).sort((a, b) => b.days.length - a.days.length || a.title.localeCompare(b.title));
}

/** Reminders for a day: due then or before and not done. */
export function remindersFor(d: Date, reminders: Reminder[]) {
  const today = ymd(d);
  return reminders.filter((r) => !r.done_at && r.due <= today);
}

/** "Every day", "Mondays", "Mondays and Thursdays", "Not on a day". */
export function daysLabel(days: number[]) {
  if (days.length === 7) return 'Every day';
  if (!days.length) return 'Not on a day';
  const names = [...days].sort((a, b) => a - b).map((d) => `${WEEKDAYS[d]}s`);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The daily reminder's words. With names off, only how many: a lock screen is not a closet. */
export function dailyNote(d: Date, entries: Entry[], reminders: Reminder[], s: ClosetSettings) {
  const list = entriesFor(d, entries);
  const due = remindersFor(d, reminders).filter((r) => !r.time);
  const title = 'Time to pray';
  if (!list.length && !due.length) return { title, body: '“Pray without ceasing.” 1 Thessalonians 5:17' };
  if (!s.daily_names) {
    const bits = [list.length ? `${list.length} on today’s prayer list` : '', due.length ? `${due.length} reminder${due.length === 1 ? '' : 's'}` : ''].filter(Boolean);
    return { title, body: `${bits.join(' and ')}.` };
  }
  const names = [...list.map((e) => e.title), ...due.map((r) => r.title)];
  return { title, body: `Today: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}` };
}

/** The day after a repeating reminder's, or null when it doesn't repeat. */
export function nextDue(r: Reminder, from = new Date()): string | null {
  if (r.repeat === 'none') return null;
  let d = parseLocalDate(r.due);
  const today = ymd(from);
  do {
    d = r.repeat === 'daily' ? addDays(d, 1) : r.repeat === 'weekly' ? addDays(d, 7) : new Date(d.getFullYear(), d.getMonth() + 1, d.getDate());
  } while (ymd(d) <= today);
  return ymd(d);
}

/** A psalm to pray each day, through all 150 in turn. */
export function psalmFor(d: Date): BibleRef & { label: string } {
  const start = new Date(d.getFullYear(), 0, 1);
  const day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime()) / 86400000);
  const n = (day % 150) + 1;
  return { book: 'PSA', chapter: n, label: `Psalm ${n}` };
}

/** A simple pattern for prayer, with Scripture for each part. */
export const GUIDE = [
  { title: 'Adoration', text: 'Praise God for who He is: holy, faithful, merciful, wise.', ref: 'Psalm 145:1–3' },
  { title: 'Confession', text: 'Confess your sins plainly, and rest in His forgiveness in Christ.', ref: '1 John 1:9' },
  { title: 'Thanksgiving', text: 'Thank Him for His gifts and answers, by name.', ref: 'Philippians 4:6' },
  { title: 'Supplication', text: 'Ask, for others and for yourself: the list below.', ref: 'Matthew 7:7–11' },
];
