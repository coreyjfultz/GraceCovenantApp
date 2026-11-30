#!/usr/bin/env node
/**
 * Build Matthew Poole's "Annotations upon the Holy Bible" (1683–1685) as a verse-keyed commentary
 * → content/commentaries/poole/ (meta.json + <BOOK>.cmt). Format: docs/CONTENT_FORMAT.md → "Commentaries".
 *
 * Sources (EEBO-TCP Phase I transcriptions, released under CC0 1.0 / public domain):
 *   A55363  Annotations upon the Holy Bible. Vol. I (London, 1683; Wing P2820) — Genesis–Isaiah
 *           https://github.com/textcreationpartnership/A55363
 *           https://raw.githubusercontent.com/textcreationpartnership/A55363/master/A55363.xml
 *   A55368  Annotations upon the Holy Bible. Vol. II (London, 1685; Wing P2823) — Jeremiah–Revelation
 *           ("a continuation of Mr. Pool's work by certain judicious and learned divines")
 *           https://github.com/textcreationpartnership/A55368
 *           https://raw.githubusercontent.com/textcreationpartnership/A55368/master/A55368.xml
 *   TCP catalogue: https://raw.githubusercontent.com/textcreationpartnership/Texts/master/TCP.csv
 *
 * The folio prints the KJV text verse by verse (<p n="V">) with lettered footnotes (<note place="bottom">)
 * anchored after the words they explain. Each footnote becomes one block, prefixed with the verse words it
 * is anchored to ("lemma — note"); unlettered notes (Vol. II prints most NT notes this way, each opening
 * with its own lemma) are kept as they are. Margin notes (parallel references, "Heb."/"Or" readings) are
 * dropped. Book arguments → intro; chapter/Psalm arguments and notes on Psalm titles → verse 0.
 *
 * Spelling is the 1680s spelling, regularised only for u/v, i/j (Iohn → John), vv → w and long s.
 * TCP gaps: letters lost inside a word are restored when the corpus vocabulary allows exactly one reading
 * (or one overwhelmingly common one in context); otherwise they become "[…]". Non-Latin script
 * (Greek/Hebrew, not transcribed by TCP) becomes "[Greek]"/"[Hebrew]".
 *
 * Usage: node scripts/content/build-poole.mjs [--raw DIR] [--out DIR] [--books MAT,ROM] [--report FILE]
 *   --raw DIR  download/cache directory (default $POOLE_RAW_DIR or <tmpdir>/raw-poole)
 *   --out DIR  output folder (default content/commentaries/poole)
 * Requires `curl`. Downloaded files are untrusted data: they are only parsed, never executed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOOK_IDS, kjvLayout } from './sword-reader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

const VOLUMES = [
  { id: 'A55363', books: BOOK_IDS.slice(0, BOOK_IDS.indexOf('ISA') + 1), bookDiv: 'book' },
  { id: 'A55368', books: BOOK_IDS.slice(BOOK_IDS.indexOf('JER')), bookDiv: 'biblical_commentary' },
];
const RAW_URL = (id) => `https://raw.githubusercontent.com/textcreationpartnership/${id}/master/${id}.xml`;

// ---------------------------------------------------------------------------------------------
// args

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const RAW = opt('--raw', process.env.POOLE_RAW_DIR || path.join(os.tmpdir(), 'raw-poole'));
const OUT = path.resolve(opt('--out', path.join(ROOT, 'content/commentaries/poole')));
const ONLY = opt('--books', '') ? new Set(opt('--books').split(',')) : null;
const REPORT = opt('--report', '');
const DEBUG = process.env.POOLE_DEBUG ? [] : null;

// ---------------------------------------------------------------------------------------------
// minimal XML parser (TEI from TCP is well-formed and simple)

function decode(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  });
}

function parseXml(src) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[6] !== undefined) { top.children.push(decode(m[6])); continue; }
    if (m[1] !== undefined) { top.children.push(m[1]); continue; }
    if (!m[3]) continue; // comment / PI
    if (m[2]) {
      if (stack.length > 1 && stack[stack.length - 1].tag === m[3]) stack.pop();
      else throw new Error(`mismatched </${m[3]}> at ${m.index}`);
      continue;
    }
    const attrs = {};
    for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3]);
    const el = { tag: m[3], attrs, children: [] };
    top.children.push(el);
    if (!m[5]) stack.push(el);
  }
  return root;
}

const els = (node, tag) => node.children.filter((c) => typeof c !== 'string' && (!tag || c.tag === tag));
function findAll(node, pred, out = []) {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (pred(c)) out.push(c);
    else findAll(c, pred, out);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// flattening to text with private-use markers for things resolved later

const M = {
  HYPH: '\uE000', // end-of-line hyphen: join
  PUNC: '\uE001', // unclear punctuation
  GAPL: '\uE002', // illegible letters: followed by count digit or '+', then GAPEND
  GAPEND: '\uE003',
  GAPW: '\uE004', // illegible word(s)
  FOREIGN: '\uE005', // non-Latin script
  PARA: '\uE006', // paragraph break inside a note
};

/** Text of a node; bottom notes inside are handled by `onNote` (default: inline as text), margin notes dropped. */
function flat(node, onNote) {
  let s = '';
  for (const c of node.children) {
    if (typeof c === 'string') { s += c; continue; }
    switch (c.tag) {
      case 'note':
        if (c.attrs.place === 'margin') break;
        if (onNote) s += onNote(c);
        else s += ' ' + flat(c) + ' ';
        break;
      case 'g':
        if (c.attrs.ref === 'char:EOLhyphen') s += M.HYPH;
        else if (c.attrs.ref === 'char:punc') s += M.PUNC;
        else s += flat(c, onNote);
        break;
      case 'gap': {
        const r = c.attrs.reason || '';
        const ext = c.attrs.extent || '';
        if (r === 'foreign') s += M.FOREIGN;
        else if (r.startsWith('illegible')) {
          const lm = /^(\d+)(\+?) letters?$/.exec(ext);
          if (lm) s += M.GAPL + (lm[2] ? '+' : String(Math.min(9, +lm[1]))) + M.GAPEND;
          else s += M.GAPW;
        }
        // duplicate / missing pages: nothing
        break;
      }
      case 'pb': case 'figure': case 'desc': case 'head': case 'lb':
        if (c.tag === 'head') s += ' ' + flat(c, onNote) + ' ';
        break;
      case 'expan': {
        const ex = els(c, 'ex');
        s += ex.length ? ex.map((e) => flat(e)).join('') : flat(c, onNote);
        break;
      }
      case 'p': case 'item': case 'l':
        s += M.PARA + flat(c, onNote) + M.PARA;
        break;
      default:
        s += flat(c, onNote);
    }
  }
  return s;
}

