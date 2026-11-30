#!/usr/bin/env node
/**
 * Build the Strong's word-study content (see docs/CONTENT_FORMAT.md, "Strong's word study").
 *
 * Sources (all public domain):
 *   KJV with Strong's numbers — eBible.org 1769 KJV USFM (the same archive build-kjv.mjs reads; its
 *     \w word|strong="H7225"\w* markup carries the numbers):
 *       https://ebible.org/Scriptures/eng-kjv_usfm.zip            (details: https://ebible.org/find/details.php?id=eng-kjv)
 *   Hebrew dictionary text (definition, KJV renderings, derivation, pronunciation) — CrossWire SWORD
 *     module StrongsHebrew 1.2 (Bible Foundation / Michael Grier e-text of Strong's 1890 dictionary,
 *     "Public Domain -- Copy Freely"):
 *       https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/StrongsHebrew.zip
 *   Hebrew lemma (Hebrew script) and diacritic transliteration — SWORD module StrongsRealHebrew
 *     (Jens Grebner's Strong's Hebrew, DistributionLicense=Public Domain), from the Xiphos repository:
 *       http://ftp.xiphos.org/sword/pub/sword/zip/StrongsRealHebrew.zip
 *   Greek dictionary — SWORD module StrongsRealGreek 1.5 (Ulrik Sandborg-Petersen's XML of Strong's
 *     1890 Greek dictionary with real Greek, DistributionLicense=Public Domain), Xiphos repository:
 *       http://ftp.xiphos.org/sword/pub/sword/zip/StrongsRealGreek.zip
 * Not used: the OpenScriptures Strong's JSON/XML (CC-BY-SA / CC BY 4.0 digital editions).
 *
 * The verse text is cleaned exactly as build-kjv.mjs does (same USFM paragraph handling and inline
 * stripping), except that each \w…\w* word keeps its Strong's number. The tagged characters are then
 * aligned to content/bible/kjv/books/<BOOK>.json so that joining a verse's segments reproduces that
 * verse exactly; a verse that cannot be aligned falls back to a single untagged string.
 *
 * Output:
 *   content/strongs/kjv/<BOOK>.dat         { book, chapters: [[ [segment…], … ], …] }
 *   content/strongs/hebrew.dat, greek.dat  { "H430": { lemma, translit, pron, def, kjv, derivation } }
 *   content/strongs/index/H.dat, G.dat     { "H430": { n, refs: ["GEN.1.1", …] } }
 *   content/strongs/meta.json
 *
 * Usage:
 *   node scripts/content/build-strongs.mjs [rawDir] [--refresh]
 *     rawDir  directory for downloaded raw files (default: $STRONGS_RAW_DIR or <os tmpdir>/raw-strongs).
 * Requires the `unzip` command-line tool.
 *
 * Raw files are untrusted data: they are only read and parsed; nothing in them is executed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KJV_ZIP_URL = 'https://ebible.org/Scriptures/eng-kjv_usfm.zip';
const KJV_SOURCE_URL = 'https://ebible.org/find/details.php?id=eng-kjv';
const HEB_URL = 'https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/StrongsHebrew.zip';
const HEB_REAL_URL = 'http://ftp.xiphos.org/sword/pub/sword/zip/StrongsRealHebrew.zip';
const GRK_REAL_URL = 'http://ftp.xiphos.org/sword/pub/sword/zip/StrongsRealGreek.zip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const KJV_DIR = path.join(ROOT, 'content', 'bible', 'kjv', 'books');
const OUT_DIR = path.join(ROOT, 'content', 'strongs');

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const rawDir = path.resolve(
  args.find((a) => !a.startsWith('--')) || process.env.STRONGS_RAW_DIR || path.join(os.tmpdir(), 'raw-strongs'),
);

const BOOKS = (
  'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA ' +
  'JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO ' +
  '2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'
).split(' ');

// ---------------------------------------------------------------------------------------------
// Downloads

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

/** Download a zip (if needed) and unzip it into its own directory; returns that directory. */
async function ensureZip(url, name, pattern) {
  const zip = path.join(rawDir, `${name}.zip`);
  const dir = path.join(rawDir, name);
  if (refresh || !fs.existsSync(zip)) {
    console.log(`downloading ${url}`);
    await download(url, zip);
  }
  if (refresh || !fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('unzip', ['-q', '-o', zip, ...(pattern ? [pattern] : []), '-d', dir]);
  }
  return dir;
}

