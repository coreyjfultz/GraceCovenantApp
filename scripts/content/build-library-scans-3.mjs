#!/usr/bin/env node
/**
 * build-library-scans-3.mjs — Library books by 18th- and 19th-century Reformed writers, from
 * archive.org scans of pre-1928 printings, each checked against a second copy:
 *   plumer-vital-godliness            William S. Plumer, Vital Godliness (New York, 1864)
 *   brown-1-peter-1 … -3              John Brown of Edinburgh, Expository Discourses on the First
 *                                     Epistle of the Apostle Peter (one-volume New York printing
 *                                     of the second Edinburgh edition), in three parts
 *   boston-covenant-of-grace          Thomas Boston, A View of the Covenant of Grace (Whole
 *                                     Works, vol. 8, Aberdeen, 1848)
 *   winslow-work-of-the-holy-spirit   Octavius Winslow, The Inquirer Directed to an Experimental
 *                                     and Practical View of the Work of the Holy Spirit
 *   miller-creeds-and-confessions     Samuel Miller, The Utility and Importance of Creeds and
 *                                     Confessions (Philadelphia, 1839)
 *   miller-ruling-elder               Samuel Miller, An Essay on the Warrant, Nature, and Duties
 *                                     of the Office of the Ruling Elder
 *   duncan-colloquia-peripatetica     John Duncan, Colloquia Peripatetica, ed. W. Knight
 *   brown-haddington-systematic-theology  John Brown of Haddington, A Compendious View of
 *                                     Natural and Revealed Religion
 * (the books actually built are the BOOKS entries below; see each one's comment)
 *
 *   node scripts/content/build-library-scans-3.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>      where the downloaded OCR texts are kept (default .cache/raw-scans-3). Missing
 *                 files are downloaded there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *
 * Each book is archive.org OCR, rebuilt from the page layout (_djvu.xml: running heads, page
 * numbers and footnotes dropped by their position and type size) and converted with
 * text-to-library.mjs --ocr. A second scan (`witness`) is aligned word by word: a word that is
 * not a dictionary word in the first scan is replaced by the second scan's reading when that one
 * is; common real-word misreadings (he/be, hut/but) are taken from the second scan where it
 * agrees on the words around them; and a run of words the two scans read differently is taken
 * from the second scan when only its reading is made of dictionary words. With two or more
 * other copies, a word every other copy reads otherwise in the same place is taken from them.
 *
 * The OCR, vocabulary, layout and Tesseract re-OCR helpers are copied from
 * build-library-spurgeon-luther.mjs (itself copied from build-library-scans-2.mjs); those
 * scripts are not changed. Additions in this copy are marked "(added here)".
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
function takeOpt(name, hasValue = true) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = hasValue ? argv[i + 1] : true;
  argv.splice(i, hasValue ? 2 : 1);
  return v;
}
const ONLY = takeOpt('--only')?.split(',') || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-scans-3'));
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
const iaSrc = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);
const gutSrc = (n) => rawPath(`gut/pg${n}.txt`, `https://gutenberg.pglaf.org/cache/epub/${n}/pg${n}.txt`);

// ───────────────────────────── shared helpers ─────────────────────────────
const textOf = (x) => (typeof x === 'string' ? x : x.text);
const bookChars = (b) => b.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + textOf(x).length, 0), 0);
function mapBlocks(b, fn) {
  for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => { const r = fn(x, c); return r == null ? [] : r; });
}
// Last-pass fixes for two misreads every scan here makes: "hut" for "but", and an opening
// quotation mark read as "u" (", u What must I do"). Other words are left to the cross-check.
// Also a dropped space after a short word before "a"/"the" ("isa king's son", "tothe horns").
const finalFix = (t) =>
  t.replace(/\bhut\b/g, 'but').replace(/([,:;.!?—] )u (?=[A-Z][a-z])/g, '$1“')
    .replace(/\b(is|as)a\b(?= [a-z’'-])/g, '$1 a').replace(/\btothe\b/g, 'to the');
function writeBook(book) {
  mapBlocks(book, (x) => (typeof x === 'string' ? finalFix(x) : { ...x, text: finalFix(x.text) }));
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
    const L = ls[Math.min(1, ls.length - 1)], R = rs[Math.min(1, rs.length - 1)];
    // specks and marks in the margins: words outside the text column
    lines = lines.map((x) => {
      if (x.noPos) return x;
      const ws = x.words.filter((w) => w.l > L - H * 1.5 && w.r < R + H * 1.5);
      if (ws.length === x.words.length) return x;
      if (!ws.length) return null;
      return { ...x, words: ws, text: ws.map((w) => w.w).join(' '), l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), n: ws.length };
    }).filter(Boolean);
    if (!lines.length) continue;
    // running head: the first line, if it is short and carries a page number or recurs (left to dropRunningHeads otherwise)
    const head = lines[0];
    const headNorms = (opts.heads || []).map(normHead);
    const nHead = lines.length; // (added here) to tell whether a running head was dropped
    const core = normHead(head.text.replace(/^\S{1,4}\s+|\s+\S{1,4}$/g, ''));
    if (headNorms.length && core.length >= 5 && lines.length > 3 && (/[a-z]{2}/.test(head.text) || /\d/.test(head.text) || opts.capsHeads) && headNorms.some((h) => Math.abs(h.length - core.length) <= 4 && editDistance(h, core) <= Math.max(2, Math.floor(h.length / 5)))) lines = lines.slice(1);
    else if (head && (head.r - head.l) < (R - L) * 0.85 && /^\W{0,3}[\dIVXLCivxlc]{1,5}\b|\b[\dIVXLCivxlc]{1,5}\W{0,3}$|^\W*\d+\W*$/.test(head.text.trim()) && !/\b(CHAP|PART|LETTER|SECT|BOOK|SERMON|LECT|PSALM|PSA|VOL)|CHA\s?PTER|PTER\b/i.test(head.text) && lines.length > 3 && !(opts.keepScraps && !/\d/.test(head.text) && knownShare(head.text) >= 0.75) && !(!/\d/.test(head.text) && head.n >= 5 && knownShare(head.text) >= 0.75)) lines = lines.slice(1); // (added here: a line of verse, or a line of text beginning “I …”, is not a page number)
    // (added here) opts.capsHead: a first line in capitals well above the text, not a heading
    // (opts.keepHead), is a running head even when its page number is misread ("OF THE PAIJTY-
    // CONTRACTOll ON IIEAVEn's HW^. 3R7")
    if (opts.capsHead && lines.length > 3 && lines.length === nHead) {
      const h0 = lines[0], L0 = h0.text.replace(/[^A-Za-z]/g, '');
      if (L0.length >= 6 && h0.text.length < 90 && h0.text.replace(/[^A-Z]/g, '').length / L0.length >= 0.7 && !(opts.keepHead && opts.keepHead.test(h0.text.trim())) && lines[1].t - h0.t > (lines[2].t - lines[1].t) * 1.15) lines = lines.slice(1);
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
    const small = small0.map((v, i) => v || (i > 0 && small0[i - 1] && (i + 1 >= lines.length || small0[i + 1]) && lines[i].h < H * 1.05));
    let k = lines.length;
    while (k > 0 && small[k - 1]) k--;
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
    if (notes.length && (opts.noNotes || k === 0 && !runsOn || notes.every((x) => x.n < 4) || nextTopSmall && !markRe.test(notes[0].text) && !runsOn || opts.notesNeedMark && !runsOn && !/^\s*[*†‡§¶]/.test(notes[0].text))) notes = []; // (notesNeedMark added here: small type at the foot without a mark is verse)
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
const BOOKS = [];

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


/** (added here) Italic letters the fresh OCR misreads (“¢hex” then, “xatzonal” national,
 *  “zumbers” numbers): try n for x and z, i for z, t for ¢; take a common word. */
