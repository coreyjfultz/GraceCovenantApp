#!/usr/bin/env node
/**
 * build-library-more-authors.mjs — public-domain books by seven further authors, from CCEL
 * transcriptions and archive.org scans of pre-1928 printings:
 *
 *   edwards-freedom-of-the-will                 Jonathan Edwards, Freedom of the Will (1754)               CCEL
 *   edwards-end-of-creation                     Jonathan Edwards, The End for Which God Created the World   CCEL
 *   edwards-resolutions-and-personal-narrative  Edwards's Personal Narrative, Resolutions and Diary        CCEL
 *   edwards-original-sin                        Jonathan Edwards, Original Sin (1758)                        CCEL
 *   whitefield-sermons-1, -2                    George Whitefield, Selected Sermons (59)                     CCEL
 *   hodge-ephesians                             Charles Hodge, Commentary on Ephesians (1856)               CCEL
 *   bavinck-philosophy-of-revelation            Herman Bavinck, The Philosophy of Revelation (1909)         CCEL + scan
 *   hodge-way-of-life                           Charles Hodge, The Way of Life (1841)                        scan
 *   hus-the-church                              John Hus, The Church, tr. D. S. Schaff (1915)                scan
 *   hus-letters                                 The Letters of John Hus, tr. Workman and Pope (1904)        scan
 *   zwingli-selected-works                      Zwingli: 67 Articles; Account of the Faith; Exposition      scans
 *   tyndale-obedience-of-a-christian-man        William Tyndale, The Obedience of a Christian Man (1528)    scans
 *
 *   node scripts/content/build-library-more-authors.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>    where the downloads are kept (ccel/<author>_<work>.xml, gut/pg<n>.txt,
 *               ia/<identifier>.txt, xml/<identifier>.xml, reocr/<identifier>/). Missing files are
 *               downloaded (CCEL from www.ccel.org, Gutenberg from the gutenberg.pglaf.org mirror,
 *               since www.gutenberg.org refuses scripted downloads; scans from archive.org).
 *               Everything there is treated as data only. Work files go to <rawDir>/work.
 *   --only      build only these ids (a book in volumes is built by its base id, e.g.
 *               whitefield-sermons, or by either volume id)
 *   --out-dir   write the .book files here instead of content/library
 *
 * Sources and what is left out:
 *  • CCEL ThML is converted with ccel-to-library.mjs, then tidied here. CCEL's staff
 *    descriptions (in the ThML head) are never converted; title pages, tables of contents and
 *    CCEL's indexes are dropped, and so are all footnotes (<note>).
 *  • Edwards's treatises are from CCEL's edwards/works1, the 1834 London edition of the Works
 *    (ed. Edward Hickman), divided at Edwards's parts and sections. The 1765 editor's preface to
 *    End of Creation is kept, marked as such; the Hebrew and Greek words the transcription lost
 *    there are supplied from the 1851 reprint of the Worcester edition. The Personal Narrative,
 *    Resolutions and Diary are taken out of S. E. Dwight's memoir in the same volume: only
 *    Edwards's own words are kept; Dwight's narrative and remarks (and his notes in the Diary)
 *    are dropped. The sixty-five Greek and Hebrew words the transcription of Original Sin lost
 *    are supplied, as the Worcester edition prints them (1851 reprint), from its page images.
 *  • Whitefield's sermons are CCEL's whitefield/sermons (the 57 sermons of his Works, London,
 *    1771–72, vols. 5–6, with "The Method of Grace" and "The Good Shepherd"), in modernised
 *    spelling, in two volumes. The texts CCEL left out, and references it misprinted, are taken
 *    from the contents of the Works (Gutenberg #77034, #77041), checked against the KJV.
 *  • Hodge on Ephesians is CCEL's hodge/ephesians (New York: Carter, 1860 printing of the 1856
 *    edition), divided at Hodge's own sections.
 *  • Bavinck is CCEL's bavinck/revelation (New York: Longmans, Green, 1909). The transcription
 *    skipped several passages (a page here and there); they are restored from scans of the 1909
 *    printing (fillGaps), and Bavinck's notes are left out.
 *  • The scans (archive.org) are rebuilt from the page layout (_djvu.xml: running heads, page
 *    numbers and footnotes dropped) and converted with text-to-library.mjs --ocr; words that
 *    are not dictionary words are checked against a second copy of the same edition where one
 *    exists, and the remaining slips are mended by hand, book by book. Editors' introductions
 *    and notes are left out: Schaff's (Hus, The Church), Workman and Pope's narrative between
 *    the letters (Hus, Letters), Jackson's and Hinke's (Zwingli), Russell's and Tyndale's own
 *    marginal glosses (Tyndale), and Hodge's footnotes of Scripture places (Way of Life).
 *  • The OCR, vocabulary and page-layout helpers are copied from build-library-spurgeon-luther.mjs
 *    (that script is not changed); a few options added here to layoutText are marked "(added here)".
 *    Tyndale's pages are read afresh with Tesseract (needs `convert` and `tesseract` only when
 *    <rawDir>/reocr/ is empty).
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CCEL = join(HERE, 'ccel-to-library.mjs');
const TEXT = join(HERE, 'text-to-library.mjs');
const LIB = join(ROOT, 'content', 'library');

// ───────────────────────────── arguments ─────────────────────────────
const argv = process.argv.slice(2);
function takeOpt(name) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
}
const ONLY = takeOpt('--only')?.split(',').map((s) => s.trim()) || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-more-authors'));
const WORK = join(RAW, 'work');
mkdirSync(WORK, { recursive: true });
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
const ccelSrc = (work) => rawPath(`ccel/${work.replace('/', '_')}.xml`, `https://www.ccel.org/ccel/${work}.xml`);
const gutSrc = (n) => rawPath(`gut/pg${n}.txt`, `https://gutenberg.pglaf.org/cache/epub/${n}/pg${n}.txt`);
const iaSrc = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);

// ───────────────────────────── shared helpers ─────────────────────────────
const tx = (x) => (typeof x === 'string' ? x : x.text);
const textOf = tx;
const normKey = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const chapterChars = (c) => c.blocks.reduce((n, x) => n + tx(x).length, 0);
function mapText(book, fn) {
  for (const c of book.chapters) {
    c.blocks = c.blocks.map((x) => {
      const t = fn(tx(x), x, c);
      if (t === null || t === undefined || t === '') return null;
      return typeof x === 'string' ? t : { ...x, text: t };
    }).filter((x) => x !== null);
  }
}
function mapBlocks(b, fn) {
  for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => { const r = fn(x, c); return r == null ? [] : r; });
}
const PROPER = new Set(['god', 'god’s', "god's", 'christ', 'christ’s', "christ's", 'jesus', 'lord', 'lord’s', "lord's", 'holy', 'ghost', 'spirit', 'father', 'son', 'scripture', 'scriptures', 'gospel', 'jerusalem', 'i', 'saviour', 'adam', 'adam’s', 'satan', 'israel', 'zion', 'moses', 'david', 'paul', 'arminian', 'arminians', 'calvinistic', 'christian', 'christians', 'genesis', 'rom', 'eph', 'john', 'taylor', 'taylor’s', 'trinity', 'bible']);
/** "WHAT IT IS TO PRAY WITH THE SPIRIT" → "What it is to pray with the Spirit" */
function sentenceCase(s) {
  let first = true;
  return s.toLowerCase().replace(/[a-z’'][a-z’'\-]*/g, (w) => {
    const keep = first || PROPER.has(w);
    first = false;
    return keep ? w[0].toUpperCase() + w.slice(1) : w;
  }).replace(/([.?!:]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase());
}

/** Common last-pass clean-up of every block. */
function tidyText(t) {
  return t
    .replace(/&c;/g, '&c.;')
    .replace(/­/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ([,;:.!?])(?=\s|$)/g, '$1')
    .replace(/\s+$/, '').replace(/^\s+/, '');
}

function writeBook(book) {
  mapText(book, (t) => tidyText(t));
  for (const c of book.chapters) while (c.blocks.length && /^(the )?end\.?,?$/i.test(tx(c.blocks[c.blocks.length - 1]))) c.blocks.pop();
  book.chapters = book.chapters.filter((c) => c.blocks.length);
  const ordered = {
    id: book.id, title: book.title, author: book.author, year: book.year, category: book.category,
    description: book.description, source: book.source, license: 'public-domain',
    chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  const json = JSON.stringify(ordered);
  const path = join(OUT_DIR, `${book.id}.book`);
  writeFileSync(path, json + '\n');
  const kb = Buffer.byteLength(json) / 1024;
  const words = ordered.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + (tx(x).match(/\S+/g) || []).length, 0), 0);
  console.log(`  → ${book.id}: ${ordered.chapters.length} chapters, ${words} words, ${kb.toFixed(0)} KB`);
  if (kb > 6 * 1024) console.warn('  ! larger than 6 MB');
  return { id: book.id, title: book.title, chapters: ordered.chapters.length, kb, words };
}

/** Split a built book into volumes. vols: [{ title, description, from: RegExp of the first chapter title }] */
function writeVolumes(book, vols) {
  const starts = vols.map((v, i) => {
    if (i === 0) return 0;
    const k = book.chapters.findIndex((c) => v.from.test(c.title));
    if (k < 0) throw new Error(`${book.id}: no chapter matching ${v.from}`);
    return k;
  });
  return vols.map((v, i) => writeBook({
    ...book, id: `${book.id}-${i + 1}`, title: v.title, description: v.description,
    chapters: book.chapters.slice(starts[i], starts[i + 1] ?? book.chapters.length),
  }));
}

/** Run ccel-to-library on a (possibly pre-processed) CCEL file and return its chapters. */
function convertCcel(id, work, flags = [], prep = null) {
  let file = ccelSrc(work);
  if (prep) {
    const prepped = join(WORK, `${id}.xml`);
    writeFileSync(prepped, prep(readFileSync(file, 'utf8')));
    file = prepped;
  }
  const out = join(WORK, `${id}.ccel.book`);
  execFileSync(process.execPath, [CCEL, file, '--id', 'x', '--out', out, ...flags], { stdio: ['ignore', 'ignore', 'inherit'] });
  return readJson(out).chapters;
}

/** Split a chapter longer than `max` characters at paragraph breaks (preferring headings). */
function chunkBy(chapters, max = 60000, label = (t, i, n) => `${t} (${i} of ${n})`) {
  const out = [];
  for (const c of chapters) {
    const len = chapterChars(c);
    if (len <= max) { out.push(c); continue; }
    const parts = [];
    let cur = [], curLen = 0;
    const target = len / Math.ceil(len / max);
    for (const x of c.blocks) {
      const isHead = typeof x === 'object' && x.t === 'h';
      if (cur.length && curLen > target * 0.6 && (isHead || curLen > target * 1.15)) { parts.push(cur); cur = []; curLen = 0; }
      cur.push(x); curLen += tx(x).length;
    }
    if (cur.length) {
      const curChars = cur.reduce((n, x) => n + tx(x).length, 0);
      if (parts.length && curChars < target * 0.25) parts[parts.length - 1].push(...cur); else parts.push(cur);
    }
    parts.forEach((p, i) => out.push({ title: label(c.title, i + 1, parts.length), blocks: p }));
  }
  return out;
}

