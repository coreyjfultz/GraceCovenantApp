import { bibleSources } from '../../../content/registry';
import { church } from '@/church.config';
import { loadOnce } from '../content';
import { getSupabase } from '../data/supabase';

export type TranslationId = 'kjv' | 'nasb1995' | 'esv';

export const TRANSLATIONS: { id: TranslationId; name: string; abbreviation: string; note: string }[] = [
  { id: 'kjv', name: 'King James Version', abbreviation: 'KJV', note: 'Public domain · available offline' },
  {
    id: 'nasb1995',
    name: 'New American Standard Bible (1995)',
    // The tag the license asks for beside verses.
    abbreviation: 'NASB 1995',
    note: 'Read online, when signed in',
  },
  { id: 'esv', name: 'English Standard Version', abbreviation: 'ESV', note: 'Read online, when signed in' },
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
const NASB_QUOTE_NOTICE = 'Scripture quotations from the New American Standard Bible – NASB 1995 Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. All rights reserved. Used by permission. https://www.Lockman.org';

/** Crossway's standard notice, word for word (docs/ESV.md), with its address, which they ask for wherever the text is. */
const ESV_LINK = 'ESV · www.esv.org';
const ESV_NOTICE = `Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved. The ESV text may not be quoted in any publication made available to the public by a Creative Commons license. The ESV may not be translated into any other language. Users may not copy or download more than 500 verses of the ESV Bible or more than one half of any book of the ESV Bible. ${ESV_LINK}`;
/** The notice for verses quoted outside the Bible's own page. */
export const quoteNotice = (id: TranslationId) => (id === 'nasb1995' ? NASB_QUOTE_NOTICE : id === 'esv' ? ESV_NOTICE : undefined);
/** What goes after the translation's name when verses are passed on. */
export const quoteAddress = (id: TranslationId) => (id === 'nasb1995' ? ', www.Lockman.org' : id === 'esv' ? ', www.esv.org' : '');

export class TranslationUnavailableError extends Error {}

export function isTranslationAvailable(id: TranslationId) {
  if (id === 'kjv') return !!bibleSources.kjv;
  return church.bible[id] && !!getSupabase();
}
/** The one after this, for the button that switches between them. */
export function nextTranslation(id: TranslationId): TranslationId {
  const all = TRANSLATIONS.filter((t) => t.id === id || isTranslationAvailable(t.id)).map((t) => t.id);
  return all[(all.indexOf(id) + 1) % all.length];
}

export type Chapter = { verses: string[]; copyright?: string };

// Licensed text is kept only as long as YouVersion says it may be, and never on the device. Of the ESV,
// no more than 500 verses or half a book may be kept: just the last chapter read.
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
  } else if (translation === 'esv') {
    result = await fetchEsvChapter(book, chapter);
    for (const k of cache.keys()) if (k.startsWith('esv:')) cache.delete(k);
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
  const data = await askForBible({ book, chapter }, 'nasb1995', 'Couldn’t load the NASB 1995. It needs an internet connection; the KJV works without one.');
  if (!data.verses?.length) throw new TranslationUnavailableError('Couldn’t load the NASB 1995. Please try again.');
  return { verses: data.verses, copyright: NASB_NOTICE, maxAge: Number(data.maxAge) || 0 };
}

/** The ESV comes from Crossway through the same function. See docs/ESV.md. */
async function fetchEsvChapter(book: string, chapter: number): Promise<Chapter> {
  const data = await askForBible({ translation: 'esv', book, chapter }, 'esv', 'Couldn’t load the ESV. It needs an internet connection; the KJV works without one.');
  // A server not yet updated answers with the NASB: never show that as the ESV.
  if (data.translation !== 'esv' || !data.verses?.length) throw new TranslationUnavailableError('The ESV isn’t set up on the church’s server yet.');
  return { verses: data.verses, copyright: ESV_NOTICE };
}

type BibleAnswer = { translation?: string;  verses?: string[]; url?: string; starts?: number[]; credit?: string | null; maxAge?: number };
async function askForBible(body: object, id: 'nasb1995' | 'esv', otherwise: string): Promise<BibleAnswer> {
  const sb = getSupabase();
  if (!church.bible[id] || !sb) throw new TranslationUnavailableError(`The ${id === 'esv' ? 'ESV' : 'NASB 1995'} isn’t available in this copy of the app.`);
  const { data, error } = await sb.functions.invoke('bible', { body });
  if (!error && data) return data;
  // The function says what is wrong (not signed in, the day's limit…) in its answer.
  const said = await (error?.context as Response | undefined)?.json?.().catch(() => null);
  throw new TranslationUnavailableError(said?.code && said.error ? said.error : otherwise);
}

/** A chapter of the NASB read aloud, played from YouVersion: the link is good until `until`. */
export async function getNasbRecording(book: string, chapter: number) {
  const { url, starts, credit, maxAge } = await askForBible({ book, chapter, audio: true }, 'nasb1995', 'Couldn’t load the recording. Check the connection.');
  if (!url) throw new TranslationUnavailableError('The NASB recording isn’t set up on the church’s server yet.');
  return { url, starts: starts ?? [], credit: credit || 'New American Standard Bible 1995', until: Date.now() + (Number(maxAge) || 0) * 1000 };
}

/** A chapter with the translation it is in, so a screen never puts one's name on the other's words. */
export const getNamedChapter = async (translation: TranslationId, book: string, chapter: number) => ({ ...(await getChapter(translation, book, chapter)), translation });

/**
 * Writing that may quote the NASB or the ESV, with those words left out and the reference kept. What
 * goes to Claude passes through here: the NASB is licensed for reading, not for that (docs/NASB.md),
 * and Crossway doesn't let the ESV be used with any AI (docs/ESV.md).
 */
export const isLicensed = (source: string) => /\((?:NASB 1995|ESV)\b/.test(source);
export function withoutLicensed(text: string) {
  return text
    .replace(/“[^\n]*?”(\s*\([^()\n]*\((?:NASB 1995|ESV)[^)\n]*\)[^()\n]*\))/g, '[verse not copied]$1') // a clip
    .replace(/“[^\n]*?”(\s*— [^()\n]*\((?:NASB 1995|ESV)[^)\n]*\))/g, '[verse not copied]$1') // copied from the Bible
    .replace(/ — [^\n]*?(\((?:NASB 1995|ESV)[^)\n]*\))/g, ' $1 [verse not copied]'); // dragged from the tools
}

/** Text of a verse range, for sharing and the daily verse. */
export async function getPassageText(translation: TranslationId, book: string, chapter: number, verse = 1, endVerse = verse) {
  const ch = await getChapter(translation, book, chapter);
  return ch.verses.slice(verse - 1, endVerse).join(' ');
}
