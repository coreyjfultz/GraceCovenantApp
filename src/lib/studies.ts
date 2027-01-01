/**
 * Bible study: anyone's own in-depth study of a passage, with guided questions (what it says of
 * God, of man, sin to forsake, what God requires of me, …), answers, and clips from the Bible,
 * commentaries, books and doctrines.
 *
 * Like notes, a study is saved on the device first and synced in the background to the member's
 * account, where only they can read it (supabase/migrations/…_bible_studies.sql).
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { formatReference, type BibleRef } from './bible/books';
import { refKey } from './bible/refs';
import { api, type StudyRecord } from './data';
import { newId } from './notes';
import { useSession } from './session';
import { readStored, useStoredState, writeStored } from './storage';
import { passageRef, type Clip } from './workshop/preps';

export type StudyQuestion = { id: string; title: string; hint: string };

/**
 * The questions, in the order a study usually goes: read it, see what it teaches, then bring it
 * home to the heart and the week. Every one is optional.
 */
export const QUESTIONS: StudyQuestion[] = [
  { id: 'observe', title: 'What does it say?', hint: 'Read it slowly, more than once. Who is speaking, to whom, and why? What words are repeated? Put it in your own words.' },
  { id: 'god', title: 'What does this teach me about God?', hint: 'The Father, the Son and the Holy Spirit: who He is, what He does, what He loves and hates, what He has promised.' },
  { id: 'man', title: 'What does it teach me about man?', hint: 'Our nature and our sin, our need, and what we become by grace.' },
  { id: 'christ', title: 'Where is Christ and the gospel here?', hint: 'How does the passage point to Christ: His person, His work, His grace to sinners?' },
  { id: 'repent', title: 'Is there a sin to confess and forsake?', hint: 'A sin named, a duty neglected, a wrong desire or attitude. Search your heart honestly, and remember 1 John 1:9.' },
  { id: 'promise', title: 'Is there a promise to believe?', hint: 'What has God said He will do? Take hold of it, and rest on it.' },
  { id: 'require', title: 'What does God require of me here?', hint: 'A command to obey, a duty to do, an example to follow or to avoid.' },
  { id: 'do', title: 'What will I do?', hint: 'One plain, specific step for this week. When, and who will it touch?' },
  { id: 'pray', title: 'Pray it back to God', hint: 'Turn what you have learned into praise, confession, thanksgiving and asking.' },
  { id: 'questions', title: 'Questions I still have', hint: 'Something to look up, or to ask the pastor.' },
  { id: 'notes', title: 'Other notes', hint: 'Anything else: cross-references, a word study, a quotation.' },
];
export const getQuestion = (id: string) => QUESTIONS.find((q) => q.id === id) ?? QUESTIONS[QUESTIONS.length - 1];

export type StudyClip = Clip & { /** the question it was clipped to */ q: string };
export type Study = Omit<StudyRecord, 'clips'> & { clips: StudyClip[]; dirty?: boolean };

export const studyPassage = (s: Pick<Study, 'passage'>): BibleRef | null => passageRef(s.passage);
export const answered = (s: Study) => QUESTIONS.filter((q) => s.answers[q.id]?.trim() || s.clips.some((c) => c.q === q.id)).length;
export const studyLabel = (s: Pick<Study, 'passage' | 'title'>) => s.title.trim() || `Study of ${s.passage}`;

export function blankStudy(init: Partial<Study> = {}): Study {
  const now = new Date().toISOString();
  return { id: newId(), title: '', passage: '', answers: {}, clips: [], deleted: false, created_at: now, updated_at: now, ...init };
}

// ─────────────────────────── the study you're working on ───────────────────────────

/** Clips from anywhere go to this study, under this question, until another is chosen. */
export type StudyTarget = { studyId: string; q: string; label: string };
export function useActiveStudy() {
  return useStoredState<StudyTarget | null>('study-active', null);
}

// ─────────────────────────── store & sync ───────────────────────────

type Store = Record<string, Study>;
const storeKey = (uid: string | null | undefined) => `studies:${uid ?? 'guest'}`;
const pulledKey = (uid: string) => `studies-pulled:${uid}`;
const toRecord = ({ dirty: _d, ...s }: Study): StudyRecord => s as StudyRecord;

