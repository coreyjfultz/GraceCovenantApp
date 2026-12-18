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
import { STEPS, type StepDef } from './workbook';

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
let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSync(uid: string | null | undefined, delay = 2000) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncPreps(uid), delay);
}

export function syncPreps(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) return syncing;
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
    });
  return syncing;
}

/** Keeps preparations in sync while the Workshop is open. */
export function usePrepSync() {
  const { profile, isPastor } = useSession();
  const uid = isPastor ? profile?.id : undefined;
  useEffect(() => {
    if (!uid) return;
    syncPreps(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncPreps(uid));
    return () => sub.remove();
  }, [uid]);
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