// ---------------------------------------------------------------------------------------------
// text clean-up

function regularise(s) {
  return s
    .replace(/ſ/g, 's')
    .replace(/VV/g, 'W').replace(/Vv/g, 'W').replace(/vv/g, 'w')
    .replace(/\bV(?=[bcdfghjklmnpqrstvwxz])/g, 'U')
    .replace(/\bv(?=[np][a-z])/g, 'u') // vnto, vpon
    .replace(/\bI(?=[aeou])/g, (m, off, str) => {
      const w = /^[A-Za-z]+/.exec(str.slice(off))[0];
      return /^(Ioni(a|an|ans|c|ca)|Ionean|Ioneans|Iota|Iamb[a-z]*)$/.test(w) ? m : 'J';
    });
}

/** Resolve hyphen + unclear-punctuation markers and whitespace (gaps stay as markers). */
function basicClean(s) {
  s = s.replace(/\s*\uE000\s*/g, '');
  s = s.replace(/\s+/g, ' ');
  s = s.replace(/\uE001(\s*)(\S?)/g, (m, sp, nx) => {
    if (!nx) return '.';
    if (/[.,;:?!)]/.test(nx)) return sp + nx;
    if (/[A-Z]/.test(nx)) return '.' + (sp || ' ') + nx;
    return ',' + (sp || ' ') + nx;
  });
  return regularise(s);
}

function finalClean(s) {
  return s
    .replace(/[‡⸪⸫]/g, ' ')
    .replace(/·/g, '.')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
    .replace(/\[\s+/g, '[').replace(/\s+\]/g, ']')
    .replace(/\s+([,;:.?!])/g, '$1')
    .replace(/([,;:])(?=[A-Za-z])/g, '$1 ')
    .replace(/,\s*,/g, ',')
    .replace(/\(\s*\)/g, '')
    .trim();
}

// ---------------------------------------------------------------------------------------------
// vocabulary for gap restoration

