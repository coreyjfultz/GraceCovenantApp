import { Asset } from 'expo-asset';
import { Platform } from 'react-native';

import { commentarySources, devotionalsByVerse } from '../../content/registry';
import type { Block } from '@/components/reader/Blocks';
import { loadOnce, useContent } from './content';

export type CommentaryMeta = {
  id: string; title: string; shortTitle: string; author: string; year?: number;
  description: string; source?: string; books: string[];
};
export type CommentaryEntry = { chapter: number; verse: number; endVerse?: number; endChapter?: number; title?: string; blocks: Block[] };
export type CommentaryBook = { book: string; intro?: Block[]; entries: CommentaryEntry[] };

export const commentaries: CommentaryMeta[] = Object.values(commentarySources).map((c) => c.meta);
export const getCommentary = (id: string) => commentaries.find((c) => c.id === id) ?? null;
export const commentariesFor = (book: string) => commentaries.filter((c) => c.books.includes(book));

/** Commentary files ship as data assets; read one Bible book's worth when needed. */
async function readAsset(mod: number): Promise<string> {
  const asset = Asset.fromModule(mod);
  if (Platform.OS === 'web') return (await fetch(asset.uri)).text();
  await asset.downloadAsync();
  const { File } = await import('expo-file-system');
  return new File(asset.localUri ?? asset.uri).text();
}

export function loadCommentaryBook(id: string, book: string): Promise<CommentaryBook | null> {
  const mod = commentarySources[id]?.books[book];
  if (mod == null) return Promise.resolve(null);
  return loadOnce<CommentaryBook>(`cmt:${id}:${book}`, async () => JSON.parse(await readAsset(mod)));
}

export function useCommentaryBook(id: string | null, book: string | null) {
  return useContent<CommentaryBook | null>(id && book ? `cmt:${id}:${book}` : null, () => loadCommentaryBook(id!, book!));
}

const end = (e: CommentaryEntry) => [e.endChapter ?? e.chapter, e.endVerse ?? e.verse] as const;
const le = (a: readonly number[], b: readonly number[]) => a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);

/** Comments that cover any of verses `verse`–`endVerse` of `chapter`. */
export function entriesFor(cb: CommentaryBook, chapter: number, verse: number, endVerse = verse) {
  return cb.entries.filter((e) => e.verse > 0 && le([e.chapter, e.verse], [chapter, endVerse]) && le([chapter, verse], end(e)));
}

/** The most specific comment on a verse: the narrowest passage covering it (a verse note before a section intro). */
export function bestEntryFor(cb: CommentaryBook, chapter: number, verse: number, endVerse = verse) {
  const span = (e: CommentaryEntry) => ((e.endChapter ?? e.chapter) - e.chapter) * 1000 + ((e.endVerse ?? e.verse) - e.verse);
  return entriesFor(cb, chapter, verse, endVerse).sort((a, b) => span(a) - span(b) || b.verse - a.verse)[0] ?? null;
}

/** Everything on one chapter: its introduction (verse 0) and the verse comments. */
export function chapterEntries(cb: CommentaryBook, chapter: number) {
  return cb.entries.filter((e) => e.chapter === chapter || (e.chapter < chapter && (e.endChapter ?? e.chapter) >= chapter));
}

export const chaptersWithComment = (cb: CommentaryBook) => Array.from(new Set(cb.entries.map((e) => e.chapter))).sort((a, b) => a - b);

// ─────────────── devotional readings by verse ───────────────

export type DevotionalRef = { d: string; m: number; day: number; p: string; c: number; v: number; e?: number; s: string };

export function loadDevotionalIndex(): Promise<Record<string, DevotionalRef[]>> {
  if (!devotionalsByVerse) return Promise.resolve({});
  return loadOnce('devotionals-by-verse', devotionalsByVerse);
}

/** Devotional readings whose text is (or includes) these verses. */
export async function devotionalsFor(book: string, chapter: number, verse: number, endVerse = verse) {
  const index = await loadDevotionalIndex();
  return (index[book] ?? []).filter((r) => r.c === chapter && (r.v === 0 || (r.v <= endVerse && (r.e ?? r.v) >= verse)));
}
