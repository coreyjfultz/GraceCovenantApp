#!/usr/bin/env node
/**
 * build-library-davies.mjs — Samuel Davies (1723–1761), Presbyterian minister in Hanover County,
 * Virginia, and fourth president of the College of New Jersey, for the Library:
 *
 *   davies-sermons-1, -2, -3      Sermons on Important Subjects (the New York stereotype edition,
 *                                 1841–1867, with Albert Barnes's essay on the life and times of the
 *                                 author), from archive.org scans, one book per printed volume
 *   davies-miscellaneous-poems    Miscellaneous Poems, Chiefly on Divine Subjects (1751), Evans-TCP
 *   davies-occasional-sermons     sermons printed singly in his lifetime and not in the collection
 *                                 (Man's Primitive State, 1748; Virginia's Danger and Remedy, 1756),
 *                                 from Evans-TCP. Little Children Invited to Jesus Christ (N31168) and
 *                                 Religion and Public Spirit (N07144) are left out: about ten illegible
 *                                 passages per 1,000 words in the only transcription, and no scan.
 *   davies-state-of-religion      The State of Religion among the Protestant Dissenters in Virginia
 *                                 (1751), Evans-TCP
 *
 *   node scripts/content/build-library-davies.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>      where the downloads are kept: ia/<id>.txt (archive.org _djvu.txt), xml/<id>.xml
 *                 (archive.org _djvu.xml), tcp/<id>.xml (TCP TEI). Missing files are downloaded
 *                 there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --dump        also write each book as plain text to <rawDir>/work/<id>.txt (for reading)
 *
 * Scans. The collection was printed from the same stereotype plates in 1841 (Dayton & Saxton) and
 * by Robert Carter in 1845, 1854 and 1867, so several archive.org copies carry the same pages. Each
 * volume is read from the page layout (_djvu.xml) of its best scan: running heads, page numbers,
 * signature marks and library stamps dropped, footnotes (small type at the foot of a page) set
 * after their paragraph, paragraphs joined across pages, words broken at a line end rejoined. The
 * text is then aligned word by word with the other copies (and, more cautiously, with the 1864
 * Presbyterian Board edition, set from the same text): a word that is not a dictionary word is
 * replaced by the reading the other copies agree on, and a real word that two other copies of the
 * same plates both read as another word ("he"/"be", "hut"/"but") is replaced too. What is left is
 * mended by common OCR confusions checked against the vocabulary of the library's transcribed
 * books and the KJV. Each sermon's text is set as its epigraph, from the KJV where the printed
 * quotation is the KJV's. Greek words (which the scans read as strings of Latin letters) are shown as
 * "[Greek]"; long Latin quotations from classical authors in the footnotes, which cannot be checked
 * against a dictionary, are left out; the few places a footnote or a misread running head broke into
 * the text are mended by hand (see each volume's `fix`).
 *
 * TCP. Evans-TCP transcriptions (CC0) of the first editions: long s → s, illegible letters restored
 * from the vocabulary when only one reading fits, otherwise shown as "[…]". Verse is kept as
 * stanzas: one {t:'v'} block per stanza, its lines separated by "\n".
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LIB = join(ROOT, 'content', 'library');

// ───────────────────────────── arguments ─────────────────────────────
const argv = process.argv.slice(2);
function takeOpt(name, hasValue = true) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = hasValue ? argv[i + 1] : true;
  argv.splice(i, hasValue ? 2 : 1);
  return v;
}
const ONLY = takeOpt('--only')?.split(',') || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const DUMP = takeOpt('--dump', false); // also write the assembled text to <rawDir>/work/<id>.txt
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-davies'));
mkdirSync(OUT_DIR, { recursive: true });

// ───────────────────────────── downloads ─────────────────────────────
function rawPath(sub, url) {
  const p = join(RAW, sub);
  if (!existsSync(p)) {
    if (!url) throw new Error(`missing ${p}`);
    mkdirSync(dirname(p), { recursive: true });
    console.log(`  downloading ${url}`);
    execFileSync('curl', ['-sS', '-L', '--fail', '--retry', '3', '-m', '900', '-o', p, url], { stdio: 'inherit' });
  }
  return p;
}
const iaSrc = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);
const xmlSrc = (id) => rawPath(`xml/${id}.xml`, `https://archive.org/download/${id}/${id}_djvu.xml`);
const tcpSrc = (id) => rawPath(`tcp/${id}.xml`, `https://raw.githubusercontent.com/textcreationpartnership/${id}/master/${id}.xml`);

// ───────────────────────────── shared helpers ─────────────────────────────
const textOf = (x) => (typeof x === 'string' ? x : x.text);
const withText = (x, t) => (typeof x === 'string' ? t : { ...x, text: t });
function mapBlocks(b, fn) {
  for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => { const r = fn(x, c); return r == null ? [] : r; });
}
function replaceAll(b, pairs) {
  mapBlocks(b, (x) => { let t = textOf(x); for (const [re, s] of pairs) t = t.replace(re, s); return withText(x, t); });
}
function readJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const ROMAN_RE = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;
function roman(n) {
  const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s;
}
function fromRoman(s) {
  const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let n = 0;
  s = s.toUpperCase();
  for (let i = 0; i < s.length; i++) { const a = v[s[i]], b = v[s[i + 1]] || 0; n += a < b ? -a : a; }
  return n;
}
// Last-pass fixes for misreadings every scan here makes: "hut" for "but", "tlie" for "the", and
// words run together ("isa", "tothe").
const RUN_TOGETHER = { isa: 'is a', tothe: 'to the', ofthe: 'of the', inthe: 'in the', andthe: 'and the', onthe: 'on the', bythe: 'by the', forthe: 'for the', atthe: 'at the', isthe: 'is the', thatthe: 'that the', fromthe: 'from the', withthe: 'with the', tobe: 'to be', ofhis: 'of his', ofour: 'of our', inhis: 'in his', itis: 'it is', ifthe: 'if the', asthe: 'as the', allthe: 'all the', Itis: 'It is', Inthe: 'In the', Ofthe: 'Of the' };
const finalFix = (t) => t
  .replace(/\bhut\b/g, 'but').replace(/\bHut\b/g, 'But').replace(/\btlie\b/g, 'the').replace(/\bTlie\b/g, 'The')
  .replace(/\b(isa|tothe|ofthe|inthe|andthe|onthe|bythe|forthe|atthe|isthe|thatthe|fromthe|withthe|tobe|ofhis|ofour|inhis|itis|ifthe|asthe|allthe|Itis|Inthe|Ofthe)\b/g, (w) => RUN_TOGETHER[w]);
function writeBook(book, { fix = true } = {}) {
  if (fix) mapBlocks(book, (x) => withText(x, finalFix(textOf(x))));
  const ordered = {
    id: book.id, title: book.title, author: book.author, year: book.year, category: book.category,
    description: book.description, source: book.source, license: 'public-domain',
    chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  const json = JSON.stringify(ordered);
  const path = join(OUT_DIR, `${book.id}.book`);
  writeFileSync(path, json + '\n');
  console.log(`  → ${path}: ${ordered.chapters.length} chapters, ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB`);
  if (Buffer.byteLength(json) > 6 * 1024 * 1024) console.warn('  ! larger than 6 MB');
}

// ───────────────────────────── vocabulary ─────────────────────────────
let MODERN = null;
/** Word counts from the library's transcribed (non-OCR) books and the KJV. */
function modernVocab() {
  if (MODERN) return MODERN;
  MODERN = new Map();
  const add = (s) => { for (const w of s.toLowerCase().match(/[a-z]+/g) || []) MODERN.set(w, (MODERN.get(w) || 0) + 1); };
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || f.startsWith('davies-')) continue;
    try {
      const b = readJson(join(LIB, f));
      if (/archive\.org|textcreationpartnership|quod\.lib|hathitrust/.test(b.source || '')) continue;
      for (const c of b.chapters || []) for (const x of c.blocks) add(textOf(x));
    } catch { /* ignore */ }
  }
  const kjvDir = join(ROOT, 'content', 'bible', 'kjv', 'books');
  for (const f of readdirSync(kjvDir)) for (const ch of readJson(join(kjvDir, f)).chapters) for (const v of ch) add(v);
  return MODERN;
}
const vcount = (w) => modernVocab().get(w.toLowerCase()) || 0;
/** Share of words (2+ letters) that are not in the vocabulary — the quality measure. */
function unknownRate(book, extra = new Set()) {
  let n = 0, u = 0;
  const unk = new Map();
  for (const c of book.chapters) for (const x of c.blocks) for (const w of textOf(x).match(/[A-Za-z]+/g) || []) {
    if (w.length < 2) continue;
    n++;
    if (vcount(w) < 2 && !extra.has(w.toLowerCase())) { u++; unk.set(w, (unk.get(w) || 0) + 1); }
  }
  return { words: n, unknown: u, rate: n ? (100 * u) / n : 0, list: [...unk].sort((a, b) => b[1] - a[1]) };
}

// ───────────── KJV (to set a sermon's text from the Bible when the printed one is the KJV's) ─────────────
const KJV_DIR = join(ROOT, 'content', 'bible', 'kjv', 'books');
const kjvCache = new Map();
function kjv(book) { if (!kjvCache.has(book)) kjvCache.set(book, readJson(join(KJV_DIR, `${book}.json`))); return kjvCache.get(book); }
let KJV_NAMES = null;
function kjvName(id) { KJV_NAMES ||= Object.fromEntries(readJson(join(ROOT, 'content', 'bible', 'kjv', 'meta.json')).books.map((b) => [b.id, b.name])); return KJV_NAMES[id]; }
const BOOK_ABBR = { gen: 'GEN', genesis: 'GEN', exod: 'EXO', exodus: 'EXO', ex: 'EXO', lev: 'LEV', num: 'NUM', numb: 'NUM', deut: 'DEU', deuteronomy: 'DEU', josh: 'JOS', joshua: 'JOS', judg: 'JDG', ruth: 'RUT', sam: 'SA', samuel: 'SA', kings: 'KI', chron: 'CH', chronicles: 'CH', ezra: 'EZR', neh: 'NEH', nehemiah: 'NEH', esth: 'EST', job: 'JOB', ps: 'PSA', psa: 'PSA', psal: 'PSA', psalm: 'PSA', psalms: 'PSA', prov: 'PRO', proverbs: 'PRO', eccles: 'ECC', eccl: 'ECC', ecclesiastes: 'ECC', cant: 'SNG', song: 'SNG', isa: 'ISA', isaiah: 'ISA', jer: 'JER', jeremiah: 'JER', lam: 'LAM', lamentations: 'LAM', ezek: 'EZK', ezekiel: 'EZK', dan: 'DAN', daniel: 'DAN', hos: 'HOS', hosea: 'HOS', joel: 'JOL', amos: 'AMO', obad: 'OBA', jonah: 'JON', mic: 'MIC', micah: 'MIC', nah: 'NAM', hab: 'HAB', habakkuk: 'HAB', zeph: 'ZEP', zephaniah: 'ZEP', hag: 'HAG', haggai: 'HAG', zech: 'ZEC', zechariah: 'ZEC', mal: 'MAL', malachi: 'MAL', matt: 'MAT', mat: 'MAT', matthew: 'MAT', mark: 'MRK', luke: 'LUK', john: 'JHN', acts: 'ACT', rom: 'ROM', romans: 'ROM', cor: 'CO', corinthians: 'CO', gal: 'GAL', galatians: 'GAL', galat: 'GAL', eph: 'EPH', ephes: 'EPH', ephesians: 'EPH', phil: 'PHP', philippians: 'PHP', col: 'COL', colossians: 'COL', thess: 'TH', thessalonians: 'TH', tim: 'TI', timothy: 'TI', tit: 'TIT', titus: 'TIT', philem: 'PHM', heb: 'HEB', hebrews: 'HEB', jas: 'JAS', james: 'JAS', pet: 'PE', peter: 'PE', jude: 'JUD', rev: 'REV', revelation: 'REV', revelations: 'REV' };
/** "1 Thess. ii. 8" → { book: '1TH', chapter: 2, verse: 8, endVerse } */
function parseRef(ref) {
  const m = /^(?:([123])\s*)?([A-Za-z]+)\.?\s+([ivxlcIVXLC]+|\d+)\.?\s*,?\s*(\d+)(?:\s*[-–,]\s*(\d+))?/.exec(ref.trim());
  if (!m) return null;
  let code = BOOK_ABBR[m[2].toLowerCase()];
  if (!code) return null;
  if (code === 'JHN' && m[1]) code = `${m[1]}JN`;
  else if (code.length === 2) { if (!m[1]) return null; code = m[1] + code; }
  const chapter = /^\d+$/.test(m[3]) ? +m[3] : fromRoman(m[3]);
  return { book: code, chapter, verse: +m[4], endVerse: m[5] ? +m[5] : undefined };
}
const refLabel = (r) => `${kjvName(r.book)} ${r.chapter}:${r.verse}${r.endVerse && r.endVerse !== r.verse ? '–' + r.endVerse : ''}`;
function kjvText(r) {
  try { const ch = kjv(r.book).chapters[r.chapter - 1]; if (!ch) return null; return ch.slice(r.verse - 1, r.endVerse || r.verse).join(' ') || null; } catch { return null; }
}
/** The KJV words of the printed quotation `quote` from `r` (start and end found in the verses),
 *  or null when the quotation is not close enough to the KJV. */
function kjvQuote(quote, r) {
  const text = kjvText({ ...r, endVerse: (r.endVerse || r.verse) + 1 });
  if (!text) return null;
  const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
  const k = text.split(/\s+/);
  // the first word of each verse
  const starts = new Set(); { let n = 0; const ch = kjv(r.book).chapters[r.chapter - 1]; for (const v of ch.slice(r.verse - 1, (r.endVerse || r.verse) + 1)) { starts.add(n); n += v.split(/\s+/).length; } }
  const kn = k.map(norm);
  const q = quote.split(/\s+/).map(norm).filter(Boolean);
  if (q.length < 2) return null;
  const hits = q.filter((w) => kn.includes(w)).length;
  if (hits / q.length < 0.7) return null;
  // the window of the verses that begins and ends like the quotation and is nearest its length
  let best = null;
  for (let a = 0; a < 3 && a < q.length; a++) for (let i = 0; i < kn.length; i++) {
    if (kn[i] !== q[a]) continue;
    const i0 = Math.max(0, i - a);
    for (let b = 0; b < 3 && b < q.length; b++) for (let j = i0; j < kn.length; j++) {
      if (kn[j] !== q[q.length - 1 - b]) continue;
      const j0 = Math.min(kn.length - 1, j + b);
      const diff = Math.abs(j0 - i0 + 1 - q.length) + a + b;
      if (!best || diff < best.diff) best = { i: i0, j: j0, diff };
    }
  }
  if (!best || best.diff > Math.max(2, q.length * 0.2)) return null;
  const span = k.slice(best.i, best.j + 1);
  // most of the quotation's words in order
  const sn = span.map(norm);
  let prev = new Array(sn.length + 1).fill(0);
  for (const w of q) { const cur = [0]; for (let j = 1; j <= sn.length; j++) cur[j] = w === sn[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]); prev = cur; }
  const common = prev[sn.length];
  if (common / q.length < 0.75) return null;
  const VERSE_START = /^(And|For|But|Even|That|Which|Who|Whom|Because|Saying|Casting|To|In|Of|With|Neither|Nor|Or|Yet|So|Being|Having|If|When|Lest|Unto|How|What|Wherein|Whereby|Shall|Will|Should|Being|Not|Now|Then|Than|Upon|Through|Where|While|Whether|Until|As|By|From|At|Even)$/;
  return span.map((w, n) => (n > best.i - best.i && n > 0 && VERSE_START.test(w) && starts.has(best.i + n) && !/[.?!]$/.test(span[n - 1]) ? w.toLowerCase() : w)).join(' ').replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/[,;:.]$/, '');
}