function italicLetters(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  const SUB = { x: ['n', 'x'], z: ['i', 'n', 'z'], '¢': ['t'], '&': ['h'] };
  let n = 0;
  replaceAll(b, [[/[A-Za-z¢&]*[xz¢][A-Za-z¢&]*/g, (w) => {
    if (cnt(w) >= 2 || !/[a-z]/.test(w)) return w;
    let outs = [''];
    for (const ch of w) outs = outs.flatMap((o) => (SUB[ch] || [ch]).map((c) => o + c)).slice(0, 200);
    const best = outs.filter((o) => o !== w && cnt(o) >= 5).sort((a, c) => cnt(c) - cnt(a));
    if (!best.length) return w;
    n++;
    return best[0];
  }]]);
  console.log(`  italic letters (x, z, ¢) mended: ${n}`);
}

/** (added here) A speck read as a full stop between two words of one sentence ("such as
 *  shall. not distract"): a full stop between lower-case words, not after an abbreviation. */
function strayPeriods(b) {
  let n = 0;
  replaceAll(b, [[/\b([a-z]{1,15})\. (?=[a-z]{2,})/g, (m, w) => (/^(etc|viz|ver|vers|chap|ch|cf|ibid|vol|pp?|no|st|ed|i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii|xiii|xiv|xv|xvi|xvii|xviii|xix|xx|e|g)$/.test(w) ? m : (n++, `${w} `))]]);
  console.log(`  stray full stops dropped: ${n}`);
}
/** (added here) A paragraph that a page break cut inside a word ("our public suppli-" /
 *  "cations"): join the two parts. */