function findFile(dir, re) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      const f = findFile(p, re);
      if (f) return f;
    } else if (re.test(e.name)) return p;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Tagged KJV (USFM parsing mirrors build-kjv.mjs exactly)

const T_OPEN = '\u0001';
const T_MID = '\u0002';
const T_CLOSE = '\u0003';

/** "H0430" -> "H430" */
const normNum = (s) => {
  const m = /^([GH])0*(\d+)$/.exec(s.trim());
  if (!m) throw new Error(`bad Strong's number ${s}`);
  return m[1] + m[2];
};

/** build-kjv.mjs's stripInline, but each \w word keeps its number between control-character markers. */
function stripInlineTagged(s) {
  return s
    .replace(/\\f\s.*?\\f\*/g, '')
    .replace(/\\x\s.*?\\x\*/g, '')
    .replace(/\\\+?w\s+([^|\\]*?)(?:\|([^\\]*))?\\\+?w\*/g, (m, word, attrs) => {
      const st = attrs && /strong="([^"]*)"/.exec(attrs);
      if (!st || !st[1].trim()) return word;
      const nums = st[1].split(/[\s,]+/).filter(Boolean).map(normNum);
      return T_OPEN + nums.join(' ') + T_MID + word + T_CLOSE;
    })
    .replace(/\\\+?[a-z]+\d*\*/g, '')
    .replace(/\\\+?[a-z]+\d* ?/g, '')
    .replace(/¶/g, '')
    .replace(/[[\]{}]/g, '');
}

const SKIP_PARA = new Set(['id', 'ide', 'h', 'toc1', 'toc2', 'toc3', 'mt', 'mt1', 'mt2', 'mt3', 'ms', 'ms1',
  'imt', 'imt1', 'ip', 'is', 'is1', 'd', 's', 's1', 's2', 'r', 'rem', 'cl', 'sp']);
const TEXT_PARA = new Set(['p', 'q', 'q1', 'q2', 'q3', 'm', 'pi', 'b', 'nb', 'li', 'li1', 'pmo', 'mi']);

/** Returns chapters -> verses -> raw (unstripped) joined USFM fragment string. */
function parseUsfmRaw(text, expectId) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const chapters = [];
  let cur = null;
  let chap = null;
  let id = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    const m = /^\\([a-z]+\d*)\s?(.*)$/.exec(line);
    if (!m) {
      if (cur) cur.push(line);
      continue;
    }
    const [, tag, rest] = m;
    if (tag === 'id') { id = rest.trim().split(/\s+/)[0]; continue; }
    if (tag === 'c') {
      const n = parseInt(rest, 10);
      if (n !== chapters.length + 1) throw new Error(`${expectId}: chapter ${n} out of order`);
      chap = [];
      chapters.push(chap);
      cur = null;
      continue;
    }
    if (tag === 'v') {
      const vm = /^(\d+)\s*(.*)$/.exec(rest);
      if (!vm) throw new Error(`${expectId}: bad verse line ${line.slice(0, 40)}`);
      const n = parseInt(vm[1], 10);
      if (!chap || n !== chap.length + 1) throw new Error(`${expectId} ${chapters.length}: verse ${n} out of order`);
      cur = [vm[2]];
      chap.push(cur);
      continue;
    }
    if (SKIP_PARA.has(tag)) { cur = null; continue; }
    if (TEXT_PARA.has(tag)) { if (cur && rest.trim()) cur.push(rest); continue; }
    throw new Error(`${expectId}: unhandled paragraph marker \\${tag}`);
  }
  if (id !== expectId) throw new Error(`expected \\id ${expectId}, got ${id}`);
  return chapters.map((ch) => ch.map((frags) => frags.join(' ')));
}

/** Marked string -> [{c, tag}] (markers removed). */
function taggedChars(marked) {
  const out = [];
  let tag = null;
  let i = 0;
  while (i < marked.length) {
    const c = marked[i];
    if (c === T_OPEN) {
      const j = marked.indexOf(T_MID, i);
      tag = marked.slice(i + 1, j);
      i = j + 1;
      continue;
    }
    if (c === T_CLOSE) { tag = null; i++; continue; }
    out.push({ c, tag });
    i++;
  }
  return out;
}

