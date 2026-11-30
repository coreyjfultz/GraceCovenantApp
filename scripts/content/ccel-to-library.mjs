#!/usr/bin/env node
/**
 * ccel-to-library.mjs — turn a CCEL ThML/XML book into a Library JSON file.
 *
 * No dependencies: plain Node 18+ (tested on Node 22). Output follows
 * docs/CONTENT_FORMAT.md → "Library books".
 *
 * ── Quick start ────────────────────────────────────────────────────────────
 *   1. Find the book on https://www.ccel.org (e.g. https://www.ccel.org/ccel/watson/cordial).
 *      Its ThML file is the same address + ".xml":  https://www.ccel.org/ccel/watson/cordial.xml
 *   2. Look at its structure first (optional but recommended):
 *        node scripts/content/ccel-to-library.mjs cordial.xml --outline
 *   3. Convert:
 *        node scripts/content/ccel-to-library.mjs https://www.ccel.org/ccel/watson/cordial.xml \
 *          --id all-things-for-good --title "All Things for Good" --author "Thomas Watson" \
 *          --year 1663 --category puritan \
 *          --description "Watson's comforting exposition of Romans 8:28." \
 *          --source https://www.ccel.org/ccel/watson/cordial.html
 *      → writes content/library/all-things-for-good.book and prints a summary.
 *   4. Run `npm run content:index` so the app picks it up.
 *
 *   The input may be a local .xml file or an http(s) URL (downloaded with fetch).
 *
 * ── Options ────────────────────────────────────────────────────────────────
 *   --id <slug>            book id / file name (required unless --outline)
 *   --title, --author, --year, --category, --description, --source
 *                          metadata (title/author default to the ThML header;
 *                          source defaults to the CCEL page for the book)
 *   --out <path>           output path (default content/library/<id>.book)
 *   --outline              print the book's division tree (ids, titles, sizes) and exit
 *   --level <n|auto>       which division level becomes a chapter. 1 = top-level divs,
 *                          2 = their children, …  "auto" (default) splits a division into
 *                          its children only when it is long (see --split-chars).
 *   --split-chars <n>      auto mode: split divisions longer than this (default 60000)
 *   --min-chars <n>        merge chapters shorter than this into a neighbour (default 600)
 *   --skip <regex>         also drop divisions whose title matches (case-insensitive);
 *                          title pages, tables of contents and indexes are always dropped
 *   --only <ids>           comma list of division ids to keep (e.g. "iv,v" or "ii.iii");
 *                          use with --outline to find ids. Good for very large books.
 *   --exclude <ids>        comma list of division ids to drop
 *   --rename "<id>=<title>|<id>=<title>"   give chapters (by division id) a new title
 *   --chunk <n>            split any chapter longer than n characters into parts at paragraph
 *                          breaks (titled "§§ 1–37" when paragraphs are numbered, else "Part 2 of 5")
 *   --strip-numbers        remove leading numbering such as "3. " or "2.10 " from chapter titles
 *   --keep-front           keep the first division even if it looks like a title page
 *   --prefix-parent        always prefix chapter titles with the parent division's title
 *                          (done automatically when two chapters would share a title)
 *   --sermons              sermon-volume mode: chapter title "No. 12 — Title", drops the
 *                          "A Sermon / Delivered on… / by C. H. Spurgeon" header lines (keeps a
 *                          one-line "Delivered …" note) and turns the text into a {t:"sig"} block
 *   --sig-first            (implied by --sermons) make a leading quoted scripture paragraph a "sig"
 *   --qa                   catechism mode: "Q. 1. …" paragraphs become {t:"h"}, "A. …" answers
 *                          become paragraphs (with the "A." prefix removed)
 *   --keep-scripture-refs=false   drop inline scripture-reference links (kept by default,
 *                          since in most books they are part of the author's text)
 *   --pretty               indent the JSON (default is minified)
 *
 * What gets cleaned up: all markup, footnotes (<note>), page breaks (<pb>), images, index
 * markers, footnote-number superscripts, typographic oddities (soft hyphens, non-breaking
 * spaces, doubled spaces). Headings become {t:"h"}, <verse>/<l> lines {t:"v"},
 * <blockquote> and "Blockquote"-class paragraphs {t:"q"}.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CATEGORIES = ['puritan', 'reformer', 'sermons', 'devotional', 'catechism', 'confession', 'hymns', 'biography', 'theology'];

// ───────────────────────────── argument parsing ─────────────────────────────
function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { opts._.push(a); continue; }
    let [k, v] = a.slice(2).split(/=(.*)/s);
    const flags = ['strip-numbers', 'outline', 'keep-front', 'prefix-parent', 'sermons', 'sig-first', 'qa', 'pretty', 'help'];
    if (v === undefined) {
      if (flags.includes(k)) v = true;
      else { v = argv[++i]; if (v === undefined) die(`Missing value for --${k}`); }
    }
    if (v === 'false') v = false;
    opts[k] = v;
  }
  return opts;
}
function die(msg) { console.error(`ccel-to-library: ${msg}`); process.exit(1); }

// ───────────────────────────── entities ─────────────────────────────
const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '',
  ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '', lrm: '', rlm: '',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  hellip: '…', dagger: '†', Dagger: '‡', bull: '•', prime: '′', Prime: '″', permil: '‰',
  lsaquo: '‹', rsaquo: '›', laquo: '«', raquo: '»', oline: '‾', frasl: '⁄', euro: '€', trade: '™',
  copy: '©', reg: '®', deg: '°', plusmn: '±', sup1: '¹', sup2: '²', sup3: '³', frac14: '¼', frac12: '½', frac34: '¾',
  para: '¶', sect: '§', middot: '·', cent: '¢', pound: '£', yen: '¥', curren: '¤', brvbar: '¦', uml: '¨',
  ordf: 'ª', ordm: 'º', not: '¬', macr: '¯', acute: '´', micro: 'µ', cedil: '¸', iquest: '¿', iexcl: '¡',
  times: '×', divide: '÷', minus: '−', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç',
  Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Euml: 'Ë', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï',
  ETH: 'Ð', Ntilde: 'Ñ', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö', Oslash: 'Ø',
  Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü', Yacute: 'Ý', THORN: 'Þ', szlig: 'ß',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï',
  eth: 'ð', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', oslash: 'ø',
  ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', thorn: 'þ', yuml: 'ÿ', Yuml: 'Ÿ',
  OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', fnof: 'ƒ', circ: 'ˆ', tilde: '˜',
  Alpha: 'Α', Beta: 'Β', Gamma: 'Γ', Delta: 'Δ', Epsilon: 'Ε', Zeta: 'Ζ', Eta: 'Η', Theta: 'Θ', Iota: 'Ι',
  Kappa: 'Κ', Lambda: 'Λ', Mu: 'Μ', Nu: 'Ν', Xi: 'Ξ', Omicron: 'Ο', Pi: 'Π', Rho: 'Ρ', Sigma: 'Σ', Tau: 'Τ',
  Upsilon: 'Υ', Phi: 'Φ', Chi: 'Χ', Psi: 'Ψ', Omega: 'Ω', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ',
  epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ',
  omicron: 'ο', pi: 'π', rho: 'ρ', sigmaf: 'ς', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ',
  psi: 'ψ', omega: 'ω', thetasym: 'ϑ', upsih: 'ϒ', piv: 'ϖ',
};
function decodeEntities(s, extra = {}) {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(cp); } catch { return ''; }
    }
    if (e in extra) return extra[e];
    if (e in NAMED) return NAMED[e];
    return m;
  });
}

// ───────────────────────────── tiny XML parser ─────────────────────────────
// Produces nodes { name, attrs, children, parent } and plain strings for text.
function parseXml(src) {
  const extraEntities = {};
  // DOCTYPE internal subset entity declarations
  const dt = src.match(/<!DOCTYPE[\s\S]*?\[([\s\S]*?)\]\s*>/);
  if (dt) for (const m of dt[1].matchAll(/<!ENTITY\s+([A-Za-z][\w.-]*)\s+"([^"]*)"\s*>/g)) extraEntities[m[1]] = decodeEntities(m[2]);
  const root = { name: '#root', attrs: {}, children: [], parent: null };
  let cur = root;
  let i = 0;
  const n = src.length;
  const text = (t) => { if (t) cur.children.push(decodeEntities(t, extraEntities)); };
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt === -1) { text(src.slice(i)); break; }
    if (lt > i) text(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e === -1 ? n : e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); cur.children.push(src.slice(lt + 9, e === -1 ? n : e)); i = e === -1 ? n : e + 3; continue; }
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt); i = e === -1 ? n : e + 2; continue; }
    if (src.startsWith('<!', lt)) {
      // DOCTYPE (possibly with [internal subset])
      let j = lt + 2, depth = 0;
      for (; j < n; j++) { const c = src[j]; if (c === '[') depth++; else if (c === ']') depth--; else if (c === '>' && depth <= 0) break; }
      i = j + 1; continue;
    }
    // find tag end, respecting quoted attribute values
    let j = lt + 1, q = null;
    for (; j < n; j++) { const c = src[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
    const raw = src.slice(lt + 1, j);
    i = j + 1;
    if (raw[0] === '/') {
      const name = raw.slice(1).trim();
      // pop to the matching open element; ignore stray end tags
      let k = cur;
      while (k && k.name !== name) k = k.parent;
      if (k && k.parent) cur = k.parent;
      continue;
    }
    const selfClose = raw.endsWith('/');
    const body = selfClose ? raw.slice(0, -1) : raw;
    const nm = body.match(/^\s*([^\s/>]+)/);
    if (!nm) continue;
    const el = { name: nm[1], attrs: {}, children: [], parent: cur };
    for (const m of body.slice(nm[0].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"']+))/g)) {
      el.attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '', extraEntities);
    }
    cur.children.push(el);
    if (!selfClose && !VOID.has(el.name.toLowerCase())) cur = el;
  }
  return root;
}
const VOID = new Set(['br', 'hr', 'img', 'pb', 'meta', 'link', 'col', 'area', 'base', 'input']);

function find(node, pred) {
  if (typeof node === 'string') return null;
  if (pred(node)) return node;
  for (const c of node.children) { const r = find(c, pred); if (r) return r; }
  return null;
}
function textOf(node) {
  if (typeof node === 'string') return node;
  if (DROP.has(node.name)) return '';
  return node.children.map(textOf).join('');
}

// ───────────────────────────── text helpers ─────────────────────────────
function clean(s) {
  return s
    .replace(/[\u00AD\u200B\u200C\u200D\uFEFF]/g, '')
    .replace(/&(gt|lt);/g, '') // double-escaped markup in the source
    .replace(/&(amp|quot|apos|nbsp|mdash|ndash|lsquo|rsquo|ldquo|rdquo);/g, (m) => decodeEntities(m))
    .replace(/[\u00A0\u2002-\u200A\u202F\t\r\n ]+/g, ' ')
    .replace(/\[\s*(?:Pg\.?|Page|p\.)?\s*\d{1,4}\s*\]/gi, '') // [12], [Pg 12]
    .replace(/ +([,.;:!?)\]’”])/g, (m, p) => (p === '”' || p === '’' ? m : p)) // gap left by a removed note
    .replace(/\( +/g, '(')
    .replace(/ {2,}/g, ' ')
    .trim();
}
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'unto', 'upon', 'with']);
const ROMAN = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;
function titleCase(s) {
  if (/[a-z]/.test(s) || !/[A-Z]{2}/.test(s)) return s; // only fix ALL-CAPS strings
  let first = true;
  return s.replace(/[A-Z][A-Z’'\-]*/g, (w) => {
    const bare = w.replace(/[’']S$/, '');
    let out;
    if (ROMAN.test(bare) && bare.length > 0 && bare !== 'I' || bare === 'I' && !first) out = w; // keep roman numerals
    else if (!first && SMALL.has(w.toLowerCase())) out = w.toLowerCase();
    else out = w[0] + w.slice(1).toLowerCase();
    first = false;
    return out;
  }).replace(/([.:;—–?!]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase());
}
/** "Christ The Mediator Of The Covenant" → "Christ the Mediator of the Covenant" */
function smallWords(s) {
  const words = s.split(' ');
  if (words.filter((w) => /^[a-z]/.test(w)).length > 1) return s; // already conventionally cased
  return words.map((w, i) => (i > 0 && SMALL.has(w.toLowerCase()) && /^[A-Z][a-z]*$/.test(w) && !/[:.—]$/.test(words[i - 1]) && /[A-Za-z]/.test(words[i - 1]) ? w.toLowerCase() : w)).join(' ');
}
function cleanTitle(s) {
  let t = clean(s).replace(/\s*[.:;,]$/, '');
  t = smallWords(titleCase(t));
  return t;
}
const PROPER = /^(god|god's|christ|christ's|jesus|lord|lord's|holy|ghost|spirit|father|son|scripture|scriptures|bible|gospel|adam|adam's|eve|moses|david|paul|peter|israel|jehovah|testament|old|new|i|i'm|i'll|satan|zion|jerusalem|sabbath|sunday|christian|christians|english|england)$/;
/** "WHAT RULE HAS GOD GIVEN" → "What rule has God given" (keeps common proper nouns capitalised) */
function sentenceCase(s) {
  let first = true;
  return s.toLowerCase().replace(/[a-z][a-z’'\-]*/g, (w) => {
    const keep = first || PROPER.test(w.replace(/’/g, "'"));
    first = false;
    return keep ? w[0].toUpperCase() + w.slice(1) : w;
  }).replace(/([.?!:]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/\bOld testament\b/g, 'Old Testament').replace(/\bNew testament\b/g, 'New Testament')
    .replace(/\bHoly ghost\b/g, 'Holy Ghost').replace(/\bHoly spirit\b/g, 'Holy Spirit');
}
const isAllCaps = (t) => !/[a-z]/.test(t) && (t.match(/[A-Z]{2,}/g) || []).length >= 3;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

// ───────────────────────────── block conversion ─────────────────────────────
const DROP = new Set(['note', 'pb', 'img', 'insertIndex', 'index', 'script', 'style', 'ThML.head', 'head', 'scripCom', 'sync', 'hr', 'meta', 'link', 'title']);
const HEAD = /^h[1-6]$/;
const SECTION = /^div[1-6]$/;
const BLOCKS = new Set(['p', 'verse', 'l', 'blockquote', 'div', 'table', 'tr', 'td', 'th', 'thead', 'tbody', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'argument', 'pre', 'center', 'lg', 'stanza', 'list', 'item']);

function isQuoteish(el) {
  const cls = (el.attrs.class || '').toLowerCase();
  return /blockquote|quot|extract|epigraph/.test(cls);
}
function isHeadingPara(el, txt) {
  const cls = (el.attrs.class || '').toLowerCase();
  const style = (el.attrs.style || '').toLowerCase().replace(/\s/g, '');
  if (txt.length > 160) return false;
  if (/^h[1-6]$/.test(cls) || /heading|title|chapter/.test(cls)) return true;
  return /text-align:center/.test(style) && /font-weight:bold/.test(style);
}

/**
 * Convert the children of `node` to blocks. Nested sections (div1..div6) are flattened,
 * with their title emitted as a heading if they don't start with one.
 */
function toBlocks(node, opts, ctx = { mode: 'p' }) {
  const out = [];
  let buf = '';
  const flush = () => {
    const t = clean(buf);
    buf = '';
    if (!t) return;
    if (/^[\s\d*†‡§.,;:\-–—()[\]]*$/.test(t) && t.length < 8) return; // stray marker
    push(out, ctx.mode, t);
  };
  for (const c of node.children) {
    if (typeof c === 'string') { buf += c; continue; }
    const name = c.name;
    if (DROP.has(name)) continue;
    if (name === 'br') {
      if (ctx.mode === 'v' || ctx.lineBreaks) flush(); else buf += ' ';
      continue;
    }
    if (name === 'sup' || name === 'span' && /footnote|noteref/.test(c.attrs.class || '')) {
      const t = textOf(c).trim();
      if (/^[\d*†‡§a-z]{0,3}$/.test(t)) continue; // footnote marker
      buf += t; continue;
    }
    if (name === 'scripRef' && opts['keep-scripture-refs'] === false) continue;
    if (name === 'a' && c.attrs.class === 'footnote') continue;
    if (SECTION.test(name)) {
      flush();
      const kids = toBlocks(c, opts, ctx);
      const title = c.attrs.title ? cleanTitle(c.attrs.title) : '';
      const firstIsHead = kids.length && typeof kids[0] === 'object' && kids[0].t === 'h';
      if (title && !firstIsHead && !isJunkTitle(title)) out.push({ t: 'h', text: title });
      out.push(...kids);
      continue;
    }
    if (HEAD.test(name)) {
      flush();
      const t = clean(textOf(c));
      if (t) out.push({ t: 'h', text: t.length < 160 ? smallWords(titleCase(t)).replace(/\.$/, '') : isAllCaps(t) ? sentenceCase(t) : t });
      continue;
    }
    if (name === 'verse' || name === 'lg' || name === 'stanza') {
      flush();
      out.push(...toBlocks(c, opts, { ...ctx, mode: 'v' }));
      continue;
    }
    if (name === 'l') {
      flush();
      const t = clean(textOf(c));
      if (t) out.push({ t: 'v', text: t });
      continue;
    }
    if (name === 'blockquote') {
      flush();
      out.push(...toBlocks(c, opts, { ...ctx, mode: ctx.mode === 'v' ? 'v' : 'q' }));
      continue;
    }
    if (name === 'table') {
      flush();
      for (const row of collect(c, (e) => e.name === 'tr')) {
        const cells = row.children.filter((e) => typeof e !== 'string' && /^t[dh]$/.test(e.name)).map((e) => clean(textOf(e))).filter(Boolean);
        if (cells.length) push(out, ctx.mode, cells.join(' — '));
      }
      continue;
    }
    if (name === 'p' || name === 'li' || name === 'dt' || name === 'dd' || name === 'item') {
      flush();
      const cls = (c.attrs.class || '').toLowerCase();
      if (/footnote|index|bref|bbook/.test(cls)) continue;
      const poem = /poe|verse|hymn|stanza|lyric|song/.test(cls) || ctx.mode === 'v';
      const hasBlockKids = c.children.some((k) => typeof k !== 'string' && (BLOCKS.has(k.name) || HEAD.test(k.name)));
      if (hasBlockKids || poem) {
        const mode = poem ? 'v' : isQuoteish(c) ? 'q' : ctx.mode;
        out.push(...toBlocks(c, opts, { ...ctx, mode, lineBreaks: poem }));
        continue;
      }
      const t = clean(textOf(c));
      if (!t) continue;
      if (isHeadingPara(c, t)) out.push({ t: 'h', text: titleCase(t).replace(/\.$/, '') });
      else if (isAllCaps(t) && t.length < 400 && ctx.mode === 'p') out.push({ t: 'h', text: sentenceCase(t) });
      else push(out, isQuoteish(c) ? 'q' : ctx.mode, t);
      continue;
    }
    if (BLOCKS.has(name)) {
      flush();
      out.push(...toBlocks(c, opts, { ...ctx, mode: isQuoteish(c) ? 'q' : ctx.mode }));
      continue;
    }
    // inline element (i, b, span, scripRef, a, foreign, name, term, added, …)
    let t = textOfInline(c, opts);
    // small-caps openings are often typed in lower case ("courteous companions,")
    if (name === 'span' && /\bsc\b/.test(c.attrs.class || '') && !buf.trim()) t = t.replace(/^(\s*)([a-z])/, (m, s, ch) => s + ch.toUpperCase());
    buf += t;
  }
  flush();
  return mergeNumberHeadings(out);
}
/** A heading that is only "1." / "II." becomes the start of the following paragraph;
 *  a run of 3+ tiny headings ("A SHORT" / "ACCOUNT" / "OF" …) becomes one heading. */
function mergeNumberHeadings(blocks) {
  const isTinyH = (b) => b && typeof b === 'object' && b.t === 'h' && b.text.length <= 20 && b.text.split(' ').length <= 3;
  for (let i = 0; i < blocks.length; i++) {
    let j = i;
    while (isTinyH(blocks[j])) j++;
    if (j - i >= 3) blocks.splice(i, j - i, { t: 'h', text: blocks.slice(i, j).map((b) => b.text).join(' ') });
  }
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const next = blocks[i + 1];
    if (typeof b === 'object' && b.t === 'h' && /^\(?([0-9]{1,3}|[IVXLC]{1,6}|[a-z])[.)]?\)?$/.test(b.text.trim()) && next !== undefined) {
      const label = b.text.trim().replace(/[.)]$/, '');
      if (typeof next === 'string') { blocks[i + 1] = `${label}. ${next}`; continue; }
      if (next.t === 'h') { blocks[i + 1] = { ...next, text: `${label}. ${next.text}` }; continue; }
    }
    out.push(b);
  }
  return out;
}
function textOfInline(node, opts) {
  if (typeof node === 'string') return node;
  if (DROP.has(node.name)) return '';
  if (node.name === 'br') return ' ';
  if (node.name === 'scripRef' && opts['keep-scripture-refs'] === false) return '';
  if (node.name === 'sup') { const t = textOf(node).trim(); if (/^[\d*†‡§a-z]{0,3}$/.test(t)) return ''; }
  return node.children.map((c) => textOfInline(c, opts)).join('');
}
function push(out, mode, t) {
  if (mode === 'p') out.push(t);
  else out.push({ t: mode, text: t });
}
function collect(node, pred, acc = []) {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (pred(c)) acc.push(c);
    else collect(c, pred, acc);
  }
  return acc;
}

