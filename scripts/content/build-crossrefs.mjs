#!/usr/bin/env node
/**
 * Build Bible cross-references from The Treasury of Scripture Knowledge (content/crossrefs/).
 * Format: docs/CONTENT_FORMAT.md → "Cross-references" (<BOOK>.dat files are minified JSON:
 *   { "3:16": ["LUK.2.14", "ROM.5.8", …], … }).
 *
 * Source
 *   tsk   The Treasury of Scripture Knowledge (Canne, Browne, Blayney, Scott and others, c. 1880;
 *         commonly associated with R. A. Torrey's introduction). Public domain.
 *         CrossWire SWORD module "TSK" v1.4 (zCom, ThML, KJV versification,
 *         DistributionLicense=Public Domain):
 *           https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/TSK.zip
 *
 * What is extracted
 *   Each verse entry holds keyword headings ("God.", "gave.") followed by <scripRef> lists such as
 *   "Lu 2:14; Ro 5:8; 2Co 5:19-21". References are emitted in TSK order (keyword by keyword),
 *   de-duplicated, as USFM `BOOK.c.v`, `BOOK.c.v-v2` (same chapter) or `BOOK.c` (whole chapter).
 *   Comma lists of consecutive verses are merged ("Ro 1:19,20" → ROM.1.19-20); a cross-chapter
 *   range keeps its start verse only ("Isa 13:1-14:32" → ISA.13.1), as does a descending range
 *   (source typos like "Mt 26:6-5"). Bare "n:n" / "n" refer to the
 *   book / chapter in context (the verse's own at the start of a keyword list). Chapter-outline
 *   links (<scripRef passage="…">), Torrey's notes, "*marg:"-style remarks and the stray
 *   chapter-0 slots (which duplicate the previous book's last entry) are ignored. A verse never
 *   lists itself. Every reference is validated against content/bible/kjv/books/<BOOK>.json;
 *   invalid ones are dropped and counted.
 *
 * Usage
 *   node scripts/content/build-crossrefs.mjs [--raw DIR] [--out DIR] [--check "JHN 3:16" ...]
 *     --raw DIR   download/cache directory (default $CROSSREF_RAW_DIR or <tmpdir>/raw-tsk)
 *     --out DIR   output directory (default content/crossrefs)
 *   Requires `curl` and `unzip`. Downloaded files are untrusted data: they are only parsed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SwordCommentary, BOOK_IDS } from './sword-reader.mjs';

const TSK_URL = 'https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/TSK.zip';
const TSK_INFO = 'https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TSK';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

// ---------------------------------------------------------------------------------------------
// args

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const RAW = path.resolve(opt('--raw', process.env.CROSSREF_RAW_DIR || path.join(os.tmpdir(), 'raw-tsk')));
const OUT = path.resolve(opt('--out', path.join(ROOT, 'content/crossrefs')));
const CHECKS = args.flatMap((a, i) => (args[i - 1] === '--check' ? [a] : []));

// ---------------------------------------------------------------------------------------------
// download

function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  console.log(`downloading ${url}`);
  execFileSync('curl', ['-sS', '-f', '-L', '--retry', '3', '-m', '600', '-o', dest + '.part', url], { stdio: 'inherit' });
  fs.renameSync(dest + '.part', dest);
  return dest;
}

function fetchModule() {
  const zip = download(TSK_URL, path.join(RAW, 'TSK.zip'));
  const modRoot = path.join(RAW, 'mod');
  if (!fs.existsSync(path.join(modRoot, 'mods.d', 'tsk.conf'))) {
    fs.mkdirSync(modRoot, { recursive: true });
    execFileSync('unzip', ['-o', '-q', zip, '-d', modRoot], { stdio: 'inherit' });
  }
  return modRoot;
}

// ---------------------------------------------------------------------------------------------
// KJV verse counts (validation)

const KJV = {};
for (const id of BOOK_IDS) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/bible/kjv/books', `${id}.json`), 'utf8'));
  KJV[id] = j.chapters.map((c) => c.length);
}

// ---------------------------------------------------------------------------------------------
// TSK book abbreviations → USFM ("Jud" is Judges, "Jude" is Jude in this module)

const ABBR = {
  Ge: 'GEN', Ex: 'EXO', Le: 'LEV', Nu: 'NUM', De: 'DEU', Jos: 'JOS', Jud: 'JDG', Ru: 'RUT',
  '1Sa': '1SA', '2Sa': '2SA', '1Ki': '1KI', '2Ki': '2KI', '1Ch': '1CH', '2Ch': '2CH', Ezr: 'EZR',
  Ne: 'NEH', Es: 'EST', Job: 'JOB', Ps: 'PSA', Pr: 'PRO', Ec: 'ECC', So: 'SNG', Isa: 'ISA',
  Jer: 'JER', La: 'LAM', Eze: 'EZK', Da: 'DAN', Ho: 'HOS', Joe: 'JOL', Am: 'AMO', Ob: 'OBA',
  Jon: 'JON', Mic: 'MIC', Na: 'NAM', Hab: 'HAB', Zep: 'ZEP', Hag: 'HAG', Zec: 'ZEC', Mal: 'MAL',
  Mt: 'MAT', Mr: 'MRK', Lu: 'LUK', Joh: 'JHN', Ac: 'ACT', Ro: 'ROM', '1Co': '1CO', '2Co': '2CO',
  Ga: 'GAL', Eph: 'EPH', Php: 'PHP', Col: 'COL', '1Th': '1TH', '2Th': '2TH', '1Ti': '1TI',
  '2Ti': '2TI', Tit: 'TIT', Phm: 'PHM', Heb: 'HEB', Jas: 'JAS', '1Pe': '1PE', '2Pe': '2PE',
  '1Jo': '1JN', '2Jo': '2JN', '3Jo': '3JN', Jude: 'JUD', Re: 'REV',
};
const ONE_CHAPTER = new Set(['OBA', 'PHM', '2JN', '3JN', 'JUD']);

// ---------------------------------------------------------------------------------------------
// reference-list parser

const stats = { unknownWords: new Map(), crossChapter: 0, crossBook: 0 };

function tokenize(s) {
  s = s.replace(/,\s*-/g, '-'); // "2Th 1:7,-9"
  const toks = [];
  const re = /([1-3]?[A-Za-z]+)|(\d+)|([:\-,;])|(\S)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) {
      if (ABBR[m[1]]) toks.push({ t: 'B', v: ABBR[m[1]] });
      else {
        toks.push({ t: 'W', v: m[1] });
        stats.unknownWords.set(m[1], (stats.unknownWords.get(m[1]) || 0) + 1);
      }
    } else if (m[2]) toks.push({ t: 'N', v: +m[2] });
    else if (m[3]) toks.push({ t: m[3] });
    else toks.push({ t: 'W', v: m[4] });
  }
  return toks;
}

/**
 * Parse one <scripRef> list. `ctx` = {book, chap} is read and updated (book/chapter context
 * carries from one ref to the next, and across continuation lines of the same keyword).
 * Returns [{book, c, v, v2}] (v null = whole chapter; v2 null = single verse).
 */