/**
 * Align tagged characters to the published plain text (which differs only by whitespace
 * normalisation). Returns per-character tags for `plain`, or null if they cannot be aligned.
 */
function align(chars, plain) {
  const tags = new Array(plain.length).fill(null);
  let p = 0;
  const ws = (ch) => /\s/.test(ch);
  for (const { c, tag } of chars) {
    if (p < plain.length && (plain[p] === c || (ws(c) && plain[p] === ' '))) {
      tags[p++] = tag;
    } else if (ws(c)) {
      continue;
    } else {
      return null;
    }
  }
  return p === plain.length ? tags : null;
}

/** Group per-character tags into segments; whitespace at the edges of a tagged run is untagged. */
function toSegments(plain, tags) {
  const runs = [];
  for (let i = 0; i < plain.length; ) {
    let j = i;
    while (j < plain.length && tags[j] === tags[i]) j++;
    const text = plain.slice(i, j);
    const tag = tags[i];
    if (tag) {
      const lead = /^\s*/.exec(text)[0];
      const trail = /\s*$/.exec(text.slice(lead.length))[0];
      const core = text.slice(lead.length, text.length - trail.length);
      if (lead) runs.push([lead, null]);
      if (core) runs.push([core, tag]);
      if (trail) runs.push([trail, null]);
    } else runs.push([text, null]);
    i = j;
  }
  const segs = [];
  for (const [text, tag] of runs) {
    const last = segs[segs.length - 1];
    if (!tag && typeof last === 'string') segs[segs.length - 1] = last + text;
    else segs.push(tag ? [text, tag] : text);
  }
  return segs;
}

async function buildTaggedKjv() {
  const usfmDir = await ensureZip(KJV_ZIP_URL, 'eng-kjv_usfm', '*.usfm');
  const files = fs.readdirSync(usfmDir);
  const index = { H: new Map(), G: new Map() };
  const mismatches = [];
  const used = new Set();
  let verses = 0;
  let taggedSegs = 0;
  for (const id of BOOKS) {
    const file = files.find((f) => new RegExp(`^\\d+-${id}eng-kjv\\.usfm$`).test(f));
    if (!file) throw new Error(`no USFM file for ${id}`);
    const raw = parseUsfmRaw(fs.readFileSync(path.join(usfmDir, file), 'utf8'), id);
    const plainBook = JSON.parse(fs.readFileSync(path.join(KJV_DIR, `${id}.json`), 'utf8'));
    if (raw.length !== plainBook.chapters.length) throw new Error(`${id}: chapter count differs`);
    const chapters = raw.map((ch, ci) => {
      const plainCh = plainBook.chapters[ci];
      if (ch.length !== plainCh.length) throw new Error(`${id} ${ci + 1}: verse count differs`);
      return ch.map((usfm, vi) => {
        verses++;
        const ref = `${id}.${ci + 1}.${vi + 1}`;
        const plain = plainCh[vi];
        const tags = align(taggedChars(stripInlineTagged(usfm)), plain);
        if (!tags) {
          mismatches.push(ref);
          return [plain];
        }
        const segs = toSegments(plain, tags);
        if (segs.map((s) => (typeof s === 'string' ? s : s[0])).join('') !== plain) {
          throw new Error(`${ref}: segments do not join to the verse text`);
        }
        for (const s of segs) {
          if (typeof s === 'string') continue;
          taggedSegs++;
          for (const num of s[1].split(' ')) {
            used.add(num);
            const list = index[num[0]].get(num) || [];
            if (list[list.length - 1] !== ref) list.push(ref);
            index[num[0]].set(num, list);
          }
        }
        return segs;
      });
    });
    fs.writeFileSync(path.join(OUT_DIR, 'kjv', `${id}.dat`), JSON.stringify({ book: id, chapters }));
  }
  return { index, mismatches, used, verses, taggedSegs };
}

// ---------------------------------------------------------------------------------------------
// SWORD lexicon modules (RawLD: 6-byte index entries; RawLD4: 8-byte)

