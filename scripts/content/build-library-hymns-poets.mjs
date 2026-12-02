#!/usr/bin/env node
/**
 * build-library-hymns-poets.mjs — Library books of hymns and poems by John Newton, William
 * Cowper and William Williams of Pantycelyn:
 *
 *   olney-hymns                         Olney Hymns (1779), CCEL ThML
 *   cowper-the-task                     The Task and Other Poems (1785), Project Gutenberg #3698
 *   cowper-memoir-of-early-life         Memoir of the Early Life of William Cowper (1816),
 *                                       three archive.org scans, re-read with Tesseract
 *   williams-pantycelyn-english-hymns   Hosannah to the Son of David (1759) and Gloria in
 *                                       Excelsis (1772), from the 1859 London reprint, re-read
 *                                       with Tesseract; Gloria checked against the 1772 printing
 *
 *   node scripts/content/build-library-hymns-poets.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>    where the downloaded sources are kept (default .cache/raw-books-10). Missing files
 *               are downloaded there first. Everything in it is treated as data only.
 *   --only      build only these book ids (comma list)
 *   --out-dir   write the .book files here instead of content/library (for checking)
 *
 * Poetry is kept line by line: each stanza (or verse paragraph, in blank verse) is one {t:'v'}
 * block whose lines are separated by "\n" (set STANZA_AS_LINES below to emit one block per line
 * instead). No paragraph joining or line-end hyphen joining is ever applied to verse.
 *
 * The scanned books are re-read from the page images with Tesseract (`tesseract` and poppler's
 * `pdfimages` must be installed the first time; the page text is cached in <rawDir>/tess/). The
 * archive.org scans were made by Google around 2008 and their own OCR text is too poor to use
 * (10–20% of words misread); Tesseract's reading of the same pages is much better, and the
 * remaining misreadings are settled by comparing the copies word by word (majority vote, then
 * dictionary). The vocabulary is the library's transcribed (non-OCR) books plus the KJV, as in
 * build-library-later-writers.mjs.
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LIB = join(ROOT, 'content', 'library');
const STANZA_AS_LINES = false;

// ───────────────────────────── arguments ─────────────────────────────
const argv = process.argv.slice(2);
function takeOpt(name) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
}
const ONLY = takeOpt('--only')?.split(',') || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-10'));
mkdirSync(OUT_DIR, { recursive: true });

// ───────────────────────────── downloads ─────────────────────────────
function rawPath(sub, url) {
  const p = join(RAW, sub);
  if (!existsSync(p)) {
    if (!url) throw new Error(`missing ${p}`);
    mkdirSync(dirname(p), { recursive: true });
    console.log(`  downloading ${url}`);
    execFileSync('curl', ['-sS', '-L', '--fail', '--retry', '3', '-m', '900', '-o', p + '.part', url], { stdio: 'inherit' });
    execFileSync('mv', [p + '.part', p]);
  }
  return p;
}
const ccelSrc = (work) => rawPath(`ccel/${work.replace('/', '_')}.xml`, `https://ccel.org/ccel/${work}.xml`);
const gutSrc = (n) => rawPath(`gut/pg${n}.txt`, `https://gutenberg.pglaf.org/cache/epub/${n}/pg${n}.txt`);
const iaPdf = (id) => rawPath(`pdf/${id}.pdf`, `https://archive.org/download/${id}/${id}.pdf`);
/** Tesseract's reading of every page image of an archive.org PDF; pages separated by "\f". */
function tessPages(id) {
  const out = join(RAW, 'tess', `${id}.txt`);
  if (!existsSync(out)) {
    const pdf = iaPdf(id);
    mkdirSync(dirname(out), { recursive: true });
    const tmp = mkdtempSync(join(tmpdir(), 'tess-'));
    console.log(`  reading the page images of ${id} with tesseract (a few minutes)`);
    execFileSync('pdfimages', ['-png', pdf, join(tmp, 'p')]);
    const pages = readdirSync(tmp).filter((f) => f.endsWith('.png')).sort();
    const texts = pages.map((f) => {
      try { return execFileSync('tesseract', [join(tmp, f), '-'], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }).toString(); } catch { return ''; }
    });
    rmSync(tmp, { recursive: true, force: true });
    writeFileSync(out, texts.join('\n\f\n'));
  }
  return readFileSync(out, 'utf8').split('\f');
}

