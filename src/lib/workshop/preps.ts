/**
 * Sermon preparations: one per sermon, 20 steps each (src/lib/workshop/workbook.ts).
 *
 * Like notes, a preparation is saved on the device first and synced in the background to the
 * pastor's account, where only he can read it (supabase/migrations/…_sermon_workshop.sql).
 */
import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { parseReference, type BibleRef } from '../bible/books';
import { cleanRef, findReferences, refKey } from '../bible/refs';
import { api, type PrepRecord } from '../data';
import type { NoteLocation } from '../notes';
import { newId } from '../notes';
import { useSession } from '../session';
import { readStored, useStoredState, writeStored } from '../storage';
import { STEPS, type StepDef, type StepField } from './workbook';

export type StepStatus = 'not-started' | 'in-progress' | 'done' | 'paper' | 'skipped';
export const STATUS_LABELS: Record<StepStatus, string> = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  done: 'Done',
  paper: 'Done on paper',
  skipped: 'Skipped',
};

/** Where a clip came from, so it can be opened again. */
export type ClipSource = NoteLocation | { type: 'bible'; ref: BibleRef } | { type: 'doctrine'; id: string } | { type: 'claude' } | { type: 'commentary-verse'; commentaryId: string; book: string; chapter: number; verse: number };
export type Clip = { id: string; text: string; source: string; from?: ClipSource; added_at: string };
export type Photo = { id: string; path: string; transcript?: string; added_at: string };
export type StepWork = {
  status: StepStatus;
  fields: Record<string, string>;
  clips: Clip[];
  photos: Photo[];
  /** What Claude suggested for this step, kept with it. */
  /** Step 13: how many divisions the sermon has (Steps 13 and 14 show a set of boxes for each). */
  divisions?: number;
  suggestions?: { suggestions: { title: string; body: string }[]; questions: string[]; cautions: string[]; asked?: string; at: string } | null;
  updated_at?: string;
};
export type Prep = Omit<PrepRecord, 'steps' | 'insights'> & { steps: Record<string, StepWork>; insights: PassageInsights | null; dirty?: boolean };

export type PassageInsights = {
  summary: string;
  context: string;
  doctrines: { id: string; why: string; weight: 'central' | 'supporting' }[];
  other_doctrines: { name: string; why: string }[];
  key_words: { word: string; original: string; strongs: string; note: string }[];
  cross_references: { reference: string; why: string }[];
  confessions: { reference: string; why: string }[];
  questions: string[];
  misreadings: { misreading: string; correction: string }[];
  christ: string;
  uses: { kind: 'instruction' | 'refutation' | 'exhortation' | 'dehortation' | 'comfort' | 'trial'; text: string }[];
};

export const emptyStep = (): StepWork => ({ status: 'not-started', fields: {}, clips: [], photos: [] });
export const stepWork = (p: Prep, n: number): StepWork => ({ ...emptyStep(), ...(p.steps[String(n)] ?? {}) });

/** "Romans 8:28" → the reference, or null. */
export function passageRef(text: string | null | undefined): BibleRef | null {
  if (!text?.trim()) return null;
  const t = text.replace(/[–—]/g, '-');
  const r = parseReference(t) ?? findReferences(t)[0] ?? null;
  return r ? cleanRef(r) : null;
}
/** The cache key for Claude's insights: the preaching text ("ROM.8.28"). */
export const insightKey = (r: BibleRef) => refKey(cleanRef(r));

export function blankPrep(init: Partial<Prep> = {}): Prep {
  const now = new Date().toISOString();
  return { id: newId(), title: '', passage: '', unit: '', preach_on: null, quick: false, steps: {}, insights: null, sermon_id: null, completed_at: null, deleted: false, created_at: now, updated_at: now, ...init };
}