// ───────────────────────────── chapters ─────────────────────────────
const JUNK = /^(title ?page|title|half[- ]title|(original )?(table of )?contents?|indexes|index( of .*)?|.*\bindex\b.*|errata|copyright( page)?|.*print edition|.*greek words.*|.*latin words.*|.*hebrew words.*|.*french words.*|.*german words.*|frontispiece|illustrations?|list of illustrations|fac-?simile.*|about this (book|edition)|colophon)$/i;
function isJunkTitle(t) { return JUNK.test(t.trim()); }

const sections = (node) => node.children.filter((c) => typeof c !== 'string' && SECTION.test(c.name));
const levelOf = (node) => Number(node.name.slice(3));
const charLen = (node) => textOf(node).replace(/\s+/g, ' ').length;

function buildChapters(body, opts) {
  const only = opts.only ? String(opts.only).split(',').map((s) => s.trim()) : null;
  const exclude = new Set(opts.exclude ? String(opts.exclude).split(',').map((s) => s.trim()) : []);
  const skipRe = opts.skip ? new RegExp(opts.skip, 'i') : null;
  const level = opts.level && opts.level !== 'auto' ? Number(opts.level) : null;
  const splitChars = Number(opts['split-chars'] || 60000);
  const chapters = [];
  const renames = Object.fromEntries(String(opts.rename || '').split('|').filter(Boolean).map((p) => p.split(/=(.*)/s).map((x) => x.trim())));

  const wanted = (sec) => {
    if (!only) return 'yes';
    const id = sec.attrs.id || '';
    if (only.includes(id)) return 'yes';
    if (only.some((o) => o.startsWith(id + '.'))) return 'partial'; // ancestor of a wanted id
    return 'no';
  };

  function visit(sec, depth, parentTitles, forced) {
    let title = cleanTitle(sec.attrs.title || textOf(find(sec, (e) => HEAD.test(e.name)) || { name: 'x', children: [] }) || 'Untitled');
    const id = sec.attrs.id || '';
    if (exclude.has(id)) return;
    if (opts['strip-numbers']) title = title.replace(/^\d+(\.\d+)*\.?\s+/, '');
    if (renames[id]) { title = renames[id]; }
    if (!forced) {
      const w = wanted(sec);
      if (w === 'no') return;
      if (w === 'partial') { for (const k of sections(sec)) visit(k, depth + 1, [...parentTitles, title], false); return; }
    }
    if (isJunkTitle(title) && !renames[id] && !(opts['keep-front'] && chapters.length === 0)) return;
    if (skipRe && skipRe.test(title)) return;
    const kids = sections(sec);
    const split = kids.length > 0 && (level ? depth < level : charLen(sec) > splitChars);
    if (!split) {
      chapters.push({ title, parentTitles, blocks: toBlocks(sec, opts), id, renamed: !!renames[id] });
      return;
    }
    // intro material before the first child division
    const firstKid = sec.children.indexOf(kids[0]);
    const intro = { ...sec, children: sec.children.slice(0, firstKid) };
    const introBlocks = toBlocks(intro, opts);
    const introText = introBlocks.map((b) => (typeof b === 'string' ? b : b.text)).join(' ');
    if (introText.length >= Number(opts['min-chars'] || 600)) {
      chapters.push({ title, parentTitles, blocks: introBlocks, id });
    } else if (introBlocks.some((b) => typeof b === 'string' || b.t !== 'h')) {
      chapters.push({ title, parentTitles, blocks: introBlocks, id, tiny: true });
    }
    // trailing material after the last child division
    for (const k of kids) visit(k, depth + 1, [...parentTitles, title], true);
    const lastKid = sec.children.indexOf(kids[kids.length - 1]);
    const tail = { ...sec, children: sec.children.slice(lastKid + 1) };
    const tailBlocks = toBlocks(tail, opts);
    if (tailBlocks.length && chapters.length) chapters[chapters.length - 1].blocks.push(...tailBlocks);
  }

  const top = sections(body);
  if (top.length === 0) {
    chapters.push({ title: cleanTitle(opts.title || 'Text'), parentTitles: [], blocks: toBlocks(body, opts) });
  } else {
    top.forEach((s) => visit(s, 1, [], false));
  }
  return chapters;
}

