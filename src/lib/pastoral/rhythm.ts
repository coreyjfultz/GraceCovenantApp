/**
 * The pastor's week: whom to pray for each day, what to pray, and a suggested shape for the
 * sermon preparation. These are helps, not rules: nothing here counts missed days, and the
 * past never piles up. Each day only looks at that day.
 */
import type { BibleRef } from '../bible/books';
import type { PrayerRequest } from '../data';
import { formatDate, parseLocalDate, toYMD, WEEKDAYS } from '../format';
import { isFinished, stepWork, visibleSteps, type Prep } from '../workshop/preps';
import { STEPS, type StepDef } from '../workshop/workbook';
import type { Person, Reminder, Rhythm, SermonDay } from './types';

export const DEFAULT_TOPICS: string[][] = [
  ['Those who will hear the Word today', 'Visitors, and any who are seeking'],
  ['Your own soul and your household', 'The elders and deacons'],
  ['Missionaries and the spread of the gospel'],
  ['The sick, the grieving and the shut-in'],
  ['Those in authority: the nation, the state and the town (1 Timothy 2:1–2)'],
  ['Other churches and pastors nearby', 'The persecuted church'],
  ['The children and young people', 'Tomorrow’s worship, and the preacher'],
];

export const DEFAULT_SERMON: SermonDay[] = [
  { focus: 'The Lord’s Day. Preach, and leave the seed with Him. Later, a few quiet minutes on the review.', steps: [20] },
  { focus: 'Pray for next Sunday’s text, and settle it if the Lord gives it. Read it through several times.', steps: [1, 2, 3] },
  { focus: 'Observe the text, and find its meaning and its main thrust.', steps: [4, 5, 6] },
  { focus: 'The doctrine: state it, test it, and let it reach your own heart.', steps: [7, 8, 9, 10] },
  { focus: 'Shape: question the text, find its natural divisions, and develop them.', steps: [11, 12, 13] },
  { focus: 'Apply it, think of your hearers, and carry it to Christ.', steps: [14, 15, 16, 17] },
  { focus: 'The introduction and your notes. Then pray, and rest before the Lord’s Day.', steps: [18, 19] },
];

/** Paul's prayers for the churches, one for each day, to pray for the congregation. */
export const PRAYERS: (BibleRef & { label: string })[] = [
  { book: 'EPH', chapter: 3, verse: 14, endVerse: 21, label: 'Ephesians 3:14–21' },
  { book: 'EPH', chapter: 1, verse: 15, endVerse: 19, label: 'Ephesians 1:15–19' },
  { book: 'PHP', chapter: 1, verse: 9, endVerse: 11, label: 'Philippians 1:9–11' },
  { book: 'COL', chapter: 1, verse: 9, endVerse: 12, label: 'Colossians 1:9–12' },
  { book: '1TH', chapter: 3, verse: 11, endVerse: 13, label: '1 Thessalonians 3:11–13' },
  { book: '2TH', chapter: 1, verse: 11, endVerse: 12, label: '2 Thessalonians 1:11–12' },
  { book: 'HEB', chapter: 13, verse: 20, endVerse: 21, label: 'Hebrews 13:20–21' },
];

export function defaultRhythm(id: string): Rhythm {
  const now = new Date(0).toISOString();
  return {
    id, kind: 'rhythm', deleted: false, created_at: now, updated_at: now,
    morning_on: false, morning_time: '07:00', day_off: null, pause_until: null,
    prayer_days: [1, 2, 3, 4, 5, 6], topics: DEFAULT_TOPICS, sermon_on: true, sermon: DEFAULT_SERMON, request_alerts: true,
    praying_men: [], orders: {},
  };
}

export const ymd = (d: Date) => toYMD(d);
export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const daysBetween = (from: Date, toYmd: string) => Math.round((parseLocalDate(toYmd).getTime() - parseLocalDate(ymd(from)).getTime()) / 86400000);

export const isPaused = (r: Rhythm, d: Date) => !!r.pause_until && ymd(d) <= r.pause_until;
export const isDayOff = (r: Rhythm, d: Date) => r.day_off === d.getDay();
/** A quiet day: paused, or the day off. No notes or nudges. */
export const isQuiet = (r: Rhythm, d: Date) => isPaused(r, d) || isDayOff(r, d);

// ─────────────────────────── people ───────────────────────────

const active = (p: Person) => !p.deleted && !p.archived;