const WORD_RE = /[A-Za-z]+(?:'[a-z]+)?/g;
const vocab = new Map(); // lower → count
const bigram = new Map(); // "a b" → count
function addVocab(text) {
  let prev = null;
  for (const seg of text.split(/[\uE002-\uE005]/)) {
    prev = null;
    for (const m of seg.matchAll(/[A-Za-z]+|[^A-Za-z\s]+/g)) {
      const w = m[0];
      if (!/^[A-Za-z]/.test(w)) { if (/[.;:?!]/.test(w)) prev = null; continue; }
      const lw = w.toLowerCase();
      vocab.set(lw, (vocab.get(lw) || 0) + 1);
      if (prev) bigram.set(prev + ' ' + lw, (bigram.get(prev + ' ' + lw) || 0) + 1);
      prev = lw;
    }
  }
}
let byLen = null;
function indexVocab() {
  byLen = new Map();
  for (const [w, n] of vocab) {
    if (!byLen.has(w.length)) byLen.set(w.length, []);
    byLen.get(w.length).push([w, n]);
  }
}

const stats = { gapsLetters: 0, restored: 0, unresolvedLetters: 0, gapWords: 0, foreign: 0 };

/** Replace letter gaps inside words with a unique vocabulary match, else "[…]"; word gaps → "[…]". */
function resolveGaps(s, testament) {
  // letter gaps: work token by token (a token = letters + gap markers)
  s = s.replace(/[A-Za-z']*(?:\uE002[0-9+]\uE003[A-Za-z']*)+/g, (tok, off, str) => {
    const parts = tok.split(/\uE002([0-9+])\uE003/);
    // parts: text, count, text, count, text...
    stats.gapsLetters += (parts.length - 1) / 2;
    let src = '^';
    let minLen = 0;
    let maxLen = 0;
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) {
        src += parts[i].toLowerCase().replace(/'/g, "'");
        minLen += parts[i].length;
        maxLen += parts[i].length;
      } else if (parts[i] === '+') { src += '[a-z]{1,7}'; minLen += 1; maxLen += 7; }
      else { src += `[a-z]{${parts[i]}}`; minLen += +parts[i]; maxLen += +parts[i]; }
    }
    src += '$';
    const known = parts.filter((_, i) => i % 2 === 0).join('');
    const prev = /([A-Za-z]+)[^A-Za-z]*$/.exec(str.slice(Math.max(0, off - 40), off));
    const next = /^[^A-Za-z.;:?!]*([A-Za-z]+)/.exec(str.slice(off + tok.length, off + tok.length + 40));
    const cand = [];
    if (known.length >= 1 && byLen) {
      const re = new RegExp(src);
      for (let L = Math.max(minLen, 1); L <= maxLen; L++) {
        for (const [w, n] of byLen.get(L) || []) if (re.test(w)) cand.push([w, n]);
      }
    }
    let pick = null;
    if (cand.length) {
      const score = ([w, n]) => {
        let sc = n;
        const bp = prev ? bigram.get(prev[1].toLowerCase() + ' ' + w) || 0 : 0;
        const bn = next ? bigram.get(w + ' ' + next[1].toLowerCase()) || 0 : 0;
        return { w, n, ctx: bp + bn, sc };
      };
      const sc = cand.map(score).sort((a, b) => b.ctx - a.ctx || b.n - a.n);
      const [a, b] = sc;
      const longEnough = known.length >= 3;
      if (!b) { if (longEnough || a.n >= 20) pick = a.w; }
      else if (a.ctx >= 3 && a.ctx >= 8 * Math.max(1, b.ctx) && longEnough) pick = a.w;
      else if (longEnough && a.n >= 10 * b.n && a.ctx >= b.ctx && a.n >= 5) pick = a.w;
      else if (!parts.includes('+') && a.ctx >= 20 && a.ctx >= 15 * Math.max(1, b.ctx)) pick = a.w;
    }
    if (DEBUG) DEBUG.push(`${pick ? 'OK ' : 'NO '} ${tok.replace(/\uE002([0-9+])\uE003/g, '{$1}')} → ${pick || ''}   [${cand.slice(0, 4).map((x) => x.join(':')).join(' ')}] ctx: ${prev ? prev[1] : ''} _ ${next ? next[1] : ''}`);
    if (pick) {
      stats.restored += (parts.length - 1) / 2;
      // keep the case of the known letters
      const first = tok.replace(/[\uE002-\uE003+0-9]/g, '')[0] || '';
      return first && first === first.toUpperCase() && /[A-Z]/.test(first)
        ? pick[0].toUpperCase() + pick.slice(1) : pick;
    }
    stats.unresolvedLetters += 1;
    // unresolved: keep the visible letters around one "[…]"
    return parts.map((p, i) => (i % 2 ? '\uE00F' : p)).join('').replace(/\uE00F+/g, '[…]');
  });
  s = s.replace(/\uE004+/g, () => { stats.gapWords++; return '[…]'; });
  s = s.replace(/\uE005+/g, (m, off, str) => {
    stats.foreign++;
    const before = str.slice(Math.max(0, off - 60), off);
    const hits = [...before.matchAll(/\b(Greek|Gr\.|Septuagint|LXX|Hebrew|Heb\.|Hebr\.|Chald\w*|Syriac|Syr\.|Arab\w*)/g)];
    const last = hits.length ? hits[hits.length - 1][1] : '';
    if (/^(Greek|Gr\.|Septuagint|LXX)$/.test(last)) return '[Greek]';
    if (/^(Hebrew|Heb\.|Hebr\.)$/.test(last)) return '[Hebrew]';
    if (/^(Chald|Syr|Arab)/.test(last)) return '[…]';
    return testament === 'ot' ? '[Hebrew]' : '[Greek]';
  });
  s = s.replace(/(\[…\]\s*){2,}/g, '[…] ');
  return s;
}

