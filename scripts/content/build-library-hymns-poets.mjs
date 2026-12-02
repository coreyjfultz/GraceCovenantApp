#!/usr/bin/env node
/**
 * build-library-hymns-poets.mjs — Library books of hymns and poems by John Newton, William
 * Cowper and William Williams of Pantycelyn:
 *
 *   olney-hymns                         Olney Hymns (1779), CCEL ThML
 *   cowper-the-task                     The Task and Other Poems (1785), Project Gutenberg #3698
 *   cowper-memoir-of-early-life         Memoir of the Early Life of William Cowper (1816),
 *                                       three archive.org scans (Philadelphia 1816, London 1816
 *                                       first and second editions), re-read with Tesseract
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
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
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
/**
 * Tesseract's reading of every page of an archive.org PDF, as pages of lines
 * { text, x, y, w, h } (pixel boxes, so indentation can be seen). Cached in <rawDir>/tess/.
 * `render`: rasterize the pages at this resolution (for scans stored as layered images);
 * otherwise each page's own (largest) image is read at its scanned resolution.
 */
async function tessPages(id, { render } = {}) {
  const out = join(RAW, 'tess', `${id}.tsv`);
  if (!existsSync(out)) {
    const pdf = iaPdf(id);
    mkdirSync(dirname(out), { recursive: true });
    const tmp = mkdtempSync(join(tmpdir(), 'tess-'));
    console.log(`  reading the pages of ${id} with tesseract (a few minutes)`);
    let images;
    if (render) {
      execFileSync('pdftoppm', ['-r', String(render), '-gray', '-png', pdf, join(tmp, 'p')]);
      images = readdirSync(tmp).filter((f) => f.endsWith('.png')).sort().map((f) => ({ page: +/(\d+)\.png$/.exec(f)[1], file: join(tmp, f) }));
    } else {
      execFileSync('pdfimages', ['-p', '-png', pdf, join(tmp, 'p')]);
      const byPage = new Map();
      for (const f of readdirSync(tmp).filter((f) => f.endsWith('.png'))) {
        const page = +/^p-(\d+)-/.exec(f)[1];
        const size = statSync(join(tmp, f)).size;
        if (!byPage.has(page) || byPage.get(page).size < size) byPage.set(page, { page, file: join(tmp, f), size });
      }
      images = [...byPage.values()].sort((a, b) => a.page - b.page);
    }
    const tsv = new Array(images.length);
    let next = 0;
    const worker = async () => {
      while (next < images.length) {
        const k = next++;
        tsv[k] = await new Promise((res) => execFile('tesseract', [images[k].file, '-', 'tsv'], { env: { ...process.env, OMP_THREAD_LIMIT: '1' }, timeout: 300000, maxBuffer: 1 << 26 }, (err, stdout) => res(err ? '' : stdout)));
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(4, cpus().length)) }, worker));
    rmSync(tmp, { recursive: true, force: true });
    writeFileSync(out, images.map((im, k) => tsv[k].split('\n').slice(1).filter(Boolean).map((l) => `${im.page}\t${l}`).join('\n')).join('\n') + '\n');
  }
  // page → lines
  const pages = new Map();
  for (const row of readFileSync(out, 'utf8').split('\n')) {
    const f = row.split('\t');
    if (f.length < 13 || f[1] !== '5' || !f[12].trim()) continue; // words only
    const [page, , , block, par, line, , x, y, w, h] = f.map(Number);
    if (!pages.has(page)) pages.set(page, new Map());
    const key = `${block}.${par}.${line}`;
    const L = pages.get(page);
    if (!L.has(key)) L.set(key, { words: [], x: Infinity, y: Infinity, r: 0, b: 0, tx: Infinity, tr: 0 });
    const l = L.get(key);
    l.words.push(f[12]); l.x = Math.min(l.x, x); l.y = Math.min(l.y, y); l.r = Math.max(l.r, x + w); l.b = Math.max(l.b, y + h);
    // the edges of the line's real words (not specks read as "-", "|", "_")
    if (/[A-Za-z0-9]{2}|^[AIaO]$/.test(f[12])) { l.tx = Math.min(l.tx, x); l.tr = Math.max(l.tr, x + w); }
  }
  return [...pages.keys()].sort((a, b) => a - b).map((p) => [...pages.get(p).values()]
    .map((l) => ({ text: l.words.join(' '), x: l.tx < Infinity ? l.tx : l.x, y: l.y, w: (l.tr || l.r) - (l.tx < Infinity ? l.tx : l.x), h: l.b - l.y }))
    .sort((a, b) => a.y - b.y));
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