let syncing: Promise<void> | null = null;
/** Asked for while one was running, perhaps after it had looked for changes: go round once more. */
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function scheduleSync(uid: string | null | undefined, delay = 1500) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncStudies(uid), delay);
}

export function syncStudies(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    const key = storeKey(uid);
    // Studies begun before signing in join this account.
    const guest = await readStored<Store>(storeKey(null), {});
    if (Object.keys(guest).length) {
      const mine = await readStored<Store>(key, {});
      const merged = { ...mine };
      for (const s of Object.values(guest)) merged[s.id] = { ...s, dirty: true };
      writeStored(key, merged);
      writeStored(storeKey(null), {});
    }

    const local = await readStored<Store>(key, {});
    const outgoing = Object.values(local).filter((s) => s.dirty);
    if (outgoing.length) {
      await api.pushStudies(outgoing.map(toRecord));
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const s of outgoing) if (next[s.id]?.updated_at === s.updated_at) next[s.id] = { ...next[s.id], dirty: false };
      writeStored(key, next);
    }

    const since = await readStored<string | null>(pulledKey(uid), null);
    const remote = await api.pullStudies(since);
    if (remote.length) {
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const r of remote) {
        const mine = next[r.id];
        // Newest edit wins, whichever device it came from.
        if (!mine || r.updated_at > mine.updated_at) next[r.id] = { ...(r as unknown as Study), dirty: false };
      }
      writeStored(key, next);
      writeStored(pulledKey(uid), remote[remote.length - 1].updated_at);
    }
  })()
    .catch(() => {
      // Offline or signed out: studies stay safely on the device and sync next time.
    })
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncStudies(uid);
      }
    });
  return syncing;
}

/** Remove a deleted account's studies from this device. */
export function forgetStudiesOnDevice(uid: string) {
  writeStored(storeKey(uid), {});
  writeStored(pulledKey(uid), null);
}

/** Keeps studies in sync while the app is open (mounted once at the root). */
export function StudiesSync() {
  const { profile, online } = useSession();
  const uid = profile?.id;
  useEffect(() => {
    if (!uid) return;
    if (online) syncStudies(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncStudies(uid));
    return () => sub.remove();
  }, [uid, online]);
  return null;
}

export function useStudies() {
  const { profile } = useSession();
  const uid = profile?.id ?? null;
  const [store, , ready] = useStoredState<Store>(storeKey(uid), {});
  const studies = useMemo(() => Object.values(store).filter((s) => !s.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [store]);

  const save = useCallback(
    async (study: Study) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      const saved: Study = { ...study, updated_at: new Date().toISOString(), dirty: true };
      writeStored(key, { ...cur, [study.id]: saved });
      scheduleSync(uid);
      return saved;
    },
    [uid],
  );

  /** Change one study from its latest saved state (safe against two edits in a row). */
  const update = useCallback(
    async (id: string, change: (s: Study) => Study) => {
      const cur = await readStored<Store>(storeKey(uid), {});
      if (!cur[id]) return null;
      return save(change(cur[id]));
    },
    [uid, save],
  );

  const remove = useCallback(
    async (id: string) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      if (!cur[id]) return;
      writeStored(key, { ...cur, [id]: { ...cur[id], deleted: true, answers: {}, clips: [], updated_at: new Date().toISOString(), dirty: true } });
      scheduleSync(uid, 300);
    },
    [uid],
  );

  /** Open the study of this passage, beginning one if there isn't one yet. */
  const start = useCallback(
    async (r: BibleRef) => {
      const passage = formatReference(r);
      const cur = await readStored<Store>(storeKey(uid), {});
      const k = refKey(r);
      const found = Object.values(cur)
        .filter((s) => !s.deleted && studyPassage(s) && refKey(studyPassage(s)!) === k)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
      const s = found ?? (await save(blankStudy({ passage })));
      router.push({ pathname: '/study/[id]', params: { id: s.id } });
    },
    [uid, save],
  );

  return { studies, byId: store, save, update, remove, start, ready, uid };
}
