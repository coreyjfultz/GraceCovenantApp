/**
 * Personal notes — general notes, notes on a Bible passage, and sermon notes that
 * follow the pastor's outline.
 *
 * Notes are saved on the device first (so nothing is lost on weak church Wi-Fi) and
 * synced to the member's account in the background when signed in to the live app.
 * Only the author can read them.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { parseReference, type BibleRef } from './bible/books';
import { cleanRef, coversVerse, findReferences, isWholeChapter, refKey } from './bible/refs';
import { api, type NoteRecord, type Sermon } from './data';
import { parseOutline, sectionRefs } from './outline';
import { useSession } from './session';
import { readStored, useStoredState, writeStored } from './storage';

/** `passage`: a note on a whole sermon text — shown once at the top of the chapter instead of beside every verse. */
export type NoteLink = { ref: BibleRef; label?: string; text: string; scope?: 'passage' };
export type Note = Omit<NoteRecord, 'refs' | 'links'> & { refs: BibleRef[]; links: NoteLink[]; dirty?: boolean };
type Store = Record<string, Note>;

const storeKey = (uid: string | null | undefined) => `notes:${uid ?? 'guest'}`;
const pulledKey = (uid: string) => `notes-pulled:${uid}`;

export function newId() {
  const h = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 36; i++) {
    if ([8, 13, 18, 23].includes(i)) s += '-';
    else if (i === 14) s += '4';
    else if (i === 19) s += h[(Math.random() * 4) | 8];
    else s += h[(Math.random() * 16) | 0];
  }
  return s;
}

export function blankNote(init: Partial<Note> = {}): Note {
  const now = new Date().toISOString();
  return { id: newId(), title: '', body: '', sermon_id: null, refs: [], point_notes: {}, links: [], deleted: false, created_at: now, updated_at: now, ...init };
}

export const hasContent = (n: Pick<Note, 'title' | 'body' | 'point_notes'>) =>
  !!(n.title.trim() || n.body.trim() || Object.values(n.point_notes).some((v) => v?.trim()));

const snippet = (t: string) => t.trim().replace(/\s+/g, ' ').slice(0, 280);

export const sermonPassage = (s?: Pick<Sermon, 'scripture'> | null) =>
  s?.scripture ? parseReference(s.scripture.replace(/[–—]/g, '-')) ?? findReferences(s.scripture)[0] ?? null : null;

/**
 * Works out which verses a note belongs to, so the Bible reader can show it there.
 * Sermon notes are attached point by point: what you wrote under "II. His Presence — v. 4"
 * shows at Psalm 23:4.
 */
