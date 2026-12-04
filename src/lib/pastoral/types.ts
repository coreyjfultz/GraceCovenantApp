/** What the Pastor's Desk keeps: people on the prayer list, reminders, and the pastor's weekly rhythm. */
type Meta = { id: string; deleted: boolean; created_at: string; updated_at: string; dirty?: boolean };

export type Person = Meta & {
  kind: 'person';
  /** "The Reed family" or "Margaret Ellis". */
  name: string;
  /** Who else is in the household: "Tom and Anne; Ben (9), Lucy (6)". */
  household: string;
  /** Private notes: what to pray for, what is going on. */
  notes: string;
  /** Their app account, if they have one, so their prayer requests show with them. */
  member_id: string | null;
  /** The weekday (0 = Sunday) they are prayed for. */
  day: number;
  /** On the daily list until this day (YYYY-MM-DD), e.g. during an illness. */
  daily_until: string | null;
  /** The last day the pastor marked that he prayed for them (YYYY-MM-DD). */
  last_prayed: string | null;
  /** Moved away, or no longer attending: kept but off the list. */
  archived: boolean;
};

export type Repeat = 'none' | 'weekly' | 'monthly';
export type Reminder = Meta & {
  kind: 'reminder';
  title: string;
  notes: string;
  /** The day it is for (YYYY-MM-DD). */
  due: string;
  /** "HH:MM" for a notification at that time; null to mention it in the morning note. */
  time: string | null;
  repeat: Repeat;
  person_id: string | null;
  request_id: string | null;
  done_at: string | null;
};

export type SermonDay = { focus: string; steps: number[] };
export type Rhythm = Meta & {
  kind: 'rhythm';
  /** One gentle note each morning with the day's prayer and sermon focus. */
  morning_on: boolean;
  morning_time: string;
  /** A weekday with no notes or nudges at all. */
  day_off: number | null;
  /** Everything is quiet until this day (YYYY-MM-DD): holidays, illness, a hard week. */
  pause_until: string | null;
  /** The weekdays the congregation is spread across. */
  prayer_days: number[];
  /** Subjects for each weekday (index 0 = Sunday). */
  topics: string[][];
  /** Suggest each day's part of the sermon preparation. */
  sermon_on: boolean;
  /** The sermon week (index 0 = Sunday). */
  sermon: SermonDay[];
  /** On a computer: a notification when a prayer request comes in (phones get these by push). */
  request_alerts: boolean;
};

export type PastoralItem = Person | Reminder | Rhythm;
