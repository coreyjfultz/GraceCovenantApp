#!/usr/bin/env node
/**
 * text-to-library.mjs — turn a plain-text book (Project Gutenberg .txt, or an archive.org
 * "_djvu.txt" OCR file) into a Library JSON file. No dependencies (Node 18+).
 *
 *   node scripts/content/text-to-library.mjs book.txt --id <slug> --title "…" --author "…" \
 *     --year 1652 --category puritan --description "…" --source <url> \
 *     --start "^INTRODUCTION" --end "^THE END" --chapter "^CHAPTER [IVXLC]+"
 *
 * How it reads the text:
 *   • --start / --end (regexes, optional): only the lines from the first --start match up to
 *     (not including) the first --end match after it are used — skip title pages, contents, ads.
 *   • --chapter <regex>: a line matching this begins a new chapter. Upper-case lines right
 *     after it (a heading that runs over several lines) are added to the chapter title.
 *     --titles "A|B|C" replaces the detected titles in order (useful when OCR garbles them).
 *   • Paragraphs are separated by blank lines. Lines inside a paragraph are joined, and words
 *     broken with a hyphen at a line end are re-joined.
 *   • --ocr: extra clean-up for scanned books — drops page numbers, running heads (short
 *     upper-case lines such as "96 PRECIOUS REMEDIES"), printers' signature marks ("2*"),
 *     re-joins paragraphs split by a page break, fixes spacing before punctuation, splits
 *     run-together words ("ofthe") and a few common OCR misreadings ("tlie" → "the"), checking
 *     against the vocabulary of the books already in content/library.
 *   • --drop <regex>: also drop lines matching this, ignoring case (e.g. a running head).
 *   • Short ALL-CAPS paragraphs become {t:"h"} headings; --min-chars merges tiny chapters.
 *   • --pretty indents the JSON; --out <path> overrides content/library/<id>.json.
 *
 * Always open the result and read a few chapters: OCR text needs a human check.
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIB = join(ROOT, 'content', 'library');

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2);
    if (['ocr', 'pretty'].includes(k)) o[k] = true;
    else o[k] = argv[++i];
  }
  return o;
}

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'unto', 'upon', 'with']);
const PROPER = /^(god|god's|christ|christ's|jesus|lord|lord's|holy|ghost|spirit|father|son|scripture|scriptures|bible|gospel|adam|satan|israel|i|christian|christians|providence)$/;
const isCaps = (s) => /[A-Z]{2}/.test(s) && !/[a-z]/.test(s);
function sentenceCase(s) {
  let first = true;
  return s.toLowerCase().replace(/[a-z][a-z'’-]*/g, (w) => {
    const keep = first || PROPER.test(w);
    first = false;
    return keep ? w[0].toUpperCase() + w.slice(1) : w;
  }).replace(/([.?!:—]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\b([ivxlc]+)\b(?=[.,]|$)/g, (m) => m.toUpperCase());
}
function titleCase(s) {
  if (!isCaps(s)) return s;
  return s.toLowerCase().split(' ').map((w, i) => {
    if (/^[ivxlc]+\.?$/.test(w)) return w.toUpperCase();
    if (i > 0 && SMALL.has(w)) return w;
    return w.replace(/^[a-z]/, (c) => c.toUpperCase());
  }).join(' ');
}

