/**
 * The church directory of families and attendance (docs/DIRECTORY.md): names, ordering, ages,
 * and what the attendance records say about each person.
 */
import { api, type AttendanceKind, type AttendanceService, type ChurchStatus, type Household, type HouseholdMember, type Relation } from './data';
import { formatDate, parseLocalDate, toYMD } from './format';
import { sortKey } from './pastoral/rhythm';
import { useAsync } from './useAsync';

export const RELATIONS: { value: Relation; label: string }[] = [
  { value: 'head', label: 'Head of household' },
  { value: 'wife', label: 'Wife' },
  { value: 'husband', label: 'Husband' },
  { value: 'son', label: 'Son' },
  { value: 'daughter', label: 'Daughter' },
  { value: 'child', label: 'Child' },
  { value: 'other', label: 'Other' },
];
export const relationLabel = (r: Relation) => RELATIONS.find((x) => x.value === r)?.label ?? 'Other';

export const STATUSES: { value: ChurchStatus; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'attender', label: 'Regular attender' },
  { value: 'visitor', label: 'Visitor' },
];
export const statusLabel = (s: ChurchStatus) => STATUSES.find((x) => x.value === s)?.label ?? 'Member';

const isChild = (r: Relation) => r === 'son' || r === 'daughter' || r === 'child';
const RANK: Record<Relation, number> = { head: 0, wife: 1, husband: 1, son: 2, daughter: 2, child: 2, other: 3 };

/** The head first, then the wife or husband, then the children oldest first, then anyone else. */
export function sortMembers<T extends Pick<HouseholdMember, 'relation' | 'birth_date' | 'sort'>>(list: T[]): T[] {
  return [...list].sort(
    (a, b) => RANK[a.relation] - RANK[b.relation] || (a.birth_date ?? '9999').localeCompare(b.birth_date ?? '9999') || a.sort - b.sort,
  );
}

export const fullName = (m: Pick<HouseholdMember, 'first_name' | 'last_name'>) => `${m.first_name} ${m.last_name}`.trim();

