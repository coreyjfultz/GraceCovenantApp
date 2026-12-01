#!/usr/bin/env node
/**
 * build-library-later-writers.mjs — Library books by 18th- and 19th-century evangelical and
 * Reformed writers: Jonathan Edwards, Philip Doddridge, C. H. Spurgeon, John Howie, Legh
 * Richmond, Charles Bridges, the Alexanders, Austin Phelps, Samuel Miller, Octavius Winslow,
 * John Angell James, B. B. Warfield, R. M. M'Cheyne and others (the books for ministers —
 * Bridges, Spurgeon's Lectures to My Students, Warfield, J. A. James, M'Cheyne's Remains — are
 * near the end, with their own OCR clean-ups: footnote marks, KJV verse headings, quote marks).
 *
 *   node scripts/content/build-library-later-writers.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>      where the downloaded sources are kept (default .cache/raw-books-5). Missing
 *                 files are downloaded there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *
 * Three kinds of source:
 *   ccel  CCEL ThML, converted with ccel-to-library.mjs (several CCEL files or parts of one
 *         large file, e.g. a volume of Edwards's Works, can make one book)
 *   text  Project Gutenberg plain text (from the gutenberg.pglaf.org mirror), converted with
 *         text-to-library.mjs after removing the Gutenberg italics/bold marks
 *   ocr   archive.org "_djvu.txt" OCR of pre-1928 printings, converted with
 *         text-to-library.mjs --ocr. A second scan (`witness`) is aligned word by word and a
 *         word that is not a dictionary word in the first scan is replaced by the second
 *         scan's reading when that one is.
 *
 * The OCR, vocabulary and Bible-text helpers are the same as in
 * build-library-ryle-boston-baxter-perkins.mjs.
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
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-5'));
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
  let lines = readFileSync(src, encoding).replace(/\r/g, '').split('\n');
  if (spec.from) { const i = lines.findIndex((l) => new RegExp(spec.from).test(l.trim())); if (i < 0) throw new Error(`${spec.id}: --from not found`); lines = lines.slice(i); }
  if (spec.to) {
    // spec.toAfter: look for the end only after this line (e.g. past a table of contents)
    const s0 = spec.toAfter ? Math.max(1, lines.findIndex((l) => new RegExp(spec.toAfter).test(l.trim()))) : 1;
    const re = new RegExp(spec.to); const i = lines.findIndex((l, k) => k >= s0 && re.test(l.trim())); if (i > 0) lines = lines.slice(0, i);
  }
  // chapter anchors
  let pos = 0;
  const titles = [];
  for (const [k, ch] of spec.chapters.entries()) {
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
      if (t.length < 70 && ws.length >= 3 && ws.filter((w) => !modernVocab().has(w.toLowerCase())).length / ws.length > 0.6) return '';
      return l.replace(/[<>■^\\|]/g, '');
    });
  }
  // footnotes: a paragraph that begins with a footnote mark
  const out = [];
  let para = [];
  const flush = () => {
    const isNote = spec.footnotes !== false && ((spec.noteRe ? new RegExp(spec.noteRe) : /^\s*([*^†‡§¶]|\*\s?\*|t|f)\s+["“A-Z(]/).test(para[0]) || (spec.footnoteRe && new RegExp(spec.footnoteRe).test(para[0])));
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
  const { text, titles } = prepareOcr(spec);
  const tmpTxt = join(RAW, 'work', `${spec.id}.txt`);
  const tmpBook = join(RAW, 'work', `${spec.id}.book`);
  mkdirSync(dirname(tmpTxt), { recursive: true });
  writeFileSync(tmpTxt, text);
  execFileSync('node', [TEXT, tmpTxt, '--id', spec.id, '--ocr', '--chapter', '^@@CHAPTER', '--titles', titles.join('|'), '--min-chars', '50', '--out', tmpBook, ...(spec.drop ? ['--drop', spec.drop] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
  const b = readJson(tmpBook);
  const book = { ...spec, chapters: b.chapters };
  mapBlocks(book, (x) => {
    const t = ocrTidy(textOf(x));
    if (!t || /^[\W\d]{0,3}$/.test(t)) return null;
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

// ═════════════════════════════ Project Gutenberg text, CCEL ═════════════════════════════
function buildText(spec) {
  const { text, titles } = prepareOcr({ ...spec, footnotes: false, keepIndent: true }, gutSrc(spec.gut), spec.encoding || 'utf8');
  // Gutenberg conventions: _italic_, =bold=, -- for a dash; an indented paragraph is a quotation
  const marked = text.split(/\n\s*\n/).map((p) => {
    const ls = p.split('\n').filter((l) => l.trim());
    const quote = ls.length && ls.every((l) => /^ {4,}\S/.test(l)) && !/^\s*@@/.test(ls[0]);
    const body = ls.map((l) => l.trim()).join('\n').replace(/_([^_]+)_/g, '$1').replace(/=([^=\n]+)=/g, '$1').replace(/--/g, '—');
    return quote ? '⟦q⟧' + body : body;
  }).join('\n\n');
  const tmpTxt = join(RAW, 'work', `${spec.id}.txt`);
  const tmpBook = join(RAW, 'work', `${spec.id}.book`);
  mkdirSync(dirname(tmpTxt), { recursive: true });
  writeFileSync(tmpTxt, marked);
  execFileSync('node', [TEXT, tmpTxt, '--id', spec.id, '--chapter', '^@@CHAPTER', '--titles', titles.join('|'), '--min-chars', '50', '--out', tmpBook], { stdio: ['ignore', 'ignore', 'inherit'] });
  const book = { ...spec, chapters: readJson(tmpBook).chapters };
  mapBlocks(book, (x) => {
    const raw0 = textOf(x);
    const isQ = raw0.startsWith('⟦q⟧');
    const t = smartQuotes(isQ ? raw0.slice(3).trim() : raw0).replace(/\s*—\s*/g, '—');
    if (isQ) return isCaps(t) && t.length < 160 ? { t: 'h', text: t } : { t: 'q', text: t };
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  for (const c of book.chapters) {
    const f = c.blocks[0];
    if (f && f.t === 'h' && normHead(c.title).includes(normHead(f.text).slice(0, 25))) c.blocks.shift();
  }
  // a text followed by its reference on a line of its own
  for (const c of book.chapters) {
    const [a, r] = c.blocks;
    if (a?.t === 'q' && r?.t === 'q' && /^\d?\s*[A-Z][a-z]+\.? [ivxlc]+\.? [\d, -]+\.?$/.test(r.text)) { c.blocks.splice(0, 2, { t: 'q', text: `${a.text}—${r.text}` }); }
  }
  if (spec.sigFirst) for (const c of book.chapters) { if (c.blocks[0]?.t === 'q' && /[—-]\s*\d?\s*[A-Z][a-z]+\.? [ivxlc]+\.? \d/.test(c.blocks[0].text)) c.blocks[0] = { t: 'sig', text: c.blocks[0].text.replace(/[”"]?\s*—\s*(?=\d?\s*[A-Z][a-z]+\.? [ivxlc]+)/, (m) => (m.includes('”') ? '” — ' : ' — ')) }; else sigFirst(c); }
  if (spec.fix) spec.fix(book);
  return book;
}


/** One or more CCEL files (or parts of them, with --only) converted and joined into one book. */
function buildCcel(spec) {
  const parts = Array.isArray(spec.ccel) ? spec.ccel : [{ work: spec.ccel, flags: spec.flags }];
  const chapters = [];
  for (const [i, p] of parts.entries()) {
    const tmpBook = join(RAW, 'work', `${spec.id}.${i}.book`);
    mkdirSync(dirname(tmpBook), { recursive: true });
    execFileSync('node', [CCEL, ccelSrc(p.work), '--id', spec.id, '--out', tmpBook, ...(p.flags || [])], { stdio: ['ignore', 'ignore', 'inherit'] });
    const cs = readJson(tmpBook).chapters;
    if (p.fix) p.fix(cs);
    chapters.push(...cs);
  }
  const book = { ...spec, chapters };
  if (spec.sigFirst) for (const c of book.chapters) sigFirst(c);
  if (spec.fix) spec.fix(book);
  return book;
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

// ═════════════════════════════ the books ═════════════════════════════
const BOOKS = [];

// ───────────── C. H. Spurgeon: The New Park Street Pulpit, vols. 4–6 (CCEL) ─────────────
// Same structure as spurgeon-sermons-vol-1…3 (build-starter-library.mjs).
function spurgeonFix(b) {
  for (const c of b.chapters) {
    // publisher's advertisements printed after some sermons
    const ad = c.blocks.findIndex((x) => /^Just published\b/.test(textOf(x)));
    if (ad > 0) c.blocks.length = ad;
  }
  mapBlocks(b, (x) => {
    const t = OCR_DIGIT_L(textOf(x)).replace(/¨~/g, '').replace(/(?<=\S)ù(?=\S)/g, '—').replace(/\s{2,}/g, ' ');
    if (/^[\s.]*$/.test(t)) return null;
    return typeof x === 'string' ? t : { ...x, text: t };
  });
}
BOOKS.push(
  {
    id: 'spurgeon-sermons-vol-4', kind: 'ccel', title: 'The New Park Street Pulpit, Volume 4 (1858)', author: 'C. H. Spurgeon', year: 1858, category: 'sermons',
    description: 'Spurgeon\'s sermons from 1858, preached at the Music Hall, Royal Surrey Gardens, including "The Destroyer Destroyed," "The Sympathy of the Two Worlds," "A Lecture for Little-Faith," "The New Heart" and "His Name—Wonderful!"',
    source: 'https://www.ccel.org/ccel/spurgeon/sermons04.html', ccel: 'spurgeon/sermons04', flags: ['--sermons'], fix: spurgeonFix,
  },
  {
    id: 'spurgeon-sermons-vol-5', kind: 'ccel', title: 'The New Park Street Pulpit, Volume 5 (1859)', author: 'C. H. Spurgeon', year: 1859, category: 'sermons',
    description: 'Spurgeon\'s sermons from 1859, including "Compel Them to Come In," "Corn in Egypt," "A Vision of the Latter-Day Glories," "The Blood of the Everlasting Covenant" and "The Chaff Driven Away."',
    source: 'https://www.ccel.org/ccel/spurgeon/sermons05.html', ccel: 'spurgeon/sermons05', flags: ['--sermons'], fix: spurgeonFix,
  },
  {
    id: 'spurgeon-sermons-vol-6', kind: 'ccel', title: 'The New Park Street Pulpit, Volume 6 (1860)', author: 'C. H. Spurgeon', year: 1860, category: 'sermons',
    description: 'Spurgeon\'s sermons from 1860, the last volume of the New Park Street Pulpit, including "A Woman\'s Memorial," "Let Us Pray," "Reigning Grace," "Vile Ingratitude!" and "Love to Jesus."',
    source: 'https://www.ccel.org/ccel/spurgeon/sermons06.html', ccel: 'spurgeon/sermons06', flags: ['--sermons'], fix: spurgeonFix,
  },
);

// ───────────── Jonathan Edwards (CCEL) ─────────────
BOOKS.push(
  {
    id: 'edwards-religious-affections', kind: 'ccel', title: 'A Treatise Concerning Religious Affections', author: 'Jonathan Edwards', year: 1746, category: 'theology',
    description: 'Edwards\'s searching study, written after the Great Awakening, of what true religion is: the nature and importance of the affections, twelve things that are no sure sign either way, and the twelve distinguishing signs of truly gracious and holy affections.',
    source: 'https://www.ccel.org/ccel/edwards/affections.html', ccel: 'edwards/affections', flags: ['--level', '2', '--skip', '^acknowledgements$'],
    fix: (b) => {
      mapBlocks(b, (x) => { const t = textOf(x).replace(/&c;/g, '&c.'); return typeof x === 'string' ? t : { ...x, text: t }; });
      for (const c of b.chapters) {
        c.title = c.title.replace(/^Part (I+)\. /, 'Part $1: ').replace(/^Part III$/, 'Part III: Showing What Are Distinguishing Signs of Truly Gracious and Holy Affections').replace(/, or that they are Not$/, ', or that they are not');
      }
    },
  },
  {
    id: 'edwards-faithful-narrative', kind: 'ccel', title: 'A Faithful Narrative of the Surprising Work of God', author: 'Jonathan Edwards', year: 1737, category: 'biography',
    description: 'Edwards\'s account of the revival at Northampton in 1734–35: how it began, the manner of the conversions, and the stories of Abigail Hutchinson and four-year-old Phebe Bartlet, with the preface by Isaac Watts and John Guyse. Text of the 1834 Works.',
    source: 'https://www.ccel.org/ccel/edwards/works1.html', ccel: [{ work: 'edwards/works1', flags: ['--only', 'viii', '--level', '2'] }],
    fix: (b) => { b.chapters[0].title = 'Preface, by Isaac Watts and John Guyse'; for (const c of b.chapters) c.title = c.title.replace(/^SECTION ([IVX]+)\. (.)/, (m, n, a) => `Section ${n}. ${a.toUpperCase()}`); },
  },
  {
    id: 'edwards-life-of-brainerd', kind: 'ccel', title: 'The Life and Diary of David Brainerd', author: 'Jonathan Edwards', year: 1749, category: 'biography',
    description: 'Edwards\'s life of the young missionary to the American Indians, told largely in Brainerd\'s own diary, with Brainerd\'s public Journal of the awakening among the Indians at Crossweeksung (1745–46), his letters and papers, and Edwards\'s reflections. Text of the 1834 Works.',
    source: 'https://www.ccel.org/ccel/edwards/works2.html', ccel: [{ work: 'edwards/works2', flags: ['--only', 'ix.i,ix.iii,ix.iv,ix.v,ix.vi,ix.ix,ix.x,ix.xii', '--level', '3'] }],
    fix: (b) => {
      const cs = b.chapters;
      for (const c of cs) {
        if (c.blocks[0]?.t === 'h' && /^Part [IVX]+$/i.test(c.blocks[0].text)) c.blocks.shift();
        c.title = c.title.replace(/^VIII\. Life and Diary of the Rev\. Davi: /, '')
          .replace(/^PART ([IVX]+)\. /, 'Part $1. ').replace(/^SECTION ([IVX]+)\. /, 'Section $1. ').replace(/^Letter ([IVX]+)\. [IVX]+\. /, 'Letter $1. ');
      }
      // name the parts by where they sit in the book
      const at = (re) => cs.findIndex((c) => re.test(c.title));
      cs[0].title = "Edwards's Preface";
      const j = at(/^Part I\. The Rise and Progress/);
      cs[j - 2].title = "Brainerd's Journal: Advertisement"; cs[j - 1].title = "Brainerd's Journal: Preface";
      cs[j].title = "Brainerd's Journal, Part I (June–November 1745)"; cs[j + 1].title = "Brainerd's Journal, Part II (November 1745–June 1746)";
      for (let k = j + 2; k < cs.length; k++) if (/^Section/.test(cs[k].title)) cs[k].title = (k < at(/^Second Appendix/) ? 'First Appendix, ' : 'Second Appendix, ') + cs[k].title;
      const adv = cs.findIndex((c, k) => k > j && c.title === 'Advertisement'); if (adv > 0) cs[adv].title = "Brainerd's Remains: Advertisement";
      for (const c of cs) if (/^[IVX]+\. (Scheme|Thoughts|Some signs)/.test(c.title)) c.title = 'Detached Papers, ' + c.title;
      const last = cs[cs.length - 1]; if (!/Reflections/.test(last.title)) last.title = "Edwards's Reflections and Observations on Brainerd's Life";
    },
  },
);

// ───────────── Philip Doddridge (CCEL; American Tract Society edition) ─────────────
BOOKS.push({
  id: 'doddridge-rise-and-progress', kind: 'ccel', title: 'The Rise and Progress of Religion in the Soul', author: 'Philip Doddridge', year: 1745, category: 'devotional',
  description: 'Doddridge\'s classic course of practical addresses, planned by Isaac Watts, that leads the reader from careless sin through conviction, faith and self-dedication to the mature Christian life and a peaceful death, each chapter closing with a prayer.',
  source: 'https://www.ccel.org/ccel/doddridge/rise.html', ccel: 'doddridge/rise',
  fix: (b) => {
    const cs = b.chapters;
    cs[0].title = 'Preface'; if (cs[0].blocks[0]?.t === 'h') cs[0].blocks.shift();
    // the publisher's short biographical note and stereotype notice
    if (/^Postscript/.test(cs[cs.length - 1].title)) cs.pop();
    for (const c of cs) {
      if (c.blocks[0]?.t === 'h' && /^Chapter [IVXL]+$/i.test(c.blocks[0].text)) c.blocks.shift();
      c.title = c.title.replace(/^Chapter 1\./, 'Chapter I.').replace('Accound', 'Account').replace('Spirit of Go to', 'Spirit of God to').replace(/, And /, ', and ');
    }
    mapBlocks(b, (x) => { const t = OCR_DIGIT_L(textOf(x)).replace(/\bal1\b/g, 'all').replace(/able\. to add/, 'able to add'); return typeof x === 'string' ? t : { ...x, text: t }; });
  },
});

// ───────────── Project Gutenberg texts ─────────────
const chaps = (list) => list.map(([find, title, after]) => ({ find, title, after }));
/** First paragraph "REF.--text" (Gutenberg) → {t:'sig'} */
function refDashSig(c) {
  const f = c.blocks[0];
  if (typeof f !== 'string') return;
  const m = /^((?:\d\s*)?[A-Za-z]+\.?\s+[ivxlc]+\.\s*[\d\-–, ]+)\.?\s*—\s*(.+)$/i.exec(f);
  if (m && m[2].length < 600) c.blocks[0] = { t: 'sig', text: `“${m[2].replace(/[.,;:]$/, '')}.” — ${tidyRef(m[1])}`.replace(/([?!])\.”/, '$1”') };
}
BOOKS.push(
  {
    id: 'edwards-sermons', kind: 'text', title: 'Selected Sermons', author: 'Jonathan Edwards', year: 1741, category: 'sermons',
    description: 'Seven of Edwards\'s best-known sermons, from "God Glorified in Man\'s Dependence" (1731) and "A Divine and Supernatural Light" to "Sinners in the Hands of an Angry God" (1741) and his Farewell Sermon to Northampton (1750). Text of H. Norman Gardiner\'s 1904 edition (without the editor\'s introduction and notes).',
    source: 'https://www.gutenberg.org/ebooks/34632', gut: 34632,
    from: '^I$', to: '^NOTES$', prep: (t) => t.replace(/ deg\.(?=\s)/g, ''),
    chapters: [
      ['I', "God Glorified in Man's Dependence (1731)"], ['II', 'A Divine and Supernatural Light (1733)'], ['III', "Ruth's Resolution (1735)"], ['IV', 'The Many Mansions (1737)'],
      ['V', 'Sinners in the Hands of an Angry God (1741)'], ['VI', "A Strong Rod Broken and Withered (1748)"], ['VII', 'A Farewell Sermon (1750)'],
    ].map(([n, title]) => ({ find: '', re: `^${n}$`, title })),
    fix: (b) => {
      for (const c of b.chapters) {
        while (c.blocks[0] && (c.blocks[0].t === 'h' || (typeof c.blocks[0] === 'string' && isCaps(c.blocks[0])))) c.blocks.shift();
        if (typeof c.blocks[0] === 'string') c.blocks[0] = c.blocks[0].replace(/^MATT\. xvi\.—/, 'MATT. xvi. 17.—');
        refDashSig(c);
        arabicSigRef(c);
      }
      mapBlocks(b, (x) => { const t = textOf(x).replace(/\[Illustration[^\]]*\]/g, '').replace(/\[\d+\]/g, '').trim(); return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null; });
    },
  },
  {
    id: 'spurgeon-around-the-wicket-gate', kind: 'text', title: 'Around the Wicket Gate', author: 'C. H. Spurgeon', year: 1890, category: 'devotional',
    description: '"A friendly talk with seekers concerning faith in the Lord Jesus Christ": Spurgeon\'s short, urgent book for those who have come up to the gate of life but hesitate to enter, answering their fears and difficulties and pressing them to trust Christ at once.',
    source: 'https://www.gutenberg.org/ebooks/60669', gut: 60669,
    from: '^PREFACE\\.$', to: '^RELIGIOUS AND DEVOTIONAL BOOKS$',
    // the American publisher's preface and the contents
    prep: (t) => t.replace(/\nPREFACE TO THE AMERICAN EDITION\.[\s\S]*?\n(?=AWAKENING\.\n)/, '\n').replace(/\[Illustration\]/g, ''),
    chapters: chaps([['PREFACE', 'Preface'], ['AWAKENING', 'Awakening'], ['JESUS ONLY', 'Jesus Only'], ['FAITH IN THE PERSON OF THE LORD JESUS', 'Faith in the Person of the Lord Jesus'], ['FAITH VERY SIMPLE', 'Faith Very Simple'], ['FEARING TO BELIEVE', 'Fearing to Believe'], ['DIFFICULTY IN THE WAY OF BELIEVING', 'Difficulty in the Way of Believing'], ['A HELPFUL SURVEY', 'A Helpful Survey'], ['A REAL HINDRANCE', 'A Real Hindrance'], ['ON RAISING QUESTIONS', 'On Raising Questions'], ['WITHOUT FAITH NO SALVATION', 'Without Faith No Salvation'], ['TO THOSE WHO HAVE BELIEVED', 'To Those Who Have Believed']]),
    fix: (b) => { mapBlocks(b, (x) => (/^THE END\.?$|^\[Illustration[^\]]*\]$/i.test(textOf(x).trim()) ? null : x)); },
  },
  {
    id: 'richmond-annals-of-the-poor', kind: 'text', title: 'The Annals of the Poor', author: 'Legh Richmond', year: 1814, category: 'biography',
    description: 'Richmond\'s true stories of grace among the poor of the Isle of Wight, told by their pastor: "The Dairyman\'s Daughter," "The Negro Servant" and "The Young Cottager," with "The Cottage Conversation" and "A Visit to the Infirmary." Text of the 1900 Nelson edition.',
    source: 'https://www.gutenberg.org/ebooks/19671', gut: 19671,
    from: "^THE DAIRYMAN'S DAUGHTER\\.$", to: '^\\*\\*\\* END OF',
    chapters: [
      ...['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].map((n) => ({ find: '', re: `^PART ${n}\\.$`, title: `The Dairyman's Daughter, Part ${n}` })),
      ...['I', 'II', 'III'].map((n) => ({ find: '', re: `^PART ${n}\\.$`, title: `The Negro Servant, Part ${n}`, dropAbove: '^THE NEGRO SERVANT\\.$' })),
      ...['I', 'II', 'III', 'IV', 'V', 'VI'].map((n) => ({ find: '', re: `^PART ${n}\\.$`, title: `The Young Cottager, Part ${n}`, dropAbove: '^THE YOUNG COTTAGER\\.$' })),
      { find: '', re: '^THE COTTAGE CONVERSATION$', title: 'The Cottage Conversation' },
      { find: '', re: '^A VISIT TO THE INFIRMARY\\.$', title: 'A Visit to the Infirmary' },
    ],
    fix: (b) => {
      for (const c of b.chapters) while (c.blocks.length && /^(THE (NEGRO SERVANT|YOUNG COTTAGER)\.|THE END\.?)$/.test(textOf(c.blocks[c.blocks.length - 1]))) c.blocks.pop();
      for (const c of b.chapters) for (const x of c.blocks) if (x.t === 'h' && /^EPITAPH/.test(x.text)) x.text = titleCase(x.text);
      mapBlocks(b, (x) => (/^\{[^}]*\.jpg\}$/.test(textOf(x).trim()) ? null : x)); // picture captions
    },
  },
  {
    id: 'howie-scots-worthies', kind: 'text', title: 'The Scots Worthies', author: 'John Howie', year: 1775, category: 'biography',
    description: 'Howie of Lochgoin\'s lives of the Scottish reformers, ministers and Covenanter martyrs, from Patrick Hamilton (burned 1528) through Knox, Melville, Rutherford, Guthrie, Cameron, Cargill and Peden to James Renwick (executed 1688). Text of the second edition (Glasgow, 1781), without its appendix on the persecutors.',
    source: 'https://www.gutenberg.org/ebooks/28272', gut: 28272,
    from: '^THE PREFACE$', to: '^CONTENTS\\.$',
    prep: (t) => t.replace(/\[\d+\]/g, '').replace(/\{illegible\}/g, '[…]').replace(/\{([^}]*)\}/g, '$1').replace(/\^/g, '')
      .replace(/\nThe following BOOKS to be had[\s\S]*?\n(?=\s*THE\s*\n\s*LIVES AND CHARACTERS)/, '\n'),
    get chapters() {
      const lines = readFileSync(gutSrc(28272), 'utf8').replace(/\r/g, '').split('\n');
      const lives = lines.filter((l) => /^_The Li(fe|ves) of .*_/.test(l)).map((l) => l.replace(/\[\d+\]/g, '').replace(/^_|_\.?$|\._$/g, '').replace(/\^/g, '').replace(/\.$/, '').trim());
      const name = (h) => h.replace(/^The Li(fe|ves) of (the honourable )?/, '').replace(/^(Mr|Messrs)\. /, '').replace(/[A-Z][A-Z'.]+(?:\s+[A-Z][A-Z'.]+)*/g, (m) => m.split(/\s+/).map((w) => (/^[IVX]+\.?$/.test(w) ? w : w[0] + w.slice(1).toLowerCase().replace(/^'([a-z])/, (q, c) => `'${c.toUpperCase()}`).replace(/^(m'|mac)([a-z])/, (q, a, c) => a + c.toUpperCase()))).join(' ')).replace(/M'([a-z])/g, (q, c) => `M'${c.toUpperCase()}`).replace(/Rob\b\.?t?\.?/, 'Robert').replace(/\s+/g, ' ');
      return [
        { find: '', re: '^THE PREFACE$', title: "The Author's Preface" },
        { find: '', re: '^THE INTRODUCTION\\.$', title: 'Introduction: The Church in Scotland before the Reformation' },
        ...lives.map((h) => ({ find: '', mixed: true, re: `^_${h.slice(0, 18).replace(/[.^()]/g, '.')}`, title: name(h) })),
      ];
    },
    fix: (b) => {
      for (const c of b.chapters) while (c.blocks[0] && /^(_?The Li(fe|ves) of|THE\s*LIVES AND CHARACTERS|LIVES AND CHARACTERS|OF THE|SCOTS WORTHIES)/.test(textOf(c.blocks[0])) && textOf(c.blocks[0]).length < 120) c.blocks.shift();
      mapBlocks(b, (x) => {
        const t = textOf(x).replace(/\s*\[…\]\s*/g, ' […] ').replace(/\s+([,.;:])/g, '$1').replace(/&c;/g, '&c.').trim();
        if (/^(\*\s*)+$|^Finis\.?$/.test(t)) return null;
        return typeof x === 'string' ? t : { ...x, text: t };
      });
      for (const c of b.chapters) c.title = c.title.replace(/^Sir Robt\.? /, 'Sir Robert ').replace(/^Robert Trails$/, 'Robert Trail, Father and Son');
    },
  },
);

// ───────────── archive.org scans ─────────────
const SCAN = 'From a scan of';
/** A chapter that opens with an epigraph in capitals and its reference ("OH THAT I KNEW …" / "Job 23 : 3."). */
function capsEpigraph(c) {
  const [a, r] = c.blocks;
  const ta = textOf(a || ''), tr = textOf(r || '');
  const refRe = /^[—–-]?\s*((?:\d\s*)?[A-Z][a-z]+\.?\s*\d+\s*:\s*\d+(?:\s*[,-]\s*\d+)*)\.?$/;
  let text = null, ref = null;
  const inl = /^(.*?)\s*[—–-]+\s*((?:\d\s*)?[A-Z][a-z]+\.?\s*\d+\s*:\s*\d+(?:\s*[,-]\s*\d+)*)\.?$/.exec(ta);
  if (a && /[A-Z]{3}/.test(ta) && !/[a-z]{3}/.test(ta.replace(/[—–-].*$/, '')) && inl) { text = inl[1]; ref = inl[2]; c.blocks.splice(0, 1); }
  else if (a && isCaps(ta) && refRe.test(tr)) { text = ta; ref = refRe.exec(tr)[1]; c.blocks.splice(0, 2); }
  if (!text) return;
  const sentence = text.toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g, (m, p1, ch) => p1 + ch.toUpperCase()).replace(/\b(god|lord|i|israel|christ|jesus|thou)\b/g, (w) => (w === 'thou' ? w : w[0].toUpperCase() + w.slice(1)));
  c.blocks.unshift({ t: 'sig', text: `“${sentence.replace(/[.,;:]$/, '')}${/[?!]$/.test(sentence) ? '' : '.'}” — ${ref.replace(/\s*:\s*/, ':').replace(/\s+/g, ' ')}` });
}
BOOKS.push(
  {
    // Not built: the 1860 and 1861 scans both read poorly (about 3% misread words, chapter
    // epigraphs garbled), and cross-checking them leaves too many errors.
    skip: true,
    id: 'phelps-still-hour', kind: 'ocr', title: 'The Still Hour', author: 'Austin Phelps', year: 1859, category: 'devotional',
    description: `"Or, Communion with God": the Andover professor's short, searching meditations on why prayer is so often joyless and how the secret hour with God may be recovered — the absence of God in prayer, unhallowed prayer, faith, intensity, the aid of the Holy Spirit and the reality of Christ in prayer. ${SCAN} the 1860 Boston edition, checked against an 1861 printing.`,
    source: 'https://archive.org/details/stillhourorcommu00phel', ia: 'stillhourorcommu00phel', witness: ['thestillhourorco00pheluoft'],
    from: '^PREFATORY\\s+NOTE', to: '^\\^?\\s*THE\\s+END', drop: '^[IVXLm]+\\.?$|^[A-Z][A-Z]+\\.\\s+\\d+$',
    chapters: [
      { find: 'PREFATORY NOTE', title: 'Prefatory Note' },
      ...[['I', 'Absence of God in Prayer'], ['II', 'Unhallowed Prayer'], ['III', 'Romance in Prayer'], ['IV', 'Distrust in Prayer'], ['V', 'Faith in Prayer', '^AS\\s+A\\s+PRINCE'], ['VI', 'Specific and Intense Prayer', '^VI\\.?$'], ['VII', 'Temperament of Prayer'], ['VIII', 'Indolence in Prayer'], ['IX', 'Idolatry in Prayer'], ['X', 'Continuance in Prayer'], ['XI', 'Fragmentary Prayer'], ['XII', 'Aid of the Holy Spirit in Prayer'], ['XIII', 'Reality of Christ in Prayer'], ['XIV', 'Modern Habits of Prayer']]
        .map(([n, t, re]) => ({ find: '', re: re || `^${n}\\.$`, lower: /PRINCE/.test(re || ''), title: `${n}. ${t}`, after: n === 'I' ? '^THE\\s+STILL\\s+HOUR$' : undefined })),
    ],
    fix: (b) => { for (const c of b.chapters) capsEpigraph(c); },
  },
);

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
const lectures = (list, after) => list.map(([n, t], i) => ({ find: '', re: `^LECTU[RKE][EK]\\s+${n.replace(/I$/, '[IL1l]')}\\.?\\s*$`, title: `Lecture ${n}. ${t}`, after: i === 0 ? after : undefined }));
BOOKS.push(
  {
    id: 'edwards-charity-and-its-fruits', kind: 'ocr', title: 'Charity and Its Fruits', author: 'Jonathan Edwards', year: 1738, category: 'theology',
    description: `Edwards's sixteen lectures on 1 Corinthians 13, preached at Northampton in 1738 and first published from his manuscripts in 1852: Christian love as the sum of all grace, its fruits in the heart and life, and heaven as a world of love. ${SCAN} the 1852 New York edition, checked against a second copy.`,
    source: 'https://archive.org/details/charityitsfruits00edw', ia: 'charityitsfruits00edw', witness: ['charityanditsfr01edwagoog'],
    from: '^LECTURE\\s+XVI\\.', to: '^\\s*THE\\s+END', prep: (t) => dropRunningHeads(t),
    chapters: lectures([
      ['I', 'Charity, or Love, the Sum of All Virtue'], ['II', 'Charity More Excellent than the Extraordinary Gifts of the Spirit'], ['III', 'All that Can Be Done or Suffered Is in Vain without Charity'],
      ['IV', 'Charity Meek in Bearing Evil and Injuries'], ['V', 'Charity Cheerful and Free in Doing Good'], ['VI', 'The Spirit of Charity the Opposite of an Envious Spirit'],
      ['VII', 'The Spirit of Charity an Humble Spirit'], ['VIII', 'The Spirit of Charity the Opposite of a Selfish Spirit'], ['IX', 'The Spirit of Charity the Opposite of an Angry or Wrathful Spirit'],
      ['X', 'The Spirit of Charity the Opposite of a Censorious Spirit'], ['XI', 'All True Grace in the Heart Tends to Holy Practice in the Life'], ['XII', 'Charity Willing to Undergo All Sufferings for Christ'],
      ['XIII', 'All the Christian Graces Connected and Mutually Dependent'], ['XIV', 'Charity, or True Grace, Not to Be Overthrown by Opposition'], ['XV', 'The Holy Spirit Forever to Be Communicated to the Saints, in Charity or Love'],
      ['XVI', 'Heaven a World of Charity or Love'],
    ]),
    fix: (b) => {
      for (const c of b.chapters) {
        // the lecture's title in capitals, then the text
        while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift();
        sigFirst(c); mendSig(c);
      }
      mapBlocks(b, (x) => { const t = textOf(x).replace(/^Havingshown/, 'Having shown').replace(/^Havtng/, 'Having'); return typeof x === 'string' ? t : { ...x, text: t }; });
    },
  },
);