// ═════════════════════════════ OCR consensus ═════════════════════════════
// The scanned books are read from one copy (the "primary", whose paragraphs and verse lines
// give the structure) and corrected word by word against the other readings ("witnesses":
// other copies, or another OCR of the same pages). Each witness's token stream (words and
// punctuation marks) is aligned with the primary's — anchored on word triples that occur once
// in both, with a small edit-distance alignment between anchors — and every token is then
// settled by vote: a word read the same way by most readings wins; failing that, a known word
// beats an unknown one. Punctuation that only one reading has (a speck read as "." or ":") is
// dropped when the others agree it is not there.
const TOKEN_RE = /[A-Za-zÆæſ]+(?:['’][A-Za-z]+)*|\d+(?:st|nd|rd|th|d)?|[.,;:!?()“”‘’"'—–-]/g;
const normTok = (t) => (/[A-Za-z]/.test(t) ? t.toLowerCase().replace(/ſ/g, 's').replace(/[’']/g, "'") : t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/–/g, '-'));
const isWord = (t) => /[A-Za-z0-9]/.test(t);
function tokenize(str, seg = 0) {
  const out = [];
  let last = 0;
  for (const m of str.matchAll(TOKEN_RE)) {
    out.push({ t: m[0], n: normTok(m[0]), sp: m.index === 0 || /\s/.test(str.slice(last, m.index)) || m.index > last, seg });
    last = m.index + m[0].length;
  }
  return out;
}
function editDist(a, b) {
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
/** Align token lists a and b: returns m with m[i] = index in b aligned to a[i], or -1. */
function alignTokens(a, b) {
  const m = new Array(a.length).fill(-1);
  const subCost = (x, y) => {
    if (x.n === y.n) return 0;
    const wx = isWord(x.n), wy = isWord(y.n);
    if (wx !== wy) return 3;
    if (!wx) return 1;
    const d = editDist(x.n, y.n);
    return d <= Math.max(1, Math.ceil(Math.max(x.n.length, y.n.length) / 2)) ? 1 : 2.2;
  };
  const gapCost = (x) => (isWord(x.n) ? 1 : 0.6);
  const dp = (a0, a1, b0, b1) => {
    const R = a1 - a0, C = b1 - b0;
    if (!R || !C) return;
    if (R * C > 4e6) return; // too far apart to align: leave unmatched
    const D = Array.from({ length: R + 1 }, () => new Float32Array(C + 1));
    const T = Array.from({ length: R + 1 }, () => new Uint8Array(C + 1));
    for (let i = 1; i <= R; i++) { D[i][0] = D[i - 1][0] + gapCost(a[a0 + i - 1]); T[i][0] = 1; }
    for (let j = 1; j <= C; j++) { D[0][j] = D[0][j - 1] + gapCost(b[b0 + j - 1]); T[0][j] = 2; }
    for (let i = 1; i <= R; i++) for (let j = 1; j <= C; j++) {
      const s = D[i - 1][j - 1] + subCost(a[a0 + i - 1], b[b0 + j - 1]);
      const u = D[i - 1][j] + gapCost(a[a0 + i - 1]);
      const l = D[i][j - 1] + gapCost(b[b0 + j - 1]);
      if (s <= u && s <= l) { D[i][j] = s; T[i][j] = 0; } else if (u <= l) { D[i][j] = u; T[i][j] = 1; } else { D[i][j] = l; T[i][j] = 2; }
    }
    let i = R, j = C;
    while (i > 0 && j > 0) {
      if (T[i][j] === 0) { if (subCost(a[a0 + i - 1], b[b0 + j - 1]) < 3) m[a0 + i - 1] = b0 + j - 1; i--; j--; } else if (T[i][j] === 1) i--; else j--;
    }
  };
  // anchors: word triples found exactly once in each list
  const grams = (arr) => {
    const g = new Map();
    const ws = []; arr.forEach((x, i) => { if (isWord(x.n)) ws.push(i); });
    for (let k = 0; k + 2 < ws.length; k++) { const key = `${arr[ws[k]].n} ${arr[ws[k + 1]].n} ${arr[ws[k + 2]].n}`; g.set(key, g.has(key) ? -1 : ws[k]); }
    return g;
  };
  const ga = grams(a), gb = grams(b);
  const pairs = [];
  for (const [k, i] of ga) { const j = gb.get(k); if (i >= 0 && j != null && j >= 0) pairs.push([i, j]); }
  pairs.sort((x, y) => x[0] - y[0]);
  // longest increasing subsequence in b
  const tails = [], prevIdx = new Array(pairs.length);
  pairs.forEach((p, k) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][1] < p[1]) lo = mid + 1; else hi = mid; }
    prevIdx[k] = lo ? tails[lo - 1] : -1; tails[lo] = k;
  });
  const chain = [];
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prevIdx[k]) chain.unshift(pairs[k]);
  let pa = 0, pb = 0;
  for (const [i, j] of chain) {
    if (i < pa || j < pb) continue;
    dp(pa, i, pb, j);
    m[i] = j; pa = i + 1; pb = j + 1;
  }
  dp(pa, a.length, pb, b.length);
  return m;
}
/** Is a word (or an elided form like "lov'd", "o'er") in the vocabulary? */
function knownWord(w) {
  if (/^\d+(st|nd|rd|th|d)?$/.test(w)) return true;
  const x = w.toLowerCase().replace(/ſ/g, 's').replace(/’/g, "'");
  if (known(x.replace(/'/g, ''))) return true;
  const parts = x.split("'");
  if (parts.length === 2) {
    const [a, b] = parts;
    if (b === 'd') return known(a + 'ed') || known(a + 'd') || known(a.replace(/y$/, 'ied')) || known(a + 'ied');
    if (b === 'st') return known(a + 'est') || known(a + 'st');
    if (b === 's') return known(a);
    if (b === 'n') return known(a + 'en');
    if (a === 'o' || a === 'th' || a === 'e') return known(b) || ['er', 'en', 'ee'].includes(b);
    return known(a) && known(b);
  }
  return false;
}
/** Segments (paragraphs or verse lines) → one token list; the first token of each segment is
 *  marked `ps` (paragraph start) and every token carries its segment number. */
const segTokens = (segs) => segs.flatMap((s, k) => tokenize(s, k).map((t, j) => ({ ...t, ps: j === 0 })));
/** Tokens → segments, split where `ps` is set (prose) or by segment number (verse). */
function detok(tokens, by = 'ps') {
  const out = [];
  let cur = null, seg = null;
  for (const t of tokens) {
    if (!cur || (by === 'ps' ? t.ps : t.seg !== seg)) { cur = []; out.push(cur); seg = t.seg; }
    cur.push(t);
  }
  return out.map((ts) => ts.map((t, k) => (k && t.sp ? ' ' : '') + t.t).join(''));
}
/** Where the primary lacks a passage a witness has (a page missing from its scan), take the
 *  witness's tokens. Returns the filled token list and the number of tokens taken. */
function fillGaps(prim, wit, min = 8) {
  const m = alignTokens(prim, wit);
  const out = [];
  let taken = 0;
  for (let i = 0; i < prim.length; i++) {
    out.push(prim[i]);
    if (m[i] < 0) continue;
    let k = i + 1;
    while (k < prim.length && m[k] < 0 && k - i < 6) k++;
    if (k >= prim.length || m[k] < 0) continue;
    const run = m[k] - m[i] - 1 - (k - i - 1);
    if (run >= min && run <= 800 && prim[i].n === wit[m[i]].n && prim[k].n === wit[m[k]].n && (isWord(prim[i].n) || isWord(prim[k].n))) {
      // the witness's own tokens between the anchors, after the primary's unmatched ones
      const from = m[i] + 1 + (k - i - 1), to = m[k];
      const seg = prim[i].seg;
      // not noise, and not the witness's reading of words the primary has just after
      const words = wit.slice(from, to).filter((t) => isWord(t.n));
      if (words.filter((t) => knownWord(t.t)).length < words.length * 0.6) continue;
      const after = new Set(prim.slice(k, k + words.length + 4).filter((t) => isWord(t.n)).map((t) => t.n));
      if (words.filter((t) => after.has(t.n)).length >= words.length * 0.5) continue;
      if (process.env.SHOW_FILLS) console.log(`    fill after "${prim.slice(Math.max(0, i - 6), i + 1).map((t) => t.t).join(' ')}": ${wit.slice(from, to).map((t) => t.t).join(' ')} || next: ${prim.slice(k, k + 6).map((t) => t.t).join(' ')}`);
      out.push(...wit.slice(from, to).map((t) => ({ ...t, seg, filled: true })));
      taken += to - from;
    }
  }
  return { tokens: out, taken };
}
/**
 * Settle the primary's tokens against the witnesses' (all from segTokens). In prose mode the
 * paragraph breaks are voted too (a break that most readings show). Returns the token list.
 */
function consensus(prim, wits, label, { prose = false } = {}) {
  prim = prim.slice();
  const maps = wits.map((w) => alignTokens(prim, w));
  const stats = { replaced: 0, dropped: 0, inserted: 0, split: 0, joined: 0, breaks: 0 };
  const out = [];
  const near = (x, y) => editDist(x, y) <= (Math.max(x.length, y.length) > 6 ? 2 : 1);
  const sentenceStart = (i) => i === 0 || prim[i].ps || /^[.?!]$/.test(prim[i - 1].n) || (/^["']$/.test(prim[i - 1].n) && (i < 2 || /^[.?!]$/.test(prim[i - 2].n)));
  // the witness's tokens lying between the readings of the primary's nearest aligned neighbours
  const gapTokens = (k, i, j = i) => {
    const m = maps[k];
    let a = i - 1; while (a >= 0 && m[a] < 0 && i - a < 8) a--;
    let b = j + 1; while (b < prim.length && m[b] < 0 && b - j < 8) b++;
    if (a < 0 || b >= prim.length || m[a] < 0 || m[b] < 0 || m[b] - m[a] > 12) return [];
    return wits[k].slice(m[a] + 1, m[b]);
  };
  const drop = (i) => {
    stats.dropped++;
    const nx = prim[i + 1];
    if (nx) prim[i + 1] = { ...nx, ps: nx.ps || prim[i].ps, sp: nx.sp || prim[i].sp || (isWord(nx.n) && out.length > 0 && isWord(out[out.length - 1].n)) };
  };
  for (let i = 0; i < prim.length; i++) {
    const p = prim[i];
    const reads = maps.map((m, k) => (m[i] >= 0 ? wits[k][m[i]] : null));
    const around = maps.map((m) => (i === 0 || m[i - 1] >= 0) && (i + 1 >= prim.length || m[i + 1] >= 0));
    const absent = reads.filter((r, k) => !r && around[k]).length;
    if (isWord(p.n)) reads.forEach((r, k) => {
      if (r) return;
      const g = gapTokens(k, i).filter((t) => isWord(t.n));
      if (g.length === 1 && (!knownWord(p.t) || near(g[0].n, p.n))) reads[k] = g[0];
    });
    const nAround = around.filter(Boolean).length;
    let ps = p.ps;
    if (prose && i > 0) {
      const aligned = reads.filter(Boolean);
      const yes = (p.ps ? 1 : 0) + aligned.filter((r) => r.ps).length;
      const n = 1 + aligned.length;
      const afterStop = /^[.?!:"'”’]$/.test(prim[i - 1].n);
      const nps = n >= 3 ? yes * 2 > n : n === 2 ? p.ps || (yes >= 1 && afterStop) : p.ps;
      if (nps !== p.ps) stats.breaks++;
      ps = nps;
    }
    if (!isWord(p.n)) {
      // punctuation: drop when the other readings agree it is not there
      const agree = reads.filter((r) => r && r.n === p.n).length;
      const crowded = [prim[i - 1], prim[i + 1]].some((q) => q && /^[.,;:!?]$/.test(q.n) && q.seg === p.seg);
      const nextLower = prim[i + 1] && /^[a-z]/.test(prim[i + 1].t) && prim[i + 1].seg === p.seg;
      const stray = absent >= 2 || (absent === 1 && absent === nAround && (crowded || (nextLower && /[.:‘'"“]/.test(p.t))));
      if (agree === 0 && (wits.length >= 2 ? stray : absent === 1 && crowded)) { prim[i] = { ...p, ps }; drop(i); continue; }
      const alt = reads.filter((r) => r && !isWord(r.n) && r.n !== p.n);
      if (alt.length >= 2 && alt.every((r) => r.n === alt[0].n) && agree === 0) { out.push({ ...p, t: alt[0].t, n: alt[0].n, ps }); stats.replaced++; continue; }
      out.push({ ...p, ps });
      continue;
    }
    const pGood = knownWord(p.t);
    if (process.env.DEBUG_TOK && new RegExp(process.env.DEBUG_TOK).test(p.t)) console.log('    DEBUG', i, JSON.stringify(prim.slice(i - 3, i + 4).map((t) => t.t)), reads.map((r) => r && r.t), maps.map((m) => [m[i - 1], m[i], m[i + 1]]), 'good', pGood, 'around', around);
    // a stray word (a speck read as "j", "ee") that no other reading has
    // a stray word (a speck read as "j", "ee") that no other reading has
    if (reads.every((r) => !r) && nAround >= 1 && absent === nAround && (!pGood || (nAround >= 2 && p.n.length <= 3))) { prim[i] = { ...p, ps }; drop(i); continue; }
    const brokenAfter = !!prim[i + 1] && /^[-—.]$/.test(prim[i + 1].n) && !!prim[i + 2] && isWord(prim[i + 2].n) && !knownWord(prim[i + 2].t);
    if (!pGood || brokenAfter) {
      // the primary ran two words together ("ofmy") or split one ("pre sently")
      let fixed = null;
      if (!pGood) for (const [k, m] of maps.entries()) {
        const j = m[i]; if (j < 0) continue;
        const w = wits[k];
        for (const [x, y] of [[j, j + 1], [j - 1, j]]) {
          if (!w[x] || !w[y] || !isWord(w[x].n) || !isWord(w[y].n)) continue;
          if ((x === j + 0 && m[i + 1] === y) || (y === j && m[i - 1] === x)) continue;
          if (near(w[x].n + w[y].n, p.n) && knownWord(w[x].t) && knownWord(w[y].t)) { fixed = [w[x], w[y]]; break; }
        }
        if (fixed) break;
      }
      if (fixed) {
        const t0 = sentenceStart(i) ? fixed[0].t[0].toUpperCase() + fixed[0].t.slice(1) : fixed[0].t;
        out.push({ ...p, t: t0, n: normTok(t0), ps }, { ...p, t: fixed[1].t, n: fixed[1].n, sp: true, ps: false });
        stats.split++;
        continue;
      }
      // the primary broke one word into pieces ("un com. — tton", "dis- Gfac"): two or three
      // of its words (with marks between) that together make a word another reading has
      let joinedTo = null;
      for (let span = 2, j = i + 1, acc = p.n; span <= 3 && j < prim.length && j - i <= 5; j++) {
        const q = prim[j];
        if (q.seg !== p.seg) break;
        if (!isWord(q.n)) { if (/^[-.—,:]$/.test(q.n)) continue; break; }
        acc += q.n;
        const cands = [];
        for (let x = i; x <= j; x++) maps.forEach((m, k) => { if (m[x] >= 0) cands.push(wits[k][m[x]]); });
        maps.forEach((m, k) => cands.push(...gapTokens(k, i, j)));
        const wn = cands.find((r) => r && isWord(r.n) && r.n.length >= 3 && near(acc, r.n) && knownWord(r.t) && !knownWord(q.t) + !knownWord(p.t) >= 1 && !(knownWord(p.t) && p.n === r.n));
        if (wn) { joinedTo = { wn, j }; break; }
        span++;
      }
      if (joinedTo) {
        const { wn, j } = joinedTo;
        const t = sentenceStart(i) || /^[A-Z]/.test(wn.t) && /^[A-Z]/.test(p.t) ? wn.t[0].toUpperCase() + wn.t.slice(1) : wn.t.toLowerCase() === wn.t ? wn.t : wn.t;
        out.push({ ...p, t, n: normTok(t), ps }); stats.joined++;
        if (prim[j + 1] && j + 1 < prim.length) prim[j + 1] = { ...prim[j + 1], sp: prim[j + 1].sp || true };
        i = j; continue;
      }
    }
    // words: votes by normalized form
    const votes = new Map();
    const add = (tok, w) => { if (!tok || !isWord(tok.n)) return; const v = votes.get(tok.n) || { n: 0, tok }; v.n += w; votes.set(tok.n, v); };
    add(p, 1.01); // the primary wins ties
    reads.forEach((r) => add(r, 1));
    const ranked = [...votes.values()].sort((x, y) => y.n - x.n);
    let pick = p;
    const top = ranked[0];
    const freq = (w) => vocab().get(w.toLowerCase().replace(/[’']/g, '')) || 0;
    if (top.tok !== p && top.n >= 2 && (knownWord(top.tok.t) || !pGood)) pick = top.tok; // majority
    else if (pGood && !reads.some((r) => r && r.n === p.n)) {
      // two readings, both words: a common word misread as a rare one ("may pot think", "te you")
      const alt = reads.filter((r) => r && isWord(r.n) && knownWord(r.t) && editDist(r.n, p.n) === 1 && freq(r.t) >= 30 * Math.max(1, freq(p.t)));
      if (alt.length && alt.every((r) => r.n === alt[0].n)) pick = alt[0];
    }
    else if (!pGood) {
      const goods = ranked.filter((v) => v.tok !== p && knownWord(v.tok.t) && (v.n >= 2 || editDist(v.tok.n, p.n) <= Math.max(2, Math.ceil(p.n.length / 2))));
      if (goods.length && (goods.length === 1 || goods[0].n > goods[1].n)) pick = goods[0].tok;
      else if (!goods.length) {
        // no reading is a known word: one letter misread in one of them ("Jeaus" → "Jesus")?
        const fixes = /^[A-Z]/.test(p.t) && !sentenceStart(i) ? [] : ranked.map((v) => repairWord(v.tok.t)).filter((t) => knownWord(t) && editDist(t.toLowerCase(), p.n) <= 2);
        if (fixes.length && fixes.every((t) => t.toLowerCase() === fixes[0].toLowerCase())) pick = { t: fixes[0], n: normTok(fixes[0]) };
      }
    }
    if (pick === p && !pGood && !(/^[A-Z]/.test(p.t) && !/^I[a-z]/.test(p.t) && !sentenceStart(i))) {
      // no other reading to go by: two common words run together ("toentertain")
      const SHORT_OK = new Set(['a', 'i', 'an', 'as', 'at', 'be', 'by', 'do', 'he', 'if', 'in', 'is', 'it', 'me', 'my', 'no', 'of', 'on', 'or', 'so', 'to', 'up', 'us', 'we']);
      const c = (w) => vocab().get(w) || 0;
      let best = null;
      for (let k = 1; k < p.n.length; k++) {
        const x = p.n.slice(0, k), y = p.n.slice(k);
        if ((x.length < 3 && !SHORT_OK.has(x)) || (y.length < 3 && !SHORT_OK.has(y))) continue;
        const sc = Math.min(c(x), c(y));
        if (sc >= 10 && (!best || sc > best.sc)) best = { sc, x: p.t.slice(0, k), y: p.t.slice(k) };
      }
      if (best) {
        out.push({ ...p, t: best.x, n: normTok(best.x), ps }, { ...p, t: best.y, n: normTok(best.y), sp: true, ps: false });
        stats.split++;
        continue;
      }
    }
    if (pick !== p) {
      let t = pick.t.replace(/ſ/g, 's');
      // capital or not: as most readings of this word have it (the primary breaks a tie)
      const same = reads.filter((r) => r && r.n === pick.n);
      const up = same.filter((r) => /^[A-Z]/.test(r.t)).length + (/^[A-Z]/.test(p.t) ? 0.5 : 0);
      const capital = sentenceStart(i) || /^[A-Z][A-Z]/.test(p.t) || up * 2 > same.length + 0.5;
      t = capital ? t[0].toUpperCase() + t.slice(1) : /^[A-Z][a-z’']*$/.test(t) ? t.toLowerCase() : t;
      out.push({ ...p, t, n: normTok(t), ps }); stats.replaced++;
    } else out.push({ ...p, ps });
    // a word the other readings (at least two) all have right after this one, which the primary lacks
    if (i + 1 < prim.length) {
      const ins = maps.map((m, k) => (m[i] >= 0 && m[i + 1] >= 0 ? (m[i + 1] === m[i] + 2 ? wits[k][m[i] + 1] : m[i + 1] === m[i] + 1 ? 'none' : null) : null)).filter(Boolean);
      const w = ins[0];
      const ok = w && w !== 'none' && ins.every((x) => x !== 'none' && x.n === w.n) && isWord(w.n) && knownWord(w.t) && w.n !== p.n && w.n !== prim[i + 1].n && w.n !== out[out.length - 1]?.n;
      if (ok && (ins.length >= 2 || (ins.length === 1 && /^(i|a|the|of|to|and|in|he|it|is|was|my|me|be|by|as|at|that|not|this)$/.test(w.n)))) { out.push({ ...w, sp: true, seg: p.seg, ps: false }); stats.inserted++; }
    }
  }
  console.log(`  ${label}: ${prim.length} tokens; ${stats.replaced} replaced, ${stats.split} split, ${stats.joined} joined, ${stats.dropped} dropped, ${stats.inserted} inserted${prose ? `, ${stats.breaks} paragraph breaks changed` : ''} (${wits.length} other reading${wits.length > 1 ? 's' : ''})`);
  return out;
}

/** Last tidy-up of a settled prose paragraph: spacing round punctuation, quotation marks,
 *  doubled words, words still broken at an old line end ("per- persuaded"). */
const NEVER_DOUBLED = new Set(['i', 'a', 'an', 'the', 'and', 'of', 'to', 'in', 'my', 'me', 'is', 'it', 'was', 'now', 'he', 'his', 'for', 'with', 'on', 'at', 'by', 'not', 'be']);
function tidyProse(t) {
  t = t.replace(/\b([A-Za-z]+)(?:-+[.:,]?\s*-*|\s+-\s*|-\.?\s+)([A-Za-z]+)\b/g, (m, a, b) => {
    if (!/-/.test(m) || /^[A-Za-z]+-[A-Za-z]+$/.test(m)) return m;
    if (knownWord(a + b)) return /^[A-Z]/.test(b) && !/^[A-Z]/.test(a) ? a + b.toLowerCase() : a + b;
    if (b.toLowerCase().startsWith(a.toLowerCase()) && knownWord(b)) return b;
    if (knownWord(a) && knownWord(b)) return `${a}-${b}`;
    return m;
  });
  t = t.replace(/\b([A-Za-z]+)(?:- [“"‘]|—)([A-Za-z]+)\b/g, (m, a, b) => (b.toLowerCase().startsWith(a.toLowerCase()) && knownWord(b) ? b : m));
  t = t.replace(/(?<=[a-z,;] )(Of|Own|And|The|To|In|That|It|Is|Was|With|For|By|From)\b(?! [A-Z])/g, (w) => w.toLowerCase());
  t = t.replace(/\b([A-Za-z]+) \1\b/gi, (m, a) => (NEVER_DOUBLED.has(a.toLowerCase()) ? a : m));
  t = t.replace(/ +([,.;:!?])/g, '$1').replace(/([,.;:!?])(?=[A-Za-z])/g, (m, c, off) => (/\d/.test(t[off - 1]) ? m : c + ' '))
    .replace(/[“"] +/g, '“').replace(/ +”/g, '”').replace(/\s*—\s*/g, '—').replace(/—-+|-+—/g, '—')
    .replace(/([.,;:!?])\s*[.,;:]+(?=\s|$)/g, '$1').replace(/^[\s.,;:'’‘-]+/, '').replace(/\s{2,}/g, ' ');
  t = smartQuotes(t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")).trim();
  // specks read as a full stop or a quotation mark in mid-sentence ("laughed at. his stories",
  // "this long” interval", "persuade ‘myself")
  t = t.replace(/\b([a-z]{2,}|a)\. (?=[a-z]{2,})/g, (m, w) => (/^(viz|ver|ch|chap|vol|ibid|ie|eg|pp|ff|cf|esq|sen|jun)$/.test(w) ? m : `${w} `))
    .replace(/\b(of|a|the|to|in|and|my|his|her|with|for|by|from|at|an|into|upon|our|their|your|its)\. (?=[A-Z][a-z])/g, '$1 ');
  if ((t.match(/“/g) || []).length !== (t.match(/”/g) || []).length) t = t.replace(/(?<=[a-z,;]) [“”](?=[a-z])|(?<=[a-z])” (?=[a-z])/g, ' ');
  t = t.replace(/(?<=[a-z,;] )‘(?=[a-z]+[\s,;.])(?![^’]*’)/g, '');
  return t;
}

/** One confusable-letter substitution that turns an unknown word into a common known one. */
const OCR_SUBS = [['a', 's'], ['rn', 'm'], ['m', 'rn'], ['c', 'e'], ['e', 'c'], ['o', 'e'], ['e', 'o'], ['a', 'o'], ['o', 'a'], ['h', 'b'], ['b', 'h'], ['u', 'n'], ['n', 'u'], ['i', 'l'], ['l', 'i'], ['f', 's'], ['s', 'f'], ['l', 't'], ['t', 'l'], ['ii', 'u'], ['li', 'h'], ['cl', 'd'], ['ri', 'n'], ['in', 'm'], ['ni', 'm'], ['v', 'y'], ['y', 'v'], ['t', 'f'], ['f', 't'], ['e', 'a'], ['a', 'e'], ['c', 'o'], ['i', 'r'], ['r', 'i'], ['tb', 'th'], ['fh', 'sh'], ['ft', 'st'], ['fl', 'sl'], ['ff', 'ss'], ['fi', 'si']];
function repairWord(w, min = 5) {
  if (knownWord(w) || w.length < 3) return w;
  const cands = new Map();
  const lw = w.toLowerCase();
  for (const [a, b] of OCR_SUBS) {
    for (let i = lw.indexOf(a); i >= 0; i = lw.indexOf(a, i + 1)) {
      const c = lw.slice(0, i) + b + lw.slice(i + a.length);
      const n = vocab().get(c) || 0;
      if (n >= min) cands.set(c, n);
    }
  }
  const ranked = [...cands].sort((x, y) => y[1] - x[1]);
  if (!ranked.length || (ranked[1] && ranked[1][1] * 3 > ranked[0][1])) return w;
  const r = ranked[0][0];
  return /^[A-Z]/.test(w) ? r[0].toUpperCase() + r.slice(1) : r;
}

// ═════════════════════════════ scanned books ═════════════════════════════
/** Strip scanning specks a line begins or ends with ("_", "|", "~", "¢" …). */
const SPECK = '_|~¢©®•■«»';
function despeck(t) {
  let prev;
  do {
    prev = t;
    t = t.trim()
      .replace(/\s+[_|~¢©®•■«»{}\\\[\]]+$/, '').replace(/\s+[-.,:;'`!*=]$/, '').replace(/[_|~¢©®•■«»]+$/, '')
      .replace(/^[_|~¢©®•■«»{}\\]+\s*/, '').replace(/^[-.,:;'`!*=]\s+/, '');
  } while (t !== prev);
  return t.replace(/\s[_|~¢©®•■«»]+(?=\s)/g, '');
}
/**
 * The prose of a scanned copy between two lines, as paragraphs: running heads, page numbers and
 * printer's signatures dropped, line-end hyphens rejoined, paragraph breaks from indentation.
 */
function scanProse(pages, { start, startAfter, end, headRe = /^$/ }) {
  const lines = [];
  for (const [pi, pg] of pages.entries()) {
    const body = pg.filter((l) => l.text.replace(/[^A-Za-z]/g, '').length >= 2 || /\d/.test(l.text));
    if (!body.length) continue;
    const hs = body.map((l) => l.h).sort((a, b) => a - b);
    const medH = hs[hs.length >> 1];
    // the text block: where most lines begin and end; a line outside it, or one whose few
    // letters are spread thin, is noise from the page edge or the gutter
    const med = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
    const long = body.filter((l) => l.text.length > 20);
    const blockL = long.length ? med(long.map((l) => l.x)) : 0, blockR = long.length ? med(long.map((l) => l.x + l.w)) : 1e9;
    const dens = long.length ? med(long.map((l) => l.text.replace(/[^A-Za-z]/g, '').length / l.w)) : 0;
    const lastLong = body.findLastIndex((l) => l.text.length > 20);
    body.forEach((l, k) => {
      const t = l.text.trim();
      const letters = t.replace(/[^A-Za-z]/g, '').length;
      if (k === 0 && !/^[A-Z]+\.?$/.test(t) && (/^[\W\dIVXLCivxlcoOSs$&]{1,6}$/.test(t) || headRe.test(t) || (t.length < 30 && /\d/.test(t) && letters < 12))) return; // running head / page number
      if (k === body.length - 1 && t.length <= 6 && l.x > 400) return; // signature mark
      if (letters < 3 && t.length < 8) return; // a speck
      const realWord = (t.match(/[A-Za-z]{3,}/g) || []).some((w) => knownWord(w)) || /^[A-Z]{4,}\.?$/.test(t) || /\d{3}/.test(t);
      // a line of mostly non-words ("i ll a we _ a oe a aaa") is noise
      const ws = t.match(/[A-Za-z]{2,}/g) || [];
      if (ws.length >= 3 && ws.filter((w) => knownWord(w)).length / ws.length < (k === body.length - 1 || k === 0 ? 0.6 : 0.4)) { if (process.env.SHOW_JUNK) console.log(`    junk p${pi}: ${t}`); return; }
      if (long.length >= 5 && !realWord && (l.x > blockR - medH || l.x + l.w < blockL + medH || (letters / l.w < dens * 0.4 && letters < 12) || (k > lastLong && l.w < (blockR - blockL) * 0.3 && letters < 5))) { if (process.env.SHOW_JUNK) console.log(`    junk p${pi}: ${t}`); return; }
      // indentation, measured against the neighbouring lines (pages are often a little skewed)
      const near = body.slice(Math.max(1, k - 4), k + 5).filter((m) => m !== l).map((m) => m.x).sort((a, b) => a - b);
      const ref = near.length ? near[near.length >> 1] : l.x;
      const nearR = body.slice(Math.max(1, k - 4), k + 5).filter((m) => m !== l).map((m) => m.x + m.w).sort((a, b) => a - b);
      const refR = nearR.length ? nearR[nearR.length >> 1] : l.x + l.w;
      if (process.env.SHOW_PAGE && new RegExp(process.env.SHOW_PAGE).test(t)) console.log(`    p${pi} k${k}: ${despeck(t)}`);
      lines.push({ text: despeck(t), indent: l.x - ref > medH * 0.45, short: refR - (l.x + l.w) > medH * 1.5, page: pi });
    });
  }
  let i0 = lines.findIndex((l) => start.test(l.text));
  if (i0 < 0 && startAfter) { i0 = lines.findLastIndex((l) => startAfter.test(l.text)) + 1; if (i0 > 0) console.log(`    (opening not in this copy; starting after ${startAfter})`); else i0 = -1; }
  if (i0 < 0) throw new Error(`scan: start ${start} not found`);
  let i1 = lines.findIndex((l, k) => k > i0 && end.test(l.text));
  if (i1 < 0) i1 = lines.length;
  const paras = [];
  let cur = '';
  const part = lines.slice(i0, i1);
  for (const [k, l] of part.entries()) {
    const prev = part[k - 1];
    if (k && cur && (l.indent || (prev.short && /[.!?:”"’]$/.test(prev.text) && /^[“"‘]?[A-Z]/.test(l.text)))) { paras.push(cur); cur = ''; }
    if (!cur) { cur = l.text; continue; }
    // a word broken at the line end: "provi-" / "dences"; the hyphen is often misread as ":", "." or "="
    const hy = /([A-Za-z]+)([-:.=~¬]|-[-.:,=~]+)$/.exec(cur);
    const nx = /^[‘'`"]?([a-z]+)/.exec(l.text);
    if (hy && nx) {
      const joined = hy[1] + nx[1];
      const both = knownWord(hy[1]) && knownWord(nx[1]);
      const rest = l.text.replace(/^[‘'`"]/, '');
      // keep the hyphen when both halves are words and the joined form is not ("shoe-buckles")
      if (hy[2][0] === '-') cur = knownWord(joined) || !both ? cur.slice(0, cur.length - hy[2].length) + rest : cur.slice(0, cur.length - hy[2].length) + '-' + rest;
      else if (knownWord(joined) || !both) cur = cur.slice(0, cur.length - hy[2].length) + rest;
      else cur += ' ' + l.text;
    } else cur += ' ' + l.text;
  }
  if (cur) paras.push(cur);
  return paras;
}

const MEMOIR_FIXES = [
  ['the gatcheF at my back, I Was taken', 'the satchel at my back, I was taken'],
  ['was 80 soabandoneda a wretch', 'was so abandoned a wretch'],
  ['which could not avoid putting upon this dream ts 7', 'which I could not avoid putting upon this dream.'],
  ['prop ounce', 'pronounce'],
  ['and fimity quite out of sight, my ateention was suddenly culled', 'and family quite out of sight, my attention was suddenly called'],
  ['At appeared to me', 'It appeared to me'],
  ['by G: d’s own hand', 'by God’s own hand'],
  ['It was long before thought', 'It was long before I thought'],
  ['tee of these appointments', 'The patentee of these appointments'],
  ['left the coach upon the Tower Wharf', 'I left the coach upon the Tower Wharf'],
  ['remember, about this time', 'I remember, about this time'],
  ['soon as we were left alone', 'As soon as we were left alone'],
  ['flung the phial window. This impulse, hay-.3ag served', 'flung the phial out of the window. This impulse, having served'],
  ['the 2th of the 3rd of Romans', 'the 25th of the 3rd of Romans'],
  ['that the reader. “cannot Overlook them.', 'that the reader cannot overlook them.'],
];
// Memoir of the Early Life of William Cowper: three 1816 printings scanned by Google — the
// London first edition (primary; its scan is complete), the London second edition and the
// Philadelphia edition (whose scans lack some pages).
const MEMOIR_COPIES = ['memoirearlylife02cowpgoog', 'memoirearlylife03cowpgoog', 'memoirearlylife01cowpgoog'];
const MEMOIR_HEAD = /^\W*(\d+\s*)?(MEMOIR|PREFACE|APPENDIX|PREPACE|PREFA)/i;
async function buildMemoir(spec) {
  const copies = [];
  for (const id of MEMOIR_COPIES) copies.push(await tessPages(id));
  const part = (start, end, startAfter) => copies.map((pages, k) => { const r = scanProse(pages, { start, end, startAfter, headRe: MEMOIR_HEAD }); if (process.env.SHOW_PARA) console.log(`    copy ${k + 1}: ${r.length} paras, match: ${r.filter((t) => new RegExp(process.env.SHOW_PARA).test(t)).map((t) => t.slice(0, 80)).join(" || ")}`); return r; });
  const settle = (texts, label) => {
    if (process.env.DUMP_COPIES) texts.forEach((t, k) => writeFileSync(join(RAW, `${label}-copy${k + 1}.txt`), t.join('\n\n')));
    let [prim, ...wits] = texts.map(segTokens);
    for (const [k, w] of wits.entries()) {
      const f = fillGaps(prim, w);
      if (f.taken) console.log(`  ${label}: ${f.taken} tokens the first copy lacks taken from copy ${k + 2}`);
      prim = f.tokens;
    }
    return detok(consensus(prim, wits, label, { prose: true })).map(tidyProse).filter((t) => /[a-z]{2}/.test(t));
  };
  let paras = settle(part(/recollect, that till/, /^APPENDIX|^Extracts from Mr|^N[oO]\.\s*I[,.:]?\s*$/, /July 4, 18/), 'memoir');
  // paragraph clean-up: noise fragments out; a paragraph that stops mid-sentence joins the next
  paras = paras.filter((t) => t.split(/\s+/).length >= 3 || /[.!?”]$/.test(t));
  for (let k = 0; k + 1 < paras.length; k++) {
    if (!/[.!?:;”’"—)]$/.test(paras[k]) && /^[a-z]/.test(paras[k + 1])) { paras[k] += ' ' + paras[k + 1]; paras.splice(k + 1, 1); k--; }
  }
  paras = paras.map((t) => t.replace(/\bJ\b(?! [A-Z]\.)/g, 'I').replace(/^IT cannot/, 'I cannot').replace(/\bI I\b/g, 'I')
    .replace(/“’\s*(?=[A-Z])/g, '“').replace(/“’\s*(?=[a-z])/g, ''));
  // misreadings all the copies share or that no vote could settle, corrected from the context
  // and the other copies' readings
  for (const [a, b] of MEMOIR_FIXES) {
    const k = paras.findIndex((t) => t.includes(a));
    if (k < 0) { console.warn(`  ! memoir fix not applied: ${a}`); continue; }
    paras[k] = paras[k].replace(a, b);
  }
  for (let k = 1; k < paras.length; k++) if (/^[a-z]/.test(paras[k]) && !/[.!?:”]$/.test(paras[k - 1])) { paras[k - 1] += ' ' + paras[k]; paras.splice(k, 1); k--; }
  // chapters at the turns of the story
  const CH = [
    [null, 'Childhood, Westminster and the Temple'],
    [/^By this time, my patrimony/, 'The Clerkship and the Temptation'],
    [/^To this moment I had felt no concern/, 'Conviction of Sin'],
    [/^My brother instantly observed the change/, 'At St. Albans: Despair and Deliverance'],
    [/^I now employed my brother to seek out/, 'Cambridge and Huntingdon'],
  ];
  const chapters = [];
  for (const t of paras) {
    const c = CH.find(([re], k) => k > 0 && re.test(t));
    if (c || !chapters.length) chapters.push({ title: (c || CH[0])[1], blocks: [] });
    chapters[chapters.length - 1].blocks.push(t);
  }
  if (chapters.length !== CH.length) throw new Error(`memoir: ${chapters.length} chapters (a chapter opening was not found)`);
  return { ...spec, chapters };
}
// William Williams's English hymns, from the 1859 London reprint of both collections (one
// scan, read with Tesseract and checked against archive.org's own OCR of the same pages); the
// Gloria in Excelsis hymns are also checked against the 1772 Carmarthen printing (long s).
const HOSANNAH = 'hosannahtosonda00willgoog';
const GLORIA_1772 = 'bim_eighteenth-century_gloria-in-excelsis-or-h_williams-william_1772';
const iaText = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);
/** The long s read as "f": "fhall" → "shall" where only the s-form is a word. */
function longS(text) {
  return text.replace(/[A-Za-zſ]+/g, (w) => {
    w = w.replace(/ſ/g, 's');
    if (knownWord(w) || !/f/.test(w)) return w;
    const fs = [...w.matchAll(/f/g)].map((m) => m.index).slice(0, 4);
    let best = null;
    for (let mask = 1; mask < 1 << fs.length; mask++) {
      const c = [...w]; fs.forEach((at, k) => { if (mask & (1 << k)) c[at] = 's'; });
      const v = c.join('');
      if (knownWord(v) && (!best || (vocab().get(v.toLowerCase()) || 0) > (vocab().get(best.toLowerCase()) || 0))) best = v;
    }
    return best || w;
  });
}
/** Verse pages → lines with stanza breaks (a wider gap, or a stanza number) and page breaks. */
function verseLines(pages, { from, to }) {
  const out = [];
  for (const [pi, pg] of pages.entries()) {
    let lines = pg.filter((l) => /[A-Za-z]{2}/.test(l.text) || /^\W*\d+\W*$/.test(l.text.trim()));
    if (!lines.length) continue;
    // running head: a page number in brackets, or the collection's name
    if (/^\W*[\dIl]{1,3}\W*$/.test(lines[0].text.trim()) || /^Gloria in Excelsis, ?(&|d)c/i.test(lines[0].text.trim())) lines = lines.slice(1);
    const pitches = lines.slice(1).map((l, k) => l.y - lines[k].y).filter((d) => d > 0).sort((a, b) => a - b);
    const pitch = pitches.length ? pitches[Math.floor(pitches.length * 0.3)] : 90;
    lines.forEach((l, k) => {
      const t = l.text.trim();
      const letters = t.replace(/[^A-Za-z]/g, '').length;
      if (letters < 2 && !/^\d+$/.test(t)) return;
      const ws = t.match(/[A-Za-z]{2,}/g) || [];
      if (ws.length >= 2 && ws.filter((w) => knownWord(w)).length / ws.length < 0.34 && letters < 25) return; // noise
      out.push({ text: t, x: l.x, y: l.y, h: l.h, page: pi, gap: k === 0 ? 'page' : l.y - lines[k - 1].y > pitch * 1.45 });
    });
  }
  const i0 = out.findIndex((l) => from.test(l.text));
  const i1 = out.findIndex((l, k) => k > i0 && to.test(l.text));
  if (i0 < 0) throw new Error(`verse: start ${from} not found`);
  return out.slice(i0, i1 < 0 ? out.length : i1);
}
/** First lines from a collection's index: "XIV. Look yonder to the cursed Tree, ...... 14". */
function indexFirstLines(lines) {
  return lines.map((l) => /^[\W]*[IVXLCl1|]{1,8}[.,:]?\s+([A-Z][^.]*?[A-Za-z!?’,;]+)[ ,;.!?]*(\.{2,}|…|\s\.\s|$)/.exec(l.text)).filter(Boolean).map((m) => m[1].replace(/[,;]\s*$/, ''));
}
/**
 * Split verse lines into hymns: a heading line opens each ("HYMN XII." or "XII. Contentment."),
 * stanzas break at a wider gap or a stanza number. Returns [{ head, notes, stanzas }].
 */
function verseHymns(lines, { headRe, firstRe, count, label }) {
  const hymns = [];
  let cur = null, st = null;
  for (const [k, l] of lines.entries()) {
    let t = l.text;
    if (headRe.test(t) && l.x > 150) {
      cur = { head: t, notes: [], stanzas: [] }; hymns.push(cur); st = null;
      continue;
    }
    // a hymn whose heading was misread: its first stanza (numbered 1) begins after one that has ended
    if (firstRe && firstRe.test(t) && cur && cur.stanzas.length >= 2 && !(lines[k - 1] && headRe.test(lines[k - 1].text))) {
      cur = { head: '', notes: [], stanzas: [] }; hymns.push(cur); st = null;
    }
    if (!cur) continue;
    if (/^\(.*\)\W*$/.test(t) && !cur.stanzas.length) { cur.notes.push(t); continue; }
    if (/^[*†]\s/.test(t) || /^\* /.test(t)) { cur.footnote = (cur.footnote || '') + t; continue; }
    if (/^(FINIS|INDEX)\W*$/.test(t)) continue;
    const num = /^(\d{1,2}|[lI])[.,]?\s+(?=[A-Z‘“'(])/.exec(t);
    if (num) t = t.slice(num[0].length);
    if (!st || num || l.gap === true) { st = []; cur.stanzas.push(st); }
    st.push(t);
  }
  console.log(`  ${label}: ${hymns.length} hymns found (expected ${count})`);
  return hymns;
}
/** Small capitals in the 1859 reprint read as "GoD", "Gop", "JEsus", "Lorp": plain forms. */
const smallCaps = (t) => t
  .replace(/\bG[Oo][DdPp]\b/g, 'God').replace(/\bG[Oo][DdPp]’s\b/g, 'God’s')
  .replace(/\bJ[Ee][Ss][UuVv][Ss]\b/g, 'Jesus').replace(/\bJESUS\b/g, 'Jesus').replace(/\bJHSUS\b/g, 'Jesus')
  .replace(/\bCHRIST\b/g, 'Christ').replace(/\bJEHOVAH\b/g, 'Jehovah').replace(/\bL[Oo][Rr][DdPp]\b/g, 'Lord').replace(/\bL[Oo][Rr][DdPp]’s\b/g, 'Lord’s')
  .replace(/\bCANAAN\b/g, 'Canaan').replace(/\bZION\b/g, 'Zion').replace(/\bSION\b/g, 'Sion').replace(/\bSATAN\b/g, 'Satan');
/** A hymn number read from an OCR'd numeral ("XIL" → 12), or null. */
function readRoman(t) {
  const m = /^(?:HY\s?MN\W*)?([IVXLCivxlc1l|tT]+)/.exec(t.replace(/^[\W_]+/, ''));
  if (!m) return null;
  const r = m[1].replace(/[1l|tT]/g, 'I').toUpperCase().replace(/IIL$/, 'III').replace(/IL$/, 'II');
  return ROMAN_RE.test(r) ? fromRoman(r) : null;
}
// Lines whose first (or last) word the 1859 scan cuts off at the page edge, read from the page
// images and, for Gloria in Excelsis, the 1772 printing. A line of the text is replaced by the
// one here whose other words it shares.
const EDGE_FIXES = [
  // Hosannah, pp. 4–5, 13
  'Earth, Hell profound, and horrid Death', 'Such Weight immense of Wrath divine', 'Sure this the Sweat, and this the Blood',
  'Here Treasure lies, who ever hath', 'And yet professes still to be', 'He stays himself upon the Rock', 'Where envious Satan, Death, or Hell',
  'Come Sinners, then in numerous Throngs,', 'To Jesus wretched as ye are,', 'Nor qualify, nor first compose', 'Which would you do a thousand Times,',
  'Come then a Sinner as thou art,', 'And thou shalt find th’ atoning Blood', 'Lov’d and embrac’d my guilty Soul',
  'If Wealth’s our Aim, the more we seek', 'Ambition blind disturbs our Rest,', 'Thus wearied of the carnal Mind,', 'And nothing wish beside Thyself,',
  'Had I the World and all its Wealth,', 'Without Thyself the greatest Bliss,', 'My heavy-laden Soul would wish', '’Tis only Thou that can compose',
  'Tho’ Millions daily enter thro’,', 'And soon with Pleasure or Regret,', 'And hear that awful Word pronounc’d,', 'O! How could mortal Man appear',
  'Had not Salvation been reveal’d', 'My guilty Head He can defend',
  // Gloria in Excelsis, pp. 5, 7, 11, 15, 37
  'And let me wander in the Shade', 'Feed me with that delicious Feast,', 'Which all my Troubles, Pain, and Woes,', 'Within the Bounds of dying Love',
  'In endless Mazes, till the Dawn', 'Those Scenes my happy Thoughts shall fill,', 'The Tumults of the lower Sphere,', 'I trace a mournful dreary Ground,',
  'Scorched, and weary, I long to see', 'No living Streams of Peace and Joy,', 'But Thorns and Briars here breed', 'Th’ Egyptian Stream, curs’d in our Fall,',
  'That raise our Passions to a Flame', 'And here we travel Day by Day,', 'Refresh’d and strength’ned by thy Grace', 'T’ encounter all we meet.',
  'And climb high Rocks impendent up', 'Tho’ thousand Perils meet thy Face', 'Those fearful Waters deep, are found,', 'On Trial, to be Rills.',
  'When flowing Torrents in the Night', 'O’er Rocks impendent fall,', 'We, fearful Pilgrims, dread our Fate,', 'And tremble over all.',
  'But when the dawning of the Day,', 'And glimmering Light draws near,', 'Celestial Ardour warms our Faith,', 'And mitigates our Fear.',
  'And quash the Haughtiness of Foes', 'That would obstruct my Way.', 'Thou on the Cross hast publickly,', 'Made them an open Shame;',
  'And to thy glorious Self procur’d', 'An everlasting Name.', 'Thou hast encounter’d Death and Hell,', 'In all their Strength and Might;',
  'And purchas’d to thy chosen Race', 'Th’ eternal Bliss a Right.', 'Thou hast paid the Ransom to the full,', 'Upon the cursed Tree;',
  'And I, a Pris’ner, daily wait', 'My glorious Liberty.',
  'From thy dear Face one glorious Ray', 'Will chace my Troubles more away,', 'Than all the innumerable Springs', 'Of Nature, or of earthly Things.',
  'Thy blissful Smiles my Soul renew,', 'And all my Passions strong subdue,', 'Chace all the Darkness of the Night,', 'And put my Doubts to total Flight.',
  'These Blessings on my Soul bestow,', 'And I’ll resign the Things below,', 'Myself, and all, shall ever be', 'Devoted, sacred, Lord, to thee.',
  'Into whose Arms I may resign', 'This longing, gaping Soul of mine?', 'Its empty Joys, its golden Stores,', 'Its Riches on the Indian Shores,',
  'Its Glories in the highest Kind,', 'Are only Trifles to my Mind.', 'In vain they tempt, in vain they try,', 'My drooping Soul to satisfy,',
  'They allure in vain to their Embrace,', 'While Jesus hides his lovely Face.', 'O visit me, eternal Dove!', 'And from my Soul all Doubts remove;',
  'Rise Morning Star, illustrious, bright,', 'And dissipate the Shades of Night.', 'I long to see that happy Day,', 'When all my Fears are gone away;',
  'Love drops in Blood from every Vein,', 'Love is the Spring of all his Pain,', 'Here, Jesus, I shall ever stay,', 'And spend my longing Hours away,',
  'Think on thy bleeding Wounds and Pain,', 'And contemplate thy Woes again.', 'The Rage of Satan and of Sin,', 'Of Foes without, and Fears within,',
  'Shall ne’er my conq’ring Soul remove,', 'Or from thy Cross, or from thy Love.', 'Secur’d from Harms beneath thy Shade,', 'Where Death and Hell shall ne’er invade,',
  'Nor Sinah, with its thund’ring Noise,', 'Shall e’er disturb my happier Joys.', 'O, unmolested happy Rest!', 'Where inward Fears are all suppress’d,',
  'There I shall love, and live secure,', 'And patiently my Cross endure.', 'Joys that allure the Mind to stray', 'Out of the safe, the narrow Way.',
  'Whatever Treasures Princes boast,', 'In Western or on Eastern Coast,', 'Too mean to love, too weak t’ impart', 'True Satisfaction to my Heart.',
  'Sinners, here is Abundance,', 'Streams that heals the wounded Spirit,', 'Then ten Thousand Silver Trumpets', 'Now the living Branch of Jesse',
  'And the Negro, and the Indian,', 'Now shall cease and wholly vanish', 'Jesus, the Desire and Object', 'Come unto the living Fountain,',
  'Hear the Call, and do not squander',
];
const edgeKey = (words) => words.map((w) => w.toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean).join(' ');
const EDGE_INDEX = EDGE_FIXES.map((f) => { const w = f.split(/\s+/); return { f, start: edgeKey(w.slice(1)), end: edgeKey(w.slice(0, -1)) }; });
function edgeFix(line) {
  const w = line.split(/\s+/);
  if (w.length < 3) return line;
  const ks = edgeKey(w.slice(1)), ke = edgeKey(w.slice(0, -1)), kall = edgeKey(w);
  for (const e of EDGE_INDEX) {
    const tol = (k) => Math.max(1, Math.floor(k.length / 12));
    const firstOdd = !knownWord(w[0].replace(/[^A-Za-z’']/g, '')) || /^[^A-Za-z]/.test(w[0]) || w[0].length <= 2;
    const lastOdd = !knownWord(w[w.length - 1].replace(/[^A-Za-z’']/g, ''));
    if ((e.start.length >= 16 || (firstOdd && e.start.length >= 10)) && (editDist(ks, e.start) <= tol(e.start) || editDist(kall, e.start) <= tol(e.start))) return e.f;
    if (lastOdd && e.end.length >= 12 && editDist(ke, e.end) <= tol(e.end)) return e.f;
  }
  return line;
}
/** Single misreadings the readings could not settle, checked against the page images. */
const LINE_FIXES = [
  [/\bJE8U’s\b/, 'Jesu’s'], [/nailed to the 1$/, 'nailed to the Tree'], [/could not flo$/, 'could not flow'], [/\bJEsuUs\b/, 'Jesus'],
  [/^‘0! could/, 'O! could'], [/to be found 2$/, 'to be found?'], [/^‘7 /, ''], [/, 6 Lamb,/, ', O Lamb,'], [/the Blood -$/, 'the Blood'],
  [/^Rhe strong/, 'The strong'], [/^HY should my wand wand’ring Feet find E$/, 'Why should my wand’ring Feet find Rest'],
  [/, ce\.$/, ', &c.'], [/, 3c\.$/, ', &c.'], [/^RIERNAL /, 'Eternal '], [/^Oath’d in human/, 'Cloath’d in human'], [/ 1s /, ' is '],
  [/(\w),? c\.$/, '$1, &c.'],
  // first lines whose large initial the scan lost (from the book's index)
  [/^R’D with the World and all it’s vain$/, 'Tir’d with the World and all it’s vain'], [/^L RD, when I make/, 'Lord, when I make'],
  [/^\(Go\? of Mercy, only Saviour,$/, 'God of Mercy, only Saviour,'], [/^under the Burden$/i, 'Lord, I groan under the Burden'], [/^age, and complain;$/i, 'Of my Bondage, and complain;'],
  [/^LL the wide immense Creation,$/, 'All the wide immense Creation,'], [/^ARK! the Voice/, 'Hark! the Voice'], [/^TIE’D with a trifling World,$/, 'Tir’d with a trifling World,'],
  [/^Am daunted all the Day$/, 'I am daunted all the Day'], [/^Could I but abide$/, 'O could I but abide'], [/^World,$/, 'O miserable World,'],
  [/^HAV’N be amaz’d!/, 'Heav’n be amaz’d!'], [/^M God and my Saviour, my Comfort and$/, 'My God and my Saviour, my Comfort and All,'], [/^WAKE, my Soul, and rise$/, 'Awake, my Soul, and rise'],
  [/^EHOLD /, 'Behold '], [/Earth and Mai:$/, 'Earth and Main;'], [/crucifyd/, 'crucify’d'], [/DELIV’RBER|DELIV’RER/g, 'Deliv’rer'], [/ [0-9]{1,2},?$/, ''],
];
/** Line openings whose first letter the page edge cut off, where only one word fits. */
const CLIPPED_START = { Nd: 'And', Ind: 'And', Ut: 'But', Vhere: 'Where', Vhen: 'When', Vith: 'With', Vho: 'Who', Vhat: 'What', Vhy: 'Why', Vhose: 'Whose', Vhile: 'While', Nill: 'Will', Hou: 'Thou', Hy: 'Thy', Hine: 'Thine', Hat: 'That', Hen: 'Then', Ince: 'Since', Ow: 'How', Hro: 'Thro', Ere: null, OT: null };
/** A word cut off at the page edge ("Deatl", "Vhere", "ind"): the likeliest word it was. */
function edgeRepair(w, atStart) {
  if (atStart && CLIPPED_START[w]) return CLIPPED_START[w];
  if (knownWord(w) || w.length < 2) return w;
  const c = (x) => vocab().get(x.toLowerCase()) || 0;
  const cands = new Map();
  const add = (x) => { if (x && /^[A-Za-z’']+$/.test(x) && knownWord(x)) cands.set(x, c(x.replace(/[’']/g, ''))); };
  const ABC = 'abcdefghijklmnopqrstuvwxyz';
  if (atStart) {
    const body = w.replace(/^[^A-Za-z]+/, '');
    add(body.length >= 3 ? body : null);
    for (const ch of ABC) { add(ch.toUpperCase() + body); add(ch.toUpperCase() + body.slice(1)); add(ch.toUpperCase() + body.slice(2)); }
  } else {
    const body = w.replace(/[^A-Za-z]+$/, '');
    for (const ch of ABC) { add(body + ch); add(body.slice(0, -1) + ch); for (const ch2 of ABC) add(body + ch + ch2); }
  }
  const ranked = [...cands].sort((x, y) => y[1] - x[1]);
  if (!ranked.length || (ranked[1] && ranked[1][1] * 2 > ranked[0][1])) return w;
  return ranked[0][0];
}
// Hosannah's hymns: title, the note under it, and the first line (from the book's index; the
// scan loses the large initial of each first line and misreads some headings).
const HOSANNAH_HYMNS = [
  ['A Passion Hymn', 'From the Welsh, No. 223.', 'Be still, my Soul, love and behold'],
  ['Welcome to Jesus', null, 'My Saviour is my only Life'],
  ['Love Unspeakable', null, 'The enormous Load of human Guilt'],
  ['Faith in Jesus', null, 'Lord, I have put my Trust in Thee'],
  ['Matt. xi. 28, 29', null, 'Come heavy laden, come and rest'],
  ['The Atonement', null, 'My Soul thou art immerg’d in Sin'],
  ['The Crucifixion', 'From the Welsh, No. 198.', 'My Soul, thy dear Redeemer see'],
  ['The Omnipotency and Mercy of God the Strength of Faith', null, 'Thou great Omnipotent, who can'],
  ['Isaiah ii. 11', null, 'Jesus alone we will exalt'],
  ['Communion with God', null, 'Mount up, my Soul, and humbly seek'],
  ['Christ the King of Glory', null, 'Who is the King of Glory? Who!'],
  ['Contentment', null, 'Why should Ambition proud and vain'],
  ['Death', null, 'The Gate of horrid Death stands ope'],
  ['The Cross', null, 'Look yonder to the cursed Tree'],
  ['The Second Part', null, 'Ye Sons of Men, lift up your Heads'],
  ['God alone', null, 'It is enough, I am content'],
  ['Longing for Communion with God', null, 'My God, my God! who art my all'],
  ['The Second Part', null, 'Would’st Thou divide the wat’ry Clouds'],
  ['The Third Part', null, 'What is the World, and what is Life'],
  ['Jesus the greatest Treasure', null, 'Jesus my Saviour reigns above'],
  ['Isaiah ii. 16, 17, 18, 19, &c.', null, 'The Loftiness of Man shall be'],
  ['The Wonders of redeeming Love', null, 'Lord, how to sing the glorious Theme'],
  ['The Second Part', null, 'All hail divine mysterious Plan'],
  ['Free Grace', 'From the Welsh, No. 80.', 'Thou, Who bestowest Pardon free'],
  ['Christ all in all', 'From the Same, No. 75.', 'No Object here of any Kind'],
  ['The Second Part', 'From the Same.', 'He is my Leader and my Guide'],
  ['A Prayer for Grace', null, 'Come Holy Spirit, now descend'],
  ['The best Treasure', 'From the Welsh, No. 234.', 'Gloomy Darkness now approaches'],
  ['The Wonders of Redemption', 'From the Same, No. 196.', 'Behold Omnipotence itself'],
  ['Jesus dying and conquering', 'From the Same, No. 197.', 'Amaze, my Soul, and yonder see'],
  ['The Second Part', 'From the Same.', 'More sad or glorious is’t to see'],
  ['1 Pet. iv. 7. The End of all Things is at Hand', 'From the Welsh.', 'The Moon and all her Train surrounding'],
  ['Cant. iv. 8', null, 'How long shall I not bid adieu'],
  ['Rejoicing in Hopes of Victory', 'From the Welsh, No. 128.', 'Look my Soul, unto the Mountain'],
  ['A Prayer for Grace', null, 'Thou great Redeemer of Mankind'],
  ['Heaven', null, 'When once I pass the Gulph of Death'],
  ['The World a Desart', null, 'The World, wherein we dwell'],
  ['The Sinner’s Petition', null, 'Thou Arbiter of Life and Death'],
  ['The Turns of Fate call for redeeming Comforts', null, 'How shocking is the Scene?'],
  ['Breathing after God', null, 'Lord, do descend and visit me'],
  ['Against Fear. Psalm xxvii. 3', null, 'Jesus the Saviour reigns'],
  ['Jesus All in All', null, 'Jesus, my Saviour, is enough'],
  ['The Mysteries of Divine Love', null, 'Thou great Redeemer of Mankind'],
  ['Faith, from Psalm xlvi. 1, 2, 3, &c.', null, 'If the Creation were defac’d'],
  ['Hope against Hope', null, 'My Soul, and dost Thou fear to die?'],
  ['A Prayer for Strength', null, 'Jesus the God who reigns above'],
  ['The Fear of Death', null, 'Lord, how shall I a filthy Wretch'],
  ['Communion with God', null, 'Let the Remainder of my Days'],
  ['How long wilt Thou hide thy Face from me? Psalm xiii. 1', null, 'Lord Jesus, whose unfathom’d Love'],
  ['Blood cleansing', null, 'Thou great Jehovah, eternal Mind'],
  ['A Prayer for Communion', null, 'Not on the World, it’s Wealth, or Friends'],
];
const HOSANNAH_TITLES = HOSANNAH_HYMNS.map((h) => h[0]);
/** Split Hosannah's lines into hymns by finding each hymn's first line in turn. */
function hosannahHymns(lines) {
  const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
  const words = (t) => t.split(/\s+/).map(norm).filter(Boolean);
  const starts = [];
  let pos = 0;
  for (const [, , first] of HOSANNAH_HYMNS) {
    const key = words(first).slice(1, 5);
    let at = -1;
    for (let i = pos; i < lines.length && at < 0; i++) {
      const lw = words(lines[i].text);
      let hit = 0;
      for (const k of key) if (lw.some((w) => w === k || (k.length > 4 && editDist(w, k) <= 1))) hit++;
      if (hit >= Math.min(3, key.length)) at = i;
    }
    if (at < 0) throw new Error(`hosannah: first line "${first}" not found`);
    starts.push(at); pos = at + 1;
  }
  return HOSANNAH_HYMNS.map(([title, note, first], k) => {
    let body = lines.slice(starts[k], k + 1 < starts.length ? starts[k + 1] : lines.length);
    // the next hymn's heading lines (number and title, the "(From the Welsh …)" note)
    if (k + 1 < HOSANNAH_HYMNS.length) {
      const [t2, n2] = HOSANNAH_HYMNS[k + 1];
      const tw = new Set(words(`${t2} ${n2 || ''}`));
      while (body.length > 1) {
        const last = body[body.length - 1];
        const lw = words(last.text);
        if (lw.length && (lw.filter((w) => tw.has(w)).length / lw.length >= 0.4 || /^\(|^[IVXLC]{1,7}[.,]/.test(last.text))) body = body.slice(0, -1); else break;
      }
    }
    const h = { head: title, notes: note ? [note] : [], stanzas: [] };
    let st = null;
    body.forEach((l, j) => {
      let t = l.text;
      if (/^[*†] /.test(t) || /^(FINIS|INDEX)\W*$/.test(t)) return;
      const num = /^(\d{1,2}|[lI])[.,]?\s+(?=[A-Z‘“'(])/.exec(t);
      if (num) t = t.slice(num[0].length);
      if (j === 0) t = first + (/[,;:.!?]\s*$/.exec(t)?.[0].trim() || (/[?!]$/.test(first) ? '' : ','));
      if (!st || num || l.gap === true) { st = []; h.stanzas.push(st); }
      st.push(t);
    });
    return h;
  });
}
async function buildWilliams(spec) {
  const pages = await tessPages(HOSANNAH);
  const google = readFileSync(iaText(HOSANNAH), 'utf8');
  const g1772 = longS((await tessPages(GLORIA_1772, { render: 400 })).map((pg) => pg.map((l) => l.text).join('\n')).join('\n'));
  const googleHos = google.slice(google.indexOf('A Pa'), google.indexOf('FINIS'));
  const googleGlo = google.slice(google.indexOf('Gloria in Excelsis^ dc') > 0 ? google.indexOf('Gloria in Excelsis^ dc') : google.lastIndexOf('Gloria in Excelsis'));
  const hosLines = verseLines(pages, { from: /^I\. A Passion Hymn/, to: /^INDEX\.?$/ });
  const gloLines = verseLines(pages, { from: /^HYMN I\.$/, to: /^INDEX\.?$/ });
  const allLines = pages.flatMap((pg) => pg);
  const index = indexFirstLines(allLines);
  const collections = [
    { name: 'Hosannah to the Son of David', lines: hosLines, headRe: /^[IVXLC](?:[IVXLCl1|fFtT]{0,6}[.,:]|[IVXLCl1|]{1,6}[.,:]?)\s+[A-Z(]/, firstRe: /^[1l|\]}{\[]\s?(?![a-z])\S/, count: 51, wits: [googleHos] },
    { name: 'Gloria in Excelsis', lines: gloLines, headRe: /^HY\s?MN\b/, count: 72, wits: [googleGlo, g1772] },
  ];
  const chapters = [];
  for (const col of collections) {
    const hymns = col.name === 'Gloria in Excelsis' ? verseHymns(col.lines, { headRe: col.headRe, count: col.count, label: col.name }) : hosannahHymns(col.lines);
    // numbers: as read where they fit the sequence, else the next in turn
    // numbered in sequence; Gloria's hymn XXX ("Let me spend each precious Hour") is on a page
    // missing from the 1859 scan, so the hymn after XXIX ("Lord, I groan under the Burden") is XXXI
    let n = 0;
    for (const h of hymns) { n++; if (col.name === 'Gloria in Excelsis' && n === 30) n++; h.n = n; }
    if (col.name === 'Gloria in Excelsis' && !/Burden/.test(hymns[29].stanzas.flat().slice(0, 2).join(' '))) throw new Error('gloria: hymn XXXI is not where expected');
    if (hymns.length !== (col.name === 'Gloria in Excelsis' ? 71 : 51)) throw new Error(`${col.name}: ${hymns.length} hymns`);
    // stanzas the page layout ran together: split at the hymn's usual stanza length
    for (const h of hymns) {
      const lens = h.stanzas.map((st) => st.length).filter((x) => x > 1);
      const mode = [...new Set(lens)].sort((x, y) => lens.filter((v) => v === y).length - lens.filter((v) => v === x).length)[0];
      if (mode) h.stanzas = h.stanzas.flatMap((st) => (st.length > mode && st.length % mode === 0 ? Array.from({ length: st.length / mode }, (_, k) => st.slice(k * mode, (k + 1) * mode)) : [st]));
      // a one-line "stanza" left over from a page break belongs to the stanza before
      h.stanzas = h.stanzas.reduce((acc, st) => { if (st.length === 1 && acc.length && mode && acc[acc.length - 1].length < mode) acc[acc.length - 1].push(...st); else acc.push(st); return acc; }, []);
    }
    // the first line's large initial is usually lost: restore its first word from the index
    if (col.name === 'Gloria in Excelsis') for (const h of hymns) {
      const first = h.stanzas[0]?.[0];
      if (!first) continue;
      const fw = first.split(/\s+/);
      const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
      let best = null;
      for (const ix of index) {
        const iw = ix.split(/\s+/);
        for (let j = 1; j <= 2 && j < fw.length; j++) for (let k = 1; k <= 2 && k < iw.length; k++) {
          let m = 0; while (j + m < fw.length && k + m < iw.length && norm(fw[j + m]) === norm(iw[k + m])) m++;
          if (m >= Math.min(3, fw.length - j) && (!best || m > best.m)) best = { m, j, k, iw };
        }
      }
      if (best) h.stanzas[0][0] = [...best.iw.slice(0, best.k), ...fw.slice(best.j)].join(' ');
      else h.stanzas[0][0] = first.replace(/^[^A-Za-z(‘“]+/, '');
    }
    // settle the words against the other readings, line by line
    const segs = [];
    for (const h of hymns) for (const st of h.stanzas) for (const l of st) segs.push(l.replace(/[<>{}|\\^*_~■•]/g, ' ').replace(/\s+/g, ' ').trim());
    const bySeg = new Map();
    const toks = consensus(segTokens(segs), col.wits.map((w) => segTokens([w])), col.name);
    for (const t of toks) { if (!bySeg.has(t.seg)) bySeg.set(t.seg, []); bySeg.get(t.seg).push(t); }
    // witnesses as word lists with an index of word triples (for the page-edge repairs)
    const witWords = col.wits.map((w) => {
      const raw = (w.match(/[A-Za-z’']+/g) || []);
      const n = raw.map((x) => x.toLowerCase().replace(/[^a-z]/g, ''));
      const idx = new Map();
      for (let q = 0; q + 3 <= n.length; q++) { const k = `${n[q]} ${n[q + 1]} ${n[q + 2]}`; idx.set(k, idx.has(k) ? null : q); }
      return { raw, idx };
    });
    let si = 0;
    const blocksOf = (h) => {
      const out = [];
      for (const st of h.stanzas) {
        const ls = [];
        const part = /^PART\s+([IVXL]+)\.?$/i.exec(st[0]?.trim() || '');
        if (part) { out.push({ t: 'h', text: `Part ${part[1].toUpperCase()}` }); st.shift(); si++; }
        for (let k = 0; k < st.length; k++, si++) {
          const ts = bySeg.get(si) || [];
          let line = ts.map((t, q) => (q && t.sp ? ' ' : '') + t.t).join('');
          // words cut off at the page edge: first what another reading has before (after) the
          // same three words, then the likeliest word
          const ws = line.split(' ');
          const nw = (x) => (x || '').toLowerCase().replace(/[^a-z]/g, '');
          if (ws.length >= 4) {
            const w0 = ws[0].replace(/[^A-Za-z’']/g, '');
            if (w0 && (!knownWord(w0) || CLIPPED_START[w0] !== undefined || w0.length <= 2 && !/^(I|O|A|My|He|In|To|Be|No|So|Ye|We|Or|If|As|At|By|Do|Go|Is|It|Me|Of|On|Up|Us)$/.test(w0))) {
              const key = ws.slice(1, 4).map(nw).join(' ');
              for (const wt of witWords) {
                const at = wt.idx.get(key);
                if (at != null && at > 0) { const cand = wt.raw[at - 1]; if (knownWord(cand) && cand.length >= w0.length) { ws[0] = ws[0].replace(w0, /^[a-z]/.test(cand) ? cand[0].toUpperCase() + cand.slice(1) : cand); break; } }
              }
            }
            const L = ws.length - 1, wz = ws[L].replace(/[^A-Za-z’']/g, '');
            if (wz && !knownWord(wz)) {
              const key = ws.slice(L - 3, L).map(nw).join(' ');
              for (const wt of witWords) {
                const at = wt.idx.get(key);
                if (at != null && wt.raw[at + 3]) { const cand = wt.raw[at + 3]; if (knownWord(cand) && cand.toLowerCase().startsWith(wz.toLowerCase().slice(0, 2))) { ws[L] = ws[L].replace(wz, cand); break; } }
              }
            }
          }
          if (ws.length) { ws[0] = ws[0].replace(/^([^A-Za-z]*)([A-Za-z’']+)/, (m, pre, w) => pre + edgeRepair(w, true)); const L = ws.length - 1; ws[L] = ws[L].replace(/([A-Za-z’']+)([^A-Za-z]*)$/, (m, w, post) => edgeRepair(w, false) + post); }
          line = ws.join(' ').replace(/ +([,.;:!?])/g, '$1').replace(/^[^A-Za-z(‘“'"]+/, '');
          line = smallCaps(smartQuotes(line.replace(/[“”]/g, '"').replace(/[‘’]/g, "'"))).replace(/([A-Za-z])- (?=[A-Z])/g, '$1 ');
          const lw = line.match(/[A-Za-z]{2,}/g) || [];
          line = edgeFix(line);
          for (const [re, to] of LINE_FIXES) line = line.replace(re, to);
          if (/Collection, 1774|Divine Poems, is not|publication of Gloria|taken from the Welsh of W|translated by the Author|^From Matt\.|^Luke xxii/.test(line)) continue;
          if (lw.length && lw.some((w) => knownWord(w) && w.length > 2)) ls.push(line.replace(/^[a-z]/, (ch) => ch.toUpperCase()));
        }
        out.push(...stanza(ls));
      }
      return out;
    };
    const title = (h) => {
      if (process.env.SHOW_HEADS) console.log('HEAD', h.n, h.head, '/', h.stanzas[0]?.[0]);
      const t = col.name === 'Gloria in Excelsis' ? (/Passion/.test(h.head) ? 'The Passion' : '') : HOSANNAH_TITLES[h.n - 1];
      return `Hymn ${roman(h.n)}${t ? '. ' + t : ''}`;
    };
    const per = col.name === 'Gloria in Excelsis' ? 12 : 13;
    for (let k = 0; k < hymns.length; k += per) {
      const group = hymns.slice(k, k + per);
      const blocks = [];
      if (k === 0 && col.name === 'Hosannah to the Son of David') blocks.push('Hosannah to the Son of David; or, Hymns of Praise to God, for our glorious Redemption by Christ. Some few translated from the Welsh Hymn-Book, but mostly composed on new Subjects. By William Williams. Bristol: printed by John Grabham, 1759.');
      if (k === 0 && col.name === 'Gloria in Excelsis') blocks.push('Gloria in Excelsis; or, Hymns of Praise to God and the Lamb. By W. Williams. Carmarthen: printed for the Author by John Ross, 1772.', { t: 'sig', text: '“After this I beheld, and, lo, a great multitude, which no man could number, of all nations, and kindreds, and people, and tongues, stood before the throne, and before the Lamb, clothed with white robes, and palms in their hands; and cried with a loud voice, saying, Salvation to our God which sitteth upon the throne, and unto the Lamb.” — Revelation 7:9, 10' });
      for (const h of group) {
        blocks.push({ t: 'h', text: title(h) });
        for (const note of h.notes) blocks.push(note.replace(/[*†]/g, '').replace(/^\(|\)\W*$/g, '').replace(/[.\s]+$/, '').trim() + '.');
        if (col.name === 'Gloria in Excelsis' && /Passion/.test(h.head)) blocks.push('From Matt. xxvi. xxvii. Mark xiv. xv. Luke xxii. xxiii. John xviii. xix.');
        blocks.push(...blocksOf(h));
        if (h.footnote && /Whitefield|WHITEFIELD|WaITEFIELD|Collection|taken from the Welsh/.test(h.footnote)) blocks.push('This hymn, taken from the Welsh of W. Williams, appeared in Mr. Whitefield’s Collection, 1774, two years after the publication of Gloria in Excelsis; but whether translated by the author, or W. Evans, the translator of Pritchard’s Divine Poems, is not quite certain. (Note in the 1859 reprint.)');
      }
      chapters.push({ title: `${col.name}: Hymns ${roman(group[0].n)}–${roman(group[group.length - 1].n)}`, blocks });
    }
  }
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
  {
    id: 'cowper-memoir-of-early-life', build: buildMemoir,
    title: 'Memoir of the Early Life of William Cowper', author: 'William Cowper', year: 1816, category: 'biography',
    description: 'Cowper’s own account, written for his friends after his recovery, of his schooldays and years in the Temple, the despair and attempts on his life that came with his appointment to the House of Lords in 1763, his conversion under Dr. Cotton’s care at St. Albans through Romans 3:25, and his settling at Huntingdon with the Unwins. From a scan of the 1816 Philadelphia edition, checked against two copies of the 1816 London edition (the first and second editions).',
    source: 'https://archive.org/details/memoirearlylife02cowpgoog',
  },
  {
    id: 'williams-pantycelyn-english-hymns', build: buildWilliams,
    title: 'Hymns of Praise: Hosannah to the Son of David and Gloria in Excelsis', author: 'William Williams (Pantycelyn)', year: 1759, category: 'hymns',
    description: 'The two collections of English hymns by the great hymn-writer of the Welsh revival: Hosannah to the Son of David (1759), some translated from his Welsh hymns and most written new, and Gloria in Excelsis (1772), written at the Countess of Huntingdon’s request for Whitefield’s orphan house in Georgia, with “O’er those gloomy hills of darkness” and the reprint’s added “Guide me, O thou great Jehovah.” From a scan of the 1859 London reprint, with Gloria in Excelsis checked against the 1772 Carmarthen edition.',
    source: 'https://archive.org/details/hosannahtosonda00willgoog',
  },
];

for (const spec of BOOKS) {
  if (ONLY && !ONLY.includes(spec.id)) continue;
  console.log(`\n${spec.id}`);
  const book = await spec.build(spec);
  writeBook(book);
}