/** Drop a leading heading that just repeats the chapter title. */
function dropDuplicateHeading(ch) {
  const nt = norm(ch.title);
  for (let i = 0; i < Math.min(3, ch.blocks.length); i++) {
    const b = ch.blocks[i];
    if (typeof b === 'string') break;
    if (b.t === 'sig') continue;
    // "Chapter IV" heading under a descriptive title → "Chapter IV. Descriptive title"
    if (b.t === 'h' && /^(chapter|sermon|part|book|lecture|discourse|section|letter)\s+([ivxlc]+|\d+)\.?$/i.test(b.text.trim()) && !/^(chapter|sermon|part|book|lecture|discourse|section|letter)\b/i.test(ch.title) && !ch.renamed) {
      ch.title = `${b.text.trim().replace(/\.$/, '')}. ${ch.title}`;
      ch.blocks.splice(i, 1);
      i--;
      continue;
    }
    if (b.t === 'h') {
      const nb = norm(b.text);
      if (nb === nt || (nb.length > 2 && nt.endsWith(nb)) || (nb.length > 5 && nt.startsWith(nb)) || (nt.length > 2 && (nb.startsWith(nt) || nb.endsWith(nt)))) {
        // If the heading is longer than the title (title was abbreviated), prefer it.
        if (!ch.renamed && nb.length > nt.length && nb.startsWith(nt) && b.text.length < 140) ch.title = b.text.replace(/[\s.,;:]+$/, '');
        ch.blocks.splice(i, 1);
        i--;
      }
    }
  }
}