// ═════════════════ OCR, vocabulary and page-layout helpers ═════════════════
// Copied unchanged from build-library-spurgeon-luther.mjs (itself sharing them with
// build-library-scans-2.mjs and build-library-later-writers.mjs); that script is not changed.
function readJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
const ROMAN_RE = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3}|IIII)$/;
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
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'unto', 'upon', 'with', 'is', 'are', 'be', 'his', 'her', 'its', 'that', 'which']);
function titleCase(s) {
  return s.toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w)) return w;
    const core = w.replace(/^[^a-z]+|[^a-z]+$/g, '');
    if (ROMAN_RE.test(core.toUpperCase()) && core.length <= 6 && /^[ivxlc]+$/.test(core) && !['civil', 'lid', 'mix', 'dim', 'mild', 'ill', 'lc', 'li', 'mi', 'di'].includes(core) || (core === 'i' && /\./.test(w))) return w.toUpperCase();
    if (i > 0 && SMALL.has(core)) return w;
    return w.replace(/[a-z]/, (c) => c.toUpperCase());
  }).join('');
}
const isCaps = (s) => /[A-Z]{2}/.test(s) && !/[a-z]/.test(s);
function smartQuotes(s) {
  return s
    .replace(/(^|[\s(\[—–-])"(?=\S)/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s(\[—–-])'(?=\S)/g, '$1‘').replace(/'/g, '’');
}
const PROPER_WORDS = /^(god|god's|christ|christ's|jesus|lord|lord's|holy|ghost|spirit|father|son|scripture|scriptures|bible|gospel|gospels|adam|satan|israel|i|christian|christians|church|england|english|scotland|scottish|london|edinburgh|glasgow|dundee|mary|peter|paul|john|moses|david|abraham|jerusalem|egypt|heaven|amen|psalm|psalms|apostle|lord’s|god’s|christ’s|sabbath|zion|brainerd|indians|northampton)$/;
function mergeSmall(chapters, min = 700) {
  const out = [];
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    const len = c.blocks.reduce((n, x) => n + textOf(x).length, 0);
    if (len < min && chapters[i + 1] && !c.keep) { chapters[i + 1].blocks.unshift({ t: 'h', text: c.title }, ...c.blocks); continue; }
    if (len < min && out.length && !c.keep) { out[out.length - 1].blocks.push({ t: 'h', text: c.title }, ...c.blocks); continue; }
    out.push(c);
  }
  return out;
}

// ───────────────────────────── vocabulary ─────────────────────────────
let MODERN = null;
/** Word counts from transcribed (non-OCR) books in the library and the KJV. */
function modernVocab() {
  if (MODERN) return MODERN;
  MODERN = new Map();
  const add = (s) => { for (const w of s.toLowerCase().match(/[a-z]+/g) || []) MODERN.set(w, (MODERN.get(w) || 0) + 1); };
  const mine = new Set(BOOKS.filter((b) => b.kind === 'ocr').map((b) => b.id));
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || mine.has(f.replace(/\.book$/, ''))) continue;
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

function chunkLong(chapters, max = 40000) {
  const out = [];
  for (const c of chapters) {
    const len = c.blocks.reduce((n, x) => n + textOf(x).length, 0);
    if (len <= max) { out.push(c); continue; }
    const parts = [];
    let cur = [], curLen = 0;
    const target = len / Math.ceil(len / max);
    for (const x of c.blocks) {
      const isHead = typeof x === 'object' && x.t === 'h';
      if (cur.length && curLen > target * 0.6 && (isHead || curLen > target * 1.15)) { parts.push(cur); cur = []; curLen = 0; }
      cur.push(x); curLen += textOf(x).length;
    }
    if (cur.length) {
      const curChars = cur.reduce((n, x) => n + textOf(x).length, 0);
      if (parts.length && curChars < target * 0.25) parts[parts.length - 1].push(...cur); else parts.push(cur);
    }
    parts.forEach((p, i) => out.push({ title: `${c.title} (${i + 1} of ${parts.length})`, blocks: p }));
  }
  return out;
}


// ═════════════════════════════ OCR (archive.org) ═════════════════════════════
const normHead = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');
function editDistance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/**
 * Prepare an archive.org OCR text for text-to-library.mjs: cut to the book, mark each chapter
 * at its heading (found by the heading's words, in order), drop footnotes and footnote marks.
 */
function prepareOcr(spec, src = iaSrc(spec.ia), encoding = 'utf8') {
  let raw0 = readFileSync(src, encoding).replace(/\r/g, '');
  if (spec.pre) raw0 = spec.pre(raw0); // whole-text clean-up before anything else (e.g. "¬" line-end hyphens)
  let lines = raw0.split('\n');
  if (spec.from) { const i = lines.findIndex((l) => new RegExp(spec.from).test(l.trim())); if (i < 0) throw new Error(`${spec.id}: --from not found`); lines = lines.slice(i); }
  if (spec.to) {
    // spec.toAfter: look for the end only after this line (e.g. past a table of contents)
    const s0 = spec.toAfter ? Math.max(1, lines.findIndex((l) => new RegExp(spec.toAfter).test(l.trim()))) : 1;
    const re = new RegExp(spec.to); const i = lines.findIndex((l, k) => k >= s0 && re.test(l.trim())); if (i > 0) lines = lines.slice(0, i);
  }
  // chapter anchors
  let pos = 0;
  const titles = [];
  if (spec.anchors) {
    // spec.anchors(lines) → [{ at, end, title }]: the chapter starts at line `at`; lines at…end-1 (its heading) are dropped
    const marks = spec.anchors(lines);
    for (let k = marks.length - 1; k >= 0; k--) lines.splice(marks[k].at, marks[k].end - marks[k].at, '', `@@CHAPTER ${k + 1}`, '');
    titles.push(...marks.map((m) => m.title));
  }
  for (const [k, ch] of (spec.anchors ? [] : spec.chapters).entries()) {
    const want = normHead(ch.find);
    let at = -1;
    if (ch.after) { const j = lines.findIndex((l, k) => k >= pos && new RegExp(ch.after).test(l.trim())); if (j < 0) throw new Error(`${spec.id}: "${ch.after}" not found`); pos = j; }
    const headNorm = (l) => normHead((l || '').replace(/^\s*[IVXLC1l]+\.\s*/, ''));
    for (let i = pos; i < lines.length; i++) {
      // a heading may run over two lines; a contents line (dots, page number) is not a heading
      if (!ch.re && /\.\s*\.|\d\s*$/.test(lines[i].trim())) continue;
      const one = headNorm(lines[i]);
      if (!one && !ch.re) continue;
      const two = one + headNorm(lines[i + 1]) + headNorm(lines[i + 2]);
      if (lines[i].trim().length >= 120 || (/[a-z]{3}/.test(lines[i]) && !ch.lower && !ch.mixed)) continue;
      if (ch.re ? new RegExp(ch.re).test(lines[i].trim()) : (one.startsWith(want) || (two.startsWith(want) && want.startsWith(one)) || (want.length >= 5 && one.length >= 3 && two.length >= want.length - 2 && editDistance(two.slice(0, want.length), want) <= Math.max(1, Math.floor(want.length / 8)) && editDistance(one.slice(0, want.length), want.slice(0, one.length)) <= Math.max(1, Math.floor(Math.min(one.length, want.length) / 5))))) { at = i; break; }
    }
    if (at < 0) throw new Error(`${spec.id}: heading "${ch.find || ch.re}" (${ch.title}) not found after line ${pos}`);
    // drop the heading line(s) and a chapter number on the line above
    let start = at;
    for (let j = at - 1; j >= Math.max(pos, at - 4); j--) { const t = lines[j].trim(); if (!t) continue; if (/^(No\.|CHAP(TER)?\.?|PAPER|SERMON)?\s*[IVXLC1l]+\.?\s*$/i.test(t) || (ch.dropAbove && new RegExp(ch.dropAbove).test(t))) start = j; else break; }
    let end = at + 1;
    let acc = normHead(lines[at]);
    while (acc.length < want.length && end < lines.length) { acc += normHead(lines[end]); end++; }
    if (ch.lower) end = start = at; // the anchor line is the first line of the text: keep it
    lines.splice(start, end - start, '', `@@CHAPTER ${k + 1}`, '');
    titles.push(ch.title);
    pos = start + 3;
  }
  // a word broken at a line end without a hyphen ("salva" / "tion"): join it when only the
  // joined form is a known word
  if (!spec.keepIndent) {
    const V = modernVocab();
    const ok = (w) => (V.get(w.toLowerCase()) || 0) >= 3;
    for (let i = 0; i + 1 < lines.length; i++) {
      const a = /([A-Za-z]+)\s*$/.exec(lines[i]);
      const b = /^\s*([a-z]+)([,.;:!?)]*)(\s|$)/.exec(lines[i + 1]);
      if (!a || !b) continue;
      if (ok(a[1] + b[1]) && !(ok(a[1]) && ok(b[1]))) {
        lines[i] = lines[i].replace(/\s*$/, '') + b[1] + b[2];
        lines[i + 1] = lines[i + 1].slice(b[0].length);
      }
    }
  }
  // nothing before the first chapter
  lines = lines.slice(lines.findIndex((l) => l.startsWith('@@CHAPTER')));
  if (!spec.keepIndent) {
    lines = lines.map((l) => {
      const t = l.trim();
      if (!t || t.startsWith('@@')) return l;
      if (/^Vol\.\s+[IVXLx\dt]+\.?\s+\w?\s*$/.test(t)) return ''; // printer's signature mark
      const letters = t.replace(/[^A-Za-z]/g, '');
      const upper = t.replace(/[^A-Z]/g, '').length;
      // running heads: "96 PRECIOUS REMEDIES" / "QUALITIES OF THE RAISED BODIES, 211" (even when misread)
      if (t.length < 90 && /^\d{1,3}\b|\b\d{1,3}\.?$/.test(t) && letters.length >= 6 && upper / letters.length > 0.7) return '';
      // lines of scanning noise
      const junk = t.replace(/^⟦[qnv]⟧/, '').replace(/[A-Za-z0-9\s.,;:'"!?()\[\]\-—’‘“”&]/g, '').length; // (the layout marks ⟦v⟧ are not junk: added here)
      if (junk / t.length > 0.12 && t.length > 3) return '';
      // a short line of mostly unknown "words" is a misread running head
      const ws = t.match(/[A-Za-z]{2,}/g) || [];
      if (!spec.layout && t.length < 70 && ws.length >= 3 && ws.filter((w) => !modernVocab().has(w.toLowerCase())).length / ws.length > 0.6) return '';
      return l.replace(/[<>■^\\|]/g, '');
    });
  }
  // footnotes: a paragraph that begins with a footnote mark
  const out = [];
  let para = [];
  const flush = () => {
    const isNote = spec.footnotes !== false && !spec.layout && ((spec.noteRe ? new RegExp(spec.noteRe) : /^\s*([*^†‡§¶]|\*\s?\*|t|f)\s+["“A-Z(]/).test(para[0]) || (spec.footnoteRe && new RegExp(spec.footnoteRe).test(para[0])));
    if (para.length && !(isNote && !/^\s*@@/.test(para[0]))) out.push(...para);
    para = [];
    out.push('');
  };
  for (const l of lines) { if (!l.trim()) flush(); else para.push(l); }
  flush();
  let text = out.join('\n')
    .replace(/([.,;:!?"”’)])\s?[*†‡§]+(?=\s|$)/g, '$1') // footnote references
    .replace(spec.keepIndent ? /(?<=\S)[ \t]{2,}/g : /[ \t]{2,}/g, ' ');
  if (spec.prep) text = spec.prep(text);
  return { text, titles };
}

/** Correct OCR misreadings by comparing with another scan (or a transcription) of the same text. */
function crossCorrect(book, witnesses, vocab, label = 'cross-check') {
  const tok = (s) => s.replace(/-\s*\n\s*/g, '').replace(/[^A-Za-z']+/g, ' ').trim().split(' ').filter(Boolean);
  const raw = witnesses.flatMap((w) => tok(readFileSync(iaSrc(w), 'utf8')));
  const witnessFiles = witnesses;
  const words = raw.map((w) => w.toLowerCase());
  const idx2 = new Map();
  for (let i = 0; i + 1 < words.length; i++) { const k = words[i] + ' ' + words[i + 1]; (idx2.get(k) || idx2.set(k, []).get(k)).push(i); }
  const p1Idx = new Map();
  for (let i = 0; i < words.length; i++) (p1Idx.get(words[i]) || p1Idx.set(words[i], []).get(words[i])).push(i);
  const known = (w) => (vocab.get(w.toLowerCase().replace(/'s$|’s$/, '')) || 0) >= 2;
  const dist = (a, b) => {
    const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  };
  let fixed = 0, suspects = 0;
  mapBlocks(book, (x) => {
    const t = textOf(x);
    const parts = t.split(/([A-Za-z]+(?:['’][a-z]+)?)/);
    const wordsAt = [];
    for (let i = 1; i < parts.length; i += 2) wordsAt.push(i);
    for (let wi = 0; wi < wordsAt.length; wi++) {
      const i = wordsAt[wi];
      const w = parts[i];
      if (known(w) || w.length < 2 || /^[A-Z][a-z]+$/.test(w) && wi > 0 && !/[.?!]\s*$/.test(parts[i - 1])) continue; // leave proper names alone
      suspects++;
      const p2 = wordsAt[wi - 2] != null ? parts[wordsAt[wi - 2]].toLowerCase() : null;
      const p1 = wordsAt[wi - 1] != null ? parts[wordsAt[wi - 1]].toLowerCase() : null;
      const n1 = wordsAt[wi + 1] != null ? parts[wordsAt[wi + 1]].toLowerCase() : null;
      const n2 = wordsAt[wi + 2] != null ? parts[wordsAt[wi + 2]].toLowerCase() : null;
      const cands = new Map();
      if (p2 && p1) for (const q of idx2.get(p2 + ' ' + p1) || []) { const c = raw[q + 2]; if (c && (!n1 || words[q + 3] === n1)) cands.set(c.toLowerCase(), c); }
      if (n1 && n2 && p1) for (const q of idx2.get(n1 + ' ' + n2) || []) { const c = raw[q - 1]; if (c && words[q - 2] === p1) cands.set(c.toLowerCase(), c); }
      if (!cands.size && p1 && n1) {
        // weaker evidence: same word before and after, and the reading is close to the OCR's
        const near = (p1Idx.get(p1) || []).filter((q) => words[q + 2] === n1).map((q) => raw[q + 1]);
        const uniq = [...new Set(near.map((c) => c.toLowerCase()))];
        if (uniq.length === 1) cands.set(uniq[0], near[0]);
      }
      const good = [...cands.values()].filter((c) => known(c) && c.toLowerCase() !== w.toLowerCase() && dist(c.toLowerCase(), w.toLowerCase()) <= Math.max(2, Math.floor(w.length / 3)));
      if (good.length === 1) {
        const c = good[0];
        parts[i] = /^[A-Z]/.test(w) ? c[0].toUpperCase() + c.slice(1) : c.toLowerCase() === c ? c : c.toLowerCase();
        fixed++;
        if (process.env.SHOW_FILLS) console.log(`    ${p1} [${w} → ${parts[i]}] ${n1}`);
      }
    }
    const t2 = parts.join('');
    return typeof x === 'string' ? t2 : { ...x, text: t2 };
  });
  console.log(`  ${label}: ${fixed} of ${suspects} unknown words corrected from ${witnessFiles.length} other text(s)`);
}

/** (added here) A run of misread words ("thoug-ht", "mome;nt", "T/ie", "A mea") replaced by
 *  the other scan's reading of the same place: found by the two words before and the first
 *  word after it, taken only when the other reading is all dictionary words and is spelt
 *  nearly the same. */
function alignFix(book, witnesses) {
  const V = modernVocab();
  const known = (w) => (V.get(w.toLowerCase().replace(/['’]s$/, '')) || 0) >= 2;
  const raw = witnesses.flatMap((w) => readFileSync(iaSrc(w), 'utf8').replace(/-\s*\n\s*/g, '').match(/[A-Za-z]+(?:['’][a-z]+)?/g) || []);
  const low = raw.map((w) => w.toLowerCase());
  const idx = new Map();
  for (let i = 0; i + 1 < low.length; i++) { const k = low[i] + ' ' + low[i + 1]; (idx.get(k) || idx.set(k, []).get(k)).push(i); }
  const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  let fixed = 0;
  mapBlocks(book, (x) => {
    let t = textOf(x);
    const toks = [...t.matchAll(/[A-Za-z]+(?:['’][a-z]+)?/g)].map((m) => ({ w: m[0], s: m.index, e: m.index + m[0].length }));
    const edits = [];
    for (let i = 2; i < toks.length - 1; i++) {
      if (known(toks[i].w)) continue;
      // the run of doubtful words: unknown, or joined to the next by a stray sign
      let j = i;
      while (j + 1 < toks.length - 1 && j - i < 3 && (!known(toks[j + 1].w) || /^[;/|}{\\-]+$/.test(t.slice(toks[j].e, toks[j + 1].s)))) j++;
      if (!known(toks[j + 1].w) || !known(toks[i - 1].w) || !known(toks[i - 2].w)) { i = j; continue; }
      const key = toks[i - 2].w.toLowerCase() + ' ' + toks[i - 1].w.toLowerCase();
      const after = toks[j + 1].w.toLowerCase();
      const votes = new Map();
      for (const q of idx.get(key) || []) for (let m = 1; m <= 4; m++) if (low[q + 2 + m] === after) { const r = raw.slice(q + 2, q + 2 + m).join(' '); votes.set(r, (votes.get(r) || 0) + 1); break; }
      // the readings made of dictionary words; with several, the one most copies agree on
      const good = [...votes].filter(([r]) => r.split(' ').every((w) => known(w) && (w.length > 1 || /^[aAIO]$/.test(w)))).sort((a2, b2) => b2[1] - a2[1]);
      const ok = good.length === 1 || good.length > 1 && good[0][1] > good[1][1] ? [good[0][0]] : good.map(([r]) => r);
      const span = t.slice(toks[i].s, toks[j].e);
      // a reading spelt very differently is taken only when the second word after it agrees too
      const d = ok.length === 1 ? editDistance(letters(ok[0]), letters(span)) : 99;
      const near = d <= Math.max(2, Math.floor(letters(span).length / 3));
      const far = !near && d <= Math.max(3, Math.floor(letters(span).length / 2)) && toks[j + 2] && [...idx.get(key) || []].some((q) => { const n = ok[0].split(' ').length; return low[q + 2 + n] === after && low[q + 3 + n] === toks[j + 2].w.toLowerCase(); });
      if (ok.length === 1 && letters(ok[0]) !== letters(span) && (near || far)) {
        let r = ok[0];
        const starts = /(^|[.!?:]\s*[“‘"]?|[“‘"])\s*$/.test(t.slice(0, toks[i].s));
        if (starts && /^[a-z]/.test(r)) r = r[0].toUpperCase() + r.slice(1);
        if (!starts && /^[A-Z][a-z]/.test(r) && /^[a-z]/.test(toks[i].w)) r = r[0].toLowerCase() + r.slice(1);
        edits.push([toks[i].s, toks[j].e, r]);
        if (process.env.SHOW_FILLS) console.log(`    align: ${span} → ${r}`);
      }
      i = j;
    }
    for (const [a, z, r] of edits.reverse()) { t = t.slice(0, a) + r + t.slice(z); fixed++; }
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  runs of misread words taken from the other scan: ${fixed}`);
}
/** (added here) With two or more other copies: a word that every other copy reads otherwise,
 *  in the same place (the same two words before and the same word after), takes their
 *  reading — real-word misreadings ("Jake" for "take", "Tie" for "He") included. */
function majorityFix(book, witnesses) {
  if (witnesses.length < 2) return;
  const V = modernVocab();
  const known = (w) => (V.get(w.toLowerCase().replace(/['’]s$/, '')) || 0) >= 2;
  const wit = witnesses.map((w) => {
    const raw = readFileSync(iaSrc(w), 'utf8').replace(/-\s*\n\s*/g, '').match(/[A-Za-z]+(?:['’][a-z]+)?/g) || [];
    const low = raw.map((x) => x.toLowerCase());
    const idx = new Map();
    for (let i = 0; i + 1 < low.length; i++) { const k = low[i] + ' ' + low[i + 1]; (idx.get(k) || idx.set(k, []).get(k)).push(i); }
    return { raw, low, idx };
  });
  let fixed = 0;
  mapBlocks(book, (x) => {
    let t = textOf(x);
    const toks = [...t.matchAll(/[A-Za-z]+(?:['’][a-z]+)?/g)].map((m) => ({ w: m[0], s: m.index, e: m.index + m[0].length }));
    const edits = [];
    for (let i = 2; i + 2 < toks.length; i++) {
      const key = toks[i - 2].w.toLowerCase() + ' ' + toks[i - 1].w.toLowerCase(), after = toks[i + 1].w.toLowerCase(), after2 = toks[i + 2].w.toLowerCase();
      // a lone "I" the scan lost ("for a time, | would scarcely"): every copy has it here
      const here = toks[i].w.toLowerCase();
      if ([toks[i - 2], toks[i - 1], toks[i], toks[i + 1]].every((k) => known(k.w)) && wit.every(({ low, idx }) => (idx.get(key) || []).filter((q) => low[q + 2] === 'i' && low[q + 3] === here && low[q + 4] === after).length === 1)) {
        edits.push([toks[i].s, toks[i].s, 'I ']);
        if (process.env.SHOW_FILLS) console.log(`    majority: ${key} [+I] ${here} ${after}`);
        continue;
      }
      if (![toks[i - 2], toks[i - 1], toks[i + 1], toks[i + 2]].every((k) => known(k.w))) continue;
      // in each copy, exactly one place with the same two words before and two after
      const per = wit.map(({ raw, low, idx }) => (idx.get(key) || []).filter((q) => low[q + 3] === after && low[q + 4] === after2).map((q) => raw[q + 2]));
      if (per.some((r) => r.length !== 1)) continue;
      const rs = per.map((r) => r[0]);
      const same = (a, c) => a.toLowerCase().replace(/’/g, "'") === c.toLowerCase().replace(/’/g, "'");
      if (!rs.every((r) => r === rs[0]) || !known(rs[0]) || same(rs[0], toks[i].w) || rs[0].length === 1 && !/^[aAIO]$/.test(rs[0])) continue;
      if (toks[i].w.length > 3 && editDistance(rs[0].toLowerCase(), toks[i].w.toLowerCase()) > Math.max(2, Math.floor(toks[i].w.length / 2))) continue; // not the same word
      let r = rs[0];
      if (/^[A-Z]/.test(toks[i].w) && /^[a-z]/.test(r) && /(^|[.!?:]\s*[“‘"]?|[“‘"])\s*$/.test(t.slice(0, toks[i].s))) r = r[0].toUpperCase() + r.slice(1);
      edits.push([toks[i].s, toks[i].e, r]);
      if (process.env.SHOW_FILLS) console.log(`    majority: ${key} [${toks[i].w} → ${r}] ${after} ${after2}`);
    }
    for (const [a, z, r] of edits.reverse()) { t = t.slice(0, a) + r + t.slice(z); fixed++; }
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  words every other copy reads otherwise: ${fixed}`);
}
/** Real words that are common misreadings of other words ("hut" for "but", "he" for "be"):
 *  take the other scan's reading where it agrees on the words before and after. */
const CONFUSABLE = { hut: ['but'], he: ['be'], lie: ['he', 'be'], arc: ['are'], bad: ['had'], hare: ['have'], tho: ['the'], ho: ['he', 'be'], bo: ['be'], sec: ['see'], wo: ['we'], hy: ['by'], tbe: ['the'], ail: ['all'], fiom: ['from'], bis: ['his'], tbat: ['that'], liis: ['his'], lias: ['has'], liave: ['have'], tlie: ['the'], ot: ['of'], ou: ['on'], iu: ['in'], aud: ['and'], wliich: ['which'], wbich: ['which'], lier: ['her'], tlien: ['then'], wlio: ['who'], wben: ['when'], bim: ['him'] };
function crossConfusables(book, witnesses) {
  const tok = (s) => s.replace(/-\s*\n\s*/g, '').replace(/[^A-Za-z']+/g, ' ').trim().split(' ').filter(Boolean).map((w) => w.toLowerCase());
  const words = witnesses.flatMap((w) => tok(readFileSync(iaSrc(w), 'utf8')));
  const idx = new Map();
  for (let i = 0; i + 1 < words.length; i++) { const k = words[i] + ' ' + words[i + 1]; (idx.get(k) || idx.set(k, []).get(k)).push(i); }
  let fixed = 0;
  mapBlocks(book, (x) => {
    const parts = textOf(x).split(/([A-Za-z]+(?:['’][a-z]+)?)/);
    const at = []; for (let i = 1; i < parts.length; i += 2) at.push(i);
    for (let wi = 0; wi < at.length; wi++) {
      const w = parts[at[wi]], alt = CONFUSABLE[w.toLowerCase()];
      if (!alt || wi < 2 || wi + 1 >= at.length) continue;
      const p2 = parts[at[wi - 2]].toLowerCase(), p1 = parts[at[wi - 1]].toLowerCase(), n1 = parts[at[wi + 1]].toLowerCase();
      const seen = new Set((idx.get(p2 + ' ' + p1) || []).filter((q) => words[q + 3] === n1).map((q) => words[q + 2]));
      const hit = alt.filter((a) => seen.has(a));
      if (hit.length === 1 && !seen.has(w.toLowerCase())) { parts[at[wi]] = /^[A-Z]/.test(w) ? hit[0][0].toUpperCase() + hit[0].slice(1) : hit[0]; fixed++; }
    }
    const t = parts.join('');
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  confusable words corrected from the other scan: ${fixed}`);
}

/** A second pass of OCR word repair: one confusable-letter substitution that turns an unknown
 *  word into a common one (tvhich → which, quiclcened → quickened, hy → by). */
const OCR_SHORT = { hy: 'by', aud: 'and', iu: 'in', tbe: 'the', tlie: 'the', thai: 'that', lor: 'for', bv: 'by', ihey: 'they', tne: 'the', tjie: 'the', thej: 'they', ivliat: 'what', foi: 'for', ot: 'of', oi: 'of', ol: 'of', oj: 'of', bnt: 'but', tbat: 'that', wbich: 'which', bim: 'him', bis: 'his', liis: 'his', liim: 'him', aiid: 'and', anil: 'and', thau: 'than', tliat: 'that', tliis: 'this', tbis: 'this', witb: 'with', wliich: 'which', wlio: 'who', wliat: 'what', liave: 'have', bave: 'have', bo: null, istew: 'new', jstow: 'now', jsto: 'no', eomans: 'romans', uithout: 'without', shoion: 'shown', heejp: 'keep', sjpirit: 'spirit', fowrth: 'fourth', tlic: 'the', wliicli: 'which', tliem: 'them', tlie: 'the' };
const OCR_SUBS = [['tv', 'w'], ['iv', 'w'], ['vv', 'w'], ['li', 'h'], ['J', 'h'], ['ii', 'u'], ['ii', 'n'], ['rn', 'm'], ['m', 'rn'], ['c', 'e'], ['e', 'c'], ['o', 'e'], ['e', 'o'], ['a', 'o'], ['o', 'a'], ['h', 'b'], ['b', 'h'], ['u', 'n'], ['n', 'u'], ['i', 'l'], ['l', 'i'], ['f', 's'], ['s', 'f'], ['1', 'l'], ['l', 't'], ['t', 'l'], ['0', 'o'], ['y', 'v'], ['v', 'y'], ['cl', 'd'], ['ri', 'n'], ['in', 'm'], ['k', 'h'], ['lc', 'k'], ['ni', 'm'], ['fi', 'h'], ['j', 'g'], ['g', 'q'], ['x', 'z'], ['I', 'l'], ['3', 's'], ['5', 's'], ['2', 'z'], ['j3', 'p'], ['23', 'p'], ['jp', 'p'], ['7n', 'm'], ['7i', 'n'], ['¥', 'W'], ['tl', 'd'], ['E', 'R'], ['IV', 'W'], ['rp', 'T'], ['Tv', 'W'], ['av', 'w'], ['h', 'li'], ['7n', 'n'], ['7i', 'n']];
function ocrRepairWords(book, vocab) {
  const count = (w) => vocab.get(w) || 0;
  let fixed = 0;
  const fix = (w) => {
    const lower = w.toLowerCase();
    if (count(lower) >= 2 || /^[A-Z]{2,}$/.test(w)) return w;
    if (lower in OCR_SHORT) { const r = OCR_SHORT[lower]; if (!r) return w; fixed++; return /^[A-Z]/.test(w) ? r[0].toUpperCase() + r.slice(1) : r; }
    if (w.length < 3) return w;
    const cands = new Map();
    for (const [a, b] of OCR_SUBS) {
      let i = w.indexOf(a);
      while (i >= 0) { const c = (w.slice(0, i) + b + w.slice(i + a.length)).toLowerCase(); if (count(c) >= 10) cands.set(c, count(c)); i = w.indexOf(a, i + 1); }
    }
    const ranked = [...cands].sort((x, y) => y[1] - x[1]);
    if (!ranked.length || (ranked[1] && ranked[1][1] * 3 > ranked[0][1])) return w;
    fixed++;
    const r = ranked[0][0];
    return /^[A-Z]/.test(w) ? r[0].toUpperCase() + r.slice(1) : r;
  };
  mapBlocks(book, (x) => {
    const t = textOf(x).replace(/[A-Za-z0-9]*[A-Za-z][A-Za-z0-9]*/g, (w) => (/^[A-Z][a-z]+$/.test(w) && count(w.toLowerCase()) === 0 ? w : fix(w)));
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  ocr repair: ${fixed} words`);
}

/** Common slips in these OCR texts that the generic converter does not handle. */
function ocrTidy(s) {
  return s
    .replace(/([a-z]) 1(?=\s+[A-Z“"]|\s*$)/g, (m, a, off, all) => (/\b(chapter|verse|ver|chap|book|part|page|no|vol|psalm|hymn|art|article)$/i.test(all.slice(Math.max(0, off - 12), off + 1)) ? m : `${a}?`))
    .replace(/\s*•+\s*(?=[,.;:!?”])/g, '').replace(/\s*•+\s*/g, ' ')
    .replace(/([a-z]) 1(?=—)/g, '$1?')
    .replace(/(^|\s)''\s?(?=[A-Za-z])/g, '$1“')
    .replace(/\b(am|have|had|was|that|if|when|as|so|and|but|which|shall|will|may|can|could|would|should|did|do) 1 (?=[a-z]{2,})/g, '$1 I ')
    .replace(/(^|\s)_(?=\s)/g, '')
    .replace(/(\s)”(?=[A-Za-z])/g, '$1“').replace(/([,.;:!?])“(?=[A-Za-z])/g, '$1” ')
    .replace(/\s*[«»±]\s*/g, ' ').replace(/(?<=[a-z])¥/g, 'f').replace(/€\s?/g, '‘').replace(/\b([aA])v(ere|as|hich|ould|ith|ill|hen|hat|here|ho|hom|hose|ay|ays|ell|ork|orks|ord|ords|orld|ithout|ithin|hole|hether|orship|ants|ise|isdom)\b/g, (m, a, r) => (a === 'A' ? 'W' : 'w') + r).replace(/\b([wW])[tT7]([hiaeo][a-z]+)/g, (m, w, r) => (/^(?:[hi][a-z]+|ords?|as|ere|ere|ay|ays|e)$/.test(r) ? w + r : m))
    .replace(/\s+([,;:!?])/g, '$1')
    .replace(/,(?=[A-Za-z])/g, ', ')
    .replace(/\s*—\s*/g, '—')
    .replace(/(\w)\s*-\s+(?=[a-z])/g, '$1') // "ne- cessary" left by a line break
    .replace(/\s*\.\s*\.\s*\./g, '...')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildOcr(spec) {
  let src;
  if (spec.layout) {
    // rebuild the text from the page layout (see layoutText)
    src = join(RAW, 'work', `${spec.id}.layout.txt`);
    mkdirSync(dirname(src), { recursive: true });
    writeFileSync(src, layoutText(spec.ia, spec.layout === true ? {} : spec.layout));
  }
  const { text, titles } = prepareOcr(spec, src);
  const tmpTxt = join(RAW, 'work', `${spec.id}.txt`);
  const tmpBook = join(RAW, 'work', `${spec.id}.book`);
  mkdirSync(dirname(tmpTxt), { recursive: true });
  writeFileSync(tmpTxt, text);
  execFileSync('node', [TEXT, tmpTxt, '--id', spec.id, '--ocr', '--chapter', '^@@CHAPTER', '--titles', titles.join('|'), '--min-chars', '50', '--out', tmpBook, ...(spec.drop ? ['--drop', spec.drop] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
  const b = readJson(tmpBook);
  const book = { ...spec, chapters: b.chapters };
  mapBlocks(book, (x) => {
    let t = textOf(x);
    // small-type extracts and footnotes marked by layoutText
    const kind = /^⟦([qnv])⟧/.exec(t)?.[1];
    if (kind) t = t.replace(/^⟦[qnv]⟧\s*/, '');
    t = ocrTidy(t);
    if (!t || /^[\W\d]{0,3}$/.test(t)) return null;
    if (kind === 'n') return spec.notes ? spec.notes(t) : null;
    if (kind === 'q') return { t: 'q', text: t };
    if (kind === 'v') return { t: 'v', text: t };
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  const vocab = new Map(modernVocab());
  for (const c of book.chapters) for (const x of c.blocks) for (const w of textOf(x).toLowerCase().match(/[a-z]+/g) || []) vocab.set(w, (vocab.get(w) || 0) + 0.25); // the book's own frequent words (names) count a little
  if (spec.witness) crossCorrect(book, spec.witness, vocab);
  if (spec.witness && spec.confusables) crossConfusables(book, spec.witness);
  if (spec.witness) alignFix(book, spec.witness); // (added here)
  if (spec.witness && spec.majority) majorityFix(book, spec.witness); // (added here)
  ocrRepairWords(book, modernVocab());
  if (spec.sigFirst) for (const c of book.chapters) { sigFirst(c); mendSig(c); }
  if (spec.fix) spec.fix(book);
  return book;
}
// ───────────── KJV lookup (to mend misread Bible texts at the head of a paper) ─────────────
const KJV_DIR = join(ROOT, 'content', 'bible', 'kjv', 'books');
const kjvCache = new Map();
function kjv(book) { if (!kjvCache.has(book)) kjvCache.set(book, readJson(join(KJV_DIR, `${book}.json`))); return kjvCache.get(book); }
let KJV_NAMES = null;
function kjvName(id) { KJV_NAMES ||= Object.fromEntries(readJson(join(ROOT, 'content', 'bible', 'kjv', 'meta.json')).books.map((b) => [b.id, b.name])); return KJV_NAMES[id]; }
const BOOK_ABBR = { gen: 'GEN', exod: 'EXO', ex: 'EXO', lev: 'LEV', num: 'NUM', deut: 'DEU', josh: 'JOS', judg: 'JDG', ruth: 'RUT', sam: 'SA', kings: 'KI', chron: 'CH', ezra: 'EZR', neh: 'NEH', esth: 'EST', job: 'JOB', ps: 'PSA', psa: 'PSA', psal: 'PSA', psalm: 'PSA', prov: 'PRO', eccles: 'ECC', eccl: 'ECC', cant: 'SNG', song: 'SNG', isa: 'ISA', jer: 'JER', lam: 'LAM', ezek: 'EZK', dan: 'DAN', hos: 'HOS', joel: 'JOL', amos: 'AMO', obad: 'OBA', jonah: 'JON', mic: 'MIC', nah: 'NAM', hab: 'HAB', zeph: 'ZEP', hag: 'HAG', zech: 'ZEC', mal: 'MAL', matt: 'MAT', mat: 'MAT', matthew: 'MAT', mark: 'MRK', luke: 'LUK', john: 'JHN', acts: 'ACT', rom: 'ROM', cor: 'CO', gal: 'GAL', eph: 'EPH', ephes: 'EPH', phil: 'PHP', col: 'COL', thess: 'TH', tim: 'TI', tit: 'TIT', titus: 'TIT', philem: 'PHM', heb: 'HEB', jas: 'JAS', james: 'JAS', pet: 'PE', jude: 'JUD', rev: 'REV' };
/** "1 THESS. v. 21" → { book: '1TH', chapter: 5, verse: 21, endVerse } */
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
function kjvText(r) {
  try { const ch = kjv(r.book).chapters[r.chapter - 1]; if (!ch) return null; return ch.slice(r.verse - 1, r.endVerse || r.verse).join(' ') || null; } catch { return null; }
}
/** Replace a misread quotation by the same words of the KJV, when most of its words are there. */
function mendQuote(quote, ref) {
  const r = parseRef(ref);
  if (!r) return null;
  const text = kjvText({ ...r, endVerse: Math.max(r.endVerse || r.verse, r.verse + 1) });
  if (!text) return null;
  const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
  const k = text.split(/\s+/);
  const kn = k.map(norm);
  const q = quote.split(/\s+/).map(norm).filter(Boolean);
  if (q.length < 2) return null;
  const hits = q.filter((w) => kn.includes(w)).length;
  if (hits / q.length < 0.6) return null;
  let i = -1; for (const [n, w] of q.slice(0, 3).entries()) { i = kn.indexOf(w); if (i >= 0) { i = Math.max(0, i - n); break; } }
  let j = -1; for (const [n, w] of q.slice(-3).reverse().entries()) { j = kn.lastIndexOf(w); if (j >= 0) { j = Math.min(k.length - 1, j + n); break; } }
  if (i < 0 || j < i) return null;
  const span = k.slice(i, j + 1);
  if (Math.abs(span.length - q.length) > Math.max(2, q.length * 0.3)) return null;
  return span.join(' ').replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/[,;:.]$/, '');
}
function mendSig(c) {
  const f = c.blocks[0];
  if (!f || f.t !== 'sig') return;
  const m = /^[“"‘']*(.+?)[.,;:!?]?[”"’']*\s*—\s*([^“"]+?)\.?$/.exec(f.text);
  if (!m) return;
  const fixed = mendQuote(m[1], m[2]);
  if (!fixed) return;
  const r = parseRef(m[2]);
  f.text = `“${fixed}.” — ${kjvName(r.book)} ${r.chapter}:${r.verse}${r.endVerse ? '–' + r.endVerse : ''}`.replace(/([?!])\.”/, '$1”');
}

/** A chapter that opens with its Bible text: "“…”—Acts xv. 36." or "“…” (Acts iv. 12.)" */
function sigFirst(c) {
  const f = c.blocks[0];
  if (typeof f !== 'string') return;
  if (f.length < 500 && /^[“"‘]/.test(f) && /([—-]\s*|\()\s*(\d\s*)?[A-Z][a-z]+\.?\s+[ivxlcdm]+\.?\s*[\d, -]+\.?\)?\.?$/i.test(f)) c.blocks[0] = { t: 'sig', text: f.replace(/\s*\(\s*([^()]+?)\.?\)\.?$/, ' — $1').replace(/[”"]\s*[—-]+\s*/, '” — ') };
}

// ───────────── small text helpers used by several books ─────────────
/** "luke xxii. 44." → "Luke xxii. 44" */
const tidyRef = (r) => r.trim().replace(/[.,;:]+$/, '').replace(/^(\d\s*)?([a-z])/i, (m, n, c) => (n || '') + c.toUpperCase()).replace(/^(\d?\s*[A-Z])([A-Z]+)\b/, (m, a, b) => a + b.toLowerCase());
const REF_LINE = /^(?:\d\s*)?[A-Za-z]+\.?\s+[ivxlcIVXLC]+\.\s*[\d,\s\-–&]+\.?$/;
/** A chapter that opens "REF" / "text" (two paragraphs): make it one {t:'sig'} block. */
function refTextSig(c, at = 0) {
  const r = c.blocks[at], t = c.blocks[at + 1];
  if (typeof r === 'string' && typeof t === 'string' && REF_LINE.test(r.trim()) && t.length < 600) {
    c.blocks.splice(at, 2, { t: 'sig', text: `“${t.replace(/^[—–\-“"\s]+|[—–\-”"\s]+$/g, '').replace(/[.,;:]$/, '')}.” — ${tidyRef(r)}`.replace(/([?!])\.”/, '$1”') });
    return true;
  }
  return false;
}
/** Capitalise a paragraph whose first letter was lost to small capitals ("our Lord …"). */
const capFirst = (s) => s.replace(/^([“"‘(]*)([a-z])/, (m, q, c) => q + c.toUpperCase());
/** Paragraphs set entirely in capitals at the start of a chapter ("THE apostle …") */
const unshout = (s) => s.replace(/^([“"‘]*)([A-Z])([A-Z]+)\b/, (m, q, a, b) => (b.length >= 1 && !/^(I|II|III|IV|V|VI|VII|VIII|IX|X|O|A)$/.test(a + b) ? q + a + b.toLowerCase() : m));
const OCR_DIGIT_L = (s) => s.replace(/(?<=[A-Za-z])1(?=[a-z])|(?<=[a-z]{2})1\b/g, 'l');

/** "— Ezek. xix. 12" at the end of a sig → "— Ezekiel 19:12" (the quotation itself is left alone) */
function arabicSigRef(c) {
  const f = c.blocks[0];
  if (!f || f.t !== 'sig') return;
  const m = /—\s*([^—“”]+?)\.?$/.exec(f.text);
  if (!m) return;
  let ref = m[1].replace(/^(\d\s*)?(deuteronomy|genesis|exodus|leviticus|numbers|joshua|judges|samuel|kings|chronicles|nehemiah|esther|proverbs|ecclesiastes|isaiah|jeremiah|lamentations|ezekiel|daniel|hosea|micah|habakkuk|zephaniah|haggai|zechariah|malachi|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|hebrews|peter|revelation)\b/i, (q, n, w) => (n || '') + ({ deuteronomy: 'deut', genesis: 'gen', exodus: 'exod', leviticus: 'lev', numbers: 'num', joshua: 'josh', judges: 'judg', samuel: 'sam', kings: 'kings', chronicles: 'chron', nehemiah: 'neh', esther: 'esth', proverbs: 'prov', ecclesiastes: 'eccl', isaiah: 'isa', jeremiah: 'jer', lamentations: 'lam', ezekiel: 'ezek', daniel: 'dan', hosea: 'hos', micah: 'mic', habakkuk: 'hab', zephaniah: 'zeph', haggai: 'hag', zechariah: 'zech', malachi: 'mal', romans: 'rom', corinthians: 'cor', galatians: 'gal', ephesians: 'eph', philippians: 'phil', colossians: 'col', thessalonians: 'thess', timothy: 'tim', hebrews: 'heb', peter: 'pet', revelation: 'rev' })[w.toLowerCase()]);
  const r = parseRef(ref);
  if (!r) return;
  f.text = f.text.slice(0, m.index) + `— ${kjvName(r.book)} ${r.chapter}:${r.verse}${r.endVerse ? '–' + r.endVerse : ''}`;
}

const SCAN = 'From a scan of';
/** Remove running heads: short capital-letter lines that recur (allowing for misreadings). */
function dropRunningHeads(text, min = 3) {
  const lines = text.split('\n');
  const capsNorm = (l) => { const t = l.trim(); const L = t.replace(/[^A-Za-z]/g, ''); return t.length < 80 && L.length >= 4 && t.replace(/[^A-Z]/g, '').length / L.length > 0.8 ? L.toUpperCase() : null; };
  const count = new Map();
  for (const l of lines) { const n = capsNorm(l); if (n) count.set(n, (count.get(n) || 0) + 1); }
  const freq = [...count].filter(([, c]) => c >= min).map(([n]) => n);
  const near = (n) => freq.some((f) => Math.abs(f.length - n.length) <= 3 && editDistance(f, n) <= Math.max(2, Math.floor(f.length / 6)));
  return lines.filter((l) => { const n = capsNorm(l); return !n || l.startsWith('@@') || !(count.get(n) >= min || near(n)); }).join('\n');
}
/** Common clean-ups for scanned books: drop-capital misreadings, "**" for an opening quote,
 *  running heads left as headings. */
function scanTidy(b) {
  for (const c of b.chapters) {
    c.blocks = c.blocks.filter((x) => !(x.t === 'h' && /^(preface|introduction|advertisement|contents)\b/i.test(x.text) && x.text.length < 30));
    while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift();
  }
  mapBlocks(b, (x) => {
    let t = unshout(textOf(x))
      .replace(/^rr?i(?=HE)/, 'T').replace(/^r (?=[A-Z])/, '').replace(/^([A-Z])\s(?=[A-Z]{2,}\b)/, '$1')
      .replace(/^rpH/, 'TH').replace(/\s*-\*-\s*/g, ' ')
      // misread drop capitals
      .replace(/^Tt(?= )/, 'It').replace(/^(?:rP|np|rp)HE/, 'THE').replace(/^(?:Ttte|TXrE|Txre) /, 'We ').replace(/^Ttthen /, 'When ')
      .replace(/^[“"]?Tpropose\b/, 'I propose').replace(/^Tt(?=aving )/, 'H').replace(/^THEKE /, 'THERE ')
      .replace(/(^|\s)(?:\*\*|['‘]\*|\*['‘]?)\s?(?=[A-Za-z])/g, '$1“')
      .replace(/(?<=[a-z])&(?=[a-z])/g, '').replace(/\bwhichoccurs\b/, 'which occurs');
    t = unshout(t);
    return typeof x === 'string' ? t : { ...x, text: t };
  });
}
/** Roman numeral as OCR may read it (VI → VL, VII → Vn, XI → XL …) */
const romanOcr = (n) => n.replace(/II$/, '(?:II|n|U|ll|Il|1I|I1|IL|lL|il)').replace(/(?<!\(\?:)I(?![I|1nUl)])/g, '[IlL1]');
/** Chapters headed "CHAPTER I." etc.; list = [title, …] in order */
const chapterSpecs = (list, { word = 'CHAP[A-Z]*', after, numbered = true } = {}) => list.map((t, i) => ({ find: '', re: `^${word}\\.?\\s+${romanOcr(roman(i + 1))}\\.?\\s*$`, title: numbered ? `Chapter ${roman(i + 1)}. ${t}` : t, after: i === 0 ? after : undefined }));
/** Replace words throughout a book: pairs of [regex, replacement]. */
function replaceAll(b, pairs) {
  mapBlocks(b, (x) => { let t = textOf(x); for (const [re, s] of pairs) t = t.replace(re, s); return typeof x === 'string' ? t : { ...x, text: t }; });
}
const titled = (list) => list.map((t) => ({ find: t.toUpperCase().replace(/[’']/g, "'"), title: t }));
/** Curl the straight double quotes of an OCR text before conversion: a quote attached to the
 *  word before it closes, one attached only to the word after it opens, and a free-standing
 *  one ("  What … ?  ") alternates within the paragraph. */
function smartenQuotes(text) {
  return text.split(/(\n[ \t]*\n)/).map((p) => {
    let open = false;
    return p.replace(/(^|[\s\S])"(?=([\s\S]?))/g, (m, before, after, off) => {
      const sb = !before || /\s|[(\[—–-]/.test(before), sa = !after || /\s/.test(after);
      let q;
      if (!sb && !(/[—–-]/.test(before))) q = '”';
      else if (sb && !sa) q = '“';
      else q = open ? '”' : '“';
      open = q === '“';
      return before + q;
    }).replace(/“[ \t]+/g, '“').replace(/[ \t]+”/g, '”');
  }).join('');
}
/** Running heads that are partly in small capitals or misread ("THE minister's ORDINARY
 *  CONVERSATION. 273"): a short line with a page number at one end and mostly capitals. */
function dropHeadsLoose(text) {
  return text.split('\n').filter((l) => {
    const t = l.trim();
    if (t.length > 75 || !/^[\dIl]{1,3}\s|\s\d{1,3}\.?$/.test(t)) return true;
    const caps = (t.match(/\b[A-Z][A-Z'^"=\-]{3,}/g) || []).length;
    const words = (t.match(/[A-Za-z]{3,}/g) || []).length;
    return !(caps >= 2 && caps / words >= 0.5);
  }).join('\n');
}
const ocrPrep = (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t)));
/** Words that the scan printed with a hyphen at a line end and the converter joined
 *  ("self-\nsufficiency" → "selfsufficiency"): put the hyphen back when the joined word is
 *  unknown and both halves are words. */
const COMPOUND_FIRST = /^(self|fellow|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|well|ever|never|soul|prayer|half|thrice|long|large|high|open|god|heaven|heart|church|sabbath|sunday|family|good|ill|new|far|all|short|broken|warm|cold|hard|kind|tender|faint|world|sin|bible|man|men|after|fore|over|under|non|earth|home|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|daily|day|night|life|death|mid|full|wide|deep|sweet|blood|bread|fire|fellow|holy|spirit|grace|love|praise|lord|word|text|pulpit|anxious|sabbath|half|cross|vine|book|school|field|house|well)/;
function restoreHyphens(b) {
  const V = modernVocab();
  const known = (w) => (V.get(w) || 0) >= 2;
  let n = 0;
  replaceAll(b, [[/\b[A-Za-z]{6,}\b/g, (w) => {
    const l = w.toLowerCase();
    if (known(l)) return w;
    const m = COMPOUND_FIRST.exec(l);
    if (!m) return w;
    for (let k = l.length - 3; k >= 3; k--) { const a = l.slice(0, k), r = l.slice(k); if (known(a) && r.length >= 3 && known(r)) { n++; return w.slice(0, k) + '-' + w.slice(k); } }
    return w;
  }]]);
  console.log(`  hyphens restored: ${n}`);
}
/** Clean-ups shared by the scanned books of this section. */
function scanTidy2(b, { keepRefs = false } = {}) {
  replaceAll(b, [
    [/\.\s?\?/g, '?'], [/(?<=[a-z])\.f(?=\s|$)/g, '?'], [/(?<=[a-z])\.(?=['’]{2})['’]{2}/g, '?”'],
    [/(?<=[a-z])\}(?=['’]?\s|[.,;:]|$)/g, 'y'], [/(?<=[a-z])\}['’](?=\s)/g, 'y'], [/(?<=[a-z])\}r?(?=[a-z])/g, 'y'], [/\}ou\b/g, 'you'], [/(?<=[a-z])\}\//g, 'y'], [/\bxiii\. 3\}J,/g, 'xiii. 38,'], [/\b2Peteri\. /g, '2 Peter i. '], [/\b3Tou\b/g, 'you'], [/\boft lie\b/g, 'of the'], [/\bTliefear\b/g, 'The fear'], [/\b(\d+)\s105\/’/g, '$1 10s.’'],
    [/(^|[\s—(])(?:£\{|\{\{|££|\{£)\s?(?=[A-Za-z])/g, '$1“'], [/\}(?=mu\b)/g, 'yo'], [/\balwa\}['’]s\b/g, 'always'],
    [/\s+([,.;:!?])(?=\s|$)/g, '$1'], [/(^|[\s—(])[{£]\s?(?=[A-Za-z])/g, '$1‘'], [/([“‘(])\s+/g, '$1'], [/\s*\}(?=[—\s]|$)/g, ''], [/\s{2,}/g, ' '],
    [/(?<=[a-z]) [PV](?=\s+[A-Z“‘]|\s*$|[”’])/g, '?'],
    [/(^|[.!?:;—]\s)[1l]\s(?=[A-Z][a-z][^'’]{0,120}['’])/g, '$1‘'],
    [/(?<=[A-Za-z])'(?=[A-Za-z])/g, '’'], [/(^|[\s(\[—–“])'\s?(?=[A-Za-z])/g, '$1‘'], [/'/g, '’'], [/‘\s+/g, '‘'],
  ]);
  restoreHyphens(b);
  fixOddChars(b);
  joinSplitWords(b);
  if (!keepRefs) dropRefBlocks(b);
  mergeBroken(b);
}
/** "com mandments", "hypo crisy" (a line-end hyphen lost before a quotation mark) → one word;
 *  "Aconsiderable", "Letmethen", "endurethfor" (words run together) → two. */
function joinSplitWords(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  let joined = 0, split = 0;
  replaceAll(b, [
    [/\b([A-Za-z]{2,})\s([a-z]{2,})\b/g, (m, a, c) => { if (cnt(a + c) >= 5 && (cnt(a) < 3 || cnt(c) < 3) && !(cnt(a) >= 50 && cnt(c) >= 50)) { joined++; return a + c; } return m; }],
    [/\b([a-z]{3,}eth)(for|unto|his|not|me|thee|them|in|to|the|up|out|all|him)\b/g, (m, a, c) => { if (cnt(m) === 0 && cnt(a) >= 1) { split++; return `${a} ${c}`; } return m; }],
    [/\b[A-Za-z]{5,}\b/g, (w) => {
      if (cnt(w) > 0 || /^[A-Z][a-z]+$/.test(w) && !/^[AIO][a-z]/.test(w)) return w;
      let best = null, bestN = 0;
      for (let k = 1; k < w.length - 1; k++) {
        const a = w.slice(0, k), c = w.slice(k);
        if (k === 1 && !/^[AIOa]$/.test(a)) continue;
        if (c.length < 2 || (k > 1 && a.length < 2)) continue;
        const n = Math.min(k === 1 ? 1000 : cnt(a), cnt(c));
        if (n >= 30 && n > bestN) { best = [a, c]; bestN = n; }
      }
      if (!best) return w;
      split++; return best.join(' ');
    }],
  ]);
  console.log(`  split words joined: ${joined}, run-together words split: ${split}`);
}
/** Footnote debris left in the text: a paragraph that is mostly Scripture references. */
function dropRefBlocks(b) {
  let n = 0;
  for (const c of b.chapters) c.blocks = c.blocks.filter((x) => {
    const t = textOf(x);
    if (t.length > 600 || x.t === 'sig') return true;
    const rest = t.replace(/\b(?:[1-3I]\s?)?[A-Z][a-z]{0,8}[.,]?\s+(?:[ivxlcIl]+|hi|ii|in)[.,]+\s*[\d,;\s\-—–&]*/g, '').replace(/\b(?:Verses?|Ver|Comp|Ib|See|Compare|Cp|Also|with|and)\.?\s*[\d,;\s\-—–]*/g, '').replace(/[^A-Za-z]/g, '');
    const drop = rest.length < t.replace(/[^A-Za-z]/g, '').length * 0.35 && /[ivxlc]+\.\s*\d/.test(t);
    if (drop) { n++; if (process.env.SHOW_DROPS) console.log(`    dropped: ${t.slice(0, 110)}`); }
    return !drop;
  });
  console.log(`  reference-only paragraphs dropped: ${n}`);
}
/** Words with a digit or stray sign inside ("w4th", "th©", "£an", "p6int"), a misread capital
 *  ("Eecollect" → "Recollect") or a drop capital run into the next word ("Itrust", "Ik reply"):
 *  try the likely readings and take one that is a common word. */
function fixOddChars(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  const recase = (orig, w) => (/^[A-Z£©]/.test(orig) || /^[0-9]/.test(orig) && /^[A-Z]/.test(orig.replace(/[^A-Za-z]/g, '')) ? w[0].toUpperCase() + w.slice(1) : w);
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  let n = 0;
  replaceAll(b, [
    [/(?<![A-Za-z0-9])[A-Za-z£©®¢§]*[A-Za-z][0-9£©®¢§][A-Za-z£©®¢§0-9]*|(?<![A-Za-z0-9&])[£©®¢§0-9][a-z]{2,}\b/g, (w) => {
      if (/^\d+(st|nd|rd|th|d|s)$/.test(w) || !/[a-z]/.test(w)) return w;
      let best = null, bestN = 4;
      const odd = [...w].map((ch, i) => (/[0-9£©®¢§]/.test(ch) ? i : -1)).filter((i) => i >= 0);
      if (odd.length > 2) return w;
      const tryW = (c) => { const k = cnt(c); if (k > bestN && /^[a-z]+$/i.test(c)) { best = c; bestN = k; } };
      if (odd.length === 1) { const i = odd[0]; tryW(w.slice(0, i) + w.slice(i + 1)); for (const L of letters) tryW(w.slice(0, i) + L + w.slice(i + 1)); for (const L2 of ['th', 'in', 'ri', 'rn', 'ni', 'ou']) tryW(w.slice(0, i) + L2 + w.slice(i + 1)); }
      else { const [i, j] = odd; for (const L of letters) for (const M of letters) tryW(w.slice(0, i) + L + w.slice(i + 1, j) + M + w.slice(j + 1)); }
      if (!best) return w;
      n++; return recase(w, best.toLowerCase());
    }],
    [/\b[EBKH][a-z]{3,}\b/g, (w) => { if (cnt(w) > 0) return w; const r = 'R' + w.slice(1); if (cnt(r) >= 5) { n++; return r; } return w; }],
    [/^([“‘"]?)I(k|n)? ?([a-z]{2,})\b/, (m, q, k, w) => { const whole = `I${k || ''}${w}`; if (cnt(whole) >= 5 && !k) return m; if (k === 'k' && cnt(w) >= 5) { n++; return `${q}In ${w}`; } if (!k && cnt(w) >= 20 && /^(trust|have|fear|am|do|will|shall|was|had|think|hope|know|must|cannot|can|wish|believe|propose|remember|need|say|feel|may|should|would|could)$/.test(w)) { n++; return `${q}I ${w}`; } return m; }],
  ]);
  console.log(`  odd characters and capitals mended: ${n}`);
}
/** Join a paragraph that a page break split in mid-sentence (the next part begins with a
 *  capital, so the converter left them apart). */
function mergeBroken(b) {
  let n = 0;
  for (const c of b.chapters) {
    const out = [];
    for (const x of c.blocks) {
      const prev = out[out.length - 1];
      if (typeof prev === 'string' && typeof x === 'string' && prev.length > 120 && (/[a-z,]$/.test(prev) || /\b(Mr|Mrs|Dr|St|Rev)\.$/.test(prev)) && /^[A-Za-z“‘(]/.test(x)) { out[out.length - 1] = `${prev} ${x}`; n++; continue; }
      out.push(x);
    }
    c.blocks = out;
  }
  console.log(`  paragraphs rejoined: ${n}`);
}

/** "CHAPTER IX," etc.: like chapterSpecs, allowing a comma or no stop after the number */
const chapterSpecs2 = (list, { word = 'CHAP[A-Z]*', after, numbered = true, start = 1 } = {}) => list.map((t, i) => ({ find: '', re: `^${word}[.,]?\\s+${romanOcr(roman(i + start))}[.,]?\\s*$`, title: numbered ? `Chapter ${roman(i + start)}. ${t}` : t, after: i === 0 ? after : undefined }));
/** Drop short blocks at the start or end of a chapter that are mostly misread words (an
 *  ornamental or black-letter heading the OCR could not read). */
function dropGarbageEdges(b) {
  const V = modernVocab();
  const garbage = (x) => {
    const t = textOf(x);
    if (t.length > 50) return false;
    if (t.length < 25 && !/[.?!:;”"’)]$/.test(t)) return true;
    const ws = t.match(/[A-Za-z]+/g) || [];
    return !ws.length || ws.filter((w) => (V.get(w.toLowerCase()) || 0) < 3).length / ws.length >= 0.4 || /^\[?SECOND LECTURE\.?\]?$/i.test(t);
  };
  for (const c of b.chapters) {
    while (c.blocks.length > 1 && garbage(c.blocks[0])) c.blocks.shift();
    while (c.blocks.length > 1 && garbage(c.blocks[c.blocks.length - 1])) c.blocks.pop();
  }
}
/** Footnote reference marks printed as figures after a word or stop ("plea.3 Nay", "them." 6",
 *  "Jesus." l"), not touching numbers that belong to a reference ("ver. 12", "xxiv. 16"). */
function stripNoteMarks(text) {
  return text.split('\n').map((l) => l.replace(/([A-Za-z]\s?[.,;:!?]|[”"'’)?!]|[A-Za-z])(\s?)(\d{1,2}|[\^*†‡§»«]+\d?)(?=[\s—,.;:]|$)/g, (m, a, sp, n, off, all) => {
    const before = all.slice(Math.max(0, off - 14), off + a.length);
    const after = all.slice(off + m.length, off + m.length + 3);
    if (/^[\^*†‡§»«]/.test(n)) return a;
    if (/\b(ver|vers|verse|verses|v|vv|chap|chapter|ch|ps|psalm|psalms|comp|cf|p|pp|vol|art|sect|no|ib|ibid|ed|edit|book|part|sermon|serm|lect|page|and|or|to|of)\.?\s*$/i.test(before)) return m;
    if (/\b[ivxlc]+\.\s*\d*[,;]?\s*$/i.test(before) && /[.,;]$/.test(a)) return m; // "xxiv. 16"
    if (/\d[,;:]\s*$/.test(before)) return m; // "25, 32"
    if (n === '1' && sp && /^\s[a-z]/.test(after) && /\b(give|gave|shall|will|have|had|am|was|do|did|may|might|can|could|would|should|must|that|when|if|as|so|and|but|which|what|then|than|for|lest|because|whom|who|said|say|now|yet|here|lo|behold|where|while|till|until|therefore)$/i.test(before)) return `${a} I`;
    if (/^[A-Za-z]$/.test(a)) return !sp || /^(\s[a-z—]|\s?$)/.test(after) ? a : m; // "repeated1", "praise 9 be"
    return a;
  }).replace(/([A-Za-z][.,;:!?”"’]?)\s+l(?=\s+[A-Za-z—]|\s*$)/g, '$1')).join('\n');
}
/** A footnote at the foot of a page: a figure or mark ("1", "i", "*") and the note. */
const NOTE_RE = '^\\s*(?:[\\d*†‡§>»«]{1,2}|[lis])\\s+(?![.)])\\S';
/** A word broken at a line end whose hyphen the scan lost ("seek" / "ing", "ever" / "lasting"):
 *  join the two lines' words when the joined word is a common word. */
function joinLineBreaks(text) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  const lines = text.split('\n');
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = /([A-Za-z]{2,})\s*$/.exec(lines[i]);
    const b = /^\s*([a-z]{2,})([,.;:!?)]*)(\s|$)/.exec(lines[i + 1]);
    if (!a || !b || /-\s*$/.test(lines[i])) continue;
    const j = a[1] + b[1];
    if (cnt(j) >= 5 && !/^(away|anyone|into|upon|cannot|indeed|without|within|whatever|whoever|herein|thereof|therein|together|forgive|before|behold|become|beside|someone|maybe|nobody|today|tomorrow)$/i.test(j) && (cnt(j) * 4 > Math.min(cnt(a[1]), cnt(b[1])) || cnt(b[1]) < 30)) {
      lines[i] = lines[i].replace(/\s*$/, '') + b[1] + b[2];
      lines[i + 1] = lines[i + 1].slice(b[0].length);
    }
  }
  return lines.join('\n');
}
/** A sermon's text at its head: "“…”—John, xiv. 6." → {t:'sig'} */
function textSig(c) {
  const f = c.blocks[0];
  if (typeof f !== 'string' || f.length > 900) return;
  const m = /^[“"‘*\s]*(.+?)[”"’'*\s.,]*[—–-]+\s*((?:\d\s*)?[A-Z][A-Za-z]+[.,]?\s*[ivxlcdmIVXLCDM]+[.,]?\s*[\d,\s\-–]*?)\.?\s*$/.exec(f);
  if (!m) return;
  c.blocks[0] = { t: 'sig', text: `“${m[1].replace(/[“”]/g, '').replace(/[.,;:]$/, '')}${/[?!]$/.test(m[1]) ? '' : '.'}” — ${tidyRef(m[2].replace(/,(?=\s*[ivxlc])/i, ''))}` };
}

// ═════════════════════════════ page layout (archive.org _djvu.xml) ═════════════════════════════
// The plain OCR text (_djvu.txt) loses the page: footnotes in small type run into the text,
// and paragraphs split by a page break cannot be told from new ones. The _djvu.xml has every
// word with its position, so the text can be rebuilt page by page: running heads and page
// numbers dropped, footnotes (a run of small-type lines at the foot of a page) set apart and
// placed after the paragraph they belong to, small-type extracts inside the text marked as
// quotations, and paragraphs found by their indented first line.
const xmlSrc = (id) => rawPath(`xml/${id}.xml`, `https://archive.org/download/${id}/${id}_djvu.xml`);
const decXml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
/** Pages of lines: { text, l, r, t, b, h (median word height), n (words) } */
function xmlPages(id) {
  const xml = readFileSync(xmlSrc(id), 'utf8');
  return xml.split('<OBJECT ').slice(1).map((pg, pageNo) => {
    const lines = [];
    for (const ln of pg.split('<LINE').slice(1)) {
      // (added here) the OCR's confidence in each word, where the file gives it
      const ws = [...ln.matchAll(/<WORD coords="(-?\d+),(-?\d+),(-?\d+),(-?\d+)[^"]*"([^>]*)>([^<]*)<\/WORD>/g)].map((m) => ({ l: +m[1], b: +m[2], r: +m[3], t: +m[4], c: /x-confidence="(\d+)"/.exec(m[5]) ? +/x-confidence="(\d+)"/.exec(m[5])[1] : 100, w: decXml(m[6]) })).filter((w) => w.w.trim());
      if (!ws.length) continue;
      if (ws.every((w) => w.l > 0)) ws.sort((a, c) => a.l - c.l); // (added here) a line's words from left to right
      lines.push({ text: ws.map((w) => w.w).join(' '), words: ws, l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), t: Math.min(...ws.map((w) => w.t)), b: Math.max(...ws.map((w) => w.b)), h: median(ws.map((w) => w.b - w.t)), n: ws.length, page: pageNo });
    }
    // lines without a position (coords 0) stay where the OCR put them
    for (const [i, x] of lines.entries()) if (x.t <= 0 && x.l <= 0) { x.noPos = true; x.t = i > 0 ? lines[i - 1].t + 1 : 0; x.l = i > 0 ? lines[i - 1].l : 0; x.r = i > 0 ? lines[i - 1].r : 0; x.h = i > 0 ? lines[i - 1].h : x.h; }
    lines.sort((a, c) => (Math.abs(a.t - c.t) < Math.min(a.h, c.h) * 0.5 ? a.l - c.l : a.t - c.t));
    // words of one printed line split into two OCR lines (side by side): join them
    const out = [];
    for (const x of lines) { const p = out[out.length - 1]; if (p && Math.abs(p.t - x.t) < Math.min(p.h, x.h) * 0.5 && x.l > p.r) { p.text += ' ' + x.text; p.words = [...p.words, ...x.words]; p.r = x.r; p.b = Math.max(p.b, x.b); p.n += x.n; } else out.push({ ...x }); }
    return out;
  });
}
/** (added here) The share of a line's words that are dictionary words. */
function knownShare(text) {
  const ws = text.match(/[A-Za-z]{2,}/g) || [];
  if (!ws.length) return 0;
  const V = modernVocab();
  return ws.filter((w) => (V.get(w.toLowerCase()) || 0) >= 3).length / ws.length;
}
/** (added here) A line of scanning noise: mostly signs, or mostly words that are not words. */
function isNoiseLine(text) {
  const t = text.trim();
  const letters = t.replace(/[^A-Za-z]/g, '').length;
  if (!letters) return true;
  if (/^[“‘]?[a-z]{3,}[.,;:!?”’)—-]*$/.test(t)) return false; // the end of a word broken at the foot of the page ("cations!")
  if (letters / t.replace(/\s/g, '').length < 0.55) return true;
  const ws = t.match(/[A-Za-z]{2,}/g) || [];
  if (!ws.length) return t.length > 2;
  const V = modernVocab();
  const known = ws.filter((w) => (V.get(w.toLowerCase()) || 0) >= 3 && (w.length > 2 || /^(an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|oh|on|or|so|to|up|us|we|ye)$/i.test(w))).length;
  return known / ws.length < 0.5;
}
// ───────────── (added here) a fresh OCR of the page images ─────────────
// Some scans were read by archive.org from yellowed, low-contrast pages, and whole lines came
// out as noise. The page images are fetched (archive.org /page/n<i>.jpg), turned to black and
// white with ImageMagick in two ways (contrast stretched and thresholded; and an adaptive local
// threshold, better on pale or half-empty pages) and read again with Tesseract; for each page
// the reading with more dictionary words is used. The word boxes (TSV) are kept in
// <rawDir>/reocr/<id>/ and read like the _djvu.xml. Needs `convert` and `tesseract` only when
// a page's TSV is missing.
function reocrPages(id, count, range = [0, count - 1]) {
  const dir = join(RAW, 'reocr', id);
  mkdirSync(dir, { recursive: true });
  const missing = [];
  for (let i = range[0]; i <= range[1]; i++) if (!existsSync(join(dir, `n${i}.tsv`)) || !existsSync(join(dir, `n${i}.lat.tsv`))) missing.push(String(i));
  if (missing.length) {
    console.log(`  re-reading ${missing.length} page images of ${id} with tesseract …`);
    const list = join(dir, 'missing.txt');
    writeFileSync(list, missing.join('\n') + '\n');
    // each page: download → black and white (two ways) → tesseract TSV (four pages at a time); the images are then deleted
    const one = 'set -e; d="$1"; id="$2"; i="$3"; img="$d/n$i.jpg"; '
      + 'curl -sS -L --fail --retry 3 -m 300 -o "$img" "https://archive.org/download/$id/page/n$i.jpg"; '
      + 'if [ ! -s "$d/n$i.tsv" ]; then convert "$img" -colorspace Gray -normalize -threshold 58% "$d/n$i.png"; '
      + 'OMP_THREAD_LIMIT=1 tesseract "$d/n$i.png" "$d/n$i.tmp" --psm 4 tsv >/dev/null 2>&1; mv "$d/n$i.tmp.tsv" "$d/n$i.tsv"; fi; '
      + 'convert "$img" -colorspace Gray -lat 60x60-8% "$d/n$i.lat.png"; '
      + 'OMP_THREAD_LIMIT=1 tesseract "$d/n$i.lat.png" "$d/n$i.lattmp" --psm 4 tsv >/dev/null 2>&1; mv "$d/n$i.lattmp.tsv" "$d/n$i.lat.tsv"; '
      + 'rm -f "$img" "$d/n$i.png" "$d/n$i.lat.png"';
    execFileSync('bash', ['-c', `xargs -P 4 -I{} bash -c '${one}' _ "$0" "$1" {} < "$2"`, dir, id, list], { stdio: 'inherit' });
  }
  const V = modernVocab();
  const tsvRows = (f) => readFileSync(join(dir, f), 'utf8').split('\n').slice(1).map((r) => r.split('\t')).filter((r) => r[0] === '5' && r[11] && r[11].trim());
  const goodWords = (rows) => rows.filter((r) => /^[A-Za-z]{3,}[,.;:!?”’]?$/.test(r[11]) && (V.get(r[11].replace(/[^A-Za-z]/g, '').toLowerCase()) || 0) >= 3).length;
  const pages = [];
  for (let i = 0; i < count; i++) {
    if (i < range[0] || i > range[1]) { pages.push([]); continue; } // (only the pages asked for are read)
    const a = tsvRows(`n${i}.tsv`), b = tsvRows(`n${i}.lat.tsv`);
    const rows = goodWords(b) > goodWords(a) + 2 ? b : a;
    const byLine = new Map();
    for (const r of rows) {
      const key = `${r[2]}.${r[3]}.${r[4]}`;
      const w = { l: +r[6], t: +r[7], r: +r[6] + +r[8], b: +r[7] + +r[9], c: Math.round(+r[10]), w: r[11] };
      (byLine.get(key) || byLine.set(key, []).get(key)).push(w);
    }
    const lines = [...byLine.values()].map((ws) => ({ text: ws.map((w) => w.w).join(' '), words: ws, l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), t: Math.min(...ws.map((w) => w.t)), b: Math.max(...ws.map((w) => w.b)), h: median(ws.map((w) => w.b - w.t)), n: ws.length, page: i }));
    lines.sort((a, c) => (Math.abs(a.t - c.t) < Math.min(a.h, c.h) * 0.5 ? a.l - c.l : a.t - c.t));
    const out = [];
    for (const x of lines) { const p = out[out.length - 1]; if (p && Math.abs(p.t - x.t) < Math.min(p.h, x.h) * 0.5 && x.l > p.r) { p.text += ' ' + x.text; p.words = [...p.words, ...x.words]; p.r = x.r; p.b = Math.max(p.b, x.b); p.n += x.n; } else out.push({ ...x }); }
    pages.push(out);
  }
  return pages;
}
/** (added here) The same for some pages only. */
function reocrWitnessRange(id, range) {
  const out = join(RAW, 'ia', `${id}.reocr-${range.join('-')}.txt`);
  if (!existsSync(out)) writeFileSync(out, reocrPages(id, xmlPages(id).length, range).map((ls) => ls.map((x) => x.text).join('\n')).join('\n\n'));
  return `${id}.reocr-${range.join('-')}`;
}
/** (added here) The plain text of the fresh OCR, page by page, written next to the archive.org
 *  texts as <id>.reocr.txt; returns the id to pass as a witness. */
function reocrWitness(id) {
  const out = join(RAW, 'ia', `${id}.reocr.txt`);
  if (!existsSync(out)) writeFileSync(out, reocrPages(id, xmlPages(id).length).map((ls) => ls.map((x) => x.text).join('\n')).join('\n\n'));
  return `${id}.reocr`;
}
const NOTE_MARK = /^\s*(?:[*†‡§¶|]|\(\d{1,2}\)|\d{1,2}\b|[a-z/]\s)/;
/**
 * Rebuild the text of an archive.org scan from its page layout. Options:
 *   noteMark  regex for the start of a footnote (default NOTE_MARK)
 *   small     a line is in small type below this share of the body text height (default 0.86)
 *   pages     [first, last] page indexes to use
 * Returns text in the form text-to-library.mjs reads (paragraphs separated by blank lines),
 * with "⟦q⟧" before a small-type extract and "⟦n⟧" before each footnote paragraph.
 */
function layoutText(id, opts = {}) {
  const pages = opts.reocr ? reocrPages(id, xmlPages(id).length, opts.pages) : xmlPages(id); // (reocr added here)
  const [p0, p1] = opts.pages || [0, pages.length - 1];
  const all = pages.slice(p0, p1 + 1).flat().filter((x) => x.n >= 5);
  const H = median(all.map((x) => x.h)); // body type height
  const smallH = H * (opts.small || 0.86);
  // line pitch of the body type, and of each line (distance to the nearest line above or below)
  const pitchOf = (lines, i) => Math.min(i > 0 ? lines[i].t - lines[i - 1].t : 1e9, i + 1 < lines.length ? lines[i + 1].t - lines[i].t : 1e9);
  const P = median(pages.slice(p0, p1 + 1).flatMap((ls) => ls.map((x, i) => (x.n >= 5 && x.h >= smallH ? pitchOf(ls, i) : 0)).filter((d) => d > H && d < H * 4)));
  const isSmall = (lines, i) => {
    const x = lines[i];
    const gaps = [];
    for (let j = Math.max(1, i - 2); j <= Math.min(lines.length - 1, i + 2); j++) { const d = lines[j].t - lines[j - 1].t; if (d > H * 0.5 && d < H * 3) gaps.push(d); }
    if (!gaps.length) return x.h < smallH;
    const sp = median(gaps);
    if (opts.smallPitch && sp < P * opts.smallPitch) return true; // (added here: smaller type known by its closer lines)
    return sp < P * 0.72 || (x.h < smallH && Math.min(sp, pitchOf(lines, i)) < P * 0.9) || (sp < P * 0.82 && x.h < H * 0.97);
  };
  const markRe = opts.noteMark || NOTE_MARK;
  const paras = []; // { kind: 'p'|'h'|'q'|'n', lines: [] }
  let cur = null; // the open body paragraph
  let pending = []; // notes waiting for the end of the current paragraph
  let openNote = null; // a note that runs on to the next page
  let lastNote = null;
  let prevPageLines = [], pageLines0 = [];
  const close = () => {
    if (cur) {
      // a paragraph mostly in small type is an extract
      if (cur.kind === 'p' && cur.small.filter(Boolean).length / cur.small.length > 0.6) { cur.kind = 'q'; stats.quotes++; }
      paras.push(cur); cur = null;
    } if (pending.length) { paras.push(...pending); pending = []; } };
  const stats = { notes: 0, quotes: 0, heads: 0 };
  if (opts.lineFix) for (const ls of pages) for (const x of ls) x.text = opts.lineFix(x.text);
  for (let p = p0; p <= p1; p++) {
    let lines = pages[p].filter((x) => x.text.trim());
    // (splitGaps added here) a line with a wide gap in it is two things side by side (the text and a gloss in the margin): split it
    if (opts.splitGaps) lines = lines.flatMap((x) => {
      if (x.noPos || x.words.length < 2) return [x];
      const ws = [...x.words].sort((a, c) => a.l - c.l), segs = [[ws[0]]];
      for (let i = 1; i < ws.length; i++) { if (ws[i].l - ws[i - 1].r > H * opts.splitGaps) segs.push([]); segs[segs.length - 1].push(ws[i]); }
      if (segs.length === 1) return [x];
      return segs.map((g) => ({ ...x, words: g, text: g.map((w) => w.w).join(' '), l: Math.min(...g.map((w) => w.l)), r: Math.max(...g.map((w) => w.r)), n: g.length }));
    });
    // (added here) show-through and specks read as lines of non-words: drop them before the
    // text column is measured
    // (added here) a column of side-notes beside the text (Kistler's numbered captions in
    // Luther's Prayers): words left of the main column, set off from it by a wide space, and
    // lines wholly in the margin that do not carry on a full-width paragraph
    if (opts.sideNotes) {
      const W = Math.max(...lines.map((x) => x.r));
      // the left edge of the main column: the line start (right of the margin) most lines share
      const cands = lines.filter((x) => x.n >= 3).map((x) => x.words.find((w) => w.l > W * 0.2)?.l).filter(Boolean).sort((a2, c) => a2 - c);
      let mainLeft = null, best = 5;
      for (const c of cands) { const k = cands.filter((v) => v >= c - 2 && v <= c + 25).length; if (k > best) { best = k; mainLeft = c; } }
      if (mainLeft) {
        const leftOf = (x) => x.words.filter((w) => w.r < mainLeft - 8);
        const mainOf = (x) => x.words.filter((w) => w.l >= mainLeft - 18);
        const startsAtEdge = (x) => { const m = mainOf(x); return m.length && m[0].l >= mainLeft - 18 && m[0].l <= mainLeft + 70; };
        // lines of the main column: nothing in the margin; then, spreading up and down from them,
        // lines whose text starts at the column's edge with a few words (a side-note) before it
        const twoCol = lines.map((x) => !leftOf(x).length && startsAtEdge(x));
        if (twoCol.filter(Boolean).length < 3) twoCol.fill(false); // a page of full-width text
        // lines of full-width text (no wide space before the main column), and the lines set
        // under them at the same left edge (a paragraph's short last line): never side-notes
        const fullLine = (x) => { const k = x.words.findIndex((w) => w.l >= mainLeft - 18); return x.words[0].l < mainLeft - 100 && k > 0 && x.words.slice(0, k).filter((w) => /[A-Za-z]{2}/.test(w.w)).length >= 3 && x.words.slice(0, k + 1).every((w, i, a) => i === 0 || w.l - a[i - 1].r < 55) && x.r > mainLeft + 300; };
        const fullRun = lines.map(fullLine);
        for (let i = 1; i < lines.length; i++) if (!fullRun[i] && fullRun[i - 1] && Math.abs(lines[i].words[0].l - lines[i - 1].words[0].l) <= 20 && lines[i].t - lines[i - 1].t < lines[i - 1].h * 2.6) fullRun[i] = true;
        for (let changed = true; changed;) {
          changed = false;
          lines.forEach((x, i) => {
            if (twoCol[i] || fullRun[i] || !(twoCol[i - 1] || twoCol[i + 1])) return;
            const lf = leftOf(x), m = mainOf(x);
            if (lf.length + m.length < x.words.length) return; // a word across the gutter: a full-width line
            const gap = lf.length && m.length ? m[0].l - lf[lf.length - 1].r : 0;
            const nw = lf.filter((w) => /[A-Za-z]{2}/.test(w.w)).length; // words, not specks
            const mw = m.filter((w) => /[A-Za-z]{2}/.test(w.w));
            if ((!mw.length && nw <= 3) || (mw.length && startsAtEdge(x) && nw <= 3 && (gap >= 55 || nw <= 1 && gap >= 25))) { twoCol[i] = true; changed = true; }
          });
        }
        if (process.env.DEBUG_SIDE && +process.env.DEBUG_SIDE === p) lines.forEach((x, i) => console.error(`    ml${mainLeft} ${twoCol[i] ? 'T' : ' '}${fullRun[i] ? 'F' : ' '} ${x.words[0].l} ${x.text.slice(0, 60)}`));
        lines = lines.flatMap((x, i) => {
          if (!twoCol[i]) return [x];
          const lf = leftOf(x), m = mainOf(x);
          if (!lf.length) return [x];
          if (process.env.SHOW_NOISE) console.error(`    side-note p${p}: ${lf.map((w) => w.w).join(' ')}   ||  ${m.map((w) => w.w).join(' ').slice(0, 40)}`);
          if (!m.some((w) => /[A-Za-z]{2}/.test(w.w))) return [];
          return [{ ...x, words: m, text: m.map((w) => w.w).join(' '), l: Math.min(...m.map((w) => w.l)), n: m.length }];
        });
      }
    }
    // (added here) specks beside a line, set off from it by a wide space: drop them
    if (opts.noise) lines = lines.map((x) => {
      if (x.noPos || x.words.length < 2) return x;
      const ws = [...x.words];
      const h = median(ws.map((w) => w.b - w.t)) || 30;
      const weak = (w) => w.c < 50 && !(/[A-Za-z]{2}/.test(w.w) && knownShare(w.w) === 1);
      while (ws.length > 1 && ws[1].l - ws[0].r > h * 1.6 && weak(ws[0])) ws.shift();
      while (ws.length > 1 && ws[ws.length - 1].l - ws[ws.length - 2].r > h * 1.6 && weak(ws[ws.length - 1])) ws.pop();
      if (ws.length === x.words.length) return x;
      if (process.env.SHOW_NOISE) console.error(`    edge specks p${p}: ${x.text}  →  ${ws.map((w) => w.w).join(' ')}`);
      return { ...x, words: ws, text: ws.map((w) => w.w).join(' '), l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), n: ws.length };
    });
    if (opts.noise) lines = lines.filter((x) => {
      const keep = !isNoiseLine(x.text) && (opts.conf === false || median(x.words.map((w) => w.c)) >= (opts.minConf ?? 40) || x.n >= 3 && knownShare(x.text) >= 0.75 || knownShare(x.text) === 1 && /[A-Za-z]{3}/.test(x.text));
      if (!keep && process.env.SHOW_NOISE && !isNoiseLine(x.text)) console.error(`    noise p${p}: ${x.text}`);
      return keep;
    });
    prevPageLines = pageLines0;
    const pageLines = []; // body lines of this page: { para, idx }
    pageLines0 = pageLines;
    if (!lines.length) continue;
    const wide = lines.filter((x) => x.n >= 4);
    if (!wide.length) { continue; }
    // the text column: the second-outermost line ends (verse or a short page must not narrow it)
    const ls = wide.map((x) => x.l).sort((a, b) => a - b), rs = wide.map((x) => x.r).sort((a, b) => b - a);
    let L = ls[Math.min(1, ls.length - 1)], R = rs[Math.min(1, rs.length - 1)];
    // (medianColumn added here) glosses beside many lines: the column is where most lines begin and end
    if (opts.medianColumn) {
      // the justified edges: the positions where most words begin (left) and end (right)
      const peak = (vals) => { const h = new Map(); for (const v of vals) { const k = Math.round(v / 12); h.set(k, (h.get(k) || 0) + 1); } let best = null; for (const [k, n] of h) if (!best || n > best[1]) best = [k, n]; return best ? best[0] * 12 : 0; };
      const ws = wide.flatMap((x) => x.words);
      L = peak(ws.map((w) => w.l)); R = peak(ws.map((w) => w.r));
      if (!(R > L + H * 10)) { L = median(wide.map((x) => x.l)); R = median(wide.map((x) => x.r)); }
    }
    // specks and marks in the margins: words outside the text column
    lines = lines.map((x) => {
      if (x.noPos) return x;
      const tol = opts.marginTol ?? 1.5; // (marginTol added here: glosses printed close beside the text)
      const ws = x.words.filter((w) => (opts.medianColumn ? w.l > L - H * tol && w.l < R + H * tol : w.l > L - H * tol && w.r < R + H * tol));
      if (ws.length === x.words.length) return x;
      if (!ws.length) return null;
      return { ...x, words: ws, text: ws.map((w) => w.w).join(' '), l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), n: ws.length };
    }).filter(Boolean);
    if (!lines.length) continue;
    for (let pass = 0; pass < (opts.headPasses || 1); pass++) { // (headPasses added here: a page number on its own line above the running head)
    // running head: the first line, if it is short and carries a page number or recurs (left to dropRunningHeads otherwise)
    const head = lines[0];
    if (!head) break;
    const headNorms = (opts.heads || []).map(normHead);
    const core = normHead(head.text.replace(/^\S{1,4}\s+|\s+\S{1,4}$/g, ''));
    const core2 = normHead(head.text.replace(/^\W*\d{1,4}\W*\s+|\s+\W*\d{1,4}\W*$/g, '')); // (added here: "THE CHURCH" keeps its "THE")
    if (headNorms.length && core.length >= 5 && lines.length > 3 && (/[a-z]{2}/.test(head.text) || /\d/.test(head.text) || opts.capsHeads) && headNorms.some((h) => [core, core2].some((cr) => Math.abs(h.length - cr.length) <= 4 && editDistance(h, cr) <= Math.max(2, Math.floor(h.length / 5))))) lines = lines.slice(1);
    else if (head && (pass === 0 || /^\W*\d+\W*$/.test(head.text.trim())) && (head.r - head.l) < (R - L) * 0.85 && /^\W{0,3}[\dIVXLCivxlc]{1,5}\b|\b[\dIVXLCivxlc]{1,5}\W{0,3}$|^\W*\d+\W*$/.test(head.text.trim()) && !/\b(CHAP|PART|LETTER|SECT|BOOK|SERMON|LECT|PSALM|PSA|VOL)|CHA\s?PTER|PTER\b/i.test(head.text) && lines.length > 3 && !(opts.keepScraps && !/\d/.test(head.text) && knownShare(head.text) >= 0.75) && !(!/\d/.test(head.text) && head.n >= 5 && knownShare(head.text) >= 0.75)) lines = lines.slice(1); // (added here: a line of verse, or a line of text beginning “I …”, is not a page number)
    }
    // signature marks and specks at the foot
    while (lines.length && lines[lines.length - 1].text.replace(/\s/g, '').length <= 6 && !/[a-z]{3}/.test(lines[lines.length - 1].text)) lines.pop();
    // a scrap of a few words well below the text (a library stamp, show-through)
    while (lines.length > 3 && !opts.keepScraps) { const z = lines[lines.length - 1], y = lines[lines.length - 2]; if (z.n <= 4 && z.r - z.l < (R - L) * 0.4 && z.t - y.t > H * 3.5) lines.pop(); else break; } // (keepScraps added here)
    lines = lines.filter((x) => !(x.text.replace(/[^A-Za-z]/g, '').length === 0 && x.text.trim().length <= 3));
    if (!lines.length) continue;
    // footnotes: the trailing run of small-type lines (unless the small type runs on at the top
    // of the next page: then it is an extract)
    const small0 = lines.map((x, i) => isSmall(lines, i));
    // a single line misjudged among small-type lines is small type too
    const small = small0.map((v, i) => v || (i > 0 && small0[i - 1] && (i + 1 >= lines.length || small0[i + 1]) && (lines[i].h < H * 1.05 || opts.sandwich))); // (opts.sandwich added here: a garbled line between two lines of small type)
    let k = lines.length;
    while (k > 0 && small[k - 1]) k--;
    // (added here) notes in body-size type: the last lines of the page, below a wider space, beginning with a note mark
    if (opts.gapNotes && k === lines.length) {
      for (let j = Math.max(1, lines.length - 5); j < lines.length; j++) if (lines[j].t - lines[j - 1].t > P * 1.45 && (opts.noteMark || NOTE_MARK).test(lines[j].text)) { k = j; break; }
    }
    // the footnotes begin below a wider space: lines between it and the small type are notes too
    if (k < lines.length) {
      for (let j = Math.max(1, k - 4); j < k; j++) {
        if (lines[j].t - lines[j - 1].t > P * 1.4 && lines[j].h < H * 1.02 && small.slice(j).filter(Boolean).length >= (lines.length - j) * 0.6) { k = j; break; }
      }
    }
    let notes = lines.slice(k);
    const next = pages[p + 1]?.filter((x) => x.text.trim()) || [];
    const nextTopSmall = next.length > 2 && isSmall(next, 1) && isSmall(next, 2);
    const runsOn = openNote || lastNote && notes.length && /^\W{0,2}[a-z]/.test(notes[0].text) && lastNote.page === p - 1;
    if (notes.length && (opts.noNotes || k === 0 && !runsOn || notes.every((x) => x.n < 4) && !opts.gapNotes || nextTopSmall && !markRe.test(notes[0].text) && !runsOn || opts.notesNeedMark && !runsOn && !/^\s*[*†‡§¶]/.test(notes[0].text))) notes = []; // (notesNeedMark added here: small type at the foot without a mark is verse)
    const body = lines.slice(0, lines.length - notes.length);
    if (process.env.DEBUG_PAGE && +process.env.DEBUG_PAGE === p) lines.forEach((x, i) => console.log(`    ${small[i] ? 'S' : ' '} ${i >= body.length ? 'N' : ' '} h${x.h} t${x.t} ${x.text.slice(0, 60)}`));
    const indent = (x) => x.l - L;
    let pitch = median(body.slice(1).map((x, i) => x.t - body[i].t).filter((d) => d > 0)) || H * 2;
    // lines of verse: indented and ending well short of the margin, two or more together
    const verseLike = body.map((x) => indent(x) > H * 1.2 && R - x.r > H * 3 && x.n >= 2 && !/^[^a-z]*$/.test(x.text));
    const verse = verseLike.map((v, i) => v && (verseLike[i - 1] || verseLike[i + 1]) && opts.verse !== false);
    for (let i = 1; i < body.length; i++) if (!verse[i] && verse[i - 1] && indent(body[i]) > H * 1.2 && R - body[i].r > H && /[a-z]/.test(body[i].text) && !(R - body[i].r > 2 * H && Math.abs(indent(body[i]) - (R - body[i].r)) < 2 * H) && opts.verse !== false) verse[i] = true;
    // a paragraph set with a hanging indent (first line out, the rest in): the second line is not a new paragraph
    const hanging = (i) => i > 0 && cur && cur.lines.length === 1 && indent(body[i - 1]) < H * 0.4 && R - body[i - 1].r < H * 1.5 && Math.abs(indent(body[i]) - indent(body[i + 1] || body[i])) < H * 0.4;
    for (const [i, x] of body.entries()) {
      if (verse[i]) { close(); const v = { kind: 'v', lines: [x.text] }; paras.push(v); pageLines.push({ para: v, idx: 0 }); stats.verse = (stats.verse || 0) + 1; continue; }
      const small = isSmall(body, i) && x.n >= 3;
      const centred = indent(x) > 2 * H && R - x.r > 2 * H && Math.abs(indent(x) - (R - x.r)) < 4 * H;
      const isHead = centred && (x.text.length < 70 || /^[^a-z]*$/.test(x.text));
      const gap = i > 0 ? x.t - body[i - 1].t : 0;
      const kind = isHead ? 'h' : 'p';
      const curKind = cur && (cur.kind === 'h' ? 'h' : 'p');
      // small type continuing across a page break joins the paragraph above it only if it was small too
      const smallTurn = cur && cur.kind !== 'h' && i === 0 && cur.small.length && (cur.small.filter(Boolean).length / cur.small.length > 0.5) !== small;
      // the first line of a page carries on the paragraph above when that ended in a broken word or this begins in lower case
      const carries = !process.env.NOCARRY && cur && cur.kind === 'p' && kind === 'p' && cur.lines.length && (/[a-z][-¬]\s*$/.test(cur.lines[cur.lines.length - 1]) && /^\W{0,2}[a-z]/.test(x.text) || i === 0 && /^\W{0,2}[a-z]/.test(x.text));
      const starts = !carries && (kind !== curKind || smallTurn) || kind === 'h' && gap > pitch * 1.6 || !carries && kind !== 'h' && (indent(x) - (i > 0 && !verse[i - 1] ? Math.max(0, indent(body[i - 1])) : 0) > H * 0.7 && indent(x) < H * 6) && !hanging(i) || i > 0 && gap > pitch * 1.7 && kind !== 'h';
      if (!cur || starts) { close(); cur = { kind, lines: [], small: [] }; if (kind === 'h') stats.heads++; }
      cur.lines.push(x.text);
      pageLines.push({ para: cur, idx: cur.lines.length - 1 });
      cur.small.push(small);
      // a short last line ends a paragraph (not a heading)
      if (kind !== 'h' && R - x.r > H * 4 && /[.!?:;”’"')]\s*$/.test(x.text)) close();
    }
    // notes of this page
    const NL = notes.length ? Math.min(...notes.map((x) => x.l)) : 0;
    const pendingBefore = pending.length;
    for (const [i, x] of notes.entries()) {
      const isStart = markRe.test(x.text) && (i === 0 || x.l - NL > H * 0.3 || /[.!?:;”’"')]\s*$/.test(notes[i - 1].text));
      if (i === 0 && !isStart && !openNote && lastNote && lastNote.page === p - 1 && /^\W{0,2}[a-z]/.test(x.text)) openNote = lastNote; // a note running on from the page before
      if (i === 0 && openNote && !isStart) { openNote.lines.push(x.text); openNote.page = p; lastNote = openNote; continue; }
      if (isStart || !openNote) { openNote = { kind: 'n', lines: [] }; pending.push(openNote); stats.notes++; }
      else if (x.l - NL > H * 0.6 && i > 0 && /[.!?:”’"]\s*$/.test(notes[i - 1].text)) { openNote = { kind: 'n', lines: [], cont: true }; pending.push(openNote); }
      openNote.lines.push(x.text);
      openNote.page = p;
      lastNote = openNote;
    }
    // notes placed after the paragraph that carries their mark ("covenant of works, d")
    if (opts.anchorNotes) {
      const fresh = pending.slice(pendingBefore).filter((n) => n.lines.length);
      let from = 0, target = null;
      for (const n of fresh) {
        if (n.cont) { if (target) { n.anchored = true; target.after.push(n); } continue; }
        target = null;
        const mk = /^\s*(?:([a-z]|\d{1,2}|[*†‡§])\s|(\/))/.exec(n.lines[0])?.slice(1).find(Boolean);
        if (!mk) continue;
        const alts = mk === 'f' || mk === '/' ? ['f', '/'] : mk === 'l' ? ['l', '1', 'I'] : [mk];
        const esc = alts.map((a) => a.replace(/[*/]/g, (c) => '\\' + c)).join('|');
        const weak = /^[aio]$/.test(mk); // also words: only where a word cannot be
        const re = new RegExp(`(^|[\\s,.;:!?)"”’'])(${esc})(?=${weak ? '[,.;:!?)"”’]|\\s*$|\\s+[A-Z]' : '[\\s,.;:!?)"”’]|$'})`);
        // the mark is on this page, or now and then near the foot of the page before
        const search = [...pageLines.slice(from), ...(from === 0 && !weak ? prevPageLines.slice(-30) : [])];
        for (let k = 0; k < search.length; k++) {
          const pl = search[k];
          const line = pl.para.lines[pl.idx];
          const m = re.exec(line);
          if (!m) continue;
          // not a numeral in a Scripture reference ("Gen. i. 27")
          if (/[A-Z][a-z]{1,6}\.\s*$/.test(line.slice(0, m.index + m[1].length)) || /^\.\s*\d/.test(line.slice(m.index + m[0].length))) continue;
          pl.para.lines[pl.idx] = line.slice(0, m.index) + m[1] + line.slice(m.index + m[0].length).replace(/^\s+(?=[,.;:!?)])/, '');
          n.anchored = true; (pl.para.after ||= []).push(n); target = pl.para; stats.anchored = (stats.anchored || 0) + 1;
          if (k + from < pageLines.length) from = k + from;
          break;
        }
      }
      pending = pending.filter((n) => !n.anchored);
    }
    if (openNote && /[.!?”’"]\s*$/.test(openNote.lines[openNote.lines.length - 1] || '.')) openNote = null;
    if (!notes.length) openNote = null;
    if (!cur && pending.length) close();
  }
  close();
  if (opts.log !== false) console.log(`  layout: ${p1 - p0 + 1} pages, body height ${H}, ${stats.notes} footnotes, ${stats.quotes} small-type extracts, ${stats.heads} heading lines`);
  if (stats.verse) console.log(`  layout: ${stats.verse} lines of verse`);
  if (stats.anchored) console.log(`  layout: ${stats.anchored} footnotes placed by their marks`);
  const ser = (x) => (x.kind === 'q' ? '⟦q⟧' : x.kind === 'n' ? '⟦n⟧' : x.kind === 'v' ? '⟦v⟧' : '') + x.lines.join('\n');
  return paras.flatMap((x) => [x, ...(x.after || [])]).filter((x) => x.lines.length).map(ser).join('\n\n');
}

// ═════════════════════════════ the books ═════════════════════════════

/** Running heads in mixed case ("The Pardon and the Peace made sure. 163", "118 The Everlasting
 *  Righteousness."): a short line with a page number at one end whose words match one of the
 *  given titles (allowing for misreadings). */
function dropTitleHeads(text, titles) {
  const norms = titles.map(normHead);
  return text.split('\n').filter((l) => {
    const t = l.trim();
    if (t.length > 80 || t.startsWith('@@')) return true;
    const core = t.replace(/^[\dIlio|SG]{1,4}[\s.,]+|[\s.,]+[\dIlio|SG]{1,4}[.,]?$/g, '');
    if (core === t && !/^\W*$/.test(t)) {
      // no page number: only when the whole line is a running head title
      const n = normHead(t);
      return !(n.length >= 8 && norms.some((h) => h === n));
    }
    const n = normHead(core);
    if (n.length < 6) return true;
    return !norms.some((h) => Math.abs(h.length - n.length) <= 3 && editDistance(h, n) <= Math.max(2, Math.floor(h.length / 6)));
  }).join('\n');
}
/** Drop short blocks (anywhere) that are mostly misread words: scanning noise, ornaments. */
function dropJunkBlocks(b, max = 45) {
  const V = modernVocab();
  let n = 0;
  for (const c of b.chapters) c.blocks = c.blocks.filter((x) => {
    const t = textOf(x);
    if (t.length > max || x.t === 'q' || x.t === 'v') return true;
    const ws = t.match(/[A-Za-z]+/g) || [];
    const bad = ws.filter((w) => (V.get(w.toLowerCase()) || 0) < 3 || w.length === 1 && !/^[aAIO]$/.test(w)).length;
    const drop = !ws.length || bad / ws.length >= 0.4;
    if (drop) { n++; if (process.env.SHOW_DROPS) console.log(`    junk block: ${t}`); }
    return !drop;
  });
  console.log(`  junk blocks dropped: ${n}`);
}
/** A witness text made from a downloaded one (e.g. with the long s read as "ſ" made "s"): written
 *  next to it as <id>.norm.txt; returns the id to pass as a witness. */
function derivedWitness(id, fn) {
  const out = join(RAW, 'ia', `${id}.norm.txt`);
  if (!existsSync(out)) writeFileSync(out, fn(readFileSync(iaSrc(id), 'utf8')));
  return `${id}.norm`;
}
/** A word broken at a line end with its hyphen lost ("trem bling", "chil dren", "hu mored"):
 *  join two neighbours when the joined word is known and one of them is not. */
function joinBroken(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  let n = 0;
  replaceAll(b, [[/\b([A-Za-z]{2,})((?:[-‐:;]{1,2})?\s)(?=([a-z]{2,})\b)/g, (m, a, sep, c) => { if (cnt(a + c) >= 1 && (cnt(a) < 2 || cnt(c) < 2)) { n++; return a; } return m; }]]);
  console.log(`  broken words joined: ${n}`);
}
const CONFUSED = {};
for (const [a, b] of ['gs', 'fs', 'fr', 'ec', 'eo', 'ao', 'un', 'il', 'tf', 'hb', 'jl', 'vy', 'co', 'rn', 'da', 'po', 'vu', 'wv', 'ea', 'lt', 'it', 'qg', 'ou', 'ua', 'ie', 'ji', 'hk', 'ft', 'yv', 'cs', 'ue', 'pg', 'mn', 'ri', 'sa', 'hl', 'bo', 'dl', 'ti']) { CONFUSED[a] = (CONFUSED[a] || '') + b; CONFUSED[b] = (CONFUSED[b] || '') + a; }
/** One-letter misreadings in a book with no second copy to check against: an unknown word that is
 *  one letter away (changed, added or dropped) from exactly one common word becomes that word. */
function editRepair(b, minCount = 40) {
  const V = modernVocab();
  const cnt = (w) => V.get(w) || 0;
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  let n = 0;
  const seen = new Map();
  replaceAll(b, [[/\b[A-Za-z]{4,}\b/g, (w) => {
    const l = w.toLowerCase();
    if (cnt(l) >= 2 || /^[A-Z]/.test(w) && w !== w.toUpperCase() && !/^[A-Z][a-z]+$/.test(w) || /^(palls|ther|shel|goon|ligion|alloys)$/.test(l)) return w;
    if (/^[A-Z][a-z]+$/.test(w) && cnt(l) === 0 && !seen.has(l)) { /* a capitalised unknown word may be a name: only mend it below if a common word is one letter away */ }
    const cands = new Map();
    for (let i = 0; i < l.length; i++) {
      // a letter the scan commonly confuses with another
      for (const c of CONFUSED[l[i]] || '') { const r = l.slice(0, i) + c + l.slice(i + 1); if (cnt(r) >= minCount) cands.set(r, cnt(r)); }
      // a letter read twice
      if (l[i] === l[i + 1] && l[i] === l[i + 2]) { const d = l.slice(0, i) + l.slice(i + 1); if (cnt(d) >= minCount) cands.set(d, cnt(d)); }
    }
    const ranked = [...cands].sort((x, y) => y[1] - x[1]);
    if (!ranked.length || ranked[1] && ranked[1][1] * 4 > ranked[0][1]) return w;
    n++;
    const r = ranked[0][0];
    if (process.env.SHOW_FILLS) console.log(`    edit: ${w} → ${r}`);
    return /^[A-Z]/.test(w) ? r[0].toUpperCase() + r.slice(1) : r;
  }]]);
  console.log(`  one-letter repairs: ${n}`);
}
/** Doubled single quotes for double ones (‘‘ … ’’), and the usual misreadings of them */
const normQuotes = (t) => t.replace(/([a-z])[-+]\s*\n\s*[‘’'"“.,+*]+\s*(?=[a-z])/g, '$1-\n').replace(/([a-z])[-+]\s*[‘’'"“.,+*]+\s+(?=[a-z])/g, '$1-\n').replace(/‘‘|‘¢|¢¢|“‘|‘“/g, '“').replace(/’’|’”|”’/g, '”').replace(/(^|\s)''(?=\S)/g, '$1“').replace(/(\S)''/g, '$1”')
  .replace(/(^|[ \t])[~©+•■]+(?=\s|$)/gm, '$1').replace(/(\w)- - (?=[a-z])/g, '$1');
/** Quotations printed with a “ at the start of every line: drop the repeated marks (keeping the
 *  first), and a mark after a word broken at the line end. */
function runningQuotes(text) {
  return text.split(/\n\s*\n/).map((p) => {
    const ls = p.split('\n');
    for (let i = 1; i < ls.length; i++) {
      const hy = /[-¬]\s*$/.test(ls[i - 1]);
      const run = /^\s*[“"]/.test(ls[i]) && (/^\s*[“"]/.test(ls[i - 1]) || /^\s*[“"]/.test(ls[i + 1] || '') || hy);
      if (hy && /^\s*[“"‘4]\s?(?=[a-z])/.test(ls[i])) ls[i] = ls[i].replace(/^\s*[“"‘4]\s?/, '');
      else if (run) ls[i] = ls[i].replace(/^\s*[“"]\s?/, '');
    }
    return ls.join('\n');
  }).join('\n\n');
}
/** "zv", "xv" (and "zu", "xu") read for "w": zvill → will, knoxv → know */
function wForZv(b) {
  const V = modernVocab();
  let n = 0;
  replaceAll(b, [[/\b[A-Za-z]*(?:zv|xv|zu|xu|Zv|Xv)[A-Za-z]*\b/g, (w) => {
    if ((V.get(w.toLowerCase()) || 0) >= 2) return w;
    const r = w.replace(/[zx][vu]/g, 'w').replace(/[ZX]v/g, 'W');
    if ((V.get(r.toLowerCase()) || 0) >= 2) { n++; return r; }
    return w;
  }]]);
  console.log(`  "zv" for "w" mended: ${n}`);
}
/** Join quotation blocks split at a page break (the second begins in lower case, or the first
 *  ends with a broken word). */
function mergeQRuns(b) {
  let n = 0;
  for (const c of b.chapters) {
    const out = [];
    for (const x of c.blocks) {
      const p = out[out.length - 1];
      if (p && p.t === 'q' && x.t === 'q' && (/^[a-z]/.test(x.text) || /[a-z]-$/.test(p.text))) { out[out.length - 1] = { t: 'q', text: /[a-z]-$/.test(p.text) && /^[a-z]/.test(x.text) ? p.text.slice(0, -1) + x.text : `${p.text} ${x.text}` }; n++; continue; }
      out.push(x);
    }
    c.blocks = out;
  }
  console.log(`  quotation blocks rejoined: ${n}`);
}
/** A paragraph split by a page break with a footnote between ("… so sensible," / note /
 *  "that can be imagined …"): join the two parts and put the note after them. */
function joinAcrossNotes(b) {
  let n = 0;
  for (const c of b.chapters) {
    const out = [];
    for (const x of c.blocks) {
      if (typeof x === 'string' && /^[a-z]/.test(x)) {
        let k = out.length - 1;
        while (k >= 0 && out[k].t === 'q') k--;
        if (k >= 0 && typeof out[k] === 'string' && !/[.!?:”’]$/.test(out[k])) {
          const notes = out.splice(k + 1);
          out[k] = /[a-z]-$/.test(out[k]) ? out[k].slice(0, -1) + x : `${out[k]} ${x}`;
          out.push(...notes); n++; continue;
        }
      }
      out.push(x);
    }
    c.blocks = out;
  }
  console.log(`  paragraphs rejoined across a footnote: ${n}`);
}
/** A footnote kept as a quotation block after its paragraph (its mark dropped); one that is
 *  only Scripture references is dropped. */
function noteBlock(t) {
  t = t.replace(/^(?:\d{1,2}|[‘’'“¢*†‡§|]|[a-z](?=\s))\s?(?=\S)/, '');
  const rest = t.replace(/\b(?:[1-3I]\s?)?[A-Z][a-z]{0,8}[.,]?\s+(?:[ivxlcIl]+|\d+)[.,]+\s*[\d,;\s\-—–&]*/g, '').replace(/[^A-Za-z]/g, '');
  if (rest.length < 25) return null;
  return { t: 'q', text: t };
}
/** Keep only the blocks of a chapter before the first one matching `re` */
function cutAt(c, re) { const k = c.blocks.findIndex((x) => re.test(textOf(x))); if (k >= 0) c.blocks.length = k; }


// ═════════════════════════════ the books ═════════════════════════════

/** (added here) Chapter anchors by regex: [re, title, extra options] → prepareOcr chapters. */
const anchors = (list) => list.map(([re, title, o = {}]) => ({ find: '', re, title, mixed: true, ...o }));
/** (added here) Mend the first words of chapters whose drop capital the scan lost: [chapter
 *  title (start), regex, replacement]. */
function mendStarts(b, list) {
  for (const [title, re, to] of list) {
    const c = b.chapters.find((x) => x.title.startsWith(title));
    if (!c) { console.warn(`  ! mendStarts: no chapter "${title}"`); continue; }
    const k = c.blocks.findIndex((x) => typeof x === 'string');
    const x = c.blocks[k];
    if (!re.test(textOf(x))) { console.warn(`  ! mendStarts: "${title}" begins ${textOf(x).slice(0, 50)}`); continue; }
    const t = textOf(x).replace(re, to);
    c.blocks[k] = typeof x === 'string' ? t : { ...x, text: t };
  }
}

/** (added here) Italic letters the scan read wrongly: “i” read as “z” (zf → if, wzth → with,
 *  Thzs → This) and “x” as “z” (ezercise): take the reading that is a common word. */
function italicZ(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  let n = 0;
  replaceAll(b, [[/\b[A-Za-z]*z[A-Za-z]*\b/g, (w) => {
    if (cnt(w) >= 2) return w;
    for (const to of ['i', 'x']) { const r = w.replace(/z/g, to); if (cnt(r) >= 5) { n++; return r; } }
    return w;
  }]]);
  console.log(`  italic letters mended: ${n}`);
}
/** (added here) Words run together by the scan (“Iam”, “sucha”, “Wecantruly”): an unknown word
 *  that splits into common words. */
const TWO_LETTER = new Set(['am', 'an', 'as', 'at', 'be', 'by', 'do', 'go', 'he', 'if', 'in', 'is', 'it', 'me', 'my', 'no', 'of', 'oh', 'on', 'or', 'so', 'to', 'up', 'us', 'we', 'ye']);
function splitRunTogether(b, min = 400) {
  const V = modernVocab();
  const ABBR = /^(ver|vers|rom|cor|gen|lev|num|deut|sam|isa|jer|ezek|dan|hos|mat|matt|heb|pet|rev|eph|col|gal|phil|tit|chap|ibid|viz|etc|esq)$/;
  const cnt = (w) => (w === 'a' || w === 'i' ? 1e6 : w.length === 2 ? (TWO_LETTER.has(w) ? 1e5 : 0) : w.length < 2 || ABBR.test(w) ? 0 : V.get(w) || 0);
  let n = 0;
  // every split into known words; the best has the longest longest word, then the commonest rarest word
  const splits = (l) => {
    if (!l) return [[]];
    const out = [];
    for (let j = 1; j <= l.length; j++) { const p = l.slice(0, j); if (cnt(p) >= min) for (const r of splits(l.slice(j))) out.push([p, ...r]); }
    return out;
  };
  const best = (l) => {
    if (l.length > 16) return null;
    const all = splits(l).filter((ps) => ps.length >= 2 && ps.length <= 3 && ps.filter((x) => x.length === 1).length <= 1);
    all.sort((x, y) => Math.max(...y.map((q) => q.length)) - Math.max(...x.map((q) => q.length)) || Math.min(...y.map(cnt)) - Math.min(...x.map(cnt)));
    return all[0] || null;
  };
  replaceAll(b, [[/\b[A-Za-z]{3,}\b/g, (w) => {
    const l = w.toLowerCase();
    if ((V.get(l) || 0) > 0) return w;
    const parts = best(l);
    if (!parts) return w;
    // a capitalised word may be a name: split it only after a common first word ("Weare", "Iam")
    if (/^[A-Z]/.test(w) && !/^(i|a|we|be|it|as|in|if|so|he|my|no|of|on|to|the|and|but|for|let|can|you)$/.test(parts[0])) return w;
    n++;
    let k = 0;
    const out = parts.map((p) => { const o = w.slice(k, k + p.length); k += p.length; return p === 'i' ? 'I' : o; });
    if (process.env.SHOW_FILLS) console.log(`    split: ${w} → ${out.join(' ')}`);
    return out.join(' ');
  }]]);
  console.log(`  run-together words split: ${n}`);
}

// ───────────── Scripture references misread by the scan (copied from build-library-scans-2.mjs) ─────────────
// "Psa. exviil. 27" → "Psa. cxviii. 27": the chapter numeral is read again with the letters the
// scan confuses, and of the readings that are real chapters with that verse, the one whose KJV
// text shares most words with the passage quoted before the reference is taken.
const REF_BOOK = '(?:[123]\\s?)?(?:Gen|Exod|Ex|Lev|Numb|Num|Deut|Josh|Judg|Ruth|Sam|Kings|Chron|Ezra|Neh|Esth|Job|Psal|Psa|Ps|Prov|Eccles|Eccl|Cant|Isa|Jer|Lam|Ezek|Dan|Hos|Joel|Amos|Obad|Jonah|Mic|Nah|Hab|Zeph|Hag|Zech|Mal|Matth|Matt|Mat|Mark|Luke|John|Acts|Rom|Cor|Gal|Ephes|Eph|Phil|Col|Thess|Tim|Tit|Philem|Heb|James|Jam|Pet|Jude|Rev|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Samuel|Chronicles|Nehemiah|Esther|Psalms?|Proverbs|Ecclesiastes|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Micah|Habakkuk|Zechariah|Malachi|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Thessalonians|Timothy|Hebrews|Peter|Revelation)'; // (full names added here)
const ROMAN_SUBS = { '}': ['l'], '|': ['l'], ']': ['l'], y: ['v'], u: ['v', 'ii'], e: ['c'], n: ['ii', 'u'], m: ['iii', 'ni'], '1': ['i', 'l'], I: ['l', 'i'], l: ['l', 'i'], t: ['i'], j: ['i'], h: ['li'], o: ['c'], r: ['v'], k: ['x'], z: ['x'], s: ['x'] };
function romanReadings(tok) {
  let outs = [''];
  for (const ch of tok) {
    const opts = [ch.toLowerCase(), ...(ROMAN_SUBS[ch] || ROMAN_SUBS[ch.toLowerCase()] || [])].filter((x) => /^[ivxlc]+$/.test(x));
    outs = [...new Set(outs.flatMap((o) => opts.map((x) => o + x)))].slice(0, 400);
  }
  return outs.filter((r) => ROMAN_RE.test(r.toUpperCase()));
}
function fixRomanRefs(b) {
  const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
  let fixed = 0, checked = 0;
  const re = new RegExp(`\\b(${REF_BOOK})(\\.?,?\\s+)([A-Za-z1]{1,8})([.,]\\s*)(\\d{1,3})`, 'g');
  mapBlocks(b, (x) => {
    const t = textOf(x);
    let last = 0;
    const out = t.replace(re, (m, book, sp, tok, sep, verse, off) => {
      const before = t.slice(last, off).split(/\s+/).map(norm).filter((w) => w.length > 2).slice(-25);
      last = off + m.length;
      const r0 = parseRef(`${book} i. 1`);
      if (!r0) return m;
      checked++;
      const score = (rn) => { const txt = kjvText({ book: r0.book, chapter: fromRoman(rn), verse: +verse, endVerse: +verse + 2 }); if (!txt) return -1; const kw = new Set(txt.split(/\s+/).map(norm)); return before.length ? before.filter((w) => kw.has(w)).length / before.length : 0; };
      const own = tok.toLowerCase();
      if (/^[ivxlc]+$/.test(own) && ROMAN_RE.test(own.toUpperCase()) && score(own) >= 0) return m.replace(tok, own);
      const cands = romanReadings(tok).map((rn) => [rn, score(rn)]).filter(([, sc]) => sc >= 0).sort((a, c) => c[1] - a[1]);
      if (!cands.length || cands.length > 1 && cands[0][1] < 0.25 || cands[1] && cands[1][1] === cands[0][1]) return m;
      fixed++;
      if (process.env.SHOW_REFS) console.log(`    ref: ${book} ${tok} ${verse} → ${cands[0][0]} (${cands[0][1].toFixed(2)})`);
      return m.replace(tok, roman(fromRoman(cands[0][0])).toLowerCase());
    });
    return typeof x === 'string' ? out : { ...x, text: out };
  });
  console.log(`  Scripture references mended: ${fixed} of ${checked}`);
}

// (added here) full book names for parseRef
Object.assign(BOOK_ABBR, { genesis: 'GEN', exodus: 'EXO', leviticus: 'LEV', numbers: 'NUM', deuteronomy: 'DEU', joshua: 'JOS', judges: 'JDG', samuel: 'SA', chronicles: 'CH', nehemiah: 'NEH', esther: 'EST', psalms: 'PSA', proverbs: 'PRO', ecclesiastes: 'ECC', isaiah: 'ISA', jeremiah: 'JER', lamentations: 'LAM', ezekiel: 'EZK', daniel: 'DAN', hosea: 'HOS', micah: 'MIC', habakkuk: 'HAB', zechariah: 'ZEC', malachi: 'MAL', romans: 'ROM', corinthians: 'CO', galatians: 'GAL', ephesians: 'EPH', philippians: 'PHP', colossians: 'COL', thessalonians: 'TH', timothy: 'TI', hebrews: 'HEB', peter: 'PE', revelation: 'REV', matth: 'MAT', numb: 'NUM', jam: 'JAS', psal: 'PSA' });
/** (added here) A chapter that opens with its text and reference ("“Then began men to call upon
 *  the Name of the LORD.”—Genesis iv. 26.", perhaps over two or three paragraphs): one {t:'sig'}
 *  block, the reference written "Genesis 4:26". The chapter numeral, often misread, is taken
 *  from the readings that are real chapters, by the KJV text that best matches the quotation. */
function refSig(c, maxLen = 1200) {
  const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
  for (let k = 1; k <= 3 && k <= c.blocks.length; k++) {
    const parts = c.blocks.slice(0, k);
    if (parts.some((x) => typeof x !== 'string' && !['q', 'sig', 'v'].includes(x.t))) return false;
    const t = parts.map(textOf).join(' ').replace(/\s+/g, ' ').trim();
    if (t.length > maxLen) return false;
    const m = new RegExp(`^[“"‘*\\s]*(.+?)[”"’'*\\s]*[—–-]+\\s*(${REF_BOOK})\\.?,?\\s+([A-Za-z1}|\\]]{1,8})\\??[.,]?\\s*([\\dIl]{1,3})(?:\\s*[,—–-]+\\s*([\\dIl]{1,3}))?\\.?\\)?$`).exec(t);
    if (!m) continue;
    const [, quote, book, tok, v0, e0] = m;
    const num = (x) => (x ? +x.replace(/[Il]/g, '1') : undefined);
    const verse = num(v0), end = num(e0);
    const r0 = parseRef(`${book} i. 1`);
    if (!r0) continue;
    const qw = quote.split(/\s+/).map(norm).filter((w) => w.length > 2);
    const score = (rn) => { const txt = kjvText({ book: r0.book, chapter: fromRoman(rn), verse, endVerse: end || verse }); if (!txt) return -1; const kw = new Set(txt.split(/\s+/).map(norm)); return qw.length ? qw.filter((w) => kw.has(w)).length / qw.length : 0; };
    const cands = [...new Set([tok.toLowerCase(), ...romanReadings(tok)])].filter((r) => /^[ivxlc]+$/.test(r) && ROMAN_RE.test(r.toUpperCase())).map((rn) => [rn, score(rn)]).filter(([, sc]) => sc >= 0.3).sort((a, b2) => b2[1] - a[1]);
    if (!cands.length) { console.warn(`  ! refSig: no reading for "${book} ${tok}. ${v0}" in ${c.title}`); return false; }
    const ch = fromRoman(cands[0][0]);
    const q = quote.replace(/^[“"‘\s]+|[”"’\s]+$/g, '').replace(/\s*—$/, '');
    c.blocks.splice(0, k, { t: 'sig', text: `“${q}${/[.?!]$/.test(q) ? '' : '.'}” — ${kjvName(r0.book)} ${ch}:${verse}${end ? '–' + end : ''}` });
    return true;
  }
  return false;
}
/** (added here) The first paragraph of a chapter cut after its first line (a drop capital two
 *  lines high pushes the second line in, and it is read as verse): join them. */
function joinFirstLine(c) {
  const k = c.blocks[0]?.t === 'sig' ? 1 : 0;
  const a = c.blocks[k], n = c.blocks[k + 1];
  if (typeof a === 'string' && n && (typeof n === 'string' || n.t === 'v') && !/[.!?:;”’]$/.test(a) && a.length < 90) c.blocks.splice(k, 2, /[a-z]-$/.test(a) ? a.slice(0, -1) + textOf(n) : `${a} ${textOf(n)}`);
}
/** (added here) Short blocks at a chapter's start that repeat the end of its title ("the Word.",
 *  "Soul!”"), and at its end that are the next chapter's title or number ("Glorious Liberty.",
 *  "Prayer XII."). */
function dropTitleEchoes(b, extra = /^$/) {
  const core = (t) => normHead(t.replace(/^(Prayer|Chapter|Sermon)\s+[IVXLC]+\.\s*|^Sermon\.\s*/, ''));
  let n = 0;
  b.chapters.forEach((c, i) => {
    const own = core(c.title);
    while (c.blocks.length > 1 && textOf(c.blocks[0]).length < 40 && normHead(textOf(c.blocks[0])).length >= 3 && own.includes(normHead(textOf(c.blocks[0])))) { c.blocks.shift(); n++; }
    const next = b.chapters[i + 1] ? core(b.chapters[i + 1].title) : null;
    for (;;) {
      const last = c.blocks[c.blocks.length - 1];
      if (!last || c.blocks.length < 2) break;
      const t = textOf(last), h = normHead(t);
      const isNext = next && t.length < 60 && h.length >= 4 && (next.startsWith(h) || editDistance(h, next.slice(0, h.length)) <= Math.max(2, Math.floor(h.length / 4)));
      if (isNext || /^\W*(Prayer|Chapter|Sermon)\s+[IVXLC1lH ]+\.?\W*$/i.test(t) || extra.test(t)) { c.blocks.pop(); n++; } else break;
    }
  });
  console.log(`  title echoes dropped: ${n}`);
}
/** (added here) “li” read as “H” (Httle → little, Hfe → life). */
function liForH(b) {
  const V = modernVocab();
  let n = 0;
  replaceAll(b, [[/\bH([a-z]{2,})\b/g, (w, r) => { if ((V.get(w.toLowerCase()) || 0) >= 2) return w; const c = 'li' + r; if ((V.get(c) || 0) >= 5) { n++; return c; } return w; }]]);
  console.log(`  "H" for "li" mended: ${n}`);
}
/** (added here) A block opening with a closing quotation mark: make it an opening one. */
const openQuotes = (b) => replaceAll(b, [[/^”\s?(?=[A-Za-z‘])/, '“'], [/^’’?(?=[A-Za-z])/, '‘']]);
/** (added here) Slips of the older (ABBYY) archive.org OCR: “v/” for “w”, “O’” for “o” at a
 *  word's end (“dO’ so”, “tO’ hear”), “‘” for “e” inside a word (“sp‘ak”). */
function abbyyTidy(b) {
  const V = modernVocab();
  const known = (w) => (V.get(w.toLowerCase()) || 0) >= 2;
  replaceAll(b, [
    [/\b([A-Za-z]*)v\/([a-z]+)\b/g, (m, a, c) => (known(a + 'w' + c) ? a + 'w' + c : m)],
    [/\b([A-Za-z]+)O’(?=[\s,.;:!?]|$)/g, (m, a) => (known(a + 'o') ? a + 'o' : m)],
    [/\b([a-z]+)[‘’]([a-z]+)\b/g, (m, a, c) => (!/^(s|t|ll|ve|re|d|m)$/.test(c) && known(a + 'e' + c) ? a + 'e' + c : m)],
  ]);
}

/** The text between the Gutenberg header and footer, with Unix line ends. */
function gutText(n) {
  let t = readFileSync(gutSrc(n), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const a = t.search(/^\*\*\* ?START OF/m);
  if (a >= 0) t = t.slice(t.indexOf('\n', a) + 1);
  const e = t.search(/^\*\*\* ?END OF/m);
  if (e >= 0) t = t.slice(0, e);
  return t;
}

// ════════════════════════════════ the books ════════════════════════════════
const BOOKS = [];

// ───────────── Jonathan Edwards (CCEL edwards/works1: the 1834 Hickman edition) ─────────────
const HICKMAN = 'From the 1834 London edition of Edwards’s Works (ed. Edward Hickman), as transcribed for CCEL.';
const BARE_MARK = /^(Part|Chap|Chapter|Sect|Section)\.?\s+([IVXL]+)\.?$/i;
/**
 * Give the divisions of an Edwards treatise their place in the book ("Part II, Section IV. …").
 * `outline` lists, in order, the divisions the converter produced (after the title page and the
 * short part/chapter introductions are taken out): { label, short? } — label is "Part II,
 * Section IV", short the title after it (defaults to CCEL's short title). `heads[k]` are heading
 * blocks put before division k (the part and chapter titles, in Edwards's words).
 */
function edwardsOutline(chs, { outline, heads = {}, dropTitles = [], introMax = 900 }) {
  // short introductions to a part or chapter (a heading and a line or two) go before the next division
  const kept = [];
  let carry = [];
  for (const c of chs) {
    const body = c.blocks.filter((x) => typeof x === 'string').reduce((n, x) => n + x.length, 0);
    if (dropTitles.some((re) => re.test(c.title))) continue;
    if (body < introMax && c.blocks.length <= 4) { carry.push(...c.blocks); continue; }
    if (carry.length) { c.carry = carry; carry = []; }
    kept.push(c);
  }
  if (kept.length !== outline.length) {
    kept.forEach((c, i) => console.log(`   ${i}: ${c.title.slice(0, 90)} | ${outline[i]?.label}`));
    throw new Error(`outline has ${outline.length} entries for ${kept.length} divisions`);
  }
  return kept.map((c, i) => {
    const o = outline[i];
    let blocks = c.blocks;
    // a bare "Sect. IV" / "Chap. II" at the head is the division's number, already in its title;
    // a description after it (a heading, or a "Showing, that…" line) stays as a heading
    let k = 0;
    while (k < blocks.length && typeof blocks[k] === 'object' && blocks[k].t === 'h' && BARE_MARK.test(blocks[k].text)) k++;
    blocks = blocks.slice(k);
    const first = blocks[0];
    const short = (o.short ?? c.title.replace(/^.*?\b(?:SECTION|CHAPTER|PART)\s+[IVXL]+\.?\s*/i, '')).replace(/[.,\s]+$/, '').replace(/'/g, '’');
    if (typeof first === 'string' && first.length < 450 && (normKey(first).startsWith(normKey(short).slice(0, 30)) || /^(Wherein|Showing|Containing|Concerning|Places of Scripture|Some (further )?observations|Observations|Universal|Volition necessarily)/.test(first))) {
      blocks = [{ t: 'h', text: capFirst(first.replace(/[.\s]+$/, '')) }, ...blocks.slice(1)];
    }
    let title = short ? capFirst(short.replace(/,?\s*&c\.?$/, '')) : '';
    // a long title is cut short; the whole of it stays at the head of the text
    if (title.length > 95) {
      if (!(blocks[0]?.t === 'h' && normKey(blocks[0].text).startsWith(normKey(title).slice(0, 40)))) blocks = [{ t: 'h', text: title }, ...blocks];
      const cut = title.slice(0, 90);
      title = cut.slice(0, Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(' '))).replace(/[\s,;:]+$/, '') + '…';
    } else if (blocks[0]?.t === 'h' && normKey(blocks[0].text) === normKey(title)) blocks = blocks.slice(1);
    const pre = heads[i] || [];
    return { title: title ? `${o.label}. ${title}` : o.label, blocks: [...pre.map((t) => ({ t: 'h', text: t })), ...blocks] };
  });
}
/** Outline entries: sections(['Part I', 5]) → Part I, Section I … Part I, Section V */
const sections = (prefix, n, start = 1) => Array.from({ length: n }, (_, i) => ({ label: `${prefix ? `${prefix}, ` : ''}Section ${roman(i + start)}` }));
/** Mend the texts of the 1834 printing: drop-capital losses, the "he" misprints and Dr. T.‘s quotes. */
function edwardsTidy(b) {
  mapText(b, (t) => t
    .replace(/(Dr\. T\.|T\.)‘s/g, '$1’s').replace(/‘s\b/g, '’s')
    .replace(/”([^“”]{1,400})“/g, '“$1”') // a reversed pair of quotation marks
    .replace(/’’/g, '”').replace(/([.,;:!?])“(?=\s|$)/g, '$1”')
    .replace(/\bTheuniversal\b/, 'The universal')
    .replace(/\s*\*+(?=\s|$)/g, '').replace(/\|\|/g, '')
    // misprints of the 1834 printing (or its transcription)
    .replace(/^A great\. argument/, 'A great argument').replace(/with an eye to thee things/, 'with an eye to these things')
    .replace(/when he had made roan,/, 'when he had made man,').replace(/Death it opposed to life/, 'Death is opposed to life')
    .replace(/The following Discourse in intended/, 'The following Discourse is intended').replace(/even for in own sake/, 'even for mine own sake')
    .replace(/I trust it will he allowed/, 'I trust it will be allowed')
    .replace(/foresee the fixture acts/, 'foresee the future acts').replace(/\bor soma other\b/, 'or some other').replace(/called Arminianismt believe/, 'called Arminianism; I believe')
    .replace(/\bvulgularly\b/, 'vulgarly').replace(/\bSadducces\b/, 'Sadducees').replace(/\binnoncent\b/, 'innocent').replace(/by ordinary genetion/, 'by ordinary generation')
    .replace(/\bthatallare\b/, 'that all are').replace(/\bwhomwe\b/, 'whom we').replace(/\bcausemany\b/, 'cause many').replace(/\.andJudg\./, '. and Judg.')
    .replace(/may be onein us/, 'may be one in us').replace(/might be called tress of righteousness/, 'might be called trees of righteousness').replace(/second perso n in/, 'second person in')
    .replace(/such an emaciation and expression/, 'such an emanation and expression').replace(/\bnecrssariis\b/, 'necessariis').replace(/ad ulrumque/, 'ad utrumque').replace(/\bcateris paribus/, 'caeteris paribus')
    .replace(/\b(self|burnt)- (?=[a-z])/g, '$1-').replace(/General Position$/, 'General Positions').replace(/Dr\. T- make/, 'Dr. T. make').replace(/in chap\. chap\. /, 'in chap. '));
}

BOOKS.push({
  id: 'edwards-freedom-of-the-will', kind: 'ccel', work: 'edwards/works1', title: 'Freedom of the Will', author: 'Jonathan Edwards', year: 1754, category: 'theology',
  description: 'Edwards’s “careful and strict inquiry into the modern prevailing notions of that freedom of will which is supposed to be essential to moral agency”: that the will is determined by the strongest motive, that moral inability is consistent with blame and command, and that God’s foreknowledge and holiness overthrow the Arminian notion of a self-determining will — with his letter of 1757 in answer to Lord Kames. ' + HICKMAN,
  flags: ['--only', 'iii', '--level', '3', '--min-chars', '0'],
  build: (chs) => edwardsOutline(chs, {
    dropTitles: [/^IV\. a careful/],
    outline: [{ label: 'Preface', short: '' }, ...sections('Part I', 5), ...sections('Part II', 13), ...sections('Part III', 7), ...sections('Part IV', 14), { label: 'Appendix', short: 'Remarks on the Essays on the Principles of Morality and Natural Religion, in a Letter to a Minister of the Church of Scotland' }],
    heads: {
      1: ['Part I. Wherein are explained and stated various terms and things belonging to the subject of the ensuing discourse'],
      6: ['Part II. Wherein it is considered, whether there is or can be any such sort of freedom of will, as that wherein Arminians place the essence of the liberty of all moral agents; and whether any such thing ever was or can be conceived of'],
      19: ['Part III. Wherein is inquired, whether any such liberty of will as Arminians hold, be necessary to moral agency, virtue and vice, praise and dispraise, &c.'],
      26: ['Part IV. Wherein the chief grounds of the reasonings of Arminians, in support and defence of the forementioned notions of liberty, moral agency, &c. and against the opposite doctrine, are considered'],
    },
  }),
  fix: (b) => {
    const p = b.chapters[0];
    p.title = 'Preface';
    p.blocks = p.blocks.filter((x) => typeof x === 'string' || x.t !== 'h');
    const a = b.chapters[b.chapters.length - 1];
    a.blocks = a.blocks.filter((x) => !(x.t === 'h' && /^Sect\. XV$/.test(x.text)));
    edwardsTidy(b);
  },
});
BOOKS.push({
  id: 'edwards-end-of-creation', kind: 'ccel', work: 'edwards/works1', title: 'The End for Which God Created the World', author: 'Jonathan Edwards', year: 1765, category: 'theology',
  description: 'Edwards’s dissertation, published after his death with The Nature of True Virtue, on why God created the world: first what reason dictates, then what the Scriptures teach — that God’s last end is his own glory, which is one with the communication of his fulness and the happiness of his creatures in him. ' + HICKMAN,
  flags: ['--only', 'iv', '--level', '3', '--min-chars', '0'],
  build: (chs) => edwardsOutline(chs, {
    outline: [{ label: 'Preface by the First Editor', short: '' }, { label: 'Introduction', short: 'Explanations of Terms and General Positions' }, ...sections('Chapter I', 4), ...sections('Chapter II', 7)],
    heads: {
      2: ['Chapter I. Wherein is considered, what reason teaches concerning this affair'],
      6: ['Chapter II. Wherein it is inquired, what is to be learned from the Holy Scriptures concerning God’s last end in the creation of the world'],
    },
  }),
  fix: (b) => {
    for (const c of b.chapters) c.title = c.title.replace(/^(Preface by the First Editor)$/, '$1 (1765)');
    const intro = b.chapters[1];
    intro.blocks = intro.blocks.filter((x) => !(x.t === 'h' && /^A Dissertation/.test(x.text)));
    edwardsTidy(b);
    // the Hebrew and Greek words of chapter II, section vi, lost in the transcription ("(NOT ENGLISH)"), supplied as the
    // Worcester edition prints them, transliterated (reprint, New York, 1851, vol. II, pp. 246–7; archive.org theworksofedward02edwauoft)
    mapText(b, (t) => t
      .replace('get me honour (NOT ENGLISH) I will be glorified)', 'get me honour (Ikhabhedha, I will be glorified)')
      .replace('the Hebrew word (NOT ENGLISH) which is most commonly used', 'the Hebrew word Cabhodh, which is most commonly used')
      .replace('either the verb, (NOT ENGLISH) which signifies to be heavy', 'either the verb Cabhadh, which signifies to be heavy')
      .replace('from the adjective (NOT ENGLISH) which signifies heavy', 'from the adjective Cabhedh, which signifies heavy')
      .replace('The noun (NOT ENGLISH) signifies gravity', 'The noun Cobhedh signifies gravity')
      .replace('Exod. xix. 16. (NOT ENGLISH) nubes gravis, Vulg. densissima,) a dense', 'Exod. xix. 16. (Gnanatz Cobhedh, nubes gravis, Vulg. densissima,) a dense')
      .replace('The Hebrew word (NOT ENGLISH) which is commonly translated glory', 'The Hebrew word Cabhodh, which is commonly translated glory')
      .replace('is the Greek word (NOT ENGLISH) in the New. For as the word (NOT ENGLISH) is generally translated by the just mentioned Greek word (NOT ENGLISH) in the Septuagint', 'is the Greek word δόξα in the New. For as the word Cabhodh is generally translated by the just mentioned Greek word δόξα in the Septuagint'));
    mapText(b, (t) => { if (/NOT ENGLISH/.test(t)) console.warn(`  ! end-of-creation: a word still missing: ${t.slice(t.indexOf('NOT ENGLISH') - 60, t.indexOf('NOT ENGLISH') + 30)}`); return t; });
  },
});
// CCEL's transcription of Original Sin lost some sixty-five Greek and Hebrew words ("(NOT ENGLISH)"),
// several of them the very words the argument turns on (φυσει, τεκνα in Eph. ii. 3; σαρξ, πνευμα in
// Rom. vii–viii). They are supplied (OS_WORDS) from the 1851 reprint of the Worcester edition, read from
// its page images; the build warns if any is left.
BOOKS.push({
  id: 'edwards-original-sin', kind: 'ccel', work: 'edwards/works1', title: 'The Great Christian Doctrine of Original Sin Defended', author: 'Jonathan Edwards', year: 1758, category: 'theology',
  description: 'Edwards’s last great treatise, in reply to Dr. John Taylor of Norwich: the evidence of original sin from the universal sinfulness and mortality of mankind, from Genesis and the texts of the Old and New Testaments (above all Romans 5:12–21), and from redemption by Christ, with answers to the objections — including his account of Adam’s federal headship and the imputation of his sin. ' + HICKMAN + ' Greek and Hebrew words lost in that transcription are supplied from the Worcester edition.',
  flags: ['--only', 'vi', '--level', '4', '--min-chars', '0'],
  build: (chs) => edwardsOutline(chs, {
    dropTitles: [/^VII\. The great christian doctrine of original sin defended$/],
    outline: [
      { label: 'Advertisement', short: 'A Brief Account of This Book and Its Author, by the First Editor (1758)' },
      { label: 'The Author’s Preface', short: '' },
      ...sections('Part I, Chapter I', 9), { label: 'Part I, Chapter II', short: 'Universal Mortality Proves Original Sin' },
      ...sections('Part II, Chapter I', 3), { label: 'Part II, Chapter II', short: 'Observations on Texts, Chiefly of the Old Testament' },
      ...sections('Part II, Chapter III', 3), ...sections('Part II, Chapter IV', 2),
      { label: 'Part III, Chapter I', short: 'Proofs from Redemption by Christ' }, { label: 'Part III, Chapter II', short: 'Proof from the Application of Redemption' },
      { label: 'Part IV, Chapter I', short: 'Men Born in Sin without Their Choice' }, { label: 'Part IV, Chapter II', short: 'God Not the Author of Sin' },
      { label: 'Part IV, Chapter III', short: 'The Imputation of Adam’s Sin' }, { label: 'Part IV, Chapter IV', short: 'Several Other Objections Answered' },
    ],
    heads: {
      2: ['Part I. Wherein are considered some evidences of original sin from facts and events, as found by observation and experience, together with representations and testimonies of Holy Scripture, and the confession and assertion of opposers', 'Chapter I. The evidence of original sin from what appears in fact of the sinfulness of mankind'],
      12: ['Part II. Containing observations on particular parts of the Holy Scripture, which prove the doctrine of original sin', 'Chapter I. Observations relating to things contained in the three first chapters of Genesis, with reference to the doctrine of original sin'],
      16: ['Chapter III. Observations on various other places of Scripture, principally of the New Testament, proving the doctrine of original sin'],
      19: ['Chapter IV. Containing observations on Romans v. 12, to the end'],
      21: ['Part III. The evidence given us, relative to the doctrine of original sin, in what the Scriptures reveal concerning the redemption by Christ'],
      23: ['Part IV. Containing answers to objections'],
    },
  }),
  fix: (b) => {
    for (const c of b.chapters) {
      // the title page of the first edition, printed again before Part I
      if (/Preface$/.test(c.title)) c.blocks = c.blocks.filter((x) => typeof x === 'string' || x.t !== 'h');
      if (/^Advertisement/.test(c.title)) c.blocks = c.blocks.filter((x) => typeof x === 'string' || x.t !== 'h');
    }
    edwardsTidy(b);
    // the Greek and Hebrew words the transcription lost ("(NOT ENGLISH)"), supplied as the Worcester edition prints
    // them — Greek without accents, Hebrew transliterated (reprint, New York, 1851, vol. II, pp. 403–469; archive.org
    // theworksofedward02edwauoft), read from the page images
    const OS_WORDS = [
      ['(NOT ENGLISH) Neshama', 'Neshama'], ['(NOT ENGLISH) Ruach', 'Ruach'], ['(NOT ENGLISH) Nephesh', 'Nephesh'], ['the word (NOT ENGLISH or NOT ENGLISH) Lébh', 'the word Lébh'],
      ['The word (NOT ENGLISH) Shalom', 'The word Shalom'], ['are called, (NOT ENGLISH). 2 Cor. iv. 11.)', 'are called, (οι ζωντες, 2 Cor. iv. 11.)'], ['the name of (NOT ENGLISH) Isha', 'the name of Isha'],
      ['flesh and spirit (NOT ENGLISH and NOT ENGLISH)', 'flesh and spirit (σαρξ and πνευμα)'], ['The law is (NOT ENGLISH) spiritual, but I am (NOT ENGLISH) carnal', 'The law is (πνευματικος) spiritual, but I am (σαρκικος) carnal'],
      ['of the mind of the flesh NOT ENGLISH) and of the mind of the spirit (NOT ENGLISH) as if', 'of the mind of the flesh (φρονημα σαρκος) and of the mind of the spirit (φρονημα πνευματος) as if'],
      ['the mind of the spirit“ (NOT ENGLISH).', 'the mind of the spirit” (φρονημα πνευματος).'], ['uses the word (NOT ENGLISH) mind.', 'uses the word (νους) mind.'],
      ['fleshly mind (NOT ENGLISH) by the mind of his flesh', 'fleshly mind (υπο του νοος της σαρκος αυτου) by the mind of his flesh'], ['And as by (NOT ENGLISH) spirit, is meant', 'And as by (πνευμα) spirit, is meant'],
      ['by the epithet (NOT ENGLISH) spiritual', 'by the epithet (πνευματικος) spiritual'], ['carnal, or fleshly (NOT ENGLISH) is meant', 'carnal, or fleshly (σαρκικος) is meant'], ['yet carnal (NOT ENGLISH, fleshly)', 'yet carnal (σαρκικοι, fleshly)'],
      ['Dr. T. says, by NOT ENGLISH, is meant', 'Dr. T. says, by ψυχικος, is meant'], ['in the place of NOT ENGLISH.', 'in the place of ψυχικος.'], ['sensual (NOT ENGLISH),not having', 'sensual (ψυχικοι), not having'],
      ['earthly, sensual (NOT ENGLISH) and devilish', 'earthly, sensual (ψυχικη) and devilish'], ['those words (NOT ENGLISH) We were by nature', 'those words (ημεν τεκνα φυσει οργης) We were by nature'],
      ['his own son in faith, (NOT ENGLISH) is so far', 'his own son in faith, (γνησιον τεκνον) is so far'], ['uses the word here (NOT ENGLISH) in its original', 'uses the word here (γνησιον) in its original'],
      ['begotten son; NOT ENGLISH being the adjective from NOT ENGLISH, offspring, or the verb, NOT ENGLISH to beget', 'begotten son; γνησιος being the adjective from γονη, offspring, or the verb, γενναω, to beget'],
      ['uses the word, NOT ENGLISH, in Eph.', 'uses the word, φυσει, in Eph.'], ['The word NOT ENGLISH is no where used', 'The word φυσις is no where used'], ['The emphasis used, (NOT ENGLISH) nature itself', 'The emphasis used, (αυτη η φυσις) nature itself'],
      ['understand the phrase, (NOT ENGLISH) in this place', 'understand the phrase, (τεκνα φυσει) in this place'], ['both the words, NOT ENGLISH and NOT ENGLISH, in their', 'both the words, τεκνα and φυσις, in their'],
      ['So the word NOT ENGLISH, from NOT ENGLISH, which', 'So the word φυσις, from φυω, which'], ['And so the word NOT ENGLISH comes from NOT ENGLISH, which', 'And so the word τεκνον comes from τικτω, which'],
      ['he used NOT ENGLISH, speaking of', 'he used υιοι, speaking of'], ['but here NOT ENGLISH, which is', 'but here τεκνα, which is'], ['observed, from NOT ENGLISH, to bring', 'observed, from τικτω, to bring'],
      ['by nature, NOT ENGLISH, as the', 'by nature, φυσει Ιουδαιοι, as the'], ['unto the many (NOT ENGLISH).', 'unto the many (εις τους πολλους).'], ['and the NOT ENGLISH. here spoken', 'and the οι πολλοι here spoken'],
      ['the same with the NOT ENGLISH which he', 'the same with the οι πολλοι which he'], ['the many, NOT ENGLISH. And again, 1 Cor. x. 17. NOT ENGLISH. And the', 'the many, οι πολλοι εν σωμα εσμεν. And again, 1 Cor. x. 17. εν σωμα οι πολλοι εσμεν. And the'],
      ['a resurrection NOT ENGLISH, and NOT ENGLISH, (ver', 'a resurrection εν αθανασια, and αφθαρσια, (ver'], ['the original word (NOT ENGLISH) signifies both', 'the original word (Chattaah) signifies both'],
      ['torn of beasts, (NOT ENGLISH) I bare', 'torn of beasts, (Anochi-achattenah) I bare'], ['in the Hebrew it is (NOT ENGLISH) iniquity will', 'in the Hebrew it is (Umetzaanu gnavon) iniquity will'], ['in Hiphil, (NOT ENGLISH) rendered', 'in Hiphil, (hirshiang) rendered'],
      ['Such words as NOT ENGLISH. NOT ENGLISH, are', 'Such words as αμαρτωλος, αμαρτανω, κριμα, κατακριμα, δικαιοω, δικαιωσις, are'], ['The particle (NOT ENGLISH) even', 'The particle (και) even'],
      ['—NOT ENGLISH, without the article', '—δια νομου, without the article'], ['except a man (NOT ENGLISH) be begotten', 'except a man (γεννηθη ανωθεν) be begotten'], ['The word (NOT ENGLISH) repentance', 'The word (μετανοια) repentance'],
      ['represented as a NOT ENGLISH, a being', 'represented as a παλιγγενεσια, a being'], ['Thus repentance, (NOT ENGLISH) the change', 'Thus repentance, (μετανοια) the change'],
    ];
    mapText(b, (t) => { t = t.replace(/[\uE000-\uF8FF]/g, ''); for (const [a, z] of OS_WORDS) t = t.split(a).join(z); return t; });
    mapText(b, (t) => { if (/NOT ENGLISH/.test(t)) console.warn(`  ! original-sin: a word still missing: …${t.slice(Math.max(0, t.indexOf('NOT ENGLISH') - 70), t.indexOf('NOT ENGLISH') + 30)}…`); return t; });
  },
});

// ───────────── Edwards's Resolutions, Diary and Personal Narrative (out of Dwight's memoir) ─────────────
/** Paragraphs from the first one starting with `from` to the one starting with `to` (inclusive). */
function between(blocks, from, to, label) {
  const key = (x) => tx(x).replace(/^[“"‘]+/, '');
  const a = blocks.findIndex((x) => key(x).startsWith(from));
  const b = to ? blocks.findIndex((x, i) => i >= a && key(x).startsWith(to)) : blocks.length - 1;
  if (a < 0 || b < 0) throw new Error(`${label}: "${a < 0 ? from : to}" not found`);
  return blocks.slice(a, b + 1);
}
/** Dwight quotes Edwards paragraph by paragraph (“… / “… / “…”): take the quotation marks off. */
function unquote(blocks) {
  return blocks.map((x, i) => {
    let t = tx(x).replace(/^“/, '');
    const opens = (t.match(/“/g) || []).length, closes = (t.match(/”/g) || []).length;
    if (closes > opens && /”$/.test(t)) t = t.slice(0, -1);
    return typeof x === 'string' ? t : { ...x, text: t };
  });
}
BOOKS.push({
  id: 'edwards-resolutions-and-personal-narrative', kind: 'custom', title: 'Resolutions, Diary and Personal Narrative', author: 'Jonathan Edwards', year: 1765, category: 'biography',
  description: 'Edwards’s own record of his inner life: the Personal Narrative (written about 1740) of his conversion and his growing sense of the holiness and sovereignty of God; the seventy Resolutions he drew up in 1722–23, at nineteen; his Diary of 1722–25, with its later entries to 1735; and his note of 1723 on Sarah Pierrepont. First published by Samuel Hopkins (1765) and S. E. Dwight (1829); taken here from Dwight’s memoir in the 1834 London edition of Edwards’s Works, without Dwight’s narrative and remarks. As transcribed for CCEL.',
  source: 'https://www.ccel.org/ccel/edwards/works1.html',
  make: (spec) => {
    const chs = convertCcel(spec.id, 'edwards/works1', ['--only', 'i.i,i.iii,i.iv,i.v,i.vi,i.vii', '--level', '2', '--min-chars', '0']);
    const ch = (re) => { const c = chs.find((x) => re.test(x.title)); if (!c) throw new Error(`memoir chapter ${re} not found`); return c.blocks; };
    const [c1, c3, c4, c5, c6, c7] = [/^CHAPTER I\. Birth/, /^CHAPTER III\./, /^CHAPTER IV\./, /^CHAPTER V\./, /^CHAPTER VI\./, /^CHAPTER VII\./].map(ch);
    const narrative = [
      ...unquote(between(c1, 'I had a variety of concerns', 'After I came home to Windsor', 'narrative 1')),
      ...unquote(between(c5, 'I continued,” he observes, “much', 'I remember, about that time', 'narrative 2')).map((t, i) => (i === 0 ? t.replace(/^I continued,” he observes, “much/, 'I continued much') : t)),
      ...unquote(between(c7, 'Since I came to Northampton', null, 'narrative 3')),
    ];
    const resolutions = unquote(between(c3, 'Being sensible that I am unable', '70. Let there be something', 'resolutions'));
    const diaryText = (blocks) => unquote(blocks)
      .filter((x) => !/^(diary\.—December, 1722|at yale college\.)$/i.test(tx(x)))
      // Dwight's note on the shorthand passage, and the marks of his footnotes
      .map((x) => tx(x).replace(/\s*\(After having written to a considerable extent in short hand[^)]*\)\s*/, ' ').replace(/\*$/, ''));
    const diary1 = diaryText(between(c4, 'Dec. 18. This day made the 35th', 'Monday, Sept. 23. I observe that old men', 'diary 1'));
    const diary2 = diaryText(between(c5, 'Thursday forenoon, Oct. 4, 1723', 'June 11. To set apart days', 'diary 2'));
    const sarah = tx(c6.find((x) => tx(x).includes('They say there is a young lady')) || '');
    const m = /“(They say there is a young lady[^”]*)”/.exec(sarah);
    if (!m) throw new Error('Sarah Pierrepont passage not found');
    return [
      { title: 'Personal Narrative', blocks: narrative },
      { title: 'Resolutions (1722–1723)', blocks: resolutions },
      { title: 'Diary, December 1722 – September 1723', blocks: diary1 },
      { title: 'Diary, October 1723 – June 1735', blocks: diary2 },
      { title: 'On Sarah Pierrepont (1723)', blocks: [m[1].replace(/\[New-Haven\]/, 'New Haven')] },
    ];
  },
  fix: (b) => edwardsTidy(b),
});

// ───────────── George Whitefield: Sermons (CCEL whitefield/sermons) ─────────────
const WF_RENAME = {
  5: 'Christ the Best Husband; or, An Earnest Invitation to Young Women to Come and See Christ',
  6: 'Britain’s Mercies, and Britain’s Duty',
  10: 'A Preservative against Unsettled Notions, and Want of Principles, in Regard to Righteousness and Christian Perfection',
  16: 'The Observation of the Birth of Christ, the Duty of All Christians; or, The True Way of Keeping Christmas',
  26: 'The Eternity of Hell-Torments',
  57: 'A Sermon Preached before the Governor, Council and Assembly of Georgia (1770)',
};
const WF = 'In the modernised spelling of CCEL’s Selected Sermons of George Whitefield: the sermons of his Works (London, 1771–72), with “The Method of Grace” and “The Good Shepherd.”';
const BIBLE_BOOKS = { GENESIS: 'Genesis', EXODUS: 'Exodus', JOSHUA: 'Joshua', PSALM: 'Psalm', PSALMS: 'Psalms', PROVERBS: 'Proverbs', ECCLESIASTES: 'Ecclesiastes', ISAIAH: 'Isaiah', JEREMIAH: 'Jeremiah', DANIEL: 'Daniel', ZECHARIAH: 'Zechariah', MATTHEW: 'Matthew', MARK: 'Mark', LUKE: 'Luke', JOHN: 'John', ACTS: 'Acts', ROMANS: 'Romans', CORINTHIANS: 'Corinthians', GALATIANS: 'Galatians', EPHESIANS: 'Ephesians', PHILIPPIANS: 'Philippians', COLOSSIANS: 'Colossians', TIMOTHY: 'Timothy', HEBREWS: 'Hebrews', PETER: 'Peter', JAMES: 'James', REVELATION: 'Revelation', REVELATIONS: 'Revelation', JUDE: 'Jude', SAMUEL: 'Samuel', KINGS: 'Kings', NUMBERS: 'Numbers', DEUTERONOMY: 'Deuteronomy', ECCLES: 'Ecclesiastes', ZECH: 'Zechariah', ISA: 'Isaiah', MATT: 'Matthew', HEB: 'Hebrews', ROM: 'Romans', GEN: 'Genesis', COR: 'Corinthians', CANTICLES: 'Song of Solomon', 'SOLOMON’S SONG': 'Song of Solomon', JOB: 'Job', HOSEA: 'Hosea', MICAH: 'Micah' };
/** The KJV words at "Psalm 45:10–11" / "Matthew 8:23 to the end" (null if there is no such place). */
let KJV_IDS = null;
function kjvAt(ref) {
  KJV_IDS ||= Object.fromEntries(readJson(join(ROOT, 'content', 'bible', 'kjv', 'meta.json')).books.map((b) => [b.name.toLowerCase(), b.id]));
  const m = /^((?:[1-3] )?[A-Za-z]+(?: of [A-Za-z]+)?) (\d+):(\d+)(?:–(\d+))?/.exec(ref);
  if (!m) return null;
  const id = KJV_IDS[m[1].toLowerCase()] || KJV_IDS[m[1].toLowerCase() + 's'] || (m[1] === 'Psalm' && 'PSA');
  if (!id) return null;
  const ch = kjv(id).chapters[+m[2] - 1];
  if (!ch || !ch[+m[3] - 1]) return null;
  return ch.slice(+m[3] - 1, m[4] ? +m[4] : / to the end$/.test(ref) ? ch.length : +m[3]).join(' ');
}
/** The text of each sermon as the contents of the Works (Gutenberg #77034 and #77041, vols. 5–6) give it: { 1: { ref, text } … } */
function whitefieldTexts() {
  const out = {};
  for (const n of [77034, 77041]) {
    const t = gutText(n);
    const contents = t.slice(t.indexOf('CONTENTS'), t.search(/\n\s+SERMON I\.\s*\n/));
    for (const e of contents.split(/⭘\s*/).slice(1)) {
      const num = /^[*♦]*SERMON ([LXVI]+)\./.exec(e);
      if (!num) continue;
      const m = /\n\s+((?:[1-3I]{1,3}\.?\s)?[A-Z’]+(?: [A-Z’]+)?)\.?\s+([ivxlc]+)\.\s*([\d,\s\-–‒]+?(?:, to the [Ee]nd)?)\.?\s*_([\s\S]*?)_\s*$/.exec(e.replace(/\n\s*♦[\s\S]*$/, ''));
      if (!m) { console.warn(`  ! whitefield: no text in the contents for sermon ${num[1]}`); continue; }
      const book = m[1].trim().replace(/^(I{1,3})\.?\s/, (x, r) => `${r.length} `);
      const name = book.replace(/[A-Z’]+(?: [A-Z’]+)?$/, (w) => BIBLE_BOOKS[w] || w[0] + w.slice(1).toLowerCase());
      const verses = m[3].trim().replace(/\s+/g, ' ').replace(/, to the [Ee]nd$/, ' to the end').replace(/\s*[-–‒]\s*/g, '–').replace(/^(\d+), (\d+)$/, (x, a, b) => (+b === +a + 1 ? `${a}–${b}` : x));
      const text = m[4].replace(/\s+/g, ' ').replace(/\b(GOD|LORD|JESUS|CHRIST|LAMB)\b/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/[|‏]/g, '').trim();
      out[fromRoman(num[1])] = { ref: `${name} ${fromRoman(m[2])}:${verses}`, text };
    }
  }
  return out;
}
BOOKS.push({
  id: 'whitefield-sermons', kind: 'ccel', work: 'whitefield/sermons', title: 'Selected Sermons', author: 'George Whitefield', year: 1771, category: 'sermons',
  source: 'https://www.ccel.org/ccel/whitefield/sermons.html',
  flags: [],
  fix: (b) => {
    const texts = whitefieldTexts();
    for (const c of b.chapters) {
      const m = /^(\d+)\. (.*)$/.exec(c.title);
      if (!m) throw new Error(`whitefield: odd title ${c.title}`);
      const n = +m[1];
      const title = (WF_RENAME[n] || m[2].replace(/ Preached .*$/, '')).replace(/'/g, '’');
      // CCEL's heading (the title again) and its "Genesis 3:15 — “…”" line come off; the text is set as a sig
      while (c.blocks[0]?.t === 'h') c.blocks.shift();
      let ccelText = null;
      const f = tx(c.blocks[0]);
      const s = /^((?:[1-3] )?[A-Z][a-z]+\.?(?: of [A-Z][a-z]+)? \d+:[\d–\-, :]+)\s*(?:—|,)\s*([“"][\s\S]*)$/.exec(f);
      if (s && f.length < 3000) { ccelText = s[2].trim().replace(/\s*\((?:it|Text) is actually [^)]*\)/i, ''); c.blocks.shift(); }
      const w = n <= 57 ? texts[n] : null; // 58 and 59 are not in the Works
      let verse = ccelText || (w && `“${w.text.replace(/^.*?_?\s*The whole verse is:\s*_?/, '').replace(/_/g, '')}”`);
      if (!verse) throw new Error(`whitefield ${n}: no text for "${title}"`);
      verse = verse.replace(/"/g, '”').replace(/^”/, '“').replace(/[.,;:]+(”?)$/, '$1');
      if (!/”$/.test(verse)) verse += '”';
      // the reference: CCEL's or the Works' (each has slips: "Psalm 14" for Psalm 45, "1 Cor. ii. 11" for 2 Cor.),
      // whichever the KJV bears out
      const cands = [...(s ? [s[1].trim().replace(/-/g, '–').replace(/^Eccles\. /, 'Ecclesiastes ').replace(/^Zech\. /, 'Zechariah ')] : []), ...(w ? [w.ref, ...['1', '2', '3'].map((d) => w.ref.replace(/^[123] /, `${d} `))] : [])];
      const words = new Set((verse.toLowerCase().match(/[a-z]{3,}/g) || []));
      const score = (r) => { const k = kjvAt(r); if (!k) return -1; const kw = new Set(k.toLowerCase().match(/[a-z]{3,}/g)); return [...words].filter((x) => kw.has(x)).length / Math.max(1, words.size); };
      const ranked = [...new Set(cands)].map((r) => [r, score(r)]).sort((a, z) => z[1] - a[1]);
      const ref = ranked[0][0];
      if (ranked[0][1] < 0.6) console.warn(`  ! whitefield ${n}: reference ${ref} not borne out by the KJV (${ranked[0][1].toFixed(2)})`);
      c.blocks.unshift({ t: 'sig', text: `${verse} — ${ref}` });
      c.title = title;
    }
    mapText(b, (t) => t.replace(/'/g, '’').replace(/(^|[\s(—“])’(?=[A-Za-z])/g, '$1‘').replace(/\bgot o peace\b/, 'got no peace')
      // slips of the transcription, mended from the Works (Gutenberg #77034, #77041); Greek set in a Latin font restored
      .replace(/coyness is filly/, 'coyness is folly').replace(/What wilt this bumbler say/, 'What will this babbler say')
      .replace(/Tandem triumphant, only to have put, Sret pro ratient Vahmitat/, 'Tandem triumphans, only to have put, Stet pro ratione voluntas')
      .replace(/Archbishop of Tirk/, 'Archbishop of York').replace(/start such an abjection/, 'start such an objection').replace(/\bpersidious\b/g, 'perfidious')
      .replace(/will be to methodistically mad/, 'will be so methodistically mad').replace(/Prestan-Pans/, 'Preston-Pans').replace(/Holy-read House/, 'Holy-rood House')
      .replace(/he will sash away/, 'he will wash away').replace(/tell their Maser/, 'tell their Master').replace(/\bIssac\b/g, 'Isaac').replace(/unsatisfacteriness/, 'unsatisfactoriness')
      .replace(/where had not sewn/, 'where had not sown').replace(/Ora prosobis/, 'Ora pro nobis').replace(/\bDioclestan\b/, 'Dioclesian').replace(/\bPhaetan\b/, 'Phaeton')
      .replace(/\bNebachadnezzar\b/, 'Nebuchadnezzar').replace(/\bAbimilech\b/, 'Abimelech').replace(/\bStephan when he died/, 'Stephen when he died')
      .replace(/ajlalhvtoi” stenagmoi’",?/, 'ἀλαλήτοις στεναγμοῖς,').replace(/the ocloS,/, 'the ὄχλος,').replace(/phronhma sarko”/, 'φρόνημα σαρκός’'));
  },
  volumes: [
    { title: 'Selected Sermons, Volume 1', from: null,
      description: 'Twenty-nine of the sermons of the great evangelist of the Awakening, from “The Seed of the Woman, and the Seed of the Serpent” and “Walking with God” to “Marks of a True Conversion,” “What Think Ye of Christ?”, “The Wise and Foolish Virgins” and “Directions How to Hear Sermons” (Sermons 1–29). ' + WF },
    { title: 'Selected Sermons, Volume 2', from: /^Christ’s Transfiguration$/,
      description: 'Thirty more of Whitefield’s sermons, among them “The Care of the Soul Urged as the One Thing Needful,” “The Conversion of Zaccheus,” “The Almost Christian,” “On Regeneration,” “Satan’s Devices,” “The Method of Grace” and his farewell sermon “The Good Shepherd” (Sermons 30–59). ' + WF },
  ],
});

// ───────────── Charles Hodge: Commentary on the Epistle to the Ephesians (CCEL hodge/ephesians) ─────────────
const EPH_SECTIONS = [
  [1, '1–2', 'The Salutation'], [1, '3–14', 'Thanksgiving for the Blessings of Redemption'], [1, '15–23', 'Prayer for the Knowledge and Experience of Those Blessings'],
  [2, '1–10', 'The Spiritual State of the Ephesians before and after Their Conversion'], [2, '11–22', 'Aliens Made Fellow-Citizens with the Saints'],
  [3, '1–13', 'The Nature and Design of Paul’s Commission'], [3, '14–21', 'Paul’s Prayer for the Ephesians'],
  [4, '1–16', 'An Exhortation to Unity'], [4, '17–5:2', 'An Exhortation to Holiness and to Specific Virtues'],
  [5, '3–20', 'Specific Exhortations'], [5, '21–33', 'The Relative Duties of Husbands and Wives'],
  [6, '1–9', 'The Relative Duties of Parents and Children, Masters and Servants'], [6, '10–24', 'The Spiritual Conflict; Conclusion'],
];
BOOKS.push({
  id: 'hodge-ephesians', kind: 'ccel', work: 'hodge/ephesians', title: 'A Commentary on the Epistle to the Ephesians', author: 'Charles Hodge', year: 1856, category: 'theology',
  description: 'The Princeton theologian’s commentary on Ephesians, section by section — an analysis of the apostle’s argument, then a close exposition of the Greek text verse by verse, with the doctrines and practical remarks drawn from it — on election, redemption, the church as the body of Christ, the Christian household and the whole armour of God; after an introduction on Ephesus, Paul’s labours there and the occasion of the epistle. From the 1860 New York printing (Robert Carter and Brothers) of the 1856 edition, as transcribed for CCEL.',
  source: 'https://www.ccel.org/ccel/hodge/ephesians.html',
  flags: ['--min-chars', '0'],
  build: (chs) => {
    const out = [];
    const intro = chs.find((c) => /^Prefatory/.test(c.title));
    out.push({ title: 'Introduction', blocks: intro.blocks.filter((x) => !(x.t === 'h' && /^(Commentary|On the|Epistle to the Ephesians|Introduction)$/.test(x.text))).map((x) => (/^§ [IVX]+\. /.test(tx(x)) && tx(x).length < 90 ? { t: 'h', text: tx(x).replace(/\.$/, '') } : x)) });
    let k = 0;
    for (const c of chs.filter((x) => /^Chapter [IVX]+/.test(x.title))) {
      const chap = fromRoman(/^Chapter ([IVX]+)/.exec(c.title)[1]);
      // the chapter's summary heading, then "SECTION II.—Vs. 3-14." paragraphs divide it
      let blocks = c.blocks;
      // (the chapter's summary, "The salutation, vs. 1. 2.—thanksgiving…", is left out: the section titles carry it)
      if (blocks[0] && !/^SECTION [IVX]+\./.test(tx(blocks[0])) && /\bvs\.\s*\d/i.test(tx(blocks[0])) && tx(blocks[0]).length < 500) blocks = blocks.slice(1);
      const parts = [[]];
      for (const x of blocks) {
        if (typeof x === 'string' && /^SECTION [IVX]+\.—\s*Vs?\./i.test(x)) { if (parts[parts.length - 1].length) parts.push([]); continue; }
        parts[parts.length - 1].push(x);
      }
      parts.forEach((p, i) => {
        const s = EPH_SECTIONS[k++];
        if (!s || s[0] !== chap) throw new Error(`hodge-ephesians: section ${k} does not fit chapter ${chap}`);
        const blocksOut = p.filter((x) => !(x.t === 'h' && /^The Salutation$/.test(x.text)));
        out.push({ title: `Ephesians ${chap}:${s[1]}. ${s[2]}`, blocks: blocksOut });
      });
    }
    if (k !== EPH_SECTIONS.length) throw new Error(`hodge-ephesians: ${k} sections found`);
    return chunkBy(out, 60000);
  },
  fix: (b) => {
    mapText(b, (t, x) => (x.t === 'h' && /^The End,?$/.test(t) ? null : smartQuotes(t.replace(/\s+,/g, ',').replace(/" \\/g, '"'))));
  },
});

// ───────────── Herman Bavinck: The Philosophy of Revelation (CCEL bavinck/revelation, with its gaps filled from a scan) ─────────────
const BAVINCK_HEADS = ['PHILOSOPHY OF REVELATION', 'IDEA OF A PHILOSOPHY OF REVELATION', ...['PHILOSOPHY', 'NATURE', 'HISTORY', 'RELIGION', 'CHRISTIANITY', 'RELIGIOUS EXPERIENCE', 'CULTURE', 'THE FUTURE'].map((w) => `REVELATION AND ${w}`)];
BOOKS.push({
  id: 'bavinck-philosophy-of-revelation', kind: 'ccel', work: 'bavinck/revelation', title: 'The Philosophy of Revelation', author: 'Herman Bavinck', year: 1909, category: 'theology',
  description: 'Bavinck’s Stone Lectures at Princeton Theological Seminary, 1908–09: that revelation, not autonomous reason, is the key to thought, nature, history, religion, Christianity, religious experience, culture and the future — the Dutch Reformed theologian’s answer to the evolutionary and pantheistic philosophies of his day. From the English edition (New York: Longmans, Green, 1909), as transcribed for CCEL, with passages missing from that transcription restored from a scan of the 1909 printing.',
  source: 'https://www.ccel.org/ccel/bavinck/revelation.html',
  flags: [],
  fix: (b) => {
    for (const c of b.chapters) c.title = c.title.replace(/^Lecture (\d+)\. /, (m, n) => `Lecture ${roman(+n)}. `);
    for (const pass of b.gapFill || []) fillGaps(b, pass);
    // slips of the scan in the restored passages (checked against the page images)
    mapText(b, (t) => t.replace(/blessings\. ‘This means/, 'blessings. This means').replace(/inspiration and sacredness\.”/, 'inspiration and sacredness.')
      .replace(/ on > the basis/, ' on the basis').replace(/regard to ‘the value of facts,”/, 'regard to “the value of facts,”').replace(/difficult to be rid of But,/, 'difficult to be rid of. But,')
      .replace(/ REVELATION AND PHILOSOPHY oT /, ' ').replace(/\bNoteven\b/, 'Not even').replace(/“ (Without this faith|we should be unable)/g, '“$1').replace(/naivelyrealistic/, 'naively-realistic'));
  },
  // the best scan first; what it cannot place clearly is taken from the second
  gapFill: [
    { main: 'philosophyofreve0000herm', others: ['philosophyrevel00bavigoog', 'philosophyofreve00bavi'], min: 5, layout: { heads: BAVINCK_HEADS } },
    { main: 'philosophyrevel00bavigoog', others: ['philosophyofreve0000herm', 'philosophyofreve00bavi'], min: 5, layout: { heads: BAVINCK_HEADS } },
  ],

});

// ═════════════════════════════ scanned books (archive.org) ═════════════════════════════
// Each is archive.org OCR of a pre-1928 printing, converted with text-to-library.mjs --ocr by the
// copied helpers (buildOcr): words that are not dictionary words are taken from a second scan of
// the same edition where it agrees on the words around them (crossCorrect), with the other OCR
// repairs of those scripts; remaining slips are mended by hand, book by book.
/** A paragraph that is only a footnote of Scripture references ("* 2 Cor. iv. 3. † John iii. 18."). */
function isRefNote(t) {
  if (t.length > 400 || !/\d/.test(t)) return false;
  const letters = t.replace(/[^A-Za-z]/g, '').length;
  const rest = t.replace(/(?:[1-3I]\s?)?[A-Z][a-z]{0,10}[*.,]?\s*[ivxlcIl]+[.,:]?\s*[\dGIlS,;:\s\-—–&.]*/g, '').replace(/\b(?:Ibid|Ib|Comp|See|Verse|Ver)\b\.?/g, '').replace(/[^A-Za-z]/g, '');
  return rest.length <= Math.max(3, letters * 0.25);
}
/**
 * Chapter anchors found in order: [regex, title, { drop: lines to drop after the anchor line
 * (the rest of a heading), above: regex for heading lines just above it (also dropped) }].
 */
function seqAnchors(list) {
  return (lines) => {
    const out = [];
    let pos = 0;
    for (const [re, title, o = {}] of list) {
      const r = new RegExp(re);
      let at = -1;
      for (let i = pos; i < lines.length; i++) if (r.test(lines[i].trim())) { at = i; break; }
      if (at < 0) throw new Error(`anchor ${re} (${title}) not found after line ${pos}`);
      let start = at;
      if (o.above) { const a = new RegExp(o.above); for (let j = at - 1; j >= Math.max(pos, at - 8); j--) { const t = lines[j].trim(); if (!t) continue; if (a.test(t)) start = j; else break; } }
      let end = at + 1;
      // a title in capitals on the lines after the anchor
      if (o.caps) { for (;;) { let j = end; while (j < lines.length && !lines[j].trim()) j++; if (j < lines.length && !/[a-z]/.test(lines[j]) && /[A-Z]{3}/.test(lines[j])) end = j + 1; else break; } } else
      // the heading runs on until a line ending in a full stop (at most `drop` more lines)
      if (o.drop !== 0) { let k = 0; while (!/[.:]\s*$/.test(lines[end - 1].trim()) && k < (o.drop ?? 2) && end < lines.length) { if (lines[end].trim()) k++; end++; } }
      out.push({ at: start, end, title });
      pos = end;
    }
    return out;
  };
}

// ───────────── Charles Hodge: The Way of Life (1841) ─────────────
const WOL = [
  ['I', 'The Scriptures Are the Word of God', ['The Internal Evidence of the Divine Origin of the Scriptures', 'The Internal Evidence of Their Divine Origin Is the Proper Ground of Faith in the Scriptures', 'External Evidence of the Divine Origin of the Scriptures. The Testimony of the Church', 'The Argument from Prophecy']],
  ['II', 'Sin', ['All Men Are Sinners. The Nature of Man, since the Fall, Is Depraved', 'The Sins of Men Are Numerous and Aggravated']],
  ['III', 'Causes of Indifference to the Charge of Sin', ['Sin, Want of Consideration, Striving against the Spirit', 'Sophistical Objections against the Doctrine of the Bible']],
  ['IV', 'Conviction of Sin', ['Knowledge of Sin. Sense of Personal Ill-Desert', 'Insufficiency of Our Own Righteousness and of Our Own Strength']],
  ['V', 'Justification', ['Importance of the Doctrine. Explanation of the Scriptural Terms Relating to It. Justification Is Not by Works', 'The Demands of the Law Are Satisfied by What Christ Has Done', 'The Righteousness of Christ the True Ground of Our Justification. The Practical Effect of the Doctrine']],
  ['VI', 'Faith', ['Faith Necessary in Order to Salvation. The Nature of Saving Faith', 'Faith as Connected with Justification']],
  ['VII', 'Repentance', []],
  ['VIII', 'Profession of Religion', ['The Nature and Necessity of a Public Profession of Religion', 'Baptism and the Lord’s Supper. The Nature, Design, and Efficacy of These Ordinances', 'Obligation to Attend upon the Sacraments. Qualifications for the Proper Discharge of the Duty']],
  ['IX', 'Holy Living', ['The Nature of True Religion', 'The Means of Sanctification']],
];
// any "Section II." line (misread: "Sectiox II.", "Section N."): the anchors are found in order
const sectRe = () => '^(?:⟦[qvn]⟧)?S\\W?[eo]\\W?c\\W?t\\W?i?o?\\w?\\W+[IVXLNHUl1]{1,4}\\.';
BOOKS.push({
  id: 'hodge-way-of-life', kind: 'ocr', title: 'The Way of Life', author: 'Charles Hodge', year: 1841, category: 'theology',
  description: `Hodge’s plain statement, written for the American Sunday-School Union for thoughtful young people, of the evidence that the Scriptures are the word of God and of what they teach on sin, conviction of sin, justification, faith, repentance, the profession of religion and the sacraments, and holy living. ${SCAN} the first edition (Philadelphia: American Sunday-School Union, 1841), checked against a second copy and the 1869 printing.`,
  source: 'https://archive.org/details/wayoflife00hodg', ia: 'wayoflife00hodg', witness: ['wayoflife00hodgrich', 'wayoflife01hodg', 'wayoflife00hodg_0'], confusables: true,
  // rebuilt from the page layout: running heads and page numbers dropped, Hodge's footnotes (the
  // places of his Scripture quotations) set apart by their small type and left out, with their marks
  layout: { anchorNotes: true, verse: false, gapNotes: true, noteMark: /^\s*(?:[*†‡§¶|%$“"'’\[\]]|[ftiIJlj|]{1,2}\s|\d\s+[A-Z]|(?:[1-3]\s)?[A-Z][a-z]{0,8}\.?\s+[ivxlc]+\.)/ },
  anchors: seqAnchors([
    ['^PREFACE\\.?$', 'Preface', { drop: 0 }],
    ...WOL.flatMap(([n, t, secs]) => (secs.length
      ? secs.map((st, i) => [sectRe(i + 1), `Chapter ${n}, Section ${roman(i + 1)}. ${st}`, { above: i === 0 ? '^(CHAPTER|[A-Z ,.’\']+$)' : undefined }])
      : [['^CHAPTER\\s+\\S{1,5}\\.?$', `Chapter ${n}. ${t}`, { drop: 1 }]])),
  ]),
  to: '^(THE\\s+END|INDEX)\\.?$',
  prep: (t) => smartenQuotes(t),
  fix: (b) => {
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    cutAt(b.chapters[0], /^(CONTENTS\.?$|Page Chap\.)/);
    // what the layout could not set apart: notes left as paragraphs, and the marks of the notes
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !isRefNote(textOf(x)));
    // a note run into the first words of the next page
    replaceAll(b, [[/^(?:[*†‡§¶|“"'’\[\]tf]{0,3}\s*(?:[1-3I]\s?)?[A-Z][a-z]{0,8}[*.,]?\s+[ivxlcIl]+[.,:]\s*\d[\d,;:\s\-—–&.?]*)+(?=[a-z])/, '']]);
    replaceAll(b, [[/([.,;:?!”’)])[;:]?[*†‡§¶|}{\[\]%$]+[:;]?(?=\s|$)/g, '$1'], [/([.,;:?!”’])[tf](?=\s+[A-Z]|$)/g, '$1'], [/([.,;:!?”’])[jJ!](?=\s)/g, '$1'], [/([.,;:!?”’])\s(?:[tfjJi\[]|il|i;|tt)\s(?=[A-Z])/g, '$1 '], [/(?<=[a-z])\*+(?=\s)/g, ''], [/^Singhthen\b/, 'Since then'], [/^l\(the permanent/, 'If the permanent']]);
    replaceAll(b, [[/ who refuse to f Ibid\. I xxxviii\. 15, 10\. Ibid, xxxviii\. 3\.\s*/, ' who refuse to '], [/\s*f? ?Mark xvi\. 16\. Acts iL 38\. PROFESSION OF RELIGION\. ’’’\s*/, ' '], [/ at f Mark i\. 15\. “Luke xxiv\. 47\. Ephesus/, ' at Ephesus'], [/\bcon- Science\b/, 'conscience'], [/doubt what\.$/, 'doubt what']]);
    joinAcrossNotes(b);
    // a paragraph broken by a page turn: the part that begins in lower case belongs to the one before
    for (const c of b.chapters) c.blocks = c.blocks.reduce((out, x) => { const p = out[out.length - 1]; if (typeof x === 'string' && /^[a-z]/.test(x) && typeof p === 'string') out[out.length - 1] = /[a-z]-$/.test(p) ? p.slice(0, -1) + x : `${p} ${x}`; else out.push(x); return out; }, []);
    replaceAll(b, [[/([.,;:!?”’])\s(?:[tfjJi\[]|il|i;|tt)\s(?=[A-Z])/g, '$1 '], [/([.,;:?!”’])[tfijJ](?=\s+[A-Z]|$)/g, '$1'], [/;tt (?=that)/, '; ']]);
    // slips no other copy settled (checked against the page images)
    replaceAll(b, [[/ tt (?=Wonderful)/, ', '], [/, ttt of joy,;j”J of love/, ', of joy, of love'], [/the Christis born of God/, 'the Christ is born of God'], [/experience the SIN\. Gl approbation/, 'experience the approbation'],
      [/\bWesleytells\b/, 'Wesley tells'], [/\botherpreponderates\b/, 'other preponderates'], [/\bwouW\b/, 'would'], [/\bnothingand\b/, 'nothing and'], [/\bs:, nctification\b/, 'sanctification'], [/\bTt is\b/g, 'It is'],
      [/\bcomraandments\b/, 'commandments'], [/\beve\*1 the death/, 'even the death'], [/\bto hi\* blood/, 'to his blood'], [/ f Heb- \* 5 15the punishment/, ' the punishment'], [/\bobedience\.il We/, 'obedience. We'], [/\bt\.:j:\. By the Spirit/, '. By the Spirit']]);
    // Hodge's closing summary of the book follows the last section
    const last = b.chapters[b.chapters.length - 1];
    const k = last.blocks.findIndex((x) => /^This unpretending volume/.test(textOf(x)));
    if (k > 0) last.blocks.splice(k, 0, { t: 'h', text: 'Conclusion' }); else console.warn('  ! way of life: the conclusion');
    // what is left of a heading at the head of a section (its second line, or the chapter title)
    const heads = new Set(WOL.map(([, t]) => normHead(t)));
    for (const c of b.chapters) {
      while (typeof c.blocks[0] === 'string' && c.blocks[0].length < 120 && (normHead(c.title).includes(normHead(c.blocks[0])) || heads.has(normHead(c.blocks[0])))) c.blocks.shift();
      while (typeof c.blocks[1] === 'string' && c.blocks[0]?.t === 'h' && c.blocks[1].length < 120 && heads.has(normHead(c.blocks[1]))) c.blocks.splice(1, 1);
    }
    // the chapter titles, before the first section of each chapter
    for (const [n, t, secs] of WOL) {
      const c = b.chapters.find((x) => x.title.startsWith(`Chapter ${n}, Section I.`));
      if (c) c.blocks.unshift({ t: 'h', text: `Chapter ${n}. ${t}` });
    }
    replaceAll(b, [[/who refuse to [^a-z]*?xxxviii\. 3\. repent/, 'who refuse to repent'], [/elders at “Matt\. iv\. 17\. Mark i\. 15\. “Luke xxiv\. 47\. Ephesus/, 'elders at Ephesus'], [/repentance\.il And/, 'repentance. And'],
      [/living God, Heb\. ix\. 13, 14\. Heb- \* 5 15the punishment/, 'living God, the punishment']]);
    // running heads left between the two halves of a paragraph ("SIN.")
    const runHeads = new Set([...WOL.map(([, t]) => normHead(t)), 'THESCRIPTURES', 'JUSTIFICATION', 'CONVICTIONOFSIN']);
    for (const c of b.chapters) c.blocks = c.blocks.filter((x, i) => i === 0 || textOf(x).length > 60 || !runHeads.has(normHead(textOf(x))));
    for (const c of b.chapters) c.blocks = c.blocks.reduce((out, x) => { const p = out[out.length - 1]; if (typeof x === 'string' && /^[^A-Za-z“‘"(]{0,3}[a-z]/.test(x) && typeof p === 'string') out[out.length - 1] = `${p} ${x.replace(/^[^A-Za-z]+/, '')}`; else out.push(x); return out; }, []);
    openQuotes(b);
  },
});

// ───────────── John Hus: The Church (De Ecclesia), tr. David S. Schaff (1915) ─────────────
const HUS_CH = ['The Unity of the Church', 'The One Universal Church Divided into Three Parts', 'All Christians Are Not Members of the Church', 'Christ the Only Head of the Church', 'Good and Bad in the Church',
  'Christ the Head of the Elect', 'The Roman Pontiff and the Cardinals Not the Universal Church', 'The Faith Which Is the Foundation of the Church', 'The Church Founded on Christ, the Rock', 'The Power of Binding and Loosing',
  'The Abuse of Scripture in the Interest of Clerical Power', 'Christ the True Roman Pontiff upon Whom Salvation Depends', 'The Pope Not the Head of the Church but Christ’s Vicar', 'When the Cardinals Are the True Successors of the Apostles',
  'The Church May Be Ruled without Pope and Cardinals', 'The Law of the Standard of Ecclesiastical Judgments', 'Huss’s Resistance to Papal Authority', 'The Apostolic See, or Cathedra Petri', 'When Ecclesiastical Superiors Are to Be Obeyed',
  'Obedience Not Always to Be Rendered to the Church or Its Prelates', 'Circumstances under Which Obedience Is to Be Rendered to Prelates', 'Excommunications, Just and Unjust', 'Suspension and the Interdict'];
// the running heads of the right-hand pages, where they are shorter than the chapter titles
const HUS_HEADS = ['THE ONE UNIVERSAL CHURCH', 'POWER OF BINDING AND LOOSING', 'THE LAW OF GOD', 'THE CHURCH FOUNDED ON CHRIST', 'THE CHURCH WITHOUT POPE', 'THE POPE NOT THE CHURCH’S HEAD', 'ROMAN PONTIFF AND CARDINALS', 'OBEDIENCE TO THE CHURCH',
  'HUSS’S RESISTANCE TO THE POPE', 'ECCLESIASTICAL SUPERIORS', 'ALL CHRISTIANS ARE NOT MEMBERS', 'THE CARDINALS', 'THE ABUSE OF SCRIPTURE', 'THE APOSTOLIC SEE', 'OBEDIENCE TO PRELATES'];
BOOKS.push({
  id: 'hus-the-church', kind: 'ocr', title: 'The Church (De Ecclesia)', author: 'John Hus', year: 1413, category: 'reformer',
  description: `The treatise Hus wrote in exile in 1413, for which above all he was condemned at Constance: that the church is the whole number of the predestinate, whose only head is Christ, not the pope; that Christ, not Peter, is the rock; that the keys bind only as God binds; and that pope and prelates are to be obeyed only as they command what Christ commands. In David S. Schaff’s English translation (New York: Scribner’s, 1915), without his introduction and notes; the chapter titles are his. ${SCAN} the 1915 edition, checked against a second copy.`,
  source: 'https://archive.org/details/deecclesiachurch00husjuoft', ia: 'deecclesiachurch00husjuoft', witness: ['churchbyjohnhuss0000davi', 'deecclesiachurch00husj'], confusables: true,
  layout: { anchorNotes: true, sandwich: true, capsHeads: true, headPasses: 2, heads: ['THE CHURCH', ...HUS_CH.map((t) => t.toUpperCase()), ...HUS_HEADS] },
  anchors: seqAnchors(HUS_CH.map((t, i) => [`^CHAPTER\\s+${romanOcr(roman(i + 1)).replace(/\[IlL1\]/g, '[IlL1]')}\\s*$`, `Chapter ${roman(i + 1)}. ${t}`, { caps: true }])),
  to: '^INDEX$', toAfter: '^CHAPTER\\s+XX',
  // Schaff's note numbers, set against a word or stop ("pilgrim1", "mother.2", "vicar.”2", "pilgrim!")
  prep: (t) => smartenQuotes(t).replace(/([A-Za-z]{2}[.,;!?”’)]{0,2})[1-9¹²³⁴⁵⁶⁷⁸⁹](?=[\s.,;:!?”’)\]]|$)/gm, '$1').replace(/(?<=[a-z][.,;”’]{1,2})\s[1-9]\s(?=[A-Z])/g, ' '),
  fix: (b) => {
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    // Schaff's bracketed references to his sources ("[Friedberg, 1: 350]", "[Migne, 76: 1154]", "[Nic. Fathers, 3: 255]");
    // his bracketed glosses of the sense ("[in their living and duty]") and the Scripture places stay
    replaceAll(b, [[/\s?\[(?:Friedberg|Migne|Nic\.\s?Fathers|Nicene Fathers|Mon\.|Loserth|Schaff|Opp\.|Du Pin|Hefele|Mansi|Wyclif|See )[^\]]{0,80}\]/g, ''], [/\s?\[[^\]]{0,60}(?:Friedberg|Migne|Nic\.\s?Fathers)[^\]]{0,60}\]/g, ''],
      [/\bChrisf['’]?s\b/g, 'Christ’s'], [/\b([1-3I]? ?[A-Z][a-z]{1,6}\.? )n(?=:\s?\d)/g, '$111'], [/\(([il])\)(?= [A-Za-z])/g, '(1)'], [/^Io the\b/, 'In the'], [/ (\d+): (\d)/g, ' $1:$2'], [/\bprcesciti\b/g, 'praesciti'], [/^Doce, consule, castiga, sol are, remit te, jer, ora\.$/, 'Doce, consule, castiga, solare, remitte, fer, ora.']]);
    // notes the layout did not set apart ("1 The Vulgate adds: …"), and the paragraphs they broke in two
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !(typeof x === 'string' && x.length < 500 && /^[1-9]\s+(?!(?:Cor|Pet|Tim|John|Thess|Kings|Sam|Chron)\b)[A-Z“]/.test(x)));
    for (const c of b.chapters) c.blocks = c.blocks.reduce((out, x) => { const p = out[out.length - 1]; if (typeof x === 'string' && /^[a-z]/.test(x) && typeof p === 'string') out[out.length - 1] = /[a-z]-$/.test(p) ? p.slice(0, -1) + x : `${p} ${x}`; else out.push(x); return out; }, []);
    openQuotes(b);
  },
});

// ───────────── The Letters of John Hus, tr. Herbert B. Workman and R. Martin Pope (1904) ─────────────
// The editors set their narrative between the letters in smaller type than the letters; the page
// layout sets it apart (as an extract), and it is left out with their notes, as is their final
// account of Hus's condemnation and death. The date line under each heading is theirs.
const HUS_LETTERS = (() => {
  const L = ['To Archbishop Zbinek', 'To the Nuns of a Certain Convent', 'To Archbishop Zbinek', 'To Master Zawissius', 'To the People of Laun', 'To Master Richard [Wyche] of England', 'To a Certain Monk', 'To John Barbatus and the People of Louny',
    'To John XXIII', 'To the College of Cardinals', 'To the Supreme Court of Bohemia', 'To the People of Pilsen', 'To Ladislaus, King of Poland', 'To the Monks of Dolein', 'To Masters Martin and Nicolas Miliczin', 'To the People of Prague',
    '=', '=', '=', 'To the Faithful Bohemians', 'To the People of Prague', '=', '=', '=', 'To the Synod of Prague', 'To Master Christian Prachaticz', '=', '=', '=', '=', 'To Master John Sybart in the University of Vienna',
    'To the People of Prague', 'To Sigismund, King of the Romans', 'To His Bohemian Friends, on Starting for Constance', 'To Master Martin, His Disciple', 'To His Bohemian Friends', '=', '=', 'To the Faithful Bohemians',
    'To the People of Prague', 'To John of Chlum', '=', 'To Peter Mladenowic', 'To John of Chlum', '=', 'To His Friends at Constance', 'To John of Chlum', '=', '=', 'To His Friends', 'To His Friends after the Pope’s Flight', '=',
    'To John of Chlum', 'To His Friends at Constance', 'To John of Chlum', 'To Peter Mladenowic', 'To His Friends in Constance', '=', '=', '=', 'To Henry Skopek de Duba', 'To a Friend', 'To His Bohemian Friends',
    'To All the People of Bohemia', 'To Henry Skopek de Duba', 'To Master Martin, His Disciple', 'To the “Father”', '=', 'To His Friends in Constance', '=', 'To Gallus (Hawlik), Preacher', 'To Master Christian',
    'To His Friends at Constance', 'To the Faithful Bohemians', 'To His Bohemian Friends', 'To the Faithful Bohemians', '=', 'To the University of Prague', 'To Wenzel de Duba and John of Chlum', 'To John of Chlum',
    'To Wenzel de Duba', 'To His Friends in Bohemia'];
  let last = '';
  return L.map((t) => (t === '=' ? last : (last = t)));
})();
BOOKS.push({
  id: 'hus-letters', kind: 'ocr', title: 'The Letters of John Hus', author: 'John Hus', year: 1415, category: 'reformer',
  description: `The eighty-two letters of Hus, from his remonstrances with Archbishop Zbinek and his exile from Prague to the letters from prison at Constance in the weeks before he was burned, July 6, 1415 — to the people of Prague, the faithful Bohemians, his disciple Martin and his steadfast friend John of Chlum. In the translation of Herbert B. Workman and R. Martin Pope (London: Hodder and Stoughton, 1904), without the editors’ narrative and notes. ${SCAN} the 1904 edition, checked against a second copy.`,
  source: 'https://archive.org/details/lettersofjohnhus00husjuoft', ia: 'lettersofjohnhus00husjuoft', witness: ['letterswithintro00husjuoft', 'lettersofhus00husuoft'], confusables: true,
  layout: { anchorNotes: true, sandwich: true, capsHeads: true, headPasses: 2, small: 0.92, smallPitch: 0.9, verse: false,
    heads: ['LETTERS WRITTEN BEFORE THE', 'DEATH OF ARCHBISHOP ZBINEK', 'LETTERS WRITTEN FROM', 'FROM THE DEATH OF ZBINEK', 'TO THE EXILE OF HUS', 'LETTERS WRITTEN DURING THE', 'DURING THE EXILE', 'LETTERS WRITTEN ON THE', 'JOURNEY TO CONSTANCE',
      'IMPRISONMENT AT THE BLACKFRIARS', 'THE FRANCISCAN FRIARY', 'LETTERS WRITTEN'] },
  // "XLIL To JOHN OF CHLUM", "XL VII. To …", "LXVII. MASTER JOHN Hus TO THE “FATHER”": found in order
  anchors: seqAnchors(HUS_LETTERS.map((t, i) => ['^(?:⟦[qvn]⟧)?[IVXLCHlYUnT1][IVXLCHlYUnT1 ]{0,9}\\.?\\s+(?:T[Oo0]|MASTER\\s+JOHN)\\s', `Letter ${roman(i + 1)}. ${t}`, { caps: true }])),
  to: '^(?:⟦[qvn]⟧)?APPENDIX\\b', toAfter: '^(?:⟦[qvn]⟧)?LXXX',
  prep: (t) => smartenQuotes(t).replace(/([A-Za-z]{2}[.,;!?”’)]{0,2})[1-9¹²³⁴⁵⁶⁷⁸⁹](?=[\s.,;:!?”’)\]]|$)/gm, '$1').replace(/(?<=[a-z][.,;”’]{1,2})\s[1-9]\s(?=[A-Z])/g, ' '),
  fix: (b) => {
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    // the editors' narrative (small type) is left out
    let dropped = 0;
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => { if (x.t === 'q') { dropped += textOf(x).length; if (process.env.SHOW_DROPS) console.log(`    [${c.title.slice(0, 12)}] ${x.text.slice(0, 160)}`); return false; } return true; });
    console.log(`  editors' narrative left out: ${dropped} characters`);
    // letters to Hus that the editors print in full (Chlum's, the “Father's”, Wyche's), and what follows them, are left out too
    for (const c of b.chapters) cutAt(c, /^(?:John O[FP] CHLUM|The “FATHER”|MASTER JOHN CARDINALIS) TO (?:MASTER )?JOHN Hus|THE LETTER OF Richard WYCHE|^Part [IVX]+,?—/);
    // the editors' "Letter II" headings, and notes the layout did not set apart
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !(x.t === 'h' && /^Letter\W*[IVXL?]*$/.test(x.text)) && !isRefNote(textOf(x)) && !(typeof x === 'string' && x.length < 500 && /^[1-9]\s+(?!(?:Cor|Pet|Tim|John|Thess|Kings|Sam|Chron)\b)[A-Z“]/.test(x)));
    for (const c of b.chapters) c.blocks = c.blocks.reduce((out, x) => { const p = out[out.length - 1]; if (typeof x === 'string' && /^[a-z]/.test(x) && typeof p === 'string') out[out.length - 1] = /[a-z]-$/.test(p) ? p.slice(0, -1) + x : `${p} ${x}`; else out.push(x); return out; }, []);
    // after the last letter: the editors' account of the end, with Hus's final declaration of July 1, 1415, which is kept
    const last = b.chapters[b.chapters.length - 1];
    const d0 = last.blocks.findIndex((x) => /^I, John Hus, in hope a priest of Jesus Christ/.test(textOf(x)));
    const d1 = last.blocks.findIndex((x, k) => k > d0 && /^Written with my own hand, on the first day of July/.test(textOf(x)));
    if (d0 > 0 && d1 > d0) {
      const decl = last.blocks.slice(d0, d1 + 1);
      cutAt(last, /^Hus replied by writing out/);
      b.chapters.push({ title: 'His Final Declaration (July 1, 1415)', blocks: decl });
    } else console.warn('  ! hus-letters: the final declaration');
    // what is left of the editors' narrative and part titles at the end of some letters
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !/^(Burnt the books, but ne’er knew he|Exile of Hus \(|Part [IVX]+\.—|Truth crushed to earth shall rise again)/.test(textOf(x)));
    replaceAll(b, [[/ at Constance did not at first point to a large attendance\..*$/, ''], [/ Part VI\.—Letters Written from the Franciscan Friary.*$/, ''],
      [/\bJOHN Hus\b/g, 'John Hus'], [/\bMaster JOHN\b/g, 'Master John'], [/\bJohn Hits\b/g, 'John Hus'],
      // note marks left standing between words ("constancy 5 in the truth"), and slips of the scan
      [/(?<=[a-z!?.,;:”’]) [1-9] (?=[A-Za-z])/g, ' '], [/(?<=[”’)])\.0$/, '.'], [/\bA men\.$/, 'Amen.'], [/\bi\/n heaven; J and\b/, 'in heaven; and'], [/\bwar-ld\b/, 'world'], [/“0 Lord\b/g, '“O Lord'], [/\(domi\/nis\)/, '(dominis)'], [/\bofthebishops\b/, 'of the bishops'], [/temptation of the devily or/, 'temptation of the devil) or'], [/\bOlmiitz\b/, 'Olmütz'], [/\bneutralig quoad\b/, 'neutralis quoad']]);
    openQuotes(b);
  },
});

// ───────────── Ulrich Zwingli: selected works (Jackson, 1901; Hinke, 1922) ─────────────
// Three pieces, from two volumes: the Sixty-Seven Articles (1523) in Lawrence A. McLouth's
// translation, from Selected Works of Huldreich Zwingli (ed. S. M. Jackson, Philadelphia, 1901),
// checked against a second copy; and An Account of the Faith (1530) and A Short and Clear Exposition
// of the Christian Faith (1531), from The Latin Works of Huldreich Zwingli, vol. II (ed. W. J. Hinke,
// Philadelphia, 1922; one copy). The editors' introductions and notes are left out.
const ZW_EXPO = [['^P[ER]{2}FACE$', 'Preface'], ['^RE\\w{3,6}NG\\s+GOD\\s+AND\\s+HIS\\s+WORSHIP$', 'Regarding God and His Worship'], ['^REGARDING\\s+CHRIST\\s+THE\\s+LORD$', 'Regarding Christ the Lord'], ['^PURGATORY$', 'Purgatory'],
  ['^THE\\s+PRESENCE\\s+OF\\s+CHRIST', 'The Presence of Christ’s Body'], ['^THE\\s+VIRTUE\\s+OF\\s+THE\\s+SACRAMENTS$', 'The Virtue of the Sacraments'], ['^THE\\s+CHURCH$', 'The Church'], ['^GOVERNMENTS$', 'Governments'],
  ['^REMISSION\\s+OF\\s+SINS$', 'Remission of Sins'], ['^FAITH\\s+AND\\s+WORKS$', 'Faith and Works'], ['^EVERLASTING\\s+LIFE$', 'Everlasting Life'], ['^ON\\s+THE\\s+CATABAPTISTS$', 'On the Catabaptists'],
  ['^HERE\\s+FOLLOWS\\s+SUBSTANTIALLY', 'The Order of Service at Zurich, Berne, Basel and the Other Cities']];
const ZW_PARTS = [
  { id: 'zwingli-67-articles', ia: 'selectedworksofh00zwin', witness: ['huldreichzwingli00jackuoft'], confusables: true,
    layout: { anchorNotes: true, verse: false, heads: ['ZWINGLI SELECTIONS', 'THE FIRST ZURICH DISPUTATION'] },
    anchors: seqAnchors([['^(?:⟦[qvn]⟧)?THE\\s+SIX\\S*SEVEN\\s+ARTICLES', 'The Sixty-Seven Articles (1523)', { drop: 0 }]]),
    to: 'ORDINANCE\\s+AND\\s+NOTICE' },
  { id: 'zwingli-account-of-the-faith', ia: 'latinworkscorres02zwin', witness: [],
    layout: { anchorNotes: true, verse: false, heads: ['The Works of Huldreich Zwingli', 'An Account of the Faith of Zwingli'] },
    from: '^\\[?An\\s+Account\\s+of\\s+the\\s+Faith\\s+of\\s+Huldreich', to: '^(?:III\\.?|Refutation\\s+of\\s+the\\s+Articles\\s+of\\s+Zwingli,?\\s+Presented.*)$',
    anchors: seqAnchors([['^\\[?An\\s+Account\\s+of\\s+the\\s+Faith\\s+of\\s+Huldreich', 'An Account of the Faith, Submitted to the Emperor Charles V (1530)', { drop: 1 }]]) },
  { id: 'zwingli-exposition', ia: 'latinworkscorres02zwin', witness: [],
    layout: { anchorNotes: true, verse: false, heads: ['The Works of Huldreich Zwingli', 'Exposition of the Christian Faith'] },
    from: '^A\\s+Short\\s+and\\s+Clear\\s+Exposition\\s+of\\s+the\\s+Christian\\s+Faith\\s*$', to: '^ADDITIONAL\\s+NOTES',
    anchors: seqAnchors(ZW_EXPO.map(([re, t]) => [re, `A Short and Clear Exposition of the Christian Faith (1531): ${t}`, { drop: 0 }])) },
];
BOOKS.push({
  id: 'zwingli-selected-works', kind: 'custom', title: 'Selected Works', author: 'Ulrich Zwingli', year: 1531, category: 'reformer',
  description: 'Three statements of the Reformed faith by the reformer of Zurich: the Sixty-Seven Articles he defended at the First Zurich Disputation (1523); An Account of the Faith, sent to the Emperor Charles V at the Diet of Augsburg (1530); and A Short and Clear Exposition of the Christian Faith, written for the King of France shortly before his death (1531). The Articles in Lawrence A. McLouth’s translation from Selected Works of Huldreich Zwingli (ed. S. M. Jackson, Philadelphia, 1901); the other two as revised by W. J. Hinke in The Latin Works of Huldreich Zwingli, vol. II (Philadelphia, 1922), without the editors’ introductions and notes. From scans of those editions.',
  source: 'https://archive.org/details/latinworkscorres02zwin',
  make: () => ZW_PARTS.flatMap((part) => {
    console.log(`  — ${part.id}`);
    const b = buildOcr({ ...part, kind: 'ocr', prep: (t) => smartenQuotes(t) });
    finalTidy(b);
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    if (!part.witness.length) editRepair(b);
    dropJunkBlocks(b);
    openQuotes(b);
    return b.chapters;
  }),
  fix: (b) => {
    mapBlocks(b, (x) => (typeof x === 'string' ? finalFix(x) : { ...x, text: finalFix(x.text) }));
    // the topical heads of the Articles ("ABOUT THE POPE.") as headings
    for (const c of b.chapters) c.blocks = c.blocks.map((x) => (typeof x === 'string' && x.length < 60 && (isCaps(x) || /^ABOirr /.test(x)) ? { t: 'h', text: sentenceCase(x.replace(/^ABOirr/, 'ABOUT').replace(/[.,]$/, '')) } : x));
    // the Articles: one paragraph each, numbered in order (the scan runs some together and misreads the numerals: "Xxiii", "Lvh", "Lxaii")
    const arts = b.chapters[0];
    const numRe = /^(?:[IVXLl][IVXLlivxhnua^A]{0,7})\.\s+(?=[A-Z“‘])/;
    arts.blocks = arts.blocks.flatMap((x) => (typeof x === 'string' ? x.split(/\s(?=(?:[IVXL]{1,7}|[IVXL][ivxl]{1,6})\.\s+[A-Z“])/) : [x]));
    let n = 0;
    arts.blocks = arts.blocks.map((x) => (typeof x === 'string' && numRe.test(x) ? x.replace(numRe, () => `${roman(++n)}. `) : x));
    if (n !== 67) console.warn(`  ! zwingli: ${n} articles found, not 67`);
    // Hinke's bracketed chapter numbers, and his notes the layout took for extracts
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !(x.t === 'h' && /^\[Chapter [ivxlIVXL]+\]$/.test(x.text)) && !(x.t === 'q' && /^\W*(?:Augustine|See|Cf\.|Compare)\b/.test(x.text)) && !/^[ft]Zwingli may have been thinking/.test(textOf(x)));
    replaceAll(b, [[/^([IVXL])([ivxl]{1,6})\. /, (m, a, r) => `${a}${r.toUpperCase()}. `], [/^Of ALL the things/, 'Of all the things'], [/^HuLDREicH Zwingli\./, 'Huldreich Zwingli.'],
      [/\b(dilemma|appointed|Irenaeus|John)[ft]\b/g, '$1'], [/ teaches, t is/, ' teaches, is'], [/\bI oh’er a summary/, 'I offer a summary'], [/\bHfe\b/g, 'life'], [/\bis Plis\b/, 'is His'], [/\bexpiation noi intercession/, 'expiation nor intercession'],
      [/\btTiis\b/, 'this'], [/\bwilfuUness\b/, 'wilfulness'], [/\bTnat Christ/, 'That Christ'], [/\bexhauslively\b/, 'exhaustively'], [/\bsufifered\b/g, 'suffered'], [/\bI should Ure to explain/, 'I should like to explain'],
      [/God’if no reward/, 'God if no reward'], [/named aeiaaxi-a, \[removal of debts\]/, 'named σεισάχθεια [removal of debts]'], [/\bXL VIII\b/g, 'XLVIII'], [/\bmagis try\b/, 'magistry'], [/\bun given\b/, 'ungiven'], [/, \/\?\., to furnish/, ', i.e., to furnish'],
      // Hinke's notes run into the text at a page turn
      [/sacrament\*\)/, 'sacrament)'], [/He is invisible\*, so is also subject to no suffering! or sensation/, 'He is invisible, so is also subject to no suffering or sensation'], [/as I think “e\. g\., Irenaeus, see p\. 53, note tabout them/, 'as I think about them'],
      [/roi ovk en V ku tw K6an\*o,/, 'καὶ οὐκέτι εἰμὶ ἐν τῷ κόσμῳ,'], [/glory of “See Irenaeus, “Against Heresies,”.*?in Migne, 1\. c, Christ but for/, 'glory of Christ but for'], [/ I pass “Letter 98, in Migne, Patrologia Latina, XXX, 363f, §9; translated in Schaff, Nicene Fathers, 1st Series, I, 409f\.$/, ' I pass'],
      [/\bofifered\b/g, 'offered']]);
    for (const c of b.chapters) c.blocks = c.blocks.reduce((out, x) => { const p = out[out.length - 1]; if (typeof x === 'string' && /^[a-z]/.test(x) && typeof p === 'string') out[out.length - 1] = /[a-z]-$/.test(p) ? p.slice(0, -1) + x : `${p} ${x}`; else out.push(x); return out; }, []);
  },
});

// ───────────── William Tyndale: The Obedience of a Christian Man (1528) ─────────────
// From The Works of the English Reformers: William Tyndale and John Frith, vol. I (ed. Thomas
// Russell, London, 1831), in modernised spelling; five copies of the same printing are compared.
// Tyndale's marginal glosses, printed beside the text, are left out (the page layout drops words
// outside the text column), as are the editor's notes.
const TYN = [
  ['^(?:⟦[qvn]⟧)?\\W{0,3}TO\\s+THE\\s+READER\\.?$', 'W. T. unto the Reader'],
  ['^(?:⟦[qvn]⟧)?THE\\s+PROLOGUE\\s*$', 'The Prologue unto the Book', { caps: true }],
  ['^(?:⟦[qvn]⟧)?(?:THE\\s+)?OBEDIENCE\\s+OF\\s+ALL\\s+DEGREES', 'The Obedience of All Degrees Proved by God’s Word; and First of Children unto Their Elders', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+OBEDIENCE\\s+OF\\s+WIVES', 'The Obedience of Wives unto Their Husbands', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+OBEDIENCE\\s+OF\\s+SERVANTS', 'The Obedience of Servants unto Their Masters', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+OBEDIENCE\\s+OF\\s+SUBJECTS', 'The Obedience of Subjects unto Kings, Princes, and Rulers', { caps: true }],
  ['^(?:⟦[qvn]⟧)?AGAINST\\s+THE\\s+POPE', 'Against the Pope’s False Power', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+OFFICE\\s+OF\\s+A\\s+FATHER', 'The Office of a Father, and How He Should Rule', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+OFFICE\\s+OF\\s+AN\\s+HUSBAND', 'The Office of an Husband, and How He Ought to Rule', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+OFFICE\\s+OF\\s+A\\s+MASTER', 'The Office of a Master, and How He Ought to Rule', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+DUTY\\s+OF\\s+LANDLORDS', 'The Duty of Landlords', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+DUTY\\s+OF\\s+KINGS', 'The Duty of Kings, and of the Judges and Officers', { caps: true }],
  ['^(?:⟦[qvn]⟧)?ANTICHRIST\\.?$', 'Antichrist', { caps: true }],
  ['^(?:⟦[qvn]⟧)?OF\\s+THE\\s+SACRAMENTS', 'Of the Sacraments', { caps: true }],
  ['^(?:⟦[qvn]⟧)?PENANCE\\.?$', 'Penance; Confession; Contrition; Satisfaction; Absolution; Confirmation; Anoiling', { caps: true }],
  ['^(?:⟦[qvn]⟧)?OF\\s+MIRACLES', 'Of Miracles and Worshipping of Saints', { caps: true }],
  ['^(?:⟦[qvn]⟧)?OF\\s+PRAYER\\.?$', 'Of Prayer', { caps: true }],
  ['^(?:⟦[qvn]⟧)?THE\\s+FOUR\\s+SENSES', 'The Four Senses of the Scripture', { caps: true }],
  ['^(?:⟦[qvn]⟧)?A\\s+COMPENDIOUS\\s+REHEARSAL', 'A Compendious Rehearsal of That Which Goeth Before', { caps: true }],
];
BOOKS.push({
  id: 'tyndale-obedience-of-a-christian-man', kind: 'ocr', title: 'The Obedience of a Christian Man', author: 'William Tyndale', year: 1528, category: 'reformer',
  description: `Tyndale’s defence, written in exile at Antwerp, of the Scriptures in the mother tongue and of the obedience God requires of children, wives, servants and subjects — and his attack on the false power of the pope and prelates, the sacraments of their making and the “four senses” of the schoolmen, for the plain literal sense of Scripture. In the modernised spelling of The Works of the English Reformers: William Tyndale and John Frith, vol. I (London: Religious Tract Society, 1831), without the marginal notes. ${SCAN} that edition (its pages read afresh), checked against four other copies.`,
  source: 'https://archive.org/details/bub_gb_8qoMAAAAIAAJ', ia: 'bub_gb_8qoMAAAAIAAJ', witness: ['bub_gb_8qoMAAAAIAAJ', 'worksenglishref00russgoog', 'worksenglishref01russgoog', 'worksenglishref05russgoog', 'The_Works_of_the_English_Reformers'], confusables: true, majority: true,
  // the Obedience's pages (178–395) are read afresh with Tesseract (reocrPages); archive.org's readings of all five copies are the witnesses
  layout: { reocr: true, pages: [176, 396], anchorNotes: true, verse: false, capsHeads: true, headPasses: 2, marginTol: 0.5, medianColumn: true, heads: ['THE OBEDIENCE OF', 'A CHRISTIAN MAN', 'PREFACE TO', 'THE READER', 'THE PROLOGUE', 'UNTO THE BOOK', 'OBEDIENCE OF A CHRISTIAN MAN'] },
  from: '^(?:⟦[qvn]⟧)?(?:OBEDIENCE\\s+OF\\s+A\\s+CHRISTIAN\\s+MAN,?|\\W{0,3}TO\\s+THE\\s+READER\\.?)$', to: '^(?:⟦[qvn]⟧)?(?:THE\\s+)?PRACTICE\\s+OF\\s+PRELATES', toAfter: 'COMPENDIOUS',
  anchors: seqAnchors(TYN.map(([re, t, o = {}]) => [re, t, o])),
  // the running heads carry the author's name ("166 PREFACE TO [Tyndale.", "Tyndale.] THE READER. 181")
  prep: (t) => smartenQuotes(t.split('\n').filter((l) => !/\[\s*T[yvrt]\w|\bT[yvt][\w.]{2,8}\s*[a-z]?\s*\]|^\W*\d{1,3}\s+(?:PREFACE|THE\s+OBEDIENCE|A\s+CHRISTIAN)|(?:THE\s+READER|A\s+CHRISTIAN\s+MAN)\.?\s+\d{1,3}\W*$|^\W*[T'‘l][yvrt'’]?[\w.'’]{2,9}\s*[a-z]?\s*[\]\)\}\|]|[\[\(\{]\s*[T'‘lU][\w.,'’]{2,10}\s*$/i.test(l)).join('\n')),
  fix: (b) => {
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    // the editor's notes (small type; some quote old documents in their own spelling)
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => x.t !== 'q');
    // running heads and signature marks left inside paragraphs, specks read as letters, and the fresh reading's usual slips
    replaceAll(b, [[/\s*(?:The|THE) OBEDIENCE OF \W*[A-Za-z’']*\.?(?=\s)/g, ''], [/\s*\S*T[yv][a-z’']{2,8}\.\s*\]?\s*THE READER\.?/g, ''], [/\s*\bVOL\.\s+[I1l]{1,2}\.\s*\w{0,2}(?=\s)/g, ''],
      [/ ee eee Oe eee eee ENS/, ''], [/[~©=@£°™]+(?=[a-z])/g, ''], [/\bwhat-~? soever\b/g, 'whatsoever'], [/\[ ?of ?\]/g, '[of]'], [/(\w)\[of\]/g, '$1 [of]'],
      [/\[ I\b/g, 'I'], [/(?<=\s)[\[\]](?=\s)/g, 'I'], [/\bal\]/g, 'all'], [/\b[13]s\b/g, 'is'], [/\b2d\b/g, 'and'], [/\b£0F\b|\bfOr\b/g, 'for'], [/\b8galn\b/g, 'again'], [/\baNd\b/g, 'and'],
      [/\bUNpunished\b/g, 'unpunished'], [/^TuatT\b/, 'That'], [/\bitis\b/g, 'it is'], [/\bforo sign\b/g, 'for a sign'], [/\bGop\b/g, 'God'], [/\be@guivocum\b/g, 'aequivocum'], [/ @ more\b/g, ' a more'],
      [/\bthem4to\b/g, 'them to'], [/‘(?=The (?:literal|chopological|tropological|allegorical|anagogical))/g, ''], [/chrism ‘or\b/g, 'chrism or'], [/\b(\d)Cor\./g, '$1 Cor.'],
      [/\s+(?:\S+\s+)?\S*[\]).]\s*A CHRISTIAN MAN[.,;]*(?=\s|$)/g, ''], [/\s*Vol\. If\. 2A\s*/g, ' '], [/ and that H rT the reasons/, ' and that the reasons'], [/happen to °\. -:\s*/, 'happen to '],
      [/to warn ~ xpacr\. congregation/, 'to warn the congregation'], [/\bC2Sily\b/, 'easily'], [/£0F/g, 'for'], [/\b(al|wil|compel|stil)\](?=[\s,.;:])/g, '$1l'], [/(\w)\](?=[\s,.;:])/g, '$1'], [/^\]F /, 'If '],
      [/\b4(?=Whatsoever)/, ''], [/\bTTropological\b/, 'Tropological'], [/^ANp\b/, 'And'], [/^ConTRARIWISE\b/, 'Contrariwise'], [/^ForasMUCH\b/, 'Forasmuch'], [/this wise understand, - ~~ that/, 'this wise understand, that'],
      // the drop capitals the fresh reading lost or doubled at the head of a chapter
      [/^Race, peace, and increase/, 'Grace, peace, and increase'], [/^Fforasmuch as our holy prelates/, 'Forasmuch as our holy prelates'], [/^Fter that Eve/, 'After that Eve'], [/^Et kings \(if/, 'Let kings (if'],
      [/^Ntichrist shall not/, 'Antichrist shall not'], [/\bintohissheath\b/, 'into his sheath'], [/\bW88 proffered/, 'was proffered'], [/\band\? Cor\./g, 'and 1 Cor.'], [/‘(?=This do in remembrance)/, ''],
      [/\s+([,;:.])/g, '$1'], [/ {2,}/g, ' ']]);
    openQuotes(b);
  },
});

/**
 * Restore passages a transcription lost (a page skipped, a line dropped) from a scan of the same
 * edition. The transcription and the scan's text (rebuilt from its page layout, so that
 * paragraphs are known) are aligned on word five-grams found once in each; where the scan has a
 * run of `min` or more words between two aligned places that the transcription lacks, the run is
 * put in, with its paragraph breaks. The words put in are first checked against the other scans
 * (crossCorrect and ocrRepairWords), and footnote marks are taken out.
 */
function fillGaps(b, { main, others = [], min = 5, layout = {} }) {
  // the transcription's words, with their places
  const A = [];
  b.chapters.forEach((c, ci) => c.blocks.forEach((x, bi) => { for (const m of tx(x).matchAll(/[A-Za-z]+/g)) A.push({ w: m[0].toLowerCase(), ci, bi, s: m.index, e: m.index + m[0].length }); }));
  // the scan's text: footnotes out, broken words joined, lines run together, paragraphs kept
  let scan = layoutText(main, { log: false, ...layout }).split('\n\n').filter((p) => !p.startsWith('⟦n⟧')).map((p) => p.replace(/^⟦[qv]⟧/, '')).join('\n\n');
  scan = scan.replace(/([A-Za-z])[-¬]\n(?=[a-z])/g, '$1').replace(/([^\n])\n(?!\n)/g, '$1 ');
  const S = [...scan.matchAll(/[A-Za-z]+/g)].map((m) => ({ w: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length }));
  const gram = (arr, i) => arr.slice(i, i + 5).map((t) => t.w).join(' ');
  const count = (arr) => { const m = new Map(); for (let i = 0; i + 5 <= arr.length; i++) { const g = gram(arr, i); m.set(g, m.has(g) ? -1 : i); } return m; };
  const ga = count(A), gs = count(S);
  const pairs = [];
  for (const [g, i] of ga) if (i >= 0 && gs.get(g) >= 0) pairs.push([i, gs.get(g)]);
  pairs.sort((x, y) => x[0] - y[0]);
  // longest chain increasing in both (patience sorting)
  const tails = [], prev = new Array(pairs.length), tailIdx = [];
  pairs.forEach(([, j], k) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tails[mid] < j) lo = mid + 1; else hi = mid; }
    tails[lo] = j; tailIdx[lo] = k; prev[k] = lo > 0 ? tailIdx[lo - 1] : -1;
  });
  const chain = [];
  for (let k = tailIdx[tails.length - 1]; k >= 0; k = prev[k]) chain.unshift(pairs[k]);
  const inserts = [];
  for (let k = 0; k + 1 < chain.length; k++) {
    const [i, j] = chain[k], [i2, j2] = chain[k + 1];
    if ((j2 - j) - (i2 - i) < min) continue;
    let p = 0; while (i + 1 + p < i2 && A[i + 1 + p].w === S[j + 1 + p].w) p++;
    let q = 0; while (q < i2 - i - 1 - p && A[i2 - 1 - q].w === S[j2 - 1 - q].w) q++;
    if (p + q !== i2 - i - 1) { console.warn(`  ! gap near "${A.slice(i, i + 8).map((t) => t.w).join(' ')}" not clear; left as it is`); continue; }
    const at = A[i + p], from = S[j + p].e, to = S[j2 - q].s;
    if (A[i + p + 1] && (A[i + p + 1].ci !== at.ci || A[i + p + 1].bi !== at.bi) && !/\n\n/.test(scan.slice(from, to))) { /* the run ends a paragraph of the transcription */ }
    inserts.push({ at, raw: scan.slice(from, to), words: j2 - q - (j + p) - 1 });
  }
  // the words put in, checked against the other scans
  const clean = (r) => smartQuotes(r.replace(/(?<=[A-Za-z.,;:!?)])\s?['*’^]{1,2}(?=[\s,.;:)]|$)/g, '').replace(/\*\^\s?|''\s?/g, '"'));
  const tmp = { chapters: [{ title: 'gaps', blocks: inserts.map((g) => clean(g.raw)) }] };
  const vocab = new Map(modernVocab());
  if (others.length) crossCorrect(tmp, others, vocab, 'gap words cross-check');
  ocrRepairWords(tmp, vocab);
  inserts.forEach((g, k) => { g.text = tmp.chapters[0].blocks[k]; });
  // put them in, last first so that the places stay right
  for (const g of [...inserts].reverse()) {
    const c = b.chapters[g.at.ci], x = c.blocks[g.at.bi], t = tx(x);
    const joined = (t.slice(0, g.at.e) + g.text.replace(/\s+$/, '') + ' ' + t.slice(g.at.e).replace(/^\s+/, '')).replace(/ {2,}/g, ' ');
    const paras = joined.split(/\s*\n\n\s*/).map((s) => s.trim()).filter(Boolean);
    c.blocks.splice(g.at.bi, 1, ...paras.map((s, n) => (n === 0 && typeof x !== 'string' ? { ...x, text: s } : s)));
    console.log(`  restored ${g.words} words in "${c.title}" after “…${t.slice(Math.max(0, g.at.e - 40), g.at.e)}”`);
  }
}

// (copied from build-library-spurgeon-luther.mjs)
// Last-pass fixes for two misreads every scan here makes: "hut" for "but", and an opening
// quotation mark read as "u" (", u What must I do"). Other words are left to the cross-check.
// Also a dropped space after a short word before "a"/"the" ("isa king's son", "tothe horns").
const finalFix = (t) =>
  t.replace(/\bhut\b/g, 'but').replace(/([,:;.!?—] )u (?=[A-Z][a-z])/g, '$1“')
    .replace(/\b(is|as)a\b(?= [a-z’'-])/g, '$1 a').replace(/\btothe\b/g, 'to the');
/** Last clean-ups for every book: specks and signature marks left as paragraphs, a page number
 *  left at the end of a paragraph ("… Acts xvii. 28. 4"), empty headings. */
function finalTidy(b) {
  let n = 0;
  for (const c of b.chapters) c.blocks = c.blocks.filter((x) => {
    const t = textOf(x).trim();
    const drop = (t.replace(/[^A-Za-z]/g, '').length < 4 && !/^(Amen|I am)\b/i.test(t) && !/\d/.test(t)) || /^Vol\.\s+[IVX]+\.\s+\d+\s*[a-z]?$/.test(t) || x.t === 'h' && /^(The|Page|Of|A)\.?$/i.test(t);
    if (drop) n++;
    return !drop;
  });
  replaceAll(b, [[/(?<![ivxlc]\.)(?<=[.!?”’)])\s+\d{1,2}$/g, ''], [/\s+$/g, '']]);
  console.log(`  final tidy: ${n} specks dropped`);
}
// ════════════════════════════════ run ════════════════════════════════
function finalCheck(b) {
  const problems = [];
  for (const c of b.chapters) {
    if (!c.blocks.length) problems.push(`empty chapter "${c.title}"`);
    for (const x of c.blocks) {
      const t = tx(x);
      if (/<\/?[a-z][^>]*>/i.test(t)) problems.push(`markup in "${c.title}": ${t.slice(0, 60)}`);
      if (/\u0000|�/.test(t)) problems.push(`bad character in "${c.title}"`);
      if (/[\^\\|{}<>⟦⟧@]/.test(t)) problems.push(`junk character in "${c.title}": ${t.slice(Math.max(0, t.search(/[\^\\|{}<>⟦⟧@]/) - 40), t.search(/[\^\\|{}<>⟦⟧@]/) + 20)}`);
    }
  }
  if (problems.length) console.warn('  ! ' + problems.slice(0, 12).join('\n  ! ') + (problems.length > 12 ? `\n  ! … ${problems.length - 12} more` : ''));
}
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'ccel') {
    const chs = convertCcel(spec.id, spec.work, spec.flags || [], spec.prep);
    book = { source: `https://www.ccel.org/ccel/${spec.work}.html`, ...spec, chapters: spec.build ? spec.build(chs) : chs };
  } else if (spec.kind === 'custom') {
    book = { ...spec, chapters: spec.make(spec) };
  } else if (spec.kind === 'ocr') {
    if (spec.setup) spec.setup(spec);
    book = buildOcr(spec);
    finalTidy(book);
    if (spec.chunk) book.chapters = chunkLong(book.chapters, spec.chunk);
    mapBlocks(book, (x) => (typeof x === 'string' ? finalFix(x) : { ...x, text: finalFix(x.text) }));
  }
  if (spec.fix && spec.kind !== 'ocr') spec.fix(book);
  finalCheck(book);
  return spec.volumes ? writeVolumes(book, spec.volumes) : [writeBook(book)];
}
const summary = [];
const failed = [];
for (const spec of BOOKS) {
  const ids = [spec.id, ...(spec.volumes || []).map((v, i) => `${spec.id}-${i + 1}`)];
  if (ONLY && !ids.some((id) => ONLY.includes(id))) continue;
  if (!ONLY && spec.skip) continue;
  try { summary.push(...buildOne(spec)); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); }
}
console.log('\nSummary:');
for (const s of summary) console.log(`  ${s.id.padEnd(46)} ${String(s.chapters).padStart(4)} ch ${String(s.words).padStart(8)} words ${s.kb.toFixed(0).padStart(6)} KB`);
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