// ── OCR word repair, using the vocabulary of the clean books already in the library ──
let VOCAB = null;
function vocab() {
  if (VOCAB) return VOCAB;
  VOCAB = new Map();
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.json') || f === 'catalog.json') continue;
    try {
      const b = JSON.parse(readFileSync(join(LIB, f), 'utf8'));
      if (/archive\.org/.test(b.source || '')) continue; // learn only from transcribed (non-OCR) books
      for (const c of b.chapters || []) for (const x of c.blocks) for (const w of (typeof x === 'string' ? x : x.text).toLowerCase().match(/[a-z]+/g) || []) VOCAB.set(w, (VOCAB.get(w) || 0) + 1);
    } catch { /* ignore */ }
  }
  return VOCAB;
}
const SWAPS = [['ii', 'h'], ['iv', 'w'], ['li', 'h'], ['tli', 'th'], ['rn', 'm'], ['ii', 'u'], ['ii', 'n'], ['c', 'e'], ['e', 'c'], ['1', 'l'], ['l', 'i'], ['i', 'l'], ['b', 'h'], ['h', 'b'], ['f', 's'], ['s', 'f'], ['u', 'n'], ['n', 'u'], ['cl', 'd'], ['vv', 'w'], ['0', 'o'], ['k', 'r'], ['t', 'f'], ['y', 'v'], ['v', 'y']];
const JOINERS = ['a', 'i', 'if', 'of', 'in', 'is', 'it', 'to', 'as', 'at', 'be', 'by', 'he', 'my', 'no', 'or', 'so', 'we', 'do', 'the', 'and', 'but', 'for', 'not', 'his', 'all', 'that', 'thou', 'thy'];
function repairWord(w) {
  const v = vocab();
  const lower = w.toLowerCase();
  if (v.has(lower) || lower.length < 3 || !/^[a-z0-9]+$/i.test(w)) return w;
  const cap = /^[A-Z]/.test(w);
  const recase = (s) => (cap ? s[0].toUpperCase() + s.slice(1) : s);
  // run-together words: "ofthe" → "of the"
  for (const j of JOINERS) {
    if (lower.startsWith(j) && lower.length > j.length + 1) {
      const rest = lower.slice(j.length);
      if (v.has(rest) && (v.get(rest) || 0) > 2) return recase(`${j} ${rest}`);
    }
  }
  // single common misreading
  let best = null, bestN = 0;
  for (const [from, to] of SWAPS) {
    let idx = lower.indexOf(from);
    while (idx >= 0) {
      const cand = lower.slice(0, idx) + to + lower.slice(idx + from.length);
      const n = v.get(cand) || 0;
      if (n > bestN) { best = cand; bestN = n; }
      idx = lower.indexOf(from, idx + 1);
    }
  }
  return best && bestN >= 5 ? recase(best) : w;
}

