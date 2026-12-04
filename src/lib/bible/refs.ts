import { BOOKS, formatReference, getBook, parseReference, type BibleRef } from './books';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Book names people write in sermon outlines and notes. Very short abbreviations that are
// also English words ("Is", "Am", "So") are left out so ordinary sentences aren't linked.
const NAMES = Array.from(
  new Set([
    ...BOOKS.flatMap((b) => [b.name, b.short]),
    'Psalm', 'Song of Songs', 'Revelations', 'Philem', 'Mt',
    // 17th-century forms: "Act. 2. 37", "Ier. 23. 29", "Esa. 53. 5", "1 Ioh. 1. 7"
    'Act', 'Ier', 'Ierem', 'Esa', 'Esay', 'Ioh', 'Iohn', '1 Ioh', '1 Iohn', 'Iam', 'Iob', 'Ioel', 'Psal', 'Matth', 'Apoc', 'Cant', 'Ephes', 'Ezek', 'Eccles', 'Matt', 'Mk', 'Lk', 'Jn', 'Rom', 'Heb', 'Phil', 'Col', 'Gal', 'Eph', 'Prov', 'Deut', 'Isa', 'Jer', 'Hab', 'Zech', 'Zeph', 'Mal',
    // Victorian abbreviations: "Psa. xxxii. 8", "Mat. v. 3", "2 Chron. vii. 14", "1 Thes. v. 23"
    'Psa', 'Mat', 'Tit', '1 Chron', '2 Chron', '1 Thes', '2 Thes', 'Numb', 'Jam',
  ]),
)
  .filter((n) => n.length >= 3 || ['Ps', 'Jn', 'Mt', 'Mk', 'Lk'].includes(n))
  .sort((a, b) => b.length - a.length)
  .map((n) => esc(n).replace(/^([1-3])\\? /, '$1\\s?').replace(/ /g, '\\s+'));

const NUM = String.raw`\d{1,3}`;
const BOOK = `(?:${NAMES.join('|')})`;
const FULL = String.raw`\b${BOOK}\.?\s*${NUM}(?:\s*[:.]\s*${NUM}(?:\s*[-–—]\s*${NUM}(?:\s*:\s*${NUM})?)?|\s*[-–—]\s*${NUM}(?!\s*:))?`;
// Victorian and older books number chapters in Roman numerals: "Rom. viii. 28", "Psalm cxix. 136",
// "1 Cor. xv. 3-4". A verse must follow, so a bare "John v." in a sentence isn't taken as a reference;
// that also makes "Is. liii. 5" and "Ex. xx. 3" safe to read here, though "Is" and "Ex" are words.
const ROMAN = String.raw`\b(?<rb>${BOOK}|Is|Ex)(?:\.\s*|\s+)(?<rc>[ivxlc]{1,8})\s*[.,]\s*(?<rv>${NUM})(?:\s*[-–—]\s*(?<re>${NUM})\b(?!\s*[.:]\s*\d))?`;
// After a Roman-numeral reference, the same book's other chapters follow on: "Rev. i. 6; v. 10; xx. 6",
// "Gen. xviii. 27; and xxxii. 10", "Mark ix. 23. xi. 24".
const CONT = String.raw`[;,.]\s*(?:and\s+)?(?<cc>[ivxlc]{1,8})\s*[.,]\s*(?<cv>${NUM})(?:\s*[-–—]\s*(?<ce>${NUM})\b(?!\s*[.:]\s*\d))?`;
// "ch. v. 21", "chap. 3. 5": another chapter of the book being discussed.
const CH = String.raw`\bch(?:ap)?\.?\s*(?<hc>[ivxlc]{1,8}|${NUM})\s*[.,:]\s*(?<hv>${NUM})(?:\s*[-–—]\s*(?<he>${NUM})\b)?`;
const REL = String.raw`\b(?:vv?\.|vers?\.|verses?)\s*(?<v>${NUM})(?:\s*[-–—]\s*(?<e>${NUM}))?`;
const RE = new RegExp(`${CONT}|${ROMAN}|(?<full>${FULL})|${CH}|${REL}`, 'gi');

