#!/usr/bin/env node
/**
 * Build the King James Version (KJV) Bible content files.
 *
 * Primary source (public domain; standardized 1769 Blayney text, prepared by eBible.org):
 *   https://ebible.org/Scriptures/eng-kjv_usfm.zip       (USFM, one file per book)
 *   Details: https://ebible.org/find/details.php?id=eng-kjv
 * Only the 66 protocanonical books are read; the Apocrypha files in the archive are ignored.
 *
 * Cross-check source (optional, used by --crosscheck):
 *   https://raw.githubusercontent.com/aruljohn/Bible-kjv/master/<BookNameNoSpaces>.json
 *   (verse counts must match exactly; text differences are summarised, not fatal)
 *
 * What is kept: canonical verse text only. Dropped: verse numbers, Strong's \w markup,
 * pilcrows (¶), \add italic markers (the words are kept, the brackets/markers are not),
 * footnotes (\f…\f*), Psalm superscriptions (\d), section headings such as the
 * Psalm 119 acrostic letters and the Pauline subscriptions (\s1), and book titles.
 *
 * Output:
 *   content/bible/kjv/meta.json
 *   content/bible/kjv/books/<USFM>.json   (minified)
 *
 * Usage:
 *   node scripts/content/build-kjv.mjs [rawDir] [--refresh] [--crosscheck]
 *     rawDir  directory for downloaded raw files (default: $KJV_RAW_DIR or <os tmpdir>/raw-kjv).
 *             Files already present are reused; --refresh forces a re-download.
 * Requires the `unzip` command-line tool.
 *
 * Raw files are untrusted data: they are only read as text and parsed; nothing in them is executed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ZIP_URL = 'https://ebible.org/Scriptures/eng-kjv_usfm.zip';
const SOURCE_URL = 'https://ebible.org/find/details.php?id=eng-kjv';
const CROSSCHECK_BASE = 'https://raw.githubusercontent.com/aruljohn/Bible-kjv/master/';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join(ROOT, 'content', 'bible', 'kjv');

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const crosscheck = args.includes('--crosscheck');
const rawDir = path.resolve(
  args.find((a) => !a.startsWith('--')) || process.env.KJV_RAW_DIR || path.join(os.tmpdir(), 'raw-kjv'),
);

// [USFM id, display name, testament]
export const BOOKS = [
  ['GEN', 'Genesis', 'OT'], ['EXO', 'Exodus', 'OT'], ['LEV', 'Leviticus', 'OT'],
  ['NUM', 'Numbers', 'OT'], ['DEU', 'Deuteronomy', 'OT'], ['JOS', 'Joshua', 'OT'],
  ['JDG', 'Judges', 'OT'], ['RUT', 'Ruth', 'OT'], ['1SA', '1 Samuel', 'OT'],
  ['2SA', '2 Samuel', 'OT'], ['1KI', '1 Kings', 'OT'], ['2KI', '2 Kings', 'OT'],
  ['1CH', '1 Chronicles', 'OT'], ['2CH', '2 Chronicles', 'OT'], ['EZR', 'Ezra', 'OT'],
  ['NEH', 'Nehemiah', 'OT'], ['EST', 'Esther', 'OT'], ['JOB', 'Job', 'OT'],
  ['PSA', 'Psalms', 'OT'], ['PRO', 'Proverbs', 'OT'], ['ECC', 'Ecclesiastes', 'OT'],
  ['SNG', 'Song of Solomon', 'OT'], ['ISA', 'Isaiah', 'OT'], ['JER', 'Jeremiah', 'OT'],
  ['LAM', 'Lamentations', 'OT'], ['EZK', 'Ezekiel', 'OT'], ['DAN', 'Daniel', 'OT'],
  ['HOS', 'Hosea', 'OT'], ['JOL', 'Joel', 'OT'], ['AMO', 'Amos', 'OT'],
  ['OBA', 'Obadiah', 'OT'], ['JON', 'Jonah', 'OT'], ['MIC', 'Micah', 'OT'],
  ['NAM', 'Nahum', 'OT'], ['HAB', 'Habakkuk', 'OT'], ['ZEP', 'Zephaniah', 'OT'],
  ['HAG', 'Haggai', 'OT'], ['ZEC', 'Zechariah', 'OT'], ['MAL', 'Malachi', 'OT'],
  ['MAT', 'Matthew', 'NT'], ['MRK', 'Mark', 'NT'], ['LUK', 'Luke', 'NT'],
  ['JHN', 'John', 'NT'], ['ACT', 'Acts', 'NT'], ['ROM', 'Romans', 'NT'],
  ['1CO', '1 Corinthians', 'NT'], ['2CO', '2 Corinthians', 'NT'], ['GAL', 'Galatians', 'NT'],
  ['EPH', 'Ephesians', 'NT'], ['PHP', 'Philippians', 'NT'], ['COL', 'Colossians', 'NT'],
  ['1TH', '1 Thessalonians', 'NT'], ['2TH', '2 Thessalonians', 'NT'], ['1TI', '1 Timothy', 'NT'],
  ['2TI', '2 Timothy', 'NT'], ['TIT', 'Titus', 'NT'], ['PHM', 'Philemon', 'NT'],
  ['HEB', 'Hebrews', 'NT'], ['JAS', 'James', 'NT'], ['1PE', '1 Peter', 'NT'],
  ['2PE', '2 Peter', 'NT'], ['1JN', '1 John', 'NT'], ['2JN', '2 John', 'NT'],
  ['3JN', '3 John', 'NT'], ['JUD', 'Jude', 'NT'], ['REV', 'Revelation', 'NT'],
];

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

async function ensureUsfm() {
  const zip = path.join(rawDir, 'eng-kjv_usfm.zip');
  const dir = path.join(rawDir, 'usfm');
  if (refresh || !fs.existsSync(zip)) {
    console.log(`downloading ${ZIP_URL}`);
    await download(ZIP_URL, zip);
  }
  if (refresh || !fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('unzip', ['-q', '-o', zip, '*.usfm', '-d', dir]);
  }
  return dir;
}

/** Strip inline USFM character markup from a fragment of verse text. */
function stripInline(s) {
  return s
    .replace(/\\f\s.*?\\f\*/g, '') // footnotes
    .replace(/\\x\s.*?\\x\*/g, '') // cross references
    .replace(/\\\+?w\s+([^|\\]*?)(?:\|[^\\]*)?\\\+?w\*/g, '$1') // \w word|strong="…"\w*
    .replace(/\\\+?[a-z]+\d*\*/g, '') // closing markers, e.g. \add* \nd* \wj* \tl*
    .replace(/\\\+?[a-z]+\d* ?/g, '') // opening markers incl. their delimiting space, e.g. "\add "
    .replace(/¶/g, '')
    .replace(/[[\]{}]/g, '');
}

