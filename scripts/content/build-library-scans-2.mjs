#!/usr/bin/env node
/**
 * build-library-scans-2.mjs — Library books from archive.org scans of pre-1928 printings:
 * Matthew Henry (A Method for Prayer; Directions for Daily Communion with God with A Church in
 * the House; The Pleasantness of a Religious Life; The Communicant's Companion), The Marrow of
 * Modern Divinity with Thomas Boston's notes, Horatius Bonar (The Everlasting Righteousness),
 * Abraham Booth (The Reign of Grace) and John Newton (Cardiphonia, in two volumes).
 *
 *   node scripts/content/build-library-scans-2.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>      where the downloaded OCR texts are kept (default .cache/raw-books-9). Missing
 *                 files are downloaded there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *
 * Each book is archive.org "_djvu.txt" OCR, converted with text-to-library.mjs --ocr. A second
 * scan (`witness`) is aligned word by word: a word that is not a dictionary word in the first
 * scan is replaced by the second scan's reading when that one is; common real-word misreadings
 * (he/be, hut/but) are taken from the second scan where it agrees on the words around them.
 *
 * The OCR, vocabulary and Bible-text helpers are copied from build-library-later-writers.mjs
 * (itself sharing them with build-library-ryle-boston-baxter-perkins.mjs), with two additions
 * to prepareOcr: `pre` (a clean-up of the whole raw text) and `anchors` (chapter starts found
 * by a function rather than by heading text).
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
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-9'));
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
const finalFix = (t) => t.replace(/\bhut\b/g, 'but').replace(/([,:;.!?—] )u (?=[A-Z][a-z])/g, '$1“');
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
      const junk = t.replace(/[A-Za-z0-9\s.,;:'"!?()\[\]\-—’‘“”&]/g, '').length;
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
      const ws = [...ln.matchAll(/<WORD coords="(-?\d+),(-?\d+),(-?\d+),(-?\d+)[^"]*"[^>]*>([^<]*)<\/WORD>/g)].map((m) => ({ l: +m[1], b: +m[2], r: +m[3], t: +m[4], w: decXml(m[5]) })).filter((w) => w.w.trim());
      if (!ws.length) continue;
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
  const pages = xmlPages(id);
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
    const core = normHead(head.text.replace(/^\S{1,4}\s+|\s+\S{1,4}$/g, ''));
    if (headNorms.length && core.length >= 5 && lines.length > 3 && (/[a-z]{2}/.test(head.text) || /\d/.test(head.text) || opts.capsHeads) && headNorms.some((h) => Math.abs(h.length - core.length) <= 4 && editDistance(h, core) <= Math.max(2, Math.floor(h.length / 5)))) lines = lines.slice(1);
    else if (head && (head.r - head.l) < (R - L) * 0.85 && /^\W{0,3}[\dIVXLCivxlc]{1,5}\b|\b[\dIVXLCivxlc]{1,5}\W{0,3}$|^\W*\d+\W*$/.test(head.text.trim()) && !/\b(CHAP|PART|LETTER|SECT|BOOK|SERMON|LECT|PSALM|PSA|VOL)|CHA\s?PTER|PTER\b/i.test(head.text) && lines.length > 3) lines = lines.slice(1);
    // signature marks and specks at the foot
    while (lines.length && lines[lines.length - 1].text.replace(/\s/g, '').length <= 6 && !/[a-z]{3}/.test(lines[lines.length - 1].text)) lines.pop();
    // a scrap of a few words well below the text (a library stamp, show-through)
    while (lines.length > 3) { const z = lines[lines.length - 1], y = lines[lines.length - 2]; if (z.n <= 4 && z.r - z.l < (R - L) * 0.4 && z.t - y.t > H * 3.5) lines.pop(); else break; }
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
    if (notes.length && (opts.noNotes || k === 0 && !runsOn || notes.every((x) => x.n < 4) || nextTopSmall && !markRe.test(notes[0].text) && !runsOn)) notes = [];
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

// ───────────── Horatius Bonar: The Everlasting Righteousness ─────────────
const BONAR_CH = ["God's Answer to Man's Question", "God's Recognition of Substitution", 'The Completeness of the Substitution', 'The Declaration of the Completeness', 'Righteousness for the Unrighteous', 'The Righteousness of God Reckoned to Us', 'Not Faith, but Christ', 'What the Resurrection of the Substitute Has Done', 'The Pardon and the Peace Made Sure', 'The Holy Life of the Justified'];
BOOKS.push({
  id: 'bonar-everlasting-righteousness', kind: 'ocr', title: 'The Everlasting Righteousness', author: 'Horatius Bonar', year: 1873, category: 'theology',
  description: `"How shall man be just with God?" Bonar's clear and warm exposition of justification by the righteousness of Christ reckoned to the believer: the substitute and the completeness of his work, righteousness for the unrighteous, not faith but Christ, the pardon and peace made sure, and the holy life of the justified. ${SCAN} the 1873 New York edition, checked against a second copy.`,
  source: 'https://archive.org/details/everlastingright00bona', ia: 'everlastingright00bona', witness: ['everlastingrigh00bonagoog'], confusables: true, layout: { heads: ['The Everlasting Righteousness', 'Preface', ...BONAR_CH] },
  notes: noteBlock,
  from: '^PREFACE,?\\s*$', to: '^MURRAY\\s+AND\\s+GIBB', prep: (t) => smartenQuotes(stripNoteMarks(dropTitleHeads(dropRunningHeads(t), ['The Everlasting Righteousness', 'Preface', ...BONAR_CH]))),
  chapters: [
    { find: '', re: '^PREFACE,?\\s*$', title: 'Preface' },
    ...BONAR_CH.map((t, i) => ({ find: t.toUpperCase().replace(/[’']/g, "'"), title: `Chapter ${roman(i + 1)}. ${t}`, after: i === 0 ? '^HOW\\s+SHALL\\s+MAN\\s+BE\\s+JUST' : undefined })),
  ],
  fix: (b) => {
    // the preface: its date line, then the contents (dropped) and two extracts set before chapter I (kept)
    const pre = b.chapters[0];
    const g = pre.blocks.findIndex((x) => /^The grange, edinburgh/i.test(textOf(x)));
    if (g > 0) pre.blocks.splice(g, pre.blocks.length - g, 'The Grange, Edinburgh, November 1872.', ...pre.blocks.slice(g).filter((x) => x.t === 'q' && x.text.length > 200));
    // drop capitals the scan lost or misread at the start of each chapter
    const starts = [[/^He awakened CONSCIENCE/, 'The awakened conscience'], [/^Ow may I/, 'How may I'], [/^He mere bringing/, 'The mere bringing'], [/^N person and/, 'In person and'], [/^He fifty-third/, 'The fifty-third'], [/^Wt is in righteousness and by righteousness that$/, 'It is in righteousness and by righteousness that God saves the sinner.'],
      [/^His ‘everlasting righteousness’/, 'This ‘everlasting righteousness’'], [/^Ur justification/, 'Our justification'], [/^Eath is not/, 'Death is not'], [/^‘HRIST for us/, 'Christ for us'], [/^; O him that worketh not, but believeth, says/, '‘To him that worketh not, but believeth,’ says']];
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    b.chapters.forEach((c, i) => {
      const [re, to] = starts[i] || [];
      if (re && re.test(textOf(c.blocks[0]))) c.blocks[0] = textOf(c.blocks[0]).replace(re, to);
      if (i === 5 && /^God saves the sinner\.?$/.test(textOf(c.blocks[1]))) c.blocks.splice(1, 1);
    });
    replaceAll(b, [[/teréAXeorau/g, 'τετέλεσται'], [/\bevpnxa\b/g, 'εὕρηκα'], [/ 2\?/g, '?'], [/(with God) 2’/g, '$1?’'], [/\bswbstitution\b/g, 'substitution'], [/\bswbstetution\b/g, 'substitution'], [/\bswre\b/g, 'sure'], [/\bwpon\b/g, 'upon'], [/\bheht\b/g, 'light'], [/\btmputeth\b/g, 'imputeth'], [/\bxxxu\b/g, 'xxxii'],
      [/\bstreneth\b/g, 'strength'], [/\bsemiidolatrous\b/g, 'semi-idolatrous'], [/by faith—l ee we/, 'by faith we'], [/ought ee, to know/, 'ought to know'], [/\btooy\b/, 'too'], [/sinner’sroom/g, 'sinner’s room'], [/\bsub-\. stitute\b/g, 'substitute'], [/\bsubsti-\. lute\b/g, 'substitute'], [/\bJesws\b/g, 'Jesus'], [/\bavyjveryxe\b/g, 'ἀνήνεγκεν'], [/\bbea pleasure\b/g, 'be a pleasure'],
      [/\bmputation\b/g, 'imputation'], [/\bbelheveth\b/g, 'believeth'], [/\bcownted\b/g, 'counted'], [/\bwnrighteous\b/g, 'unrighteous'], [/\bbusi- ness\b/g, 'business'], [/\bActs xu\. 39/g, 'Acts xiii. 39'], [/^(?:ae\? Lot, On,|Coat E® ivy, LU|Ll ¢ vy I Ceu.*)$/, ''], [/\(eds Suxatocvvny\)/g, '(εἰς δικαιοσύνην)'], [/\bdesobedience\b/g, 'disobedience'], [/^v Because He hath poureD our His soul/, 'Because He hath poured out His soul'], [/\bhistories mities\b/g, 'histories'], [/^if He shalliipesstienell:$/, 'He shall be satisfied:'], [/ ~(?=\s|$)/g, ''], [/(\w)_ /g, '$1 '], [/ _(\w)/g, ' $1'], [/^- /, '']]);
  },
});

// ───────────── Scripture references misread by the scan ─────────────
// "Psa. exviil. 27" → "Psa. cxviii. 27": the chapter numeral is read again with the letters the
// scan confuses, and of the readings that are real chapters with that verse, the one whose KJV
// text shares most words with the passage quoted before the reference is taken.
const REF_BOOK = '(?:[123]\\s?)?(?:Gen|Exod|Ex|Lev|Numb|Num|Deut|Josh|Judg|Ruth|Sam|Kings|Chron|Ezra|Neh|Esth|Job|Psal|Psa|Ps|Prov|Eccles|Eccl|Cant|Isa|Jer|Lam|Ezek|Dan|Hos|Joel|Amos|Obad|Jonah|Mic|Nah|Hab|Zeph|Hag|Zech|Mal|Matth|Matt|Mat|Mark|Luke|John|Acts|Rom|Cor|Gal|Ephes|Eph|Phil|Col|Thess|Tim|Tit|Philem|Heb|James|Jam|Pet|Jude|Rev)';
const ROMAN_SUBS = { y: ['v'], u: ['v', 'ii'], e: ['c'], n: ['ii', 'u'], m: ['iii', 'ni'], '1': ['i', 'l'], I: ['l', 'i'], l: ['l', 'i'], t: ['i'], j: ['i'], h: ['li'], o: ['c'], r: ['v'], k: ['x'], z: ['x'], s: ['x'] };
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

// ───────────── Matthew Henry ─────────────
/** Chapter specs for headings "CHAPTER I." … with their titles; `re` allows OCR slips in the numeral */
const henryChapters = (list, { word = 'CHA\\s?P[A-Z]*', after, start = 1 } = {}) => list.map((t, i) => ({ find: '', re: `^[\\W_]{0,3}${word}[.,]?[\\s-]+${romanOcr(roman(i + start))}[.,]?\\W{0,3}$`, title: `Chapter ${roman(i + start)}. ${t}`, after: i === 0 ? after : undefined }));
/** Blocks at the start of a chapter that repeat (part of) its title */
function dropTitleEcho(c) {
  const T = normHead(c.title.replace(/^(Chapter|Part|Letter)\s+[IVXLC]+\.\s*/, ''));
  while (c.blocks.length > 1) {
    const f = c.blocks[0];
    if (f.t === 'sig' || f.t === 'q') break;
    const n = normHead(textOf(f));
    if (textOf(f).length > 200 || n.length < 4) break;
    const tail = T.slice(-n.length), head = T.slice(0, n.length);
    if (editDistance(n, tail) <= Math.max(1, n.length / 6) || editDistance(n, head) <= Math.max(1, n.length / 6) || T.includes(n)) c.blocks.shift(); else break;
  }
}
/** Henry's numbered heads in brackets, as the scans misread them: (r.) → (i.), (11.) → (ii.) … */
const henryNumerals = (b) => replaceAll(b, [[/\((?:r|1|l|t)\.\)/g, '(i.)'], [/\((?:n|11|u|ll|it|il)\.\)/g, '(ii.)'], [/\((?:hi|in|111|iii|ili|lii)\.\)/g, '(iii.)'], [/\((?:iv|tv|lv|iy)\.\)/g, '(iv.)']]);
/** The abstract printed under a chapter heading (Communicant's Companion): keep it as a quotation block */
function abstractAsQuote(c) { const f = c.blocks[0]; if (typeof f === 'string' && /^I\. /.test(f) && /\bII\. /.test(f)) c.blocks[0] = { t: 'q', text: f }; }
const PLEASANT_CH = ['The Explication of the Doctrine', 'The Pleasantness of Religion Proved from the Nature of True Religion, and Many Particular Instances of It', 'The Pleasantness of Religion Proved from the Provision That Is Made for the Comfort of Those Who Are Religious, and the Privileges They Are Entitled To', 'The Doctrine Further Proved by Experience', 'The Doctrine Illustrated by the Similitude Used in the Text, of a Pleasant Way or Journey', 'The Doctrine Vindicated', 'The Application of the Doctrine'];
BOOKS.push({
  id: 'henry-pleasantness-of-a-religious-life', kind: 'ocr', title: 'The Pleasantness of a Religious Life', author: 'Matthew Henry', year: 1714, category: 'devotional',
  description: `Henry's last book, on Proverbs 3:17 — "Her ways are ways of pleasantness, and all her paths are peace": that true piety has true pleasure in it, proved from the nature of religion, the comforts and privileges of the godly and their experience, illustrated by the pleasant journey of the text, vindicated against objections and applied. ${SCAN} the 1830 Boston edition; no second copy was available to check against.`,
  source: 'https://archive.org/details/pleasantnessare00henrgoog', ia: 'pleasantnessare00henrgoog', layout: { heads: ['The Pleasantness of', 'A Religious Life'], capsHeads: true },
  // the only other scan (1787, long s, read poorly) is used just to mend words the 1830 scan misread
  setup: (spec) => { spec.witness = [derivedWitness('bim_eighteenth-century_the-pleasantness-of-a-re_henry-matthew_1787', (t) => t.replace(/ſ/g, 's'))]; },
  from: '^(?:⟦[a-z]⟧)?TOWER,\\s+J', toAfter: '^CHAPTER\\s+VII', to: '^THE\\s+END\\.?\\s*$',
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(normQuotes(t)))),
  chapters: [
    { find: '', re: '^THE\\s+PLEASANTNESS\\s*$', title: 'Introduction: The Text Opened' },
    ...henryChapters(PLEASANT_CH),
  ],
  fix: (b) => {
    const intro = b.chapters[0];
    while (intro.blocks.length && (intro.blocks[0].t === 'h' || /^(OF A|RELIGIOUS LIFE|A RELIGIOUS LIFE)\.?$/i.test(textOf(intro.blocks[0])))) intro.blocks.shift();
    for (const c of b.chapters) while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift();
    replaceAll(b, [[/\bitis\b/g, 'it is'], [/\bItis\b/g, 'It is'], [/\bye hall\] be\b/g, 'ye shall be'], [/\bservants shel\] drink/g, 'servants shall drink'], [/([a-z])~-?\s*(?=[a-z])/g, '$1'], [/\bNa-—thaniel\b/g, 'Nathaniel'], [/—~/g, '—']]);
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    joinBroken(b);
    editRepair(b);
    dropJunkBlocks(b);
    replaceAll(b, [[/(\w)- - ?(?=[a-z])/g, '$1'], [/([,’”;:.]) - (?=[a-z‘“])/g, '$1 '], [/ - (?=[a-z])/g, ' '], [/ ’ (?=[a-z])/g, ' '], [/\s-none‘to\b/g, ' none to'], [/\bTRvE\b/g, 'True'], [/\bthem\. bling\b/g, 'trembling'], [/painful and cic Cee COE oe ER one le aE AS unsatisfying/, 'painful and unsatisfying'], ...[['wp', 'up'], ['indetd', 'indeed'], ['amd', 'and'], ['doatiag', 'doating'], ['eterniay', 'eternity'], ['stil', 'still'], ['jhumorsome', 'humorsome'], ['alk', 'all'], ['ef', 'of'], ['ts', 'is'], ['ftom', 'from'], ['joey', 'joy'], ['rejviced', 'rejoiced'], ['trem bling', 'trembling'], ['insteace', 'instead'], ['owa', 'own'], ['fountam', 'fountain'], ['andpiritual', 'and spiritual'], ['sucha', 'such a'], ['afffiction', 'affliction'], ['theful', 'that'], ['ofa', 'of a'], ['witha', 'with a'], ['tathe', 'to the'], ['yuu', 'you'], ['tm', 'in'], ['diffculties', 'difficulties'], ['ourselvegby', 'ourselves by'], ['insuminer', 'in summer'], ['importumty', 'importunity'], ['mah', 'man'], ['shaddi', 'Shaddai'], ['iosensible', 'insensible'], ['lovk', 'look'], ['ys', 'us'], ['usa', 'us a'], ['goon', 'go on'], ['réligion', 'religion'], ['a ther’', 'other'], ['may\\. go on', 'may go on'], ['Ged', 'God'], ['Chiist', 'Christ'], ['Ohrist', 'Christ']].map(([a, c]) => [new RegExp(`(?<![A-Za-z])${a}(?![A-Za-z])`, 'g'), c]), [/\baH\b/g, 'all'], [/([.”’?!])\s+\d$/g, '$1'], [/\bitis\b/g, 'it is'], [/\bItis\b/g, 'It is']]);
    // the 1830 edition adds a hymn after THE END
    cutAt(b.chapters[b.chapters.length - 1], /^meditation of him shall be sweet/);
    replaceAll(b, [[/^- he prospect of the recompense/, 'The prospect of the recompense']]);
    // the title page ahead of the text, and the text set as an epigraph
    const textAt = intro.blocks.findIndex((x) => /Her ways are ways of pleasantness/.test(textOf(x)));
    if (textAt >= 0) intro.blocks.splice(0, textAt + 1, { t: 'sig', text: '“Her ways are ways of pleasantness, and all her paths are peace.” — Proverbs 3:17' });
    // chapter IV's opening paragraph was read as a heading run into the text
    for (const c of b.chapters) {
      const first = c.blocks[0];
      if (first && typeof first !== 'string' && /^The DOCTRINE FURTHER PROVED BY EXPERIENCE/i.test(first.text)) c.blocks[0] = first.text.replace(/^The DOCTRINE FURTHER PROVED BY EXPERIENCE\w?\s*/i, '');
    }
    // misread drop capitals at chapter openings, and a few other slips of this one scan
    replaceAll(b, [[/^Havine found/, 'Having found'], [/privileges so with which it 1s attended/, 'privileges with which it is attended'], [/^‘Tae practice/, 'The practice'], [/^“Surrer me/, '“Suffer me'], [/^Concernrne this/, 'Concerning this'], [/have ° 9 great deal/, 'have a great deal'], [/\b1s\b/g, 'is']]);
  },
});