function parseList(s, ctx) {
  const toks = tokenize(s);
  const out = [];
  let i = 0;
  let afterBook = false; // a book name was just read: the next number is a chapter
  const peek = (k = 0) => toks[i + k] || { t: 'END' };

  // after a start verse: optional "-end" (same chapter), "-c:v" (cross-chapter) or "- Book c:v"
  function finishRange(book, c, v) {
    if (peek().t === '-' && peek(1).t === 'N' && peek(2).t === ':') {
      stats.crossChapter++;
      out.push({ book, c, v, v2: null });
      ctx.chap = peek(1).v; // later bare verses belong to the end chapter
      i += 3;
      if (peek().t === 'N') i++; // end verse
      while (peek().t === '-' && peek(1).t === 'N') i += 2; // "Eze 26:1-28:1-19"
      return;
    }
    if (peek().t === '-' && peek(1).t === 'N') {
      out.push({ book, c, v, v2: peek(1).v });
      i += 2;
      return;
    }
    if (peek().t === '-' && peek(1).t === 'B') stats.crossBook++; // "1Sa 1:1- 2Ch 36:23"
    if (peek().t === '-') i++;
    out.push({ book, c, v, v2: null });
  }

  while (i < toks.length) {
    const tk = toks[i];
    if (tk.t === 'B') {
      ctx.book = tk.v;
      ctx.chap = null;
      afterBook = true;
      i++;
      continue;
    }
    if (tk.t === 'N') {
      if (peek(1).t === ':') {
        // chapter:verse
        ctx.chap = tk.v;
        afterBook = false;
        i += 2;
        if (peek().t === 'N') {
          const v = peek().v;
          i++;
          finishRange(ctx.book, ctx.chap, v);
        }
        // "Pr 1:,27,28" → chapter only; the following bare numbers are its verses
        continue;
      }
      if (afterBook) {
        afterBook = false;
        if (ONE_CHAPTER.has(ctx.book)) {
          ctx.chap = 1;
          i++;
          finishRange(ctx.book, 1, tk.v);
        } else {
          ctx.chap = tk.v;
          i++;
          out.push({ book: ctx.book, c: tk.v, v: null, v2: null });
        }
        continue;
      }
      // bare verse in the current chapter
      i++;
      if (ctx.book && ctx.chap) finishRange(ctx.book, ctx.chap, tk.v);
      continue;
    }
    if (tk.t === 'W') afterBook = false;
    // ':' after a complete verse ("28:17:19"), ',', ';', '-' strays and words are separators
    i++;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// entry → reference list

function refsForEntry(text, book, chap) {
  // Walk the entry: keyword text resets the context to the verse's own book/chapter;
  // a <scripRef> directly after another one (only <br/> between) continues the same list.
  const refs = [];
  const re = /<scripRef(\s[^>]*)?>([\s\S]*?)<\/scripRef>/g;
  let m, last = 0, ctx = null;
  while ((m = re.exec(text))) {
    const between = text.slice(last, m.index).replace(/<br\s*\/?>/g, '').trim();
    last = re.lastIndex;
    if (m[1] && /passage\s*=/.test(m[1])) { ctx = null; continue; } // chapter-outline link
    if (!ctx || between) ctx = { book, chap };
    refs.push(...parseList(m[2], ctx));
  }
  return refs;
}

const fmt = (r) => (r.v == null ? `${r.book}.${r.c}` : r.v2 ? `${r.book}.${r.c}.${r.v}-${r.v2}` : `${r.book}.${r.c}.${r.v}`);

function valid(r) {
  const ch = KJV[r.book];
  if (!ch || !Number.isInteger(r.c) || r.c < 1 || r.c > ch.length) return false;
  if (r.v == null) return true;
  const n = ch[r.c - 1];
  if (r.v < 1 || r.v > n) return false;
  if (r.v2 != null && (r.v2 <= r.v || r.v2 > n)) return false;
  return true;
}

/** Merge "19,20" → 19-20 (consecutive refs in the same chapter whose verses touch). */
function mergeAdjacent(refs) {
  const out = [];
  for (const r of refs) {
    const p = out[out.length - 1];
    if (p && r.v != null && p.v != null && p.book === r.book && p.c === r.c && r.v === (p.v2 ?? p.v) + 1) {
      p.v2 = r.v2 ?? r.v;
    } else out.push({ ...r });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// main

function main() {
  const modRoot = fetchModule();
  const tsk = new SwordCommentary(modRoot, 'TSK');
  const byBook = Object.fromEntries(BOOK_IDS.map((id) => [id, {}]));
  const totals = { entries: 0, parsed: 0, repaired: 0, invalid: 0, self: 0, dupes: 0, linked: 0, ignoredChapterSlots: 0 };
  const invalidSamples = [];
  const lastRefs = new Map(); // for SWORD-linked verses: key of the run start → raw refs

  for (const e of tsk.entries()) {
    if (e.kind !== 'verse') {
      if (e.text) totals.ignoredChapterSlots++;
      continue;
    }
    let raw;
    if (e.linkedTo) {
      totals.linked++;
      raw = lastRefs.get(`${e.linkedTo.book}.${e.linkedTo.chapter}.${e.linkedTo.verse}`) || [];
    } else {
      if (!e.text) continue;
      totals.entries++;
      raw = refsForEntry(e.text, e.book, e.chapter);
      lastRefs.set(`${e.book}.${e.chapter}.${e.verse}`, raw);
    }
    totals.parsed += raw.length;
    // source typos such as "Mt 26:6-5": keep the start verse of a descending range
    raw = raw.map((r) => (r.v2 != null && r.v2 <= r.v ? (totals.repaired++, { ...r, v2: null }) : r));
    const self = `${e.book}.${e.chapter}.${e.verse}`;
    const seen = new Set();
    const list = [];
    for (const r of mergeAdjacent(raw.filter((r) => {
      if (valid(r)) return true;
      totals.invalid++;
      if (invalidSamples.length < 40) invalidSamples.push(`${e.book} ${e.chapter}:${e.verse} → ${fmt(r)}`);
      return false;
    }))) {
      const s = fmt(r);
      if (s === self) { totals.self++; continue; }
      if (seen.has(s)) { totals.dupes++; continue; }
      seen.add(s);
      list.push(s);
    }
    if (list.length) byBook[e.book][`${e.chapter}:${e.verse}`] = list;
  }

  fs.mkdirSync(OUT, { recursive: true });
  let verses = 0, refs = 0, bytes = 0;
  const sizes = [];
  for (const id of BOOK_IDS) {
    const obj = byBook[id];
    const keys = Object.keys(obj).sort((a, b) => {
      const [ac, av] = a.split(':').map(Number), [bc, bv] = b.split(':').map(Number);
      return ac - bc || av - bv;
    });
    const sorted = Object.fromEntries(keys.map((k) => [k, obj[k]]));
    const json = JSON.stringify(sorted);
    fs.writeFileSync(path.join(OUT, `${id}.dat`), json);
    const n = keys.reduce((s, k) => s + obj[k].length, 0);
    verses += keys.length;
    refs += n;
    bytes += Buffer.byteLength(json);
    sizes.push({ id, verses: keys.length, refs: n, bytes: Buffer.byteLength(json) });
  }
  const meta = {
    id: 'tsk',
    title: 'Treasury of Scripture Knowledge',
    shortTitle: 'TSK',
    author: 'Canne, Browne, Blayney, Scott and others (R. A. Torrey edition)',
    year: 1880,
    description:
      'The Treasury of Scripture Knowledge: cross-references and parallel passages for nearly every verse of the Bible, arranged by key word or phrase of each verse.',
    source: TSK_INFO,
    license: 'public-domain',
    verses,
    refs,
  };
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

  console.log(`TSK entries with text: ${totals.entries} (+${totals.linked} linked verses); ignored chapter-0 slots: ${totals.ignoredChapterSlots}`);
  console.log(`parsed refs: ${totals.parsed}; descending ranges cut to start verse: ${totals.repaired}; invalid (dropped): ${totals.invalid}; self-refs dropped: ${totals.self}; duplicates dropped: ${totals.dupes}`);
  console.log(`cross-chapter ranges cut to start verse: ${stats.crossChapter}; cross-book ranges: ${stats.crossBook}`);
  console.log(`output: ${verses} verses with cross-refs, ${refs} refs, ${(bytes / 1048576).toFixed(2)} MB in ${BOOK_IDS.length} files`);
  console.log('per file: ' + sizes.map((s) => `${s.id} ${(s.bytes / 1024).toFixed(0)}K`).join(', '));
  const words = [...stats.unknownWords].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([w, n]) => `${w}×${n}`).join(' ');
  console.log(`non-book words in ref lists (ignored): ${words}`);
  if (invalidSamples.length) console.log('invalid samples:\n  ' + invalidSamples.join('\n  '));
  for (const c of CHECKS) {
    const m = /^(\S+)\s+(\d+):(\d+)$/.exec(c);
    if (!m) continue;
    console.log(`\n${c}: ${(byBook[m[1]]?.[`${m[2]}:${m[3]}`] || []).join(' ')}`);
  }
}

main();
