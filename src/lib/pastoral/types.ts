/** What the Pastor's Desk keeps: people on the prayer list, reminders, and the pastor's weekly rhythm. */
type Meta = { id: string; deleted: boolean; created_at: string; updated_at: string; dirty?: boolean };

export type Person = Meta & {
  kind: 'person';
  /** "The Reed family" or "Margaret Ellis". */
  name: string;
  /** Who else is in the household: "Tom and Anne; Ben (9), Lucy (6)". */
  household: string;
  /** Their family in the church directory (docs/DIRECTORY.md), when the pastor has made one: who is in it comes from there. */
  household_id?: string | null;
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
  /** The men the pastor may ask to lead in prayer at the prayer meeting. */
  praying_men: Leader[];
  /** The pastor's own order for each kind of service, if he has changed the one the app starts with. */
  orders: Partial<Record<ServiceType, OrderPart[]>>;
  /** Pictures for the front of the bulletin, newest first, to use again. */
  covers?: Cover[];
};

/** Someone who leads part of a service: a church member with an account, or just a name. */
export type Leader = { name: string; member_id: string | null };

export type ServiceType = 'prayer' | 'lords-day' | 'other';
export type PartKind = 'hymn' | 'call' | 'scripture' | 'confession' | 'catechism' | 'prayer' | 'assigned' | 'open' | 'sermon' | 'other';
/** A part of the order of service, as a template. */
export type OrderPart = { kind: PartKind; title: string; minutes: number; purpose: string };
/** A part of a planned service. */
export type ServicePart = OrderPart & {
  id: string;
  /** The hymn's name or number. */
  hymn: string;
  /** The passage read, preached or used as the call to worship. */
  passage: string;
  /** Who leads it, when it isn't the pastor. */
  leader: Leader | null;
  /** The subject a brother is asked to lead in prayer for; for the sermon, its title. */
  subject: string;
  /** A confession reading: the paragraph of the 1689 read in the service, with its proofs. */
  reading?: ConfessionReading | null;
  /** A catechism part: the question of Keach's Catechism asked in the service, with its answer. */
  catechism?: CatechismAnswer | null;
  /** The pastor's notes: the devotional, points for prayer. */
  notes: string;
  /** When the one leading it was told (ISO). */
  told_at: string | null;
};
export type ConfessionReading = { chapter: number; chapterTitle: string; paragraph: number; text: string; proofs: string };
/** A question of Keach's Catechism (1693), with its answer and Scripture proofs. */
export type CatechismAnswer = { n: number; question: string; answer: string; proofs: string };

/** The picture on the front of the bulletin (lib/services/cover.ts). */
export type Cover = {
  /** Where it is stored; null is the church logo. */
  path: string | null;
  name: string;
  /** The whole picture, or filling the space with its edges cut off. */
  fit: 'whole' | 'fill';
  /** For this service only: the next bulletin goes back to cover_back. */
  once?: boolean;
};

/** The printed bulletin for a service (docs/SERVICES.md). */
export type Bulletin = {
  /** Top of the first page's left side: "Monthly Memory Verse:" and its reference ("Proverbs 23:17-18"). */
  memory_label?: string;
  memory_verse?: string;
  /** The verse's words (KJV), kept with the reference; printed under it when memory_print is on. */
  memory_text?: string;
  memory_print?: boolean;
  /** The current book study: "Wednesday Study:" and its title, with an optional line for this week. */
  study_label?: string;
  study?: string;
  study_note?: string;
  /** Any other announcements, one to a paragraph. */
  announcements: string;
  welcome: string;
  /** The front picture (none: the church logo), and the one it took the place of. */
  cover?: Cover | null;
  cover_back?: Cover | null;
  /** This service's own heading on the cover, small line over large; both empty is "Weekly / Bulletin". */
  heading_top?: string;
  heading?: string;
  connect_text: string;
  connect_url: string;
  giving_text: string;
  giving_url: string;
  /** The service order as printed, when the pastor has reworded it; null follows the plan. */
  order_text: string | null;
  /** Parts of the service left off the printed bulletin (part ids): they still happen, and stay on the plan. */
  hidden?: string[];
  /**
   * What fills the second page beside the order: the confession paragraph or catechism question
   * read in the service ('reading', the default when there is one), or lines for sermon notes.
   */
  beside?: 'reading' | 'notes';
  /** Lines for sermon notes under a reading short enough to leave room. Left out: none. */
  notes_under?: boolean;
};

/** How the service went when the pastor led it from the app. */
export type ServiceRun = {
  started_at: string;
  /** The part being led now, and when it began. */
  current: number;
  part_started_at: string;
  /** Seconds each part took, by part id. */
  seconds: Record<string, number>;
  ended_at: string | null;
};
export type Service = Meta & {
  kind: 'service';
  type: ServiceType;
  title: string;
  /** YYYY-MM-DD and HH:MM. */
  date: string;
  time: string | null;
  /** Prayer meeting: its week in the 52-week Scripture rotation, and the A/B/C pairing of burdens. */
  week: number | null;
  pairing: 'A' | 'B' | 'C' | null;
  theme: string;
  parts: ServicePart[];
  /** Prayer requests to bring before the Lord at the meeting. */
  request_ids: string[];
  /** Other burdens to mention, in the pastor's words. */
  burdens: string;
  run: ServiceRun | null;
  /** The printed bulletin, once one is made. */
  bulletin?: Bulletin | null;
  /** Afterwards: anything worth remembering. */
  after_notes: string;
};

export type PastoralItem = Person | Reminder | Rhythm | Service;