/** Roman numeral as OCR may read it (VI → VL, VII → Vn, XI → XL …) */
const romanOcr = (n) => n.replace(/II$/, '(?:II|n|U|ll|Il|1I|I1|IL|lL|il)').replace(/(?<!\(\?:)I(?![I|1nUl)])/g, '[IlL1]');
/** Chapters headed "CHAPTER I." etc.; list = [title, …] in order */
const chapterSpecs = (list, { word = 'CHAP[A-Z]*', after, numbered = true } = {}) => list.map((t, i) => ({ find: '', re: `^${word}\\.?\\s+${romanOcr(roman(i + 1))}\\.?\\s*$`, title: numbered ? `Chapter ${roman(i + 1)}. ${t}` : t, after: i === 0 ? after : undefined }));
BOOKS.push(
  {
    id: 'james-anxious-inquirer', kind: 'ocr', title: 'The Anxious Inquirer after Salvation Directed and Encouraged', author: 'John Angell James', year: 1834, category: 'devotional',
    description: `The Birmingham pastor's tender and plain guide for those awakened to concern about their souls: the reasonableness of that concern, repentance, faith, common mistakes, perplexities and discouragements, cautions and encouragements. ${SCAN} the American Tract Society edition (revised with the author's sanction), checked against a second copy.`,
    source: 'https://archive.org/details/anxiousinquirera01jame', ia: 'anxiousinquirera01jame', witness: ['anxiousinquirera00jamerich'],
    from: '^INTRODUCTION\\.$', to: '^PUBLICATIONS\\s+OF\\s+AMERICAN|^LIBRARY\\s+OF\\s+CONGRESS', prep: (t) => dropRunningHeads(t),
    chapters: [
      { find: 'INTRODUCTION', title: 'Introduction: Directions for the Profitable Reading of This Treatise' },
      ...chapterSpecs(['Deep Solicitude about Salvation Reasonable and Necessary', 'Religious Impressions, and the Importance of Retaining and Deepening Them', 'On the Importance of Gaining Scriptural Knowledge and Clear Views of Divine Truth', 'On Repentance', 'On Faith', 'Mistakes into Which Inquirers Are Apt to Fall', 'Perplexities Which Are Often Felt by Inquirers', 'Discouragements at the Commencement of a Religious Course', 'Cautions', 'Encouragements']),
    ],
    fix: scanTidy,
  },
  {
    id: 'alexander-religious-experience', kind: 'ocr', title: 'Thoughts on Religious Experience', author: 'Archibald Alexander', year: 1841, category: 'devotional',
    description: `The first professor of Princeton Seminary on the work of grace in the soul, drawn from fifty years of pastoral observation: early impressions, conviction and the new birth, melancholy, assurance, the spiritual conflict, growth in grace, backsliding, and the deathbeds of believers. ${SCAN} the 1844 Philadelphia edition, checked against a second copy.`,
    source: 'https://archive.org/details/thoughtsonreligi00alexuoft', ia: 'thoughtsonreligi00alexuoft', witness: ['thoughtsonreligi1844alex'],
    from: '^PREFACE\\.$', to: '^\\s*THE\\s+END', prep: (t) => dropRunningHeads(t),
    chapters: [
      { find: '', re: '^PREFACE\\.$', title: 'Preface' },
      { find: 'ADVERTISEMENT', title: 'Advertisement' },
      ...chapterSpecs(['Early Religious Impressions', 'Piety in Children; the Progress of Conviction', 'The New Birth and Its Evidences; Diversities of Experience', 'Temperament and Melancholy', 'The Effect of Sympathy', 'Erroneous and Correct Views of Regeneration; the Operations of Faith', 'Dreams and Visions; the Conversion of a Blind Infidel', 'Religious Conversation; the Experience of Halyburton', 'Christian Experience of R. C.; Sir Richard Hill', 'Imperfect Sanctification; the Spiritual Warfare', 'Narratives of a Clergyman and a Young Officer', "The Spiritual Conflict; Satan's Temptations; Evil Thoughts", 'Growth in Grace', 'Backsliding; the Backslider Restored', 'The Rich Man and the Poor; the Trials of Believers', 'The Deathbed of the Believer', 'Deathbed Exercises of Andrew Rivet', 'Deathbed Exercises of Thomas Halyburton', 'Dying Experiences of John Janeway, Edward Payson and Samuel Finley', 'Remarks on Deathbed Exercises', 'Deathbed Exercises of Baxter and Thomas Scott', 'Preparation for Death; the State of the Soul after Death']),
      { find: '', re: '^PRAYER$', title: 'A Prayer for One Who Feels That He Is Approaching the Borders of Another World' },
      { find: 'COUNSELS OF THE AGED TO THE YOUNG', title: 'Counsels of the Aged to the Young' },
    ],
    fix: (b) => {
      scanTidy(b);
      // each chapter opens with its summary from the table of contents: keep it as a heading
      for (const c of b.chapters) if (/^Chapter/.test(c.title) && typeof c.blocks[0] === 'string' && (/—/.test(c.blocks[0]) || c.blocks[0].length < 120) && c.blocks[0].length < 400) c.blocks[0] = { t: 'h', text: c.blocks[0].replace(/^IVexperiences/, 'Dying experiences').replace(/Hinderancea/, 'Hinderances').replace(/- Narrative/, '—Narrative') };
      mapBlocks(b, (x) => (typeof x === 'string' ? x.replace(/^Tpropose\b/, 'I propose') : x));
    },
  },
);

