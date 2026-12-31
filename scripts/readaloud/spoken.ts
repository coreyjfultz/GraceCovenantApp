/**
 * How the printed page is said aloud. These books are full of things a voice stumbles over ("Rom.
 * viii. 28", "&c.", "2dly.", footnote marks, Greek), so each paragraph is turned into plain spoken
 * words first: "Romans eight, verse twenty-eight", "et cetera", "Secondly". Nothing the author wrote
 * is left out but footnote marks, words in Greek and Hebrew letters, and lists of proof texts.
 */
import { getBook, parseReference, type BibleRef } from '../../src/lib/bible/books';
import { findReferences, romanToNumber } from '../../src/lib/bible/refs';

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${words(n % 100)}` : ''}`;
  return String(n);
}
const ORD: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
export function ordinal(n: number): string {
  const w = words(n);
  const last = w.split(/[- ]/).pop()!;
  return w.slice(0, w.length - last.length) + (ORD[last] ?? (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`));
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const spokenBook = (id: string) => {
  const name = getBook(id)?.name ?? id;
  return name.replace(/^([123]) /, (_, n) => `${['', 'First', 'Second', 'Third'][Number(n)]} `).replace(/^Psalms$/, 'Psalm');
};
const verses = (r: BibleRef) => (r.verse == null ? '' : r.endVerse && !r.endChapter ? `verses ${words(r.verse)} to ${words(r.endVerse)}` : `verse ${words(r.verse)}`);
function sayRef(r: BibleRef & { text: string }): string {
  if (/^v/i.test(r.text)) return verses(r); // "ver. 4"
  const one = getBook(r.book)?.chapters === 1;
  const chapter = /^ch/i.test(r.text) ? `chapter ${words(r.chapter)}` : /^[ivxlc]+\b/.test(r.text) ? words(r.chapter) : one ? spokenBook(r.book) : `${spokenBook(r.book)} ${words(r.chapter)}`;
  const to = r.endChapter ? ` to ${words(r.endChapter)}${r.endVerse ? `, verse ${words(r.endVerse)}` : ''}` : '';
  const v = verses(r);
  return chapter + (v ? `${one ? ' ' : ', '}${v}` : '') + to;
}

/** Old spellings the voice would say wrongly. */
const SAY: Record<string, string> = {
  shew: 'show', shews: 'shows', shewed: 'showed', shewest: 'showest', sheweth: 'showeth', shewing: 'showing', shewn: 'shown', shewbread: 'showbread',
  gaol: 'jail', gaoler: 'jailer', burthen: 'burden', burthens: 'burdens', subtil: 'subtle', subtilty: 'subtlety', ay: 'aye',
};
/**
 * The 17th-century printers' spellings, for a book that keeps them: "himselfe", "kingdome", "mercie",
 * "spirituall". A word not found in the modern books (`known`) is read as the known word it must be.
 */
const OLD: Record<string, string> = { onely: 'only', doe: 'do', goe: 'go', bee: 'be', hee: 'he', shee: 'she', wee: 'we', mee: 'me', yee: 'ye', al: 'all', els: 'else' };
export function modernise(text: string, known: Set<string>): string {
  return text.replace(/\b[A-Za-z]{2,}\b/g, (w) => {
    const l = w.toLowerCase();
    let to = OLD[l];
    if (!to && !known.has(l)) {
      const tries = [
        l.replace(/e$/, ''), l.replace(/es$/, 's'), l.replace(/ie$/, 'y'), l.replace(/ll$/, 'l'), l.replace(/sse$/, 'ss'), l.replace(/([a-z])\1e(s?)$/, '$1$2'), l.replace(/nesse$/, 'ness'),
        l.replace(/^v(?=[^aeiou])/, 'u'), l.replace(/([a-z])u([aeiou])/, '$1v$2'), l.replace(/^i(?=[aeou])/, 'j'), l.replace(/y/, 'i'), l.replace(/i/, 'y'), l.replace(/cion/, 'tion'), l.replace(/tious/, 'cious'),
        l.replace(/oa/, 'o'), l.replace(/ow/, 'ou'), l.replace(/our$/, 'or'), l.replace(/^un/, 'in'), l.replace(/^in/, 'en'), l.replace(/([a-z])\1/, '$1'), l.replace(/([b-df-hj-np-tv-z])(ed|ing)$/, '$1$1$2'), l.replace(/fe(ly|ness|nesse)$/, 'f$1'), l.replace(/e(ly|ness|full|ful)$/, '$1').replace(/full$/, 'ful'), l.replace(/ie(s?)$/, 'y$1').replace(/ll/, 'l'),
      ];
      to = tries.find((t) => t !== l && t.length > 1 && known.has(t)) ?? w;
    }
    return /^[A-Z]/.test(w) ? cap(to ?? w) : to ?? w;
  });
}
const SHORT: [RegExp, string][] = [
  [/&c\.?|\betc\./g, 'et cetera'],
  [/\bviz\.?(?=\W)/g, 'namely'],
  [/\bi\. ?e\./g, 'that is'],
  [/\be\. ?g\./g, 'for example'],
  [/\bcf\./g, 'compare'],
  [/\bMessrs\./g, 'Messieurs'],
  [/\bSt\. ?(?=[A-Z])/g, 'Saint '],
  [/\bRev\. ?(?=(Mr|Dr|[A-Z]\.|[A-Z][a-z]+ [A-Z]))/g, 'Reverend '],
  [/\bQ(?:uest|u)?\. ?(\d+)\./g, 'Question $1.'],
  [/\b(?:Q|Quest)\./g, 'Question.'],
  [/\b(?:Answ?|Ans)\. ?(\d+)\./g, 'Answer $1.'],
  [/\b(?:Answ|Ans)\./g, 'Answer.'],
  [/\bObj(?:ect)?\. ?(\d+)\./g, 'Objection $1.'],
  [/\bObj(?:ect)?\./g, 'Objection.'],
  [/\bDoct?\. ?(\d+)\./g, 'Doctrine $1.'],
  [/\bDoct\./g, 'Doctrine.'],
  [/\bObs(?:erv)?\./g, 'Observation.'],
  [/\bSect\./g, 'Section'],
  [/\bDirect\. ?(\d+)\./g, 'Direction $1.'],
  [/\bDirect\./g, 'Direction.'],
  [/\b[Cc]hap\. ?(?=[\divxlcIVXLC])/g, 'chapter '],
  [/\bvol\. ?(?=[\divx])/gi, 'volume '],
  [/\bpp\. ?(?=\d)/g, 'pages '],
  [/\bp\. ?(?=\d)/g, 'page '],
  [/\bNo\. ?(?=\d)/g, 'number '],
  [/\bLXX\b\.?/g, 'the Septuagint'],
  [/\bA\. ?D\./g, 'A D'],
  [/\bB\. ?C\./g, 'B C'],
  [/\bD\. ?D\./g, 'D D'],
  [/\bJun\./g, 'Junior'],
];
/** Short book names with a number after them that refs.ts doesn't know, as it knows them. */
const ABBR: Record<string, string> = {
  Ge: 'Gen', Nu: 'Num', Numb: 'Num', Levit: 'Lev', Ju: 'Judg', Sa: 'Sam', Ki: 'Kings', King: 'Kings', Nehem: 'Neh', Pr: 'Prov', Ca: 'Cant', Jerem: 'Jer', Je: 'Jer', La: 'Lam',
  Ez: 'Ezek', Eze: 'Ezek', Ho: 'Hos', Jon: 'Jonah', Mi: 'Mic', Zach: 'Zech', Lu: 'Luke', Luk: 'Luke', Joh: 'John', Jno: 'John', Ac: 'Acts', Ro: 'Rom', Coloss: 'Col',
  Ep: 'Eph', Ph: 'Phil', Philip: 'Phil', Th: 'Thess', Ti: 'Tim', He: 'Heb', Ja: 'James', Pe: 'Pet', Re: 'Rev',
};
const ABBR_RX = new RegExp(`\\b(${Object.keys(ABBR).join('|')})\\. ?(?=\\d|[ivxlc]+[.,: ])`, 'g');
/** A book and a chapter in Roman numerals with no verse: "2 Cor. iii." */
const ALONE = /\b((?:[123] ?)?[A-Z][a-z]{1,6})\. ([ivxlc]{1,8})\b(\.(?=[,;]))?/g;
const KINGS = /\b(Charles|James|Henry|Edward|George|William|Philip|Louis|Lewis|Pius|Innocent|Leo|Gregory|Clement|Richard|Pope [A-Z][a-z]+) (I{2,3}|IV|VI{0,3}|IX|XI{0,3}|XIV|XV|XVI)\b\.?/g;

/** A paragraph as it should be said; '' for one that isn't read (a list of proof texts, a credit). */
export function spoken(text: string, known?: Set<string>): string {
  if (/^\s*(Scripture proofs|Proofs)\s*:/i.test(text)) return '';
  let s = text.replace(/\s*\n\s*/g, (_, at: number, all: string) => (/[\w’']/.test(all.slice(0, at).trimEnd().slice(-1)) ? ', ' : ' '));
  s = s.replace(/[¹²³⁰⁴-⁹]+/g, '').replace(/[*†‡§¶^#|\\<>~_]+/g, ' ').replace(/\s\/\s|\//g, ' ');
  // Words in Greek and Hebrew letters, with the brackets or quotes left empty by them.
  s = s.replace(/\[(?:Greek|Hebrew)\]/gi, ' ').replace(/[\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]+(?:[\s’'·,]+[\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]+)*’?/g, ' ');
  s = s.replace(/\(\s*[.,;:—–-]*\s*\)|“\s*[.,;]*\s*”|‘\s*’/g, ' ');
  // "I John 3:23", "II Cor. 4": the numbered books.
  s = s.replace(/\b(I{1,3}) (?=(?:Sam|Kin|Kgs|Chr|Cor|Thes|Tim|Pet|John|Jno)[a-z]*\.? ?[\divxlc])/g, (_, n: string) => `${n.length} `);
  s = s.replace(/\bIsay\b/g, 'Isaiah');
  s = s.replace(ABBR_RX, (_, b: string) => `${ABBR[b]}. `);
  // A bracket holding only references is read if it holds one or two; more is a list to look up.
  s = s.replace(/\(([^()]*\d[^()]*)\)/g, (all, inside: string) => {
    const found = findReferences(inside);
    if (found.length < 3) return all;
    let rest = inside;
    for (const f of found) rest = rest.replace(f.text, '');
    return /[a-z]{4,}/i.test(rest.replace(/compare|also|with|verses?|chap/gi, '')) ? all : '';
  });
  s = s.replace(ALONE, (all, book: string, r: string, _dot, i: number) => {
    const n = romanToNumber(r);
    const next = s.slice(i + all.length);
    const ref = n && !/^\.?,? ?\d/.test(next) ? parseReference(`${book} ${n}`) : null;
    return ref ? sayRef({ book: ref.book, chapter: ref.chapter, text: all }) : all;
  });
  let out = '';
  let at = 0;
  for (const r of findReferences(s)) {
    if (r.index < at) continue;
    out += s.slice(at, r.index) + sayRef(r);
    at = r.index + r.text.length;
    // The full stop of "ver. 4." stays; one that belonged to an abbreviation is inside the match.
  }
  s = out + s.slice(at);
  for (const [rx, to] of SHORT) s = s.replace(rx, to);
  s = s.replace(KINGS, (_, who: string, n: string) => `${who} the ${ordinal(romanToNumber(n) ?? 1)}`);
  // "[1.]", "(2)", "(a.)", "2dly.", "3rd": the author's numbering.
  s = s.replace(/[[(]?\b(\d{1,2})(?:dly|rdly|thly|stly|ndly|ly)\b\.?,?[\])]?/g, (_, n: string) => `${cap(ordinal(Number(n)))}ly,`);
  s = s.replace(/[[(](\d{1,2})(?:st|nd|rd|d|th)?\.?[\])]\.?/g, (_, n: string) => `${cap(words(Number(n)))}.`);
  s = s.replace(/\b(\d{1,3})(?:st|nd|rd|d|th)\b/g, (_, n: string) => ordinal(Number(n)));
  s = s.replace(/\(([a-j])\.?\)/g, (_, c: string) => `${c.toUpperCase()}.`);
  // What is left of Roman numerals: "II. The", "chapter iv.", never the word "I".
  s = s.replace(/\b(?:[IVXLC]{2,8}|[ivxlc]{2,8})\b/g, (r) => {
    const n = romanToNumber(r);
    return n && !/^(ill|civil|vivid|mix|dill|ci|cv|xl)$/i.test(r) ? words(n) : r;
  });
  s = s.replace(/\b(Chapter|Section|Book|Part|Volume|Head|Direction|chapter|section|book|part|volume) ([IVXLC])\b/g, (_, w: string, r: string) => `${w} ${words(romanToNumber(r)!)}`);
  s = s.replace(/^([VX])\. (?=[A-Z“][a-z]* )/, (_, r: string) => `${cap(words(romanToNumber(r)!))}. `).replace(/^I\. (?=[A-Z])/, 'One. ');
  s = s.replace(/\bv[vs]?\. ?(?=\d)/g, 'verse ').replace(/\b[Vv]ers?\. ?(?=\d)/g, 'verse ');
  s = s.replace(/\b(\d{1,3}):(\d{1,3})\b/g, '$1, verse $2').replace(/(\d)\s?[-–—]\s?(?=\d)/g, '$1 to ');
  s = s.replace(/\b(1[0-9]|20)(\d\d)\b(?![,.]?\d)/g, (_, a: string, b: string) => (b === '00' ? `${words(Number(a))} hundred` : `${words(Number(a))} ${Number(b) < 10 ? `oh ${words(Number(b))}` : words(Number(b))}`));
  if (known) s = modernise(s, known);
  // Capitals the voice would spell out, and old spellings.
  s = s.replace(/\b[A-Z][A-Z’']+\b/g, (w) => w.charAt(0) + w.slice(1).toLowerCase());
  s = s.replace(/\b[A-Za-z]+\b/g, (w) => {
    const say = Object.hasOwn(SAY, w.toLowerCase()) ? SAY[w.toLowerCase()] : null;
    return say ? (/^[A-Z]/.test(w) ? cap(say) : say) : w;
  });
  s = s.replace(/\[…\]/g, '…').replace(/[[\]]/g, '').replace(/·/g, ',');
  s = s.replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/,\s*(?=[.!?])/g, '').replace(/([,;])\s*(?=—)/g, ' ').replace(/([a-z]\.)[.,]+(?=\s)(?<!\.\.\.)/g, '$1');
  return /[A-Za-z0-9]/.test(s) ? s.trim() : '';
}
