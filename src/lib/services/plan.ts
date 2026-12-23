/**
 * Planning services: the orders of service the app starts with, a new plan filled in from the
 * rotations, and which men to ask to lead in prayer.
 *
 * The prayer meeting follows the church's Wednesday Prayer Meeting plan: two men are asked
 * beforehand to lead in one burden each, then the meeting is opened to everyone. The times are
 * a guide, not a stopwatch.
 */
import { toYMD as ymd } from '../format';
import { newId } from '../notes';
import type { Leader, OrderPart, PartKind, Rhythm, Service, ServicePart, ServiceType } from '../pastoral/types';
import { PAIRINGS, ROTATION } from './banks';

export const SERVICE_TYPES: { type: ServiceType; label: string; title: string; weekday: number | null; time: string | null }[] = [
  { type: 'prayer', label: 'Prayer meeting', title: 'Wednesday Prayer Meeting', weekday: 3, time: '19:00' },
  { type: 'lords-day', label: 'Lord’s Day', title: 'Lord’s Day Worship', weekday: 0, time: '10:30' },
  { type: 'other', label: 'Other service', title: 'Service', weekday: null, time: null },
];
export const typeInfo = (t: ServiceType) => SERVICE_TYPES.find((s) => s.type === t)!;

export const PART_KINDS: { kind: PartKind; label: string; icon: string; title?: string; minutes: number }[] = [
  { kind: 'hymn', label: 'Hymn', icon: 'musical-notes-outline', minutes: 4 },
  { kind: 'call', label: 'Call to worship', icon: 'megaphone-outline', minutes: 2 },
  { kind: 'scripture', label: 'Scripture', icon: 'book-outline', title: 'Scripture Reading', minutes: 4 },
  { kind: 'confession', label: 'London Baptist Confession', icon: 'library-outline', minutes: 3 },
  { kind: 'catechism', label: 'Keach’s Catechism', icon: 'help-circle-outline', minutes: 3 },
  { kind: 'prayer', label: 'Prayer (pastor)', icon: 'hand-left-outline', title: 'Prayer', minutes: 3 },
  { kind: 'assigned', label: 'A brother leads in prayer', icon: 'person-outline', minutes: 5 },
  { kind: 'open', label: 'Open prayer', icon: 'people-outline', minutes: 10 },
  { kind: 'sermon', label: 'Sermon', icon: 'mic-outline', title: 'Message', minutes: 40 },
  { kind: 'other', label: 'Other', icon: 'ellipsis-horizontal', minutes: 3 },
];

/** A new part of a kind, as added to a plan: its usual name and minutes. */
export function newPart(kind: PartKind): ServicePart {
  const k = PART_KINDS.find((x) => x.kind === kind)!;
  return blankPart({ kind, title: k.title ?? k.label, minutes: k.minutes, purpose: '' });
}

/** The settled 40-minute order of the Wednesday prayer meeting. */
export const PRAYER_ORDER: OrderPart[] = [
  { kind: 'hymn', title: 'Opening hymn', minutes: 4, purpose: 'A brief hymn or selected stanzas that direct the heart toward God.' },
  { kind: 'scripture', title: 'Scripture and brief exhortation', minutes: 5, purpose: 'Read a short passage; give one clear observation in 3–5 minutes; turn it immediately toward prayer. Not a second sermon.' },
  { kind: 'prayer', title: 'Pastor opens in prayer', minutes: 4, purpose: 'Adoration, confession, dependence, and a prayer for God to govern the meeting.' },
  { kind: 'assigned', title: 'First brother: assigned emphasis', minutes: 5, purpose: 'One focused subject. Avoid trying to pray around the entire circle of needs.' },
  { kind: 'hymn', title: 'Short hymn or selected stanzas', minutes: 3, purpose: 'A brief reset that keeps the meeting worshipful without crowding out prayer.' },
  { kind: 'assigned', title: 'Second brother: assigned emphasis', minutes: 5, purpose: 'A second focused subject, normally different from the first.' },
  { kind: 'open', title: 'Open congregational prayer', minutes: 12, purpose: 'Men and women may pray. Encourage brief, earnest prayers so several can take part. Silence is not failure.' },
  { kind: 'prayer', title: 'Pastor closes', minutes: 2, purpose: 'Gather remaining burdens, give thanks, and conclude the meeting.' },
];

