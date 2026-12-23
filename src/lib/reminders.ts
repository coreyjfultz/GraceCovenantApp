/**
 * Reminders before something: a serving date, an event, a task. Each is written "7d" (7 days
 * before, at the time of day chosen), "0d" (on the day) or "2h" (2 hours before). The church's
 * server sends them (supabase/functions/reminders); this file has their words and times.
 */
import { formatDate, formatTime, formatTime24 } from './format';

export const DEFAULT_REMINDERS = ['1d'];
export const DEFAULT_REMIND_TIME = '19:00';
/** Most reminders one thing can have (valid_reminders in the database). */
export const MAX_REMINDERS = 8;

const parse = (r: string) => ({ n: parseInt(r, 10) || 0, hours: r.endsWith('h') });
export const isDays = (r: string) => !parse(r).hours;

/** Furthest ahead first. */
export function sortReminders(list: string[]) {
  const size = (r: string) => (parse(r).hours ? parse(r).n / 24 - 0.5 : parse(r).n);
  return [...new Set(list)].sort((a, b) => size(b) - size(a));
}

/** "2 weeks", "7 days", "1 day", "2 hours", "On the day". */
export function reminderLabel(r: string) {
  const { n, hours } = parse(r);
  if (hours) return `${n} hour${n === 1 ? '' : 's'}`;
  if (!n) return 'On the day';
  return n % 7 === 0 && n > 7 ? `${n / 7} weeks` : `${n} day${n === 1 ? '' : 's'}`;
}

/** "7 days, 3 days and 1 day before, at 7:00 PM"; null when there are none. */
export function remindersLine(list: string[] | undefined, time = DEFAULT_REMIND_TIME) {
  if (!list?.length) return null;
  const all = sortReminders(list);
  const before = all.filter((r) => r !== '0d').map(reminderLabel);
  const joined = before.length > 1 ? `${before.slice(0, -1).join(', ')} and ${before[before.length - 1]}` : before[0];
  const text = [joined ? `${joined} before` : null, all.includes('0d') ? 'on the day' : null].filter(Boolean).join(', and ');
  if (!all.some(isDays)) return text;
  return all.every(isDays) ? `${text}, at ${formatTime24(time)}` : `${text} (days at ${formatTime24(time)})`;
}

/** When a reminder comes, for something starting at `start`. */
export function reminderAt(start: Date, r: string, time = DEFAULT_REMIND_TIME) {
  const { n, hours } = parse(r);
  if (hours) return new Date(start.getTime() - n * 3600000);
  const [h, m] = time.split(':').map(Number);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() - n, h, m, 0, 0);
}

/** The times still to come, soonest first. */
export function comingReminders(start: Date, list: string[] | undefined, time?: string, now = new Date()) {
  return sortReminders(list ?? []).map((r) => reminderAt(start, r, time)).filter((d) => d > now && d < start).sort((a, b) => a.getTime() - b.getTime());
}

/** "Sat, Dec 26, 7:00 PM" for each reminder still to come; null when there are none. */
export function comingLine(start: Date, list: string[] | undefined, time?: string) {
  const c = comingReminders(start, list, time);
  return c.length ? c.map((d) => `${formatDate(d, { weekday: true })}, ${formatTime(d)}`).join(' · ') : null;
}

/** Whether something has come close enough to show on Home: its first reminder's time, or a week and a day. */
export function isNear(start: Date, list: string[] | undefined, time?: string, now = new Date()) {
  const first = Math.min(...sortReminders(list ?? []).map((r) => reminderAt(start, r, time).getTime()));
  return now.getTime() >= Math.min(first, start.getTime() - 8 * 86400000);
}

/** "today", "tomorrow", "in 3 days", "in a week". */
export const awayWord = (days: number) => (days <= 0 ? 'today' : days === 1 ? 'tomorrow' : days === 7 ? 'in a week' : days === 14 ? 'in two weeks' : `in ${days} days`);
export const daysAway = (from: Date, to: Date) => Math.round((new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime() - new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) / 86400000);