// ---------------------------------------------------------------------------------------------
// structure

function lemmaFrom(raw) {
  let t = basicClean(raw);
  t = t.replace(/^\s*[¶—–-]?\s*\d+\s*[.,]?\s*/, '').replace(/^[\s¶,;:.?!)—–-]+/, '');
  t = t.replace(/[\s,;:(—–-]+$/, '').replace(/\uE006/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^\[|\]$/g, '').trim();
  if (!t || !/[A-Za-z]/.test(t)) return '';
  const words = t.split(' ');
  if (words.length > 12) t = '… ' + words.slice(-8).join(' ');
  return t;
}

/** Walk a verse paragraph: returns [{lemma, raw}] for bottom notes, in order, plus the verse text. */
function verseNotes(p) {
  const notes = [];
  let buf = '';
  const visit = (node) => {
    for (const c of node.children) {
      if (typeof c === 'string') { buf += c; continue; }
      if (c.tag === 'note') {
        if (c.attrs.place === 'margin') continue;
        let raw = flat(c);
        let lettered = c.attrs.n !== undefined && c.attrs.n !== '';
        // a few footnotes lost their n attribute but still start with their letter ("g Quiet and gentle…")
        const lead = /^\s*([a-z])\s+(?=[A-Z(])/.exec(raw);
        if (!lettered && lead) { lettered = true; raw = raw.slice(lead[0].length); }
        const lemma = lettered ? lemmaFrom(buf) : ''; // empty: a second note on the same words
        notes.push({ lemma, raw });
        buf = '';
        continue;
      }
      if (c.tag === 'g') {
        if (c.attrs.ref === 'char:EOLhyphen') buf += M.HYPH;
        else if (c.attrs.ref === 'char:punc') buf += M.PUNC;
        else visit(c);
        continue;
      }
      if (c.tag === 'gap') { buf += flat({ children: [c] }); continue; }
      if (c.tag === 'pb' || c.tag === 'figure') continue;
      visit(c);
    }
  };
  visit(p);
  return notes;
}

function paragraphs(raw, testament) {
  const s = resolveGaps(basicClean(raw), testament);
  return s.split('\uE006').map(finalClean).filter((x) => x && /[A-Za-z]/.test(x))
    .map((x) => x.replace(/^([^A-Za-z]{0,3}[A-Z])([A-Z]+)(?=[a-z])/, (m, a, b) => a + b.toLowerCase())); // drop capitals
}

/** Restore gaps and drop capitals in a lemma from the KJV verse it quotes. */
function fixLemma(lemma, kjvVerse) {
  if (!kjvVerse) return lemma;
  const kw = kjvVerse.match(/[A-Za-z]+(?:'[a-z]+)?/g) || [];
  lemma = lemma.replace(/[A-Za-z']*(?:\uE002[0-9+]\uE003[A-Za-z']*)+/g, (tok) => {
    const parts = tok.split(/\uE002([0-9+])\uE003/);
    const src = parts.map((x, i) => (i % 2 ? (x === '+' ? '[a-z]{1,7}' : `[a-z]{${x}}`) : x.toLowerCase())).join('');
    const re = new RegExp(`^${src}$`, 'i');
    const c = [...new Set(kw.filter((w) => re.test(w)))];
    return c.length === 1 ? c[0] : tok;
  });
  lemma = lemma.replace(/[†‖*‡⸪⸫]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\uE004/.test(lemma)) {
    // whole words lost: align the lemma with the KJV verse
    const toks = lemma.match(/\uE004+|[A-Za-z]+/g) || [];
    if (toks.some((t) => t[0] !== '\uE004')) {
      const src = toks.map((t) => (t[0] === '\uE004' ? "([A-Za-z']+(?:[^A-Za-z]+[A-Za-z']+){0,2}?)" : t)).join('[^A-Za-z]+');
      const mm = new RegExp(`(?:^|[^A-Za-z])${src}(?![A-Za-z])`, 'i').exec(kjvVerse);
      if (mm) {
        let k = 1;
        lemma = lemma.replace(/\uE004+/g, () => mm[k++] || '\uE004');
      }
    }
  }
  const m = /^([A-Z]{2,}[a-z]*)(?![A-Za-z])/.exec(lemma);
  if (m && !/^(LORD|GOD|JAH|JEHOVAH)$/.test(m[1])) {
    if (kw[0] && kw[0].toUpperCase() === m[1].toUpperCase()) lemma = kw[0] + lemma.slice(m[1].length);
    else if (/[a-z]/.test(m[1])) lemma = m[1][0] + m[1].slice(1).toLowerCase() + lemma.slice(m[1].length);
  }
  return lemma;
}

function noteBlocks(notes, testament, kjvVerse) {
  const out = [];
  for (const { lemma, raw } of notes) {
    const paras = paragraphs(raw, testament);
    if (!paras.length) continue;
    if (lemma) {
      const lem = finalClean(resolveGaps(fixLemma(lemma, kjvVerse), testament));
      paras[0] = `${lem} — ${paras[0]}`;
    }
    out.push(...paras);
  }
  return out;
}

const ROMAN = (s) => {
  const v = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const a = v[s[i]], b = v[s[i + 1]] || 0;
    n += a < b ? -a : a;
  }
  return n;
};

function buildBook(div, bookId, layout, problems) {
  const testament = layout.testament;
  const kjvText = KJV[bookId];
  const verses = layout.verses;
  const intro = [];
  const entries = new Map(); // "c:v" → {chapter, verse, blocks}
  const add = (c, v, blocks) => {
    if (!blocks.length) return;
    const k = `${c}:${v}`;
    if (!entries.has(k)) entries.set(k, { chapter: c, verse: v, blocks: [] });
    entries.get(k).blocks.push(...blocks);
  };
  // book argument
  for (const a of els(div, 'argument')) {
    for (const p of els(a)) {
      if (p.tag === 'head') continue;
      intro.push(...paragraphs(M.PARA + flat(p) + M.PARA, testament));
    }
  }
  for (const pre of els(div, 'div').filter((d) => d.attrs.type === 'preface')) {
    for (const p of els(pre)) if (p.tag !== 'head') intro.push(...paragraphs(M.PARA + flat(p) + M.PARA, testament));
  }
  let chapters = findAll(div, (e) => e.tag === 'div' && /^(chapter|Psalm)$/i.test(e.attrs.type || ''));
  const chapterless = chapters.length === 0;
  if (chapterless) chapters = [{ tag: 'div', attrs: { n: '1' }, children: div.children.filter((e) => e.tag !== 'argument') }];
  const headNum = (ch) => {
    for (const h of els(ch, 'head')) {
      const m = /(?:CHAP|PSAL)[A-Z]*\.?\s*([IVXLC]+)\b/.exec(basicClean(flat(h, () => ' ')));
      if (m) return ROMAN(m[1]);
    }
    return 0;
  };
  const seenCh = new Set();
  let prevC = 0;
  const nums = chapters.map((ch) => parseInt(ch.attrs.n, 10) || 0);
  chapters.forEach((ch, idx) => {
    if (idx > 0 && nums[idx] !== nums[idx - 1] + 1 && !nums.includes(nums[idx - 1] + 1) &&
        nums[idx + 1] === nums[idx - 1] + 2) {
      // mis-numbered chapter in the source (Psalm 45 is headed "PSAL. LXV.")
      problems.push(`${bookId}: chapter div n=${nums[idx]} between ${nums[idx - 1]} and ${nums[idx + 1]} → ${nums[idx - 1] + 1}`);
      nums[idx] = nums[idx - 1] + 1;
      ch.attrs = { ...ch.attrs, n: String(nums[idx]), fixed: '1' };
    }
  });
  const ownDiv = new Set(nums);
  for (const ch of chapters) {
    let c = parseInt(ch.attrs.n, 10) || 0;
    const r = ch.attrs.fixed ? 0 : headNum(ch);
    if (r && r !== c) {
      const pick = c === prevC + 1 ? c : r === prevC + 1 ? r : r || c;
      problems.push(`${bookId}: chapter div n=${c} has heading ${r} → ${pick}`);
      c = pick;
    }
    if (!c) c = prevC + 1;
    prevC = c;
    if (c < 1 || c > verses.length) { problems.push(`${bookId}: chapter ${ch.attrs.n} out of range`); continue; }
    if (seenCh.has(c)) problems.push(`${bookId} ${c}: chapter appears twice (merged)`);
    seenCh.add(c);
    let lastV = 0;
    const walk = (node) => {
      for (const e of els(node)) {
        if (e.tag === 'argument') {
          const blocks = [];
          for (const p of els(e)) if (p.tag !== 'head') blocks.push(...paragraphs(M.PARA + flat(p) + M.PARA, testament));
          add(c, 0, blocks);
        } else if (e.tag === 'head') {
          // Psalm titles etc.: only heads carrying notes matter
          if (findAll(e, (x) => x.tag === 'note' && x.attrs.place !== 'margin').length) {
            add(c, 0, noteBlocks(verseNotes(e), testament, ''));
          }
        } else if (e.tag === 'p') {
          let v = parseInt(e.attrs.n, 10);
          const hasNotes = findAll(e, (x) => x.tag === 'note' && x.attrs.place !== 'margin').length > 0;
          if (!v) {
            // un-numbered paragraph: verse 1 at the start of a chapter, a continuation, or an argument
            const lead = basicClean(flat(e, () => ' ')).trim();
            const m = /^(\d{1,3})[.\s]/.exec(lead);
            if (m && +m[1] === lastV + 1) v = +m[1];
            else if (hasNotes && lastV === 0) v = 1;
            else if (hasNotes) v = lastV;
            else if (lastV === 0) { add(c, 0, paragraphs(M.PARA + flat(e) + M.PARA, testament)); continue; }
            else v = lastV;
          }
          if (v > verses[c - 1] && c < verses.length && !ownDiv.has(c + 1) && v <= verses[c]) {
            // pages lost in the source run on from chapter c into chapter c+1 (e.g. Lev 10:12–11:24)
            problems.push(`${bookId} ${c}:${v}: beyond KJV, after missing pages → ${c + 1}:${v}`);
            add(c + 1, v, noteBlocks(verseNotes(e), testament, kjvText[c]?.[v - 1]));
            lastV = v;
            continue;
          }
          if (v > verses[c - 1]) {
            problems.push(`${bookId} ${c}:${v}: verse beyond KJV (${verses[c - 1]}) → put on ${verses[c - 1]}`);
            v = verses[c - 1];
          }
          lastV = v;
          add(c, v, noteBlocks(verseNotes(e), testament, kjvText[c - 1]?.[v - 1]));
        } else if (e.tag === 'note' && e.attrs.place !== 'margin') {
          add(c, lastV, paragraphs(M.PARA + flat(e) + M.PARA, testament)); // chapter summary note
        } else if (e.tag === 'div') {
          walk(e); // Psalm 119 parts
        } else if (['trailer', 'closer', 'pb', 'figure', 'note', 'gap'].includes(e.tag)) {
          // subscriptions, page breaks
        } else {
          problems.push(`${bookId} ${c}: unhandled <${e.tag}>`);
        }
      }
    };
    walk(ch);
  }
  const list = [...entries.values()]
    .filter((e) => e.blocks.length)
    .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
  for (let c = 1; c <= verses.length; c++) {
    if (!list.some((e) => e.chapter === c)) problems.push(`${bookId} ${c}: no entries`);
  }
  return { book: bookId, intro: intro.length ? intro : undefined, entries: list };
}

// ---------------------------------------------------------------------------------------------
// quality metrics

function quality(book) {
  let words = 0, bad = 0;
  const unknown = new Map();
  const texts = [...(book.intro || []), ...book.entries.flatMap((e) => e.blocks)];
  for (const t of texts) {
    for (const m of t.matchAll(/\[…\]|\[Greek\]|\[Hebrew\]|[A-Za-z]+/g)) {
      words++;
      if (m[0] === '[…]') { bad++; continue; }
      if (m[0][0] === '[') continue;
      const lw = m[0].toLowerCase();
      if ((vocab.get(lw) || 0) <= 1 && lw.length > 2) { bad++; unknown.set(lw, (unknown.get(lw) || 0) + 1); }
    }
  }
  return { words, bad, pct: words ? (100 * bad) / words : 0, unknown };
}

// ---------------------------------------------------------------------------------------------
// main

function download(id) {
  fs.mkdirSync(RAW, { recursive: true });
  const f = path.join(RAW, `${id}.xml`);
  if (!fs.existsSync(f) || fs.statSync(f).size < 1e6) {
    console.log(`downloading ${RAW_URL(id)}`);
    execFileSync('curl', ['-sSfL', '--retry', '3', '-o', f, RAW_URL(id)], { stdio: 'inherit' });
  }
  return f;
}

const layoutById = Object.fromEntries(kjvLayout().map((b) => [b.id, b]));

// pass 1: parse both volumes and build the vocabulary (corpus + KJV)
const parsed = [];
for (const vol of VOLUMES) {
  const xml = fs.readFileSync(download(vol.id), 'utf8');
  const root = parseXml(xml);
  const body = findAll(root, (e) => e.tag === 'body')[0];
  const divs = findAll(body, (e) => e.tag === 'div' && e.attrs.type === vol.bookDiv);
  if (divs.length !== vol.books.length) throw new Error(`${vol.id}: ${divs.length} book divs, expected ${vol.books.length}`);
  parsed.push({ vol, divs });
  addVocab(basicClean(flat(body)));
}
const KJV = {};
for (const id of BOOK_IDS) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/bible/kjv/books', `${id}.json`), 'utf8'));
  KJV[id] = j.chapters;
  addVocab(j.chapters.flat().join(' '));
}
indexVocab();