function joinHyphenBreaks(b) {
  let n = 0;
  for (const c of b.chapters) for (let i = 0; i + 1 < c.blocks.length; i++) {
    const a = c.blocks[i], z = c.blocks[i + 1];
    if (typeof a === 'string' && typeof z === 'string' && /[a-z]-$/.test(a) && /^[a-z]/.test(z)) { c.blocks.splice(i, 2, a.slice(0, -1) + z); n++; i--; }
  }
  console.log(`  words joined across a page break: ${n}`);
}
const loneIText = (t) => t.replace(/(^|[ \t“‘(—])[|\[\]](?=[ \t]+[a-z])/gm, '$1I').replace(/(^|[ \t“‘(—,;])1(?=[ \t]+(?:am|have|had|was|do|did|will|would|can|cannot|could|shall|should|know|knew|think|thought|feel|felt|believe|believed|say|said|see|saw|must|may|might|hope|trust|remember|took|went|came|heard|love|pray|prayed|asked|suppose)\b)/gm, '$1I');
/** (added here) “I” read as “[”, “]”, “|”, “1”, “J” or “T” before a word. */
function fixLoneI(b) {
  let n = 0;
  const VERB = 'am|have|had|was|do|did|will|would|can|cannot|could|shall|should|know|knew|think|thought|feel|felt|believe|believed|say|said|see|saw|must|may|might|hope|trust|fear|wish|remember|find|found|took|take|took|went|go|came|come|met|heard|hear|love|bless|thank|pray|ask|tell|told|suppose|preach|rather|only|never|always|also|then|now|own|myself|cried|called|beg|mean|confess|feel|seek|sought|desire|delight|rejoice|sat|stood|reply|replied';
  replaceAll(b, [
    [/(^|[\s“‘(—])[\[\]|1](?=\s+[a-z])/g, (m, a) => { n++; return a + 'I'; }],
    [new RegExp(`(^|[\\s“‘(—])[JT](?=\\s+(?:${VERB})\\b)`, 'g'), (m, a) => { n++; return a + 'I'; }],
    [/(^|[\s“‘(—])(?:IJ|Ij|lJ)(?=\s+[a-z])/g, (m, a) => { n++; return a + 'I'; }],
    [/(^|[\s“‘(—])\[(?=[a-z]{2,})/g, (m, a) => { n++; return a + 'I'; }],
  ]);
  console.log(`  "I" mended: ${n}`);
}

// ═════════════════════════════ the books of this script ═════════════════════════════

/** (added here) A Roman numeral as these scans read it: I as l, L, 1 or |; V as Y; II as n or U;
 *  III as in. Returns a regex source. */
function romanAny(n) {
  return roman(n).replace(/III|II|I|V|X/g, (m) => ({ III: '(?:III|[IlL1|]{3}|in|ni|[IlL1]n|n[IlL1]|IN)', II: '(?:II|[IlL1|]{2}|n|U|H|IL)', I: '[IlL1|!]', V: '[VY]', X: '[XK]' })[m]);
}
/** (added here) Chapters headed "CHAPTER I." with the title below; list = [title, …] in order. */
const chapterList = (list, { word = 'CHAP[A-Z]*', after, start = 1, prefix = 'Chapter' } = {}) => list.map((t, i) => ({ find: '', re: `^${word}[.,]?\\s*${romanAny(i + start)}[.,]?\\s*$`, title: prefix ? `${prefix} ${roman(i + start)}. ${t}` : t, mixed: true, after: i === 0 ? after : undefined }));
/** (added here) Drop a chapter's first blocks that repeat its printed title (in capitals). */
function dropTitleLines(b) {
  let n = 0;
  for (const c of b.chapters) {
    const own = normHead(c.title.replace(/^(Chapter|Discourse|Part|Book)\s+[IVXLC]+\.\s*/, ''));
    let acc = '';
    while (c.blocks.length > 1) {
      const t = textOf(c.blocks[0]);
      const h = normHead(t);
      if (t.length > 160 || c.blocks[0].t === 'sig') break;
      const a = acc + h;
      if (h && (own.startsWith(a) || a.length >= 4 && editDistance(own.slice(0, a.length), a) <= Math.max(1, Math.floor(a.length / 6)))) { acc = a; c.blocks.shift(); n++; continue; }
      break;
    }
  }
  console.log(`  title lines dropped: ${n}`);
}
/** (added here) "G" read as "Gr" or "G-" ("Grod", "G-enuine"): take the reading that is a word. */
function grForG(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  let n = 0;
  replaceAll(b, [[/\bG(?:r|l|-|r-)([a-z]{2,})\b/g, (m, r) => { if (!m.includes('-') && cnt(m) >= 2 || cnt('g' + r) < 3) return m; n++; return 'G' + r; }]]);
  console.log(`  "Gr" for "G" mended: ${n}`);
}
/** (added here) "p" read as "i3", "l3", "j)", "x)", "])" ("i3lunges", "j)owerless", "disci])les"),
 *  and "m" as "r)i" ("fror)i"): take the reading that is a common word. */
function pForMarks(b) {
  const V = modernVocab();
  const cnt = (w) => V.get(w.toLowerCase()) || 0;
  let n = 0;
  replaceAll(b, [[/[A-Za-z]*(?:[ilj\]x][3)]|\]\)|r\)i)[A-Za-z]*/g, (w) => {
    for (const r of [w.replace(/r\)i/g, 'm').replace(/[ilj\]x][3)]|\]\)/g, 'p'), w.replace(/[ilj\]x]\)|\]\)/g, 'p').replace(/[il]3/g, 'b')]) if (cnt(r) >= 3) { n++; return r; }
    return w;
  }]]);
  console.log(`  "p" read as "i3", "j)" &c. mended: ${n}`);
}
/** (added here) A line misread as verse after a paragraph cut inside a word ("wise and calcu-" /
 *  "lates. It thinks soberly, and"): join it to the paragraph. */
