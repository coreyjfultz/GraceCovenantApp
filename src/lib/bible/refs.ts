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
  ]),
)
  .filter((n) => n.length >= 3 || ['Ps', 'Jn', 'Mt', 'Mk', 'Lk'].includes(n))
  .sort((a, b) => b.length - a.length)
  .map((n) => esc(n).replace(/^([1-3])\\? /, '$1\\s?').replace(/ /g, '\\s+'));

const NUM = String.raw`\d{1,3}`;
const FULL = String.raw`\b(?:${NAMES.join('|')})\.?\s*${NUM}(?:\s*[:.]\s*${NUM}(?:\s*[-–—]\s*${NUM}(?:\s*:\s*${NUM})?)?|\s*[-–—]\s*${NUM}(?!\s*:))?`;
const REL = String.raw`\b(?:vv?\.|vers?\.|verses?)\s*(${NUM})(?:\s*[-–—]\s*(${NUM}))?`;
const RE = new RegExp(`(${FULL})|${REL}`, 'gi');

export type FoundRef = BibleRef & { text: string; index: number };

/**
 * Finds Scripture references in free text — "Romans 5:1", "Ps 23", "1 Cor 13:4-7",
 * and "v. 4" / "vv. 4-6" relative to the passage being discussed (`context`).
 */
export function findReferences(text: string, context?: BibleRef | null): FoundRef[] {
  const out: FoundRef[] = [];
  let ctx = context ?? null;
  for (const m of text.matchAll(RE)) {
    if (m[1]) {
      let ref = parseReference(m[1].replace(/—/g, '-'));
      const book = ref && getBook(ref.book);
      // One-chapter books are cited by verse: "Jude 24", "Philemon 4-6".
      if (ref && book?.chapters === 1 && ref.verse == null && ref.chapter > 1) {
        ref = { book: ref.book, chapter: 1, verse: ref.chapter, endVerse: ref.endChapter };
      }
      if (!ref || !book || ref.chapter < 1 || ref.chapter > book.chapters) continue;
      if (ref.endChapter && (ref.endChapter <= ref.chapter || ref.endChapter > book.chapters)) delete ref.endChapter;
      out.push({ ...ref, text: m[1], index: m.index ?? 0 });
      ctx = ref;
    } else if (ctx) {
      const v = Number(m[2]);
      const e = m[3] ? Number(m[3]) : undefined;
      out.push({ book: ctx.book, chapter: ctx.endChapter ?? ctx.chapter, verse: v, endVerse: e && e > v ? e : undefined, text: m[0], index: m.index ?? 0 });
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
