export type Testament = 'OT' | 'NT';
export type BookInfo = { id: string; name: string; short: string; chapters: number; testament: Testament };

// [USFM id, name, short name, chapter count]
const RAW: [string, string, string, number][] = [
  ['GEN', 'Genesis', 'Gen', 50], ['EXO', 'Exodus', 'Exod', 40], ['LEV', 'Leviticus', 'Lev', 27],
  ['NUM', 'Numbers', 'Num', 36], ['DEU', 'Deuteronomy', 'Deut', 34], ['JOS', 'Joshua', 'Josh', 24],
  ['JDG', 'Judges', 'Judg', 21], ['RUT', 'Ruth', 'Ruth', 4], ['1SA', '1 Samuel', '1 Sam', 31],
  ['2SA', '2 Samuel', '2 Sam', 24], ['1KI', '1 Kings', '1 Kgs', 22], ['2KI', '2 Kings', '2 Kgs', 25],
  ['1CH', '1 Chronicles', '1 Chr', 29], ['2CH', '2 Chronicles', '2 Chr', 36], ['EZR', 'Ezra', 'Ezra', 10],
  ['NEH', 'Nehemiah', 'Neh', 13], ['EST', 'Esther', 'Esth', 10], ['JOB', 'Job', 'Job', 42],
  ['PSA', 'Psalms', 'Ps', 150], ['PRO', 'Proverbs', 'Prov', 31], ['ECC', 'Ecclesiastes', 'Eccl', 12],
  ['SNG', 'Song of Solomon', 'Song', 8], ['ISA', 'Isaiah', 'Isa', 66], ['JER', 'Jeremiah', 'Jer', 52],
  ['LAM', 'Lamentations', 'Lam', 5], ['EZK', 'Ezekiel', 'Ezek', 48], ['DAN', 'Daniel', 'Dan', 12],
  ['HOS', 'Hosea', 'Hos', 14], ['JOL', 'Joel', 'Joel', 3], ['AMO', 'Amos', 'Amos', 9],
  ['OBA', 'Obadiah', 'Obad', 1], ['JON', 'Jonah', 'Jonah', 4], ['MIC', 'Micah', 'Mic', 7],
  ['NAM', 'Nahum', 'Nah', 3], ['HAB', 'Habakkuk', 'Hab', 3], ['ZEP', 'Zephaniah', 'Zeph', 3],
  ['HAG', 'Haggai', 'Hag', 2], ['ZEC', 'Zechariah', 'Zech', 14], ['MAL', 'Malachi', 'Mal', 4],
  ['MAT', 'Matthew', 'Matt', 28], ['MRK', 'Mark', 'Mark', 16], ['LUK', 'Luke', 'Luke', 24],
  ['JHN', 'John', 'John', 21], ['ACT', 'Acts', 'Acts', 28], ['ROM', 'Romans', 'Rom', 16],
  ['1CO', '1 Corinthians', '1 Cor', 16], ['2CO', '2 Corinthians', '2 Cor', 13], ['GAL', 'Galatians', 'Gal', 6],
  ['EPH', 'Ephesians', 'Eph', 6], ['PHP', 'Philippians', 'Phil', 4], ['COL', 'Colossians', 'Col', 4],
  ['1TH', '1 Thessalonians', '1 Thess', 5], ['2TH', '2 Thessalonians', '2 Thess', 3], ['1TI', '1 Timothy', '1 Tim', 6],
  ['2TI', '2 Timothy', '2 Tim', 4], ['TIT', 'Titus', 'Titus', 3], ['PHM', 'Philemon', 'Phlm', 1],
  ['HEB', 'Hebrews', 'Heb', 13], ['JAS', 'James', 'Jas', 5], ['1PE', '1 Peter', '1 Pet', 5],
  ['2PE', '2 Peter', '2 Pet', 3], ['1JN', '1 John', '1 John', 5], ['2JN', '2 John', '2 John', 1],
  ['3JN', '3 John', '3 John', 1], ['JUD', 'Jude', 'Jude', 1], ['REV', 'Revelation', 'Rev', 22],
];

export const BOOKS: BookInfo[] = RAW.map(([id, name, short, chapters], i) => ({
  id, name, short, chapters, testament: i < 39 ? 'OT' : 'NT',
}));

const byId = new Map(BOOKS.map((b) => [b.id, b]));
export const getBook = (id: string) => byId.get(id);
export const bookIndex = (id: string) => BOOKS.findIndex((b) => b.id === id);