const COMM_CH = ['The Names by Which This Ordinance Is Usually Called', 'The Nature of This Ordinance', 'An Invitation to This Ordinance', 'Helps for Self-Examination before We Come to This Ordinance', 'Instructions for Renewing Our Covenants with God in Our Preparation for This Ordinance', 'Helps for Meditation and Prayer in Our Preparation for This Ordinance', 'Directions in What Frame of Spirit We Should Come to, and Attend upon, This Ordinance', 'Some Account of the Affecting Sights That Are to Be Seen by Faith in This Ordinance', 'Some Account of the Precious Benefits Which Are to Be Received by Faith in This Ordinance', 'Helps for the Exciting of Those Pious and Devout Affections Which Should Be Working in Us While We Attend This Ordinance', 'Directions Concerning the Solemn Vows We Are to Make to God in This Ordinance', 'Directions Concerning the Frame of Our Spirits When We Come Away from This Ordinance', 'An Exhortation to Order the Conversation Aright after This Ordinance', 'Some Words of Comfort Which This Ordinance Speaks to Serious Christians'];
BOOKS.push({
  id: 'henry-communicants-companion', kind: 'ocr', title: "The Communicant's Companion", author: 'Matthew Henry', year: 1704, category: 'devotional',
  description: `"Instructions for the right receiving of the Lord's Supper": Henry's full and warm guide to the sacrament — its names and nature, an invitation to it, self-examination, renewing our covenant with God, meditation and prayer beforehand, the frame of spirit at the table, the sights and benefits faith finds there, the vows made in it, and the life that should follow. ${SCAN} the 1831 Glasgow edition (without its introductory essay by John Brown), checked against a second copy.`,
  source: 'https://archive.org/details/communicantscomp00henr_0', ia: 'communicantscomp00henr_0', witness: ['communicantscom00henr', 'communicantscomp00henruoft'], confusables: true,
  layout: { heads: ["Communicant's Companion", 'The Communicant’s Companion', 'To the Reader', ...COMM_CH] },
  pre: (t) => t.replace(/¬\s*\n/g, '-\n'),
  from: '^TO\\s+THE\\s+READER\\.?\\s*$', to: '^FINIS\\.?\\s*$', toAfter: '^CHAPTER\\s+XIV',
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t.replace(/¬\n/g, '-\n')))),
  chapters: [
    { find: '', re: '^TO\\s+THE\\s+READER\\.?\\s*$', title: 'To the Reader' },
    ...henryChapters(COMM_CH, { after: '^COMMUNICANT' }),
  ],
  fix: (b) => {
    for (const c of b.chapters) {
      while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])) || COMM_CH.some((t) => normHead(textOf(c.blocks[0])).startsWith(normHead(t).slice(0, 20))))) c.blocks.shift();
      dropTitleEcho(c);
      abstractAsQuote(c);
    }
    henryNumerals(b);
    const r = b.chapters[0]; const k = r.blocks.findIndex((x) => /^COMMUNICANT/i.test(textOf(x))); if (k > 0) r.blocks.length = k;
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
  },
});