const SKIP_PARA = new Set(['id', 'ide', 'h', 'toc1', 'toc2', 'toc3', 'mt', 'mt1', 'mt2', 'mt3', 'ms', 'ms1',
  'imt', 'imt1', 'ip', 'is', 'is1', 'd', 's', 's1', 's2', 'r', 'rem', 'cl', 'sp']);
const TEXT_PARA = new Set(['p', 'q', 'q1', 'q2', 'q3', 'm', 'pi', 'b', 'nb', 'li', 'li1', 'pmo', 'mi']);

function parseUsfm(text, expectId) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const chapters = [];
  let cur = null; // fragments of the verse currently being read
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
    if (SKIP_PARA.has(tag)) { cur = null; continue; } // headings end the running verse
    if (TEXT_PARA.has(tag)) { if (cur && rest.trim()) cur.push(rest); continue; }
    throw new Error(`${expectId}: unhandled paragraph marker \\${tag}`);
  }
  if (id !== expectId) throw new Error(`expected \\id ${expectId}, got ${id}`);
  return chapters.map((ch, ci) =>
    ch.map((frags, vi) => {
      const ref = `${expectId} ${ci + 1}:${vi + 1}`;
      const t = stripInline(frags.join(' ')).replace(/\s+/g, ' ').replace(/\s+([,.;:?!)])/g, '$1').trim();
      if (!t) throw new Error(`${ref}: empty verse`);
      if (/[\\|<>]/.test(t)) throw new Error(`${ref}: leftover markup: ${t}`);
      if (/\b[GH]\d{3,5}\b|strong=/.test(t)) throw new Error(`${ref}: leftover Strong's tag: ${t}`);
      if (/^\d/.test(t)) console.warn(`warning: ${ref} starts with a digit: ${t.slice(0, 40)}`);
      return t;
    }),
  );
}

