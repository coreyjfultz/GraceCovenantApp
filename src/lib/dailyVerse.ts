import { dailyVerses } from '../../content/registry';

export type DailyVerse = { book: string; chapter: number; verse: number; endVerse?: number; reference: string; text: string };

export function dayOfYear(d = new Date()) {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime() + (start.getTimezoneOffset() - d.getTimezoneOffset()) * 60000) / 86400000);
}

/** The verse for a date — the same for everyone on the same day (and the same as the server’s push notification). */
export function verseForDate(d = new Date()): DailyVerse | null {
  if (!dailyVerses.length) return null;
  return dailyVerses[(dayOfYear(d) - 1) % dailyVerses.length];
}