BOOKS.push({
  id: 'henry-daily-communion-with-god', kind: 'ocr', title: 'Directions for Daily Communion with God', author: 'Matthew Henry', year: 1712, category: 'devotional',
  description: `Henry's three discourses on how to begin every day with God (Psalm 5:3), how to spend the day with God (Psalm 25:5) and how to close the day with God (Psalm 4:8), with his sermon on family religion, "A Church in the House" (Romans 16:5). ${SCAN} the 1847 London edition, checked against a second copy.`,
  source: 'https://archive.org/details/dailycommunionwi00henruoft', ia: 'dailycommunionwi00henruoft', witness: ['dailycommunionwi00henr'], confusables: true, notes: noteBlock, chunk: 60000,
  layout: { heads: ['To the Reader', 'Directions for', 'Daily Communion with God', 'A Church in the House', 'Family Religion'] },
  from: '^TO\\s+THE\\s+READER\\.?\\s*$', to: '^A\\s+SERIOUS\\s+ADDRESS\\s+TO\\s+THOSE', toAfter: '^A\\s+CHURCH\\s+IN\\s+THE\\s+HOUSE',
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t))),
  chapters: [
    { find: '', re: '^TO\\s+THE\\s+READER\\.?\\s*$', title: 'To the Reader' },
    { find: '', re: '^SHOWING\\s+HOW\\s+TO\\s+BEGIN', title: 'Part I. How to Begin Every Day with God', dropAbove: '^(DIRECTIONS|FOR|DAILY\\s+COMMUNION.*|PART\\s+I\\.?)$' },
    { find: '', re: '^SHOWING\\s+HOW\\s+TO\\s+SPEND', title: 'Part II. How to Spend the Day with God', dropAbove: '^(DIRECTIONS|FOR|DAILY\\s+COMMUNION.*|PART\\s+II\\.?)$' },
    { find: '', re: '^SHOWING\\s+HOW\\s+TO\\s+CLOSE', title: 'Part III. How to Close the Day with God', dropAbove: '^(DIRECTIONS|FOR|DAILY\\s+COMMUNION.*|PART\\s+III\\.?)$' },
    { find: '', re: '^A\\s+CHURCH\\s+[IU]N?\\s+THE\\s+HOUSE', title: 'A Church in the House: A Sermon Concerning Family Religion', after: '^CHRISTIANITY\\s+NO\\s+SECT' },
  ],
  fix: (b) => {
    for (const c of b.chapters) while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift();
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    henryNumerals(b);
    // the 1847 edition adds hymns and other pieces after Part III: not part of the Directions
    cutAt(b.chapters[3], /^Hymn fo[re] the morning/i);
    cutAt(b.chapters[4], /^A serious ADDRESS TO THOSE WHO PROFANE/i);
    // each discourse opens with its text
    const sigs = [null, ['My voice shalt thou hear in the morning, O LORD; in the morning will I direct my prayer unto thee, and will look up', 'Psalm 5:3', /^.{0,3}My voice shalt/], ['On thee do I wait all the day', 'Psalm 25:5', /^.{0,3}On thee do I wait/], ['I will both lay me down in peace, and sleep: for thou, LORD, only makest me dwell in safety', 'Psalm 4:8', /^.{0,3}I will both lay me down/], ['With the church that is in their house', '1 Corinthians 16:19', /^.{0,3}With the church that is in/]];
    b.chapters.forEach((c, i) => {
      const s0 = sigs[i]; if (!s0) return;
      let k = 0; while (k < 3 && !s0[2].test(textOf(c.blocks[k]))) k++;
      if (k === 3) { console.warn(`  ! no text found at the head of ${c.title}`); return; }
      const n = /PSALM|COR/.test(textOf(c.blocks[k])) ? 1 : 2; // the text may run over two blocks
      c.blocks.splice(k, n, { t: 'sig', text: `“${s0[0]}.” — ${s0[1]}` });
    });
  },
});

