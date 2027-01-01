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
import { dropLocal, queueKey, queuePhotos, syncPhotos } from './notePhotos';
import { parseOutline, sectionRefs } from './outline';
import { useSession } from './session';
import { readStored, useStoredState, writeStored } from './storage';

/** `passage`: a note on a whole sermon text — shown once at the top of the chapter instead of beside every verse. */
export type NoteLink = { ref: BibleRef; label?: string; text: string; scope?: 'passage' };
/** A place in a library book or a devotional reading, down to the paragraph. */
/** A note on chosen words in a paragraph keeps where they are (character positions), to mark them. */
type Words = { start?: number; end?: number };
export type NoteLocation = Words &
  (
    | { type: 'book'; bookId: string; bookTitle: string; author: string; chapter: number; chapterTitle: string; block: number; quote: string }
    | { type: 'devotional'; devotionalId: string; title: string; author: string; month: number; day: number; period: string; block: number; quote: string }
    | { type: 'commentary'; commentaryId: string; title: string; author: string; book: string; chapter: number; ref: string; block: number; quote: string }
  );

export type Note = Omit<NoteRecord, 'refs' | 'links' | 'location'> & { refs: BibleRef[]; links: NoteLink[]; location?: NoteLocation | null; dirty?: boolean };

export type NoteKind = 'sermon' | 'book' | 'bible' | 'general';
export const noteKind = (n: Note): NoteKind => (n.sermon_id ? 'sermon' : n.location ? 'book' : n.links.length ? 'bible' : 'general');

/** Route that takes you back to where a book or devotional note was made. */
export function locationHref(loc: NoteLocation) {
  if (loc.type === 'commentary')
    return { pathname: '/commentary/[id]' as const, params: { id: loc.commentaryId, book: loc.book, chapter: String(loc.chapter), block: String(loc.block) } };
  if (loc.type === 'book') return { pathname: '/library/[id]/[chapter]' as const, params: { id: loc.bookId, chapter: String(loc.chapter), block: String(loc.block) } };
  const date = `${new Date().getFullYear()}-${String(loc.month).padStart(2, '0')}-${String(loc.day).padStart(2, '0')}`;
  return { pathname: '/devotional/[id]' as const, params: { id: loc.devotionalId, date, period: loc.period, block: String(loc.block) } };
}

export function describeLocation(loc: NoteLocation) {
  if (loc.type === 'commentary') return { title: `${loc.author} — ${loc.title}`, sub: `${loc.author} on ${loc.ref}` };
  if (loc.type === 'book') return { title: loc.bookTitle, sub: `${loc.author} · ${loc.chapterTitle}` };
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return { title: loc.title, sub: `${loc.author} · ${months[loc.month - 1]} ${loc.day}, ${loc.period}` };
}

/** Notes made on paragraphs of one book chapter / devotional reading: paragraph → notes. */
export function notesByBlock(notes: Note[], match: (loc: NoteLocation) => boolean) {
  const map = new Map<number, Note[]>();
  for (const n of notes) if (n.location && match(n.location)) map.set(n.location.block, [...(map.get(n.location.block) ?? []), n]);
  return map;
}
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
  return { id: newId(), title: '', body: '', sermon_id: null, refs: [], point_notes: {}, links: [], location: null, deleted: false, created_at: now, updated_at: now, ...init };
}

export const hasContent = (n: Pick<Note, 'title' | 'body' | 'point_notes' | 'photos'>) =>
  !!(n.photos?.length || n.title.trim() || n.body.trim() || Object.values(n.point_notes).some((v) => v?.trim()));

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
    if (main && (body || pointText || note.photos?.length)) {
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
/** Asked for while one was running, perhaps after it had looked for changes: go round once more. */
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSync(uid: string | null | undefined, delay = 1500) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncNotes(uid), delay);
}

export function syncNotes(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) {
    again = true;
    return syncing;
  }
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
      const photosKept = await api.pushNotes(outgoing.map(toRecord));
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const n of outgoing) if (next[n.id]?.updated_at === n.updated_at && (photosKept || !n.photos)) next[n.id] = { ...next[n.id], dirty: false };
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
          next[r.id] = { ...(r as Note), photos: r.photos ?? mine?.photos, dirty: false };
          if (r.deleted && r.photos?.length) void dropLocal(r.photos.map((p) => p.id));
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
      if (again) {
        again = false;
        void syncNotes(uid);
      }
      void syncPhotos(uid); // on its own, so a slow picture never holds up the words
    });
  return syncing;
}

/** Remove a deleted account's notes from this device (their server copies are already gone). */
export async function forgetNotesOnDevice(uid: string) {
  const mine = await readStored<Store>(storeKey(uid), {});
  void dropLocal(Object.values(mine).flatMap((n) => n.photos?.map((p) => p.id) ?? []));
  writeStored(queueKey(uid), {});
  writeStored(storeKey(uid), {});
  writeStored(pulledKey(uid), null);
}

/** Keeps notes in sync while the app is open (mounted once at the root). */
export function NotesSync() {
  const { profile, loading, online } = useSession();
  const uid = profile?.id;
  useEffect(() => {
    if (!uid) return;
    if (online) syncNotes(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncNotes(uid));
    return () => sub.remove();
  }, [uid, online]);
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

  /** A note as it is saved now, for work that finishes after its screen has closed. */
  const saved = useCallback(async (id: string) => (await readStored<Store>(storeKey(uid), {}))[id] as Note | undefined, [uid]);

  const remove = useCallback(
    async (id: string) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      if (!cur[id]) return;
      writeStored(key, { ...cur, [id]: { ...cur[id], deleted: true, links: [], updated_at: new Date().toISOString(), dirty: true } });
      void queuePhotos(uid, cur[id].photos?.map((p) => p.id) ?? [], 'del');
      scheduleSync(uid, 300);
    },
    [uid],
  );

  return { notes, byId: store, save, saved, remove, ready, uid };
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

async function seedDemoBookNote(key: string) {
  if (await readStored('notes-demo-seeded-books', false)) return;
  writeStored('notes-demo-seeded-books', true);
  const cur = await readStored<Store>(key, {});
  if (Object.values(cur).some((n) => n.location)) return;
  const quote = 'As I walked through the wilderness of this world, I lighted on a certain place where was a den, and laid me down in that place to sleep';
  const note = blankNote({
    title: 'The Pilgrim’s Progress',
    body: 'The burden on his back — the weight of sin that only the cross can remove. Read this with the children.',
    location: { type: 'book', bookId: 'pilgrims-progress', bookTitle: 'The Pilgrim’s Progress', author: 'John Bunyan', chapter: 1, chapterTitle: 'Part I: The First Stage', block: 0, quote },
  });
  writeStored(key, { ...cur, [note.id]: note });
}

async function seedDemoNotes(key: string) {
  await seedDemoSermonAndVerseNotes(key);
  await seedDemoBookNote(key);
}

async function seedDemoSermonAndVerseNotes(key: string) {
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
  writeStored(key, { ...cur, [sermonNote.id]: sermonNote, [verseNote.id]: verseNote });
}