/** The weekday with the fewest people, for someone new. */
export function leastLoadedDay(people: Person[], days: number[]): number {
  const list = days.length ? [...days].sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6];
  const count = new Map(list.map((d) => [d, 0]));
  for (const p of people) if (active(p) && count.has(p.day)) count.set(p.day, count.get(p.day)! + 1);
  return list.reduce((best, d) => (count.get(d)! < count.get(best)! ? d : best), list[0]);
}

const SKIP = new Set(['the', 'family', 'household', 'mr', 'mrs', 'ms', 'miss', 'dr', 'and', '&', 'jr', 'sr']);
/** The word to sort someone by: "The Reed family" → "reed", "Margaret Ellis" → "ellis". */
export function sortKey(name: string) {
  const words = name.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter((w) => w && !SKIP.has(w));
  return `${words[words.length - 1] ?? ''} ${name.toLowerCase()}`;
}

/** Spread everyone across the prayer days in alphabetical blocks (A–C Monday, D–G Tuesday…). */
export function rebalance(people: Person[], days: number[]): Map<string, number> {
  const list = [...days].sort((a, b) => a - b);
  const sorted = people.filter(active).sort((a, b) => sortKey(a.name).localeCompare(sortKey(b.name)));
  const out = new Map<string, number>();
  sorted.forEach((p, i) => out.set(p.id, list[Math.floor((i * list.length) / sorted.length)]));
  return out;
}

export function peopleFor(d: Date, people: Person[]) {
  const today = ymd(d);
  const daily = people.filter((p) => active(p) && p.daily_until && p.daily_until >= today);
  const ids = new Set(daily.map((p) => p.id));
  const onDay = people.filter((p) => active(p) && p.day === d.getDay() && !ids.has(p.id));
  return { daily, onDay };
}

// ─────────────────────────── prayer requests ───────────────────────────

const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const RECENT_DAYS = 14;

/**
 * Open prayer requests come onto the pastor's list by themselves. Requests from the last two
 * weeks are there every day; older ones take their turn once a week, on the day of the person
 * who asked (if they are on the list) or else on a day of their own.
 */
export function requestsFor(d: Date, requests: PrayerRequest[], people: Person[], days: number[]) {
  const open = requests.filter((r) => r.status === 'open');
  const recent = open.filter((r) => Date.now() - new Date(r.created_at).getTime() < RECENT_DAYS * 86400000);
  const list = days.length ? [...days].sort((a, b) => a - b) : [d.getDay()];
  const dayOf = (r: PrayerRequest) => people.find((p) => active(p) && p.member_id === r.user_id)?.day ?? list[hash(r.id) % list.length];
  const older = open.filter((r) => !recent.includes(r) && dayOf(r) === d.getDay());
  return { recent, older };
}

// ─────────────────────────── the sermon week ───────────────────────────

export function stepRange(ns: number[]) {
  if (!ns.length) return '';
  const s = [...ns].sort((a, b) => a - b);
  const contiguous = s.every((n, i) => i === 0 || n === s[i - 1] + 1);
  if (s.length === 1) return `Step ${s[0]}`;
  return contiguous ? `Steps ${s[0]}–${s[s.length - 1]}` : `Steps ${s.join(', ')}`;
}