const METHOD_CH = ['Of the First Part of Prayer, Which Is Address to God, and Adoration of Him, with Suitable Acknowledgments, Professions, and Preparatory Requests', 'Of the Second Part of Prayer, Which Is Confession of Sin, Complaints of Ourselves, and Humble Professions of Repentance', 'Of the Third Part of Prayer, Which Is Petition and Supplication for the Good Things Which We Stand in Need Of', 'Of the Fourth Part of Prayer, Which Is Thanksgiving for the Mercies We Have Received from God, and the Many Favours of His We Are Interested In, and Have and Hope for Benefit By', 'Of the Fifth Part of Prayer, Which Is Intercession, or Address and Supplication to God for Others', 'Of Addresses to God upon Particular Occasions, Whether Domestic or Public', 'Of the Conclusion of Our Prayers', "A Paraphrase on the Lord's Prayer, in Scripture Expressions", 'Some Short Forms of Prayer, for the Use of Those Who May Not Be Able to Collect for Themselves out of the Foregoing Materials'];
BOOKS.push({
  id: 'henry-method-for-prayer', kind: 'ocr', title: 'A Method for Prayer', author: 'Matthew Henry', year: 1710, category: 'devotional',
  description: `"With Scripture expressions proper to be used under each head": Henry's arrangement of the words of Scripture under every part of prayer — address and adoration, confession, petition, thanksgiving, intercession, prayers for particular occasions, and the conclusion — with a paraphrase of the Lord's Prayer and short forms of prayer for those who cannot yet frame their own. ${SCAN} the undated Philadelphia edition of the Presbyterian Board of Publication (a few damaged lines restored from the 1834 Glasgow edition), checked against a second copy.`,
  source: 'https://archive.org/details/methodforprayerw0000henr', ia: 'methodforprayerw0000henr', witness: ['a587258300henruoft'], confusables: true, notes: noteBlock,
  layout: { verse: false, capsHeads: true, heads: ['Short Forms of Prayer', 'Petitions and Requests', 'Occasional Addresses', 'Confession of Sin', 'Intercession for Others', 'Thanksgivings for Mercy', 'Adoration of God', 'The Lord’s Prayer', 'A Paraphrase on', 'And Address to Him', 'The Conclusion of Prayer'] },
  from: '^TO\\s+THE\\s+READER\\.?\\s*$', to: '^THE\\s+END\\.?\\s*$', toAfter: '^CHAPTER\\s+IX',
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t))),
  chapters: [
    { find: '', re: '^TO\\s+THE\\s+READER\\.?\\s*$', title: 'To the Reader' },
    ...henryChapters(METHOD_CH, { after: '^A\\s+METHOD\\s+FOR\\s+PRAYER' }),
  ],
  fix: (b) => {
    for (const c of b.chapters) { while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift(); dropTitleEcho(c); }
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    henryNumerals(b);
    // a torn page in this copy (Chapter V), restored from the 1834 Glasgow edition
    replaceAll(b, [[/^\. We must pray for the whole 1 world_ of los world;.*$/, '1. We must pray for the whole world of mankind, the lost world; and thus we must honour all men, and according to our capacity do good to all men. 1 Pet. ii. 17. Gal. vi. 10.'],
      [/^7, ?as we are taught, for all men, believing good.*?(?=of Jesus Christ, who gave himself)/, 'We pray, as we are taught, for all men, believing that this is good and acceptable in the sight of God our Saviour, who will have all men to be saved, and to come unto the knowledge of the truth, and '],
      // the chapter headings repeated at the head of the text, and drop capitals
      [/^Of the third part of prayer, which is Petition and Supplication for the good things which we stand in need of\.\s*/, ''], [/^Of addresses to God upon particular occasions, whether domestic or public,?\s*/, ''],
      [/^OvR spirits/, 'Our spirits'], [/^Havine given/, 'Having given'], [/^Ovr Lord Jesus/, 'Our Lord Jesus'], [/^Iv is made/, 'It is made'], [/^Tuer Lord’s prayer/, 'The Lord’s prayer'], [/^O Gop, thou/, 'O God, thou']]);
    // damaged lines in this copy's preface and in two of the short forms, restored from the 1834 Glasgow edition
    const pre = b.chapters[0];
    pre.blocks = pre.blocks.filter((x) => !/^\S{0,4}\s?TO THE READER\.?$/.test(textOf(x)));
    const k5 = pre.blocks.findIndex((x) => /^\. 56\. Yet through the infirmity/.test(textOf(x)));
    if (k5 >= 0) pre.blocks[k5] = 'In mental prayer, thoughts are words, and they are the first-born of the soul, which are to be consecrated to God. But if, when we pray alone, we see cause, for the better fixing of our minds, and exciting of our devotions, to clothe our conceptions with words; if the conceptions be the genuine products of the new nature, one would think words should not be far to seek, Verbaque praevisam rem non invita sequuntur. Nay, if the groanings be such as cannot be uttered, “he that searcheth the heart, knows them to be the mind of the Spirit, and will accept of them,” Rom. viii. 26, 27, “and answer the voice of our breathing,” Lam. iii. 56. Yet through the infirmity of the flesh, and the aptness of our hearts to wander and trifle, it is often necessary that words should go first, and be kept in mind for the directing and exciting of devout actions; and in order thereunto, the assistance here offered I hope will be of some use.';
    const k6 = pre.blocks.findIndex((x) => /^to God, our minds must attend them/.test(textOf(x)));
    if (k6 >= 0 && /^and this the scripture directs/.test(textOf(pre.blocks[k6 + 1]))) pre.blocks.splice(k6, 2, `When we join with others in prayer, who are our mouth to God, our minds must attend them, by an intelligent believing concurrence with that which is the sense and scope, and substance, of what they say, and affections working in us suitable thereunto: ${textOf(pre.blocks[k6 + 1])}`);
    replaceAll(b, [[/A golden ihisend of Eat penyor must run/, 'A golden thread of heart prayer must run'], [/ddressing ourselves to God in short/, 'addressing ourselves to God in short'],
      [/^But am a sinner; I was shapen in iniquity, n sin did my mother conceive me\. nerciful to me a sinner\.$/, 'But I am a sinner; I was shapen in iniquity, and in sin did my mother conceive me. God be merciful to me a sinner.'],
      [/^i ver me from the wrath to come, through esus, who died/, 'O deliver me from the wrath to come, through Christ Jesus, who died'],
      [/let no evil touch percdeb vy\. 7,19\./, 'let no evil touch us. Job v. 7, 19.'], [/call upon thee as long as wa and till we die/, 'call upon thee as long as we live; and till we die'], [/so Tong as we live/, 'so long as we live'], [/\bthoua Father\b/g, 'thou a Father'], [/^fe thou my chief good/, 'Be thou my chief good']]);
    joinBroken(b);
    fixRomanRefs(b);
    // a reference broken at a page end: "… Psa. lxxxiii." / "18." in the next paragraph
    for (const c of b.chapters) for (let i = 0; i + 1 < c.blocks.length; i++) {
      const a = c.blocks[i], n = c.blocks[i + 1];
      if (typeof a === 'string' && typeof n === 'string' && new RegExp(`${REF_BOOK}\\.?\\s+[ivxlc]+[.,]$`).test(a) && /^\d{1,3}[.,;]?\s/.test(n)) { const m = /^(\d{1,3})[.,;]?\s+(?:\d\s+)?/.exec(n); c.blocks[i] = `${a.replace(/,$/, '.')} ${m[1]}.`; c.blocks[i + 1] = n.slice(m[0].length); }
    }
  },
});