export function computeLinks(note: Note, sermon?: Sermon | null): NoteLink[] {
  const links: NoteLink[] = [];
  const body = snippet(note.body);
  const main = sermonPassage(sermon);
  for (const r of note.refs) links.push({ ref: cleanRef(r), text: body });
  for (const r of findReferences(note.body, main)) links.push({ ref: cleanRef(r), text: body });

  if (sermon) {
    const outline = parseOutline(sermon.outline, main);
    const pointText = outline.sections.map((_, i) => note.point_notes[String(i)]?.trim()).find(Boolean) ?? '';
    if (main && (body || pointText)) {
      for (const r of findReferences(sermon.scripture ?? '')) links.push({ ref: cleanRef(r), label: `Sermon: ${sermon.title}`, text: body || snippet(pointText), scope: 'passage' });
    }
    outline.sections.forEach((sec, i) => {
      const n = note.point_notes[String(i)]?.trim();
      if (!n) return;
      let refs = [...sectionRefs(sec), ...findReferences(n, sec.refs[0] ?? main).map(cleanRef)];
      if (!refs.length && main) refs = [main];
      for (const r of refs) links.push({ ref: r, label: `${sermon.title} · ${sec.heading}`, text: snippet(n) });
    });
  }
  const seen = new Set<string>();
  return links.filter((l) => {
    const k = `${refKey(l.ref)}|${l.label ?? ''}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ─────────────────────────── sync ───────────────────────────

const toRecord = ({ dirty: _d, ...n }: Note): NoteRecord => n as NoteRecord;
let syncing: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSync(uid: string | null | undefined, delay = 1500) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncNotes(uid), delay);
}

export function syncNotes(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) return syncing;
  syncing = (async () => {
    const key = storeKey(uid);
    // Notes written before signing in join this account.
    const guest = await readStored<Store>(storeKey(null), {});
    if (Object.keys(guest).length) {
      const mine = await readStored<Store>(key, {});
      const merged = { ...mine };
      for (const n of Object.values(guest)) merged[n.id] = { ...n, dirty: true };
      writeStored(key, merged);
      writeStored(storeKey(null), {});
    }

    // Push local changes.
    const local = await readStored<Store>(key, {});
    const outgoing = Object.values(local).filter((n) => n.dirty);
    if (outgoing.length) {
      await api.pushNotes(outgoing.map(toRecord));
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const n of outgoing) if (next[n.id]?.updated_at === n.updated_at) next[n.id] = { ...next[n.id], dirty: false };
      writeStored(key, next);
    }

    // Pull changes made on other devices.
    const since = await readStored<string | null>(pulledKey(uid), null);
    const remote = await api.pullNotes(since);
    if (remote.length) {
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const r of remote) {
        const mine = next[r.id];
        // Newest edit wins, whichever device it came from.
        if (!mine || r.updated_at > mine.updated_at) {
          next[r.id] = { ...(r as Note), dirty: false };
        }
      }
      writeStored(key, next);
      writeStored(pulledKey(uid), remote[remote.length - 1].updated_at);
    }
  })()
    .catch(() => {
      // Offline or signed out — notes stay safely on the device and sync next time.
    })
    .finally(() => {
      syncing = null;
    });
  return syncing;
}

/** Keeps notes in sync while the app is open (mounted once at the root). */
export function NotesSync() {
  const { profile, loading } = useSession();
  const uid = profile?.id;
  useEffect(() => {
    if (!uid) return;
    syncNotes(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncNotes(uid));
    return () => sub.remove();
  }, [uid]);
  useEffect(() => {
    if (api.mode === 'demo' && !loading) seedDemoNotes(storeKey(uid));
  }, [uid, loading]);
  return null;
}

// ─────────────────────────── hooks ───────────────────────────

export function useNotes() {
  const { profile } = useSession();
  const uid = profile?.id ?? null;
  const [store, , ready] = useStoredState<Store>(storeKey(uid), {});

  const notes = useMemo(
    () => Object.values(store).filter((n) => !n.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [store],
  );

  const save = useCallback(
    async (note: Note, sermon?: Sermon | null) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      const saved: Note = { ...note, refs: note.refs.map(cleanRef), links: computeLinks(note, sermon), updated_at: new Date().toISOString(), dirty: true };
      writeStored(key, { ...cur, [note.id]: saved });
      scheduleSync(uid);
      return saved;
    },
    [uid],
  );

  const remove = useCallback(
    async (id: string) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      if (!cur[id]) return;
      writeStored(key, { ...cur, [id]: { ...cur[id], deleted: true, links: [], updated_at: new Date().toISOString(), dirty: true } });
      scheduleSync(uid, 300);
    },
    [uid],
  );

  return { notes, byId: store, save, remove, ready, uid };
}

export type VerseNote = { note: Note; link: NoteLink };
export const uniqueNotes = (items: VerseNote[]) => new Set(items.map((i) => i.note.id)).size;

/** Notes attached to a chapter, grouped by verse, for the Bible reader. */
export function chapterNotes(notes: Note[], book: string, chapter: number, verseCount: number) {
  const byVerse = new Map<number, VerseNote[]>();
  const whole: VerseNote[] = [];
  // One entry per note and point, even if a point names overlapping passages (vv. 1-3 and v. 1).
  const add = (list: VerseNote[], item: VerseNote) => {
    if (!list.some((x) => x.note.id === item.note.id && x.link.label === item.link.label)) list.push(item);
    return list;
  };
  for (const note of notes) {
    for (const link of note.links) {
      if (link.ref.book !== book || chapter < link.ref.chapter || chapter > (link.ref.endChapter ?? link.ref.chapter)) continue;
      if (isWholeChapter(link.ref) || link.scope === 'passage') {
        add(whole, { note, link });
        continue;
      }
      for (let v = 1; v <= verseCount; v++) {
        if (coversVerse(link.ref, book, chapter, v)) byVerse.set(v, add(byVerse.get(v) ?? [], { note, link }));
      }
    }
  }
  return { byVerse, whole };
}

// ─────────────────────────── demo ───────────────────────────

async function seedDemoNotes(key: string) {
  if (await readStored('notes-demo-seeded', false)) return;
  writeStored('notes-demo-seeded', true);
  const cur = await readStored<Store>(key, {});
  if (Object.keys(cur).length) return;
  const sermon = await api.getSermon('s1');
  const sermonNote = blankNote({
    title: sermon?.title ?? 'The Lord Is My Shepherd',
    sermon_id: 's1',
    point_notes: {
      '0': 'He gives me everything I truly need — not everything I want.',
      '1': 'The valley is not a detour; He walks through it with me. Think of Mom in the hospital.',
    },
    body: 'Memorize Psalm 23 this week with the kids.',
  });
  sermonNote.links = computeLinks(sermonNote, sermon);
  const verseNote = blankNote({
    title: 'Whosoever',
    refs: [{ book: 'JHN', chapter: 3, verse: 16 }],
    body: '“Whosoever” — no one is too far gone. Compare Romans 10:13.',
  });
  verseNote.links = computeLinks(verseNote);
  writeStored(key, { [sermonNote.id]: sermonNote, [verseNote.id]: verseNote });
}