export const hasWork = (w: StepWork) => Object.values(w.fields).some((v) => v?.trim()) || w.clips.length > 0 || w.photos.length > 0;
export const isFinished = (s: StepStatus) => s === 'done' || s === 'paper' || s === 'skipped';
export function visibleSteps(p: Prep): StepDef[] {
  return p.quick ? STEPS.filter((s) => s.quick) : STEPS;
}
export function progress(p: Prep) {
  const steps = visibleSteps(p);
  const done = steps.filter((s) => isFinished(stepWork(p, s.n).status)).length;
  return { done, total: steps.length };
}
// ─────────────────────────── divisions (Steps 12–14) ───────────────────────────

export const MAX_DIVISIONS = 12;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const roman = (i: number) => ROMAN[i - 1] ?? String(i);

/** Step 13's questions for each division: d{n}h (heading), d{n}b, d{n}d, d{n}e, d{n}p. */
const DIVISION_PARTS: { k: string; label: string; lines: number }[] = [
  { k: 'h', label: 'heading', lines: 2 },
  { k: 'b', label: 'Biblical: what does the text say, and how do its words and logic prove this point?', lines: 2 },
  { k: 'd', label: 'Doctrinal: what truth is being taught?', lines: 2 },
  { k: 'e', label: 'Experiential: what does believing or disbelieving it look like in the heart? How do true and false profession differ here?', lines: 2 },
  { k: 'p', label: 'Practical: what must the hearer do, stop, trust, confess, seek, endure or change?', lines: 2 },
];
/** Step 14's uses, asked of each division: u{n}_{use}. The same ids alone are the uses for the sermon as a whole. */
export const USES: { id: string; label: string; hint: string }[] = [
  { id: 'instruction', label: 'Instruction', hint: 'What does this point teach the hearer to believe?' },
  { id: 'confutation', label: 'Confutation', hint: 'What error does it overturn?' },
  { id: 'exhortation', label: 'Exhortation', hint: 'What duty does it press?' },
  { id: 'dehortation', label: 'Dehortation / reproof', hint: 'What sin does it warn against?' },
  { id: 'comfort', label: 'Comfort', hint: 'What consolation does it give the believer?' },
  { id: 'trial', label: 'Trial', hint: 'How may the hearer examine himself by it?' },
];
const divisionKey = /^d(\d+)[hbdep]$|^u(\d+)_/;

/** Step 12's tentative divisions, one per line, without their numbering. */
export function tentativeDivisions(p: Prep): string[] {
  return (stepWork(p, 12).fields.divisions ?? '')
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[ivx]+|\d+)[.)]\s*|^\s*[•\-–]\s*/i, '').trim())
    .filter(Boolean);
}

/**
 * How many divisions the sermon has: as set on Step 13, else as many as Step 12 lists (four if
 * none), and never fewer than the last one written in.
 */
export function divisionCount(p: Prep): number {
  let last = 0;
  for (const n of [13, 14])
    for (const [id, v] of Object.entries(stepWork(p, n).fields)) {
      const m = v?.trim() ? id.match(divisionKey) : null;
      if (m) last = Math.max(last, Number(m[1] ?? m[2]));
    }
  const set = stepWork(p, 13).divisions ?? (Math.min(tentativeDivisions(p).length, MAX_DIVISIONS) || 4);
  return Math.max(1, set, last);
}

/** A division's heading: Step 13's, or Step 12's tentative one. */
export const divisionHeading = (p: Prep, i: number) => stepWork(p, 13).fields[`d${i}h`]?.trim() || tentativeDivisions(p)[i - 1] || '';

/** The boxes a step shows for this preparation: Steps 13 and 14 have a set for each division. */
export function fieldsFor(step: StepDef, p: Prep): StepField[] {
  const count = divisionCount(p);
  const each = Array.from({ length: count }, (_, i) => i + 1);
  if (step.n === 13) return each.flatMap((i) => DIVISION_PARTS.map((d) => ({ id: `d${i}${d.k}`, label: `Division ${i}: ${d.label}`, lines: d.lines })));
  if (step.n === 14) {
    const w = stepWork(p, 14);
    // Uses written for the sermon as a whole, before they were asked of each division, are kept.
    const whole = USES.some((u) => w.fields[u.id]?.trim()) ? USES.map((u) => ({ id: u.id, label: `The whole sermon: ${u.label}`, lines: 2 })) : [];
    const rest = step.fields.filter((f) => !USES.some((u) => u.id === f.id));
    return [...each.flatMap((i) => USES.map((u) => ({ id: `u${i}_${u.id}`, label: `Division ${i}: ${u.label}`, lines: 2 }))), ...whole, ...rest];
  }
  return step.fields;
}

