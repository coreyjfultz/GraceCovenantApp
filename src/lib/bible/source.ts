import { bibleSources } from '../../../content/registry';
import { church } from '@/church.config';
import { loadOnce } from '../content';
import { getSupabase } from '../data/supabase';

export type TranslationId = 'kjv' | 'nasb1995';

export const TRANSLATIONS: { id: TranslationId; name: string; abbreviation: string; note: string }[] = [
  { id: 'kjv', name: 'King James Version', abbreviation: 'KJV', note: 'Public domain · available offline' },
  {
    id: 'nasb1995',
    name: 'New American Standard Bible (1995)',
    abbreviation: 'NASB95',
    note: 'Scripture taken from the NEW AMERICAN STANDARD BIBLE®, Copyright © 1960, 1962, 1963, 1968, 1971, 1972, 1973, 1975, 1977, 1995 by The Lockman Foundation. Used by permission.',
  },
];

export type BookData = { id: string; name: string; chapters: string[][] };
export function loadKJVBook(book: string): Promise<BookData> {
  const loader = bibleSources.kjv?.books[book];
  if (!loader) return Promise.reject(new TranslationUnavailableError('That book is not in this build.'));
  return loadOnce<BookData>(`kjv:${book}`, loader);
}

export class TranslationUnavailableError extends Error {}

export function isTranslationAvailable(id: TranslationId) {
  if (id === 'kjv') return !!bibleSources.kjv;
  return !!church.bible.nasb1995BibleId && !!getSupabase();
}

export type Chapter = { verses: string[]; copyright?: string };

const cache = new Map<string, Chapter>();

export async function getChapter(translation: TranslationId, book: string, chapter: number): Promise<Chapter> {
  const key = `${translation}:${book}:${chapter}`;
  const hit = cache.get(key);
  if (hit) return hit;

  let result: Chapter;
  if (translation === 'kjv') {
    const loader = bibleSources.kjv?.books[book];
    if (!loader) throw new TranslationUnavailableError('The KJV text has not been added to this build yet.');
    const data = await loadKJVBook(book);
    result = { verses: data.chapters[chapter - 1] ?? [] };
  } else {
    result = await fetchLicensedChapter(book, chapter);
  }
  cache.set(key, result);
  return result;
}

/**
 * NASB 1995 comes from API.Bible through our own Supabase Edge Function (`bible`),
 * so the API key stays secret on the server. See docs/NASB.md.
 */
async function fetchLicensedChapter(book: string, chapter: number): Promise<Chapter> {
  const sb = getSupabase();
  if (!church.bible.nasb1995BibleId || !sb) {
    throw new TranslationUnavailableError(
      'The NASB 1995 will appear here once the church’s Lockman Foundation license is set up. Showing KJV for now.',
    );
  }
  const { data, error } = await sb.functions.invoke('bible', {
    body: { bibleId: church.bible.nasb1995BibleId, chapterId: `${book}.${chapter}` },
  });
  if (error || !data?.verses) throw new TranslationUnavailableError('Could not load the NASB right now. Check your connection.');
  return { verses: data.verses, copyright: data.copyright };
}

/** Text of a verse range, for sharing and the daily verse. */
export async function getPassageText(translation: TranslationId, book: string, chapter: number, verse = 1, endVerse = verse) {
  const ch = await getChapter(translation, book, chapter);
  return ch.verses.slice(verse - 1, endVerse).join(' ');
}