/** Step to the next/previous chapter across book boundaries. */
export function adjacentChapter(bookId: string, chapter: number, dir: 1 | -1) {
  const i = bookIndex(bookId);
  const book = BOOKS[i];
  if (!book) return null;
  const c = chapter + dir;
  if (c >= 1 && c <= book.chapters) return { book: book.id, chapter: c };
  const next = BOOKS[i + dir];
  if (!next) return null;
  return { book: next.id, chapter: dir === 1 ? 1 : next.chapters };
}

// Names and abbreviations people type, mapped to USFM ids.
const ALIASES: Record<string, string> = {};
for (const b of BOOKS) {
  ALIASES[b.name.toLowerCase()] = b.id;
  ALIASES[b.short.toLowerCase().replace(/\./g, '')] = b.id;
  ALIASES[b.id.toLowerCase()] = b.id;
}
Object.assign(ALIASES, {
  psalm: 'PSA', psa: 'PSA', pss: 'PSA', 'song of songs': 'SNG', canticles: 'SNG', ezk: 'EZK', eze: 'EZK',
  jn: 'JHN', jhn: 'JHN', mk: 'MRK', mrk: 'MRK', lk: 'LUK', mt: 'MAT', phil: 'PHP', philem: 'PHM',
  jude: 'JUD', revelations: 'REV', 'the revelation': 'REV', qoh: 'ECC', ecc: 'ECC', prv: 'PRO', pr: 'PRO',
  // 17th-century spellings (I for J, Latin forms) used by the Puritans' first editions
  act: 'ACT', ier: 'JER', esa: 'ISA', ioh: 'JHN', iohn: 'JHN', '1 ioh': '1JN', '1 iohn': '1JN', iam: 'JAS', iob: 'JOB', ios: 'JOS', ioel: 'JOL',
  psal: 'PSA', matth: 'MAT', apoc: 'REV', cant: 'SNG', ephes: 'EPH', heb: 'HEB', esay: 'ISA', ezek: 'EZK', ierem: 'JER',
  gn: 'GEN', ex: 'EXO', exo: 'EXO', dt: 'DEU', jos: 'JOS', jdg: 'JDG', rth: 'RUT', ezr: 'EZR', est: 'EST',
});

export type BibleRef = { book: string; chapter: number; verse?: number; endVerse?: number; endChapter?: number };

/** Parse "John 3:16", "1 Cor 13", "Ps 119:1-24", "Ezra 9-10" into a reference. */
export function parseReference(input: string): BibleRef | null {
  const m = input
    .trim()
    .replace(/\s+/g, ' ')
    .match(/^((?:[1-3]|i{1,3})\s?[a-z .]+?|[a-z .]+?)\s*(\d+)(?:\s*[:.]\s*(\d+))?(?:\s*[-–]\s*(\d+)(?:\s*[:.]\s*(\d+))?)?$/i);
  if (!m) return null;
  let name = m[1].toLowerCase().replace(/\./g, '').trim();
  name = name.replace(/^iii\s?/, '3 ').replace(/^ii\s?/, '2 ').replace(/^i\s/, '1 ').replace(/^([1-3])(?=[a-z])/, '$1 ');
  const id = ALIASES[name] ?? BOOKS.find((b) => b.name.toLowerCase().startsWith(name))?.id;
  if (!id) return null;
  const chapter = Number(m[2]);
  const verse = m[3] ? Number(m[3]) : undefined;
  const ref: BibleRef = { book: id, chapter, verse };
  if (m[4]) {
    if (m[5]) {
      ref.endChapter = Number(m[4]);
      ref.endVerse = Number(m[5]);
    } else if (verse != null) ref.endVerse = Number(m[4]);
    else ref.endChapter = Number(m[4]);
  }
  return ref;
}

export function formatReference(r: BibleRef) {
  const b = getBook(r.book);
  let s = `${b?.name === 'Psalms' && !r.endChapter ? 'Psalm' : b?.name ?? r.book} ${r.chapter}`;
  if (r.verse) s += `:${r.verse}`;
  if (r.endChapter && r.endChapter !== r.chapter) s += `–${r.endChapter}${r.endVerse ? `:${r.endVerse}` : ''}`;
  else if (r.endVerse && r.endVerse !== r.verse) s += `–${r.endVerse}`;
  return s;
}