async function runCrosscheck(built) {
  const dir = path.join(rawDir, 'aruljohn');
  fs.mkdirSync(dir, { recursive: true });
  const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  let shapeErrors = 0;
  let textDiffs = 0;
  for (const [id, name] of BOOKS) {
    const file = path.join(dir, name.replace(/\s+/g, '') + '.json');
    if (refresh || !fs.existsSync(file)) await download(CROSSCHECK_BASE + path.basename(file), file);
    const other = JSON.parse(fs.readFileSync(file, 'utf8')).chapters.map((c) => c.verses.map((v) => v.text));
    const mine = built[id];
    if (other.length !== mine.length) {
      shapeErrors++;
      console.log(`crosscheck ${id}: chapters ${mine.length} vs ${other.length}`);
      continue;
    }
    mine.forEach((ch, ci) => {
      if (ch.length !== other[ci].length) {
        shapeErrors++;
        console.log(`crosscheck ${id} ${ci + 1}: verses ${ch.length} vs ${other[ci].length}`);
      }
      ch.forEach((v, vi) => {
        if (other[ci][vi] !== undefined && norm(v) !== norm(other[ci][vi])) textDiffs++;
      });
    });
  }
  console.log(
    `crosscheck vs aruljohn/Bible-kjv: structure mismatches=${shapeErrors}, ` +
      `verses with letter-level differences=${textDiffs} (spelling/hyphenation variants)`,
  );
  if (shapeErrors) throw new Error('crosscheck: verse structure differs');
}

async function main() {
  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'books'), { recursive: true });
  const usfmDir = await ensureUsfm();
  const files = fs.readdirSync(usfmDir);

  const meta = {
    id: 'kjv',
    name: 'King James Version',
    abbreviation: 'KJV',
    license: 'public-domain',
    source: SOURCE_URL,
    books: [],
  };
  const built = {};
  let totalChapters = 0;
  let totalVerses = 0;

  for (const [id, name, testament] of BOOKS) {
    const file = files.find((f) => new RegExp(`^\\d+-${id}eng-kjv\\.usfm$`).test(f));
    if (!file) throw new Error(`no USFM file for ${id}`);
    const chapters = parseUsfm(fs.readFileSync(path.join(usfmDir, file), 'utf8'), id);
    built[id] = chapters;
    totalChapters += chapters.length;
    totalVerses += chapters.reduce((n, c) => n + c.length, 0);
    fs.writeFileSync(path.join(OUT_DIR, 'books', `${id}.json`), JSON.stringify({ id, name, chapters }));
    meta.books.push({ id, name, testament, chapters: chapters.length });
  }

  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  console.log(`books=${meta.books.length} chapters=${totalChapters} verses=${totalVerses}`);
  if (meta.books.length !== 66 || totalChapters !== 1189 || totalVerses !== 31102) {
    throw new Error('Totals do not match the expected 66 / 1189 / 31102');
  }
  if (crosscheck) await runCrosscheck(built);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