/** The church's Lord's Day order, as in its weekly bulletin. */
export const LORDS_DAY_ORDER: OrderPart[] = [
  { kind: 'call', title: 'Call to Worship', minutes: 2, purpose: 'God’s own Word summoning His gathered people to worship Him.' },
  { kind: 'hymn', title: 'Hymn', minutes: 4, purpose: '' },
  { kind: 'prayer', title: 'Pastoral Prayer', minutes: 7, purpose: '' },
  { kind: 'scripture', title: 'Scripture Reading', minutes: 4, purpose: '' },
  { kind: 'confession', title: 'London Baptist Confession', minutes: 3, purpose: '' },
  { kind: 'hymn', title: 'Hymn', minutes: 4, purpose: '' },
  { kind: 'hymn', title: 'Doxology', minutes: 1, purpose: '' },
  { kind: 'sermon', title: 'Message', minutes: 40, purpose: '' },
  { kind: 'hymn', title: 'Hymn', minutes: 4, purpose: '' },
];

export const OTHER_ORDER: OrderPart[] = [
  { kind: 'hymn', title: 'Hymn', minutes: 4, purpose: '' },
  { kind: 'scripture', title: 'Scripture reading', minutes: 4, purpose: '' },
  { kind: 'prayer', title: 'Prayer', minutes: 4, purpose: '' },
  { kind: 'sermon', title: 'Message', minutes: 20, purpose: '' },
  { kind: 'hymn', title: 'Hymn', minutes: 4, purpose: '' },
  { kind: 'prayer', title: 'Closing prayer', minutes: 2, purpose: '' },
];

const BUILT_IN: Record<ServiceType, OrderPart[]> = { prayer: PRAYER_ORDER, 'lords-day': LORDS_DAY_ORDER, other: OTHER_ORDER };

/** The order a new service starts with: the pastor's own, if he saved one. */
export const orderFor = (type: ServiceType, rhythm: Pick<Rhythm, 'orders'>) => rhythm.orders?.[type]?.length ? rhythm.orders[type]! : BUILT_IN[type];
export const builtInOrder = (type: ServiceType) => BUILT_IN[type];
export const toOrder = (parts: ServicePart[]): OrderPart[] => parts.map(({ kind, title, minutes, purpose }) => ({ kind, title, minutes, purpose }));

/** A line saying what a part holds: its hymn, passage, paragraph or question. */
export function partSummary(p: ServicePart): string {
  switch (p.kind) {
    case 'hymn':
      return p.hymn;
    case 'call':
    case 'scripture':
      return p.passage;
    case 'confession':
      return p.reading ? `Chapter ${p.reading.chapter}, paragraph ${p.reading.paragraph}: ${p.reading.chapterTitle}` : 'No paragraph chosen yet';
    case 'catechism':
      return p.catechism ? `Question ${p.catechism.n}: ${p.catechism.question}` : 'No question chosen yet';
    case 'sermon':
      return [p.subject ? `“${p.subject}”` : '', p.passage].filter(Boolean).join(' · ');
    case 'assigned':
      return p.subject;
    default:
      return '';
  }
}

/** The confession reading made a catechism question, or the other way round, keeping its place and reader. */
export function swapReading(p: ServicePart): ServicePart {
  const to: PartKind = p.kind === 'confession' ? 'catechism' : 'confession';
  const k = PART_KINDS.find((x) => x.kind === to)!;
  const named = PART_KINDS.some((x) => x.kind === p.kind && (x.title ?? x.label) === p.title) || p.title === 'Confession reading';
  return { ...p, kind: to, title: named ? (k.title ?? k.label) : p.title, reading: null, catechism: null, told_at: p.leader ? null : p.told_at };
}

export const blankPart = (p: OrderPart): ServicePart => ({ ...p, id: newId(), hymn: '', passage: '', leader: null, subject: '', notes: '', told_at: null, reading: null, catechism: null });

export const totalMinutes = (parts: Pick<ServicePart, 'minutes'>[]) => parts.reduce((n, p) => n + (Number(p.minutes) || 0), 0);

const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** The next day (today included) that falls on a weekday. */
export function nextWeekday(weekday: number, from = new Date()) {
  return addDays(from, (weekday - from.getDay() + 7) % 7);
}

/** The prayer meetings before a date, latest first. */
const before = (services: Service[], date: string, type: ServiceType = 'prayer') =>
  services.filter((s) => s.type === type && s.date < date).sort((a, b) => b.date.localeCompare(a.date));

/**
 * The next week of the Scripture rotation: the one after the last meeting's, so a missed Wednesday
 * loses nothing. The first plan starts at week 1 (the pastor can move it on).
 */
export function nextWeek(services: Service[], date: string) {
  const last = before(services, date).find((s) => s.week);
  return last ? (last.week! % ROTATION.length) + 1 : 1;
}

/** The next pairing of burdens for the two men: A, B, C, then A again. */
export function nextPairing(services: Service[], date: string): 'A' | 'B' | 'C' {
  const last = before(services, date).find((s) => s.pairing);
  if (!last) return 'A';
  const i = PAIRINGS.findIndex((p) => p.id === last.pairing);
  return PAIRINGS[(i + 1) % PAIRINGS.length].id;
}