// ═════════════════════════════ scans: page layout (archive.org _djvu.xml) ═════════════════════════════
const decXml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
/** Pages of the scan: [{ index, paras: [[line…]…] }], each line { text, words, l, r, t, b, h, n } */
function xmlPages(id) {
  const xml = readFileSync(xmlSrc(id), 'utf8');
  return xml.split('<OBJECT ').slice(1).map((pg, index) => {
    const paras = [];
    for (const pa of pg.split('<PARAGRAPH>').slice(1)) {
      const lines = [];
      for (const ln of pa.split('<LINE>').slice(1)) {
        const ws = [...ln.matchAll(/<WORD coords="(-?\d+),(-?\d+),(-?\d+),(-?\d+)[^"]*"(?: x-confidence="(\d+)")?[^>]*>([^<]*)<\/WORD>/g)]
          .map((m) => ({ l: +m[1], b: +m[2], r: +m[3], t: +m[4], c: m[5] == null ? 50 : +m[5], w: decXml(m[6]).trim() })).filter((w) => w.w);
        if (!ws.length) continue;
        lines.push({ text: ws.map((w) => w.w).join(' '), words: ws, l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), t: Math.min(...ws.map((w) => w.t)), b: Math.max(...ws.map((w) => w.b)), h: median(ws.map((w) => w.b - w.t)), n: ws.length });
      }
      if (lines.length) paras.push(lines);
    }
    return { index, paras };
  });
}
const NOTE_START = /^\s*(?:[*†‡§|•♦►]|\*\s?\*|[tfX%]\s+(?=["“A-Z(\d])|[tf](?=[A-Z]))/;
const SENT_END = /[.!?:;"”’')\]]\s*$/;
/**
 * The paragraphs of a scan in reading order, from page `from` to page `to` (indexes): running
 * heads, page numbers, signature marks and stamps dropped; footnotes marked; paragraphs that a page
 * break split joined; verse (lines set in from both margins) kept line by line, one block per
 * stanza (stanzas told apart by the space between them). Returns
 * [{ kind: 'p'|'n'|'v', lines: [text…], page, small, centred }].
 */
function scanParas(id, { from = 0, to = Infinity, headRe = null, versePages = [] } = {}) {
  const pages = xmlPages(id).filter((p) => p.index >= from && p.index <= to);
  const all = pages.flatMap((p) => p.paras.flat()).filter((x) => x.n >= 5);
  const H = median(all.map((x) => x.h));
  const out = [];
  let last = null; // the last paragraph (for joining across a page break)
  const stats = { heads: 0, sigs: 0, notes: 0, joined: 0, verse: 0 };
  // the last paragraph of the text (not a note, nor a paragraph in small type at the foot of a page
  // when the one to join is not in small type)
  const lastBody = (small = false) => { let k = out.length - 1; while (k >= 0 && (out[k].kind === 'n' || out[k].small && !small && out[k].page === out[out.length - 1].page)) k--; return k; };
  for (const pg of pages) {
    // lines in reading order, each with its OCR paragraph
    let lines = pg.paras.flatMap((p, pi) => p.filter((x) => x.text.trim()).map((x) => ({ ...x, pi })));
    if (!lines.length) continue;
    const wide = lines.filter((x) => x.n >= 4 && x.h > H * 0.8);
    if (!wide.length) continue;
    const L = median(wide.map((x) => x.l).sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(wide.length / 2))));
    const R = median(wide.map((x) => x.r).sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(wide.length / 2))));
    const gaps = []; for (let i = 1; i < lines.length; i++) { const d = lines[i].t - lines[i - 1].t; if (d > H && d < H * 2.2) gaps.push(d); }
    const P = median(gaps) || H * 1.4; // line pitch
    // running head: the top line (after specks), short, with a page number (arabic or roman) at one end, or in capitals
    while (lines.length > 1 && lines[0].text.replace(/[^A-Za-z]/g, '').length <= 2 && lines[0].t < lines[1].t - H * 0.5) { lines.shift(); stats.sigs++; }
    const tt = lines[0].text.trim();
    const isHead = tt.length < 80 && !/^SERMON/i.test(tt) && (
      /^\W{0,3}[\dIlio|]{1,3}\W{0,2}\s+\S|\S\s+\W{0,2}[\dIlio|SB]{1,3}\W{0,3}$/.test(tt) && tt.replace(/[^A-Z]/g, '').length >= 3
      || /^\W{0,3}[xXvViIlL1|]{1,7}\W{0,2}\s+\S|\S\s+\W{0,2}[xXvViIlL1|UJ\]\\]{1,7}\W{0,3}$/.test(tt) && /\b(LIFE|TIMES|AUTHOR|PREFACE|AUTHUR|AUTHOE)\b/i.test(tt)
      || /^\W*\d{1,3}\W*$/.test(tt)
      || headRe && headRe.test(tt)
      // a short line set off from the text below by a wide space (a running head however misread)
      || tt.length < 80 && lines[1] && lines[1].t - lines[0].t > P * 1.5 && !/^(SERMONS?|POEMS|PREFACE|CONTENTS|INTRODUCTORY|A HYMN|HYMN|END OF|ON THE|LOVEST|A MINISTER)\b/i.test(tt)
      // a running head whose page number was lost: a short line in capitals over the text
      || tt.length < 60 && /\s/.test(tt) && lowerShare(tt) < 0.15 && !/^(SERMON|POEMS|PREFACE|CONTENTS|INTRODUCTORY|A HYMN|HYMN|END OF)/i.test(tt) && lines[1] && !/^SERMON/i.test(lines[1].text) && lowerShare(lines[1].text) > 0.5);
    if (isHead) { stats.heads++; lines.shift(); }
    // foot: signature marks ("4*", "Vol. I. 5"), stamps, specks — short lines at the bottom
    for (;;) {
      const z = lines[lines.length - 1];
      if (!z) break;
      const t = z.text.trim();
      const junk = t.replace(/[^A-Za-z]/g, '').length <= 3 || /^VOL\.?\s*[IVX1l]+/i.test(t) || (z.n <= 3 && z.h < H * 0.8 && !NOTE_START.test(t));
      if (!junk) break;
      // not the last line of a paragraph that is a real word or two ("Amen.", "gether !")
      const y = lines[lines.length - 2];
      if (y && y.pi === z.pi && /[a-z]{2}/.test(t) && z.t - y.t < H * 2) break;
      lines.pop(); stats.sigs++;
    }
    if (!lines.length) continue;
    // footnotes: OCR paragraphs in small type at the foot, the first beginning with a note mark
    const paraIds = [...new Set(lines.map((x) => x.pi))];
    const smallPi = (pi) => median(lines.filter((x) => x.pi === pi).map((x) => x.h)) < H * 0.86;
    let k = paraIds.length;
    while (k > 0 && smallPi(paraIds[k - 1])) k--;
    let noteFrom = -1;
    for (let j = k; j < paraIds.length; j++) if (NOTE_START.test(lines.find((x) => x.pi === paraIds[j]).text)) { noteFrom = j; break; }
    // a note running on from the page before: small type at the foot, beginning in lower case
    if (noteFrom < 0 && k < paraIds.length && last && last.kind === 'n' && /^\W{0,2}[a-z]/.test(lines.find((x) => x.pi === paraIds[k]).text)) noteFrom = k;
    // a note whose mark the scan misread: prose in small type at the foot, below a space
    if (noteFrom < 0 && k < paraIds.length && k > 0) {
      const ls = lines.filter((x) => x.pi === paraIds[k]), above = lines.filter((x) => x.pi === paraIds[k - 1]);
      const prose = ls.filter((x) => R - x.r < H * 1.5).length >= Math.max(1, ls.length - 1) * 0.6;
      if (prose && ls.length >= 2 && ls[0].t - above[above.length - 1].t > P * 1.3 && /^\W{0,3}\S{1,2}\s+[A-Z“"]/.test(ls[0].text)) noteFrom = k;
    }
    // the notes end where a wide space sets off what follows (a hymn after the last paragraph)
    let noteTo = paraIds.length;
    if (noteFrom >= 0) for (let j = noteFrom + 1; j < paraIds.length; j++) {
      const a = lines.filter((x) => x.pi === paraIds[j - 1]), c = lines.find((x) => x.pi === paraIds[j]);
      if (c.t - a[a.length - 1].b > H * 2.5) { noteTo = j; break; }
    }
    const notePis = new Set(noteFrom >= 0 ? paraIds.slice(noteFrom, noteTo) : []);
    const body = lines.filter((x) => !notePis.has(x.pi));
    const noteLines = lines.filter((x) => notePis.has(x.pi));
    // verse: lines set in from both margins, two or more together
    const forced = versePages.length && pg.index >= versePages[0] && pg.index <= versePages[1];
    const verseLike = body.map((x, i) => forced ? lowerShare(x.text) > 0.4 : x.l - L > H * 0.9 && R - x.r > H * 2.5 && /[a-z]/.test(x.text) && !/^SERMON/i.test(x.text) && x.r - x.l > H * 3 && !(i > 0 && /[-¬]$/.test(body[i - 1].text.trim())));
    const verse = verseLike.map((v, i) => v && (verseLike[i - 1] || verseLike[i + 1]));
    const vgaps = []; for (let i = 1; i < body.length; i++) if (verse[i] && verse[i - 1]) { const d = body[i].t - body[i - 1].t; if (d > H * 0.6 && d < P * 1.2) vgaps.push(d); }
    const VP = Math.min(P, median(vgaps) || P); // line pitch of the verse (often in smaller type)
    // the body, paragraph by paragraph
    const paras = [];
    let cur = null;
    for (const [i, x] of body.entries()) {
      if (verse[i]) {
        const prevV = i > 0 && verse[i - 1];
        const stanzaBreak = prevV && x.t - body[i - 1].t > VP * 1.5;
        if (!cur || cur.kind !== 'v' || stanzaBreak) { cur = { kind: 'v', lines: [], tops: [], page: pg.index }; paras.push(cur); }
        cur.lines.push(x.text); cur.tops.push(x.t);
        continue;
      }
      if (!cur || cur.kind !== 'p' || x.pi !== body[i - 1].pi) {
        const centred = x.l - L > H * 2 && R - x.r > H * 2 && Math.abs((x.l - L) - (R - x.r)) < H * 5;
        cur = { kind: 'p', lines: [], page: pg.index, centred, indent: x.l - L, hs: [] };
        paras.push(cur);
      }
      cur.lines.push(x.text); cur.hs.push(x.h);
    }
    for (const p of paras) if (p.kind === 'p') { p.small = median(p.hs) < H * 0.86; p.centred = p.centred && p.lines.length <= 3; delete p.hs; }
    // notes of this page
    const notes = [];
    for (const pi of [...notePis]) {
      const ls = noteLines.filter((x) => x.pi === pi);
      const first = ls[0];
      const verseNote = ls.length >= 2 && ls.filter((x) => R - x.r > H * 2.5).length >= ls.length * 0.6;
      if (pi === paraIds[noteFrom] && !NOTE_START.test(first.text) && last && last.kind === 'n') { last.lines.push(...ls.map((x) => x.text)); continue; }
      notes.push({ kind: 'n', lines: ls.map((x) => x.text), page: pg.index, verse: verseNote });
    }
    stats.notes += notes.length;
    // join the first paragraph of the page to the last one of the page before
    for (const [j, para] of paras.entries()) {
      if (j === 0) {
        const k2 = lastBody(para.small);
        const prev = out[k2];
        if (prev && prev.page < pg.index && pg.index - prev.page <= 2) {
          let carries = false;
          if (para.kind === 'p' && prev.kind === 'p' && !prev.centred) {
            const pl = prev.lines[prev.lines.length - 1];
            const first = para.lines[0];
            carries = /[-¬]\s*$/.test(pl) || /^\W{0,2}[a-z]/.test(first) || (!SENT_END.test(pl) && para.indent < H * 0.7) || (para.indent < H * 0.45 && !para.centred);
          } else if (para.kind === 'v' && prev.kind === 'v') {
            carries = true;
          }
          if (carries) {
            prev.lines.push(...para.lines);
            if (k2 < out.length - 1) { const ns = out.splice(k2 + 1); out.push(...ns); } // notes stay after the joined paragraph
            stats.joined++;
            last = prev;
            continue;
          }
        }
      }
      if (para.kind === 'v') stats.verse++;
      out.push(para); last = para;
    }
    for (const n of notes) { out.push(n); last = n; }
  }
  console.log(`  layout: ${pages.length} pages, body height ${H}; ${stats.heads} running heads, ${stats.sigs} foot lines dropped, ${stats.notes} footnotes, ${stats.joined} paragraphs joined across pages, ${stats.verse} stanzas`);
  return out;
}

/** Join the lines of a paragraph: a word broken with a hyphen at a line end is rejoined (keeping the
 *  hyphen only where both halves are words and the joined word is not). */
function joinLines(lines) {
  let s = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!s) { s = line; continue; }
    const m = /([A-Za-z]+)[-¬]$/.exec(s);
    if (m) {
      const n = /^([A-Za-z]+)/.exec(line);
      if (n) {
        const joined = m[1] + n[1];
        const keep = vcount(joined) < 2 && vcount(m[1]) >= 2 && vcount(n[1]) >= 2 && m[1].length > 1;
        s = s.slice(0, -1) + (keep ? '-' : '') + line;
        continue;
      }
      s = s.slice(0, -1) + line; continue;
    }
    s += ' ' + line;
  }
  return s;
}

// ═════════════════════════════ scans: cross-check with other copies ═════════════════════════════
function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const TOKEN_RE = /[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g;
const lowTok = (w) => w.toLowerCase().replace(/’/g, "'");
/** The words of a witness text (archive.org _djvu.txt), words broken at a line end rejoined;
 *  with each word's place in the text (to read the punctuation between words). */
const witnessCache = new Map();
function witnessTokens(id) {
  if (Array.isArray(id)) {
    const parts = id.map(witnessTokens);
    let off = 0; const text = [], pos = [], end = [];
    for (const x of parts) { text.push(x.text); for (const q of x.pos) pos.push(q + off); for (const q of x.end) end.push(q + off); off += x.text.length + 1; }
    return { raw: [].concat(...parts.map((x) => x.raw)), low: [].concat(...parts.map((x) => x.low)), text: text.join('\n'), pos, end };
  }
  if (witnessCache.has(id)) return witnessCache.get(id);
  const text = readFileSync(iaSrc(id), 'utf8').replace(/([A-Za-z])[-¬]\s*\n\s*(?=[a-z])/g, '$1');
  const raw = [], pos = [], end = [];
  for (const m of text.matchAll(TOKEN_RE)) { raw.push(m[0]); pos.push(m.index); end.push(m.index + m[0].length); }
  const r = { raw, low: raw.map(lowTok), text, pos, end };
  witnessCache.set(id, r);
  return r;
}
/** Longest increasing subsequence (by .j) of pairs already sorted by .i */
function lis(pairs) {
  const tails = [], prevIdx = new Array(pairs.length), tailIdx = [];
  for (let k = 0; k < pairs.length; k++) {
    const j = pairs[k].j;
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tails[mid] < j) lo = mid + 1; else hi = mid; }
    tails[lo] = j; tailIdx[lo] = k; prevIdx[k] = lo > 0 ? tailIdx[lo - 1] : -1;
  }
  const out = [];
  for (let k = tailIdx[tails.length - 1]; k >= 0 && k != null; k = prevIdx[k]) out.push(pairs[k]);
  return out.reverse();
}
const simCost = (a, b) => (a === b ? 0 : Math.min(1.5, editDistance(a, b) / Math.max(a.length, b.length, 1) * 2));
/** Align two short token runs. For each index of `p`: { w: [j…] } (the witness word, or two words
 *  for one primary word), { w: [j], join: true } (this primary word and the next are one witness
 *  word: "suspi cion"), { joined: true } (the second of such a pair), or null. */
