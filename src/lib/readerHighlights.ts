/**
 * Words highlighted in library books, devotionals and commentaries. Saved on the device and
 * synced to the member's account with their Bible highlights (memberSync.ts).
 *
 * Each highlight is one entry, "page|paragraph|start-end" → colour, where start and end are
 * character positions in the paragraph's text. One entry per highlight lets two devices each add
 * highlights to the same page without losing either.
 */
import type { HighlightColor } from './bible/state';
import type { NoteLocation } from './notes';
import { useStoredState } from './storage';

export type ReaderHighlights = Record<string, HighlightColor>;

export function useReaderHighlights() {
  return useStoredState<ReaderHighlights>('reader-highlights', {});
}

/** The page a paragraph is on: a book chapter, a devotional reading, a commentary chapter. */
export function pageOf(loc: NoteLocation) {
  if (loc.type === 'book') return `b:${loc.bookId}:${loc.chapter}`;
  if (loc.type === 'devotional') return `d:${loc.devotionalId}:${loc.month}.${loc.day}:${loc.period}`;
  return `c:${loc.commentaryId}:${loc.book}.${loc.chapter}`;
}

export const highlightKey = (page: string, block: number, start: number, end: number) => `${page}|${block}|${start}-${end}`;

/** The highlights on one page: paragraph → its highlighted ranges. */
export function highlightsOnPage(all: ReaderHighlights, page: string) {
  const out = new Map<number, { key: string; start: number; end: number; color: HighlightColor }[]>();
  const prefix = `${page}|`;
  for (const [key, color] of Object.entries(all)) {
    if (!key.startsWith(prefix)) continue;
    const m = /^(\d+)\|(\d+)-(\d+)$/.exec(key.slice(prefix.length));
    if (!m) continue;
    const block = Number(m[1]);
    out.set(block, [...(out.get(block) ?? []), { key, start: Number(m[2]), end: Number(m[3]), color }]);
  }
  return out;
}