function blockText(b) { return typeof b === 'string' ? b : b.text; }
function chapterChars(ch) { return ch.blocks.reduce((n, b) => n + blockText(b).length, 0); }

function mergeTiny(chapters, minChars) {
  const out = [];
  let carry = null; // tiny front-matter carried into the next chapter
  for (const ch of chapters) {
    if (!ch.blocks.some((b) => typeof b === 'string' || b.t !== 'h')) continue; // headings only (a title page)
    const small = chapterChars(ch) < minChars;
    if (carry) {
      ch.blocks = [...carry.blocks, ...ch.blocks];
      carry = null;
    }
    if (small && ch.tiny) { carry = ch; continue; }
    if (small && out.length) {
      // append to previous chapter under a heading
      const prev = out[out.length - 1];
      if (ch.blocks.length) prev.blocks.push({ t: 'h', text: ch.title }, ...ch.blocks);
      continue;
    }
    if (small && !out.length) { carry = { blocks: ch.blocks.length ? [{ t: 'h', text: ch.title }, ...ch.blocks] : [] }; continue; }
    out.push(ch);
  }
  if (carry && out.length) out[out.length - 1].blocks.push(...carry.blocks);
  else if (carry && carry.blocks.length) out.push({ title: 'Preface', blocks: carry.blocks });
  return out;
}