/** "7–10" or "4, 5, 6" → [7, 8, 9, 10] / [4, 5, 6]. */
export function parseSteps(text: string): number[] {
  const out = new Set<number>();
  const norm = text.replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-');
  for (const part of norm.split(/[,;\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++) if (n >= 1 && n <= 20) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

export type SermonToday = {
  prep: Prep;
  daysLeft: number;
  /** Today's suggested steps for this preparation (in quick mode, only the steps never to skip). */
  steps: StepDef[];
  /** Earlier steps not finished yet. */
  earlier: StepDef[];
  /** Today's steps are finished. */
  ahead: boolean;
  /** Two days or less, and less than half done: suggest quick mode. */
  short: boolean;
};

/** The next Lord's Day on or after this day. */
export function nextSunday(d: Date) {
  return addDays(d, (7 - d.getDay()) % 7);
}

export function sermonWeek(d: Date, preps: Prep[], r: Rhythm) {
  const day = r.sermon[d.getDay()] ?? { focus: '', steps: [] };
  const today = ymd(d);
  const end = ymd(addDays(d, 6));
  const live = preps.filter((p) => !p.deleted);
  const thisWeek = live.filter((p) => p.preach_on && p.preach_on >= today && p.preach_on <= end).sort((a, b) => a.preach_on!.localeCompare(b.preach_on!));
  const items: SermonToday[] = thisWeek.map((p) => {
    const visible = visibleSteps(p);
    const steps = visible.filter((s) => day.steps.includes(s.n));
    const first = Math.min(...day.steps, 99);
    const earlier = visible.filter((s) => s.n < first && !isFinished(stepWork(p, s.n).status));
    const done = visible.filter((s) => isFinished(stepWork(p, s.n).status)).length;
    const daysLeft = daysBetween(d, p.preach_on!);
    return {
      prep: p, daysLeft, steps, earlier,
      ahead: steps.length > 0 && steps.every((s) => isFinished(stepWork(p, s.n).status)),
      short: daysLeft <= 2 && daysLeft > 0 && !p.quick && done < visible.length / 2,
    };
  });
  const recent = Date.now() - 21 * 86400000;
  const others = live.filter((p) => !thisWeek.includes(p) && (p.preach_on ? p.preach_on > end : new Date(p.updated_at).getTime() > recent));
  return { day, items, others, sunday: nextSunday(d) };
}

export const stepsByNumber = (ns: number[]) => STEPS.filter((s) => ns.includes(s.n));

// ─────────────────────────── the morning note ───────────────────────────

function names(list: string[], max = 3) {
  if (list.length <= max) return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] ?? '';
  return `${list.slice(0, max).join(', ')} and ${list.length - max} more`;
}

/** Reminders for this day without a time of their own (they go in the morning note). */
export function untimedFor(d: Date, reminders: Reminder[]) {
  const today = ymd(d);
  return reminders.filter((x) => !x.done_at && !x.deleted && !x.time && x.due === today);
}

/**
 * One short note for the morning: whom to pray for, the day's subjects, the sermon, and anything
 * to remember. Nothing on a quiet day.
 */
export function morningNote(d: Date, ctx: { people: Person[]; reminders: Reminder[]; preps: Prep[]; rhythm: Rhythm; newRequests?: number }) {
  const r = ctx.rhythm;
  if (isQuiet(r, d)) return null;
  const { daily, onDay } = peopleFor(d, ctx.people);
  // "Pray for Henry Baker and the Abbotts".
  const who = [...daily, ...onDay].map((p) => p.name.replace(/^The /, 'the '));
  const topics = (r.topics[d.getDay()] ?? []).filter(Boolean);
  const title = `${WEEKDAYS[d.getDay()]} · ${who.length ? `Pray for ${names(who)}` : topics[0] ?? 'Prayer'}`;
  const lines: string[] = [];
  const rest = who.length ? topics : topics.slice(1);
  if (rest.length) lines.push(`${who.length ? 'Also: ' : ''}${rest.join('; ')}.`);
  if (ctx.newRequests) lines.push(`${ctx.newRequests} new prayer request${ctx.newRequests === 1 ? '' : 's'}.`);
  if (r.sermon_on) {
    const w = sermonWeek(d, ctx.preps, r);
    if (w.items.length) {
      for (const it of w.items) {
        const name = it.prep.passage || it.prep.title;
        if (it.daysLeft === 0) lines.push(`Preaching ${name} today.`);
        else if (it.steps.length && !it.ahead) lines.push(`Sermon (${name}): ${stepRange(it.steps.map((s) => s.n))}, if you can.`);
      }
    } else if (d.getDay() !== 0 && w.day.steps.some((n) => n <= 2)) {
      lines.push(`No text yet for ${formatDate(w.sunday)}. Pray for one.`);
    }
  }
  const remember = untimedFor(d, ctx.reminders).map((x) => x.title);
  if (remember.length) lines.push(`Remember: ${remember.join('; ')}.`);
  return { title, body: lines.join(' ') || 'Your list for today is ready.' };
}

export const dueLabel = (due: string, from = new Date()) => {
  const n = daysBetween(from, due);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return formatDate(parseLocalDate(due), { weekday: true });
};

/** The next day a repeating reminder is for, after it is done. */
export function nextDue(r: Reminder, from = new Date()): string | null {
  if (r.repeat === 'none') return null;
  let d = parseLocalDate(r.due);
  const today = ymd(from);
  do {
    d = r.repeat === 'weekly' ? addDays(d, 7) : new Date(d.getFullYear(), d.getMonth() + 1, d.getDate());
  } while (ymd(d) <= today);
  return ymd(d);
}