function cleanPara(s, ocr) {
  let t = s.replace(/\s+/g, ' ').trim();
  if (ocr) {
    t = t
      .replace(/\s+([,.;:!?)])/g, '$1')
      .replace(/([(])\s+/g, '$1')
      .replace(/"\s+([^"]*?)\s*"/g, '“$1”')
      .replace(/(?:<Sj\*c|<\^[ce]|4\*c|\bfyc|\bSpc|\btyc|\bfic)\b[.,]?/g, '&c.')
      .replace(/(\w)\*(?=\s|$)/g, '$1.')
      .replace(/\s+'(?=\s)/g, '')
      .replace(/[A-Za-z0-9]+/g, (w) => repairWord(w))
      .replace(/ {2,}/g, ' ');
  }
  return t;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const file = o._[0];
  if (!file || !o.id) {
    console.log('Usage: node scripts/content/text-to-library.mjs <book.txt> --id <slug> --title … --author … --year … --category … --chapter <regex> [--start <regex>] [--end <regex>] [--ocr]\nSee the comment at the top of this file.');
    process.exit(file ? 1 : 0);
  }
  const ocr = !!o.ocr;
  let lines = readFileSync(file, 'utf8').replace(/\r/g, '').split('\n');
  if (o.start) { const i = lines.findIndex((l) => new RegExp(o.start).test(l.trim())); if (i < 0) throw new Error('--start not found'); lines = lines.slice(i); }
  if (o.end) { const re = new RegExp(o.end); const i = lines.findIndex((l, k) => k > 0 && re.test(l.trim())); if (i > 0) lines = lines.slice(0, i); }
  const chapterRe = new RegExp(o.chapter || '^CHAPTER\\b', 'i');
  const dropRe = o.drop ? new RegExp(o.drop, 'i') : null;

  // 1. line clean-up
  lines = lines.map((l) => l.replace(/\s+$/, ''));
  if (ocr || dropRe) {
    lines = lines.map((l) => {
      const t = l.trim();
      if (dropRe && dropRe.test(t)) return '';
      if (!ocr) return l;
      if (/^[\divxlcIVXLC*•■»«.,'’ -]{1,8}$/.test(t)) return ''; // page numbers, signature marks
      if (t.length < 60 && /\d/.test(t) && isCaps(t.replace(/[\d\s.,;:\]\[]/g, '') + 'XX') && !chapterRe.test(t)) return ''; // "96 PRECIOUS REMEDIES"
      return l;
    });
  }

  // 2. chapters
  const chapters = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (chapterRe.test(t)) {
      let title = t;
      // absorb following heading lines (upper-case, before the first normal line)
      let j = i + 1;
      while (j < lines.length && (lines[j].trim() === '' || isCaps(lines[j].trim())) && j < i + 8) {
        if (lines[j].trim()) title += ' ' + lines[j].trim();
        j++;
      }
      cur = { title: title.replace(/\s+/g, ' ').replace(/-\s+(?=[A-Z])/g, ''), lines: [] };
      chapters.push(cur);
      i = j - 1;
      continue;
    }
    if (!cur) { cur = { title: 'Preface', lines: [] }; chapters.push(cur); }
    cur.lines.push(lines[i]);
  }

  // 3. paragraphs
  for (const ch of chapters) {
    const paras = [];
    let buf = [];
    const flush = () => { if (buf.length) paras.push(buf); buf = []; };
    for (const l of ch.lines) { if (l.trim() === '') flush(); else buf.push(l.trim()); }
    flush();
    let joined = paras.map((p) => p.reduce((acc, line) => (/[a-z]-$/.test(acc) && /^[a-z]/.test(line) ? acc.slice(0, -1) + line : `${acc} ${line}`)));
    if (ocr) {
      // re-join a paragraph that a page break split in two
      const out = [];
      for (const p of joined) {
        const prev = out[out.length - 1];
        if (prev && !/[.?!:;"”’)]$/.test(prev) && /^[a-z(]/.test(p)) out[out.length - 1] = /[a-z]-$/.test(prev) ? prev.slice(0, -1) + p : `${prev} ${p}`;
        else out.push(p);
      }
      joined = out;
    }
    ch.blocks = joined.map((p) => cleanPara(p, ocr)).filter((p) => p && !/^[\W\d]{0,3}$/.test(p)).map((p) => (isCaps(p) && p.length < 160 ? { t: 'h', text: sentenceCase(p) } : p));
    ch.title = (() => {
      const m = ch.title.match(/^((?:CHAP(?:TER)?|SERMON|PART|LECTURE|SECTION)\.?\s+[IVXLC0-9]+\.?)\s*(.*)$/i);
      const head = m ? titleCase(m[1].replace(/\s+/g, ' ')).replace(/^Chap\.?\s/i, 'Chapter ').replace(/\.$/, '') : '';
      const rest = m ? m[2] : ch.title;
      const restCased = isCaps(rest) ? sentenceCase(rest) : rest;
      return [head, restCased.replace(/[.,]$/, '')].filter(Boolean).join('. ');
    })();
  }
  const titles = o.titles ? o.titles.split('|') : null;
  let out = chapters.filter((c) => c.blocks.length);
  // merge tiny chapters into the next one
  const min = Number(o['min-chars'] || 400);
  const merged = [];
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    const len = c.blocks.reduce((n, b) => n + (typeof b === 'string' ? b : b.text).length, 0);
    if (len < min && out[i + 1]) { out[i + 1].blocks.unshift({ t: 'h', text: c.title }, ...c.blocks); continue; }
    merged.push(c);
  }
  out = merged;
  if (titles) out.forEach((c, i) => { if (titles[i]) c.title = titles[i]; });

  const book = {
    id: o.id, title: o.title || o.id, author: o.author || '', ...(o.year ? { year: Number(o.year) } : {}),
    category: o.category || 'puritan', description: o.description || '', source: o.source || '', license: 'public-domain',
    chapters: out.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  const json = JSON.stringify(book, null, o.pretty ? 2 : 0);
  const path = resolve(o.out || join(LIB, `${o.id}.json`));
  writeFileSync(path, json + '\n');
  console.log(`Wrote ${path} — ${book.chapters.length} chapters, ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB`);
  for (const c of book.chapters) console.log(`  • ${c.title}  (${c.blocks.length} blocks)`);
}

main();
