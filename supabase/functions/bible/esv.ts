/** The ESV, a chapter at a time, from Crossway's ESV API (docs/ESV.md). */

// The books in order, as Crossway's service knows them: a book's place is the first part of its verse numbers.
const BOOKS: [id: string, name: string][] = (
  'GEN Genesis|EXO Exodus|LEV Leviticus|NUM Numbers|DEU Deuteronomy|JOS Joshua|JDG Judges|RUT Ruth|1SA 1 Samuel|2SA 2 Samuel|1KI 1 Kings|2KI 2 Kings|1CH 1 Chronicles|2CH 2 Chronicles|EZR Ezra|NEH Nehemiah|EST Esther|JOB Job|PSA Psalm|PRO Proverbs|ECC Ecclesiastes|SNG Song of Solomon|ISA Isaiah|JER Jeremiah|LAM Lamentations|EZK Ezekiel|DAN Daniel|HOS Hosea|JOL Joel|AMO Amos|OBA Obadiah|JON Jonah|MIC Micah|NAM Nahum|HAB Habakkuk|ZEP Zephaniah|HAG Haggai|ZEC Zechariah|MAL Malachi|' +
  'MAT Matthew|MRK Mark|LUK Luke|JHN John|ACT Acts|ROM Romans|1CO 1 Corinthians|2CO 2 Corinthians|GAL Galatians|EPH Ephesians|PHP Philippians|COL Colossians|1TH 1 Thessalonians|2TH 2 Thessalonians|1TI 1 Timothy|2TI 2 Timothy|TIT Titus|PHM Philemon|HEB Hebrews|JAS James|1PE 1 Peter|2PE 2 Peter|1JN 1 John|2JN 2 John|3JN 3 John|JUD Jude|REV Revelation'
).split('|').map((b) => [b.slice(0, 3), b.slice(4)]);
const ONE_CHAPTER = new Set(['OBA', 'PHM', '2JN', '3JN', 'JUD']);

export class EsvError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

/** What to ask for, and the number of the chapter's first verse ("John 3" → 43003001), to check the answer by. */
export function esvQuery(book: string, chapter: number): { q: string; first: number } | null {
  const i = BOOKS.findIndex(([id]) => id === book);
  if (i < 0 || (ONE_CHAPTER.has(book) && chapter !== 1)) return null;
  // "Jude 1" could be taken for its first verse.
  return { q: ONE_CHAPTER.has(book) ? BOOKS[i][1] : `${BOOKS[i][1]} ${chapter}`, first: (i + 1) * 1e6 + chapter * 1000 + 1 };
}

/**
 * One line of text per verse. In the answer each verse starts with its number in brackets, "[16]". A
 * verse the ESV leaves to a footnote (Matthew 17:21, say) is an empty line, so the numbers stay right.
 */
export function esvVerses(text: string): string[] {
  const out: string[] = [];
  // The brackets that open a passage the oldest manuscripts leave out come before its first number.
  const parts = text.replace(/(\[\[)\s*(\[\d{1,3}\])/g, '$2 $1').split(/\[(\d{1,3})\]/);
  for (let i = 1; i < parts.length; i += 2) {
    const n = Number(parts[i]);
    if (n > 0 && n <= 200) out[n - 1] = `${out[n - 1] ?? ''} ${parts[i + 1]}`.replace(/\s+/g, ' ').replace(/\[\[ /g, '[[').trim();
  }
  return Array.from(out, (v) => v ?? '');
}

/**
 * Chapters just read, for others opening the same one: at the start of a service the whole church
 * opens one passage, and Crossway answers 60 questions a minute. They let 500 verses be kept, and no
 * more than half of any book: so never two chapters of one book, nor any of the books of one or two
 * chapters; and each for an hour, so their corrections come through.
 */
const KEEP_VERSES = 500;
const NOT_KEPT = new Set([...ONE_CHAPTER, 'HAG']);
const kept = new Map<string, { until: number; verses: string[] }>();
const asking = new Map<string, Promise<string[]>>();

export function readEsv(key: string, book: string, chapter: number, get: typeof fetch = fetch): Promise<string[]> {
  const passage = `${book}.${chapter}`;
  for (const [p, k] of kept) if (k.until < Date.now()) kept.delete(p);
  const hit = kept.get(passage);
  if (hit) return Promise.resolve(hit.verses);
  const same = asking.get(passage);
  if (same) return same;
  const answer = esvChapter(key, book, chapter, get)
    .then((verses) => {
      if (NOT_KEPT.has(book)) return verses;
      for (const p of kept.keys()) if (p.startsWith(`${book}.`)) kept.delete(p);
      kept.set(passage, { until: Date.now() + 3600e3, verses });
      let total = [...kept.values()].reduce((n, k) => n + k.verses.length, 0);
      for (const [p, k] of kept) {
        if (total <= KEEP_VERSES) break;
        kept.delete(p);
        total -= k.verses.length;
      }
      return verses;
    })
    .finally(() => asking.delete(passage));
  asking.set(passage, answer);
  return answer;
}
/** How many verses are kept just now (for the tests). */
export const keptVerses = () => [...kept].map(([p, k]) => [p, k.verses.length] as const);

// Two kinds of heading come even when headings aren't asked for, each on a line of its own: the Hebrew
// letters over Psalm 119, and who is speaking in the Song of Solomon.
const LABELS: Record<string, RegExp> = {
  PSA: /^[ \t]*(?:Aleph|Beth|Gimel|Daleth|He|Waw|Zayin|Heth|Teth|Yodh|Kaph|Lamedh|Mem|Nun|Samekh|Ayin|Pe|Tsadhe|Qoph|Resh|Sin and Shin|Taw)[ \t]*$/gim,
  SNG: /^[ \t]*(?:She|He|Others)[ \t]*$/gim,
};
export const withoutLabels = (book: string, chapter: number, text: string) => (LABELS[book] && (book === 'SNG' || chapter === 119) ? text.replace(LABELS[book], '') : text);

const OPTIONS = {
  'include-passage-references': 'false', 'include-verse-numbers': 'true', 'include-first-verse-numbers': 'true', 'include-footnotes': 'false',
  'include-headings': 'false', 'include-short-copyright': 'false', 'indent-paragraphs': '0', 'indent-poetry': 'false', 'indent-declares': '0', 'indent-psalm-doxology': '0', 'line-length': '0',
};

export async function esvChapter(key: string, book: string, chapter: number, get: typeof fetch = fetch): Promise<string[]> {
  const ask = esvQuery(book, chapter);
  if (!ask) throw new EsvError(`No ${book}.${chapter}`);
  const res = await get(`https://api.esv.org/v3/passage/text/?${new URLSearchParams({ q: ask.q, ...OPTIONS })}`, { headers: { Authorization: `Token ${key}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new EsvError(`${book}.${chapter}: ${res.status}`, res.status);
  const { parsed, passages } = await res.json();
  // Never one chapter's words under another's name.
  if (parsed?.length !== 1 || parsed[0][0] !== ask.first || Math.floor(parsed[0][1] / 1000) !== Math.floor(ask.first / 1000)) throw new EsvError(`${ask.q} was taken for ${JSON.stringify(parsed)}`);
  const verses = esvVerses(withoutLabels(book, chapter, String(passages?.[0] ?? '')));
  if (!verses.length) throw new EsvError(`No verses in ${ask.q}`);
  return verses;
}