/** A box's question, for any box a step can have (Steps 13 and 14's are numbered by division). */
export function labelFor(step: StepDef, id: string): string {
  const fixed = step.fields.find((f) => f.id === id);
  if (fixed && !(step.n === 13 && /^d\d/.test(id))) return fixed.label;
  const d = id.match(/^d(\d+)([hbdep])$/);
  if (d) return `Division ${d[1]}: ${DIVISION_PARTS.find((x) => x.k === d[2])!.label}`;
  const u = id.match(/^u(\d+)_(\w+)$/);
  const use = u && USES.find((x) => x.id === u[2]);
  if (use) return `Division ${u![1]}: ${use.label}`;
  return fixed?.label ?? id;
}

/** The division's number in a Step 13 or 14 box id, or null. */
export const divisionOf = (id: string) => {
  const m = id.match(divisionKey);
  return m ? Number(m[1] ?? m[2]) : null;
};

/** Renumber Step 13 and 14 boxes: `to(i)` gives each division's new number, or null to drop it. */
function renumber(fields: Record<string, string>, to: (i: number) => number | null) {
  const out: Record<string, string> = {};
  for (const [id, v] of Object.entries(fields)) {
    const i = divisionOf(id);
    if (i == null) out[id] = v;
    else {
      const j = to(i);
      if (j != null) out[id.replace(/^d\d+/, `d${j}`).replace(/^u\d+_/, `u${j}_`)] = v;
    }
  }
  return out;
}

/** The preparation with a division added at the end. */
export function addDivision(p: Prep): Prep {
  const count = Math.min(divisionCount(p) + 1, MAX_DIVISIONS);
  const w = stepWork(p, 13);
  return { ...p, steps: { ...p.steps, '13': { ...w, divisions: count, updated_at: new Date().toISOString() } } };
}

/** Whether a division has anything written in it (Step 13 or 14). */
export const divisionHasWork = (p: Prep, i: number) =>
  [13, 14].some((n) => Object.entries(stepWork(p, n).fields).some(([id, v]) => divisionOf(id) === i && v?.trim()));

/** The preparation with division `k` taken out of Steps 13 and 14, and the ones after it moved up. */
export function removeDivision(p: Prep, k: number): Prep {
  const count = divisionCount(p);
  if (count <= 1) return p;
  const to = (i: number) => (i === k ? null : i > k ? i - 1 : i);
  const now = new Date().toISOString();
  const w13 = stepWork(p, 13);
  const w14 = stepWork(p, 14);
  return {
    ...p,
    steps: {
      ...p.steps,
      '13': { ...w13, fields: renumber(w13.fields, to), divisions: count - 1, updated_at: now },
      ...(p.steps['14'] ? { '14': { ...w14, fields: renumber(w14.fields, to), updated_at: now } } : {}),
    },
  };
}

/** Begun: a step marked or written in, or some of the sermon written out. */
export const isStarted = (p: Prep) =>
  !!p.manuscript?.trim() || Object.values(p.steps).some((w) => (w?.status && w.status !== 'not-started') || hasWork({ ...emptyStep(), ...w }));

/** Where a preparation sits in the Workshop's list. */
export type PrepStage = 'working' | 'waiting' | 'completed';
export const prepStage = (p: Prep): PrepStage => (p.completed_at ? 'completed' : isStarted(p) ? 'working' : 'waiting');

/** The next step to work on: the first not finished. */
export function nextStep(p: Prep) {
  return visibleSteps(p).find((s) => !isFinished(stepWork(p, s.n).status)) ?? null;
}