/** Age in years today, from YYYY-MM-DD; null when the birthday isn't known. */
export function ageOf(birth: string | null | undefined, on = new Date()): number | null {
  if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const b = parseLocalDate(birth);
  let age = on.getFullYear() - b.getFullYear();
  if (on.getMonth() < b.getMonth() || (on.getMonth() === b.getMonth() && on.getDate() < b.getDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

type SummaryMember = Pick<HouseholdMember, 'first_name' | 'relation' | 'birth_date' | 'archived' | 'sort'>;
/** "Thomas & Anne · Benjamin (9), Lucy (6)". */
export function familySummary(h: { members: SummaryMember[] }) {
  const live = sortMembers(h.members.filter((m) => !m.archived));
  const adults = live.filter((m) => !isChild(m.relation) && m.relation !== 'other').map((m) => m.first_name);
  const kids = live.filter((m) => isChild(m.relation)).map((m) => {
    const age = ageOf(m.birth_date);
    return age !== null && age < 18 ? `${m.first_name} (${age})` : m.first_name;
  });
  const others = live.filter((m) => m.relation === 'other').map((m) => m.first_name);
  return [adults.join(' & '), kids.join(', '), others.join(', ')].filter(Boolean).join(' · ');
}

/** The family's surname, from its head (or the family's name). */
export function surnameOf(h: Pick<Household, 'name' | 'members'>) {
  const head = h.members.find((m) => m.relation === 'head' && m.last_name.trim());
  if (head) return head.last_name.trim();
  const words = h.name.replace(/^the\s+/i, '').replace(/\s+(family|household)$/i, '').trim().split(/\s+/);
  return words[words.length - 1] ?? '';
}

/** What to call a family when no name was typed: "The Reed family", or the one person's name. */
export function suggestedName(members: Pick<HouseholdMember, 'first_name' | 'last_name' | 'relation' | 'archived'>[]) {
  const live = members.filter((m) => !m.archived && m.first_name.trim());
  const head = live.find((m) => m.relation === 'head') ?? live[0];
  if (!head) return '';
  if (live.length === 1) return fullName(head);
  return head.last_name.trim() ? `The ${head.last_name.trim()} family` : `${head.first_name.trim()}’s family`;
}

export const byFamily = (a: Household, b: Household) => sortKey(a.name).localeCompare(sortKey(b.name));

export type DraftMember = Omit<HouseholdMember, 'id' | 'household_id'> & { id?: string; key: string };
let draftSeq = 0;
export function draftMember(relation: Relation, last_name = '', more: Partial<DraftMember> = {}): DraftMember {
  return {
    key: `d${++draftSeq}`, first_name: '', last_name, relation, status: 'member', birth_date: null, phone: '', email: '', member_id: null, archived: false, sort: 0, ...more,
  };
}

/**
 * Turn the Pastor's Desk's typed household into family members:
 * "Tom and Anne; Ben (9), Lucy (6)" → Tom (head), Anne (wife), Ben and Lucy (children).
 */
export function parseHousehold(text: string, familyName: string): DraftMember[] {
  const last = surnameOf({ name: familyName, members: [] });
  const [adultPart, ...rest] = text.split(';');
  const clean = (s: string) => s.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
  const adults = (adultPart ?? '').split(/\s*(?:,|&|\band\b)\s*/i).map(clean).filter(Boolean);
  const kids = rest.join(',').split(/\s*,\s*/).map(clean).filter(Boolean);
  // "Margaret Ellis" with no household: one person, named by the family's name.
  if (!adults.length && !kids.length) {
    const words = familyName.replace(/^the\s+/i, '').replace(/\s+(family|household)$/i, '').trim().split(/\s+/);
    return /\bfamily\b/i.test(familyName) || words.length < 2 ? [draftMember('head', last)] : [draftMember('head', words.pop()!, { first_name: words.join(' ') })];
  }
  // "Tom, Anne, Ben, Lucy" with no semicolon: the first two are the parents when there are more than two.
  const parents = rest.length ? adults : adults.slice(0, Math.min(2, adults.length));
  const children = rest.length ? kids : adults.slice(parents.length);
  const split = (n: string) => {
    const w = n.split(' ');
    return w.length > 1 ? { first_name: w.slice(0, -1).join(' '), last_name: w[w.length - 1] } : { first_name: n, last_name: last };
  };
  return [
    ...parents.map((n, i) => draftMember(i === 0 ? 'head' : i === 1 ? 'wife' : 'other', last, split(n))),
    ...children.map((n) => draftMember('child', last, split(n))),
  ];
}

export function useDirectory(enabled = true) {
  return useAsync(() => (enabled ? api.listHouseholds() : Promise.resolve([] as Household[])), [enabled], ['directory']);
}

// ── Attendance ───────────────────────────────────────────────────────────────────────────────
/** A choice when taking attendance. Wednesday evening is kept as an 'other' service with that name. */
export type ServiceChoice = AttendanceKind | 'wednesday';
export const WEDNESDAY = 'Wednesday evening';
export const KINDS: { value: ServiceChoice; label: string; short: string }[] = [
  { value: 'lords-day-am', label: 'Lord’s Day morning', short: 'Morning' },
  { value: 'lords-day-pm', label: 'Lord’s Day evening', short: 'Evening' },
  { value: 'wednesday', label: WEDNESDAY, short: 'Wednesday' },
  { value: 'prayer', label: 'Prayer meeting', short: 'Prayer meeting' },
  { value: 'other', label: 'Other', short: 'Other' },
];
export const serviceLabel = (s: Pick<AttendanceService, 'kind' | 'title'>) => (s.kind === 'other' && s.title.trim() ? s.title.trim() : KINDS.find((k) => k.value === s.kind)?.label ?? 'Service');

/** The service most likely being counted now: Sunday morning or evening, or Wednesday evening. */
export function likelyKind(d = new Date()): ServiceChoice {
  if (d.getDay() === 0) return d.getHours() < 15 ? 'lords-day-am' : 'lords-day-pm';
  if (d.getDay() === 3) return 'wednesday';
  return 'lords-day-am';
}
/** The given weekday (0 = Sunday) on or before this day (YYYY-MM-DD). */
export function lastWeekday(weekday: number, d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() - weekday + 7) % 7));
  return toYMD(x);
}
export function weeksAgo(n: number, d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - n * 7);
  return toYMD(x);
}

export const totalOf = (s: AttendanceService) => s.present.length + s.visitors;

/** How someone has been coming to the Lord's Day morning service, from the records loaded. */
export function personRecord(personId: string, services: AttendanceService[], kind: AttendanceKind = 'lords-day-am') {
  const list = services.filter((s) => s.kind === kind).sort((a, b) => b.date.localeCompare(a.date));
  const lastHere = services.filter((s) => s.present.includes(personId)).sort((a, b) => b.date.localeCompare(a.date))[0]?.date ?? null;
  const recent = list.slice(0, 8);
  return { lastHere, recent: recent.length, here: recent.filter((s) => s.present.includes(personId)).length };
}

export const shortDate = (ymd: string) => formatDate(parseLocalDate(ymd), { weekday: true });

/**
 * Members and regular attenders who missed the last three Lord's Day mornings recorded: a nudge to
 * call on them. Each with the last day they were at any service, if they were in the records.
 */
export function notSeenLately(households: Household[], services: AttendanceService[], misses = 3) {
  const mornings = services.filter((s) => s.kind === 'lords-day-am').sort((a, b) => b.date.localeCompare(a.date));
  if (mornings.length < misses) return [];
  const last = mornings.slice(0, misses);
  const out: { person: HouseholdMember; household: Household; lastHere: string | null }[] = [];
  for (const h of households) {
    if (h.archived) continue;
    for (const m of h.members) {
      if (m.archived || m.status === 'visitor') continue;
      if (last.some((s) => s.present.includes(m.id))) continue;
      out.push({ person: m, household: h, lastHere: personRecord(m.id, services).lastHere });
    }
  }
  return out.sort((a, b) => (a.lastHere ?? '').localeCompare(b.lastHere ?? '') || byFamily(a.household, b.household));
}
