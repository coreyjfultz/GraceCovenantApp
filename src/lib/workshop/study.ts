/**
 * The Sermon Workshop's indexes (built by scripts/index-study.mjs): every place in the library,
 * the commentaries and the devotionals that cites a verse, and the doctrines tied to each verse.
 */
import type { Href } from 'expo-router';

import type { ContentSource } from '../../../content/registry';
import { studySources } from '../../../content/registry';
import type { BibleRef } from '../bible/books';
import { getCommentary } from '../commentaries';
import { loadOnce } from '../content';
import { getDevotionalMeta } from '../devotionals';
import { getCatalogEntry } from '../library';
import { readContentJSON } from '../remote';

type Sources = {
  doctrineData: { loci: { id: string; name: string }[]; doctrines: Doctrine[] };
  mentionSources: Record<string, ContentSource>;
  verseDoctrineSources: Record<string, ContentSource>;
  doctrineSources: Record<string, ContentSource>;
  /** Missing from indexes built before it was added. */
  doctrinePlaceSources?: Record<string, ContentSource>;
};
export const hasStudyIndexes = () => studySources != null;
const sources = () => {
  if (!studySources) return Promise.reject(new Error('The Workshop indexes haven’t been built (npm run content:index).'));
  return loadOnce<Sources>('study-sources', studySources);
};

// ─────────── doctrines ───────────

export type Doctrine = { id: string; locus: string; name: string; def: string; terms: string[]; heads?: string[]; see: string[] };
export async function doctrineList() {
  const s = await sources();
  return s.doctrineData;
}
export async function getDoctrine(id: string) {
  return (await doctrineList()).doctrines.find((d) => d.id === id) ?? null;
}

/** Library places that treat (title/heading) or discuss (paragraphs) a doctrine, and the verses most cited with it. */
export type DoctrineDetail = {
  treat: [string, number[], string][];
  chapters: [string, number[], number, string][];
  verses: [string, number][];
};
export async function doctrineDetail(id: string): Promise<DoctrineDetail | null> {
  const s = await sources();
  const src = s.doctrineSources[id];
  if (src == null) return null;
  return loadOnce<DoctrineDetail>(`doctrine:${id}`, () => readContentJSON(src));
}

export type VerseDoctrine = { id: string; score: number; n: number; confession: boolean };
/** The doctrines tied to a passage: from confession proof texts and from what the old writers say beside it. */
export async function doctrinesFor(r: BibleRef): Promise<{ cited: number; doctrines: VerseDoctrine[] }> {
  const s = await sources();
  const src = s.verseDoctrineSources[r.book];
  if (src == null) return { cited: 0, doctrines: [] };
  const map = await loadOnce<Record<string, [number, ...[string, number, number, number][]]>>(`verse-doctrines:${r.book}`, () => readContentJSON(src));
  const merged = new Map<string, VerseDoctrine>();
  let cited = 0;
  const first = r.verse ?? 1;
  const last = r.verse ? (r.endVerse ?? r.verse) : 200;
  for (let v = first; v <= last; v++) {
    const row = map[`${r.chapter}:${v}`];
    if (!row) continue;
    const [n, ...ds] = row;
    cited += n;
    for (const [id, score, count, conf] of ds) {
      const cur = merged.get(id) ?? { id, score: 0, n: 0, confession: false };
      cur.score += score;
      cur.n += count;
      cur.confession ||= conf === 1;
      merged.set(id, cur);
    }
  }
  return { cited, doctrines: [...merged.values()].sort((a, b) => b.score - a.score) };
}

/** A place behind a verse's tie to a doctrine: [source, location], with a snippet for a commentary's note on the verse. */
type DoctrinePlace = [string, (number | string)[], string?];

/**
 * Where a doctrine meets a passage: the confession paragraphs that prove it from the passage, and
 * the paragraphs that cite the passage and speak of it. null when the index doesn't record them
 * (built before it did).
 */