BOOKS.push({
  id: 'spurgeon-soul-winner', kind: 'ocr', title: 'The Soul-Winner', author: 'C. H. Spurgeon', year: 1895, category: 'theology',
  description: `"How to lead sinners to the Saviour": Spurgeon's lectures to the students of the Pastors' College on winning souls — what it is, the qualifications Godward and manward, sermons likely to win souls, obstacles — with his addresses to Sunday-school teachers and sermons on the same theme, published after his death. ${SCAN} the 1895 New York edition, checked against a second copy.`,
  source: 'https://archive.org/details/soulwinnerorhowt00spur', ia: 'soulwinnerorhowt00spur', witness: ['soulwinner0000chsp'],
  from: '^PREFATORY\\s+NOTE\\.?$', to: '^\\s*THE\\s+END|^Books\\s+by|^BY\\s+THE\\s+SAME|^FLEMING\\s+H', prep: (t) => dropRunningHeads(t),
  chapters: [
    { find: 'PREFATORY NOTE', title: 'Prefatory Note' },
    ...[['^WHAT\\s+IS\\s+IT\\s+TO\\s+WIN', 'I. What Is It to Win a Soul?'], ['^QUALIFICATIONS\\s+FOR\\s+SOUL-W[lI]NN[lI]NG\\s*$', 'II. Qualifications for Soul-Winning—Godward'], ['^QUALIFICATIONS\\s+FOR\\s+SOUL-W[lI]NN[lI]NG\\s*$', 'III. Qualifications for Soul-Winning—Manward'],
      ['^SERMONS\\s+LIKELY\\s+TO\\s+WIN\\s+SOULS', 'IV. Sermons Likely to Win Souls'], ['^OBSTACLES\\s+TO\\s+SOUL', 'V. Obstacles to Soul-Winning'], ['^HOW\\s+TO\\s+INDUCE', 'VI. How to Induce Our People to Win Souls'],
      ['^HOW\\s+TO\\s+RAISE\\s+THE\\s+DEAD', 'VII. How to Raise the Dead'], ['^HOW\\s+TO\\s+WIN\\s+SOULS\\s+FOR', 'VIII. How to Win Souls for Christ'], ['^THE\\s+COST\\s+OF\\s+BEING', 'IX. The Cost of Being a Soul-Winner'],
      ["^THE\\s+SOUL-WINNER'S\\s+REWARD", "X. The Soul-Winner's Reward"], ["^THE\\s+SOUL-WINNER'S\\s+LIFE", "XI. The Soul-Winner's Life and Work"], ['^SOUL[\\s-]+WINNING\\s+EXPLAINED', 'XII. Soul-Winning Explained'],
      ['^SOUL-SAVING\\s+OUR\\s+ONE', 'XIII. Soul-Saving Our One Business'], ['^INSTRUCTION\\s+IN\\s+SOUL', 'XIV. Instruction in Soul-Winning'], ['^ENCOURAGEMENT\\s+TO\\s+SOUL', 'XV. Encouragement to Soul-Winners']]
      .map(([re, title]) => ({ find: '', re, title })),
  ],
  fix: (b) => { scanTidy(b); for (const c of b.chapters) { sigFirst(c); mendSig(c); } },
});