/** "viii" → 8, or null if it isn't a well-formed Roman numeral (up to 399). */
export function romanToNumber(s: string): number | null {
  const r = s.toLowerCase();
  if (!r || !/^(c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(r)) return null;
  const val: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
  let n = 0;
  for (let i = 0; i < r.length; i++) {
    const a = val[r[i]];
    const b = val[r[i + 1]] ?? 0;
    n += a < b ? -a : a;
  }
  return n;
}

export type FoundRef = BibleRef & { text: string; index: number };

const span = (verse: number, end?: string) => {
  const e = end ? Number(end) : undefined;
  return e && e > verse ? { verse, endVerse: e } : { verse };
};

/**
 * Finds Scripture references in free text — "Romans 5:1", "Ps 23", "1 Cor 13:4-7", "Rom. viii. 28",
 * and "v. 4" / "vv. 4-6" relative to the passage being discussed (`context`).
 */
export function findReferences(text: string, context?: BibleRef | null): FoundRef[] {
  const out: FoundRef[] = [];
  let ctx = context ?? null;
  // Where the last Roman-numeral reference ended, so "; v. 10" right after it reads as chapter 5.
  let romanEnd = -1;
  const add = (ref: BibleRef, t: string, index: number) => {
    out.push({ ...ref, text: t, index });
    ctx = ref;
  };
  for (const m of text.matchAll(RE)) {
    const g = m.groups ?? {};
    const index = m.index ?? 0;
    const end = index + m[0].length;
    if (g.cc) {
      const info = ctx && getBook(ctx.book);
      const chapter = romanToNumber(g.cc);
      const lead = m[0].match(/^[;,.]\s*(?:and\s+)?/)![0].length;
      if (index === romanEnd && ctx && info && chapter && chapter <= info.chapters) {
        add({ book: ctx.book, chapter, ...span(Number(g.cv), g.ce) }, m[0].slice(lead), index + lead);
        romanEnd = end;
      } else if (ctx && /^vv?$/i.test(g.cc)) {
        // Not a run of Roman references: an ordinary "v. 4" after a comma.
        const v = Number(g.cv);
        out.push({ book: ctx.book, chapter: ctx.endChapter ?? ctx.chapter, ...span(v, g.ce), text: m[0].slice(lead), index: index + lead });
      }
    } else if (g.rb) {
      const book = parseReference(`${g.rb} 1`);
      const info = book && getBook(book.book);
      const chapter = romanToNumber(g.rc);
      if (!book || !info || !chapter || chapter > info.chapters) continue;
      add({ book: book.book, chapter, ...span(Number(g.rv), g.re) }, m[0], index);
      romanEnd = end;
    } else if (g.full) {
      let ref = parseReference(g.full.replace(/—/g, '-'));
      const book = ref && getBook(ref.book);
      // One-chapter books are cited by verse: "Jude 24", "Philemon 4-6".
      if (ref && book?.chapters === 1 && ref.verse == null && ref.chapter > 1) {
        ref = { book: ref.book, chapter: 1, verse: ref.chapter, endVerse: ref.endChapter };
      }
      if (!ref || !book || ref.chapter < 1 || ref.chapter > book.chapters) continue;
      if (ref.endChapter && (ref.endChapter <= ref.chapter || ref.endChapter > book.chapters)) delete ref.endChapter;
      add(ref, g.full, index);
    } else if (g.hc) {
      const info = ctx && getBook(ctx.book);
      const chapter = /^\d+$/.test(g.hc) ? Number(g.hc) : romanToNumber(g.hc);
      if (!ctx || !info || !chapter || chapter > info.chapters) continue;
      add({ book: ctx.book, chapter, ...span(Number(g.hv), g.he) }, m[0], index);
    } else if (ctx) {
      const v = Number(g.v);
      out.push({ book: ctx.book, chapter: ctx.endChapter ?? ctx.chapter, ...span(v, g.e), text: m[0], index });
    }
  }
  return out;
}

/** A stable string for a reference, e.g. "ROM.5.1-11". */
export function refKey(r: BibleRef) {
  let k = `${r.book}.${r.chapter}`;
  if (r.verse) k += `.${r.verse}`;
  if (r.endChapter) k += `-${r.endChapter}${r.endVerse ? `.${r.endVerse}` : ''}`;
  else if (r.endVerse) k += `-${r.endVerse}`;
  return k;
}

export function cleanRef(r: BibleRef): BibleRef {
  const o: BibleRef = { book: r.book, chapter: r.chapter };
  if (r.verse) o.verse = r.verse;
  if (r.endVerse) o.endVerse = r.endVerse;
  if (r.endChapter) o.endChapter = r.endChapter;
  return o;
}

/** Does this reference cover chapter `c` at all? */
export function touchesChapter(r: BibleRef, book: string, c: number) {
  return r.book === book && c >= r.chapter && c <= (r.endChapter ?? r.chapter);
}

/** Does this reference include verse `v` of chapter `c`? (Whole-chapter references count.) */
export function coversVerse(r: BibleRef, book: string, c: number, v: number) {
  if (!touchesChapter(r, book, c)) return false;
  const start = [r.chapter, r.verse ?? 1];
  const endC = r.endChapter ?? r.chapter;
  const endV = r.endChapter ? r.endVerse ?? Infinity : r.verse ? r.endVerse ?? r.verse : Infinity;
  const after = (a: number[], b: number[]) => a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);
  return after([c, v], start) && after([endC, endV], [c, v]);
}

export const isWholeChapter = (r: BibleRef) => r.verse == null;
export { formatReference };