export async function doctrineInPassage(r: BibleRef, id: string): Promise<Mention[] | null> {
  const s = await sources();
  if (!s.doctrinePlaceSources) return null;
  const places: DoctrinePlace[] = [];
  const seen = new Set<string>();
  const lastChapter = r.endChapter ?? r.chapter;
  for (let c = r.chapter; c <= lastChapter; c++) {
    const src = s.doctrinePlaceSources[`${r.book}.${c}`];
    if (src == null) continue;
    const verses = await loadOnce<Record<string, Record<string, DoctrinePlace[]>>>(`doctrine-places:${r.book}.${c}`, () => readContentJSON(src));
    const from = c === r.chapter ? (r.verse ?? 0) : 0;
    const to = r.endChapter ? (c === lastChapter ? (r.endVerse ?? 999) : 999) : r.verse ? (r.endVerse ?? r.verse) : 999;
    for (const [v, docs] of Object.entries(verses)) {
      if (Number(v) < from || Number(v) > to) continue;
      for (const place of docs[id] ?? []) {
        const key = `${place[0]}|${place[1].join(',')}`;
        if (!seen.has(key)) {
          seen.add(key);
          places.push(place);
        }
      }
    }
  }
  if (!places.length) return [];
  // The passage's own mentions carry the snippets (and say which verse each cites).
  const byPlace = new Map((await mentionsFor(r)).map((m) => [`${m.src}|${m.loc.join(',')}`, m]));
  return places.map(([src, loc, snip]) => byPlace.get(`${src}|${loc.join(',')}`) ?? { v: Number(loc[2]) || 0, e: 0, kind: src[0] === 'c' ? 'c' : src[0] === 'd' ? 'd' : 'm', src, loc, snip: snip ?? '' });
}

// ─────────── mentions ───────────

export type MentionKind = 's' | 'p' | 'c' | 'd' | 'm';
export const MENTION_KINDS: Record<MentionKind, { label: string; plural: string }> = {
  s: { label: 'Sermon on this text', plural: 'Sermons & expositions on this text' },
  p: { label: 'Confession or catechism', plural: 'Confessions & catechisms' },
  c: { label: 'Commentary', plural: 'Commentaries (on other verses)' },
  d: { label: 'Devotional', plural: 'Devotional readings' },
  m: { label: 'Book', plural: 'Books in the library' },
};
export type Mention = { v: number; e: number; kind: MentionKind; src: string; loc: (number | string)[]; snip: string };

/** Every place that cites any verse of the passage (or the whole chapter, for a chapter reference). */
export async function mentionsFor(r: BibleRef): Promise<Mention[]> {
  const s = await sources();
  const out: Mention[] = [];
  const lastChapter = r.endChapter ?? r.chapter;
  for (let c = r.chapter; c <= lastChapter; c++) {
    const src = s.mentionSources[`${r.book}.${c}`];
    if (src == null) continue;
    const rows = await loadOnce<[number, number, MentionKind, string, (number | string)[], string][]>(`mentions:${r.book}.${c}`, () => readContentJSON(src));
    const from = c === r.chapter ? (r.verse ?? 0) : 0;
    const to = r.endChapter ? (c === lastChapter ? (r.endVerse ?? 999) : 999) : r.verse ? (r.endVerse ?? r.verse) : 999;
    for (const [v, e, kind, srcId, loc, snip] of rows) {
      const end = e || v;
      // A whole-chapter citation (v = 0) counts for every verse in it.
      if (v === 0 || (end >= from && v <= to)) out.push({ v, e, kind, src: srcId, loc, snip });
    }
  }
  return out;
}

/** Title and author of a mention's source. */
export function sourceInfo(src: string): { title: string; author: string; category?: string } {
  const [t, id] = [src.slice(0, 1), src.slice(2)];
  if (t === 'b') {
    const b = getCatalogEntry(id);
    return { title: b?.title ?? id, author: b?.author ?? '', category: b?.category };
  }
  if (t === 'c') {
    const c = getCommentary(id);
    return { title: c?.title ?? id, author: c?.shortTitle || c?.author || '' };
  }
  const d = getDevotionalMeta(id);
  return { title: d?.title ?? id, author: d?.author ?? '' };
}