/**
 * Parts someone other than the pastor may be given: reading the Scripture or the call to worship,
 * a confession reading, a prayer, the sermon (a visiting preacher), anything else. The brother
 * leading in prayer ('assigned') has his own place, with his burden.
 */
export const PERSON_KINDS: PartKind[] = ['call', 'scripture', 'confession', 'catechism', 'prayer', 'sermon', 'other'];
const READING_KINDS: PartKind[] = ['call', 'scripture', 'confession', 'catechism'];
export const takesPerson = (k: PartKind) => k === 'assigned' || PERSON_KINDS.includes(k);

/** How a part's person is spoken of: "Who reads?", "Read by", "last read". */
export function personWords(k: PartKind) {
  if (READING_KINDS.includes(k)) return { ask: 'Who reads?', by: 'Read by', did: 'read', history: READING_KINDS };
  if (k === 'sermon') return { ask: 'Who preaches?', by: 'Preaching', did: 'preached', history: ['sermon'] as PartKind[] };
  if (k === 'assigned') return { ask: 'Choose who leads', by: 'Call on', did: 'led', history: ['assigned'] as PartKind[] };
  return { ask: 'Who leads?', by: 'Led by', did: 'led', history: [k] };
}

const sameLeader = (a: Leader | null | undefined, b: Leader | null | undefined) =>
  !!a && !!b && (a.member_id && b.member_id ? a.member_id === b.member_id : a.name.trim().toLowerCase() === b.name.trim().toLowerCase());

/** When someone last took a kind of part (YYYY-MM-DD), and how many times: by default, leading in prayer. */
export function ledHistory(services: Service[], man: Leader, beforeDate?: string, kinds: PartKind[] = ['assigned']) {
  const dates = services
    .filter((s) => !beforeDate || s.date < beforeDate)
    .filter((s) => s.parts.some((p) => kinds.includes(p.kind) && sameLeader(p.leader, man)))
    .map((s) => s.date)
    .sort();
  return { last: dates[dates.length - 1] ?? null, count: dates.length };
}

/**
 * The men to ask next: those who have waited longest (or never led) first, so the asking goes round
 * all the faithful men rather than only the most eloquent.
 */
export function suggestMen(services: Service[], men: Leader[], date: string, exclude: (Leader | null)[] = [], kinds: PartKind[] = ['assigned']) {
  return men
    .filter((m) => !exclude.some((x) => sameLeader(x, m)))
    .map((m) => ({ man: m, ...ledHistory(services, m, date, kinds) }))
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '') || a.count - b.count || a.man.name.localeCompare(b.man.name));
}

/** A new service, filled in from the rotations and the pastor's order. */
export function newService(type: ServiceType, date: string, ctx: { services: Service[]; rhythm: Pick<Rhythm, 'orders' | 'praying_men'> }): Service {
  const now = new Date().toISOString();
  const info = typeInfo(type);
  const parts = orderFor(type, ctx.rhythm).map(blankPart);
  const s: Service = {
    id: newId(), kind: 'service', deleted: false, created_at: now, updated_at: now,
    type, title: info.title, date, time: info.time, week: null, pairing: null, theme: '', parts,
    request_ids: [], burdens: '', run: null, after_notes: '',
  };
  if (type !== 'prayer') return s;
  // The prayer meeting: the week's passage and the two burdens, and the men who have waited longest.
  const week = nextWeek(ctx.services, date);
  const pairing = nextPairing(ctx.services, date);
  const pair = PAIRINGS.find((p) => p.id === pairing)!;
  s.week = week;
  s.pairing = pairing;
  s.theme = ROTATION[week - 1].theme;
  const scripture = parts.find((p) => p.kind === 'scripture');
  if (scripture) scripture.passage = ROTATION[week - 1].passage;
  const assigned = parts.filter((p) => p.kind === 'assigned');
  if (assigned[0]) assigned[0].subject = pair.first;
  if (assigned[1]) assigned[1].subject = pair.second;
  return s;
}

/** Use another week of the rotation: its theme, and its passage for the Scripture (unless the pastor chose his own). */
export function withWeek(s: Service, week: number): Service {
  const old = s.week ? ROTATION[s.week - 1] : null;
  const next = ROTATION[week - 1];
  return {
    ...s,
    week,
    theme: next.theme,
    parts: s.parts.map((p) => (p.kind === 'scripture' && (!p.passage || p.passage === old?.passage) ? { ...p, passage: next.passage } : p)),
  };
}