// ─────────────────────────── store & sync ───────────────────────────

type Store = Record<string, Prep>;
const storeKey = (uid: string | null | undefined) => `preps:${uid ?? 'guest'}`;
const pulledKey = (uid: string) => `preps-pulled:${uid}`;
const toRecord = ({ dirty: _d, ...p }: Prep): PrepRecord => p as PrepRecord;

let syncing: Promise<void> | null = null;
/** Asked for while one was running, perhaps after it had looked for changes: go round once more. */
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSync(uid: string | null | undefined, delay = 2000) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncPreps(uid), delay);
}

export function syncPreps(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    const key = storeKey(uid);
    const local = await readStored<Store>(key, {});
    const outgoing = Object.values(local).filter((p) => p.dirty);
    if (outgoing.length) {
      await api.pushPreps(outgoing.map(toRecord));
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const p of outgoing) if (next[p.id]?.updated_at === p.updated_at) next[p.id] = { ...next[p.id], dirty: false };
      writeStored(key, next);
    }
    const since = await readStored<string | null>(pulledKey(uid), null);
    const remote = await api.pullPreps(since);
    if (remote.length) {
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const r of remote) {
        const mine = next[r.id];
        // Newest edit wins, whichever device it came from.
        if (!mine || r.updated_at > mine.updated_at) next[r.id] = { ...(r as unknown as Prep), dirty: false };
      }
      writeStored(key, next);
      writeStored(pulledKey(uid), remote[remote.length - 1].updated_at);
    }
  })()
    .catch(() => {
      // Offline: preparations stay on the device and sync next time.
    })
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncPreps(uid);
      }
    });
  return syncing;
}

/** Keeps preparations in sync while the Workshop is open. */
export function usePrepSync() {
  const { profile, isPastor, online } = useSession();
  const uid = isPastor ? profile?.id : undefined;
  useEffect(() => {
    if (!uid) return;
    if (online) syncPreps(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncPreps(uid));
    return () => sub.remove();
  }, [uid, online]);
}

export function usePreps() {
  const { profile } = useSession();
  const uid = profile?.id ?? null;
  const [store, , ready] = useStoredState<Store>(storeKey(uid), {});
  const preps = useMemo(() => Object.values(store).filter((p) => !p.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [store]);

  const save = useCallback(
    async (prep: Prep) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      const saved: Prep = { ...prep, updated_at: new Date().toISOString(), dirty: true };
      writeStored(key, { ...cur, [prep.id]: saved });
      scheduleSync(uid);
      return saved;
    },
    [uid],
  );

  /** Change one preparation from its latest saved state (safe against two edits in a row). */
  const update = useCallback(
    async (id: string, change: (p: Prep) => Prep) => {
      const cur = await readStored<Store>(storeKey(uid), {});
      if (!cur[id]) return null;
      return save(change(cur[id]));
    },
    [uid, save],
  );

  const updateStep = useCallback(
    (id: string, n: number, change: (w: StepWork) => StepWork) =>
      update(id, (p) => ({ ...p, steps: { ...p.steps, [String(n)]: { ...change(stepWork(p, n)), updated_at: new Date().toISOString() } } })),
    [update],
  );

  const remove = useCallback(
    async (id: string) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      const p = cur[id];
      if (!p) return;
      const photos = Object.values(p.steps).flatMap((w) => (w as StepWork).photos ?? []).map((ph) => ph.path);
      writeStored(key, { ...cur, [id]: { ...p, deleted: true, steps: {}, insights: null, updated_at: new Date().toISOString(), dirty: true } });
      api.removePrepPhotos(photos).catch(() => {});
      scheduleSync(uid, 300);
    },
    [uid],
  );

  return { preps, byId: store, save, update, updateStep, remove, ready, uid };
}

export function newClip(text: string, source: string, from?: ClipSource): Clip {
  return { id: newId(), text: text.trim(), source, from, added_at: new Date().toISOString() };
}