/** Where a mention is: the chapter of a book, the comment on a verse, a devotional reading. */
export function mentionPlace(m: Mention): string {
  const t = m.src[0];
  if (t === 'b') {
    const b = getCatalogEntry(m.src.slice(2));
    return b?.chapters[Number(m.loc[0])]?.title ?? '';
  }
  if (t === 'c') return `on ${m.loc[0]} ${m.loc[1]}${Number(m.loc[2]) ? `:${m.loc[2]}` : ''}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(m.loc[0]) - 1]} ${m.loc[1]}, ${Number(m.loc[2]) ? 'evening' : 'morning'}`;
}

export function mentionHref(m: Mention): Href {
  const id = m.src.slice(2);
  if (m.src[0] === 'b') return { pathname: '/library/[id]/[chapter]', params: { id, chapter: String(m.loc[0]), block: String(m.loc[1]) } };
  if (m.src[0] === 'c') return { pathname: '/commentary/[id]', params: { id, book: String(m.loc[0]), chapter: String(m.loc[1]), block: String(m.loc[3]) } };
  const date = `${new Date().getFullYear()}-${String(m.loc[0]).padStart(2, '0')}-${String(m.loc[1]).padStart(2, '0')}`;
  return { pathname: '/devotional/[id]', params: { id, date, period: Number(m.loc[2]) ? 'evening' : 'morning', block: String(m.loc[3]) } };
}

/** A library place in a doctrine's lists → its route. */
export function placeHref(src: string, loc: number[]): Href {
  const id = src.slice(2);
  return { pathname: '/library/[id]/[chapter]', params: { id, chapter: String(loc[0]), block: String(loc[1] ?? 0) } };
}

// ─────────── confession references ("1689 2.3", "WSC 14–19", "Heidelberg 27–28", "Dort III/IV") ───────────

const CONFESSION_BOOKS: Record<string, string> = {
  '1689': 'london-baptist-confession-1689',
  WCF: 'westminster-confession',
  Belgic: 'belgic-confession',
  WSC: 'westminster-shorter-catechism',
  WLC: 'westminster-larger-catechism',
  Heidelberg: 'heidelberg-catechism',
  Dort: 'canons-of-dort',
};
/** The first question of each Lord's Day of the Heidelberg Catechism. */
const HC_DAYS = [1, 3, 6, 9, 12, 16, 20, 24, 26, 27, 29, 31, 33, 35, 37, 40, 45, 46, 50, 53, 54, 57, 59, 62, 65, 69, 72, 75, 78, 80, 83, 86, 88, 92, 96, 99, 101, 103, 104, 105, 108, 110, 112, 113, 116, 120, 122, 123, 124, 125, 126, 127];

/** The library chapter a doctrine's confession reference points to, or null if it isn't in the library. */
export function confessionHref(see: string): Href | null {
  const m = /^(\S+)\s+(.+)$/.exec(see.trim());
  if (!m) return null;
  const id = CONFESSION_BOOKS[m[1]];
  const book = id ? getCatalogEntry(id) : null;
  if (!book) return null;
  const titles = book.chapters.map((c) => c.title);
  const first = Number(/\d+/.exec(m[2])?.[0] ?? NaN);
  let ch = -1;
  if (m[1] === '1689' || m[1] === 'WCF') ch = titles.findIndex((t) => new RegExp(`^Chapter ${first}\\b`).test(t));
  else if (m[1] === 'Belgic') ch = titles.findIndex((t) => new RegExp(`^Article ${first}\\b`).test(t));
  else if (m[1] === 'Heidelberg') ch = HC_DAYS.findLastIndex((q) => q <= first);
  else if (m[1] === 'WSC' || m[1] === 'WLC')
    ch = titles.findIndex((t) => {
      const r = /Questions? (\d+)(?:[–-](\d+))?/.exec(t);
      return !!r && first >= Number(r[1]) && first <= Number(r[2] ?? r[1]);
    });
  else if (m[1] === 'Dort') ch = { I: 0, II: 1, 'III/IV': 2, V: 3 }[m[2].split('.')[0]] ?? -1;
  if (ch < 0 || ch >= titles.length) return null;
  return { pathname: '/library/[id]/[chapter]', params: { id, chapter: String(ch) } };
}