function readRawLD(base, idxWidth, encoding) {
  const idx = fs.readFileSync(base + '.idx');
  const dat = fs.readFileSync(base + '.dat');
  const out = new Map();
  for (let i = 0; i + idxWidth <= idx.length; i += idxWidth) {
    const off = idx.readUInt32LE(i);
    const size = idxWidth === 8 ? idx.readUInt32LE(i + 4) : idx.readUInt16LE(i + 4);
    const s = dat.subarray(off, off + size).toString(encoding);
    const nl = s.indexOf('\n');
    const key = s.slice(0, nl).replace(/[\\\r]/g, '').trim();
    if (/^\d+$/.test(key) && !out.has(String(+key))) out.set(String(+key), s.slice(nl + 1));
  }
  return out;
}

const decodeEntities = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&');
const clean = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:)])/g, '$1').replace(/\(\s+/g, '(').trim();

const DERIV_RE = new RegExp(
  '^(\\(\\w+\\)\\s*)?(a |an |the )?(primitive|primary|root|from|of |plural|feminine|masculine|neuter|apparently|apparent|' +
    'probably|perhaps|contracted|contraction|prolonged|corresponding|active|passive|middle|intensive|denominative|' +
    'causative|reduplicat|abbreviat|shortened|form|variation|orthographical|transposed|modified|compound|compare|' +
    'identical|same|accusative|genitive|dative|comparative|superlative|imperative|future|aorist|perfect|participle|' +
    'unused|collateral|derivative|diminutive|enlarged|strengthened|Hebraism|Chaldee|Aramaic|patronymic|patrial|' +
    'a clerical|clerical|for [GH]\\d|by contraction|by reduplication|by transposition|by permutation|by orthographical|' +
    'used|properly (a |the )?(primitive|root|passive|active|participle|feminine|plural|masculine|adverb)|adverb|' +
    'a particle|particle|demonstrative|nasalized|lengthened|another form|alternate|ordinal|cardinal|' +
    'construct|infinitive|imperfect|a word|in the sense|akin|kindred|equivalent|properly from|including|either|' +
    'ultimately|as if|(first|second|third) person|(the )?simpler|irregular|multiplicative|the decade|prolongation|' +
    'multiple|fem\\.? |corresp|ord\\. |rom [GH]\\d|all by|' +
    'properly,? (a |the )?(comparative|constructive|neuter|feminine|masculine|plural|participle|active|passive|from|abstract))',
  'i',
);

/** Split on ";" outside parentheses. */
function clauses(s) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ';' && depth === 0) {
      out.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(s.slice(start).trim());
  return out.filter(Boolean);
}