function chunkChapter(ch, max) {
  const total = chapterChars(ch);
  if (total <= max) return [ch];
  const parts = Math.ceil(total / max);
  const target = total / parts;
  const groups = [];
  let cur = [], n = 0;
  ch.blocks.forEach((b, i) => {
    const t = blockText(b);
    const next = ch.blocks[i + 1];
    cur.push(b); n += t.length;
    // break after a paragraph (never right before a verse/quote continuation or after a heading)
    if (n >= target && groups.length < parts - 1 && typeof b === 'string' && (next === undefined || typeof next === 'string' || next.t === 'h')) { groups.push(cur); cur = []; n = 0; }
  });
  if (cur.length) groups.push(cur);
  const num = (bs) => { for (const b of bs) { const m = typeof b === 'string' && b.match(/^(\d{1,4})[.)]\s/); if (m) return Number(m[1]); } return null; };
  const lastNum = (bs) => { for (let i = bs.length - 1; i >= 0; i--) { const b = bs[i]; const m = typeof b === 'string' && b.match(/^(\d{1,4})[.)]\s/); if (m) return Number(m[1]); } return null; };
  const numbered = groups.every((g) => num(g) !== null);
  return groups.map((g, i) => ({
    ...ch,
    title: numbered ? `${ch.title}, §§ ${num(g)}–${lastNum(g)}` : `${ch.title} (Part ${i + 1} of ${groups.length})`,
    blocks: g,
  }));
}