function alignGap(p, w) {
  const m = p.length, n = w.length;
  const INF = 1e9;
  const D = Array.from({ length: m + 1 }, () => new Float64Array(n + 1).fill(INF));
  const B = Array.from({ length: m + 1 }, () => new Int8Array(n + 1));
  D[0][0] = 0;
  for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) {
    const d = D[i][j];
    if (d >= INF) continue;
    if (i < m && j < n) { const c = d + simCost(p[i], w[j]); if (c < D[i + 1][j + 1]) { D[i + 1][j + 1] = c; B[i + 1][j + 1] = 1; } }
    if (i < m) { const c = d + 0.9; if (c < D[i + 1][j]) { D[i + 1][j] = c; B[i + 1][j] = 2; } }
    if (j < n) { const c = d + 0.9; if (c < D[i][j + 1]) { D[i][j + 1] = c; B[i][j + 1] = 3; } }
    if (i < m && j + 1 < n) { const c = d + simCost(p[i], w[j] + w[j + 1]) + 0.2; if (c < D[i + 1][j + 2]) { D[i + 1][j + 2] = c; B[i + 1][j + 2] = 4; } }
    if (i + 1 < m && j < n) { const c = d + simCost(p[i] + p[i + 1], w[j]) + 0.2; if (c < D[i + 2][j + 1]) { D[i + 2][j + 1] = c; B[i + 2][j + 1] = 5; } }
  }
  const res = new Array(m).fill(null);
  let i = m, j = n;
  while (i > 0 || j > 0) {
    const b = B[i][j];
    if (b === 1) { res[i - 1] = { w: [j - 1] }; i--; j--; }
    else if (b === 2) i--;
    else if (b === 3) j--;
    else if (b === 4) { res[i - 1] = { w: [j - 2, j - 1] }; i--; j -= 2; }
    else if (b === 5) { res[i - 2] = { w: [j - 1], join: true }; res[i - 1] = { joined: true }; i -= 2; j--; }
    else break;
  }
  return res;
}
/** For each primary token, its counterpart in the witness (see alignGap), or null. */
function alignTokens(P, W) {
  const gram = (a, i) => a[i] + ' ' + a[i + 1] + ' ' + a[i + 2];
  const cnt = (a) => { const m = new Map(); for (let i = 0; i + 2 < a.length; i++) { const g = gram(a, i); m.set(g, m.has(g) ? -1 : i); } return m; };
  const mp = cnt(P), mw = cnt(W);
  const pairs = [];
  for (const [g, i] of mp) { if (i < 0) continue; const j = mw.get(g); if (j != null && j >= 0) pairs.push({ i, j }); }
  pairs.sort((a, b) => a.i - b.i);
  const chain = lis(pairs);
  const map = new Array(P.length).fill(null);
  let pi = 0, pj = 0; // next unaligned positions
  for (const { i, j } of chain) {
    if (i < pi || j < pj) continue;
    const gp = i - pi, gw = j - pj;
    if (gp > 0 && gw > 0 && gp <= 60 && gw <= 80) {
      const r = alignGap(P.slice(pi, i), W.slice(pj, j));
      r.forEach((x, k) => { if (x) map[pi + k] = x.w ? { ...x, w: x.w.map((q) => q + pj) } : x; });
    }
    for (let k = 0; k < 3; k++) map[i + k] = { w: [j + k] };
    pi = i + 3; pj = j + 3;
  }
  return map;
}
// real words that are common misreadings of other real words (taken from a single other copy)
const CONFUSABLE = new Set(['hut:but', 'he:be', 'be:he', 'lie:he', 'arc:are', 'bad:had', 'had:bad', 'hare:have', 'tho:the', 'ho:he', 'bo:be', 'sec:see', 'wo:we', 'hy:by', 'ail:all', 'bis:his', 'ot:of', 'ou:on', 'iu:in', 'aud:and', 'lier:her', 'bim:him', 'tbe:the', 'oue:one', 'liis:his', 'fiom:from', 'tlie:the', 'if:it', 'it:if', 'of:or', 'or:of', 'on:or', 'or:on', 'mau:man', 'than:then', 'then:than', 'yon:you', 'not:nor', 'nor:not', 'is:in', 'in:is', 'way:may', 'may:way', 'bear:hear', 'hear:bear', 'live:lire', 'life:lite', 'eve:eye', 'eye:eve', 'hath:bath', 'tins:this', 'will:wilt', 'wilt:will', 'm:in', 'tbat:that', 'aud:and', 'die:he', 'lie:be', 'be:lie', 'me:mo', 'our:onr', 'its:it', 'it:its', 'thy:thy']);
const isWordTok = (w) => /[A-Za-z]/.test(w);
const knownTok = (w) => (w.length === 1 ? /^[aio]$/i.test(w) : vcount(w) >= 2);
/**
 * Correct the words of `paras` (array of { text }) from witnesses: `same` (other copies of the same
 * printing) and `other` (another edition of the same text, used only to choose among readings).
 * Also mends a stop the scan misread as a letter or figure ("imposture 1—I know", "end I Whatever")
 * where the other copies read a stop there.
 */