// Clauses listing alternate spellings, e.g. "or (shortened) ʼêphâh (ay-faw')", which precede the derivation.
const PRON_RE = /\([a-z]+(-[a-z']+)*'\)|\([a-z]+(-[a-z']+)+\)|\\[a-z' -]+\\/i;
const ROOT_PREFIX_RE = /^((?:\(\w+\) )?(?:a primitive root|from [GH]\d+(?: and [GH]\d+)?))[,.:]?\s+(?=\S)/i;
const ONLY_DERIV_RE = /corresponding to|same as|variation|form of|for [GH]\d|(feminine|masculine|plural) of/i;

/** Split Strong's running text into derivation / definition / KJV renderings. */
function splitEntry(text) {
  let pre = text;
  let kjv = '';
  for (const sep of [/:\s*--\s*/, /--\s*/, /:\s*-\s*(?=\S)/, /[;,]?\s+-(?=[^\s-])/]) {
    const m = sep.exec(text);
    if (m) {
      pre = text.slice(0, m.index);
      kjv = text.slice(m.index + m[0].length);
      break;
    }
  }
  if (!kjv) {
    const k = text.lastIndexOf(': ');
    if (k > 0 && text.length - k < 80) {
      pre = text.slice(0, k);
      kjv = text.slice(k + 2);
    }
  }
  const cl = clauses(pre.trim());
  let derivation = '';
  let def = cl.join('; ');
  let di = -1;
  for (let i = 0; i < cl.length; i++) {
    if (PRON_RE.test(cl[i]) || /^or\b/i.test(cl[i])) continue; // an alternate spelling
    if (DERIV_RE.test(cl[i])) di = i;
    break;
  }
  if (di >= 0 && di < cl.length - 1) {
    derivation = cl.slice(0, di + 1).join('; ') + ';';
    def = cl.slice(di + 1).join('; ');
  } else if (di >= 0 && ONLY_DERIV_RE.test(cl[di])) {
    derivation = cl.join('; ');
    def = '';
  } else if (ROOT_PREFIX_RE.test(cl[0])) {
    // "a primitive root, to chop up" / "from H4422, cement"
    const m = ROOT_PREFIX_RE.exec(cl[0]);
    derivation = m[1] + ';';
    def = [cl[0].slice(m[0].length), ...cl.slice(1)].join('; ');
  }
  kjv = kjv.replace(/(^|[\s(,[])X\s*(?=\S)/g, '$1×').trim();
  return { def: def.replace(/[:;,]$/, '').trim(), kjv, derivation };
}

const HEB_TRANSLIT_MAP = { "'": 'ʼ', '‛': 'ʻ', 'ώ': 'ś', 'ţ': 'ṭ' };
const hebTranslit = (s) =>
  s.replace(/<sup>(?:<[^>]+>)*e(?:<\/[^>]+>)*<\/sup>/g, 'ᵉ').replace(/<[^>]+>/g, '')
    .replace(/['‛ώţ]/g, (c) => HEB_TRANSLIT_MAP[c]);

async function buildHebrew() {
  const bfDir = await ensureZip(HEB_URL, 'StrongsHebrew');
  const realDir = await ensureZip(HEB_REAL_URL, 'StrongsRealHebrew');
  const bf = readRawLD(findFile(bfDir, /^strongshebrew\.dat$/).replace(/\.dat$/, ''), 6, 'latin1');
  const real = readRawLD(findFile(realDir, /^strongsrealhebrew\.dat$/).replace(/\.dat$/, ''), 8, 'utf8');
  const dict = {};
  const problems = [];
  for (let n = 1; n <= 8674; n++) {
    const key = String(n);
    const b = bf.get(key);
    const r = real.get(key);
    if (!b) { problems.push(`H${n}: missing from StrongsHebrew`); continue; }
    // Real Hebrew header: <a name><b>n</b></a><br /> HEBREW…<br /> [translit…] \<i>pron</i>\<br />
    // (a few entries use <pronunciation>…</pronunciation> instead; only the Hebrew is taken from those)
    let lemma = '';
    let forms = [];
    let realPron = '';
    if (r) {
      const m = /<br \/>([^]*?)<br \/>\s*\[([^\]]*)\]\s*\\<i>([^]*?)<\/i>\\/.exec(r);
      const hm = m || /<br \/>([^<]*)(?:<sup>[^]*?<\/sup>)?\s*<br \/>/.exec(r);
      if (hm) {
        const heb = hm[1].replace(/<sup>[^]*?<\/sup>/g, '').replace(/<[^>]+>/g, '').trim().split(/\s+/);
        lemma = heb[heb.length - 1] || ''; // forms are stored in reverse (right-to-left) order
      }
      if (m) {
        forms = hebTranslit(m[2]).trim().split(/\s+/);
        realPron = m[3].replace(/[{}]/g, '').trim().split(/\s+/)[0] || '';
      } else problems.push(`H${n}: StrongsRealHebrew header without transliteration (used StrongsHebrew's)`);
      if (!lemma) problems.push(`H${n}: no Hebrew lemma`);
    } else problems.push(`H${n}: missing from StrongsRealHebrew`);

    const lines = b.replace(/\s*&\x8a\s*/g, ' ').split(/\r?\n/);
    const header = lines[0].trim().split(/\s{2,}/);
    const refs = new Map(); // number -> "H"|"G"
    const body = [];
    for (const line of lines.slice(1)) {
      const sm = /^\s*see (HEBREW|GREEK) for 0*(\d+)\s*$/.exec(line);
      if (sm) { refs.set(String(+sm[2]), sm[1] === 'HEBREW' ? 'H' : 'G'); continue; }
      body.push(line);
    }
    let text = clean(body.join(' '));
    // Alternate spellings, written "<translit> [(note)] {pron}": the e-text garbles the transliteration
    // (e.g. "rOwrnah {ore-naw'}"), so use StrongsRealHebrew's when the forms line up one-to-one.
    const ALT = /([^\s(){}]+)((?:\s+\([^(){}]*\))?)\s+\{([^{}]*)\}/g;
    const alts = [...text.matchAll(ALT)];
    let k = 0;
    const useReal = alts.length > 0 && forms.length - 1 === alts.length;
    text = text.replace(ALT, (m, word, note, pron) => {
      k++;
      const w = useReal ? forms[k] : word.replace(/^[a-z.>]([A-Z])/, 'ʼ$1');
      return `${w}${note} (${pron.replace(/\s+/g, '')})`;
    });
    // Bare numbers are cross-references when the e-text lists them ("see HEBREW for 0433").
    text = text.replace(/(?<![\d:,.\-])(\d{1,4})(?!\d|:\d|\s+[A-Z][a-z]+\.?\s+\d|\s+(?:Samuel|Kings|Chronicles|John|Peter|Corinthians|Thessalonians|Timothy)\b)/g, (m, d) =>
      (refs.has(String(+d)) ? refs.get(String(+d)) + +d : m));
    const { def, kjv, derivation } = splitEntry(text);
    const translit = forms[0] || hebTranslit((header[1] || '').replace(/`/g, '‛'));
    const bfPron = header.length >= 3 ? header[header.length - 1] : '';
    const pron = /^[a-z][a-z' -]*$/i.test(bfPron) ? bfPron : realPron || bfPron;
    dict[`H${n}`] = { lemma, translit, pron, def, kjv, derivation };
  }
  return { dict, problems };
}

async function buildGreek() {
  const dir = await ensureZip(GRK_REAL_URL, 'StrongsRealGreek');
  const real = readRawLD(findFile(dir, /^strongsrealgreek\.dat$/).replace(/\.dat$/, ''), 8, 'utf8');
  const dict = {};
  const problems = [];
  for (const [key, raw] of real) {
    const n = +key;
    if (/^\s*<a name="\d+">\d+<\/a>\s*Not Used\s*$/.test(raw)) continue;
    const br = raw.indexOf('<br/>');
    if (br < 0) { problems.push(`G${n}: unparsed entry`); continue; }
    const head = raw.slice(0, br);
    const lemma = (/<b>([^<]*)<\/b>/.exec(head) || [])[1] || '';
    const translit = (/\{([^}]*)\}/.exec(head) || [])[1] || '';
    const pron = ((/\\<i>([^<]*)<\/i>\\/.exec(head) || [])[1] || '').trim();
    if (!lemma || !translit) problems.push(`G${n}: missing lemma/translit`);
    let text = raw.slice(br + 5)
      .replace(/<b>([^<]*)<\/b>\s*\[[^\]]*\]\s*\{[^}]*\}/g, '$1') // inline Greek: drop beta code + translit
      .replace(/<a href="sword:\/\/StrongsReal(Greek|Hebrew)\/0*(\d+)">[^<]*<\/a>/g, (m, l, d) => (l === 'Greek' ? 'G' : 'H') + d)
      .replace(/<[^>]+>/g, '')
      .replace(/\s*\\([a-z' -]+)\\\s*/gi, ' ($1) '); // inline pronunciation \doo'-mee\
    text = clean(decodeEntities(text));
    const { def, kjv, derivation } = splitEntry(text);
    dict[`G${n}`] = { lemma: lemma.trim(), translit: translit.trim(), pron, def, kjv, derivation };
  }
  return { dict, problems };
}

// ---------------------------------------------------------------------------------------------

function show(book, c, v) {
  const j = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'kjv', `${book}.dat`), 'utf8'));
  const segs = j.chapters[c - 1][v - 1];
  console.log(`${book} ${c}:${v}: ` + segs.map((s) => (typeof s === 'string' ? JSON.stringify(s) : `[${s[0]}|${s[1]}]`)).join(''));
}

async function main() {
  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'kjv'), { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'index'), { recursive: true });

  const kjv = await buildTaggedKjv();
  const heb = await buildHebrew();
  const grk = await buildGreek();
  fs.writeFileSync(path.join(OUT_DIR, 'hebrew.dat'), JSON.stringify(heb.dict));
  fs.writeFileSync(path.join(OUT_DIR, 'greek.dat'), JSON.stringify(grk.dict));

  for (const L of ['H', 'G']) {
    const out = {};
    const keys = [...kjv.index[L].keys()].sort((a, b) => +a.slice(1) - +b.slice(1));
    for (const k of keys) {
      const refs = kjv.index[L].get(k);
      out[k] = { n: refs.length, refs };
    }
    fs.writeFileSync(path.join(OUT_DIR, 'index', `${L}.dat`), JSON.stringify(out));
  }

  const missing = [...kjv.used].filter((num) => !(num in (num[0] === 'H' ? heb.dict : grk.dict)))
    .sort((a, b) => a[0].localeCompare(b[0]) || +a.slice(1) - +b.slice(1));

  const meta = {
    id: 'strongs',
    name: "Strong's Concordance word study (KJV)",
    license: 'public-domain',
    source: KJV_SOURCE_URL,
    sources: [
      {
        part: 'kjv/*.dat, index/*.dat',
        title: 'King James Version (1769) with Strong\'s numbers, eBible.org USFM',
        url: KJV_ZIP_URL,
        license: 'public-domain',
        note: 'Plain text matches content/bible/kjv (same source and cleaning). Strong\'s tagging as supplied by eBible.org; one number per tagged word.',
      },
      {
        part: 'hebrew.dat (def, kjv, derivation, pron)',
        title: "Strong's Hebrew Bible Dictionary (CrossWire SWORD module StrongsHebrew 1.2; Bible Foundation e-text of James Strong, 1890)",
        url: HEB_URL,
        license: 'public-domain',
        note: 'DistributionLicense=Public Domain ("Public Domain -- Copy Freely").',
      },
      {
        part: 'hebrew.dat (lemma, translit; alternate-form transliterations)',
        title: "Strong's Real Hebrew Bible Dictionary (SWORD module StrongsRealHebrew, Jens Grebner)",
        url: HEB_REAL_URL,
        license: 'public-domain',
        note: 'DistributionLicense=Public Domain. Hebrew lemmas are consonantal (dagesh/shin dots, no vowel points).',
      },
      {
        part: 'greek.dat',
        title: "Strong's Real Greek Bible Dictionary (SWORD module StrongsRealGreek 1.5; Ulrik Sandborg-Petersen's XML of James Strong, 1890)",
        url: GRK_REAL_URL,
        license: 'public-domain',
        note: 'DistributionLicense=Public Domain.',
      },
    ],
    licenseNotes:
      "James Strong's dictionaries (1890) and the 1769 KJV text are public domain in the US. The OpenScriptures " +
      "Strong's editions (JSON CC-BY-SA; HebrewStrong.xml CC BY 4.0) were deliberately not used. Derivation/definition/" +
      'KJV-rendering fields are split heuristically from Strong\'s running text; numbers in the text are cross-references ("H433", "G25").',
    counts: {
      verses: kjv.verses,
      untaggedFallbackVerses: kjv.mismatches.length,
      taggedSegments: kjv.taggedSegs,
      hebrewEntries: Object.keys(heb.dict).length,
      greekEntries: Object.keys(grk.dict).length,
      hebrewNumbersUsed: kjv.index.H.size,
      greekNumbersUsed: kjv.index.G.size,
    },
    built: new Date().toISOString().slice(0, 10),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

  console.log(`verses=${kjv.verses} tagged segments=${kjv.taggedSegs} alignment mismatches=${kjv.mismatches.length}`);
  if (kjv.mismatches.length) console.log('  unaligned (untagged fallback): ' + kjv.mismatches.join(' '));
  console.log(`hebrew entries=${meta.counts.hebrewEntries} greek entries=${meta.counts.greekEntries}`);
  console.log(`numbers used: H=${kjv.index.H.size} G=${kjv.index.G.size}; missing from dictionaries: ${missing.length ? missing.join(' ') : 'none'}`);
  for (const p of [...heb.problems, ...grk.problems].slice(0, 30)) console.log('  dict: ' + p);
  show('GEN', 1, 1);
  show('PSA', 23, 1);
  show('JHN', 3, 16);
  for (const v of [15, 16, 17]) show('JHN', 21, v);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