// ───────────── Abraham Booth: The Reign of Grace ─────────────
const BOOTH_CH = ['Concerning the Signification of the Term Grace', 'Of Grace, as It Reigns in Our Salvation in General', 'Of Grace, as It Reigns in Our Election', 'Of Grace, as It Reigns in Our Effectual Calling', 'Of Grace, as It Reigns in a Full, Free, and Everlasting Pardon', 'Of Grace, as It Reigns in Our Justification', 'Of Grace, as It Reigns in Our Adoption', 'Of Grace, as It Reigns in Our Sanctification', 'Concerning the Necessity and Usefulness of Holiness, and of Good Works', 'Of Grace, as It Reigns in the Perseverance of the Saints to Eternal Glory', 'Concerning the Person of Christ, by Whom Grace Reigns', 'Concerning the Work of Christ, through Which Grace Reigns', 'Concerning the Consummation of the Glorious Reign of Grace'];
BOOKS.push({
  id: 'booth-reign-of-grace', kind: 'ocr', title: 'The Reign of Grace, from Its Rise to Its Consummation', author: 'Abraham Booth', year: 1768, category: 'theology',
  description: `The London Baptist pastor's classic on Romans 5:21, "Even so might grace reign through righteousness unto eternal life": grace reigning in election, effectual calling, pardon, justification, adoption, sanctification and perseverance, in the person and work of Christ, and in the final glory of the saints. ${SCAN} the 1809 New York edition, checked against a second copy.`,
  source: 'https://archive.org/details/reignofgrace00boot', ia: 'reignofgrace00boot', witness: ['reignofgracefrom00boot'], confusables: true, notes: noteBlock, chunk: 60000,
  pre: runningQuotes,
  layout: { lineFix: (l) => l.replace(/^\s*(?:[*<“"‘]|f(?=\s))\s*(?=[a-z])/, ''), noteMark: /^\s*(?:[*†‡§¶|“"$]|\d{1,2}\s|[tfiJ]\s+[A-Z])/, heads: ['Of Grace, as it reigns', 'in our Election', 'in our Justification', 'in our Sanctification', 'in our Pardon', 'in our Calling', 'in our Adoption', 'in our Perseverance', 'in our Salvation in general', 'The Consummation of', 'the glorious reign of Grace', 'The Person of Christ', 'by whom Grace reigns', 'The Necessity and Usefulness', 'of Holiness and good Works', 'The Work of Christ', 'through which Grace reigns', 'Introduction', 'Signification, &c.', 'Preface'] },
  from: '^PREFACE\\s*$', to: '^FINIS\\.?\\s*$', toAfter: '^CHAP\\.\\s+XIII',
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t))),
  chapters: [
    { find: '', re: '^PREFACE\\s*$', title: 'Preface to the Second London Edition' },
    { find: '', re: '^INTRODUCTION\\.?\\s*$', title: 'Introduction', dropAbove: '^(THE\\s+)?REIGN\\s+OF\\s+GRACE\\.?$' },
    ...henryChapters(BOOTH_CH, { word: 'CHAP' }),
  ],
  fix: (b) => {
    for (const c of b.chapters) { while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift(); dropTitleEcho(c); }
    wForZv(b);
    cutAt(b.chapters[b.chapters.length - 1], /^(Deacidified|Page$|CONTENTS)/);
    replaceAll(b, [[/^a\. booth;$/, 'A. Booth.']]);
    replaceAll(b, [[/glory \}\. For the Dt i ty/g, 'glory. For the Deity'], [/\s\}(?=[\s.,;:])/g, '']]);
    // footnote references left among the verses
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !(x.t === 'v' && /^\W{0,2}(?:[tfi]\s)?(?:\d\s)?[A-Z][a-z]{1,5}[.,]?\s+[ivxlc]+[.,]/.test(x.text) && x.text.length < 60));
    mergeQRuns(b);
    scanTidy(b);
    scanTidy2(b);
    dropJunkBlocks(b);
    // drop capitals the scan lost or misread
    const starts = [null, [/^Xhe gospel/, 'The gospel'], [/^Xhat we may/, 'That we may'], null, [/^A\.MONG/, 'Among'], [/^W E have/, 'We have'], [/^Ardon of sin/, 'Pardon of sin'], [/^Jl HE doctrine/, 'The doctrine'], [/^Jl HOSE whom/, 'Those whom'], null, [/^XlAVIXG considered/, 'Having considered'], null, [/^1HE person/, 'The person']];
    let k = 0;
    for (const c of b.chapters) {
      if (/\((?:[2-9]) of \d\)$/.test(c.title)) continue;
      const st = starts[k++];
      if (st && st[0].test(textOf(c.blocks[0]))) c.blocks[0] = textOf(c.blocks[0]).replace(st[0], st[1]);
    }
  },
});