function joinVerseBreaks(b) {
  let n = 0;
  for (const c of b.chapters) for (let i = 0; i + 1 < c.blocks.length; i++) {
    const a = c.blocks[i], z = c.blocks[i + 1];
    if (typeof a === 'string' && z.t === 'v' && /[a-z]-$/.test(a) && /^[a-z]/.test(z.text)) { c.blocks.splice(i, 2, a.slice(0, -1) + z.text); n++; i--; }
  }
  if (n) console.log(`  lines misread as verse joined: ${n}`);
}
/** (added here) The end of a Scripture reference carried to a line of its own ("Phil," / "iii. 7."):
 *  text-to-library.mjs would drop it as a page number, so it is joined to the line above (the
 *  page numbers themselves are gone already, with the page layout). */
function joinRefLines(text) {
  const lines = text.split('\n');
  const out = [];
  for (const l of lines) {
    const t = l.trim();
    const prev = out[out.length - 1];
    if (prev && prev.trim() && /\d/.test(t) && /^[\divxlcIVXLC*.,;:'’ -]{1,12}$/.test(t)) { out[out.length - 1] = prev.replace(/\s*$/, ' ') + t; continue; }
    out.push(l);
  }
  return out.join('\n');
}
/** (added here) Headings set in sentence case by text-to-library.mjs: a Roman numeral at the start
 *  in capitals ("Iii. Of the party" → "III. Of the party"), with its common misreadings. */
function headNumerals(b) {
  const fixRn = (r) => ({ It: 'II', Ii: 'II', Iii: 'III', Y: 'V', 'I Y': 'IV', lY: 'IV', Iy: 'IV', Yi: 'VI', Yii: 'VII', Vi: 'VI', Vii: 'VII', Viii: 'VIII', Iv: 'IV', Ix: 'IX', Xi: 'XI', Xii: 'XII', Ll: 'II', Il: 'II', II: 'II', IV: 'IV', I: 'I', V: 'V' })[r] || r.toUpperCase();
  mapBlocks(b, (x) => (x.t === 'h' ? { ...x, text: x.text.replace(/^(I Y|[IiVvXxlLY]{1,4}|It)[.,](?=\s)/, (m, r) => `${fixRn(r)}.`) } : x));
}
/** (added here) A short paragraph in capitals is a sub-heading ("III. CIimST THE PROPHET OF THE
 *  COVENANT."): make it one, in sentence case. */
function capsToHead(b) {
  let n = 0;
  const sentence = (t) => t.toLowerCase().replace(/^([ivxl]+)\.(?=\s)/, (m, r) => r.toUpperCase() + '.').replace(/(^|[.]\s+)([a-z])/, (m, a, c) => a + c.toUpperCase()).replace(/\b(christ|god|jesus|lord|adam|abraham|david|heaven|spirit|christ’s|god’s|heaven’s)\b/g, (w) => w[0].toUpperCase() + w.slice(1));
  mapBlocks(b, (x) => {
    if (typeof x !== 'string' || x.length > 100) return x;
    const L = x.replace(/[^A-Za-z]/g, '');
    if (L.length < 8 || x.replace(/[^A-Z]/g, '').length / L.length < 0.75) return x;
    n++;
    return { t: 'h', text: sentence(x) };
  });
  console.log(`  capital lines made sub-headings: ${n}`);
}
/** (added here) Printer's signature lines at the foot of a page ("Vital Godliness. 12", misread
 *  "vital Qodllnees. 2"), given the first word of the title: a layout lineFix. */
const signatureLine = (word) => {
  const re = new RegExp(`^\\s*(?:\\S{1,3}\\s+){0,2}${word}\\S{0,2}\\s+\\S{5,14}\\s*\\S{0,4}\\s*$`);
  return (l) => (re.test(l) ? '' : l);
};
/** (added here) "y" read as "}^", "}-", "}\"" ("man}^", "b}\"", "gratif}- ing"). */
/** (added here) Double quotation marks read as two single ones or with a caret ('' '^ ^'), and a
 *  capital O read as a nought ("0 taste and see"). */
const quoteMarks = (l) => l.replace(/''|'\^|\^'|"\^|\^"/g, '"').replace(/(?<=[.,;:!?a-z])\^(?=\s|$)/g, '"').replace(/(^|[\s"“‘'])0(?=\s+[a-z])/g, '$1O');
const braceY = (l) => l.replace(/([a-z])\}[\^"”]/g, '$1y').replace(/([a-z])\}(?=[-\s,.;:!?]|$)/g, '$1y');

// ───────────── William S. Plumer: Vital Godliness (1864) ─────────────
const PLUMER_VG = ['General Remarks on Religious Experience', 'Early Religious Impressions', 'Early Religious Impressions, Continued—Religious Inquiry', 'Further Strivings of the Spirit', 'A Sense of Wretchedness', 'Conviction—Conversion', 'Cases of Religious Distress', 'Spiritual Darkness', 'Backsliding', 'Faith', 'Repentance', 'Humility', 'The Fear of God', 'Hope', 'Love to God', 'Love to Christ', 'Love to Our Neighbor', 'Love to the Brethren', 'Peace', 'Courage', 'Contentment', 'Patience', 'Joy', 'Zeal', 'Concluding Observations'];
const PLUMER_VG_HEADS = ['Vital Godliness', 'Religious Experience', 'Early Religious Impressions', 'Religious Inquiry', 'Strivings of the Spirit', 'Sense of Wretchedness', 'Conviction', 'Conversion', 'Religious Distress', 'Spiritual Darkness', 'Backsliding', 'Faith', 'Repentance', 'Humility', 'The Fear of God', 'Hope', 'Love to God', 'Love to Christ', 'Love to our Neighbor', 'Love to the Brethren', 'Peace', 'Courage', 'Contentment', 'Patience', 'Joy', 'Zeal', 'Concluding Observations', 'Cases of Religious Distress', 'Further Strivings of the Spirit', 'A Sense of Wretchedness'];
BOOKS.push({
  id: 'plumer-vital-godliness', kind: 'ocr', title: 'Vital Godliness: A Treatise on Experimental and Practical Piety', author: 'William S. Plumer', year: 1864, category: 'devotional',
  description: `Plumer traces the work of grace in the soul—early impressions and the strivings of the Spirit, conviction and conversion, cases of religious distress, spiritual darkness and backsliding—and then the graces of the Christian life one by one: faith, repentance, humility, the fear of God, hope, love, peace, courage, contentment, patience, joy and zeal, with a wealth of Scripture and of sayings from the old divines. ${SCAN} the 1864 New York edition, checked against a second copy.`,
  source: 'https://archive.org/details/vitalgodlinesstrws00plum', ia: 'vitalgodlinesstrws00plum', witness: ['vitalgodlinesstr00plum', 'vitalgodlinesstr01plum', 'vitalgodlinessa00plumgoog'], confusables: true, majority: true,
  layout: { heads: PLUMER_VG_HEADS, lineFix: (l) => quoteMarks(braceY(signatureLine('(?:[VvY][A-Za-z!]{1,4})(?=\\S{0,2}\\s+[GQOCa])')(l))) },
  notes: noteBlock,
  to: '^GEN[A-Z]+\\s+INDEX',
  prep: (t) => smartenQuotes(joinRefLines(dropTitleHeads(dropRunningHeads(t), PLUMER_VG_HEADS))),
  chapters: chapterList(PLUMER_VG, { after: '[Aa]lphabetical\\s+index' }),
  fix: (b) => {
    dropTitleLines(b);
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    fixLoneI(b);
    grForG(b);
    pForMarks(b);
    liForH(b);
    splitRunTogether(b);
    dropJunkBlocks(b);
    openQuotes(b);
    joinHyphenBreaks(b);
    joinVerseBreaks(b);
    replaceAll(b, [[/\bEev\.(?= |$)/g, 'Rev.'], [/^“K \]jaTtij-lam is also common\./, 'A party-love is also common.'], [/\bin doing Msy /, 'in doing his. '], [/\bwise and calculates\. It thinks soberly, and$/, 'wise and calculates. It thinks soberly, and'], [/\bcourage Sind fortitude\b/, 'courage and fortitude'], [/“Add to faith virtue J So\b/, '“Add to faith virtue.” So'], [/\bnor in consult$/, 'nor inconsult'], [/\bheaven, Ming their hearts\b/, 'heaven, filling their hearts'], [/\bfore- Warn\b/, 'forewarn'], [/(?<=[a-z])\/’/g, '.”'], [/\btrutly\.c /, 'truth. '], [/\bAbraham and” Isaac\b/, 'Abraham and Isaac'], [/\bspring-he-ad\b/, 'spring-head'], [/\bin dis\. tinct\b/, 'indistinct'], [/\bphy\. sicians\b/, 'physicians'],
      [/\bknov\/s\b/, 'knows'], [/\bnecessarj\./, 'necessary.'], [/\bunpardona\)le\b/, 'unpardonable'], [/\btlirongli\b/, 'through'], [/\bslightirg\b/, 'slighting'], [/“thoughts burawithin him\./, '“thoughts burn within him.”'], [/\bthi:-t I might\b/, 'that I might'], [/\bfit” “uth with arguments/, 'fill my mouth with arguments'],
      [/\bhigh tho”Hghts\b/, 'high thoughts'], [/\bNor mandy\b/, 'Normandy'], [/\bho2oed\b/, 'hoped'], [/\brf ever\b/, 'If ever'], [/\backnowledo:e\b/, 'acknowledge'], [/\bs\[;reatly\b/, 'greatly'], [/\bIcnows\b/, 'knows'], [/\bliigli\b/, 'high'], [/\bPa- HOPE\. air tience\b/, 'Patience'], [/\bAvheii\b/, 'when'], [/\bPaul m\.eans\b/, 'Paul means'],
      [/\bslioulcl\b/, 'should'], [/\bverse 11\b/, 'verse 11'], [/” erse 11\./, '” Verse 11.'], [/\bCJwist’s\b/, 'Christ’s'], [/\bJohnl5:12\b/, 'John 15:12'], [/\bword jeace\b/, 'word peace'], [/\bMnderances\b/, 'hinderances'], [/\bcalcu- lates\b/, 'calculates'], [/\bhave the nme fool-hardy\b/, 'have the name fool-hardy'], [/\bconflict fa”l\./, 'conflict fail.'],
      [/\bexpresslj” /, 'expressly '], [/\bMarquis of Yico\b/, 'Marquis of Vico'], [/\bWinchester, Ya\./, 'Winchester, Va.'], [/\boiile of\b/, 'one of'], [/\bmercifullyy\b/, 'mercifully'], [/\bwas amazimz;\. Le”:ions\b/, 'was amazing. Legions'], [/\bAfilictions\b/, 'Afflictions'], [/\bpoweiiul allections\b/, 'powerful affections'], [/\bIsa\. Gl: 10\b/, 'Isa. 61: 10'],
      [/\bdefendcst\b/, 'defendest'], [/\bfit’st coui’se\b/, 'fit’st course'], [/\bSands f oiin the\b/, 'Sands from the'], [/\bYattel’s\b/, 'Vattel’s'], [/\bhe en unduly\b/, 'been unduly'], [/^Yi\. Time and Eternity\./, 'VI. Time and Eternity.'], [/\bOlerkenwell\b/, 'Clerkenwell'], [/\bhui-ricane\b/, 'hurricane'], [/\bStartHng\b/, 'Startling'], [/\bwTought\b/, 'wrought'],
      [/\bsuficieut\b/, 'sufficient'], [/\befcacy\b/, 'efficacy'], [/\bofcious\b/, 'officious'], [/\bsouFs\b/, 'soul’s'], [/\bweaiy\b/, 'weary'], [/\bGrircl\b/, 'Gird'], [/^Jl must pronounce\b/, 'I must pronounce'], [/\bDiscourse\b(?=x)/, ''],
      [/^Now UNTO THE King ETERNAL, IMMORTAL, INVISIBLE, THE ONLY AVISE GoD, BE HONOR AND GLORY FOR EVER AND EVER\. AmEN\.$/, 'Now unto the King eternal, immortal, invisible, the only wise God, be honor and glory for ever and ever. Amen.'], [/(^|[\s“‘(])0(?=\s+[A-Za-z])/g, '$1O'], [/\bso \{\]that\b/, 'so that']]);
  },
});

// ───────────── Thomas Boston: A View of the Covenant of Grace (1734), Whole Works vol. 8 (1848) ─────────────
// The volume also holds Human Nature in its Fourfold State (already in the library): only the
// View is taken (pages 380 to the end of the scan). Six "Heads"; the long third and fourth are
// cut where Boston begins a new part of them.
const BOSTON_COV_HEADS = ['View of the Covenant of Grace', 'The Introduction and General Scheme', 'The Parties in the Covenant of Grace', 'The Making of the Covenant of Grace', 'Christ the Kinsman-Redeemer in the Covenant', 'Christ the Surety of the Covenant', 'Christ the Priest of the Covenant', 'Inferences from the Second Head', 'The Parts of the Covenant of Grace', 'The Conditionary Part of the Covenant', 'The Promissory Part of the Covenant', 'The Administration of the Covenant of Grace', 'Christ the Administrator of the Covenant', 'Christ the Trustee of the Covenant', 'Christ the Testator of the Covenant', 'Christ the Prophet of the Covenant', 'Christ the King of the Covenant', 'Christ the Intercessor of the Covenant', 'The Trial of a Saving Personal Inbeing', 'In the Covenant of Grace', 'The Instating of Sinners in the Covenant of Grace', 'Instating Sinners in the Covenant of Grace', 'The Faith of the Gospel', 'The Faith of Our Right to Christ', 'The Faith of Particular Trust for Salvation', 'The Faith of Christ’s Sufficiency', 'The Faith of the Gospel-Offer', 'A Faith of the Law', 'Inferences from the Conditionary Part', 'Holiness of Nature', 'Righteousness of Life', 'Satisfaction for Sin', 'The Promise of Eternal Life', 'Sinners of Mankind the Objects', 'The Ends of the Administration', 'The Nature of the Administration'];
BOOKS.push({
  id: 'boston-covenant-of-grace', kind: 'ocr', title: 'A View of the Covenant of Grace', author: 'Thomas Boston', year: 1734, category: 'theology',
  description: `Boston's posthumous treatise on the covenant of grace as made with Christ, the last Adam, for his elect seed: the parties to it, its making, its conditionary and promissory parts, Christ's administration of it as trustee, testator, prophet, king and intercessor, the marks of a saving personal interest in it, and the way sinners are brought into it by faith. From a scan of Boston's Whole Works, vol. 8 (Aberdeen, 1848), checked against a second copy.`,
  source: 'https://archive.org/details/wholeworksoflate08bost', ia: 'wholeworksoflate08bost', witness: ['wholeworkslater08bostgoog'], confusables: true,
  layout: { pages: [380, 607], verse: false, heads: BOSTON_COV_HEADS, capsHead: true, keepHead: /^(A\s+VIEW|HEAD|THE\s+COVENANT)/, lineFix: (l) => quoteMarks(/^\s*VOL\.?\s+[VYI]{2,5}\.?\s+\S{1,3}(\s+\S{1,2})?\s*$/.test(l) ? '' : l) },
  from: '^THE\\s+COVENANT\\s+OF\\s+GRACE\\.?$',
  prep: (t) => smartenQuotes(joinRefLines(t)),
  chapters: anchors([
    ['^THE\\s+COVENANT\\s+OF\\s+GRACE\\.?$', 'Introduction'],
    ['^HEAD\\s+[IlL1]\\.$', 'Head I. The Parties in the Covenant of Grace'],
    [`^HEAD\\s+${romanAny(2)}\\.$`, 'Head II. The Making of the Covenant of Grace'],
    [`^HEAD\\s+${romanAny(3)}\\.$`, 'Head III. The Parts of the Covenant of Grace: The Conditionary Part'],
    ['^The\\s+second\\s+part\\s+of\\s+the\\s+covenant,\\s+namely', 'Head III, continued. The Promissory Part of the Covenant'],
    ['^OF\\s+THE\\s+PROMISE\\s+OF\\s+ETERNAL\\s+LIFE\\s+TO', 'Head III, continued. The Promise of Eternal Life to the Elect, in Three Periods'],
    [`^HEAD\\s+${romanAny(4)}\\.$`, 'Head IV. The Administration of the Covenant of Grace'],
    ['^[IVYl1]+\\.?\\s+THE\\s+NATURE\\s+OF\\s+THE\\s+AD', 'Head IV, continued. The Nature of the Administration of the Covenant'],
    [`^HEAD\\s+${romanAny(5)}\\.$`, 'Head V. The Trial of a Saving Personal Inbeing in the Covenant of Grace'],
    [`^HEAD\\s+${romanAny(6)}\\.$`, 'Head VI. The Way of Instating Sinners Personally and Savingly in the Covenant of Grace'],
  ]),
  fix: (b) => {
    dropTitleLines(b);
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    fixRomanRefs(b);
    fixLoneI(b);
    grForG(b);
    pForMarks(b);
    liForH(b);
    italicZ(b);
    splitRunTogether(b);
    dropJunkBlocks(b);
    openQuotes(b);
    joinHyphenBreaks(b);
    joinVerseBreaks(b);
    replaceAll(b, [[/\s*\bVol\.\s+V[IiLl1]{2,3}\.\s+\d\s?[a-zA-Z]{1,2}\b/g, '']]);
    capsToHead(b);
    headNumerals(b);
    const W = { Yer: 'Ver', hira: 'him', tliera: 'them', liira: 'him', liini: 'him', Rora: 'Rom', llora: 'Rom', lloni: 'Rom', Ron: 'Rom', Chiist: 'Christ', Avithal: 'withal', avIio: 'who', betAvixt: 'betwixt', WJierefore: 'Wherefore', Lasthj: 'Lastly', Secondlu: 'Secondly', Tira: 'Tim', Ezok: 'Ezek', xxwi: 'xxxvi', Ileb: 'Heb', Fph: 'Eph', Psalin: 'Psalm', terras: 'terms', np: 'up', raorsel: 'morsel', Thesewere: 'These were', otBfee: 'office', filty: 'filthy', covenat: 'covenant', represenliug: 'representing', niankiacl: 'mankind', recokened: 'reckoned', Kinsmanredeemer: 'kinsman-redeemer', partycontractor: 'party-contractor', Scripturereckoning: 'Scripture-reckoning', suflferiugs: 'sufferings', sulferings: 'sufferings', covenenant: 'covenant', uponVhich: 'upon which', righteusness: 'righteousness', pica: 'plea', whellier: 'whether', particulary: 'particularly', boldnesss: 'boldness', evideiicelh: 'evidenceth', subequent: 'subsequent', Hatino: 'Having', signifition: 'signification', Befoiie: 'Before', incence: 'incense', sufiered: 'suffered', eflfect: 'effect', Christhaving: 'Christ having', snnctification: 'sanctification', assirailiation: 'assimilation', coramnnion: 'communion', Frosi: 'From', peomise: 'promise', aase: 'case', darnness: 'darkness', totering: 'tottering', faast: 'feast', aflford: 'afford', kingdam: 'kingdom', Jast: 'last', bruse: 'bruise', CIimST: 'Christ', oifer: 'offer', henious: 'heinous', deniousiration: 'demonstration', testtfy: 'testify', jlan: 'plan', CHEIST: 'Christ', accomplised: 'accomplished', betrothc: 'betroth', bthhj: '5thly', Adara: 'Adam', Cerlainly: 'Certainly', Scipture: 'Scripture', natuturally: 'naturally', oflTer: 'offer', Aksw: 'Answ', contradistiuguisheth: 'contradistinguisheth', liatli: 'hath', alleuarly: 'allenarly', xsvi: 'xxvi', uot: 'not', autytipe: 'antitype', pepetuity: 'perpetuity', JIAx: 'Man', purposeing: 'purposing', paraphase: 'paraphrase', woi: 'woi' };
    replaceAll(b, [[/\b[A-Za-z]+\b/g, (w) => (Object.hasOwn(W, w) ? W[w] : w)],
      [/\bLastli\//g, 'Lastly'], [/\bLtstlt\//g, 'Lastly'], [/\bI\)rimarily\b/g, 'primarily'], [/\bpi-elirainary\b/g, 'preliminary'], [/\bcae tl\.e\b/g, 'case the'], [/\bth\.it\b/g, 'that'], [/\bv\/ithout\b/g, 'without'], [/\bs\?iid\b/g, 'said'], [/\boff\*ections\b/g, 'affections'], [/\bfir\/jt\b/g, 'first'], [/\bpro-, mised\b/g, 'promised'], [/\bpi’omise\b/g, 'promise'],
      [/\btl:at\b/g, 'that'], [/\bwhei’eby\b/g, 'whereby'], [/\bd;iy\b/g, 'day'], [/\bvho weie\b/g, 'who were'], [/\bap\]\)rehtndiug\b/g, 'apprehending'], [/\bIN uiM\b/g, 'IN HIM'], [/\bmeml\)ers\b/g, 'members'], [/\bdolli also conii\)rohciKl\b/g, 'doth also comprehend'], [/\bA\?orld\b/g, 'world'], [/\bsuflicient i revision\b/g, 'sufficient provision'], [/\bj\)erforraance\b/g, 'performance'], [/\bPhilip, iv\. lb\b/g, 'Philip. iv. 13'],
      [/\bsj\)i rit\b/g, 'spirit'], [/\bgj-ace\b/g, 'grace'], [/\bl\)resentiug\b/g, 'presenting'], [/\bre\.spect\b/g, 'respect'], [/\bdiff”erent\b/g, 'different'], [/\bscriptui-e-use\b/g, 'scripture-use'], [/\bwoi-ld\b/g, 'world'], [/\bwoi’d\b/g, 'word'], [/\bxs\.i\. 23\b/g, 'xxi. 23'], [/\b4ithly\b/g, '4thly'], [/^Yil (?=The promises)/, 'VII. '], [/\bRom\. dSi THE FAITH OF THE GOSPEL, IfSTATlNG IN THE COVENANT\. V\. 6\b/, 'Rom. v. 6'],
      [/\befi”oct\b/g, 'effect'], [/\bsuff’ering\b/g, 'suffering'], [/\bfouij ation\b/g, 'foundation'], [/\bRom\. v\. IB\b/g, 'Rom. v. 18'], [/\baccomplisl\.cd\b/g, 'accomplished'], [/\b2dZj\//g, '2dly'], [/^Psalm I xxxix\. 3,/, 'Psalm lxxxix. 3.'], [/^1 Cor\. xv\. 45,/, '1 Cor. xv. 45.'], [/^As mail’s ruin\b/, 'As man’s ruin'], [/\bpre set vation\b/, 'preservation'], [/\bop (?=life|the Spirit)/g, 'of '], [/\bTue peomise\b/, 'The promise'], [/^Righteousness op life,$/, 'Righteousness of life.']]);
  },
});

// @@BOOKS@@

// ═════════════════════════════ main (keep last) ═════════════════════════════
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
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  if (spec.setup) spec.setup(spec);
  const book = buildOcr(spec);
  finalTidy(book);
  if (spec.chunk) book.chapters = chunkLong(book.chapters, spec.chunk);
  checkBook(book);
  writeBook(book);
}
function checkBook(b) {
  const problems = [];
  for (const c of b.chapters) {
    if (!c.blocks.length) problems.push(`empty chapter "${c.title}"`);
    for (const x of c.blocks) {
      const t = textOf(x);
      if (/<\/?[a-z][^>]*>/i.test(t)) problems.push(`markup in "${c.title}": ${t.slice(0, 60)}`);
      if (/\u0000|�/.test(t)) problems.push(`bad character in "${c.title}"`);
      if (/[\^\\|{}<>]/.test(t)) problems.push(`junk character in "${c.title}": ${t.slice(Math.max(0, t.search(/[\^\\|{}<>]/) - 40), t.search(/[\^\\|{}<>]/) + 20)}`);
    }
  }
  if (problems.length) console.warn('  ! ' + problems.slice(0, 12).join('\n  ! ') + (problems.length > 12 ? `\n  ! … ${problems.length - 12} more` : ''));
}
const failed = [];
for (const spec of BOOKS) if ((!ONLY && !spec.skip) || ONLY?.includes(spec.id)) { try { buildOne(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); } }
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
