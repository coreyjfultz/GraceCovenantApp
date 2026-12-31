/**
 * Reading a passage written the way the planning documents write it: "Psalm 103:1-5, 19-22",
 * "1 John 1:5-2:2", "Jude 24-25", "2 Chronicles 7:14".
 */
import { getBook, parseReference, type BibleRef } from '../bible/books';
import { getChapter, type TranslationId } from '../bible/source';

/** The pieces of a reference, each within or across chapters. Null if it isn't a reference. */
export function passageRefs(input: string): BibleRef[] | null {
  const [head, ...rest] = input.split(',').map((s) => s.trim()).filter(Boolean);
  if (!head) return null;
  const first = fixOneChapter(parseReference(head));
  if (!first) return null;
  const out = [first];
  for (const piece of rest) {
    // "19-22" or "27" continue the chapter of the piece before; "4:1-3" names its own chapter.
    const m = piece.match(/^(?:(\d+)\s*:\s*)?(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!m) return null;
    const prev = out[out.length - 1];
    const chapter = m[1] ? Number(m[1]) : (prev.endChapter ?? prev.chapter);
    out.push({ book: first.book, chapter, verse: Number(m[2]), endVerse: m[3] ? Number(m[3]) : Number(m[2]) });
  }
  return out;
}

/** "Jude 24-25" and "3 John 4" are verses of the only chapter, not chapters. */
function fixOneChapter(r: BibleRef | null): BibleRef | null {
  if (!r) return null;
  const b = getBook(r.book);
  if (b?.chapters === 1 && r.verse == null && r.chapter > 1) {
    return { book: r.book, chapter: 1, verse: r.chapter, endVerse: r.endChapter ?? r.chapter };
  }
  return r;
}

export type PassageVerse = { chapter: number; verse: number; text: string };

/** The verses of a passage, in order. */
export async function passageVerses(translation: TranslationId, input: string): Promise<{ verses: PassageVerse[]; copyright?: string }> {
  const refs = passageRefs(input);
  if (!refs) throw new Error(`“${input}” isn’t a passage the app can find.`);
  const verses: PassageVerse[] = [];
  let copyright: string | undefined;
  for (const r of refs) {
    const lastChapter = r.endChapter ?? r.chapter;
    for (let c = r.chapter; c <= lastChapter; c++) {
      const ch = await getChapter(translation, r.book, c);
      copyright ??= ch.copyright;
      const from = c === r.chapter ? (r.verse ?? 1) : 1;
      const to = c === lastChapter ? (r.endVerse ?? (r.endChapter ? ch.verses.length : r.verse ?? ch.verses.length)) : ch.verses.length;
      for (let v = from; v <= Math.min(to, ch.verses.length); v++) if (ch.verses[v - 1]) verses.push({ chapter: c, verse: v, text: ch.verses[v - 1] });
    }
  }
  return { verses, copyright };
}

/** The passage as one block of text, with verse numbers. */
export async function passagePlainText(translation: TranslationId, input: string) {
  const { verses } = await passageVerses(translation, input);
  const chapters = new Set(verses.map((v) => v.chapter)).size > 1;
  return verses.map((v) => `${chapters ? `${v.chapter}:` : ''}${v.verse} ${v.text}`).join(' ');
}
