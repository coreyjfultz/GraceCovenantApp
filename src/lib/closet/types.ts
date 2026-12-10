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

/**
 * A ready-made week of prayer subjects, one or two a day, for a member starting a list.
 * The same rhythm as the pastor's week on the Pastor's Desk (src/lib/pastoral/rhythm.ts).
 * Days: 0 = Sunday.
 */
export const SUGGESTED_WEEK: { title: string; category: string; days: number[]; notes: string }[] = [
  { days: [1], category: 'Family', title: 'My own soul and my household', notes: 'As for me and my house, we will serve the LORD. Joshua 24:15' },
  { days: [1], category: 'The church', title: 'The pastor, elders and deacons', notes: 'Brethren, pray for us. 1 Thessalonians 5:25' },
  { days: [2], category: 'Missions', title: 'Missionaries and the spread of the gospel', notes: 'Pray ye therefore the Lord of the harvest, that he will send forth labourers into his harvest. Matthew 9:38' },
  { days: [3], category: 'The church', title: 'The sick, the grieving and the shut-in', notes: 'Pray one for another, that ye may be healed. James 5:16' },
  { days: [4], category: 'Our nation', title: 'Those in authority: the nation, the state and the town', notes: 'Supplications, prayers, intercessions, and giving of thanks, be made for all men; for kings, and for all that are in authority. 1 Timothy 2:1–2' },
  { days: [5], category: 'The church', title: 'Other churches and pastors nearby', notes: 'Peace be within thy walls, and prosperity within thy palaces. Psalm 122:7' },
  { days: [5], category: 'Missions', title: 'The persecuted church', notes: 'Remember them that are in bonds, as bound with them. Hebrews 13:3' },
  { days: [6], category: 'The church', title: 'The children and young people', notes: 'Train up a child in the way he should go: and when he is old, he will not depart from it. Proverbs 22:6' },
  { days: [6], category: 'The church', title: 'Tomorrow’s worship, and the preacher', notes: 'That utterance may be given unto me, that I may open my mouth boldly, to make known the mystery of the gospel. Ephesians 6:19' },
  { days: [0], category: 'The lost', title: 'Those who will hear the Word today', notes: 'So then faith cometh by hearing, and hearing by the word of God. Romans 10:17' },
  { days: [0], category: 'The lost', title: 'Visitors, and any who are seeking', notes: 'Him that cometh to me I will in no wise cast out. John 6:37' },
];
