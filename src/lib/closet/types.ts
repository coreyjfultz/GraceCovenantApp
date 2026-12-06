/**
 * The prayer closet: a member's own private prayer list, reminders and journal (Matthew 6:6).
 * Kept on the device and synced to the member's account, where only they can read it
 * (supabase/migrations/…_prayer_closet.sql).
 */
type Meta = { id: string; deleted: boolean; created_at: string; updated_at: string; dirty?: boolean };

/** Someone or something on the prayer list. */
export type Entry = Meta & {
  kind: 'entry';
  /** "Mom's surgery", "Uncle Jim's salvation", "The Reed family". */
  title: string;
  /** Family, Friends, The church… */
  category: string;
  /** What to ask, what is going on. */
  notes: string;
  /** The weekdays to pray for it (0 = Sunday): all seven for every day, none to keep it off the daily list. */
  days: number[];
  /** Added from the church prayer list: the request, and its words as they were then. */
  request_id: string | null;
  request_text: string;
  request_from: string;
  /** The last day it was marked prayed for (YYYY-MM-DD), and how many days in all. */
  last_prayed: string | null;
  prayed_count: number;
  /** When and how God answered: it leaves the daily list and is kept with the answered prayers. */
  answered_at: string | null;
  answer: string;
};

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';
export type Reminder = Meta & {
  kind: 'reminder';
  title: string;
  notes: string;
  /** The day (YYYY-MM-DD). */
  due: string;
  /** "HH:MM" for a notification then; null to show it on the day without one. */
  time: string | null;
  repeat: Repeat;
  entry_id: string | null;
  done_at: string | null;
};

export type JournalEntry = Meta & {
  kind: 'journal';
  /** The day it is about (YYYY-MM-DD). */
  date: string;
  title: string;
  body: string;
  /** A passage it is about, if any: "Psalm 62". */
  passage: string;
  /** The prayer list entry it is about, if any (an answered prayer). */
  entry_id: string | null;
};

export type ClosetSettings = Meta & {
  kind: 'settings';
  /** A daily notification at the time set aside to pray. */
  daily_on: boolean;
  daily_time: string;
  /** The weekdays it comes (0 = Sunday). */
  daily_days: number[];
  /** Name what is on today's list in the notification. Off: a phone's lock screen shows only how many. */
  daily_names: boolean;
  /** Show a pattern for prayer (adoration, confession, thanksgiving, supplication) on Today. */
  guide_on: boolean;
};

export type ClosetItem = Entry | Reminder | JournalEntry | ClosetSettings;

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export const CATEGORIES = ['Family', 'Friends', 'The church', 'The lost', 'Missions', 'Our nation', 'Myself', 'Work', 'Other'];