// ───────────── John Newton: Cardiphonia (two volumes) ─────────────
// The letters are grouped by correspondent, each group headed "TWENTY-SIX LETTERS TO A NOBLEMAN"
// etc. and each letter "LETTER I."; every letter becomes a chapter. The groups as printed in the
// contents: [number word, title, letters].
const CARDIPHONIA = [['TWENTY-SIX', 'a Nobleman', 26], ['EIGHT', 'the Rev. Mr. S——', 8], ['ELEVEN', 'Mr. B——, &c.', 11], ['FOUR', 'the Rev. Mr. R——', 4], ['A', 'the Rev. Mr. O——', 1], ['SEVEN', 'the Rev. Mr. P——', 7], ['THREE', 'Mrs. G——', 3], ['TWO', 'Miss F——', 2], ['TWO', 'Mr. A—— B——', 2], ['FOUR', 'the Rev. Dr. ——', 4],
  ['SEVEN', 'Mrs. ——', 7], ['FOUR', 'Mrs. T——', 4], ['FIVE', 'Mr. ——', 5], ['EIGHT', 'the Rev. Mr. ——', 8], ['FOUR', 'Mrs. P——', 4], ['SIX', 'the Rev. Mr. B——', 6], ['NINE', 'the Rev. Mr. R——', 9], ['THREE', 'Miss Th——', 3], ['SEVEN', '——', 7], ['FIVE', 'Mr. C——', 5], ['EIGHT', 'Mrs. ——', 8], ['FIVE', 'Miss D——', 5], ['THREE', 'Mrs. H——', 3], ['TWO', 'Miss P——', 2], ['FOURTEEN', 'the Rev. Mr. B——', 14]];
