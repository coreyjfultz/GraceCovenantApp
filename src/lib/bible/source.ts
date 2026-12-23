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
    // The tag the license asks for beside verses.
    abbreviation: 'NASB 1995',
    note: 'Read online, when signed in',
  },
];

export type BookData = { id: string; name: string; chapters: string[][] };
export function loadKJVBook(book: string): Promise<BookData> {
  const loader = bibleSources.kjv?.books[book];
  if (!loader) return Promise.reject(new TranslationUnavailableError('That book is not in this build.'));
  return loadOnce<BookData>(`kjv:${book}`, loader);
}

/**
 * Lockman's notices, word for word from the license (docs/NASB.md): one for reading the Bible, one
 * for verses quoted elsewhere. Shown with <BibleNotice>, which makes the address a link.
 */
const NASB_NOTICE = 'New American Standard Bible – NASB 1995 Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation, La Habra, Calif. Used by permission. All rights reserved. For Permission to Quote Information visit www.Lockman.org';
export const NASB_QUOTE_NOTICE = 'Scripture quotations from the New American Standard Bible – NASB 1995 Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. All rights reserved. Used by permission. https://www.Lockman.org';

export class TranslationUnavailableError extends Error {}

export function isTranslationAvailable(id: TranslationId) {
  if (id === 'kjv') return !!bibleSources.kjv;
  return church.bible.nasb1995 && !!getSupabase();
}

export type Chapter = { verses: string[]; copyright?: string };

// Licensed text is kept only as long as YouVersion says it may be, and never on the device.
const cache = new Map<string, { chapter: Chapter; until: number }>();

export async function getChapter(translation: TranslationId, book: string, chapter: number): Promise<Chapter> {
  const key = `${translation}:${book}:${chapter}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.chapter;

  let result: Chapter;
  let until = Infinity;
  if (translation === 'kjv') {
    const loader = bibleSources.kjv?.books[book];
    if (!loader) throw new TranslationUnavailableError('The KJV text has not been added to this build yet.');
    const data = await loadKJVBook(book);
    result = { verses: data.chapters[chapter - 1] ?? [] };
  } else {
    const { maxAge, ...licensed } = await fetchLicensedChapter(book, chapter);
    result = licensed;
    until = Date.now() + maxAge * 1000;
  }
  cache.set(key, { chapter: result, until });
  return result;
}

/**
 * The NASB 1995 comes from YouVersion through our own Supabase Edge Function (`bible`), so the
 * App Key stays secret on the server. See docs/NASB.md.
 */
async function fetchLicensedChapter(book: string, chapter: number): Promise<Chapter & { maxAge: number }> {
  const data = await askForNasb({ book, chapter }, 'Couldn’t load the NASB 1995. It needs an internet connection; the KJV works without one.');
  if (!data.verses?.length) throw new TranslationUnavailableError('Couldn’t load the NASB 1995. Please try again.');
  return { verses: data.verses, copyright: NASB_NOTICE, maxAge: Number(data.maxAge) || 0 };
}

type NasbAnswer = { verses?: string[]; url?: string; starts?: number[]; credit?: string | null; maxAge?: number };
async function askForNasb(body: object, otherwise: string): Promise<NasbAnswer> {
  const sb = getSupabase();
  if (!church.bible.nasb1995 || !sb) throw new TranslationUnavailableError('The NASB 1995 isn’t available in this copy of the app.');
  const { data, error } = await sb.functions.invoke('bible', { body });
  if (!error && data) return data;
  // The function says what is wrong (not signed in, the day's limit…) in its answer.
  const said = await (error?.context as Response | undefined)?.json?.().catch(() => null);
  throw new TranslationUnavailableError(said?.code && said.error ? said.error : otherwise);
}

/** A chapter of the NASB read aloud, played from YouVersion: the link is good until `until`. */
export async function getNasbRecording(book: string, chapter: number) {
  const { url, starts, credit, maxAge } = await askForNasb({ book, chapter, audio: true }, 'Couldn’t load the recording. Check the connection.');
  if (!url) throw new TranslationUnavailableError('The NASB recording isn’t set up on the church’s server yet.');
  return { url, starts: starts ?? [], credit: credit || 'New American Standard Bible 1995', until: Date.now() + (Number(maxAge) || 0) * 1000 };
}

/** A chapter with the translation it is in, so a screen never puts one's name on the other's words. */
export const getNamedChapter = async (translation: TranslationId, book: string, chapter: number) => ({ ...(await getChapter(translation, book, chapter)), translation });

/**
 * Writing that may quote the NASB, with those words left out and the reference kept. What goes to
 * Claude passes through here: the NASB is licensed for reading, not for that (docs/NASB.md).
 */
export function withoutNasb(text: string) {
  return text
    .replace(/“[^\n]*?”(\s*\([^()\n]*\(NASB 1995[^)\n]*\)[^()\n]*\))/g, '[verse not copied]$1') // a clip
    .replace(/“[^\n]*?”(\s*— [^()\n]*\(NASB 1995[^)\n]*\))/g, '[verse not copied]$1') // copied from the Bible
    .replace(/ — [^\n]*?(\(NASB 1995[^)\n]*\))/g, ' $1 [verse not copied]'); // dragged from the tools
}

/** Text of a verse range, for sharing and the daily verse. */
export async function getPassageText(translation: TranslationId, book: string, chapter: number, verse = 1, endVerse = verse) {
  const ch = await getChapter(translation, book, chapter);
  return ch.verses.slice(verse - 1, endVerse).join(' ');
}