BOOKS.push({
  id: 'bonar-memoir-of-mcheyne', kind: 'ocr', title: "Memoir of the Rev. Robert Murray M'Cheyne", author: 'Andrew A. Bonar', year: 1844, category: 'biography',
  description: `Andrew Bonar's life of his friend, the young minister of St Peter's, Dundee (1813–1843), drawn largely from M'Cheyne's own diary and letters: his conversion and preparation, his ministry, the mission of inquiry to the Jews of Palestine, the revival of 1839 and his early death. ${SCAN} the 1848 Dundee edition of the Memoir and Remains (the Memoir only), checked against a second copy.`,
  source: 'https://archive.org/details/memoirremainsofr00mche_0', ia: 'memoirremainsofr00mche_0', witness: ['memoirremainsofr00mche'], confusables: true,
  from: '^PREFACE\\s+TO\\s+THE\\s+FIRST', to: '^LETTERS\\.?$', toAfter: '^CHAPTER\\s+VI\\.$', prep: (t) => dropRunningHeads(t),
  chapters: [
    { find: 'PREFACE TO THE FIRST EDITION', title: 'Preface to the First Edition' },
    { find: 'PREFACE TO THE SECOND EDITION', title: 'Preface to the Second Edition' },
    ...chapterSpecs(['His Youth, and Preparation for the Ministry', 'His Labours in the Vineyard before Ordination', 'First Years of Labour in Dundee', 'His Mission to Palestine and the Jews', 'Days of Revival', 'The Latter Days of His Ministry'], { after: '^MEMOIR\\.?$' }),
  ],
  fix: (b) => {
    scanTidy(b);
    // the contents page sits between the second preface and the Memoir
    const p2 = b.chapters[1]; const k = p2.blocks.findIndex((x) => /^(CONTENTS|Page|MEMOIR)\.?$/i.test(textOf(x).trim())); if (k > 0) p2.blocks.length = k;
    mapBlocks(b, (x) => {
      const t = textOf(x).replace(/\bM[f'’]?[Cc]heyne\b/g, 'M’Cheyne').replace(/\b(?<![A-Za-z])esus\b/g, 'Jesus').replace(/\b(?<![A-Za-z])erusalem\b/g, 'Jerusalem').replace(/\bwras\b/g, 'was')
        .replace(/^M Ye know, (.*?) 1 have /, '“Ye know, $1 I have ').replace(/^Ills MISSION TO PALESTINE AND THE JEWS\. /, '“').replace(/spring1 up/, 'spring up').replace(/courses\/'—/, 'courses.’—')
        .replace(/(his work\.”—John)$/, '$1 iv. 34.')
        .replace(/^Collage, March/, 'Collace, March').replace(/^Fils people/, 'His people').replace(/^7 meat is/, '“My meat is').replace(/\bw7as\b/g, 'was').replace(/\bhi9\b/g, 'his');
      return typeof x === 'string' ? t : { ...x, text: t };
    });
    for (const c of b.chapters) { const f = c.blocks[0]; if (typeof f === 'string' && /^[“"‘]/.test(f) && /—\s*(\d\s*)?[A-Z][a-z]+[.,]?\s*[ivxlc\d]+/.test(f) && f.length < 300) c.blocks[0] = { t: 'q', text: f }; }
  },
});

BOOKS.push({
  id: 'alexander-family-worship', kind: 'ocr', title: 'Thoughts on Family-Worship', author: 'James W. Alexander', year: 1847, category: 'devotional',
  description: `J. W. Alexander's warm and practical case for daily worship in the home: its warrant and history, its influence on parents, children, servants, guests, the church, the nation and posterity, with directions for Scripture reading, psalmody and prayer, and answers to objections. ${SCAN} the 1847 Philadelphia edition, checked against a second copy.`,
  source: 'https://archive.org/details/thoughtsonfamily00alex', ia: 'thoughtsonfamily00alex', witness: ['thoughtsonfamily00alexuoft'],
  from: '^PREFACE\\.$', to: '^\\s*THE\\s+END', prep: (t) => dropRunningHeads(t),
  chapters: [
    { find: '', re: '^PREFACE\\.$', title: 'Preface' },
    ...chapterSpecs(['The Nature, Warrant and History of Family-Worship', 'The Influence of Family-Worship on Individual Piety', 'The Influence of Family-Worship on Parents', 'The Influence of Family-Worship on Children', 'The Influence of Family-Worship on Domestics', 'Family-Worship as a Means of Intellectual Improvement', 'The Influence of Family-Worship on Domestic Harmony and Love', 'The Influence of Family-Worship on a Household in Affliction', 'The Influence of Family-Worship on Visitors, Guests and Neighbours', 'The Influence of Family-Worship in Perpetuating Sound Doctrine', 'The Influence of Family-Worship on the Church', 'The Influence of Family-Worship on the Commonwealth', 'The Influence of Family-Worship on Posterity', 'Practical Directions as to the Mode of Conducting Family-Worship', 'The Reading of Scripture as a Part of Family-Worship', 'Psalmody as a Part of Family-Worship', 'The Householder Exhorted to the Duty of Family-Worship', 'Difficulties and Objections; Conclusion'], { after: '^FAMILY-WO' }),
  ],
  fix: (b) => {
    scanTidy(b);
    const pre = b.chapters[0]; const k = pre.blocks.findIndex((x) => /^(CONTENTS|Page|Pa.?[nrs]?)\.?$/i.test(textOf(x).trim()) || (x.t === 'h' && /^Chapter/i.test(x.text)) || /Family-?\s?Worship.{0,40}\d+$/.test(textOf(x))); if (k > 0) pre.blocks.length = k;
    mapBlocks(b, (x) => { const t = textOf(x).replace(/\b([Ff])amily-?\s?([Ww])orship/g, (m, f, w) => `${f}amily-${w}orship`).replace(/\b([Ff])amily(prayer|religion)\b/g, '$1amily-$2'); return typeof x === 'string' ? t : { ...x, text: t }; });
  },
});

BOOKS.push({
  id: 'miller-public-prayer', kind: 'ocr', title: 'Thoughts on Public Prayer', author: 'Samuel Miller', year: 1849, category: 'theology',
  description: `The Princeton professor's counsel to young ministers on leading the congregation in prayer: the history of public prayer, the claims of liturgies, the frequent faults of public prayer, the marks of a good public prayer, and the best means of attaining excellence in it. ${SCAN} the 1849 Philadelphia edition, checked against a second copy.`,
  source: 'https://archive.org/details/thoughtsonpublic00milluoft', ia: 'thoughtsonpublic00milluoft', witness: ['thoughtsonpublicp00mill'],
  from: '^DEDICATION\\.$', to: '^THE\\s+EN[DU]', prep: (t) => dropRunningHeads(t),
  chapters: [
    { find: '', re: '^DEDICATION\\.$', title: 'Dedication: To the Younger Ministers and Candidates for the Ministry' },
    { find: '', re: '^CHAPTER\\s+I\\.$', title: 'Chapter I. Introductory Remarks', after: '^THOUGHTS\\s+ON\\s+PUBLIC\\s+PRAYER' },
    { find: '', re: '^CHA[PrR]TER\\s+II\\.$', title: 'Chapter II. History of Public Prayer' },
    { find: '', re: '^CHA[PrR]TER\\s+III\\.$', title: 'Chapter III. The Claims of Liturgies' },
    { find: '', re: '^CHA[PrR]TER\\s+[Il][VYy]\\.$', title: 'Chapter IV. Frequent Faults of Public Prayer' },
    { find: '', re: '^CHA[PrR]TER\\s+V\\.$', title: 'Chapter V. Characteristics of a Good Public Prayer' },
    { find: '', re: '^C[HI]+A[PrR]TER\\s+V[Il1]\\.$', title: 'Chapter VI. The Best Means of Attaining Excellence in Conducting Public Prayer' },
  ],
  fix: (b) => {
    scanTidy(b);
    const d = b.chapters[0]; const k = d.blocks.findIndex((x) => /^CONTENTS/i.test(textOf(x)) || (x.t === 'h' && /^Chapter/i.test(x.text))); if (k > 0) d.blocks.length = k;
    if (/^to the younger ministers/i.test(textOf(d.blocks[0]))) d.blocks.shift();
    const last = b.chapters[b.chapters.length - 1]; if (/BEST MEANS OF ATTAINING/.test(textOf(last.blocks[0]))) last.blocks.shift();
    mapBlocks(b, (x) => { const t = textOf(x).replace(/\bbest washes\b/, 'best wishes').replace(/\barc willing\b/, 'are willing').replace(/\s*\S{0,3}\s?THOUGHTS ON PUBLIC PRAYER\.?/g, '').replace(/\bCHArTER\b/g, 'CHAPTER'); return typeof x === 'string' ? t : { ...x, text: t }; });
  },
});

BOOKS.push({
  id: 'winslow-personal-declension', kind: 'ocr', title: 'Personal Declension and Revival of Religion in the Soul', author: 'Octavius Winslow', year: 1841, category: 'devotional',
  description: `Winslow's searching and tender treatment of the believer's spiritual decline — incipient declension, declension in love, faith and prayer, through doctrinal error, grieving the Spirit — and of the Lord as the restorer and keeper of his people. ${SCAN} the 1847 New York edition, checked against a second copy.`,
  source: 'https://archive.org/details/personaldeclensi1847wins', ia: 'personaldeclensi1847wins', witness: ['personaldeclens00winsgoog'],
  from: '^PREFACE\\.?$', to: '^VALUABLE\\s+BOOKS', toAfter: '^CHAPTER\\s+IX\\.$', prep: (t) => dropRunningHeads(t),
  chapters: [
    { find: '', re: '^PREFACE\\.?$', title: 'Preface' },
    ...chapterSpecs(['Incipient Declension', 'Declension in Love', 'Declension in Faith', 'Declension in Prayer', 'Declension in Connexion with Doctrinal Error', 'On Grieving the Spirit', 'The Fruitless and the Fruitful Professor', 'The Lord, the Restorer of His People', 'The Lord, the Keeper of His People']),
  ],
  fix: (b) => {
    scanTidy(b);
    for (const c of b.chapters) { sigFirst(c); mendSig(c); c.blocks = c.blocks.filter((x) => !/^\S{0,3}\s?PREFACE\.?$/.test(textOf(x))); }
    // the chapter texts (misread in the scan), as printed: KJV wording
    const sigs = ['“The backslider in heart.” — Proverbs 14:14', '“The love of many shall wax cold.” — Matthew 24:12', '“Lord, increase our faith.” — Luke 17:5', '“Thou restrainest prayer before God.” — Job 15:4', '“Sanctify them through thy truth.” — John 17:17', '“Grieve not the holy Spirit of God.” — Ephesians 4:30', null, '“He restoreth my soul.” — Psalm 23:3', '“The LORD is thy keeper.” — Psalm 121:5'];
    sigs.forEach((t, i) => { const c = b.chapters[i + 1]; if (t && (c.blocks[0].t === 'sig' || /^[,\s“"]*[“"]/.test(textOf(c.blocks[0])))) c.blocks[0] = { t: 'sig', text: t }; });
    const c7 = b.chapters[7]; if (typeof c7.blocks[0] === 'string' && /^“Every branch in me/.test(c7.blocks[0])) c7.blocks[0] = { t: 'sig', text: '“Every branch in me that beareth not fruit he taketh away: and every branch that beareth fruit, he purgeth it, that it may bring forth more fruit.” — John 15:2' };
    const last = b.chapters[b.chapters.length - 1].blocks; if (/^"Now UNTO HIM THAT IS ABLE/.test(textOf(last[last.length - 1]))) last[last.length - 1] = { t: 'q', text: '“Now unto him that is able to keep you from falling, and to present you faultless before the presence of his glory with exceeding joy, to the only wise God our Saviour, be glory and majesty, dominion and power, both now and ever. Amen.”' };
    mapBlocks(b, (x) => { const t = textOf(x).replace(/\bsoUl\b/g, 'soul'); return typeof x === 'string' ? t : { ...x, text: t }; });
  },
});

// ═════════════════════════════ books for ministers (Bridges, Spurgeon, James, Warfield, M'Cheyne) ═════════════════════════════
/** "1 Kings 19:9: "What doest thou here?"" (the text at the head of an address) → {t:'sig'} */
function refColonSig(c) {
  const f = c.blocks[0];
  if (typeof f !== 'string' || f.length > 1600) return;
  const m = /^((?:[1-3I]\s*)?[A-Z][a-z]+\.?\s*[\dil][^“"‘]{0,60}?)[\s.:;,—–-]*[“"‘]+\s*(.+?)[\s,]*[”"’]*\s*$/.exec(f);
  if (!m || !/\d/.test(m[1])) return;
  const ref = m[1].replace(/^I\s/, '1 ').replace(/\s*:\s*/g, ':').replace(/\s*([,–—-])\s*/g, '$1').replace(/,(?=\S)/g, ', ').replace(/(\d)-(\d)/g, '$1–$2').replace(/\s+/g, ' ').replace(/[,:–—.]+$/, '');
  c.blocks[0] = { t: 'sig', text: `“${m[2].replace(/[“”"]/g, '').replace(/\s*[.,;:]$/, '')}${/[?!]$/.test(m[2]) ? '' : '.'}” — ${ref}` };
}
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

BOOKS.push({
  id: 'warfield-faith-and-life', kind: 'ocr', title: 'Faith and Life', author: 'B. B. Warfield', year: 1916, category: 'sermons',
  description: `"Conferences" in the Oratory of Princeton Seminary: forty-one of the Sunday-afternoon addresses Warfield gave to the students over many years, each opening a text of Scripture — the cause of God, childlikeness, the glory of the Word, prayer as a means of grace, the alien righteousness, the hidden life, entire sanctification, the heritage of the saints in light and more. ${SCAN} the 1916 New York edition, checked against a second copy.`,
  source: 'https://archive.org/details/faithlifeconfere00warf', ia: 'faithlifeconfere00warf', confusables: true, witness: ['faithandlife00warfuoft'],
  from: '^TABLE\\s+OF\\s+CONTENTS', to: '^Date\\s+Due', prep: ocrPrep,
  chapters: [
    { find: '', re: '^n?\\^?T?HOSE\\s+who\\s+are\\s+unfamiliar', lower: true, title: 'Prefatory Note' },
    ...titled(['The Cause of God', 'Old Testament Religion', 'The Wrath of Man', "For Christ's Sake", 'This- and Other-Worldliness', 'Light and Shining', 'Childlikeness', 'The Glory of the Word', 'Looking to Men', 'A Half-Learned Christ',
      'The Conviction of the Spirit', "Christ's Prayer for His People", 'The Outpouring of the Spirit', 'Prayer as a Means of Grace', 'Surrender and Consecration', 'The Summation of the Gospel', "The Spirit's Testimony to Our Sonship", "The Spirit's Help in Our Praying",
      'All Things Working Together for Good', "Man's Husbandry and God's Bounty", "Communion in Christ's Body and Blood", 'The Spirit of Faith', 'New Testament Puritanism', "Paul's Great Thanksgiving", 'Spiritual Strengthening', 'The Fullness of God',
      'The Sealing of the Holy Spirit', 'Working Out Salvation', 'The Alien Righteousness', 'Peace with God', 'The Heritage of the Saints in Light', 'The Hidden Life', 'Entire Sanctification', 'The Mystery of Godliness', 'The Inviolate Deposit',
      'The Way of Life', 'The Eternal Gospel', 'Communion with Christ', 'Prayer as a Practice', "God's Holiness and Ours", 'Childship to God']),
  ],
  fix: (b) => {
    const note = b.chapters[0];
    note.blocks = note.blocks.filter((x) => !/^FAITH AND LIFE$/.test(textOf(x)));
    note.blocks[0] = textOf(note.blocks[0]).replace(/^\S*HOSE who/, 'Those who');
    replaceAll(b, [[/^2 Tim\. i2:l 1-13/, '2 Tim. 2:11-13'], [/\boJ95ces\b/g, 'offices'], [/t\}i' corrui\)l\.ion/g, 'the corruption'], [/\bo£Pered\b/g, 'offered'], [/\besssentiall\}'/g, 'essentially'], [/\bEHjah\b/g, 'Elijah'], [/\bHfe\b/g, 'life'], [/\bthe living' Ood\b/g, 'the living God']]);
    scanTidy2(b);
    for (const c of b.chapters) {
      while (c.blocks[0] && (c.blocks[0].t === 'h' || isCaps(textOf(c.blocks[0])))) c.blocks.shift();
      refColonSig(c);
    }
  },
});

/** "CHAPTER IX," etc.: like chapterSpecs, allowing a comma or no stop after the number */
const chapterSpecs2 = (list, { word = 'CHAP[A-Z]*', after, numbered = true, start = 1 } = {}) => list.map((t, i) => ({ find: '', re: `^${word}[.,]?\\s+${romanOcr(roman(i + start))}[.,]?\\s*$`, title: numbered ? `Chapter ${roman(i + start)}. ${t}` : t, after: i === 0 ? after : undefined }));

BOOKS.push({
  id: 'james-earnest-ministry', kind: 'ocr', title: 'An Earnest Ministry the Want of the Times', author: 'John Angell James', year: 1847, category: 'theology',
  description: `The Birmingham pastor's plea to ministers and students for earnestness in the pulpit and the pastorate: the apostolic ministry, the nature of earnestness, its marks in the matter and manner of preaching, specimens and examples of earnest preachers, motives and means, and the necessity of the Holy Spirit's influence for an efficient ministry. ${SCAN} the 1848 New York edition, checked against two other copies.`,
  source: 'https://archive.org/details/earnestministry00jame', ia: 'earnestministry00jame', confusables: true, witness: ['earnestministr00jame', 'earnestministrywyt00jame'],
  from: '^PREFACE$', to: '^THE\\s+END\\.?$', prep: ocrPrep,
  chapters: [
    { find: '', re: '^PREFACE$', title: 'Preface' },
    ...chapterSpecs2(['The Apostolic Ministry', 'The Nature of Earnestness', 'Earnestness Exemplified in the Matter and Manner of Preaching', 'Earnestness in Reference to Manner', 'Specimens of Earnestness from Various Authors', 'Earnestness as Manifested in the Delivery of Sermons', 'Earnestness Manifested in the Pastorate', 'Examples of Earnestness', 'Motives to Earnestness', 'Means to Be Used for Obtaining an Earnest Ministry', 'On the Necessity of Divine Influence for an Efficient Ministry']),
  ],
  fix: (b) => {
    scanTidy(b);
    replaceAll(b, [[/^(?:''|“|")\s?(?=[A-Z])/, '“'], [/\s?¥(?=[”"’\s]|$)/g, '?'], [/(?<=\w)£/g, ''], [/\b1ST or\b/g, 'Nor'], [/\}our\b/g, 'your'], [/\btake especial can1/g, 'take especial care'], [/\b4here\b/g, 'there'], [/,,/g, ','], [/“The ing Exercises,”/g, '“The Morning Exercises,”'], [/RECoxeiuATiox/g, 'reconciliation']]);
    scanTidy2(b);
    for (const c of b.chapters) { sigFirst(c); mendSig(c); }
    mapBlocks(b, (x) => (typeof x === 'string' && /^[IVX]+\. [A-Z].{5,140}[.:]$/.test(x) ? { t: 'h', text: x } : x));
  },
});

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
const spurgeonLectures = (list) => list.map(([n, t]) => ({ find: '', re: `^LECT[UV][RKE][EK]\\s+${romanOcr(n)}[.,]?\\s*$`, title: `Lecture ${n}. ${t}` }));
BOOKS.push(
  {
    id: 'spurgeon-lectures-to-my-students-1', kind: 'ocr', title: 'Lectures to My Students, First Series', author: 'C. H. Spurgeon', year: 1875, category: 'theology',
    description: `The first volume of Spurgeon's Friday-afternoon addresses to the men of the Pastors' College — colloquial, humorous and searching: the minister's self-watch, the call to the ministry, private and public prayer, the matter of sermons, the choice of a text, spiritualizing, the voice, attention, impromptu speech, the minister's fainting fits, his ordinary conversation, and workers with slender apparatus. ${SCAN} the 1875 New York edition, checked against two London printings.`,
    source: 'https://archive.org/details/lecturestomystud00spurrich', ia: 'lecturestomystud00spurrich', confusables: true, witness: ['lecturestomystu00spuruoft', 'lecturestomystu00spurgoog'],
    from: '^INTRODUCTION\\s+AND\\s+APOLOGY\\.?$', to: '^DR\\.\\s+JOSEPH\\s+HAVEN', prep: ocrPrep,
    chapters: [
      { find: '', re: '^INTRODUCTION\\s+AND\\s+APOLOGY\\.?$', title: 'Introduction and Apology' },
      ...spurgeonLectures([['I', "The Minister's Self-Watch"], ['II', 'The Call to the Ministry'], ['III', "The Preacher's Private Prayer"], ['IV', 'Our Public Prayer'], ['V', 'Sermons—Their Matter'], ['VI', 'On the Choice of a Text'], ['VII', 'On Spiritualizing'],
        ['VIII', 'On the Voice'], ['IX', 'Attention!'], ['X', 'The Faculty of Impromptu Speech'], ['XI', "The Minister's Fainting Fits"], ['XII', "The Minister's Ordinary Conversation"], ['XIII', 'To Workers with Slender Apparatus']]),
    ],
    fix: (b) => {
      // a page printed with marks in the margin
      for (const c of b.chapters) { const i = c.blocks.findIndex((x) => /^By this is not intended that we are/.test(textOf(x))); if (i >= 0 && /^\/ ety/.test(textOf(c.blocks[i + 1])) && /^\} best/.test(textOf(c.blocks[i + 2]))) c.blocks.splice(i, 3, [0, 1, 2].map((k) => textOf(c.blocks[i + k])).join(' ').replace(/soci- \/ ety,/, 'society,').replace(/ \} best/, ' best').replace(/should s feel/, 'should feel')); }
      replaceAll(b, [[/first\. lo read the other day, that no phase of evil presented sov marvellous/, 'first. I read the other day, that no phase of evil presented so marvellous'], [/unconverted \(minister/, 'unconverted minister'], [/a choir of \] ungodly/, 'a choir of ungodly'], [/\. It s was the opinion/, '. It was the opinion'], [/could be no I greater/, 'could be no greater'], [/than that\.! People/, 'than that. People'], [/\bgosjxf siping\b/, 'gossiping'], [/^Clapham, Subrey\.?$/, 'Clapham, Surrey.'], [/^Once more, le much at/, 'Once more, be much at']]);
      scanTidy(b);
      replaceAll(b, [[/^[•*.\s]*“?\s*Take heed unto thyself, and unto the doctrine\.”—I\. Timoth\S* iv\. 16\.?$/, '“Take heed unto thyself, and unto the doctrine.”—1 Tim. iv. 16.'], [/\bAdieu I$/, 'Adieu!'], [/^Mary writers upon/, 'Many writers upon'], [/\bbomiletics\b/g, 'homiletics'], [/\bu7iserviceaUe\b/g, 'unserviceable'], [/\b7mist he his\b/g, 'must be his'], [/\binnocen- 7jtcy/g, 'innocency'], [/\b7netajoJiors\b/g, 'metaphors'], [/\bsomeme7i\b/g, 'some men'], [/\s*fUirr7BRSIT7l\s*/g, ' '], [/\bth©/g, 'the']]);
      scanTidy2(b);
      dropGarbageEdges(b);
      for (const c of b.chapters) { sigFirst(c); mendSig(c); }
    },
  },
  {
    id: 'spurgeon-lectures-to-my-students-2', kind: 'ocr', title: 'Lectures to My Students, Second Series', author: 'C. H. Spurgeon', year: 1877, category: 'theology',
    description: `The second volume of Spurgeon's addresses to the students of the Pastors' College: the Holy Spirit in connection with our ministry, the necessity of ministerial progress, the need of decision for the truth, two lectures on open-air preaching, two on posture, action and gesture, earnestness, the blind eye and the deaf ear, and conversion as our aim. ${SCAN} the 1885 London edition, checked against three other printings.`,
    source: 'https://archive.org/details/secondseriesofle00spuriala', ia: 'secondseriesofle00spuriala', confusables: true, witness: ['lecturestomystud1877spur', 'secondseriesofle00spuruoft', '1877secondseries00spur'],
    from: '^INT[EK]ODUCTION\\.?$', to: '^Alabaster,\\s+Pa', prep: ocrPrep,
    chapters: [
      { find: '', re: '^INT[EK]ODUCTION\\.?$', title: 'Introduction' },
      { find: '', re: '^THE\\s+lectures\\s+of\\s+which\\s+this\\s+volume', lower: true, title: "The Pastors' College" },
      ...spurgeonLectures([['I', 'The Holy Spirit in Connection with Our Ministry'], ['II', 'The Necessity of Ministerial Progress'], ['III', 'The Need of Decision for the Truth'], ['IV', 'Open-Air Preaching—A Sketch of Its History'], ['V', 'Open-Air Preaching—Remarks Thereon']]),
      { find: '', re: '^THE\\s+subjects\\s+of\\s+this\\s+lecture', lower: true, title: 'Lecture VI. Posture, Action, Gesture, etc.' },
      ...spurgeonLectures([['VII', 'Posture, Action, Gesture, etc. (Second Lecture)'], ['VIII', 'Earnestness: Its Marring and Maintenance'], ['IX', 'The Blind Eye and the Deaf Ear'], ['X', 'On Conversion as Our Aim']]),
    ],
    fix: (b) => {
      // the contents page follows the note on the College
      const col = b.chapters[1]; const k = col.blocks.findIndex((x) => /^(CONTENTS\.?|Lecture I\.? \S*)$/i.test(textOf(x).trim())); if (k > 0) col.blocks.length = k;
      scanTidy(b);
      replaceAll(b, [[/\bac£Mz'rg\._information/g, 'acquire information'], [/\bgesture1\b/g, 'gesture'], [/\bAbb6\b/g, 'Abbé'], [/\(Ezekiel iii\. 17, £c,\)/g, '(Ezekiel iii. 17, &c.)'], [/^Dear FELLOW SOLDIERS!/, 'Dear Fellow-Soldiers!'], [/^“3 faliefo in tfje olg ‘Hjost\.”/, '“I believe in the Holy Ghost.”'], [/\bkAver ourselves\b/, 'lower ourselves'], [/\bvisitationdiscourse\b/, 'visitation discourse'], [/says\. u The dew/, 'says, “The dew']]);
      replaceAll(b, [[/\bwe have said\? that/, 'we have said that'], [/\bpattern,,/, 'pattern,']]);
      for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !(x.t === 'h' && /pastors.? college/i.test(x.text)));
      const pc = b.chapters[1].blocks; if (pc.length > 2 && /^Nightingale lane\.?$/i.test(textOf(pc[pc.length - 2]))) pc.splice(pc.length - 2, 2, 'Nightingale Lane, Clapham, Surrey.');
      scanTidy2(b);
      dropGarbageEdges(b);
      for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !/^\d{3}$/.test(textOf(x).trim()));
    },
  },
  {
    id: 'spurgeon-lectures-to-my-students-3', kind: 'text', title: 'Lectures to My Students, Third Series: The Art of Illustration', author: 'C. H. Spurgeon', year: 1894, category: 'theology',
    description: 'The posthumous third volume of Spurgeon\'s lectures to the Pastors\' College, on the use of illustrations in preaching: illustrations in preaching, anecdotes from the pulpit, their uses, where to find them, and astronomy as a source of illustration. Text of the 1894 New York edition (which omits the London edition\'s two lectures listing books of anecdotes and fables).',
    source: 'https://www.gutenberg.org/ebooks/42558', gut: 42558,
    from: "^PUBLISHER'S NOTE\\.$", to: '^SUNDAY-SCHOOL AS AN INSTITUTION',
    prep: (t) => t.replace(/\n {2}\[\d+\][^\n]*(\n {2}\S[^\n]*)*/g, '\n').replace(/\[\d+\]/g, ''),
    chapters: [
      { find: '', re: "^PUBLISHER'S NOTE\\.$", title: "Publisher's Note" },
      ...[['I', 'Illustrations in Preaching'], ['II', 'Anecdotes from the Pulpit'], ['III', 'The Uses of Anecdotes and Illustrations'], ['IV', 'Where Can We Find Anecdotes and Illustrations?'], ['V', 'The Sciences as Sources of Illustration: Astronomy']]
        .map(([n, t], i) => ({ find: '', re: `^LECTURE ${n}\\.$`, title: `Lecture ${n}. ${t}`, after: i === 0 ? '^LECTURE V\\.$' : undefined })),
    ],
    fix: (b) => {
      const note = b.chapters[0]; const k = note.blocks.findIndex((x) => /^CONTENTS\.?$/.test(textOf(x).trim())); if (k > 0) note.blocks.length = k;
      for (const c of b.chapters) while (c.blocks[0] && (c.blocks[0].t === 'h' || /^(Astronomy\.|[A-Z][A-Z .,?']+)$/.test(textOf(c.blocks[0])))) c.blocks.shift();
      mapBlocks(b, (x) => (/^[*\s]+$/.test(textOf(x)) ? null : x));
    },
  },
);

// ───────────── Charles Bridges ─────────────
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
const HEBREW = ['Aleph', 'Beth', 'Gimel', 'Daleth', 'He', 'Vau', 'Zain', 'Cheth', 'Teth', 'Jod', 'Caph', 'Lamed', 'Mem', 'Nun', 'Samech', 'Ain', 'Pe', 'Tzaddi', 'Koph', 'Resh', 'Schin', 'Tau'];
BOOKS.push({
  id: 'bridges-psalm-119', kind: 'ocr', title: 'An Exposition of Psalm 119', author: 'Charles Bridges', year: 1827, category: 'devotional',
  description: `"As illustrative of the character and exercises of Christian experience": Bridges's verse-by-verse devotional exposition of the longest psalm, in its twenty-two parts from Aleph to Tau, showing the Old Testament believer "in a New Testament garb" and pressing each verse home to the heart and conscience of the reader. The author's footnotes, mostly Scripture references, are left out. ${SCAN} the 1845 London edition (the seventeenth), checked against two copies of the 1850 New York reprint.`,
  source: 'https://archive.org/details/expositionofpsal00briduoft', ia: 'expositionofpsal00briduoft', confusables: true, witness: ['expositionofpsal00bridrich', 'expositionofpsal1850brid'],
  from: '^PREFACE\\.$', to: '^THE\\s+END\\.?$', footnoteRe: NOTE_RE,
  prep: (t) => ocrPrep(stripNoteMarks(joinLineBreaks(t))),
  chapters: [
    { find: '', re: '^PREFACE\\.$', title: 'Preface' },
    { find: 'PREFACE TO THE SIXTEENTH EDITION', title: 'Preface to the Sixteenth Edition' },
    ...HEBREW.map((h, i) => {
      const n = roman(i + 1), title = `Part ${n}. ${h} (Verses ${i * 8 + 1}–${i * 8 + 8})`;
      return n === 'XXI' ? { find: '', re: '^161\\.\\s+Princes\\s+have', lower: true, title } : { find: '', re: `^PART\\s+${romanOcr(n)}\\.?\\s*\\S?\\s*$`, title };
    }),
  ],
  fix: (b) => {
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !/^(AN EXPOSITION OF|PSALM CXIX\.?|\S{0,5}\s?EXPOSITION OF PSALM CXIX\.?)$/.test(textOf(x).trim()));
    // a page the scan misread badly (verses 22–23), as printed
    replaceAll(b, [
      [/^Perhaps “amtempf is more hard to bear than” r\?- pnuek\.”.*$/, 'Perhaps “contempt” is more hard to bear than “reproach.” Even our enemies think of us so much better than we deserve, that it strikes with peculiar poignancy. Yet when the submissive prayer of deprecation is sent up, doubtless some answer, and that the right answer, will be given; and whether the “reproach” be removed, or “grace” vouchsafed “sufficient” to endure it, the issue will prove alike for the glory of God, and the prosperity of our own souls.'],
      [/^Bat let us beware of that “way of escape” in ffflwffi”g to/, 'But let us beware of that “way of escape” in returning to'], [/their fall determination to form their conduct by the principles of the word ot God/, 'their full determination to form their conduct by the principles of the word of God'],
      [/brings discredit upon oar profession/, 'brings discredit upon our profession'], [/if not actually to comtabort, at least to “seem to come short of the promised(?: re\S*)?\s*$/, 'if not actually to come short, at least to “seem to come short of the promised rest.”'], [/\bcomtabort\b/, 'come short'],
      [/the lighter cross of reproac mud contempt\.”—the badge of our discipleship\. If them we/, 'the lighter cross of “reproach and contempt”—the badge of our discipleship. If then we'], [/we “tar kept Us testimonies\.” ~—here/, 'we “have kept his testimonies”—here'],
      [/supporting Spirit\/ Here then/, 'supporting Spirit. Here then'], [/weight will be remot-ed from ms;/, 'weight will be removed from us;'],
      [/Saul and his “\/Mnutcry might indeed tit and sptmk ayminst him;”/, 'Saul and his “princes might indeed sit and speak against him;”'], [/but he bad a resource/, 'but he had a resource'], [/—\*\* Not as the world giveth, give (?:1 |I )?unto you\.”/, '—“Not as the world giveth, give I unto you.”'],
      [/As our blesstxl Master was employed in communion with his Father\. and/, 'As our blessed Master was employed in communion with his Father, and'], [/when the “princes did fit and\?pea& yainsf him;”/, 'when the “princes did sit and speak against him;”'],
    ]);
    for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => (typeof x === 'string' && x.includes('\n\n') ? x.split('\n\n') : [x]));
    scanTidy(b);
    scanTidy2(b);
    for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => (typeof x === 'string' && x.includes('of the promised But is the weight') ? x.replace('of the promised But is the weight', 'of the promised rest.”\n\nBut is the weight').split('\n\n') : [x]));
    dropGarbageEdges(b);
    // the closing quotation (Rev. vii. 15–17), set in capitals
    const end = b.chapters[b.chapters.length - 1].blocks, n = end.length;
    if (n > 3 && /For “HE$/.test(textOf(end[n - 3])) && /^Nor ANY HEAT/.test(textOf(end[n - 1]))) end.splice(n - 3, 3, textOf(end[n - 3]).replace(/For “HE$/, 'For “he that sitteth on the throne shall dwell among them; they shall hunger no more, neither thirst any more; neither shall the sun light on them, nor any heat; for the Lamb which is in the midst of the throne shall feed them, and shall lead them unto living fountains of waters; and God shall wipe away all tears from their eyes.”'));
    // the verse at the head of each section of the exposition
    b.chapters.forEach((c, ci) => {
      if (ci < 2) return;
      const lo = (ci - 2) * 8 + 1;
      mapBlocks({ chapters: [c] }, (x) => {
        const m = /^(\d{1,3})\.\s+(.+)$/.exec(textOf(x));
        if (typeof x === 'string' && m && +m[1] >= lo && +m[1] < lo + 8 && x.length < 400) {
          // the verses as printed (the King James text): rebuilt from the KJV, as the italic type often misread
          const nums = [...x.matchAll(/(?:^|[\s—.;:,])(\d{2,3}|\d)\.\s/g)].map((q) => +q[1]).filter((v) => v >= lo && v < lo + 8);
          const vs = nums.length ? nums : [+m[1]];
          return { t: 'h', text: vs.map((v) => `${v}. ${kjvText({ book: 'PSA', chapter: 119, verse: v })}`).join(' ') };
        }
        return x;
      });
    });
  },
});

const CM_PARTS = [
  ['I', 'General View of the Christian Ministry', ['The Divine Origin and Institution of the Christian Ministry', 'The Dignity of the Christian Ministry', 'The Uses and Necessity of the Christian Ministry', 'The Trials and Difficulties of the Christian Ministry', 'The Comforts and Encouragements of the Christian Ministry', 'The Qualifications for the Christian Ministry', 'Preparation for the Christian Ministry']],
  ['II', 'General Causes of the Want of Success in the Christian Ministry', ['The Scriptural Warrant and Character of Ministerial Success, with the Symptoms of Want of Success', 'The Withholding of Divine Influence the Main Cause of the Want of Ministerial Success', 'The Enmity of the Natural Heart a Main Cause of the Want of Ministerial Success', 'The Power of Satan a Main Hindrance to Ministerial Success', 'Local Hindrances to Ministerial Success', 'The Want of a Divine Call a Main Cause of Failure in the Christian Ministry']],
  ['III', 'Causes of Ministerial Inefficiency Connected with Our Personal Character', ['Want of Entire Devotedness of Heart to the Christian Ministry', 'Conformity to the World', 'The Fear of Man', 'The Want of Christian Self-Denial', 'The Spirit of Covetousness', 'Neglect of Retirement', 'The Influence of Spiritual Pride', 'Absence or Defect of Personal Religion', "The Defect of Family Religion, and the Want of Connexion of the Minister's Family with His Work", 'Want of Faith']],
  ['IV', 'The Public Work of the Christian Ministry', ['The Institution and Importance of the Ordinance of Preaching', 'Preparation for the Pulpit', 'The Scriptural Mode of Preaching the Law', 'The Scriptural Preaching of the Gospel', 'The Mode of Scriptural Preaching', 'The Spirit of Scriptural Preaching']],
  ['V', 'The Pastoral Work of the Christian Ministry', ['The Nature and Importance of the Pastoral Work', 'Treatment of Cases in the Pastoral Work', 'The Visitation of the Sick', 'Pastoral Ministry of the Young', 'Sacramental Instruction', 'Clerical and Church Communion', 'The Office and Uses of Helpers', 'Miscellaneous']],
];
/** "CHAPTER IV." as the scan may read it ("CHAPTER IY.", "CHAPTER Till.", "CHAPTER Y.2") */
const chapRe = (n) => `^CHAPTER\\s+${n === 'VIII' ? '(?:VIII|Till|[VY][IlL1]{2,3})' : n.replace(/V/g, '[VY]').replace(/I/g, '[IlL1]')}[.,]?\\s*\\d?$`;
BOOKS.push({
  id: 'bridges-christian-ministry', kind: 'ocr', title: 'The Christian Ministry', author: 'Charles Bridges', year: 1830, category: 'theology',
  description: `"With an inquiry into the causes of its inefficiency": the Suffolk vicar's searching and much-loved manual for pastors — the origin, dignity, trials and comforts of the ministry; the causes of its want of success, both general and in the minister's own character; the preaching of the law and the gospel; and the pastoral work among the sick, the young, the anxious and the backsliding — with his address to the Irish clergy of 1837. The author's footnotes are left out. ${SCAN} the 1850 New York edition (from the sixth London edition), checked against two other copies.`,
  source: 'https://archive.org/details/christianminist00brid', ia: 'christianminist00brid', confusables: true, witness: ['christianministr00brid', 'christianministr00briduoft'],
  from: '^PREFACE[.,]$', to: '^INDEX\\.?$', toAfter: '^APPENDIX\\.$', footnoteRe: NOTE_RE,
  prep: (t) => ocrPrep(stripNoteMarks(t)),
  chapters: [
    { find: '', re: '^PREFACE[.,]$', title: 'Preface' },
    { find: 'ADVERTISEMENT TO THE FOURTH EDITION', title: 'Advertisement to the Fourth Edition' },
    { find: 'ADVERTISEMENT TO THE SIXTH EDITION', title: 'Advertisement to the Sixth Edition' },
    ...CM_PARTS.flatMap(([p, , list]) => list.map((t, i) => ({ find: '', mixed: true, re: chapRe(roman(i + 1)), title: `Part ${p}, Chapter ${roman(i + 1)}. ${t}` }))),
    { find: '', re: '^PART\\s+VI[.,]?$', title: 'Part VI. Recollections of the Christian Ministry' },
    { find: '', re: '^APPENDIX\\.$', title: 'Appendix: Address to the Irish Clergy, Dublin, 1837' },
  ],
  fix: (b) => {
    // part headings left at the end of the chapter before; the advertisement before the contents
    for (const c of b.chapters) {
      while (c.blocks.length && (/^(PART\s+[IVXL]+[.,]?|THE CHRISTIAN MINISTRY\.?)$/.test(textOf(c.blocks[c.blocks.length - 1]).trim()) || (CM_PARTS.some(([, t]) => normHead(textOf(c.blocks[c.blocks.length - 1])) === normHead(t))))) c.blocks.pop();
      while (c.blocks.length && c.blocks[c.blocks.length - 1].t === 'h' && /^(PART|GENERAL|CAUSES|THE PUBLIC|THE PASTORAL|RECOLLECTIONS)/.test(c.blocks[c.blocks.length - 1].text)) c.blocks.pop();
    }
    const adv = b.chapters[2]; const k = adv.blocks.findIndex((x) => /^CONTENTS\.?$/.test(textOf(x).trim())); if (k > 0) adv.blocks.length = k;
    scanTidy(b);
    scanTidy2(b);
    dropGarbageEdges(b);
    // "I.— COMPOSITION OF SERMONS." → "I. Composition of Sermons"
    mapBlocks(b, (x) => (x.t === 'h' ? { t: 'h', text: isCaps(x.text) ? titleCase(x.text.replace(/\s*—\s*/g, '—').replace(/\.$/, '')).replace(/^([IVX]+)\.—/i, (m, n) => `${n.toUpperCase()}. `) : x.text } : x));
  },
});

// ───────────── R. M. M'Cheyne: the Remains (the Memoir is bonar-memoir-of-mcheyne) ─────────────
const MC_LETTERS = [
  ['^TO\\s+REV\\.\\s+R\\.\\s+MACDONALD,\\s+BLAIR', 'To the Rev. R. Macdonald, during His Illness'], ['^TO\\s+MRS\\s+THA', 'To Mrs Thain, during the Continuance of the Same'], ['^TO\\s+THE\\s+SAME\\.$', 'To Mrs Thain, before Going on the Mission'],
  ['^TO\\s+MISS\\s+COLLIER', 'To Miss Collier: How His Silence May Be Useful'], ['^TO\\s+THE\\s+REV\\.\\s+W\\.\\s+C\\.\\s+BURNS', 'To the Rev. W. C. Burns, on His Coming to Supply His Place'],
  ...[['FIRST', 'I', 'View of What Has Happened'], ['SECOND', 'II', 'Past Times of Privilege'], ['THIRD', 'III', 'How God Works by Providence'], ['FOURTH', 'IV', 'God the Answerer of Prayer'], ['FIFTH', 'V', 'Returns Made to God'], ['SIXTH', 'VI', 'Self-Devotedness'], ['SEVENTH', 'VII', 'Unexpected Calls'], ['EIGHTH', 'VIII', 'Warnings to the Unsaved'], ['NINTH', 'IX', 'From Leghorn'], ['TENTH', 'X', 'From Breslau']]
    .map(([w, n, t]) => [`^${w}\\s+PASTORAL\\s+LETTER`, `Pastoral Letter ${n} to the Flock of St Peter's: ${t}`]),
  ['^TO\\s+REV\\.\\s+JOHN\\s+ROXBURGH', 'To the Rev. J. Roxburgh: From Jerusalem'], ['^TO\\s+REV\\.\\s+R\\.\\s+MACDONALD', 'To the Rev. R. Macdonald: From Carmel'], ['^TO\\s+WM\\.\\s+C\\.\\s+BURNS', 'To the Rev. W. C. Burns: Inquiries about the Revival'],
  ['^TO\\s+MISS\\s+COLLIER', 'To Miss Collier: The Riches of Christ'], ['^TO\\s+MR\\s+J\\.\\s+T\\.\\s+JUST', 'To Mr J. T. Just: Prayer-Meetings'], ['^TO\\s+A\\s+PARISHIONER', 'To a Parishioner on a Sick-Bed: Troubles Sanctify'],
  ['^TO\\s+A\\s+SOUL\\s+WHOM', 'To a Soul Whom He Had Never Seen: Looking to Jesus'], ['^REV\\.\\s+W\\.\\s+C\\.\\s+BURNS\\.?$', "To the Rev. W. C. Burns: A Minister's Afflictions"], ['^TO\\s+THE\\s+REV\\.\\s+DAN', 'To the Rev. Dan. Edwards: What a Missionary Must Seek'],
  ['^TO\\s+THE\\s+SAME\\.$', 'To the Rev. Dan. Edwards: Holiness and Success'], ['^TO\\s+MRS\\s+THAIN', 'To Mrs Thain: When Invited to Rest a While'], ['^TO\\s+A\\s+STRANGER', 'To a Stranger, Whose Face Was Zionward'],
  ['^TO\\s+miss\\s+a\\.', 'To Miss A. S. L.: The Person and Heart of Jesus'], ['^TO\\s+THE\\s+REV\\.\\s+W\\.\\s+C\\.\\s+BURNS', 'To the Rev. W. C. Burns: Awakenings—Personal Holiness'], ['^TO\\s+THE\\s+REV\\.\\s+PATRICK', 'To the Rev. P. L. Miller: On Beginning His Ministry'],
  ['^TO\\s+MR\\s+GEORGE\\s+SHAW', 'To Mr George Shaw: The Jews—Studies'], ['^TO\\s+HIS\\s+SABBATH', 'To His Sabbath School Teachers'], ['^TO\\s+A\\s+SOCIETY', 'To a Society in Blairgowrie: Advices'],
  ['^LETTERS\\s+TO\\s+A\\s+SOUL\\s+SEEKING', 'To a Soul Seeking Jesus, I: Corruption'],
  ...[['II', 'The Righteousness of Christ'], ['III', 'Joy in Believing'], ['IV', 'Christ Is Precious'], ['V', 'Found in Christ'], ['VI', 'Leaning on Jesus']].map(([n, t]) => [`^TO\\s+THE\\s+SAME\\.?\\s+NO\\.\\s+${n}\\.?$`, `To a Soul Seeking Jesus, ${n}: ${t}`]),
  ['^TO\\s+THE\\s+MEMBERS\\s+OF\\s+A\\s+PRAYER', 'To the Members of a Prayer-Meeting: The Sower'], ['^Trying\\s+dispensations\\.?$', 'To M. S.: Trying Dispensations'], ['^TO\\s+E\\.\\s+R\\.', 'To E. R.: Corruptions Drive Us to Christ'],
  ['^TO\\s+J\\.\\s+T\\.$', 'To J. T., a Boy Anxious about His Soul'], ['^TO\\s+A\\.\\s+T\\.$', 'To A. T., on the Death of His Brother'], ['^TO\\s+REV\\.\\s+D\\.\\s+CAMPBELL', 'To the Rev. D. Campbell: Advice to a Brother in Sickness'],
  ['^TO\\s+THE\\s+REV\\.\\s+H\\.\\s+BONAR', 'To the Rev. Horatius Bonar: Breathings after Holiness'], ['^TO\\s+THE\\s+REV\\.\\s+R\\.\\s+MACDONALD', 'To the Rev. R. Macdonald: Words of Counsel'], ['^TO\\s+ONE\\s+OF\\s+HIS\\s+FLOCK', 'To the Teacher of a Female School: Do What You Can'],
  ['^TO\\s+ONE\\s+AWAKENED', 'To One Awakened: Call to Jesus'], ['^TO\\s+A\\s+SOUL\\s+INQUIRING', 'To a Soul Inquiring after Jesus: What Is in Christ'], ['^TO\\s+THE\\s+SAME\\.$', 'To the Same: Trials—Atonement in Christ'],
  ['^TO\\s+A\\s+SOUL\\s+THAT\\s+HAD\\s+BEGUN', 'To One Who Had Begun to See Christ'], ['^TO\\s+THE\\s+REV\\.\\s+P\\.\\s+L\\.\\s+MILLER', 'To the Rev. P. L. Miller: A Word to the Weary'], ['^TO\\s+THE\\s+REV\\.\\s+J\\.\\s+MILNE', 'To the Rev. J. Milne: Another Word to a Brother'],
  ['^TO\\s+THE\\s+REV\\.\\s+J\\.\\s+MILNE', 'To the Rev. J. Milne: Breathings of Heart'], ['^to\\s+one\\s+who\\s+had\\s+lately\\s+taken', 'To One Who Had Lately Taken Up the Cross'], ['^TO\\s+M\\.\\s+B\\.', 'To M. B., One of His Flock Deserted in Soul'],
  ['^TO\\s+THE\\s+REV\\.\\s+ALEX', 'To the Rev. Alex. Gatherer: Visit to the North'], ['^TO\\s+ONE\\s+WHO\\s+HAD\\s+MET', 'To One Who Had Met with a Bereavement'], ['^ANOTHER\\s+TO\\s+ONE\\s+BEREAVED', 'Another to One Bereaved: Christ the Same'],
  ['^TO\\s+ONE\\s+COMPLAINING', 'To One Complaining of the Plagues of the Heart'],
];
const MC_SERMONS = ['Christ the Way, the Truth, and the Life', 'Christ the Apostle and High Priest', 'Christ and the Believer', 'The Sword over the Ungodly', 'The Gospel Call', "John's Preaching of Christ", 'The Church a Garden and Fountain', 'The Church Coming Up from the Wilderness', 'The Great Multitude', 'The Merciful High Priest',
  'Ordination Sermon, with the Charges to the Minister and People', 'The Perfect Love of God to Us', 'Glorying in the Cross', 'The Good Way of Coming before God', 'The Inward Experience of Believers', 'The Broken Heart', 'Human Corruption', 'The Impressions of the Natural Man Fading', 'Do What You Can', 'Holding Christ Fast',
  'Christ in You', 'A Castaway', "A Communion Sabbath in St Peter's", 'The Voice of My Beloved', 'Our Duty to Israel', '“Blessed Are the Dead”'];
/** A sermon's text at its head: "“…”—John, xiv. 6." → {t:'sig'} */
function textSig(c) {
  const f = c.blocks[0];
  if (typeof f !== 'string' || f.length > 900) return;
  const m = /^[“"‘*\s]*(.+?)[”"’'*\s.,]*[—–-]+\s*((?:\d\s*)?[A-Z][A-Za-z]+[.,]?\s*[ivxlcdmIVXLCDM]+[.,]?\s*[\d,\s\-–]*?)\.?\s*$/.exec(f);
  if (!m) return;
  c.blocks[0] = { t: 'sig', text: `“${m[1].replace(/[“”]/g, '').replace(/[.,;:]$/, '')}${/[?!]$/.test(m[1]) ? '' : '.'}” — ${tidyRef(m[2].replace(/,(?=\s*[ivxlc])/i, ''))}` };
}
BOOKS.push({
  id: 'mcheyne-remains', kind: 'ocr', title: "The Remains of the Rev. Robert Murray M'Cheyne", author: "Robert Murray M'Cheyne", year: 1844, category: 'sermons',
  description: `The letters, sermons and other writings of the young minister of St Peter's, Dundee (1813–1843), gathered by Andrew Bonar after his death: sixty-one letters, among them the ten pastoral letters to his flock written while he was away on the mission to the Jews; twenty-six sermons and two communion addresses; sketches of sermons; "Lebanon" and notes on the types of the tabernacle; tracts and papers such as "Evidence on Revivals," "Another Lily Gathered," "I Love the Lord's Day" and "Daily Bread" (without its reading calendar); his hymns and poems, the "Songs of Zion"; and the concluding memorials. ${SCAN} the 1848 Dundee edition of the Memoir and Remains (the Remains only), checked against a second copy.`,
  source: 'https://archive.org/details/memoirremainsofr00mche_0', ia: 'memoirremainsofr00mche_0', confusables: true, witness: ['memoirremainsofr00mche'],
  from: '^CHAPTER\\s+VI\\.$', to: '^Even\\s+so\\.\\s+Lord', noteRe: '^\\s*([*†‡§¶]|t|f)\\s+[A-Z(]',
  prep: (t) => {
    t = ocrPrep(t).replace(/\nI HAVE ESTEEMED T[\s\S]*?(?=\n@@CHAPTER)/, '\n');
    // the Songs of Zion: one line of verse per block
    return t.replace(/(@@CHAPTER \d+\n)([\s\S]*?)(?=\n@@CHAPTER|$)/g, (m, head, body) => (/CHEER AND GUIDE PILGRIMS/.test(body.slice(0, 400)) ? head + body.split('\n').map((l) => { const x = l.trim(); if (!x || /^\d+\.\s+[A-Z' ]+[.,]?$/.test(x) || isCaps(x)) return l; return `\n⟦v⟧${x}\n`; }).join('\n') : m));
  },
  chapters: [
    ...MC_LETTERS.map(([re, t], i) => ({ find: '', re, mixed: /[a-z]/.test(re.replace(/\\[a-z]/g, '')), title: `Letter ${i + 1}. ${t}`, after: i === 0 ? '^CHAPTER\\s+VI\\.$' : undefined })),
    { find: '', re: '^SERMONS\\s+AND\\s+OTHER\\s+REMAINS', title: "Sermons: the Editor's Note" },
    ...MC_SERMONS.map((t, i) => ({ find: '', re: `^SERMON\\s+${roman(i + 1).replace(/V/g, '[VY]').replace(/I/g, '[IlL1]')}[.,*]*\\s*$`, title: `Sermon ${roman(i + 1)}. ${t}` })),
    { find: '', re: '^ADDRESS$', title: 'Address on the Close of a Communion Sabbath' },
    { find: '', re: '^ADDRESS$', title: 'Address after the Communion' },
    { find: '', re: '^SKETCHES\\s+OF\\s+HIS\\s+SERMONS', title: 'Sketches of Sermons' },
    { find: '', re: '^LEBANON\\s*[—-]\\s*ITS', title: 'Lebanon—Its Scenery and Allusions' },
    { find: '', re: '^SOME\\s+NOTES\\s+ON\\s+THE\\s+TYPES', title: 'Some Notes on the Types Found in the Tabernacle' },
    { find: '', re: '^EVIDENCE\\s+ON\\s+REVIVALS\\s*$', title: 'Evidence on Revivals' },
    { find: '', re: '^CONVERSION\\s+OF\\s+JAMES\\s+LAING', dropAbove: '^ANOTHER\\s+LILY', title: 'Another Lily Gathered: The Conversion of James Laing' },
    { find: '', re: '^THIS\\s+DO\\s+IN\\s+REMEMBRANCE', title: 'This Do in Remembrance of Me' },
    { find: '', re: '^THE\\s+ACCEPTABLE\\s+YEAR', title: 'The Acceptable Year of the Lord' },
    { find: '', re: '^REASONS\\s+WHY\\s+CHILDREN', title: 'Reasons Why Children Should Fly to Christ without Delay' },
    { find: '', re: '^WHY\\s+IS\\s+GOD\\s+A\\s+STRANG', title: 'Why Is God a Stranger in the Land?' },
    { find: '', re: "^I\\s+LOVE\\s+THE\\s+LORD", title: "I Love the Lord's Day" },
    { find: '', re: '^LETTER\\s+ON\\s+SA', title: 'Letter on Sabbath Railways' },
    { find: '', re: '^COMMUNION\\s+WITH\\s+BRETHREN\\s+OF\\s+OTHER', title: 'Communion with Brethren of Other Denominations' },
    { find: '', re: '^TO\\s+THE\\s+LAMBS', title: 'To the Lambs of the Flock' },
    { find: '', re: '^BEING\\s+A\\s+CALENDAR', dropAbove: '^DAILY\\s+BREAD', title: 'Daily Bread' },
    { find: '', re: '^SONGS\\s+OF\\s+ZION,', title: 'Songs of Zion' },
    { find: '', re: '^CONCLUDING\\s+MEMORIALS\\.$', title: 'Concluding Memorials' },
  ],
  fix: (b) => {
    mapBlocks(b, (x) => { const t = textOf(x); return t.startsWith('⟦v⟧') ? { t: 'v', text: t.slice(3).trim() } : x; });
    for (const c of b.chapters) {
      while (c.blocks.length && (c.blocks[c.blocks.length - 1].t === 'h' || isCaps(textOf(c.blocks[c.blocks.length - 1]))) && !/^\d+\./.test(textOf(c.blocks[c.blocks.length - 1]))) c.blocks.pop();
    }
    scanTidy(b);
    replaceAll(b, [[/\bM[f'’‘]?[Cc][Hh]?[ie]{1,2}yne\b/g, 'M’Cheyne'], [/\bM‘Ciieyne\b/g, 'M’Cheyne'], [/\bls£/g, '1st'], [/\b(\d)fA\b/g, '$1th'], [/\(2dt\)/g, '(2d,)'], [/\bwras\b/g, 'was'], [/^Action SERMON\.—October 25\. 1840\.$/, 'Action Sermon.—October 25, 1840.'], [/^44 O Ephraim/, '“O Ephraim'], [/—Paov\. viii\.i\.$/, '—Prov. viii. 4.'], [/\bthevbe\b/g, 'they be'], [/\bshe hath clone\b/gi, 'She hath done'], [/^“u Father, I will/, '“Father, I will'], [/\b([JN]) (esus|ews|ohn|ow|udas|ust|erusalem|ewish|ehovah|ordan|oseph|ames|ever|ot|o)\b/g, '$1$2'], [/^“1 therefore so run/, '“I therefore so run'], [/\bgone clown into\b/, 'gone down into']]);
    for (const c of b.chapters) c.blocks = c.blocks.filter((x) => !/^k COMMUNION SABBATH IN ST PETER/.test(textOf(x)));
    scanTidy2(b, { keepRefs: true }); // the Remains have few footnotes; lists of texts are part of the text
    dropGarbageEdges(b);
    for (const c of b.chapters) if (/^(Sermon|Address)/.test(c.title)) { textSig(c); if (c.blocks[0]?.t !== 'sig') sigFirst(c); }
    // song titles: "1. THE BARREN FIG TREE." → heading
    mapBlocks(b, (x) => (x.t === 'h' && isCaps(x.text) ? { t: 'h', text: titleCase(x.text).replace(/\.$/, '') } : x));
    // the titles of the Songs of Zion (numbered titles are lost with the page numbers): put them back before each song's first line
    const songs = b.chapters.find((c) => c.title === 'Songs of Zion');
    songs.blocks = songs.blocks.filter((x) => !(x.t === 'h' || /^For A Sabbath CLASS\.?$/.test(textOf(x))));
    const SONGS = [['Within a vineyard', '1. The Barren Fig Tree'], ['“The Lord our Righteousness', '2. Jehovah Tsidkenu'], ['Dark was the night', '3. “They Sing the Song of Moses”'], ['“Whatever way I turned', '4. On Mungo Park’s Finding a Tuft of Green Moss in the African Desert'],
      ['When this passing world', '5. “I Am Debtor”'], ['Like mist on the mountain', '6. Children Called to Christ'], ['When Israel knew not', '7. “Thy Word Is a Lamp unto My Feet, and a Light unto My Path”'], ['Isaiah viii', '8. Fountain of Siloam'], ['I&aiah viii', '8. Fountain of Siloam'], ['How pleasant to me thy deep', '9. The Sea of Galilee'],
      ['Luke viii. 22', '10. To Yonder Side'], ['Lord, this swelling', '11. On the Mediterranean Sea, in the Bay of Carmel'], ['Suffer me to come', '12. The Child Coming to Jesus'], ['Matt', '13. Oil in the Lamp: For a Sabbath Class'], ['Who died Feb', '14. On J. T., a Believing Boy']];
    const done = new Set();
    songs.blocks = songs.blocks.flatMap((x) => {
      const t = textOf(x).replace(/^[“"]\s*/, (q) => q.trim());
      const hit = SONGS.find(([first, title]) => !done.has(title) && (t.startsWith(first) || t.replace(/^[0O]\s/, '').startsWith(first)));
      if (!hit) return [x];
      done.add(hit[1]);
      return [{ t: 'h', text: hit[1] }, x];
    });
    console.log(`  song titles placed: ${done.size} of 14`);
    mapBlocks({ chapters: [songs] }, (x) => (x.t === 'v' ? { t: 'v', text: x.text.replace(/^([“‘]?)0 /, '$1O ').replace(/^I&aiah viii\. G\.$/, 'Isaiah viii. 6.').replace(/Righteousness\/$/, 'Righteousness.”').replace(/\btide less\b/, 'tideless') } : x));
    const last = b.chapters[b.chapters.length - 1]; last.blocks.push('Even so, Lord! Amen.');
  },
});

// ═════════════════════════════ main (keep last) ═════════════════════════════
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'ccel') book = buildCcel(spec);
  else if (spec.kind === 'text') book = buildText(spec);
  else if (spec.kind === 'ocr') book = buildOcr(spec);
  else throw new Error(`unknown kind ${spec.kind}`);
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
    }
  }
  if (problems.length) console.warn('  ! ' + problems.slice(0, 8).join('\n  ! '));
}
const failed = [];
for (const spec of BOOKS) if ((!ONLY && !spec.skip) || ONLY?.includes(spec.id)) { try { buildOne(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); } }
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
