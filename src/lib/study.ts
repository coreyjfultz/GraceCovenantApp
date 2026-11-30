/**
 * Study helps keyed to verses: cross-references (Treasury of Scripture Knowledge),
 * Strong's numbers and dictionaries, and confession/catechism proof texts.
 */
import { citedByVerse, crossrefSources, strongsIndex, strongsKJV, strongsLexicon } from '../../content/registry';
import { readAssetJSON } from './assets';
import type { BibleRef } from './bible/books';
import { loadOnce } from './content';

// ─────────── cross-references ───────────

export const hasCrossRefs = () => Object.keys(crossrefSources).length > 0;

/** "BOOK.c.v", "BOOK.c.v-v2" or "BOOK.c" → reference. */
export function parseKey(k: string): BibleRef | null {
  const m = k.match(/^([1-3A-Z]{3})\.(\d+)(?:\.(\d+)(?:-(\d+))?)?$/);
  if (!m) return null;
  return { book: m[1], chapter: Number(m[2]), verse: m[3] ? Number(m[3]) : undefined, endVerse: m[4] ? Number(m[4]) : undefined };
}

export async function crossRefs(book: string, chapter: number, verse: number, endVerse = verse): Promise<BibleRef[]> {
  const mod = crossrefSources[book];
  if (mod == null) return [];
  const data = await loadOnce<Record<string, string[]>>(`xref:${book}`, () => readAssetJSON(mod));
  const seen = new Set<string>();
  const out: BibleRef[] = [];
  for (let v = verse; v <= endVerse; v++) {
    for (const k of data[`${chapter}:${v}`] ?? []) {
      if (seen.has(k)) continue;
      seen.add(k);
      const r = parseKey(k);
      if (r) out.push(r);
    }
  }
  return out;
}

// ─────────── Strong's ───────────

export type Segment = string | [string, string];
export type LexEntry = { lemma: string; translit?: string; pron?: string; def?: string; kjv?: string; derivation?: string };

export const hasStrongs = () => Object.keys(strongsKJV).length > 0 && !!strongsLexicon.H && !!strongsLexicon.G;

export async function taggedVerse(book: string, chapter: number, verse: number): Promise<Segment[] | null> {
  const mod = strongsKJV[book];
  if (mod == null) return null;
  const data = await loadOnce<{ chapters: Segment[][][] }>(`strongs:${book}`, () => readAssetJSON(mod));
  return data.chapters[chapter - 1]?.[verse - 1] ?? null;
}

const lang = (num: string) => (num.startsWith('H') ? 'H' : 'G') as 'H' | 'G';

export async function lexiconEntry(num: string): Promise<LexEntry | null> {
  const mod = strongsLexicon[lang(num)];
  if (mod == null) return null;
  const lex = await loadOnce<Record<string, LexEntry>>(`lexicon:${lang(num)}`, () => readAssetJSON(mod));
  return lex[num] ?? null;
}

/** Every verse where a Strong's number occurs in the KJV. */
export async function occurrences(num: string): Promise<{ n: number; refs: string[] } | null> {
  const mod = strongsIndex[lang(num)];
  if (mod == null) return null;
  const idx = await loadOnce<Record<string, { n: number; refs: string[] }>>(`strongs-index:${lang(num)}`, () => readAssetJSON(mod));
  return idx[num] ?? null;
}

/** "H853 H8064" → the numbers worth looking up (H853 is the untranslatable object marker). */
export const studyNumbers = (codes: string) => codes.split(/\s+/).filter((c) => /^[HG]\d+$/.test(c));

// ─────────── confession & catechism proof texts ───────────

export type Citation = { c: number; v: number; e?: number; ec?: number; bk: string; ch: number; bl: number; label: string; q: string };

export async function citationsFor(book: string, chapter: number, verse: number, endVerse = verse): Promise<Citation[]> {
  if (!citedByVerse) return [];
  const index = await loadOnce<Record<string, Citation[]>>('cited-by-verse', citedByVerse);
  const seen = new Set<string>();
  return (index[book] ?? []).filter((x) => {
    const startOk = x.c < chapter || (x.c === chapter && (x.v === 0 || x.v <= endVerse));
    const endC = x.ec ?? x.c;
    const endV = x.ec ? x.e ?? Infinity : x.v === 0 ? Infinity : x.e ?? x.v;
    const endOk = endC > chapter || (endC === chapter && endV >= verse);
    const key = `${x.bk}:${x.ch}:${x.bl}`;
    if (!startOk || !endOk || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