// ───────────────────────────── shared helpers ─────────────────────────────
const textOf = (x) => (typeof x === 'string' ? x : x.text);
function writeBook(book) {
  const ordered = {
    id: book.id, title: book.title, author: book.author, year: book.year, category: book.category,
    description: book.description, source: book.source, license: 'public-domain',
    chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  for (const c of ordered.chapters) for (const x of c.blocks) if (!textOf(x).trim()) throw new Error(`${book.id}: empty block in ${c.title}`);
  const json = JSON.stringify(ordered);
  const path = join(OUT_DIR, `${book.id}.book`);
  writeFileSync(path, json + '\n');
  console.log(`  → ${path}: ${ordered.chapters.length} chapters, ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB`);
  if (Buffer.byteLength(json) > 6 * 1024 * 1024) console.warn('  ! larger than 6 MB');
}
/** A stanza (array of lines) as blocks. */
function stanza(lines) {
  const ls = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!ls.length) return [];
  return STANZA_AS_LINES ? ls.map((text) => ({ t: 'v', text })) : [{ t: 'v', text: ls.join('\n') }];
}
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
/** Straight quotes to typographic ones; an apostrophe that begins an elided word stays ’. */
function smartQuotes(s) {
  return s
    .replace(/(^|[\s(\[—–-])'(?=(tis|twas|twere|twill|twould|gainst|mid|midst|mongst|em|neath|scape|tween|twixt|cause|bout)\b)/gi, '$1’')
    .replace(/(^|[\s(\[—–-])"(?=\S)/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s(\[—–-])'(?=\S)/g, '$1‘').replace(/'/g, '’');
}
/** "CAIN and ABEL" → "Cain and Abel" (small capitals in the original). */
function unshout(s) {
  return s.replace(/\b[A-Z][A-Z’']+\b/g, (w) => (ROMAN_RE.test(w) && w.length <= 4 ? w : w[0] + w.slice(1).toLowerCase()));
}

// ───────────────────────────── vocabulary ─────────────────────────────
let VOCAB = null;
/** Word counts from transcribed (non-OCR) books in the library and the KJV. */
function vocab() {
  if (VOCAB) return VOCAB;
  VOCAB = new Map();
  const add = (s) => { for (const w of s.toLowerCase().match(/[a-z]+/g) || []) VOCAB.set(w, (VOCAB.get(w) || 0) + 1); };
  const mine = new Set(BOOKS.map((b) => b.id));
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || mine.has(f.replace(/\.book$/, ''))) continue;
    try {
      const b = JSON.parse(readFileSync(join(LIB, f), 'utf8'));
      if (/archive\.org|textcreationpartnership|quod\.lib|hathitrust/.test(b.source || '')) continue;
      for (const c of b.chapters || []) for (const x of c.blocks) add(textOf(x));
    } catch { /* ignore */ }
  }
  const kjvDir = join(ROOT, 'content', 'bible', 'kjv', 'books');
  for (const f of readdirSync(kjvDir)) for (const ch of JSON.parse(readFileSync(join(kjvDir, f), 'utf8')).chapters) for (const v of ch) add(v);
  return VOCAB;
}
const known = (w, min = 2) => (vocab().get(w.toLowerCase()) || 0) >= min;

// ═════════════════════════════ Olney Hymns (CCEL ThML) ═════════════════════════════
// CCEL's ThML marks each hymn (<hymn>) with its author, its title (<argument>), its Scripture
// text (<scripRef>) and its stanzas (<verse>/<l>), so the hymns are read directly rather than
// through ccel-to-library.mjs (which would keep only the stanza lines).
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
const stripTags = (s) => decode(s.replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
/** CCEL's tidy-ups that read oddly: "first–born" (en dash for a hyphen). */
const ccelTidy = (s) => s.replace(/(?<=[A-Za-z])–(?=[A-Za-z])/g, '-').replace(/\s+([,;:.!?])/g, '$1');

const BIBLE_ABBR = {
  Gen: 'Genesis', Ex: 'Exodus', Exod: 'Exodus', Lev: 'Leviticus', Num: 'Numbers', Deut: 'Deuteronomy', Josh: 'Joshua', Judg: 'Judges', Ruth: 'Ruth',
  '1Sam': '1 Samuel', '2Sam': '2 Samuel', '1Ki': '1 Kings', '2Ki': '2 Kings', '1Kgs': '1 Kings', '2Kgs': '2 Kings', '1Chr': '1 Chronicles', '2Chr': '2 Chronicles',
  Ezra: 'Ezra', Neh: 'Nehemiah', Esth: 'Esther', Job: 'Job', Ps: 'Psalm', Psa: 'Psalm', Prov: 'Proverbs', Pr: 'Proverbs', Eccl: 'Ecclesiastes', Ecc: 'Ecclesiastes',
  SS: 'Song of Solomon', Song: 'Song of Solomon', Isa: 'Isaiah', Is: 'Isaiah', Jer: 'Jeremiah', Lam: 'Lamentations', Ezek: 'Ezekiel', Eze: 'Ezekiel', Dan: 'Daniel', Hos: 'Hosea',
  Joel: 'Joel', Amos: 'Amos', Obad: 'Obadiah', Jonah: 'Jonah', Jon: 'Jonah', Mic: 'Micah', Nah: 'Nahum', Hab: 'Habakkuk', Zeph: 'Zephaniah', Hag: 'Haggai',
  Zech: 'Zechariah', Zec: 'Zechariah', Mal: 'Malachi', Mt: 'Matthew', Matt: 'Matthew', Mk: 'Mark', Mark: 'Mark', Lk: 'Luke', Luke: 'Luke', Jn: 'John', John: 'John',
  Acts: 'Acts', Ac: 'Acts', Rom: 'Romans', '1Cor': '1 Corinthians', '2Cor': '2 Corinthians', Gal: 'Galatians', Eph: 'Ephesians', Php: 'Philippians', Phil: 'Philippians',
  Col: 'Colossians', '1Thess': '1 Thessalonians', '2Thess': '2 Thessalonians', '1Tim': '1 Timothy', '2Tim': '2 Timothy', Tit: 'Titus', Phlm: 'Philemon',
  Heb: 'Hebrews', Jas: 'James', '1Pet': '1 Peter', '2Pet': '2 Peter', '1Jn': '1 John', '2Jn': '2 John', '3Jn': '3 John', Jude: 'Jude', Rev: 'Revelation',
};
/** CCEL's "1Cor 9:24 Lk 9:62" / "Gen 25:34; Heb 12:16" → "1 Corinthians 9:24; Luke 9:62". */
function fullRef(r) {
  const out = [];
  for (const m of r.matchAll(/([1-3]?\s?[A-Za-z]+)\.?\s*([\d][\d:,\- ]*)?/g)) {
    const abbr = m[1].replace(/\s/g, '');
    const book = BIBLE_ABBR[abbr] || Object.values(BIBLE_ABBR).find((b) => b.replace(/\s/g, '').toLowerCase() === abbr.toLowerCase());
    if (!book) throw new Error(`olney: unknown Bible book in "${r}"`);
    out.push(`${book} ${(m[2] || '').trim().replace(/,(?=\d)/g, ', ')}`.trim());
  }
  return out.join('; ');
}

// Chapter titles. Book I's sections are the books of the Bible; CCEL files the Isaiah hymns
// (58–65) under the Song of Solomon, so they are split off by hymn number.
const OLNEY_BOOK1 = 'Book I. On Select Passages of Scripture';
const OLNEY_BOOK2 = 'Book II. On Occasional Subjects';
const OLNEY_BOOK3 = 'Book III. On the Spiritual Life';
const OLNEY_SECTIONS = {
  'Book2.SEASONS': 'I. Seasons: New-Year’s Hymns',
  'Book2.NewYear': 'Seasons: Before Annual Sermons to Young People, on New-Year’s Evenings',
  'Book2.NewYear2': 'Seasons: After Sermons to Young People, on New-Year’s Evenings',
  'Book2.CHRISTMS': 'Seasons: Christmas',
  'Book2.YearEnd': 'Seasons: The Close of the Year',
  'Book2.ORDINANC': 'II. Ordinances',
  'Book2.SACRAMNT': 'Ordinances: Sacramental Hymns',
  'Book2.PRAYER': 'Ordinances: On Prayer',
  'Book2.BIBLE': 'Ordinances: On the Scripture',
  'Book2.PROVIDEN': 'III. Providences',
  'Book2.FAST': 'Providences: Fast-Day Hymns',
  'Book2.FUNERAL': 'Providences: Funeral Hymns',
  'Book2.CREATION': 'IV. Creation',
  'Book3.invit': 'I. Solemn Addresses to Sinners',
  'Book3.seeking': 'II. Seeking, Pleading, and Hoping',
  'Book3.conflict': 'III. Conflict',
  'Book3.comfort': 'IV. Comfort',
  'Book3.dedicate': 'V. Dedication and Surrender',
  'Book3.caution': 'VI. Cautions',
  'Book3.praise': 'VII. Praise',
  'Book3.sermon': 'VIII. Short Hymns: Before Sermon',
  'Book3.sermon2': 'VIII. Short Hymns: After Sermon',
  'Book3.glor_pat': 'VIII. Short Hymns: Gloria Patri',
};
const BIBLE_SECTION = (t) => t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/^Ii /, '2 ').replace(/^I /, '1 ').replace(/ Of /, ' of ');
const BOOK_ROMAN = { 1: 'I', 2: 'II', 3: 'III' };

// Titles CCEL's transcription lacks or misreads, checked against the book's own tables of
// contents (kept in the CCEL file) and the hymns themselves.
const OLNEY_TITLE_FIX = {
  '1.22': 'Jehovah-Shalom. The Lord send peace',
  '1.25': 'Hannah; or, The throne of grace',
  '1.80': 'They shall be mine, saith the Lord',
  '2.34': 'Summer-storms',
  '3.1': 'Expostulation',
  '3.6': 'The burdened sinner',
  '3.42': 'The pilgrim’s song',
  '3.77': 'Are there few that shall be saved?',
};
// Scripture references CCEL misreads
const OLNEY_REF_FIX = { 'Ex 15:23-15': 'Ex 15:23-25' };

function olneyHymn(div, bookNo) {
  const n = +/<hymn n="(\d+)"/.exec(div)[1];
  const author = stripTags(/<author[^>]*>([\s\S]*?)<\/author>/.exec(div)[1]);
  const notes = [...div.matchAll(/<note\b[^>]*>([\s\S]*?)<\/note>/g)].map((m) => stripTags(m[1]));
  const outside = div.replace(/<verse\b[\s\S]*?<\/verse>/g, '');
  // the title: the <argument>, or (once) a centred paragraph in its place
  let arg = /<argument[^>]*>([\s\S]*?)<\/argument>/.exec(outside)?.[1] ?? /<p class="Centered"[^>]*>([\s\S]*?)<\/p>/.exec(outside)?.[1] ?? '';
  arg = arg.replace(/<scripRef\b[\s\S]*?<\/scripRef>/g, '');
  let title = ccelTidy(unshout(stripTags(arg))).replace(/\(s\)/g, '').replace(/[.,;:]\s*$/, '').trim();
  title = title.replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/^(Jehovah-\w+),\s*/, '$1. ').replace(/; Or, /, '; or, ');
  title = OLNEY_TITLE_FIX[`${bookNo}.${n}`] ?? title;
  const refs = [...outside.matchAll(/<scripRef\b[^>]*passage="([^"]+)"/g)].map((m) => fullRef(OLNEY_REF_FIX[decode(m[1])] ?? decode(m[1])));
  const cowper = /Cowper/.test(author);
  if (!cowper && !/Newton/.test(author)) throw new Error(`olney: hymn ${bookNo}.${n} author ${author}`);
  const blocks = [{ t: 'h', text: `Hymn ${n}${title ? '. ' + title : ''}${cowper ? ' (Cowper)' : ''}` }];
  if (refs.length) blocks.push({ t: 'sig', text: refs.join('; ') });
  for (const v of div.matchAll(/<verse\b[^>]*>([\s\S]*?)<\/verse>/g)) {
    const lines = [...v[1].matchAll(/<l\b[^>]*>([\s\S]*?)<\/l>/g)].map((m) => ccelTidy(stripTags(m[1])));
    blocks.push(...stanza(lines));
  }
  // Newton's own footnotes: cross-references ("See also …") and one remark; CCEL's word
  // glosses ("welkin: firmament …") are left out.
  const kept = [];
  for (const t of notes) {
    const see = /^See also Book (\d), Hymn (\d+)$/.exec(t);
    if (see) kept.push(`Book ${BOOK_ROMAN[see[1]]}, Hymn ${see[2]}`);
    else if (/^\w+: /.test(t)) continue;
    else blocks.push(t.replace(/\s+/g, ' '));
  }
  if (kept.length) blocks.push(`See also ${kept.join('; ')}.`);
  return { n, cowper, blocks };
}

function buildOlney(spec) {
  const xml = readFileSync(ccelSrc('newton/olneyhymns'), 'utf8');
  const chapters = [];
  // Newton's preface
  const pref = /<div1 type="Preface"[\s\S]*?<\/div1>/.exec(xml)[0];
  const paras = [...pref.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => stripTags(m[1]));
  const sign = paras.splice(paras.findIndex((p) => /^Olney, Bucks/.test(p)));
  chapters.push({ title: 'Preface', blocks: [...paras, sign.slice(0, 2).join(' '), unshout(sign[2]).replace(/\.$/, '')] });
  let hymns = 0, cowpers = 0;
  for (const bookNo of [1, 2, 3]) {
    const book = new RegExp(`<div1 type="Book" n="${bookNo}"[\\s\\S]*?(?=<div1 )`).exec(xml)[0];
    for (const sec of book.matchAll(/<div2 ([^>]*)>([\s\S]*?)<\/div2>/g)) {
      const id = /id="([^"]+)"/.exec(sec[1])[1];
      if (/TOC/.test(id)) continue;
      const secTitle = decode(/title="([^"]+)"/.exec(sec[1])[1]);
      let title = bookNo === 1 ? `${OLNEY_BOOK1} — ${BIBLE_SECTION(secTitle)}` : `${bookNo === 2 ? OLNEY_BOOK2 : OLNEY_BOOK3} — ${OLNEY_SECTIONS[id]}`;
      if (bookNo > 1 && !OLNEY_SECTIONS[id]) throw new Error(`olney: no title for ${id}`);
      let blocks = [];
      for (const d of sec[2].matchAll(/<div3 ([^>]*)>([\s\S]*?)<\/div3>/g)) {
        if (/type="Hymn"/.test(d[1])) {
          const h = olneyHymn(d[2], bookNo);
          if (bookNo === 1 && (h.n === 58 || h.n === 136)) { // Isaiah, Revelation begin
            chapters.push({ title, blocks });
            title = `${OLNEY_BOOK1} — ${h.n === 58 ? 'Isaiah' : 'Revelation'}`;
            blocks = [];
          }
          blocks.push(...h.blocks);
          hymns++; if (h.cowper) cowpers++;
        } else if (/Similar Hymns/.test(d[1])) {
          const lists = [...d[2].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => stripTags(m[1]).replace(/\s+([,.])/g, '$1').replace(/\.$/, ''))
            .map((t) => t.replace(/\b7O\b/g, '70').replace(/^Book (I+)\. Hymn (?=.*,)/, 'Book $1, Hymns ').replace(/^Book (I+)\. Hymn /, 'Book $1, Hymn '));
          blocks.push({ t: 'h', text: 'Similar Hymns' }, `${lists.join('. ')}.`);
        } else throw new Error(`olney: unexpected division ${d[1]}`);
      }
      chapters.push({ title, blocks });
    }
  }
  console.log(`  ${hymns} hymns, ${cowpers} by Cowper`);
  if (hymns !== 348) throw new Error(`olney: expected 348 hymns, found ${hymns}`);
  return { ...spec, chapters };
}

// ═════════════════════════════ The Task (Project Gutenberg) ═════════════════════════════
// Gutenberg #3698 is Henry Morley's edition: his introduction ("H. M.") is left out; Cowper's
// own advertisement and his two footnotes ("—C.") are kept.
function buildTask(spec) {
  const lines = readFileSync(gutSrc(3698), 'utf8').replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => l.trim() === 'THE TASK.');
  const end = lines.findIndex((l) => /^End of Project Gutenberg/.test(l));
  if (start < 0 || end < 0) throw new Error('task: text bounds not found');
  const body = lines.slice(start + 1, end);
  const HEADS = [
    [/^BOOK ([IVX]+)\.$/, null],
    [/^THE DIVERTING HISTORY OF JOHN GILPIN;$/, 'The Diverting History of John Gilpin'],
    [/^AN EPISTLE TO JOSEPH HILL, ESQ\.$/, 'An Epistle to Joseph Hill, Esq.'],
    [/^TO MARY\.$/, 'To Mary'],
  ];
  const BOOK_TITLES = ['The Sofa', 'The Timepiece', 'The Garden', 'The Winter Evening', 'The Winter Morning Walk', 'The Winter Walk at Noon'];
  const tidy = (s) => smartQuotes(s.replace(/--/g, '—').replace(/AE/g, 'Æ').replace(/\s*\*(?=\s|$|[,;.])/g, '').replace(/\s{2,}/g, ' ').trim());
  const chapters = [];
  let cur = null;
  let para = [];
  const flush = () => {
    if (!para.length) return;
    const raw = para.join('\n');
    para = [];
    if (!cur) throw new Error('task: text before the first heading');
    if (/^\S/.test(raw)) {
      // prose: Cowper's advertisement (in brackets), his footnotes, a subtitle
      let t = raw.replace(/\s*\n\s*/g, ' ');
      if (/^\* /.test(t)) { cur.blocks.push({ t: 'q', text: tidy(t.replace(/^\* /, '').replace(/--C\.$/, ' (Cowper’s note.)')) }); return; }
      if (/^\[/.test(t)) t = t.replace(/^\["?|\]$/g, '');
      if (/^[A-Z ,.;]+$/.test(t)) t = t[0] + t.slice(1).toLowerCase();
      cur.blocks.push(tidy(t));
      return;
    }
    cur.blocks.push(...stanza(raw.split('\n').map(tidy)));
  };
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    const head = HEADS.find(([re]) => re.test(l));
    if (head) {
      flush();
      let title = head[1];
      if (!title) {
        const n = fromRoman(head[0].exec(l)[1]);
        const sub = body.slice(i + 1).find((x) => x.trim());
        if (sub.trim().replace(/\.$/, '').toLowerCase() !== BOOK_TITLES[n - 1].toLowerCase()) throw new Error(`task: book ${n} is "${sub}"`);
        i = body.indexOf(sub, i + 1);
        title = `The Task, Book ${roman(n)}. ${BOOK_TITLES[n - 1]}`;
      }
      cur = { title, blocks: [] };
      chapters.push(cur);
      continue;
    }
    if (!l.trim()) flush(); else para.push(l);
  }
  flush();
  return { ...spec, chapters };
}

// ═════════════════════════════ the books ═════════════════════════════
const BOOKS = [
  {
    id: 'olney-hymns', build: buildOlney,
    title: 'Olney Hymns', author: 'John Newton and William Cowper', year: 1779, category: 'hymns',
    description: 'The 348 hymns John Newton and William Cowper wrote for the parish of Olney, in three books — on passages of Scripture, on occasional subjects, and on the spiritual life — with Newton’s preface; among them “Amazing Grace,” “Glorious Things of Thee Are Spoken” and Cowper’s “God Moves in a Mysterious Way.” Cowper’s 67 hymns are marked “(Cowper).” From the 1779 first edition, as transcribed by CCEL (with modernized spelling).',
    source: 'https://ccel.org/ccel/newton/olneyhymns',
  },
  {
    id: 'cowper-the-task', build: buildTask,
    title: 'The Task and Other Poems', author: 'William Cowper', year: 1785, category: 'devotional',
    description: 'Cowper’s long poem in blank verse, begun as a playful “task” on the sofa and growing into six books of country walks, winter evenings and reflections on nature, society and the grace of God; with “John Gilpin,” the “Epistle to Joseph Hill” and “To Mary.” From Henry Morley’s edition (his introduction omitted), as transcribed by Project Gutenberg.',
    source: 'https://www.gutenberg.org/ebooks/3698',
  },
];

for (const spec of BOOKS) {
  if (ONLY && !ONLY.includes(spec.id)) continue;
  console.log(`\n${spec.id}`);
  const book = spec.build(spec);
  writeBook(book);
}