// pass 2: build books
fs.mkdirSync(OUT, { recursive: true });
const problems = [];
const report = [];
const written = [];
for (const { vol, divs } of parsed) {
  divs.forEach((div, i) => {
    const id = vol.books[i];
    if (ONLY && !ONLY.has(id)) return;
    const book = buildBook(div, id, layoutById[id], problems);
    const q = quality(book);
    const json = JSON.stringify(book);
    fs.writeFileSync(path.join(OUT, `${id}.cmt`), json);
    written.push(id);
    const top = [...q.unknown].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, n]) => `${w}×${n}`).join(' ');
    report.push({ id, entries: book.entries.length, bytes: json.length, words: q.words, bad: q.bad, pct: q.pct });
    console.log(`${id}: ${book.entries.length} entries, ${(json.length / 1024).toFixed(0)} KB, ${q.words} words, unrecognised ${q.pct.toFixed(2)}%  ${top}`);
  });
}

const allWritten = BOOK_IDS.filter((id) => fs.existsSync(path.join(OUT, `${id}.cmt`)));
const meta = {
  id: 'poole',
  title: 'Annotations upon the Holy Bible',
  shortTitle: 'Matthew Poole',
  author: 'Matthew Poole',
  year: 1683,
  description:
    'Matthew Poole’s verse-by-verse annotations on the whole Bible (1683–1685), in the original spelling of the first ' +
    'edition (EEBO-TCP transcription); Poole wrote Genesis to Isaiah 58, and fellow ministers completed the rest after his death.',
  source: 'https://github.com/textcreationpartnership/A55363',
  license: 'public-domain',
  books: allWritten,
};
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

console.log(`\ngaps: letter-gaps ${stats.gapsLetters} (restored ${stats.restored}, unresolved tokens ${stats.unresolvedLetters}), ` +
  `word gaps ${stats.gapWords}, non-Latin ${stats.foreign}`);
console.log(`problems (${problems.length}):`);
for (const p of problems.slice(0, 200)) console.log('  ' + p);
if (DEBUG) fs.writeFileSync(process.env.POOLE_DEBUG, DEBUG.join('\n'));
if (REPORT) fs.writeFileSync(REPORT, JSON.stringify({ report, problems, stats }, null, 1));