/** Chapter starts for Cardiphonia groups g0…g1-1: a group heading, then its letters */
function cardiphoniaAnchors(lines, g0, g1) {
  const marks = [];
  let g = -1, k = 0;
  const groupRe = /^(A|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|FOURTEEN|TWENTY[-\s]?SIX)\s+LETTERS?\s+T[O0]\b/;
  const letterRe = /^LETTER\s+[IVXLC1l%]+\b(?!.*\bT[O0]\b)/;
  const title = (gi, n) => { const [, who, count] = CARDIPHONIA[gi]; return count === 1 ? `To ${who}` : `To ${who.replace(/, &c\.$/, '')} — Letter ${roman(n)}`; };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim().replace(/^⟦[a-z]⟧/, '').replace(/^[\W_]+/, '');
    const gm = groupRe.exec(t);
    if (gm && g + 1 < CARDIPHONIA.length && gm[1].replace(/[-\s]/, '-').startsWith(CARDIPHONIA[g + 1][0].slice(0, 3))) {
      if (g >= 0 && k !== CARDIPHONIA[g][2]) console.warn(`  ! Cardiphonia group ${g + 1}: ${k} letters found, ${CARDIPHONIA[g][2]} expected`);
      g++; k = 1;
      // the group heading starts its first letter; a "LETTER I." just below it is part of the heading
      let end = i + 1;
      for (let j = i + 1, seen = 0; j < lines.length && seen < 6; j++) { const u = lines[j].trim(); if (!u) continue; seen++; if (/^[\W_]{0,3}LETTER\s+\S{1,4}\s*$/.test(u) && !/\bT[O0]\b/.test(u)) { end = j + 1; break; } }
      if (g >= g0 && g < g1) marks.push({ at: i, end, title: title(g, 1) });
      i = end - 1;
      continue;
    }
    if (g >= 0 && letterRe.test(t.replace(/%/, 'I')) && CARDIPHONIA[g][2] > 1) {
      k++;
      if (g >= g0 && g < g1) marks.push({ at: i, end: i + 1, title: title(g, k) });
    }
  }
  if (g >= 0 && k !== CARDIPHONIA[g][2]) console.warn(`  ! Cardiphonia group ${g + 1}: ${k} letters found, ${CARDIPHONIA[g][2]} expected`);
  if (g1 === CARDIPHONIA.length && g !== CARDIPHONIA.length - 1) console.warn(`  ! Cardiphonia: ${g + 1} groups found`);
  return marks;
}
const cardiphoniaFix = (b) => {
  for (const c of b.chapters) while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])) && textOf(c.blocks[0]).length < 60)) c.blocks.shift();
  scanTidy(b);
  scanTidy2(b, { keepRefs: true });
  dropJunkBlocks(b);
  // Newton's Greek, which the scan could not read (the New Testament text he quotes)
  replaceAll(b, [[/atp\$a%lov xai apLavtov xai a\/xaavrov/g, 'ἄφθαρτον καὶ ἀμίαντον καὶ ἀμάραντον'],
    [/%V7tov\/j\.tvoi,.*?xate %ovt/g, 'ὡς λυπούμενοι, ἀεὶ δὲ χαίροντες· ὡς πτωχοί, πολλοὺς δὲ πλουτίζοντες· ὡς μηδὲν ἔχοντες, καὶ πάντα κατέχοντες.'],
    [/To vrtsg\$a\?\.%ov ptytOos tr;\$ &vvaficuf avtov xata\. irtv tvigyiiav toy xgatov; tys itrDoj avtov;/g, 'Τὸ ὑπερβάλλον μέγεθος τῆς δυνάμεως αὐτοῦ, κατὰ τὴν ἐνέργειαν τοῦ κράτους τῆς ἰσχύος αὐτοῦ;'],
    [/Tay-ta fiiheta, ev tovtois usdi, \(ntvt\S*/g, 'Ταῦτα μελέτα, ἐν τούτοις ἴσθι.'], [/\bdec us et tutamcn\b/g, 'decus et tutamen'],
    [/son i dee/g, 'son idée'], [/\bhom me\b/g, 'homme'], [/\bun seal homme/g, 'un seul homme'], [/et Ton ne se pousse/g, 'et l’on ne se pousse'], [/l’i dee/g, 'l’idée'], [/\b1S15\b/g, '1815']]);
  for (const c of b.chapters) {
    // the date of a letter on a line of its own
    const f = c.blocks[0];
    const m = typeof f === 'string' && /^((?:(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Aug|Sept|Oct|Nov|Dec)\.?,?\s*(?:\d{1,2}(?:st|nd|rd|th)?,?\s*)?)?1[78]\d\d\.)\s+(?=[A-Z])/.exec(f);
    if (m) c.blocks.splice(0, 1, m[1], f.slice(m[0].length));
    // footnotes printed in brackets ("[* The Earl of Dartmouth.]") moved after their paragraph
    c.blocks = c.blocks.flatMap((x) => {
      if (typeof x !== 'string' || !/\[\*[^\]]{3,}\]/.test(x)) return [x];
      const notes = [];
      const t = x.replace(/\s*\[\*\s*([^\]]{3,})\]\s*/g, (mm, n) => { notes.push({ t: 'q', text: n.trim() }); return ' '; }).replace(/\s{2,}/g, ' ').trim();
      return [t, ...notes];
    });
  }
  joinAcrossNotes(b);
};
const cardiphonia = (vol, g0, g1, desc) => ({
  id: `newton-cardiphonia-${vol}`, kind: 'ocr', title: `Cardiphonia, or The Utterance of the Heart, Volume ${vol}`, author: 'John Newton', year: 1781, category: 'devotional',
  description: `${desc} ${SCAN} the undated Philadelphia edition of the Presbyterian Board of Publication, checked against a second copy.`,
  source: 'https://archive.org/details/cardiphoniaorutt00newt_0', ia: 'cardiphoniaorutt00newt_0', witness: ['cardiphoniaorthe00newtuoft'], confusables: true, notes: noteBlock,
  layout: { noNotes: true },
  from: vol === 1 ? '^ADVERTISEMENT\\.?\\s*$' : '^CARDIPHONIA\\.?\\s*$',
  // volume 1 ends where the eleventh group begins
  ...(vol === 1 ? { to: '^SEVEN\\s+LETTERS\\s+TO\\s+MRS', toAfter: '^FOUR\\s+LETTERS\\s+TO\\s+THE\\s+REV\\.?\\s+DR' } : {}),
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t))),
  anchors: (lines) => [...(vol === 1 ? [{ at: 0, end: 1, title: "The Author's Advertisement" }] : []), ...cardiphoniaAnchors(lines, g0, g1)],
  fix: cardiphoniaFix,
});
BOOKS.push(
  cardiphonia(1, 0, 10, "Newton's letters of spiritual counsel, published while he was curate of Olney, \"in the course of a real correspondence\": the first half, with his advertisement and the letters to a nobleman (Lord Dartmouth) on growth in grace, faith, assurance and the Christian's conflict, and to ministers and friends."),
  cardiphonia(2, 10, 25, "The second half of Newton's letters of spiritual counsel: letters to ladies and gentlemen in trouble, sickness and bereavement, and to ministers, on the believer's warfare, the heart's deceitfulness, Christ's sufficiency and the comforts of the gospel."),
);

// ───────────── The Marrow of Modern Divinity, with Thomas Boston's notes ─────────────
// From Boston's Whole Works, vol. 7 (1848), which prints Boston's notes as footnotes marked
// a, b, c …; each note follows, as a quotation block headed "Note.", the paragraph that carries
// its mark.
const marrowNote = (t) => {
  t = t.replace(/^(?:[a-z]\s+|\/\s*|\d{1,2}\s+|[*†‡§]\s*)/, '').trim();
  if (!t) return null;
  return { t: 'q', text: `Note.—${t}` };
};
/** Notes the layout could not tell from extracts (a small-type block that begins with a note
 *  mark) are made notes; marks left in the text where no note was placed are removed. */