function crossCheck(paras, { same = [], other = [], label = '' } = {}) {
  const toks = [];
  paras.forEach((p, pi) => { for (const m of p.text.matchAll(TOKEN_RE)) toks.push({ pi, s: m.index, e: m.index + m[0].length, w: m[0] }); });
  const P = toks.map((t) => lowTok(t.w));
  const wit = [...same.map((id) => ({ id, same: true })), ...other.map((id) => ({ id, same: false }))].map((x) => {
    const W = witnessTokens(x.id);
    const map = alignTokens(P, W.low);
    console.log(`  ${label}aligned with ${[x.id].flat().join('+')}: ${(100 * map.filter(Boolean).length / P.length).toFixed(1)}% of words`);
    return { ...x, W, map };
  });
  const recase = (orig, rep) => (/^[A-Z][A-Z]+$/.test(orig) && rep.length > 1 ? rep.toUpperCase() : /^[A-Z]/.test(orig) ? rep[0].toUpperCase() + rep.slice(1) : rep.toLowerCase() === rep ? rep : rep.toLowerCase());
  const stats = { unknown: 0, filled: 0, split: 0, joined: 0, voted: 0, stops: 0 };
  const edits = new Map(); // token index → { rep, join }
  for (let i = 0; i < toks.length; i++) {
    const p = toks[i].w;
    if (!isWordTok(p) && !/^[01]$/.test(p)) continue;
    const pl = P[i];
    const reads = [];
    for (const x of wit) {
      const m = x.map[i];
      if (!m || m.joined) continue;
      const r = m.w.map((q) => x.W.raw[q]).join(' ');
      reads.push({ r, low: lowTok(r), same: x.same, two: m.w.length === 2, join: !!m.join });
    }
    if (process.env.DEBUG_WORD === pl) console.log("    debug", pl, JSON.stringify(reads), wit.map((x) => { const m = x.map[i]; return m?.w ? x.W.text.slice(x.W.pos[m.w[0]] - 60, x.W.pos[m.w[0]] + 40).replace(/\s+/g, " ") : null; }));
    if (!reads.length) continue;
    const canJoin = toks[i + 1] && toks[i + 1].pi === toks[i].pi && !/\d/.test(pl + P[i + 1]) && !/^[ivxlc]+$/.test(pl) && !/^[ivxlc]+$/.test(P[i + 1]) && (!knownTok(pl) || !knownTok(P[i + 1]));
    if (!knownTok(pl) || (canJoin && reads.some((x) => x.join))) {
      stats.unknown++;
      // the readings that are words, weighted: the same printing 1, another edition ½
      const score = new Map();
      for (const x of reads) {
        const ok = x.two ? x.r.split(' ').every((w) => w.length >= 2 && knownTok(w.toLowerCase())) && x.low.replace(' ', '') !== pl : knownTok(x.low);
        if (!ok || /\d/.test(x.r)) continue;
        if (x.join && !canJoin) continue;
        const pw = x.join ? pl + P[i + 1] : pl;
        const d = editDistance(pw.replace(/\s/g, ''), x.low.replace(/\s/g, ''));
        if (x.join && (d > (pw.length >= 8 ? 2 : 1) || x.low === pl || x.low === P[i + 1])) continue;
        const near = pw.length <= 2 ? d <= 1 : d <= Math.max(2, Math.ceil(pw.length / 2)) || /[^a-z']/.test(pw);
        if (!near) continue;
        if (!x.same && d > Math.max(1, Math.floor(pw.length / 3)) && !/[^a-z']/.test(pw)) continue;
        const key = x.low + (x.join ? '\u0001' : '');
        score.set(key, (score.get(key) || 0) + (x.same ? 1 : 0.5));
      }
      // no reading is a word (a Latin quotation, a name): the reading the other copies agree on
      if (!score.size && !/^[A-Z]/.test(p)) {
        const agree = new Map();
        for (const x of reads) if (!x.two && !x.join && /^[a-z]+$/.test(x.low) && x.low !== pl && editDistance(pl, x.low) <= Math.max(1, Math.floor(pl.length / 3))) agree.set(x.low, (agree.get(x.low) || 0) + (x.same ? 1 : 0.5));
        const best = [...agree].sort((a, b) => b[1] - a[1])[0];
        if (best && best[1] >= 1.5) score.set(best[0], best[1]);
      }
      const ranked = [...score].sort((a, b) => b[1] - a[1]);
      if (ranked.length && (!ranked[1] || ranked[0][1] > ranked[1][1])) {
        const key = ranked[0][0], join = key.endsWith('\u0001'), best = key.replace('\u0001', '');
        const orig = reads.find((x) => x.low === best && x.join === join).r;
        edits.set(i, { rep: /^\d$/.test(p) ? orig.toUpperCase() : recase(p, orig), join });
        if (join) stats.joined++; else if (orig.includes(' ')) stats.split++; else stats.filled++;
      }
      continue;
    }
    // a real word: replaced only when the other copies agree on another word close to it
    const sameReads = reads.filter((x) => x.same && !x.two && !x.join);
    const otherReads = reads.filter((x) => !x.same && !x.two && !x.join);
    const votes = new Map([[pl, 1]]);
    for (const x of sameReads) votes.set(x.low, (votes.get(x.low) || 0) + 1);
    for (const x of otherReads) votes.set(x.low, (votes.get(x.low) || 0) + 0.5);
    const ranked = [...votes].sort((a, b) => b[1] - a[1]);
    const [best, n] = ranked[0];
    if (best === pl || !knownTok(best) || n < 1.5 || (ranked[1] && ranked[1][1] >= n)) continue;
    if (editDistance(pl, best) > (pl.length <= 3 ? 1 : 2)) continue;
    const sameFor = sameReads.filter((x) => x.low === best).length;
    if (sameFor < 1 || (sameFor < 2 && !CONFUSABLE.has(`${pl}:${best}`))) continue;
    edits.set(i, { rep: recase(p, reads.find((x) => x.low === best).r) });
    stats.voted++;
  }
  // stops misread as a letter or figure: "1", "I", "l", "j", "%" … standing between two words where
  // the other copies have a stop and no word
  const stopEdits = []; // { pi, s, e, rep }
  const sepAfter = (x, j) => (j + 1 < x.W.pos.length ? x.W.text.slice(x.W.end[j], x.W.pos[j + 1]) : '');
  for (const [pi, p] of paras.entries()) {
    for (const m of p.text.matchAll(/(?<=[a-z,])(\s?)([1Il%\\$j}V\]]|1\s?-)(?=\s*(?:[—"”]|\s[A-Za-z"“]|$))/g)) {
      if (m[2] === 'V' && !/^\s*(?:["”]|$|\s[A-Z“"])/.test(p.text.slice(m.index + m[0].length))) continue;
      if (m[2] === 'I' && !/^\s[A-Z]/.test(p.text.slice(m.index + m[0].length, m.index + m[0].length + 2))) continue;
      // the words before and after, in the token list
      const at = toks.findIndex((t) => t.pi === pi && t.s >= m.index + m[1].length);
      const ia = at - 1;
      const ib = toks[at] && toks[at].s === m.index + m[1].length && /^[1IljV]$/.test(toks[at].w) ? at + 1 : at;
      if (ia < 0 || !toks[ib] || toks[ia].pi !== pi) continue;
      const votes = new Map();
      for (const x of wit) {
        const a = x.map[ia], b = x.map[ib];
        if (!a?.w || !b?.w) continue;
        const ja = a.w[a.w.length - 1], jb = b.w[0];
        if (jb !== ja + 1) continue; // the other copy has a word there
        const sep = sepAfter(x, ja).replace(/\s+/g, '');
        const stop = /\?/.test(sep) ? '?' : /!/.test(sep) ? '!' : /;/.test(sep) ? ';' : /:/.test(sep) ? ':' : null;
        if (stop) votes.set(stop, (votes.get(stop) || 0) + (x.same ? 1 : 0.5));
      }
      const ranked = [...votes].sort((a, b) => b[1] - a[1]);
      if (!ranked.length || ranked[0][1] < 1 || (ranked[1] && ranked[1][1] >= ranked[0][1])) continue;
      stopEdits.push({ pi, s: m.index, e: m.index + m[0].length, rep: ranked[0][0], tok: /^[1IljV]/.test(m[2]) ? ib - 1 : -1 });
    }
  }
  for (const x of stopEdits) if (x.tok >= 0) edits.delete(x.tok);
  stats.stops = stopEdits.length;
  // apply, from the end of each paragraph
  const byPara = new Map();
  const add = (pi, e) => (byPara.get(pi) || byPara.set(pi, []).get(pi)).push(e);
  for (const [i, ed] of edits) {
    const t = toks[i];
    if (ed.join) {
      const u = toks[i + 1];
      if (!u || u.pi !== t.pi || !/^[\s\-¬]*$/.test(paras[t.pi].text.slice(t.e, u.s))) continue;
      add(t.pi, { s: t.s, e: u.e, rep: ed.rep });
    } else add(t.pi, { s: t.s, e: t.e, rep: ed.rep });
  }
  for (const x of stopEdits) add(x.pi, x);
  for (const [pi, list] of byPara) {
    let s = paras[pi].text, lastS = Infinity;
    for (const t of list.sort((a, b) => b.s - a.s)) { if (t.e > lastS) continue; s = s.slice(0, t.s) + t.rep + s.slice(t.e); lastS = t.s; }
    paras[pi].text = s;
  }
  if (process.env.SHOW_FILLS) for (const [i, ed] of edits) console.log(`    ${toks[i].w}${ed.join ? ' ' + toks[i + 1]?.w : ''} → ${ed.rep}`);
  console.log(`  ${label}cross-check: ${stats.unknown} unknown words, ${stats.filled} filled, ${stats.split} split in two, ${stats.joined} joined, ${stats.voted} real words outvoted, ${stats.stops} stops mended`);
}

// ═════════════════════════════ scans: clean-ups ═════════════════════════════
/** Character-level clean-up of one OCR paragraph (before the cross-check). */
function ocrClean(t) {
  return t
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ')
    .replace(/v\//g, 'w').replace(/V\//g, 'W').replace(/\bv[\/,.](?=(?:ith|hich|orld|ould|hat|ill|ere|as|ay|ays|hen|here|ho|hom|hose|ord|ords|ork|orks|ell|isdom|ithout|ithin|ise|ar|ars|ant|ants|e)\b)/g, 'w').replace(/\bV[\/,.](?=[a-z])/g, 'W') // "w" read as "v/" 
    .replace(/(^|\n)\s*(?:u|11|K|«|\*'|'\*|\*\*|“\*)\s+(?=[A-Z])/g, '$1"') // an opening quote misread at the start of a line of verse
    .replace(/(^|\s)(?:\*\*|'\*|\*'|"\*|\*")\s?(?=[A-Za-z])/g, '$1"')
    .replace(/(?<=\s)\/(?=\s+[a-z]{2,})/g, 'I') // italic I read as "/"
    .replace(/^\/(?=\s+[a-z]{2,})/, 'I')
    .replace(/\s+([,;:!?.])(?=\s|$|["”’'])/g, '$1') // space before punctuation
    .replace(/\s+([;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/(\w)\s?[*†‡§¶]+(?=[\s,.;:!?)”"’—]|$)/g, '$1') // note marks
    .replace(/([.,;:!?”"’)])\s?[*†‡§¶]+(?=\s|$)/g, '$1')
    .replace(/(^|\s)[*†‡§¶■•♦]+(?=\s|$)/g, '$1')
    .replace(/[■•♦^|]/g, '')
    .trim();
}
/** Stops the cross-check could not settle, and stray signs. */
function stopFallback(t) {
  return t
    .replace(/(?<=[a-z])\s?[1%\\](?=\s*[—"”]|\s+["“]?[A-Z]|\s*$)/g, '?')
    .replace(/(?<=[a-z])\s+V(?=\s*["”]|\s*$)/g, '?')
    .replace(/(^|[\s“"‘(—])0(?=\s+[A-Z])/g, '$1O')
    .replace(/(?<=[a-z])\s[%\\$}](?=\s+[a-z])/g, ';')
    .replace(/\{(?=[A-Za-z])/g, '(').replace(/(?<=[a-z])\}(?=[\s,.;:])/g, ')')
    .replace(/[<>#{}\\|^~_=+@]/g, '').replace(/%(?!\d)/g, '')
    .replace(/[£¥©®¢§]/g, ' ').replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1');
}
/** Curl straight quotes: attached to the word before → closing, to the word after → opening, free →
 *  alternating within the paragraph. */
function smartQuotes(text) {
  let open = false;
  text = text.replace(/(^|[\s\S])"(?=([\s\S]?))/g, (m, before, after) => {
    const sb = !before || /[\s(\[—–-]/.test(before), sa = !after || /\s/.test(after);
    let q;
    if (!sb) q = '”';
    else if (!sa) q = '“';
    else q = open ? '”' : '“';
    open = q === '“';
    return before + q;
  }).replace(/“\s+/g, '“').replace(/\s+”/g, '”');
  return text
    .replace(/(?<=[A-Za-z])'(?=[A-Za-z])/g, '’')
    .replace(/(^|[\s(\[—“])'\s?(?=[A-Za-z])/g, '$1‘')
    .replace(/'/g, '’').replace(/‘\s+/g, '‘')
    .replace(/,,/g, ',').replace(/\s*—\s*/g, '—').replace(/(\w)—(?=\s)/g, '$1—');
}
const OCR_SUBS = [['tv', 'w'], ['iv', 'w'], ['vv', 'w'], ['Av', 'w'], ['AV', 'W'], ['li', 'h'], ['ii', 'u'], ['ii', 'n'], ['rn', 'm'], ['m', 'rn'], ['c', 'e'], ['e', 'c'], ['o', 'e'], ['e', 'o'], ['a', 'o'], ['o', 'a'], ['h', 'b'], ['b', 'h'], ['u', 'n'], ['n', 'u'], ['i', 'l'], ['l', 'i'], ['f', 's'], ['s', 'f'], ['1', 'l'], ['1', 'i'], ['l', 't'], ['t', 'l'], ['0', 'o'], ['y', 'v'], ['v', 'y'], ['cl', 'd'], ['ri', 'n'], ['in', 'm'], ['k', 'h'], ['lc', 'k'], ['ni', 'm'], ['fi', 'h'], ['j', 'g'], ['g', 'q'], ['I', 'l'], ['3', 's'], ['5', 's'], ['tl', 'd'], ['E', 'R'], ['C', 'G'], ['G', 'C'], ['B', 'R'], ['K', 'R'], ['h', 'li'], ['z', 'u'], ['zi', 'u'], ['?i', 'n'], ['?', ''], ['%', ''], ['^', ''], ['(', 'c'], ['t', 'f'], ['f', 't'], ['r', 't'], ['t', 'r'], ['n', 'h'], ['h', 'n'], ['A', 'w'], ['a', 'u'],
  // italic letters as this scan reads them: "wn" as "Ti", "w" as "A", "N" as "JV", "h"/"n" as "/i", "n" as "7i", "m" as "7?i"
  ['ATi', 'wn'], ['Ti', 'wn'], ['AT', 'wr'], ['JV', 'N'], ['/i', 'n'], ['/i', 'h'], ['r/', 'w'], ['/', 'f'], ['/', 'l'], ['7i', 'n'], ['7?i', 'm'], ['ii)', 'n'], [')', ''], ['))', 'p'], [')', 'p'], ['(i', 'd'], ['(t', 'o'], ['D', 'll'], ['U', 'll'], ['L', 'l'], ['/ie', 'he'], ['T', 't'], ['O', 'o'], ['S', 's'], ['V', 'v'], ['W', 'w'], ['(', ''], ['1', 'I'], ['J', 'I'], ['ie', 'he'], ['b', 'o'], ['7', 'n'], ['Q', 'G'], ['4', 'A'], ['vAi', 'wh'], ['f)', 'p']];
/** An unknown word that one or two common OCR confusions turn into a clearly commoner word. */
function ocrRepairWords(book) {
  let fixed = 0;
  const step = (w) => {
    const out = new Set();
    for (const [a, b] of OCR_SUBS) { let i = w.indexOf(a); while (i >= 0) { out.add(w.slice(0, i) + b + w.slice(i + a.length)); i = w.indexOf(a, i + 1); } }
    return out;
  };
  const fix = (w) => {
    if (vcount(w) >= 2 && /^[A-Za-z']+$/.test(w) || /^[A-Z]{2,}$/.test(w) || w.length < 3) return w;
    const cands = new Map();
    const one = step(w);
    const consider = (c, pen) => { const l = c.toLowerCase(); if (/^[a-z']+$/.test(l) && vcount(l) >= 10) cands.set(l, Math.max(cands.get(l) || 0, vcount(l) / pen)); };
    for (const c of one) consider(c, 1);
    if (!cands.size && w.length >= 4) for (const c of one) for (const d of step(c)) consider(d, 4);
    const ranked = [...cands].sort((x, y) => y[1] - x[1]);
    if (!ranked.length || (ranked[1] && ranked[1][1] * 3 > ranked[0][1])) return w;
    fixed++;
    const r = ranked[0][0];
    if (process.env.SHOW_FILLS) console.log(`    repair ${w} → ${r}`);
    return /^[A-Z]/.test(w) && !/^[A-Z][a-z]*[A-Z]/.test(w.replace(/^JV/, 'N')) ? r[0].toUpperCase() + r.slice(1) : /^(JV|[A-Z])/.test(w) ? r[0].toUpperCase() + r.slice(1) : r;
  };
  mapBlocks(book, (x) => withText(x, textOf(x).replace(/[A-Za-z0-9?%^()\/\]]*[A-Za-z][A-Za-z0-9?%^()\/\]]*/g, (w) => {
    const core = w.replace(/^[(\[]+|[)\]]+$/g, '').replace(/^[?%^]+|[?%^]+$/g, '');
    if (!core || /^[A-Z][a-z]+$/.test(core) && vcount(core) === 0) return w; // a name
    if (/^\d+$/.test(core) || /^[ivxlcIVXLC]+$/.test(core)) return w;
    // only shapes the other copies could not mend (every copy misreads the same italic letters):
    // a sign or figure inside the word, or a capital after a small letter
    if (!/[^A-Za-z']|[a-z][A-Z]|[A-Z]{2}[a-z]|^JV/.test(core) || /^\d+(st|nd|rd|th|d)$/.test(core)) return w;
    const f = fix(core);
    return f === core ? w : w.replace(core, f);
  })));
  console.log(`  ocr repair: ${fixed} words`);
}

// ═════════════════════════════ scans: the sermons ═════════════════════════════
/** "Jer. xxxi. 18, 19, 20." → { book, chapter, verses: [18,19,20] } */
function parseCite(ref) {
  const m = /^\W{0,2}(?:([123])\.?\s*|(I)\s+)?([A-Za-z]+)[.,]?\s*([A-Za-z]{1,8}|\d+)[.,]?\s*(\d+(?:\s*(?:[,–-]|and)\s*\d+)*)/.exec(ref.trim().replace(/\s+/g, ' '));
  if (!m) return null;
  m.splice(1, 2, m[1] || (m[2] ? '1' : undefined));
  let code = BOOK_ABBR[m[2].toLowerCase()];
  if (!code) return null;
  const n = m[1];
  if (code === 'JHN' && n) code = `${n}JN`;
  else if (code.length === 2) { if (!n) return null; code = n + code; }
  const chapter = /^\d+$/.test(m[3]) ? +m[3] : ocrRoman(m[3]);
  if (!chapter) return null;
  const verses = [];
  for (const part of m[4].split(/\s*(?:,|and)\s*/)) {
    const r = /^(\d+)\s*[–-]\s*(\d+)$/.exec(part);
    if (r) for (let v = +r[1]; v <= +r[2] && v - +r[1] < 30; v++) verses.push(v); else if (/^\d+$/.test(part)) verses.push(+part);
  }
  if (!verses.length) return null;
  return { book: code, chapter, verses };
}
/** A chapter number in roman figures as the scan may read it: "m", "hi", "in" for iii, "xn" for
 *  xii, "vm" for viii, "Lin" for liii, "IL" for ii. */
function ocrRoman(t) {
  const tries = [t.toLowerCase(), t.toLowerCase().replace(/hi|in|m/g, 'iii').replace(/n|u/g, 'ii'), t.toLowerCase().replace(/l(?=[il]*$)/g, 'i'), t.toLowerCase().replace(/hi|in|m/g, 'iii').replace(/n|u/g, 'ii').replace(/l(?=[il]*$)/g, 'i')];
  for (const x of tries) if (/^[ivxlc]+$/.test(x) && ROMAN_RE.test(x.toUpperCase())) return fromRoman(x);
  return 0;
}
function citeLabel(c) {
  const v = c.verses;
  const contiguous = v.every((x, i) => i === 0 || x === v[i - 1] + 1);
  return `${kjvName(c.book).replace(/^Psalms$/, 'Psalm')} ${c.chapter}:${v.length === 1 ? v[0] : contiguous ? `${v[0]}–${v[v.length - 1]}` : v.join(', ')}`;
}
/** A sermon's text, "Luke xvi. 27—31.—Then he said, …", as a {t:'sig'} block. */
function sermonSig(text, rep) {
  const t0 = text.replace(/\s+/g, ' ').trim().replace(/(\d)\s*[—–-]\s*(\d)/g, '$1-$2').replace(/^(\w+)\.\s+(?=[ivxlc]+\.)/i, '$1. ');
  const m = /^(.{3,40}?\d[\d,\s–-]*(?:and\s+\d+)?)\.?\s*(?:[—–-]+\s*|(?=[A-Z/]))(.+)$/s.exec(t0);
  if (!m) { rep.push(`text not parsed: ${text.slice(0, 80)}`); return { t: 'sig', text }; }
  const cite = parseCite(m[1]);
  let quote = m[2].replace(/[“”"]/g, '').replace(/[.,;:\s]+$/, '').replace(/^0\b/, 'O').replace(/,?\s*(?:&c|and)\.?$/, '').trim();
  if (!cite || !kjvName(cite.book)) { rep.push(`reference not understood: ${m[1]}`); return { t: 'sig', text: `“${quote}.” — ${m[1].trim()}` }; }
  // contiguous verses: the KJV words, when the printed text is the KJV's
  const v = cite.verses;
  let k = kjvQuote(quote, { book: cite.book, chapter: cite.chapter, verse: v[0], endVerse: v[v.length - 1] });
  if (!k && v.length > 1 && !v.every((x, i) => i === 0 || x === v[i - 1] + 1)) {
    // "27, 29" for "27, 28": the verses from the first, as many as were cited
    for (const last of [v[0] + v.length - 1, v[v.length - 1]]) {
      const kk = kjvQuote(quote, { book: cite.book, chapter: cite.chapter, verse: v[0], endVerse: last });
      if (kk) { k = kk; cite.verses = Array.from({ length: last - v[0] + 1 }, (_, i) => v[0] + i); break; }
    }
  }
  if (!k) {
    // a misread chapter number: the one chapter of the book whose verses match
    const hits = [];
    for (let c = 1; c <= kjv(cite.book).chapters.length; c++) {
      if (c === cite.chapter) continue;
      const kk = kjvQuote(quote, { book: cite.book, chapter: c, verse: v[0], endVerse: v[v.length - 1] });
      if (kk) hits.push([c, kk]);
    }
    if (hits.length === 1) { rep.push(`chapter read as ${cite.chapter}, set to ${hits[0][0]} (${kjvName(cite.book)})`); cite.chapter = hits[0][0]; k = hits[0][1]; }
  }
  if (k) quote = k.replace(/^\((.*)\)$/, '$1').replace(/^\(([^()]*)$/, '$1').replace(/\.\)$/, '');
  else rep.push(`text kept as printed (${citeLabel(cite)}): ${quote.slice(0, 70)}`);
  const end = /[?!]$/.test(quote) ? '' : '.';
  return { t: 'sig', text: `“${quote}${end}” — ${citeLabel(cite)}` };
}
const REF_START = /^\W{0,2}(?:[123I]\.?\s*)?[A-Za-z]{2,12}[.,]?\s*[A-Za-z]{1,8}[.,]?\s*\d[\d,\s\-–]*(?:and\s*\d+)?[.,]?-?\s*(?:[—–-]|(?=[A-Z/“"]))/;
const lowerShare = (t) => { const L = t.replace(/[^A-Za-z]/g, ''); return L.length ? t.replace(/[^a-z]/g, '').length / L.length : 0; };
/** A footnote as a block after its paragraph: verse kept line by line; one that is only Scripture
 *  references is dropped. */
function noteBlock(n) {
  const strip = (t) => t.replace(/^\s*(?:[*†‡§|•♦►X%]+|[tf](?=\s|[A-Z]))\s*/, '');
  if (n.verse) {
    const ls = n.text.split('\n').map((l, i) => (i === 0 ? strip(l) : l).trim()).filter(Boolean);
    return { t: 'v', text: ls.join('\n') };
  }
  const t = strip(n.text);
  const rest = t.replace(/\b(?:[1-3I]\s?)?[A-Z][a-z]{0,8}[.,]?\s+(?:[ivxlcIl]+|\d+)[.,]+\s*[\d,;\s\-—–&]*/g, '').replace(/\b(?:ver|verse|chap|ch|comp|see|and)\.?\b/gi, '').replace(/[^A-Za-z]/g, '');
  if (rest.length < 20) return null;
  return { t: 'q', text: t };
}

/**
 * One printed volume of Sermons on Important Subjects.
 *   ia        the scan read for the text (its _djvu.xml)
 *   same      other scans of the same plates (cross-check)
 *   other     scans of the 1864 edition (each an array of volume ids, read as one text)
 *   first     the number of the volume's first sermon; titles: the sermons' titles in order
 *   front     [{ title, from: re, to: re }] front matter kept as chapters (paragraph regexes)
 *   start     a regex for the paragraph after which the sermons begin (the half-title)
 */
function buildScan(spec) {
  const paras = scanParas(spec.ia, { from: spec.fromPage || 0, versePages: spec.versePages || [] });
  const items = paras.map((p) => ({ ...p, text: ocrClean(p.kind === 'v' || p.kind === 'n' && p.verse ? p.lines.join('\n') : joinLines(p.lines)) }));
  // the text and the footnotes separately (a note set after a paragraph that runs on to the next page
  // is out of the order of the other copies)
  crossCheck(items.filter((x) => x.kind !== 'n'), { same: spec.same, other: spec.other || [], label: 'text: ' });
  crossCheck(items.filter((x) => x.kind === 'n'), { same: spec.same, other: spec.other || [], label: 'notes: ' });
  for (const x of items) { x.text = smartQuotes(stopFallback(x.text)); for (const [re, r] of spec.pre || []) x.text = x.text.replace(re, r); }
  const rep = [];
  const chapters = [];
  const blocksOf = (list) => {
    const out = [];
    for (const x of list) {
      if (!x.text.trim()) continue;
      if (x.kind === 'n') { const b = noteBlock(x); if (b) out.push(b); continue; }
      if (x.kind === 'v') { out.push({ t: 'v', text: x.text.split('\n').map((l) => l.trim()).filter(Boolean).join('\n') }); continue; }
      if (x.centred && x.text.length < 60 && lowerShare(x.text) < 0.3) { out.push({ t: 'h', text: titleCase(x.text) }); continue; }
      out.push(x.small && x.text.length > 80 ? { t: 'q', text: x.text } : x.text);
    }
    return out;
  };
  // front matter
  let pos = 0;
  for (const f of spec.front || []) {
    const a = items.findIndex((x, i) => i >= pos && f.from.test(x.text));
    if (a < 0) throw new Error(`${spec.id}: front "${f.title}" not found`);
    const b = items.findIndex((x, i) => i > a && f.to.test(x.text));
    if (b < 0) throw new Error(`${spec.id}: end of "${f.title}" not found`);
    const list = items.slice(a + (f.skip ?? 1), b);
    let blocks = blocksOf(list);
    if (f.fix) blocks = f.fix(blocks);
    chapters.push({ title: f.title, blocks, chunk: f.chunk, keepLatin: f.keepLatin });
    pos = b;
  }
  // the sermons
  const s0 = items.findIndex((x, i) => i >= pos && x.page >= spec.startPage);
  if (s0 < 0) throw new Error(`${spec.id}: start not found`);
  const heads = [];
  for (let i = s0; i < items.length; i++) if (items[i].kind === 'p' && /^S[EI][RE]MON[S.,]?\s+[IVXLCl1Tn][IVXLCl1Tn ]*\S?\s*[.,*]?$/.test(items[i].text.trim()) && items[i].text.length < 24) heads.push(i);
  if (heads.length !== spec.titles.length) {
    console.warn(`  ! ${heads.length} sermon headings found, ${spec.titles.length} expected`);
    for (const h of heads) console.warn(`    ${items[h].text}`);
    throw new Error(`${spec.id}: sermon headings`);
  }
  heads.forEach((h, k) => {
    const end = k + 1 < heads.length ? heads[k + 1] : items.findIndex((x, i) => i > h && spec.end.test(x.text));
    let list = items.slice(h + 1, end > 0 ? end : items.length);
    // the title lines (in capitals), then the text
    while (list.length && list[0].kind === 'p' && lowerShare(list[0].text) < 0.25 && !REF_START.test(list[0].text)) list.shift();
    const sigs = [];
    if (list.length && REF_START.test(list[0].text)) {
      let t = list.shift().text;
      // a text that runs on into a second line set as its own paragraph
      while (list.length && !/[.?!]["”’]?\s*—?$/.test(t.trim()) && list[0].text.length < 120 && /^[a-z]/.test(list[0].text) && !/^(with|and)$/i.test(list[0].text.trim())) t += ' ' + list.shift().text;
      sigs.push(sermonSig(t.replace(/\s*—\s*$/, ''), rep));
      // a second text: "with" / "Chap. xxxiv. 6, 7.—…"
      if (list.length > 1 && /^(with|and)\.?$/i.test(list[0].text.trim()) && /^(Chap|Ver)/.test(list[1].text)) {
        list.shift();
        const book = /^\W{0,2}((?:[123]\.?\s*)?[A-Za-z]+)/.exec(t)[1];
        sigs.push(sermonSig(list.shift().text.replace(/^Chap[.,]?/, book + '.'), rep));
      }
    } else rep.push(`no text found for sermon ${roman(spec.first + k)}`);
    const n = spec.first + k;
    chapters.push({ title: `Sermon ${roman(n)}. ${spec.titles[k]}`, blocks: [...sigs, ...blocksOf(list)] });
  });
  // back matter
  for (const f of spec.back || []) {
    const a = items.findIndex((x, i) => i > heads[heads.length - 1] && f.from.test(x.text));
    let b = items.findIndex((x, i) => i > a && (f.to ? f.to.test(x.text) : x.page > f.toPage));
    if (b < 0 && !f.to) b = items.length;
    if (a < 0 || b < 0) throw new Error(`${spec.id}: back matter "${f.title}" not found`);
    let blocks = blocksOf(items.slice(a + (f.skip ?? 1), b));
    if (f.fix) blocks = f.fix(blocks);
    chapters.push({ title: f.title, blocks });
  }
  const book = { ...spec, chapters };
  dropLatin(book);
  tidyScanBook(book);
  if (spec.fix) spec.fix(book);
  if (!process.env.NO_GREEK) greekRuns(book);
  for (const r of rep) console.log(`  · ${r}`);
  return book;
}
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'unto', 'upon', 'with']);
function titleCase(s) {
  return s.toLowerCase().replace(/[a-z][a-z’']*/g, (w, off) => (off > 0 && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1))).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)\b/g, (m) => m.toUpperCase());
}
const LATIN_WORDS = new Set('et est non quod qui quae quam nec neque neq ut ad cum sed atq atque ille hoc hanc haec esse omnia tam enim ab ex vel ac sunt deorum deus dei nos vos nobis vobis mihi tibi sibi eius ejus ego tu quo qua quis quid etiam jam nunc ubi ibi inter sine super sub pro autem igitur ergo modo tamen tantum totus omnes omnium urbem terra coelo caelo atq simul quoq quoque deum dicit'.split(' '));
/** Long quotations in Latin (classical authors cited in footnotes and in the text) whose OCR cannot be
 *  checked against a dictionary: dropped, and the number reported. Short ones are kept. */
function dropLatin(b) {
  let n = 0, words = 0;
  for (const c of b.chapters) {
    if (c.keepLatin) continue;
    c.blocks = c.blocks.filter((x) => {
      if (x.t === 'sig' || x.t === 'h') return true;
      const ws = (textOf(x).match(/[A-Za-z]+/g) || []).map((w) => w.toLowerCase());
      if (ws.length < 10) return true;
      const lat = ws.filter((w) => LATIN_WORDS.has(w)).length / ws.length;
      const eng = ws.filter((w) => vcount(w) >= 2 && !LATIN_WORDS.has(w)).length / ws.length;
      const drop = lat >= 0.1 && eng < 0.6;
      if (drop) { n++; words += ws.length; if (process.env.SHOW_DROPS) console.log(`    latin dropped (${c.title.slice(0, 20)}): ${textOf(x).slice(0, 90)}`); }
      return !drop;
    });
  }
  console.log(`  Latin quotations dropped: ${n} (${words} words)`);
}
const RUN_FIRST = new Set('of the and as if with for may all be by at our his their that this not he she they them you your my me without from which when then than so but was were will shall can into upon unto'.split(' '));
const RUN_LAST = new Set('of the to in with for we all up be it by on at our his their that this not he she they them you your my me being from which when then than so but was were will shall can into upon unto'.split(' '));
/** Clean-ups after the cross-check, over the whole book. */
function tidyScanBook(b) {
  // a sign read inside a word ("of*so", "w«y", "find»more"): a space, a letter or nothing
  replaceAll(b, [[/\b([A-Za-z]+)[*»«]([A-Za-z]+)\b/g, (m, a, c) => {
    let best = null, bestN = 4;
    for (const L of 'abcdefghijklmnopqrstuvwxyz') { const n = vcount(a + L + c); if (n > bestN) { best = a + L + c; bestN = n; } }
    if (vcount(a + c) > bestN) best = a + c;
    if (!best && vcount(a) >= 2 && vcount(c) >= 2) best = `${a} ${c}`;
    return best || m;
  }],
  // signature marks run into the text ("re-voL. II. 27 ceive", "Con-voL. III. 39 science")
  [/(\w)-?\s?v[oO][lL]\.\s*[IVXLivxlnm1»]+[.»]?\s*\d+\*?\s+(\w)/g, '$1$2'],
  [/\s*VOL\.\s*[IVXLivxlnm1»]+[.»]?\s*\d[\d.]*\*?(?=\s|$)/g, ''],
  [/\b([A-Za-z]+)[«»]\s+([a-z]+)\b/g, (m, a, c) => (vcount(a + c) >= 2 ? a + c : m)],
  [/\b(\d+)lh\b/g, '$1th'], [/\s?\$(?=[\s,.;:]|$)/g, ''], [/^\$\s*/, ''], [/\$(?=[a-z])/g, '']]);
  ocrRepairWords(b);
  // words run together ("keepingtheir", "andmade"): two common words
  let split = 0;
  replaceAll(b, [[/\b[a-z]{6,}\b/g, (w) => {
    if (vcount(w) >= 2) return w;
    let best = null, bestN = 0;
    // one of the two is a small common word: "keepingtheir", "ofwrath", "mayeasily"
    for (let k = 2; k <= w.length - 2; k++) {
      const a = w.slice(0, k), c = w.slice(k);
      const ok = RUN_FIRST.has(a) && c.length >= 3 && vcount(c) >= 5 || RUN_LAST.has(c) && a.length >= 3 && vcount(a) >= 5;
      const n = Math.min(vcount(a), vcount(c));
      if (ok && n > bestN) { best = `${a} ${c}`; bestN = n; }
    }
    if (best) { split++; if (process.env.SHOW_SPLITS) console.log(`    split ${w} → ${best}`); }
    return best || w;
  }]]);
  console.log(`  run-together words split: ${split}`);
  replaceAll(b, [
    [/\s+([,;:!?.])(?=\s|$|[”’])/g, '$1'],
    [/([a-z])-\s+(?=[a-z])/g, '$1'], // "ne- cessary"
    [/\s{2,}/g, ' '],
    [/\b(\d+)\s+\.(?=\s)/g, '$1.'],
    [/ \[ (?=[a-z])/g, ' '], [/(?<=[a-z]) 1 (?=(?:alas|oh|O)\b)/g, '? '],
    [/(\w)- -(?=\w)/g, '$1 '], [/(?<=[a-z]) 5 (?=[a-z])/g, '; '], [/(?<=[a-z]) V (?=[a-z])/g, ' '], [/\b([A-Z][a-z]+)- ([A-Z][a-z]+)/g, '$1-$2'], [/::/g, ':'],
  ]);
  // empty blocks and specks
  for (const c of b.chapters) c.blocks = c.blocks.filter((x) => textOf(x).replace(/[^A-Za-z]/g, '').length >= 2 || /\d/.test(textOf(x)));
}

// ═════════════════════════════ scans: last repairs by hand ═════════════════════════════
/** Join a paragraph that a footnote split from its first part: the block matching `from` (after
 *  `strip` is cut from it) is added to the nearest block before it matching `to`. */
function mend(b, ops) {
  for (const op of ops) {
    let done = false;
    for (const c of b.chapters) {
      const k = c.blocks.findIndex((x) => op.from.test(textOf(x)));
      if (k < 0) continue;
      let j = k - 1; while (j >= 0 && !op.to.test(textOf(c.blocks[j]))) j--;
      if (j < 0) continue;
      const add = textOf(c.blocks[k]).replace(op.strip || /^/, '').trim();
      c.blocks[j] = withText(c.blocks[j], `${textOf(c.blocks[j]).replace(/-$/, '')}${/-$/.test(textOf(c.blocks[j])) ? '' : ' '}${add}`);
      c.blocks.splice(k, 1);
      done = true; break;
    }
    if (!done) console.warn(`  ! mend not applied: ${op.from}`);
  }
}
function dropBlocks(b, res) {
  for (const re of res) {
    let n = 0;
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => { const hit = re.test(textOf(x)); if (hit) n++; return !hit; });
    if (!n) console.warn(`  ! drop not applied: ${re}`);
  }
}
function subs(b, pairs) {
  for (const [re, r] of pairs) {
    let n = 0;
    mapBlocks(b, (x) => { const t = textOf(x); const u = t.replace(re, r); if (u !== t) n++; return withText(x, u); });
    if (!n) console.warn(`  ! not applied: ${re}`);
  }
}
/** Greek words, which the scans read as strings of Latin letters and signs ("xpnitariQevTss",
 *  "ScSoaaficvT]"): set as "[Greek]". A word is taken for Greek when it is no English word and has a
 *  capital after a small letter, a figure or a sign inside it; the unknown short words around it
 *  ("kai", "rov", "iv") go with it. */
const GREEK_SHORT = new Set(['kai', 'kat', 'rov', 'tov', 'top', 'ton', 'ra', 'ras', 'rri', 'rrj', 'rrjg', 'iv', 'ev', 'en', 'kul', 'kui', 'tu', 'to', 'o', 'oi', 'ai', 're', 'xai', 'wv', 'ta', 'tj', 'raj', 'nov', 'h', 'n', 'b', 's', 'f', 'pe', 'ris', 'dn', 'mi', 'sii', 'su', 'a', 'w', 'pov', 'vit', 'gs', 'az', 'yS', 'avo', 'pir', 'kai', 'eis', 'sx', 'on', 'avrri', 'npo', 'tt', 'ttoit', 'iwpcai', 'tfn', 'eoi', 'eifii', 'lyu']);
function greekRuns(b, keep = new Set()) {
  let n = 0;
  const seed = (w) => { const L = w.replace(/[^A-Za-z]/g, ''); return L.length >= 2 && vcount(L) < 2 && !keep.has(w) && (/[a-z][A-Z]|[A-Z]{2}[a-z]|[A-Za-z][0-9]|[0-9][a-z]|[A-Za-z][()\/\]\[*«»$][A-Za-z]|[A-Za-z][)\]]$|^[(\[][a-z]/.test(w)); };
  const weak = (w) => { const L = w.replace(/[^A-Za-z]/g, ''); return !keep.has(w) && (GREEK_SHORT.has(L.toLowerCase()) && !/^[A-Z][a-z]+$/.test(L) || L.length >= 3 && vcount(L) < 2 && !/^[A-Z][a-z]+$/.test(L) && /[^aeiou]{4}|^[^aeiou]+$|[vx][^aeiouy]|q[^u]/i.test(L)); };
  mapBlocks(b, (x) => {
    if (x.t === 'sig') return x;
    const t = textOf(x);
    const toks = [...t.matchAll(/[^\s—]+/g)];
    const isG = toks.map((m) => seed(m[0]));
    let changed = true;
    while (changed) { changed = false; for (let i = 0; i < toks.length; i++) if (!isG[i] && (isG[i - 1] || isG[i + 1]) && weak(toks[i][0])) { isG[i] = true; changed = true; } }
    if (!isG.some(Boolean)) return x;
    let out = '', pos = 0;
    for (let i = 0; i < toks.length; i++) {
      if (!isG[i]) continue;
      let j = i; while (j + 1 < toks.length && isG[j + 1]) j++;
      const s0 = toks[i].index, e0 = toks[j].index + toks[j][0].length;
      const tail = /[,.;:!?]$/.test(toks[j][0]) ? toks[j][0].slice(-1) : '';
      const lead = /^[(\[“‘]/.test(toks[i][0]) ? toks[i][0][0] : '';
      const close = /[)\]”’]/.test(toks[j][0].slice(-2)) && lead ? { '(': ')', '[': ']', '“': '”', '‘': '’' }[lead] || '' : '';
      out += t.slice(pos, s0) + lead + '[Greek]' + close + tail;
      if (process.env.SHOW_GREEK) console.log(`    greek: ${t.slice(s0, e0)}`);
      pos = e0; i = j; n++;
    }
    out += t.slice(pos);
    return withText(x, out.replace(/\[Greek\](?:\s*[,;]?\s*\[Greek\])+/g, '[Greek]').replace(/\[\[Greek\]\]/g, '[Greek]'));
  });
  console.log(`  Greek words set as [Greek]: ${n}`);
}

// ═════════════════════════════ TCP (TEI XML) ═════════════════════════════
// The XML reader, inline-text and clean-up functions and the vocabulary Repairer are copied from
// build-library-bates.mjs (itself from build-library-puritans-3.mjs).
// A tiny XML reader: enough for TCP's well-formed TEI P5.
function parseXml(src) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[6] !== undefined) top.children.push(decodeEntities(m[6]));
    else if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3]);
      const el = { name: m[3], attrs, children: [] };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    }
  }
  return root;
}
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
  });
}
const kids = (el, name) => el.children.filter((c) => typeof c === 'object' && (!name || c.name === name));
function findAll(el, name, out = []) {
  for (const c of el.children) if (typeof c === 'object') { if (c.name === name) out.push(c); findAll(c, name, out); }
  return out;
}

// inline text of an element: notes dropped, gaps marked, special glyphs mapped
const GAP_LETTER = '•'; // •
const GAP_WORD = '‹◊›'; // ‹◊›
const GAP_MORE = '◦'; // one or more letters
function inline(el, opts = {}) {
  let s = '';
  for (const c of el.children) {
    if (typeof c === 'string') { s += c; continue; }
    switch (c.name) {
      case 'note': case 'pb': case 'milestone': case 'figure': case 'lb': case 'cb': case 'fw': break;
      case 'label': if (c.attrs.type === 'milestone') break; s += ' ' + inline(c, opts) + ' '; break; // marginal milestones ("Use 3")
      case 'hi': { const t = inline(c, opts); if (/sup/.test(c.attrs.rend || '') && /^\s*[\d*†]{1,2}\s*$/.test(t)) break; s += t; break; } // a superscript note mark
      case 'g': {
        const ref = c.attrs.ref || '';
        if (/EOLhyphen|EOLunhyphen/.test(ref)) s += '\u0000'; // line-end join marker
        else if (/cmbAbbrStroke/.test(ref)) s += '̄';
        else if (/punc/.test(ref)) s += '.';
        else if (/abque/.test(ref)) s += 'que';
        else s += inline(c, opts);
        break;
      }
      case 'gap': {
        if ((c.attrs.reason || '').startsWith('illegible') || c.attrs.reason === 'missing') {
          const ext = c.attrs.extent || '';
          const n = /^(\d+) letter/.exec(ext);
          const plus = /^(\d+)\+ letter/.exec(ext);
          // "1+ letters": one or more letters lost (usually at the edge of the page)
          s += n ? GAP_LETTER.repeat(+n[1]) : plus ? GAP_LETTER.repeat(+plus[1] - 1) + GAP_MORE : GAP_WORD;
        } else if (c.attrs.reason === 'foreign') s += ' ‹foreign› ';
        break;
      }
      case 'expan': {
        const ex = kids(c).filter((k) => k.name === 'ex');
        s += ex.length ? ex.map((k) => inline(k, opts)).join('') : inline(c, opts);
        break;
      }
      case 'am': break;
      case 'lg': case 'l': case 'p': case 'item': case 'q': case 'bibl': case 'list': case 'head': case 'label':
        s += ' ' + inline(c, opts) + ' ';
        break;
      default: s += inline(c, opts);
    }
  }
  return s;
}

function cleanTcp(s, ctx) {
  let t = s.normalize('NFD')
    .replace(/\s*\u0000\s*/g, '')
    .replace(/ſ/g, 's').replace(/Ʋ/g, 'U').replace(/ʋ/g, 'u').replace(/ꝰ/g, 'us').replace(/[†‖☞☜¶]/g, ' ')
    .replace(/([a-z])J(?=[a-z])/g, '$1i')
    .replace(/yͤ/g, 'the').replace(/Yͤ/g, 'The').replace(/yͭ/g, 'that').replace(/wͭ/g, 'with')
    .replace(/([aeiouAEIOU])̄(?=[bpm])/g, '$1m')
    .replace(/([aeiouAEIOU])̄/g, '$1n')
    .replace(/q̄/g, 'que')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .replace(/\.(?=[A-Za-z]{3})/g, '. ')
    .replace(/([,;:])(?=[A-Za-z])/g, '$1 ')
    .trim();
  if (ctx) t = ctx.repair(t);
  return t;
}

// vocabulary-based repair: illegible letters, u/v i/j regularisation
class Repairer {
  constructor(sources, { regularise = false, modernVocab = null } = {}) {
    this.vocab = new Map();
    for (const s of sources) for (const w of s.toLowerCase().match(/[a-z]+/g) || []) this.vocab.set(w, (this.vocab.get(w) || 0) + 1);
    this.modern = modernVocab;
    this.regularise = regularise;
    this.stats = { filled: 0, unfilled: 0, words: 0, regular: 0 };
    this.byPattern = new Map();
    // word trigrams (prev, word, next) for restoring a single illegible word from its neighbours
    this.tri = new Map();
    for (const src of sources) {
      const ws = src.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
      for (let i = 1; i + 1 < ws.length; i++) {
        const k = ws[i - 1] + ' ' + ws[i + 1];
        let m = this.tri.get(k); if (!m) this.tri.set(k, (m = new Map()));
        m.set(ws[i], (m.get(ws[i]) || 0) + 1);
      }
    }
  }
  fillFromContext(prev, next) {
    const m = this.tri.get(prev.toLowerCase() + ' ' + next.toLowerCase());
    if (!m) return null;
    const ranked = [...m].sort((a, b) => b[1] - a[1]);
    const [best, n] = ranked[0];
    const second = ranked[1]?.[1] || 0;
    return n >= 2 && n >= 3 * second ? best : null;
  }
  has(w) { return (this.vocab.get(w) || 0) > 0 || (this.modern && this.modern.has(w)); }
  count(w) { return (this.vocab.get(w) || 0) + (this.modern?.get(w) || 0); }
  fillWord(w) {
    // w contains • (unknown letters)
    const lower = w.toLowerCase();
    const key = lower;
    const more = lower.includes('◦');
    if (!this.byPattern.has(key)) {
      const re = new RegExp('^' + lower.replace(/[^a-z•◦]/g, '').replace(/•/g, '[a-z]').replace(/◦/g, '[a-z]{1,5}') + '$');
      let best = null, bestN = 0, second = 0;
      const seen = new Set();
      for (const src of [this.vocab, this.modern].filter(Boolean)) for (const [cand, n] of src) {
        if (seen.has(cand) || !re.test(cand)) continue;
        seen.add(cand);
        const total = this.count(cand);
        if (total > bestN) { second = bestN; best = cand; bestN = total; } else if (total > second) second = total;
      }
      // accept a clear winner only
      this.byPattern.set(key, best && bestN >= 2 && bestN >= 4 * second ? best : null);
    }
    const best = this.byPattern.get(key);
    if (!best) return null;
    if (more) return /^[A-Z]{2}/.test(w) ? best.toUpperCase() : /^[A-Z]/.test(w) ? best[0].toUpperCase() + best.slice(1) : best;
    let out = '', k = 0;
    const letters = w.replace(/[^A-Za-z•]/g, '');
    if (letters.length !== best.length) return null;
    for (const ch of w) {
      if (/[A-Za-z•]/.test(ch)) { out += ch === '•' ? best[k] : ch; k++; } else out += ch;
    }
    return out;
  }
  regulariseWord(w) {
    const lower = w.toLowerCase();
    if (!/[uvij]/.test(lower) || /^[IVXLC]+$/.test(w)) return w;
    const isKnownModern = (x) => this.modern && this.modern.has(x);
    if (isKnownModern(lower)) return w;
    // candidate variants: swap u<->v, i->j at word start, vv->w
    const cands = new Set();
    const chars = [...lower];
    const idx = chars.map((c, i) => (/[uvij]/.test(c) ? i : -1)).filter((i) => i >= 0).slice(0, 6);
    const n = idx.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const c2 = chars.slice();
      let ok = true;
      for (let b = 0; b < n; b++) if (mask & (1 << b)) {
        const i = idx[b];
        const ch = c2[i];
        if (ch === 'u') c2[i] = 'v';
        else if (ch === 'v') c2[i] = 'u';
        else if (ch === 'i') { if (i === 0 || !/[a-z]/.test(c2[i - 1] || '')) c2[i] = 'j'; else ok = false; }
        else if (ch === 'j') c2[i] = 'i';
      }
      if (ok) cands.add(c2.join(''));
    }
    cands.add(lower.replace(/vv/g, 'w'));
    let best = null, bestN = 0;
    for (const c of cands) {
      if (c === lower) continue;
      const n2 = this.modern?.get(c) || 0;
      if (n2 > bestN) { best = c; bestN = n2; }
    }
    if (!best || bestN < 3) {
      // no attested form: apply the printers' conventions mechanically —
      // initial v before a consonant is u (vnto), u between vowels is v (beleeued), vv is w
      best = lower.replace(/vv/g, 'w').replace(/^v(?=[^aeiouy])/, 'u').replace(/([aeiouy])u(?=[aeiou])/g, '$1v').replace(/^i(?=[aeiou])/, 'j');
      if (best === lower || /^(you|thou|your|thoue)$/.test(lower)) return w;
    }
    this.stats.regular++;
    // re-apply original casing letter by letter
    let out = '';
    if (best.length !== w.length) return /^[A-Z]+$/.test(w) ? best.toUpperCase() : /^[A-Z]/.test(w) ? best[0].toUpperCase() + best.slice(1) : best;
    for (let i = 0; i < w.length; i++) out += /[A-Z]/.test(w[i]) ? best[i].toUpperCase() : best[i];
    return out;
  }
  repair(t) {
    t = t.replace(/[A-Za-z•◦]*[•◦][A-Za-z•◦]*/g, (w) => {
      const f = this.fillWord(w);
      if (f) { this.stats.filled++; return f; }
      this.stats.unfilled++;
      return w;
    });
    // a whole illegible word between two legible words: restore it when the same pair of
    // neighbours is (almost) always joined by the same word elsewhere in the text
    t = t.replace(/([A-Za-z]+)([ ,]*) ‹◊› ([A-Za-z]+)/g, (m, a, sep, b) => {
      if (sep.trim()) return m;
      const w = this.fillFromContext(a, b);
      if (w) { this.stats.filled++; return `${a} ${w} ${b}`; }
      return m;
    });
    if (this.regularise) t = t.replace(/[A-Za-z]+/g, (w) => this.regulariseWord(w));
    // the pronoun printed as "J" (an italic capital I): "J will heale"
    if (this.regularise) t = t.replace(/(^|[\s(“‘"'—])J(?=\s+[a-z]|[’']|\s*[,;:])/g, '$1I');
    // V for U inside words set in capitals: RETVRNE → RETURNE, HONOVRED → HONOURED
    if (this.regularise) t = t.replace(/\b[A-Z]{3,}\b/g, (w) => (ROMAN_RE.test(w) ? w : w.replace(/(?<=[A-Z])V(?=[BCDFGHJKLMNPQRSTXZ])/g, 'U')));
    // VV → W in capitals (VVHO), and a lone "&" stays
    if (this.regularise) t = t.replace(/VV/g, 'W').replace(/\bV(?=[^aeiouyAEIOUY\W\d])/g, 'U');
    // printers' "vv" for w (Baxter's 1660s–80s printings use it too): vvith → with, VVorld → World
    t = t.replace(/VV/g, 'W').replace(/Vv/g, 'W').replace(/vv/g, 'w');
    // a drop capital and the next letter both in capitals: "THe" → "The", "OUr" → "Our"
    t = t.replace(/\b([A-Z])([A-Z])([a-z]+)\b/g, (m, a, b, c) => (this.modern?.has((a + b + c).toLowerCase()) || this.vocab.has((a + b + c).toLowerCase()) ? a + b.toLowerCase() + c : m));
    // a drop capital set before the rest of the word in capitals: "WHat" → "What"
    t = t.replace(/\b([A-Z])([A-Z])(?=[a-z]{2})/g, (m, a, b) => a + b.toLowerCase());
    // a drop capital printed twice: "Bbecause" → "Because"
    t = t.replace(/\b([A-Z])([a-z]+)/g, (m, a, rest) => (rest[0] === a.toLowerCase() && this.modern?.has(rest) && !this.modern.has(m.toLowerCase()) ? a + rest.slice(1) : m));
    return t;
  }
}

const tcpRoot = (id) => findAll(parseXml(readFileSync(tcpSrc(id), 'utf8')), 'text')[0];
const tcpText = (el) => cleanTcp(inline(el));
/** Gaps the vocabulary could not fill, as "[…]"; and a count of them. */
function finishGaps(b) {
  let n = 0;
  mapBlocks(b, (x) => withText(x, textOf(x).replace(/[A-Za-z]*(?:[•◦]+[A-Za-z]*)+|‹◊›|〈…〉/g, (m) => { n++; return '[…]'; }).replace(/(\[…\]\s*){2,}/g, '[…] ').replace(/‹foreign›/g, '[Greek]')));
  return n;
}
/** A paragraph whose first word was set in capitals ("WITH Rapture", "'TIS a Piece"): in small letters. */
const dropCap = (t) => t.replace(/^([‘'“"(]*)([A-Z])([A-Z]+)\b/, (m, q, a, rest) => (/^(GOD|LORD|CHRIST|JESUS|I|O|II|III|IV|VI|VII|VIII|IX|XI|XII)$/.test(a + rest) ? m : q + a + rest.toLowerCase()));
const tidyTcp = (t) => dropCap(t).replace(/\s+([,.;:!?])/g, '$1').replace(/'/g, '’').replace(/(^|[\s(\[—])’(?=[A-Za-z])/g, '$1‘').replace(/\s{2,}/g, ' ').trim();
/** The blocks of a TEI element: paragraphs; stanzas (<lg>) as one {t:'v'} block each, lines joined by
 *  "\n"; quotations; headings. Notes, page breaks and figures are left out. */
function teiBlocks(el, rep, out = [], opts = {}) {
  const txt = (e) => tidyTcp(cleanTcp(inline(e), rep));
  const push = (b) => { const t = textOf(b); if (t && t.replace(/[^A-Za-z•]/g, '').length >= 2) out.push(b); };
  for (const c of el.children) {
    if (typeof c === 'string') { const t = tidyTcp(cleanTcp(c, rep)); if (t.length > 2) push(t); continue; }
    switch (c.name) {
      case 'head': if (!opts.skipHeads) { const t = txt(c); if (t && !/^\d+\.?$|^[IVXLC]+\.?$/.test(t)) push({ t: 'h', text: t }); } break;
      case 'lg': {
        if (kids(c, 'lg').length) { teiBlocks(c, rep, out, { ...opts, skipHeads: true }); break; }
        const ls = kids(c, 'l').map(txt).filter(Boolean);
        if (ls.length) push({ t: 'v', text: ls.join('\n') });
        break;
      }
      case 'l': push({ t: 'v', text: txt(c) }); break;
      case 'p': case 'ab': case 'closer': case 'opener': case 'salute': case 'signed': case 'dateline': case 'byline': {
        if (kids(c).some((k) => k.name === 'lg' || k.name === 'q' && kids(k, 'l').length)) { // verse inside a paragraph
          let buf = { name: 'p', attrs: {}, children: [] };
          for (const k of c.children) { if (typeof k === 'object' && (k.name === 'lg' || k.name === 'q' && kids(k, 'l').length)) { push(txt(buf)); buf = { name: 'p', attrs: {}, children: [] }; teiBlocks({ children: [k] }, rep, out, opts); } else buf.children.push(k); }
          push(txt(buf));
        } else push(txt(c));
        break;
      }
      case 'q': case 'quote': case 'cit': {
        if (kids(c, 'l').length || kids(c, 'lg').length) { teiBlocks(c, rep, out, opts); break; }
        const inner = teiBlocks(c, rep, [], opts);
        for (const b of inner) out.push(typeof b === 'string' ? { t: 'q', text: b } : b);
        break;
      }
      case 'epigraph': {
        // a sermon's text: the reference (<bibl>) and the words
        const q = findAll(c, 'q')[0] || c;
        const ref = kids(q, 'bibl').map(txt).join(' ') || findAll(c, 'bibl').map(txt).join(' ');
        const words = txt({ name: 'x', attrs: {}, children: q.children.filter((k) => !(typeof k === 'object' && k.name === 'bibl')) });
        out.push({ t: 'sig', text: words, ref });
        break;
      }
      case 'list': for (const k of kids(c)) if (k.name === 'item') push(txt(k)); break;
      case 'trailer': { const t = txt(c); if (!/^(FINIS|THE END|FLEET)\.?$/i.test(t)) push(t); break; }
      case 'div': case 'body': case 'front': case 'back': case 'floatingText': case 'group': case 'text': teiBlocks(c, rep, out, opts); break;
      case 'note': case 'pb': case 'milestone': case 'figure': case 'gap': case 'fw': case 'bibl': case 'table': break;
      default: push(txt(c));
    }
  }
  return out;
}
/** A sermon's text as an epigraph: "“…” — John 3:16", from the KJV where the printed words are the KJV's. */
function tcpSig(words, ref, rep) {
  const cite = parseCite(ref.replace(/(\d)\s*[—–-]\s*(\d)/g, '$1-$2').replace(/[.,]\s*$/, '').replace(/ult\.?$/i, ''));
  let quote = words.replace(/^[“"‘\s]+|[”"’\s]+$/g, '').replace(/[—–-]+$/, '').replace(/[.,;:]$/, '');
  if (!cite || !kjvName(cite.book)) return { t: 'sig', text: `“${quote}.” — ${ref.replace(/\.$/, '')}` };
  const v = cite.verses;
  const k = kjvQuote(quote, { book: cite.book, chapter: cite.chapter, verse: v[0], endVerse: v[v.length - 1] });
  if (k) quote = k; else rep.push(`text kept as printed (${citeLabel(cite)})`);
  return { t: 'sig', text: `“${quote}${/[?!]$/.test(quote) ? '' : '.'}” — ${citeLabel(cite)}` };
}
function tcpRepairer(root) {
  return new Repairer([tcpText(root)], { modernVocab: modernVocab() });
}

// ═════════════════════════════ the books ═════════════════════════════
const BOOKS = [];
const SAME_1864_A = ['sermonsdavies01daviiala', 'sermonsdavies02daviiala', 'sermonsdavies03daviiala'];
const SAME_1864_B = ['sermons_01daviuoft', 'sermons_02daviuoft', 'sermonsdavi03davi'];

BOOKS.push({
  id: 'davies-sermons-1', kind: 'scan', title: 'Sermons on Important Subjects, Volume 1', author: 'Samuel Davies', year: 1766, category: 'sermons',
  description: 'The first volume of the sermons of Samuel Davies, the Presbyterian preacher of colonial Virginia and president of the College of New Jersey — on the authority of Christianity, salvation through Christ, spiritual death and life, the resurrection and the judgment, and the one thing needful — with Albert Barnes’s essay on his life and times. From a scan of the 1845 New York edition, checked against other copies.',
  source: 'https://archive.org/details/sermonsonimportant01davi', ia: 'sermonsonimportant01davi',
  same: ['sermonsonimportais01davi', 'sermonsonimporta185401davi'], other: [SAME_1864_A, SAME_1864_B],
  front: [
    { title: 'Preface to the First London Edition, by Thomas Gibbons', from: /^PREFACE$/, to: /^CONTENTS$/, skip: 3 },
    { title: 'Introduction: The Life and Times of the Author, by Albert Barnes', from: /^INTRODUCTORY ESSAY$/, to: /^SERMONS$/, skip: 4, chunk: true, keepLatin: true },
  ],
  startPage: 74, end: /^END OF VOLUME/,
  first: 1,
  fix: (b) => {
    subs(b, [
      [/\bDavies1\b/g, 'Davies’'], [/ler as ies to IpitJlJ /, ''], [/dilecto vw« resciscas/, 'dilecto viro resciscas'],
      [/\bPrsesidis\b/g, 'Praesidis'], [/\bCsesariensis\b/g, 'Caesariensis'], [/\bVitse\b/, 'Vitae'], [/\bPrsesertim\b/, 'Praesertim'], [/\bsemulare\b/, 'aemulare'], [/\bPrsesidiale\b/, 'Praesidiale'], [/MDCCLXL/, 'MDCCLXI'],
      [/—xfo\/uov—/, '—[Greek]—'], [/—isti raooivov—/, '—[Greek]—'], [/—vidpvr-ov\)/, '—[Greek])'], [/\(ci5aarKaia,/, '([Greek],'],
      [/burnt-offerings\? 6cc\./, 'burnt-offerings? &c.'], [/\bDaniePs\b/, 'Daniel’s'], [/\bgOA’-ernment\b/, 'government'],
      [/translation of w peafiv vptv iripxfal/, 'translation of [Greek]'], [/translation of—-5 .*?Qscs\./, 'translation of [Greek].'],
      [/\[ro eXatypov rri; Oxixpeus\]/, '[Greek]'], [/and natf vnepoXriv en vit pov is/, 'and [Greek] is'],
      [/^M It is this word/, 'It is this word'], [/xi\. 4\. xparoj,/, 'xi. 4. [Greek],'], [/xPrlJiarlcr h/, '[Greek]'], [/ii\. 2G, or araTlTP101’\)/, 'ii. 26, [Greek]'], [/K yp\?\/ arlarai Mukj,/, '[Greek],'],
      [/-Frisrida mens est/, 'Frigida mens est'], [/prsecordia/, 'praecordia'], [/abstract, npr\)\./, 'abstract, [Hebrew].'],
      [/\bt\/isir\b/, 'their'], [/\bINJy\b/, 'My'], [/\bJunclura\b/, 'Junctura'], [/aptanturque;/, 'aptanturque'],
      [/burning\.ZEtnas/, 'burning Ætnas'], [/\bKinT\b/, 'King'], [/renders—Irjaow Xpt-ov Kai tovtov caavpwucvov\./, 'renders—[Greek].'],
    ]);
    dropBlocks(b, [/^virepiSwv$/, /^Albert Barnes\.$/]);
    // the Latin inscription on Davies's grave, set line by line: one block
    for (const c of b.chapters) {
      const i = c.blocks.findIndex((x) => /^Sub hoc marmore/.test(textOf(x)));
      const j = c.blocks.findIndex((x, k) => k > i && /aemulare\.?$/.test(textOf(x)));
      if (i < 0 || j < 0) continue;
      const lines = c.blocks.slice(i, j + 1).flatMap((x) => textOf(x).split('\n')).map((l) => l.trim()
        .replace(/sepulchral$/, 'sepulchrali').replace(/^Samuelis Davies, a\.M\.$/, 'Samuelis Davies, A.M.').replace(/^Mdcc([a-z]+)/i, (m, r) => 'MDCC' + r.toUpperCase())
        .replace(/reparatse/, 'reparatae').replace(/Ecclesiee/, 'Ecclesiae').replace(/Gestu liberal,/, 'Gestu liberali,'));
      c.blocks.splice(i, j - i + 1, { t: 'v', text: lines.join('\n') });
    }
    mend(b, [{ from: /^ance\. But now, says St\. Paul/, to: /explicit calls to repent-$/ }]);
  },
  titles: ['The Divine Authority and Sufficiency of the Christian Religion', 'The Method of Salvation through Jesus Christ', 'Sinners Entreated to Be Reconciled to God', 'The Nature and Universality of Spiritual Death', 'The Nature and Process of Spiritual Life', 'Poor and Contrite Spirits the Objects of the Divine Favor', 'The Nature and Danger of Making Light of Christ and Salvation', 'The Compassion of Christ to Weak Believers', 'The Connection between Present Holiness and Future Felicity', 'The Mediatorial Kingdom and Glories of Jesus Christ', 'Things Unseen to Be Preferred to Things Seen', 'The Sacred Import of the Christian Name', 'The Divine Mercy to Mourning Penitents', 'Christ Precious to All True Believers', 'The Danger of Lukewarmness in Religion', 'The Divine Government the Joy of Our World', 'The Name of God Proclaimed by Himself', 'God Is Love', 'The General Resurrection', 'The Universal Judgment', 'The One Thing Needful', 'Saints Saved with Difficulty, and the Certain Perdition of Sinners', 'Indifference to Life Urged from Its Shortness and Vanity', 'The Preaching of Christ Crucified the Mean of Salvation', 'Ingratitude to God an Heinous but General Iniquity', 'The Sufferings of Christ, and Their Consequent Joys and Blessings'],
});

BOOKS.push({
  id: 'davies-sermons-2', kind: 'scan', title: 'Sermons on Important Subjects, Volume 2', author: 'Samuel Davies', year: 1766, category: 'sermons',
  description: 'The second volume of Samuel Davies’s sermons — on family religion, the Christian feast, looking to Christ, repentance, regeneration and the divine life in the soul, justification by faith, and the gospel invitation — preached in Hanover County, Virginia, and at the College of New Jersey. From a scan of the 1841 New York edition, checked against other copies.',
  source: 'https://archive.org/details/sermonsonimportagt02davi', ia: 'sermonsonimportagt02davi',
  same: ['sermonsonimportant02davi', 'sermonsimportant0000revs', 'sermonsonimport00barngoog', 'sermonsonimport01barngoog'], other: [SAME_1864_A, SAME_1864_B],
  startPage: 14, end: /^END OF VOLUME/,
  first: 27,
  fix: (b) => {
    subs(b, [
      [/divin\(B particula aurcBj/, 'divinae particula aurae'], [/See the original word, au’apoXoyow »»\?\./, 'See the original word, [Greek].'],
      [/\bLonTs\b/, 'Lord’s'], [/\bwU\b/, 'will'], [/trifliL 7 levity/, 'trifling levity'], [/well-afFected/, 'well-affected'],
      [/JJaTcp, crumov pe In rrjg waj ravrnst,/, '[Greek],'], [/\(Xojooj, quasi iXof \(jocpm,/, '[Greek], quasi [Greek],'], [/Kai dvTov\./, '[Greek].'], [/\bkoI\b/, '[Greek]'],
      [/Lyric PoEira\./, 'Lyric Poems.'], [/w\(5\/»’wis expressive/, '[Greek] is expressive'],
      [/before—u\)v \[sell .*?irpoir\./, 'before—[Greek]—and then follows—[Greek].'], [/obJervance/, 'observance'],
      [/\)7yaXXj\(i\(Taro—Since ayaWiMatf/, '[Greek]—Since [Greek]'], [/iv 7rapa0u’STj/, '[Greek]'], [/\*\.«i ii\/ Trapa\/JoAj;,/, '[Greek],'], [/iv TrapaoXri,/, '[Greek],'],
      [/co\?7ipel/, 'compel'], [/i\)vdTKaacv b Trjais ris iiaSrirag dvra cfil\?jvai,/, '[Greek],'], [/\[dvaTKdsig\]/, '[Greek]'], [/latelligere/, 'intelligere'],
      [/\[\s*‘EvayTiXiov’j/, '[Greek],'], [/Doddridge in loc\. f’Euy tcXIh mi and of to Xetr«\./, 'Doddridge in loc.'], [/\byouGod\b/, 'you, God'], [/\bJVb vian\b/, 'No man'],
      [/‘aa—ScSoaaficvT\],/, '[Greek],'],
    ]);
    dropBlocks(b, [/^jr pJirot5/, /^Ci\)pis voy and gospel/]);
    mend(b, [
      { from: /^So I would choose to render/, to: /^II\. This law was first of all given/, strip: /^So I would choose.*?law and\.\s*/ },
      { from: /^to Abraham, and from Abraham to Moses/, to: /from Adam to Noah, from Noah$/ },
    ]);
  },
  titles: ['Life and Immortality Revealed in the Gospel', 'Jesus Christ the Only Foundation', 'The Necessity and Excellence of Family Religion', 'The Rule of Equity', 'Dedication to God Argued from Redeeming Mercy', 'The Christian Feast', 'The Nature and Blessedness of Sonship with God', 'A Sermon on the New Year', 'An Enrolment of Our Names in Heaven the Noblest Source of Joy', 'The Success of the Gospel by the Divine Power upon the Souls of Men', 'The Divine Perfections Illustrated in the Method of Salvation, through the Sufferings of Christ', 'Religion the Highest Wisdom, and Sin the Greatest Madness and Folly', 'Rejection of Christ a Common, but Most Unreasonable Iniquity', 'The Doom of the Incorrigible Sinner', 'The Nature of Looking to Christ Opened and Explained', 'Arguments to Enforce Our Looking to Christ', 'The Vessels of Mercy and the Vessels of Wrath Delineated', 'The Nature and Necessity of True Repentance', 'The Tender Anxieties of Ministers for Their People', 'The Wonderful Compassions of Christ to the Greatest Sinners', 'The Nature of Love to God and Christ Opened and Enforced', 'The Nature and Author of Regeneration', 'The Divine Life in the Souls of Men Considered', 'The Divine Life in the Souls of Men Considered (continued)', 'The Ways of Sin Hard and Difficult', 'The Characters of the Whole and Sick, in a Spiritual Sense, Considered and Contrasted', 'A Sight of Christ the Desire and Delight of Saints in All Ages', 'The Law and Gospel', 'The Gospel Invitation', 'The Nature of Justification, and the Nature and Concern of Faith in It', 'The Success of the Ministry of the Gospel, Owing to a Divine Influence', 'The Rejection of Gospel-Light the Condemnation of Men'],
});
BOOKS.push({
  id: 'davies-sermons-3', kind: 'scan', title: 'Sermons on Important Subjects, Volume 3', author: 'Samuel Davies', year: 1766, category: 'sermons',
  description: 'The third volume of Samuel Davies’s sermons: his occasional sermons — on the death of George II, to the Virginia militia in the French and Indian War, on Braddock’s defeat, the earthquake, sickness and thanksgiving — with sermons on the ministry, his farewell to Hanover, and three of his poems. From a scan of the 1845 New York edition, checked against a second copy.',
  source: 'https://archive.org/details/sermonsonimportant03davi', ia: 'sermonsonimportant03davi',
  same: ['sermonsonimporta00davi'], other: [SAME_1864_A, SAME_1864_B],
  startPage: 12, end: /^POEMS,?$/, versePages: [500, 504],
  pre: [[/^»ER\./, 'Jer.'], [/\bJVation\b/g, 'Nation']],
  fix: (b) => {
    subs(b, [
      [/\bpass-ii\)g\b/, 'passing'], [/\bovvTi\b/, 'own'], [/to th ?same purpose Ezek\.xxxvi\. 16—2SL od\. fin\./, 'to the same purpose Ezek. xxxvi. 16—28, ad fin.'],
      [/\bieWow-mortals/, 'Fellow-mortals'], [/turned\/ro\b/, 'turned from'], [/^njtVo j About three hundred thousand souk$/, 'About three hundred thousand souls.'],
      [/\boat\(i\b/, 'own'], [/maga\/ine/, 'magazine'], [/iDleRsings/, 'blessings'], [/And vet they can’t agree\.—IFft\/’f\./, 'And yet they can’t agree.—Watts.'],
      [/dissiPANTUR/, 'dissipantur'], [/face of iQ earth\b/, 'face of the earth'], [/SanKxii\.22\./, '1 Sam. xii. 22.'], [/^Dennys de Berdt, Esq\. fThe King of Prussia\. /, ''],
      [/answering to the original ttiv, tt\]v ntoiceiav\./, 'answering to the original [Greek].'], [/The word mpiattai is to be joined with ras iwpcai Tfn SiKaioawns-/, 'The word [Greek] is to be joined with [Greek].'],
      [/purpose—Tov viTOTaavrn,/, 'purpose—[Greek],'], [/bear—6ia top .*?&C\./, 'bear—[Greek], &c.'], [/^n-an nno\. This the Sepiuagint imitate, OavaTui QavaTcodijor\)\./, '[Hebrew]. This the Septuagint imitate, [Greek].'],
      [/\biEtna;/, 'Ætna;'], [/glory! JJme\.7i\./, 'glory! Amen.'], [/but\?\/ow\.”/, 'but you.”'], [/to v\)hom\b/, 'to whom'], [/e-KTKOTTos and rrpefTiSvrcgop,/, '[Greek] and [Greek],'],
      [/“hew\/e his own house” wel; j/, '“he rule well his own house;”'], [/\bwuU\b/, 'will'], [/STim\.iv\. 1,2\./, '2 Tim. iv. 1, 2.'], [/to a \(qw private/, 'to a few private'],
      [/overe\/g\/z,/, 'sovereign,'], [/roecVoTi;/, 'protection;'], [/creiViXQ 1—/, 'creature?—'], [/\[f7Tfwrr\/,a«\]/, '[Greek]'], [/\bPauVs\b/, 'Paul’s'], [/afFectioni/, 'affections'], [/uni versal dictators/, 'universal dictators'],
      [/Nee Deus intersil, nisi dignus vindice nodus incident\.—Hor\./, 'Nec Deus intersit, nisi dignus vindice nodus inciderit.—Hor.'],
      [/Certus est hie sermo, si quis episcopatum desiderat, prseclarum opus desiderat/, 'Certus est hic sermo, si quis episcopatum desiderat, praeclarum opus desiderat'],
      [/diflTus’d/, 'diffus’d'], [/fills all the eve,/, 'fills all the eye,'], [/for the skies\.’$/, 'for the skies!'],
      [/^Jolis, Ptolemais.*?Samaritans, &c\.\s*/, ''], [/^Jussi a Caio Caesare.*?Flac\. To these we might add the tumults and slaughter of the Jews at Caesarea, Scytho-$/, 'To these we might add the tumults and slaughter of the Jews at Caesarea, Scythopolis, Ptolemais, Tyre, Gadaris, and Damascus; and the wars of the Jews of Perea against the Philadelphians, of the Jews and Galileans against the Samaritans, &c.'],
      [/moral ox\(\)i;/, 'moral world;'], [/\bv;ith\b/, 'with'], [/miniS’ terial/, 'ministerial'], [/enraxorti\);/, '[Greek];'], [/ii\. IQ\.\)/, 'ii. 16.)'],
      [/That Ihe ancient church/, 'That the ancient church'], [/Syri-ic/, 'Syriac'], [/presbyter ium/, 'presbyterium'], [/pres hytertum/, 'presbyterium'],
      [/\n(?:> 3r|jr) could they feel/, '\nNor could they feel'], [/—’’ In midnight shades/, '“In midnight shades'], [/as if I iie’er should/, 'as if I ne’er should'],
    ]);
    dropBlocks(b, [/^Obscreniq;/, /^Evenerunt prodigia/, /^J Qiiibus portentis/, /^Pliny also say/, /^\*a\)j Tu Tov/, /^f Nhi’ Kai/, /^Xss eariv/, /^Kosueiv, Kai/, /^opeyeraL/]);
    mend(b, [
      { from: /^triumph any more over the religion of his Son/, to: /powers of antichrist to$/ },
      { from: /^Fidelis est sermo/, to: /^It is agreeable to the common sense/, strip: /^Fidelis est sermo.*?Trem\. ex Syr\.\s*/ },
      { from: /^t Jupiter opt\. max\./, to: /creature-like de-$/, strip: /^t Jupiter opt.*?Orat\. pro\. Rose\.\s*/ },
      { from: /^infer the effect from the cause/, to: /as a presage, is but to$/ },
    ]);
  },
  back: [{ title: 'Poems', from: /^POEMS,?$/, toPage: 504, skip: 0, fix: daviesPoems }],
  first: 59,
  titles: ['A New-Year’s Gift', 'On the Death of His Late Majesty, King George II', 'Religion and Patriotism the Constituents of a Good Soldier', 'The Crisis: or, the Uncertain Doom of Kingdoms at Particular Times', 'The Curse of Cowardice', 'The Signs of the Times', 'The Happy Effects of the Pouring Out of the Spirit', 'A Time of Unusual Sickness and Mortality Improved', 'The Religious Improvement of the Late Earthquakes', 'Serious Reflections on War', 'On the Defeat of General Braddock, Going to Fort Duquesne', 'God the Sovereign of All Kingdoms', 'A Thanksgiving Sermon for National Blessings', 'Practical Atheism, in Denying the Agency of Divine Providence, Exposed', 'The Primitive and Present State of Man Compared', 'The Certainty of Death: A Funeral Sermon', 'Evidences of the Want of Love to God', 'The Objects, Grounds, and Evidences of the Hope of the Righteous', 'The Love of Souls, a Necessary Qualification for the Ministerial Office', 'The Office of a Bishop a Good Work', 'A Christmas-Day Sermon', 'Christians Solemnly Reminded of Their Obligations', 'The Guilt and Doom of Impenitent Hearers', 'The Apostolic Valediction Considered and Applied'],
});
/** The three poems at the end of volume 3: their titles set as headings. */
function daviesPoems(blocks) {
  const titles = [[/BIRTH OF JOHN ROGERS/i, 'On the Birth of John Rogers Davies, the Author’s Third Son'], [/WORDS OF OUR LORD|LOVEST THOU/i, 'On the Words of Our Lord, “Lovest Thou Me?” John 21:17'], [/^Of my dear flock/, 'A Minister’s Reflections on the Death of One of His People']];
  const out = [];
  for (const x of blocks) {
    const t = textOf(x);
    if (x.t !== 'v' && /^(POEMS|THE AUTHOR|ON THE|LOVEST|A MINISTER)/i.test(t) && lowerShare(t) < 0.3) continue;
    for (const [re, title] of titles) if (re.test(t) && !out.some((b) => b.text === title)) out.push({ t: 'h', text: title });
    out.push(x);
  }
  return out;
}

// ───────────── Miscellaneous Poems, Chiefly on Divine Subjects (1751) ─────────────
/** The words of a poem's printed heading after its title: a note on the occasion ("Sent originally in
 *  a Letter …", "annext to a Sermon on …"). */
function subtitleOf(head, title) {
  const h = head.replace(/^(?:[IVXLC]+|No)\.?\s*/i, '');
  const want = title.toLowerCase().replace(/[^a-z]/g, '');
  let k = 0, i = 0;
  for (; i < h.length && k < want.length; i++) { const c = h[i].toLowerCase(); if (/[a-z]/.test(c)) { if (c !== want[k]) return h.length > 3 ? null : null; k++; } }
  if (k < want.length) return null;
  const rest = h.slice(i).replace(/^[\s.,;:!?’'”)]+/, '').replace(/^\(\s*/, '(').replace(/[•◦]+/g, '').trim();
  return rest.length > 3 ? (/^\(/.test(rest) && !/\)$/.test(rest) ? rest + ')' : rest) : null;
}
function buildPoems(spec) {
  const root = tcpRoot(spec.tcp);
  const R = tcpRepairer(root);
  const divs = findAll(root, 'div');
  const chapters = [];
  const pref = divs.find((d) => d.attrs.type === 'preface');
  chapters.push({ title: 'The Preface', blocks: teiBlocks(pref, R, [], { skipHeads: true }) });
  const noHead = (d) => ({ name: 'div', attrs: {}, children: d.children.filter((k) => !(typeof k === 'object' && k.name === 'head')) });
  const headOf = (d) => { const h = kids(d, 'head')[0] || (kids(d, 'lg')[0] && kids(kids(d, 'lg')[0], 'head')[0]); return h ? tidyTcp(cleanTcp(inline(h), R)) : ''; };
  divs.filter((d) => d.attrs.type === 'book').forEach((bk, bi) => {
    kids(bk, 'div').filter((d) => d.attrs.type === 'poem').forEach((pd, pi) => {
      const title = spec.titles[bi][pi];
      const sub = subtitleOf(headOf(pd), title);
      const blocks = sub ? [{ t: 'q', text: sub }] : [];
      teiBlocks(noHead(pd), R, blocks);
      chapters.push({ title: `${bi ? 'Book II, ' : ''}${roman(pi + 1)}. ${title}`, blocks });
    });
  });
  // the appendix: devout ejaculations and soliloquies (one chapter), and two poems
  const app = divs.find((d) => d.attrs.type === 'appendix' && kids(d, 'div').length);
  const ej = { title: 'Appendix: Devout Ejaculations and Soliloquies', blocks: [] };
  chapters.push(ej);
  for (const pd of kids(app, 'div')) {
    const head = headOf(pd);
    const no = /^No\.?\s*([IVXLC]+)\.?$/.exec(head);
    if (no) { ej.blocks.push({ t: 'h', text: `No. ${no[1]}` }); teiBlocks(noHead(pd), R, ej.blocks); continue; }
    const title = spec.appendixTitles.find(([re]) => re.test(head))[1];
    const sub = subtitleOf(head, title);
    const blocks = sub ? [{ t: 'q', text: sub }] : [];
    teiBlocks(noHead(pd), R, blocks);
    chapters.push({ title: `Appendix: ${title}`, blocks });
  }
  const book = { ...spec, chapters };
  return finishTcp(book, R);
}
function finishTcp(book, R) {
  const gaps = finishGaps(book);
  mapBlocks(book, (x) => withText(x, smartQuotes(textOf(x).replace(/\s+([,.;:!?])/g, '$1').replace(/([,;:])(?=[A-Za-z])/g, '$1 '))));
  if (book.fix) book.fix(book);
  const words = book.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + (textOf(x).match(/[A-Za-z]+/g) || []).length, 0), 0);
  console.log(`  TCP: ${R.stats.filled} illegible letters or words restored from the vocabulary; ${gaps} gaps left (${(1000 * gaps / words).toFixed(2)} per 1,000 words)`);
  book.gapsPer1k = (1000 * gaps) / words;
  return book;
}

// ───────────── single sermons and the letter on religion in Virginia ─────────────
/** A book of TCP texts: parts = [{ tcp, title, divs: (root) → [{ title, el }] }] */
function buildTcpTexts(spec) {
  const chapters = [];
  const Rs = [];
  const notes = [];
  for (const part of spec.parts) {
    const root = tcpRoot(part.tcp);
    const R = tcpRepairer(root);
    Rs.push(R);
    for (const { title, el, pre = [], hymn } of part.divs(root)) {
      const raw = teiBlocks(el, R, [], { skipHeads: !part.keepHeads });
      const blocks = [...pre];
      for (const b of raw) blocks.push(b.t === 'sig' ? tcpSig(b.text, b.ref, notes) : b);
      // the hymn printed after a sermon
      if (hymn) blocks.push({ t: 'h', text: 'A Hymn' }, ...teiBlocks(hymn, R, [], { skipHeads: true }));
      chapters.push({ title, blocks });
    }
  }
  const R = { stats: { filled: Rs.reduce((n, r) => n + r.stats.filled, 0) } };
  for (const n of notes) console.log(`  · ${n}`);
  return finishTcp({ ...spec, chapters }, R);
}
const divOf = (root, type, k = 0) => findAll(root, 'div').filter((d) => d.attrs.type === type)[k];
/** The hymn div printed right after the k-th sermon div, if any. */
function hymnAfter(root, k) {
  const sermon = divOf(root, 'sermon', k);
  const parent = findAll(root, 'div').find((d) => d.children.includes(sermon)) || root;
  const sibs = kids(parent, 'div');
  const next = sibs[sibs.indexOf(sermon) + 1];
  return next && next.attrs.type === 'hymn' ? next : undefined;
}

BOOKS.push({
  id: 'davies-miscellaneous-poems', kind: 'poems', tcp: 'N05397', title: 'Miscellaneous Poems, Chiefly on Divine Subjects', author: 'Samuel Davies', year: 1751, category: 'hymns',
  description: 'Davies’s devotional verse, published while he was pastor in Hanover County, Virginia: meditations, paraphrases of Scripture, poems on death and judgment, a long Survey of Human Nature, and a second book of hymns written to follow his sermons, with an appendix of short ejaculations and soliloquies. From the first edition of 1751, as transcribed by the Text Creation Partnership.',
  source: 'https://github.com/textcreationpartnership/N05397',
  titles: [
    ['Lord, Thou Knowest All Things, Thou Knowest That I Love Thee', 'Early Piety Recommended', 'Philosophic Devotion', 'Solomon', 'I Said, I Will Be Wise: But It Was Far from Me', 'Of Him, and Thro’ Him, and to Him Are All Things', 'Another', 'Sinful Immortality Worse than Non-Existence', 'A Clergyman’s Reflections on Hearing of the Death of One of His Pious Parishoners', 'The Soul Releas’d by Death', 'Gratitude and Impotence', 'The Universal Lamentation', 'The Aspiration', 'The Soul Early Estranged from Its Divine Parent', 'A Survey of Human Nature', 'Whom Have I in Heaven but Thee?', 'Conjugal Love and Happiness', 'The Messiah’s Kingdom', 'The Invisible World', 'The Triumphs of Christ’s Dying Love'],
    ['The Obstinate Security of Sinners Lamented', 'Penitential Sorrows', 'Self-Dedication', 'Sight thro’ a Glass, and Face to Face', 'The Law and Gospel', 'Christ the Beloved and Friend of His Church', 'The Spiritual Warfare', 'A Guilty Conscience', 'Love to God for His Holiness', 'Brotherly Love', 'The Doubting Christian', 'Christ’s Agony in the Garden', 'Spiritual Inactivity Lamented', 'On a Sudden Death', 'The Conflagration', 'Separation from God the Most Intolerable Punishment'],
  ],
  appendixTitles: [[/Storm/, 'A Description of a Storm'], [/Blair/, 'On Hearing of the Rev. Mr. Samuel Blair’s Desperate Illness']],
  // No. II of the Devout Ejaculations is mostly illegible in the copy transcribed: left out
  fix: (b) => { for (const c of b.chapters) { const k = c.blocks.findIndex((x) => x.t === 'h' && x.text === 'No. II'); if (k >= 0 && (textOf(c.blocks[k + 1]).match(/\[…\]/g) || []).length >= 4) { c.blocks.splice(k, 2); console.log('  No. II of the ejaculations left out (illegible)'); } } },
});
BOOKS.push({
  id: 'davies-occasional-sermons', kind: 'tcp', title: 'Occasional Sermons', author: 'Samuel Davies', year: 1748, category: 'sermons',
  description: 'Sermons Davies published singly and that are not in Sermons on Important Subjects: on man’s primitive state and the first covenant, preached before the Presbytery of New Castle in 1748; and Virginia’s Danger and Remedy, two discourses on the drought and Braddock’s defeat in 1755. From the first editions of 1748 and 1756, as transcribed by the Text Creation Partnership.',
  source: 'https://github.com/textcreationpartnership/N04894',
  parts: [
    { tcp: 'N04894', divs: (root) => [{ title: 'Man’s Primitive State, and the First Covenant (1748)', el: divOf(root, 'sermon') }] },
    { tcp: 'N06024', divs: (root) => [
      { title: 'Virginia’s Danger and Remedy: The Preface (1756)', el: divOf(root, 'preface') },
      { title: 'Virginia’s Danger and Remedy: The Morning Sermon', el: divOf(root, 'sermon', 0), hymn: hymnAfter(root, 0) },
      { title: 'Virginia’s Danger and Remedy: The Afternoon Sermon', el: divOf(root, 'sermon', 1), hymn: hymnAfter(root, 1) },
    ] },
  ],
});

BOOKS.push({
  id: 'davies-state-of-religion', kind: 'tcp', title: 'The State of Religion among the Protestant Dissenters in Virginia', author: 'Samuel Davies', year: 1751, category: 'biography',
  description: 'Davies’s letter to Joseph Bellamy of Bethlehem, Connecticut, giving an account of the awakening in Hanover County that began with the reading of Luther and Whitefield, the coming of William Robinson, his own ministry and his dealings with the authorities of the colony. From the first edition of 1751, as transcribed by the Text Creation Partnership.',
  source: 'https://github.com/textcreationpartnership/N05267',
  parts: [{ tcp: 'N05267', divs: (root) => [
    { title: 'A Letter to the Rev. Mr. Joseph Bellamy', el: divOf(root, 'text') },
    { title: 'Appendix', el: divOf(root, 'appendix') },
  ] }],
});

// ═════════════════════════════ main ═════════════════════════════
function chunkLong(chapters, max = 40000) {
  const out = [];
  for (const c of chapters) {
    const len = c.blocks.reduce((n, x) => n + textOf(x).length, 0);
    if (!c.chunk || len <= max) { out.push(c); continue; }
    const parts = [];
    let cur = [], curLen = 0;
    const target = len / Math.ceil(len / max);
    for (const x of c.blocks) {
      if (cur.length && curLen > target * 0.85 && typeof x === 'string') { parts.push(cur); cur = []; curLen = 0; }
      cur.push(x); curLen += textOf(x).length;
    }
    if (cur.length) parts.push(cur);
    parts.forEach((p, i) => out.push({ title: `${c.title} (${i + 1} of ${parts.length})`, blocks: p }));
  }
  return out;
}
function checkBook(b) {
  const problems = [];
  for (const c of b.chapters) {
    if (!c.blocks.length) problems.push(`empty chapter "${c.title}"`);
    for (const x of c.blocks) {
      const t = textOf(x);
      if (/<\/?[a-z][^>]*>/i.test(t)) problems.push(`markup in "${c.title}": ${t.slice(0, 60)}`);
      if (/\u0000|�/.test(t)) problems.push(`bad character in "${c.title}"`);
      const j = t.search(/[\^\\|{}<>$%@#~_=+]/);
      if (j >= 0) problems.push(`junk character in "${c.title}": ${t.slice(Math.max(0, j - 40), j + 20)}`);
    }
  }
  if (problems.length) console.warn('  ! ' + problems.slice(0, 15).join('\n  ! ') + (problems.length > 15 ? `\n  ! … ${problems.length - 15} more` : ''));
  const u = unknownRate(b);
  console.log(`  unknown words: ${u.unknown} of ${u.words} (${u.rate.toFixed(2)}%)`);
  if (process.env.SHOW_UNKNOWN) console.log('  ' + u.list.slice(0, +process.env.SHOW_UNKNOWN || 150).map(([w, n]) => `${w}${n > 1 ? '×' + n : ''}`).join(' '));
  return u;
}
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  const book = spec.kind === 'scan' ? buildScan(spec) : buildTcp(spec);
  if (spec.kind !== 'scan') mapBlocks(book, (x) => (x.ref ? { t: x.t, text: x.text } : x));
  book.chapters = chunkLong(book.chapters);
  if (spec.kind === 'scan') mapBlocks(book, (x) => withText(x, finalFix(textOf(x))));
  checkBook(book);
  if (DUMP) {
    mkdirSync(join(RAW, 'work'), { recursive: true });
    writeFileSync(join(RAW, 'work', `${spec.id}.txt`), book.chapters.map((c) => `## ${c.title}\n\n` + c.blocks.map((x) => (typeof x === 'string' ? x : `[${x.t}] ${x.text}`)).join('\n\n')).join('\n\n'));
  }
  writeBook(book, { fix: false });
}
function buildTcp(spec) { return spec.kind === 'poems' ? buildPoems(spec) : buildTcpTexts(spec); }
const IS_MAIN = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (IS_MAIN) {
  const failed = [];
  for (const spec of BOOKS) if (!ONLY || ONLY.includes(spec.id)) { try { buildOne(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); } }
  if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
}