/** Use another pairing of burdens for the two men. */
export function withPairing(s: Service, pairing: 'A' | 'B' | 'C'): Service {
  const pair = PAIRINGS.find((p) => p.id === pairing)!;
  let n = 0;
  return {
    ...s,
    pairing,
    parts: s.parts.map((p) => {
      if (p.kind !== 'assigned') return p;
      const subject = n === 0 ? pair.first : n === 1 ? pair.second : p.subject;
      n++;
      return { ...p, subject, told_at: subject === p.subject ? p.told_at : null };
    }),
  };
}

/** The upcoming service of a type (today or later), and the date the next one would fall on. */
export function upcoming(services: Service[], type: ServiceType, from = new Date()) {
  const today = ymd(from);
  const info = typeInfo(type);
  const planned = services.find((s) => s.type === type && s.date >= today) ?? null;
  const next = info.weekday != null ? ymd(nextWeekday(info.weekday, from)) : null;
  return { planned, next };
}

/** What still needs doing before a service. */
export function readiness(s: Service) {
  const todo: string[] = [];
  for (const p of s.parts) {
    if (p.kind === 'assigned' && !p.leader) todo.push(`Choose who leads: ${p.subject || p.title}`);
    else if (p.leader && !p.told_at) todo.push(`Let ${p.leader.name} know: ${p.title}`);
    if ((p.kind === 'scripture' || p.kind === 'call') && !p.passage) todo.push(`Choose the passage: ${p.title}`);
    if (p.kind === 'hymn' && !p.hymn && p.title !== 'Doxology') todo.push(`Choose the hymn: ${p.title}`);
    if (p.kind === 'confession' && !p.reading) todo.push('Choose the confession paragraph');
    if (p.kind === 'catechism' && !p.catechism) todo.push('Choose the catechism question');
  }
  return todo;
}

/** A plain-text copy of the plan, to print, send, or paste into a bulletin. */
export function planText(s: Service, when: string) {
  const lines = [`${s.title}`, when, ''];
  if (s.theme) lines.push(`Theme: ${s.theme}${s.week ? ` (week ${s.week} of 52)` : ''}`, '');
  let t = 0;
  for (const p of s.parts) {
    const bits = [p.hymn, p.passage, p.reading ? `Chapter ${p.reading.chapter}, paragraph ${p.reading.paragraph}` : '', p.catechism ? `Question ${p.catechism.n}` : '', p.leader?.name, p.subject].filter(Boolean).join(' · ');
    lines.push(`${String(Math.floor(t / 60)).padStart(1, '0')}:${String(t % 60).padStart(2, '0')}  ${p.title}${bits ? ` — ${bits}` : ''}`);
    t += Number(p.minutes) || 0;
  }
  lines.push(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}  End`);
  if (s.burdens.trim()) lines.push('', 'Burdens:', s.burdens.trim());
  return lines.join('\n');
}

/** The note asking a brother to lead in prayer, or someone to read, pray or preach. */
export function askText(s: Service, part: ServicePart, when: string, from: string) {
  if (part.kind !== 'assigned') return askToTakePart(s, part, when, from);
  const first = part.leader?.name.split(/\s+/)[0] ?? 'Brother';
  return [
    `${first}, would you lead us in prayer at the ${s.title.toLowerCase().includes('prayer') ? 'prayer meeting' : s.title} ${when}?`,
    part.subject ? `I’d like to ask you to pray for one burden: ${part.subject.charAt(0).toLowerCase()}${part.subject.slice(1)}.` : '',
    'No need to cover everything: just bring that one burden before the Lord for the church, for a few minutes.',
    `Thank you, brother.${from ? ` ${from}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function askToTakePart(s: Service, part: ServicePart, when: string, from: string) {
  const first = part.leader?.name.split(/\s+/)[0] ?? 'Friend';
  const r = part.reading;
  const what =
    part.kind === 'scripture' ? `read the Scripture${part.passage ? `, ${part.passage}` : ''}`
    : part.kind === 'call' ? `read the call to worship${part.passage ? `, ${part.passage}` : ''}`
    : part.kind === 'confession' ? `read from the London Baptist Confession${r ? `, chapter ${r.chapter}, paragraph ${r.paragraph} (${r.chapterTitle})` : ''}`
    : part.kind === 'catechism' ? `read from Keach’s Catechism${part.catechism ? `, question ${part.catechism.n} (“${part.catechism.question}”)` : ''}`
    : part.kind === 'sermon' ? `bring the message${part.passage ? ` from ${part.passage}` : ''}`
    : part.kind === 'prayer' ? `lead us in prayer (${part.title.toLowerCase()})`
    : `take “${part.title}”`;
  const service = s.title.toLowerCase().includes('prayer') ? 'the prayer meeting' : s.title;
  return [`${first}, would you ${what} at ${service} ${when}?`, `Thank you!${from ? ` ${from}` : ''}`]
    .filter(Boolean)
    .join('\n\n');
}