function marrowNotesTidy(b) {
  let n = 0, m = 0;
  mapBlocks(b, (x) => {
    if ((x.t === 'q' && !/^Note\.—/.test(x.text) || typeof x === 'string') && /^(?:[a-z]\s+|\/)(?=[A-Z“"(])/.test(textOf(x))) { n++; return marrowNote(textOf(x)); }
    if (x.t === 'q' && /^(Evan|Nom|Neo|Ant|Nomol)\.\s/.test(x.text)) return x.text; // dialogue set in small type by mistake
    if (typeof x === 'string') {
      const t = x.replace(/([,;:.”’)])\s?\/\s(?=[a-z])/g, '$1 ').replace(/(?<=[a-z,;:”’)])\s([b-hj-np-uw-z])(?=\s+[a-z]|[,;:.]\s)/g, () => { m++; return ''; });
      return t;
    }
    return x;
  });
  console.log(`  notes recognised: ${n}; stray note marks removed: ${m}`);
}
BOOKS.push({
  id: 'marrow-of-modern-divinity', kind: 'ocr', title: 'The Marrow of Modern Divinity, with Notes by Thomas Boston', author: 'Edward Fisher', year: 1645, category: 'theology',
  description: `The dialogue between Evangelista, a minister of the gospel, Nomista, a legalist, Antinomista, an antinomian, and Neophitus, a young Christian, on the covenant of works and the covenant of grace, the law of Christ and the soul's rest in God — with the second part on the ten commandments and the difference between law and gospel — and Thomas Boston's notes, which made it the text of the Marrow controversy; Boston's notes follow the passages they explain. ${SCAN} the 1850 Aberdeen edition (Boston's Whole Works, vol. 7), checked against a second copy.`,
  source: 'https://archive.org/details/wholeworksoflate07bost', ia: 'wholeworksoflate07bost', witness: ['wholeworkslater10bostgoog', 'marrowofmode00fish', 'marrowofmodern00fish'], confusables: true,
  layout: { anchorNotes: true, verse: false, heads: ['The Marrow of', 'Modern Divinity', 'Preface', 'Recommendations', 'Dedication', 'To the Reader'], noteMark: /^\s*(?:[a-z/]\s+[A-Z"“(]|\d{1,2}\s+[A-Z"“(]|[*†‡§])/ },
  notes: marrowNote, chunk: 70000,
  from: "^MR\\.\\s+CARYL", to: '^APPENDIX\\.?\\s*$', toAfter: '^THE\\s+DIFFERENCE\\s+BETWEEN\\s+THE\\s+LAW',
  prep: (t) => smartenQuotes(dropHeadsLoose(dropRunningHeads(t))),
  chapters: [
    { find: '', re: "^MR\\.\\s+CARYL", title: "Mr. Caryl's Recommendation and Imprimatur" },
    { find: '', re: '^PREFACE\\.?\\s*$', title: 'Preface' },
    { find: '', re: '^ADVERTISEMENT\\.?\\s*$', title: 'Advertisement' },
    { find: '', re: '^RECOMMENDATIONS\\.?\\s*$', title: 'Recommendations' },
    { find: '', re: '^HON\\.?\\s+COLONEL\\s+JOHN\\s+DOWNES', title: 'The Epistle Dedicatory, to Colonel John Downes', dropAbove: '^(TO\\s+THE\\s+RIGHT|RIGHT|THE)\\b.*' },
    { find: '', re: '^To\\s+all\\s+such\\s+Humble-hearted\\s+Readers', lower: true, mixed: true, title: 'To the Reader' },
    { find: '', re: '^INTRODUCTION\\.?\\s*$', title: 'Part I. Introduction' },
    { find: '', re: '^CHAPTER\\s+I\\.?\\s*$', title: 'Chapter I. Of the Law, or Covenant of Works' },
    { find: '', re: '^CHAPTER\\s+II\\.?\\s*$', title: 'Chapter II. Of the Law of Faith, or Covenant of Grace — Section I. Of the Eternal Purpose of Grace' },
    { find: '', re: '^SECT\\.?\\s+II\\.?\\s*[—-]+\\s*OF\\s+THE\\s+PROMISE', title: 'Chapter II, Section II. Of the Promise' },
    { find: '', re: '^SECT\\.?\\s+III\\.?\\s*[—-]+\\s*OF\\s+THE\\s+PERFORMANCE', title: 'Chapter II, Section III. Of the Performance of the Promise' },
    { find: '', re: '^CHAPTER\\s+III\\.?\\s*$', title: 'Chapter III. Of the Law of Christ' },
    { find: '', re: '^CHAPTER\\s+IV\\.?\\s*$', title: "Chapter IV. Of the Heart's Happiness, or Soul's Rest" },
    { find: '', re: '^CONCLUSION\\.?\\s*$', title: 'The Conclusion' },
    { find: '', re: '^RIGHT\\s+HON\\.?\\s+JOHN\\s+WARNER', title: 'Part II. The Epistle Dedicatory, to John Warner, Lord Mayor of London', dropAbove: '^(THE|MARROW|PART\\s+SECOND\\.?|TO\\s+THE|".*Tim\\.\\s+i\\.\\s+8\\.?)$' },
    { find: '', re: '^The\\s+Author\\s+to\\s+the\\s+Well', mixed: true, title: 'Part II. The Author to the Well-Affected Reader' },
    { find: '', re: '^PART\\s+SE\\s*COND', title: 'Part II. Introduction' },
    ...['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'].map((n, i) => ({ find: '', re: `^COMMANDMENT\\s+${romanOcr(roman(i + 1))}\\.?\\s*$`, title: `Part II. The ${n} Commandment` })),
    { find: '', re: '^THE\\s+USE\\s+OF\\s+THE\\s+LAW\\.?\\s*$', title: 'Part II. The Use of the Law' },
    { find: '', re: '^THE\\s+DIFFERENCE\\s+BETWEEN\\s+THE\\s+LAW', title: 'The Difference between the Law and the Gospel' },
  ],
  fix: (b) => {
    replaceAll(b, [[/(?:^|\s)(?:THE|The)\s+MARROW\s+OF\s+(?=[a-z])/g, ' '], [/\s*MODERN\s+DIVINITY\.?\s+(?=[a-z])/g, ' '], [/^\s+|\s+$/g, '']]);
    scanTidy(b);
    scanTidy2(b, { keepRefs: true });
    dropJunkBlocks(b);
    marrowNotesTidy(b);
    joinAcrossNotes(b);
    let dly = 0;
    replaceAll(b, [[/\bNorn\.(?=\s)/g, 'Nom.'], [/\bEvangei\.ista\b/g, 'Evangelista'], [/\bNoMOLOGiSTA\b/g, 'Nomologista'], [/\bNomologists, a Pratler/g, 'Nomologista, a Pratler'],
      [/^in\. And whereas the third/, 'iii. And whereas the third'], [/^vn\. And whereas/, 'vii. And whereas'], [/^vni\. And whereas/, 'viii. And whereas'],
      [/^dly, We are to consider/, () => `${['2', '3'][dly++] || ''}dly, We are to consider`], [/\{\.Or\.\)/g, '(Or.)'], [/^Note\.—dEven so/, 'Note.—Even so'], [/\bvvoid\b/g, 'word']]);
  },
});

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