// ───────────────────────────── sermons / sig / Q&A ─────────────────────────────
const REF_TAIL = /(?:—|–|-|\s)\s*((?:[1-3]\s?)?[A-Z][A-Za-z.]+(?:\s(?:of\s)?[A-Z][a-z]+)*\.?\s+[0-9IVXLCivxlc]+[.:,]\s*[0-9][0-9,\-–\s;:.]*(?:\s*\([^)]*\))?)\.?\s*$/;

function makeSig(text) {
  // "“And I will pray…”—John 14:16-17" → "“And I will pray…” — John 14:16-17"
  const m = text.match(REF_TAIL);
  if (!m) return null;
  const body = text.slice(0, m.index).replace(/[\s—–-]+$/, '').trim();
  if (body.length < 5) return null;
  return `${body} — ${m[1].trim().replace(/[.,;]$/, '')}`;
}

function applySig(ch) {
  for (let i = 0; i < Math.min(4, ch.blocks.length); i++) {
    const b = ch.blocks[i];
    if (typeof b !== 'string' && b.t !== 'q') continue;
    const t = blockText(b);
    if (/^["“‘']/.test(t) || REF_TAIL.test(t) && t.length < 600) {
      const sig = makeSig(t);
      if (sig) { ch.blocks.splice(i, 1, { t: 'sig', text: sig }); if (i > 0) { const [s] = ch.blocks.splice(i, 1); ch.blocks.unshift(s); } }
      return;
    }
  }
}

const SERMON_JUNK = [
  /^a sermon\b.{0,40}$/i, /^\(?nos?\.?\s*\d+(\s*[-–&,]\s*\d+)*\)?\.?$/i, /^(by\s+)?(the\s+)?rev(erend|\.)?\s*c\.?\s*h\.?\s*spurgeon[.,]?$/i,
  /^by\s+c\.?\s*h\.?\s*spurgeon\.?$/i, /^c\.\s*h\.\s*spurgeon\.?$/i, /^(published|intended for reading)\b/i,
];
function applySermon(ch) {
  const notes = [];
  const head = ch.blocks.slice(0, 14);
  let removed = 0;
  for (let i = 0; i < head.length; i++) {
    const b = head[i];
    if (typeof b === 'object' && b.t === 'h') { if (norm(b.text) === norm(ch.fullHeading) || norm(b.text) === norm(ch.title.replace(/^.*?\.\s*/, ''))) { head[i] = null; removed++; } continue; }
    const t = blockText(b);
    const range = t.match(/^\(?nos?\.?\s*(\d+\s*[-–&,]\s*\d+)\)?\.?$/i);
    if (range) ch.numberRange = range[1].replace(/\s*[-–]\s*/, '–');
    if (SERMON_JUNK.some((re) => re.test(t))) { head[i] = null; removed++; continue; }
    if (/^(delivered|preached)\b/i.test(t) || /^(at|in)\s+(new park street|exeter hall|the music hall|the metropolitan tabernacle|surrey gardens)/i.test(t)) {
      notes.push(t.replace(/,?\s*by\s+the\s*$/i, '').replace(/,?\s*by\s*$/i, ''));
      head[i] = null; removed++; continue;
    }
    if (/^["“‘]/.test(t) || REF_TAIL.test(t)) break; // reached the text
  }
  ch.blocks = [...head.filter((b) => b !== null), ...ch.blocks.slice(14)];
  applySig(ch);
  if (notes.length) {
    let note = notes.join(' ').replace(/\s+/g, ' ').replace(/\s*,\s*(at|in)\b/, ', $1').replace(/\s+(At|In)\s/, ', at ');
    note = note.replace(/,\s*,/g, ',').replace(/\.?$/, '.');
    const idx = ch.blocks.findIndex((b) => typeof b === 'object' && b.t === 'sig');
    ch.blocks.splice(idx + 1, 0, note);
  }
  // title: "Sermon 4. The Personality of the Holy..." → "No. 4 — The Personality of the Holy Ghost"
  const m = ch.title.match(/^sermon\s+(\d+)[.:]?\s*(?:htm\.?\s*)?(.*)$/i);
  if (m) {
    let rest = m[2].replace(/\.{3}$|…$/, '').trim();
    if (ch.fullHeading && norm(ch.fullHeading).startsWith(norm(rest))) rest = ch.fullHeading;
    ch.title = `No. ${ch.numberRange || m[1]} — ${rest}`;
  }
}

function applyQA(ch) {
  const out = [];
  for (const b of ch.blocks) {
    const t = blockText(b);
    let m;
    if (typeof b === 'string' && (m = t.match(/^(?:Q(?:uest(?:ion)?)?\.?\s*(\d+)?\s*[.:]?\s+)(.*)$/)) && /\?/.test(t)) {
      const qa = m[2].match(/^(.*?\?)\s*A(?:ns(?:wer)?)?\.?\s*\d*\s*[.:]\s*(.*)$/);
      out.push({ t: 'h', text: (m[1] ? `Q. ${m[1]}. ` : 'Q. ') + (qa ? qa[1] : m[2]) });
      if (qa && qa[2]) out.push(qa[2]);
    } else if (typeof b === 'string' && (m = t.match(/^A(?:ns(?:wer)?)?\.?\s*\d*\s*[.:]\s+(.*)$/))) {
      out.push(m[1]);
    } else out.push(b);
  }
  ch.blocks = out;
}

// ───────────────────────────── outline ─────────────────────────────
function printOutline(body) {
  const walk = (node, depth) => {
    for (const s of sections(node)) {
      const t = clean(s.attrs.title || '');
      const len = charLen(s);
      console.log(`${'  '.repeat(depth)}[${s.attrs.id || '?'}] ${t}  (${len.toLocaleString()} chars)${isJunkTitle(t) ? '  ← skipped by default' : ''}`);
      walk(s, depth + 1);
    }
  };
  walk(body, 0);
}

// ───────────────────────────── main ─────────────────────────────
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const input = opts._[0] || opts.input;
  if (opts.help || !input) {
    console.log('Usage: node scripts/content/ccel-to-library.mjs <book.xml|URL> --id <slug> [--title …] [--author …] [--year …] [--category puritan] [--description …] [--source URL] [--outline] [--level n|auto] [--sermons] [--qa]\nSee the comment at the top of this file for all options.');
    process.exit(input ? 0 : 1);
  }
  let src;
  if (/^https?:\/\//.test(input)) {
    const res = await fetch(input);
    if (!res.ok) die(`Download failed (${res.status}) for ${input}`);
    src = await res.text();
  } else src = await readFile(input, 'utf8');
  if (!/<ThML|<div1/i.test(src)) die('This does not look like a CCEL ThML file (no <ThML> or <div1>). On CCEL, add ".xml" to the book address.');

  const doc = parseXml(src);
  const body = find(doc, (e) => e.name === 'ThML.body') || find(doc, (e) => e.name === 'body') || doc;
  if (opts.outline) { printOutline(body); return; }

  const head = find(doc, (e) => e.name === 'ThML.head');
  const dcTitle = head && find(head, (e) => e.name === 'DC.Title');
  const dcAuthor = head && find(head, (e) => e.name === 'DC.Creator' && e.attrs.scheme === 'short-form');
  const dcId = head && find(head, (e) => e.name === 'DC.Identifier');
  if (!opts.id) die('--id is required (e.g. --id pilgrims-progress)');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(opts.id)) die('--id should be lower-case letters, numbers and dashes');
  const category = opts.category || 'puritan';
  if (!CATEGORIES.includes(category)) die(`--category must be one of: ${CATEGORIES.join(', ')}`);

  let chapters = buildChapters(body, opts);
  for (const ch of chapters) {
    const h = ch.blocks.find((b) => typeof b === 'object' && b.t === 'h');
    ch.fullHeading = h ? h.text : '';
    if (opts.sermons) applySermon(ch);
    else {
      if (opts['sig-first']) applySig(ch);
      dropDuplicateHeading(ch);
    }
    if (opts.qa) applyQA(ch);
  }
  chapters = chapters.filter((c) => c.blocks.length);
  chapters = mergeTiny(chapters, Number(opts['min-chars'] || 600));
  if (opts.chunk) chapters = chapters.flatMap((c) => chunkChapter(c, Number(opts.chunk)));

  // Disambiguate repeated titles ("The First Stage" in Part I and Part II)
  const counts = {};
  chapters.forEach((c) => { counts[c.title] = (counts[c.title] || 0) + 1; });
  const lastParent = (c) => c.parentTitles && c.parentTitles[c.parentTitles.length - 1];
  const dupParents = new Set(chapters.filter((c) => counts[c.title] > 1).map(lastParent).filter(Boolean));
  for (const c of chapters) {
    const parent = lastParent(c);
    if (parent && (opts['prefix-parent'] || dupParents.has(parent)) && !c.title.startsWith(parent)) c.title = `${parent}: ${c.title}`;
  }

  const year = opts.year ? Number(opts.year) : undefined;
  const source = opts.source || (dcId ? `https://www.ccel.org${textOf(dcId).trim().replace(/^\/?/, '/')}` : /^https?:/.test(input) ? input.replace(/\.xml$/, '.html') : '');
  const book = {
    id: opts.id,
    title: opts.title || clean(dcTitle ? textOf(dcTitle) : opts.id),
    author: opts.author || clean(dcAuthor ? textOf(dcAuthor) : ''),
    ...(year ? { year } : {}),
    category,
    description: opts.description || '',
    source,
    license: 'public-domain',
    chapters: chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  const json = JSON.stringify(book, null, opts.pretty ? 2 : 0);
  const outPath = resolve(opts.out || resolve(REPO_ROOT, 'content', 'library', `${opts.id}.book`));
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, json + '\n');

  const kb = (Buffer.byteLength(json) / 1024).toFixed(0);
  console.log(`Wrote ${outPath} — ${book.chapters.length} chapters, ${kb} KB`);
  for (const c of book.chapters) console.log(`  • ${c.title}  (${c.blocks.length} blocks)`);
  if (!book.description) console.log('  ! No --description given; add one for the library card.');
  if (!year) console.log('  ! No --year given.');
  if (Buffer.byteLength(json) > 6 * 1024 * 1024) console.log('  ! Over 6 MB — consider --only to include just part of the book.');
}

// Helpers are exported so other content scripts can reuse the parser and cleanup rules.
export { parseXml, find, textOf, clean, cleanTitle, titleCase, sentenceCase, decodeEntities, toBlocks };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => die(e.stack || String(e)));
}
