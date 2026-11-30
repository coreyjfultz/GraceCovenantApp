#!/usr/bin/env node
/**
 * build-library-ryle-boston-baxter-perkins.mjs — Library books by J. C. Ryle, Thomas Boston,
 * Richard Baxter and William Perkins, and Ryle's Expository Thoughts on the Gospels as a
 * verse-keyed commentary.
 *
 *   node scripts/content/build-library-ryle-boston-baxter-perkins.mjs <rawDir> [--only id,id]
 *        [--out-dir dir] [--outline id] [--commentary] [--no-books]
 *
 *   <rawDir>      where the downloaded sources are kept (default .cache/raw-books-2). Missing
 *                 files are downloaded there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --outline id  print the division tree of a TCP (XML) source and exit
 *   --commentary  also build content/commentaries/ryle/ (Expository Thoughts on the Gospels)
 *   --no-books    skip the library books (with --commentary: build only the commentary)
 *
 * Four kinds of source:
 *   ccel  CCEL ThML, converted with ccel-to-library.mjs
 *   text  Project Gutenberg plain text, converted with text-to-library.mjs (after removing the
 *         Gutenberg italics/bold marks and marking indented quotations)
 *   ocr   archive.org "_djvu.txt" OCR of 19th-century printings, converted with
 *         text-to-library.mjs --ocr. Where a second scan of the same edition exists, the two
 *         OCR texts are aligned word by word and a word that is not a dictionary word in the
 *         first scan is replaced by the second scan's reading when that one is.
 *   tcp   Text Creation Partnership (EEBO-TCP / Evans-TCP) TEI XML transcriptions of the first
 *         printings, released into the public domain. Converted here (no converter in the repo
 *         reads TEI): long s → s, abbreviation strokes expanded (cō → con), "yͤ" → "the";
 *         letters the transcribers could not read (•) are restored from the vocabulary of the
 *         same text when exactly one reading fits; marginal notes are dropped. For the
 *         1590s–1610s Perkins texts u/v, i/j and vv are regularised (vpon → upon, haue →
 *         have, iudge → judge) when the regularised word is attested; spelling otherwise
 *         stays as printed.
 *
 * Output: content/library/<id>.book (and content/commentaries/ryle/*). Run
 * `npm run content:index` afterwards.
 *
 * Books: Ryle — Holiness (CCEL), Practical Religion (Gutenberg), Knots Untied and Light from
 * Old Times (scans); Boston — Human Nature in Its Fourfold State, The Crook in the Lot, the
 * Soliloquy on Man-Fishing and the Memoirs (scans); Baxter — A Christian Directory parts I–II
 * (Gutenberg), Dying Thoughts, The Divine Life, Directions for Weak Distempered Christians, Now
 * or Never, A Treatise of Self-Denial, Making Light of Christ (EEBO-TCP), the 1925 abridged
 * Autobiography (scan); Perkins — The Foundation of Christian Religion, A Golden Chain, A Case
 * of Conscience, the Lord's Prayer, The Art of Prophesying, A Grain of Mustard Seed (EEBO-TCP).
 * Commentary: Ryle on Matthew (CCEL, checked against a scan); Mark, Luke and John come from
 * build-ryle-gospels.py.
 * Illegible words in TCP texts that cannot be restored are shown as "[…]".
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
const OUTLINE = takeOpt('--outline');
const DO_COMMENTARY = !!takeOpt('--commentary', false);
const NO_BOOKS = !!takeOpt('--no-books', false);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-2'));
mkdirSync(OUT_DIR, { recursive: true });

// ───────────────────────────── downloads ─────────────────────────────
function rawPath(sub, url) {
  const p = join(RAW, sub);
  if (!existsSync(p)) {
    if (!url) throw new Error(`missing ${p}`);
    mkdirSync(dirname(p), { recursive: true });
    console.log(`  downloading ${url}`);
    execFileSync('curl', ['-sS', '-L', '--fail', '--retry', '3', '-m', '600', '-o', p, url], { stdio: 'inherit' });
  }
  return p;
}
const ccelSrc = (work) => rawPath(`ccel/${work.replace('/', '_')}.xml`, `https://www.ccel.org/ccel/${work}.xml`);
const tcpSrc = (id) => rawPath(`tcp/${id}.xml`, `https://raw.githubusercontent.com/textcreationpartnership/${id}/master/${id}.xml`);
const iaSrc = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);
const gutSrc = (item, file) => rawPath(`gut/${file}`, `https://archive.org/download/${item}/${file}`);

// ───────────────────────────── shared helpers ─────────────────────────────
const textOf = (x) => (typeof x === 'string' ? x : x.text);
const bookChars = (b) => b.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + textOf(x).length, 0), 0);
function mapBlocks(b, fn) {
  for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => { const r = fn(x, c); return r == null ? [] : r; });
}
function writeBook(book) {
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
const PROPER_WORDS = /^(god|god's|christ|christ's|jesus|lord|lord's|holy|ghost|spirit|father|son|scripture|scriptures|bible|gospel|gospels|adam|satan|israel|i|christian|christians|church|england|english|rome|romish|protestant|protestants|reformation|reformers|puritans?|popery|pope|sabbath|kidderminster|ettrick|simprin|scotland|london|mary|peter|paul|john|moses|david|abraham|lot|whitefield|wesley|baxter|latimer|wycliffe|calvin|luther|jerusalem|egypt|heaven|amen|psalm|psalms|apostles|apostle|creed|lord’s|god’s|christ’s)$/;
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

// ═════════════════════════════ TCP (TEI XML) ═════════════════════════════
// A tiny XML reader: enough for TCP's well-formed TEI P5.
function parseXml(src) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[6] !== undefined) top.children.push(decodeEntities(m[6]));
    else if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3]);
      const el = { name: m[3], attrs, children: [] };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    }
  }
  return root;
}
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
  });
}
const kids = (el, name) => el.children.filter((c) => typeof c === 'object' && (!name || c.name === name));
function findAll(el, name, out = []) {
  for (const c of el.children) if (typeof c === 'object') { if (c.name === name) out.push(c); findAll(c, name, out); }
  return out;
}

// inline text of an element: notes dropped, gaps marked, special glyphs mapped
const GAP_LETTER = '•'; // •
const GAP_WORD = '‹◊›'; // ‹◊›
function inline(el, opts = {}) {
  let s = '';
  for (const c of el.children) {
    if (typeof c === 'string') { s += c; continue; }
    switch (c.name) {
      case 'note': case 'pb': case 'milestone': case 'figure': case 'lb': case 'cb': case 'fw': break;
      case 'g': {
        const ref = c.attrs.ref || '';
        if (/EOLhyphen|EOLunhyphen/.test(ref)) s += '\u0000'; // line-end join marker
        else if (/cmbAbbrStroke/.test(ref)) s += '̄';
        else if (/punc/.test(ref)) s += '.';
        else if (/abque/.test(ref)) s += 'que';
        else s += inline(c, opts);
        break;
      }
      case 'gap': {
        if ((c.attrs.reason || '').startsWith('illegible') || c.attrs.reason === 'missing') {
          const ext = c.attrs.extent || '';
          const n = /^(\d+) letter/.exec(ext);
          s += n ? GAP_LETTER.repeat(+n[1]) : GAP_WORD;
        } else if (c.attrs.reason === 'foreign') s += ' ‹foreign› ';
        break;
      }
      case 'expan': {
        const ex = kids(c).filter((k) => k.name === 'ex');
        s += ex.length ? ex.map((k) => inline(k, opts)).join('') : inline(c, opts);
        break;
      }
      case 'am': break;
      case 'lg': case 'l': case 'p': case 'item': case 'q': case 'bibl': case 'list': case 'head': case 'label':
        s += ' ' + inline(c, opts) + ' ';
        break;
      default: s += inline(c, opts);
    }
  }
  return s;
}

function cleanTcp(s, ctx) {
  let t = s
    .replace(/\s*\u0000\s*/g, '')
    .replace(/ſ/g, 's')
    .replace(/yͤ/g, 'the').replace(/Yͤ/g, 'The').replace(/yͭ/g, 'that').replace(/wͭ/g, 'with')
    .replace(/([aeiouAEIOU])̄(?=[bpm])/g, '$1m')
    .replace(/([aeiouAEIOU])̄/g, '$1n')
    .replace(/q̄/g, 'que')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .replace(/\.(?=[A-Za-z]{3})/g, '. ')
    .replace(/([,;:])(?=[A-Za-z])/g, '$1 ')
    .trim();
  if (ctx) t = ctx.repair(t);
  return t;
}

// vocabulary-based repair: illegible letters, u/v i/j regularisation
class Repairer {
  constructor(sources, { regularise = false, modernVocab = null } = {}) {
    this.vocab = new Map();
    for (const s of sources) for (const w of s.toLowerCase().match(/[a-z]+/g) || []) this.vocab.set(w, (this.vocab.get(w) || 0) + 1);
    this.modern = modernVocab;
    this.regularise = regularise;
    this.stats = { filled: 0, unfilled: 0, words: 0, regular: 0 };
    this.byPattern = new Map();
    // word trigrams (prev, word, next) for restoring a single illegible word from its neighbours
    this.tri = new Map();
    for (const src of sources) {
      const ws = src.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
      for (let i = 1; i + 1 < ws.length; i++) {
        const k = ws[i - 1] + ' ' + ws[i + 1];
        let m = this.tri.get(k); if (!m) this.tri.set(k, (m = new Map()));
        m.set(ws[i], (m.get(ws[i]) || 0) + 1);
      }
    }
  }
  fillFromContext(prev, next) {
    const m = this.tri.get(prev.toLowerCase() + ' ' + next.toLowerCase());
    if (!m) return null;
    const ranked = [...m].sort((a, b) => b[1] - a[1]);
    const [best, n] = ranked[0];
    const second = ranked[1]?.[1] || 0;
    return n >= 2 && n >= 3 * second ? best : null;
  }
  has(w) { return (this.vocab.get(w) || 0) > 0 || (this.modern && this.modern.has(w)); }
  count(w) { return (this.vocab.get(w) || 0) + (this.modern?.get(w) || 0); }
  fillWord(w) {
    // w contains • (unknown letters)
    const lower = w.toLowerCase();
    const key = lower;
    if (!this.byPattern.has(key)) {
      const re = new RegExp('^' + lower.replace(/[^a-z•]/g, '').replace(/•/g, '[a-z]') + '$');
      let best = null, bestN = 0, second = 0;
      const seen = new Set();
      for (const src of [this.vocab, this.modern].filter(Boolean)) for (const [cand, n] of src) {
        if (seen.has(cand) || !re.test(cand)) continue;
        seen.add(cand);
        const total = this.count(cand);
        if (total > bestN) { second = bestN; best = cand; bestN = total; } else if (total > second) second = total;
      }
      // accept a clear winner only
      this.byPattern.set(key, best && bestN >= 2 && bestN >= 4 * second ? best : null);
    }
    const best = this.byPattern.get(key);
    if (!best) return null;
    let out = '', k = 0;
    const letters = w.replace(/[^A-Za-z•]/g, '');
    if (letters.length !== best.length) return null;
    for (const ch of w) {
      if (/[A-Za-z•]/.test(ch)) { out += ch === '•' ? best[k] : ch; k++; } else out += ch;
    }
    return out;
  }
  regulariseWord(w) {
    const lower = w.toLowerCase();
    if (!/[uvij]/.test(lower) || /^[IVXLC]+$/.test(w)) return w;
    const isKnownModern = (x) => this.modern && this.modern.has(x);
    if (isKnownModern(lower)) return w;
    // candidate variants: swap u<->v, i->j at word start, vv->w
    const cands = new Set();
    const chars = [...lower];
    const idx = chars.map((c, i) => (/[uvij]/.test(c) ? i : -1)).filter((i) => i >= 0).slice(0, 6);
    const n = idx.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const c2 = chars.slice();
      let ok = true;
      for (let b = 0; b < n; b++) if (mask & (1 << b)) {
        const i = idx[b];
        const ch = c2[i];
        if (ch === 'u') c2[i] = 'v';
        else if (ch === 'v') c2[i] = 'u';
        else if (ch === 'i') { if (i === 0 || !/[a-z]/.test(c2[i - 1] || '')) c2[i] = 'j'; else ok = false; }
        else if (ch === 'j') c2[i] = 'i';
      }
      if (ok) cands.add(c2.join(''));
    }
    cands.add(lower.replace(/vv/g, 'w'));
    let best = null, bestN = 0;
    for (const c of cands) {
      if (c === lower) continue;
      const n2 = this.modern?.get(c) || 0;
      if (n2 > bestN) { best = c; bestN = n2; }
    }
    if (!best || bestN < 3) {
      // no attested form: apply the printers' conventions mechanically —
      // initial v before a consonant is u (vnto), u between vowels is v (beleeued), vv is w
      best = lower.replace(/vv/g, 'w').replace(/^v(?=[^aeiouy])/, 'u').replace(/([aeiouy])u(?=[aeiou])/g, '$1v').replace(/^i(?=[aeiou])/, 'j');
      if (best === lower || /^(you|thou|your|thoue)$/.test(lower)) return w;
    }
    this.stats.regular++;
    // re-apply original casing letter by letter
    let out = '';
    if (best.length !== w.length) return /^[A-Z]+$/.test(w) ? best.toUpperCase() : /^[A-Z]/.test(w) ? best[0].toUpperCase() + best.slice(1) : best;
    for (let i = 0; i < w.length; i++) out += /[A-Z]/.test(w[i]) ? best[i].toUpperCase() : best[i];
    return out;
  }
  repair(t) {
    t = t.replace(/[A-Za-z•]*•[A-Za-z•]*/g, (w) => {
      const f = this.fillWord(w);
      if (f) { this.stats.filled++; return f; }
      this.stats.unfilled++;
      return w;
    });
    // a whole illegible word between two legible words: restore it when the same pair of
    // neighbours is (almost) always joined by the same word elsewhere in the text
    t = t.replace(/([A-Za-z]+)([ ,]*) ‹◊› ([A-Za-z]+)/g, (m, a, sep, b) => {
      if (sep.trim()) return m;
      const w = this.fillFromContext(a, b);
      if (w) { this.stats.filled++; return `${a} ${w} ${b}`; }
      return m;
    });
    if (this.regularise) t = t.replace(/[A-Za-z]+/g, (w) => this.regulariseWord(w));
    // VV → W in capitals (VVHO), and a lone "&" stays
    if (this.regularise) t = t.replace(/VV/g, 'W').replace(/\bV(?=[^aeiouyAEIOUY\W\d])/g, 'U');
    // printers' "vv" for w (Baxter's 1660s–80s printings use it too): vvith → with, VVorld → World
    t = t.replace(/VV/g, 'W').replace(/Vv/g, 'W').replace(/vv/g, 'w');
    // a drop capital set before the rest of the word in capitals: "WHat" → "What"
    t = t.replace(/\b([A-Z])([A-Z])(?=[a-z]{2})/g, (m, a, b) => a + b.toLowerCase());
    // a drop capital printed twice: "Bbecause" → "Because"
    t = t.replace(/\b([A-Z])([a-z]+)/g, (m, a, rest) => (rest[0] === a.toLowerCase() && this.modern?.has(rest) && !this.modern.has(m.toLowerCase()) ? a + rest.slice(1) : m));
    return t;
  }
}

const DIV_SKIP = /^(title_page|table_of_contents|contents|errata|imprimatur|license|licence|publishers_advertisement|publisher_s_advertisement|advertisement|books_sold|catalogue|frontispiece|colophon|index)$/;
function divTitle(div) {
  const h = kids(div, 'head')[0];
  let t = h ? cleanTcp(inline(h)) : '';
  if (!t || t.length < 2 || /^(THE|AN?|OF)$/i.test(t)) t = '';
  return t;
}
function divSize(div) { return cleanTcp(inline(div)).length; }

function tcpOutline(file) {
  const doc = parseXml(readFileSync(file, 'utf8'));
  const text = findAll(doc, 'text')[0];
  const walk = (el, depth, path) => {
    kids(el).filter((k) => k.name === 'div' || k.name === 'front' || k.name === 'body' || k.name === 'back' || k.name === 'group' || k.name === 'text').forEach((d, i) => {
      const id = `${path}${path ? '.' : ''}${i + 1}`;
      if (d.name === 'div') console.log(`${'  '.repeat(depth)}[${id}] <${d.attrs.type || ''}${d.attrs.n ? ' n=' + d.attrs.n : ''}> ${divTitle(d).slice(0, 90)}  (${divSize(d).toLocaleString()} chars)`);
      else console.log(`${'  '.repeat(depth)}[${id}] ${d.name}`);
      walk(d, depth + 1, id);
    });
  };
  walk(text, 0, '');
}

// Convert the block-level content of an element into blocks
function tcpBlocks(el, rep, out = []) {
  const push = (b) => { if (b && textOf(b).trim() && !/^[\W\d]{0,2}$/.test(textOf(b))) out.push(b); };
  const para = (node) => cleanTcp(inline(node), rep);
  for (const c of el.children) {
    if (typeof c === 'string') { const t = cleanTcp(c, rep); if (t.length > 2) push(t); continue; }
    switch (c.name) {
      case 'head': { const t = para(c); if (t) push({ t: 'h', text: isCaps(t) ? titleCase(t) : t }); break; }
      case 'p': case 'ab': case 'closer': case 'opener': case 'salute': case 'signed': case 'dateline': case 'byline': case 'docAuthor': case 'date': {
        // a paragraph may contain block-level lists/quotes: split them out
        if (kids(c).some((k) => ['list', 'lg', 'table'].includes(k.name))) {
          let buf = { name: 'p', attrs: {}, children: [] };
          for (const k of c.children) {
            if (typeof k === 'object' && ['list', 'lg', 'table'].includes(k.name)) { push(para(buf)); buf = { name: 'p', attrs: {}, children: [] }; tcpBlocks({ children: [k] }, rep, out); } else buf.children.push(k);
          }
          push(para(buf));
        } else push(para(c));
        break;
      }
      case 'q': case 'epigraph': case 'argument': case 'quote': case 'cit': {
        const inner = tcpBlocks(c, rep, []);
        const bibl = kids(c, 'bibl').map((b) => para(b)).join(' ');
        for (const b of inner) out.push(typeof b === 'string' ? { t: 'q', text: b } : b);
        if (bibl && !inner.length) push({ t: 'q', text: bibl });
        break;
      }
      case 'bibl': break; // handled by q
      case 'lg': tcpBlocks(c, rep, out); break;
      case 'l': push({ t: 'v', text: para(c) }); break;
      case 'list': {
        for (const k of kids(c)) {
          if (k.name === 'head') push({ t: 'h', text: para(k) });
          else if (k.name === 'item') {
            if (kids(k).some((x) => ['list', 'p', 'lg'].includes(x.name))) {
              const lead = { name: 'p', attrs: {}, children: k.children.filter((x) => typeof x === 'string' || !['list', 'p', 'lg'].includes(x.name)) };
              push(para(lead));
              tcpBlocks({ children: k.children.filter((x) => typeof x === 'object' && ['list', 'p', 'lg'].includes(x.name)) }, rep, out);
            } else push(para(k));
          } else if (k.name === 'label') { /* labels precede items: merge into next item */ const nx = c.children.indexOf(k); const item = c.children.slice(nx + 1).find((x) => typeof x === 'object' && x.name === 'item'); if (item) item.children.unshift(inline(k) + ' '); }
        }
        break;
      }
      case 'sp': {
        const who = kids(c, 'speaker').map((k) => para(k)).join(' ');
        const rest = { name: 'x', attrs: {}, children: c.children.filter((k) => !(typeof k === 'object' && k.name === 'speaker')) };
        const inner = tcpBlocks(rest, rep, []);
        if (inner.length && typeof inner[0] === 'string') inner[0] = `${who.replace(/[.:]?$/, '.')} ${inner[0]}`;
        else if (who) out.push(who);
        out.push(...inner);
        break;
      }
      case 'table': {
        for (const row of kids(c, 'row')) push(kids(row, 'cell').map((cell) => para(cell)).filter(Boolean).join(' — '));
        break;
      }
      case 'trailer': { const t = para(c); if (!/^(FINIS|THE END)\.?$/i.test(t)) push(t); break; }
      case 'div': case 'floatingText': case 'body': case 'front': case 'back': case 'group': case 'text': tcpBlocks(c, rep, out); break;
      case 'note': case 'pb': case 'milestone': case 'figure': case 'gap': case 'fw': break;
      case 'stage': case 'label': case 'seg': case 'hi': default: { const t = para(c); if (t) push(t); }
    }
  }
  return out;
}

/**
 * Turn a TCP file into chapters.
 *   chapters: [{ path: '2.3', title?: '…', level?: n }] — explicit division paths (from --outline)
 *     each chapter = that div. With `level: 2` its child divs become chapters instead.
 */
function tcpBook(file, spec, rep) {
  const doc = parseXml(readFileSync(file, 'utf8'));
  const text = findAll(doc, 'text')[0];
  const byPath = (p) => {
    let el = text;
    for (const i of p.split('.').map(Number)) el = kids(el).filter((k) => ['div', 'front', 'body', 'back', 'group', 'text'].includes(k.name))[i - 1];
    if (!el) throw new Error(`${file}: no division ${p}`);
    return el;
  };
  const chapters = [];
  for (const ch of spec.chapters) {
    const div = byPath(ch.path);
    if (ch.split) {
      // its child divs become chapters; content before the first child goes into the first
      let pre = { name: 'x', attrs: {}, children: [] };
      const subs = [];
      for (const k of div.children) {
        if (typeof k === 'object' && k.name === 'div') subs.push(k);
        else if (!subs.length && !(typeof k === 'object' && k.name === 'head')) pre.children.push(k);
      }
      const preBlocks = tcpBlocks(pre, rep);
      if (preBlocks.length) chapters.push({ title: ch.introTitle || ch.title || divTitle(div), blocks: preBlocks });
      subs.forEach((s, i) => {
        if (DIV_SKIP.test(s.attrs.type || '')) return;
        const own = kids(s, 'head')[0];
        const body = { name: 'x', attrs: {}, children: s.children.filter((k) => k !== own) };
        chapters.push({ title: (ch.titles && ch.titles[i]) || divTitle(s) || `${ch.title || ''} ${i + 1}`.trim(), blocks: tcpBlocks(body, rep) });
      });
    } else {
      const own = kids(div, 'head')[0];
      const body = ch.keepHead ? div : { name: 'x', attrs: {}, children: div.children.filter((k) => k !== own) };
      chapters.push({ title: ch.title || divTitle(div), blocks: tcpBlocks(body, rep) });
    }
  }
  return chapters;
}
function tcpVocabSource(file) {
  return cleanTcp(inline(findAll(parseXml(readFileSync(file, 'utf8')), 'text')[0]));
}

export { parseXml, inline, cleanTcp, Repairer, tcpBlocks, tcpBook, tcpOutline };

if (OUTLINE && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const p = existsSync(OUTLINE) ? OUTLINE : tcpSrc(OUTLINE);
  tcpOutline(p);
  process.exit(0);
}

// ───────────────────────────── vocabulary ─────────────────────────────
let MODERN = null;
/** Word counts from transcribed (non-OCR) books in the library and the Gutenberg sources. */
function modernVocab() {
  if (MODERN) return MODERN;
  MODERN = new Map();
  const add = (s) => { for (const w of s.toLowerCase().match(/[a-z]+/g) || []) MODERN.set(w, (MODERN.get(w) || 0) + 1); };
  const mine = new Set(BOOKS.map((b) => b.id));
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || mine.has(f.replace(/\.book$/, ''))) continue;
    try {
      const b = readJson(join(LIB, f));
      if (/archive\.org|textcreationpartnership|quod\.lib/.test(b.source || '')) continue;
      for (const c of b.chapters || []) for (const x of c.blocks) add(textOf(x));
    } catch { /* ignore */ }
  }
  for (const [item, file] of GUT_VOCAB) { try { add(readFileSync(gutSrc(item, file), 'latin1')); } catch { /* optional */ } }
  return MODERN;
}
const GUT_VOCAB = [['practicalreligio38162gut', '38162-8.txt'], ['achristiandirect41633gut', '41633-0.txt'], ['achristiandirect43800gut', '43800-0.txt']];

// ───────────────────────────── TCP chapter post-processing ─────────────────────────────
function tidyTcpTitle(t, rep) {
  let s = t.replace(/^❧\s*/, '').replace(/\s+/g, ' ').trim();
  if (rep?.regularise) s = rep.repair(s);
  s = s.replace(/^CHAP(?:TER)?\.?\s*/i, 'Chapter ').replace(/^DIRECT\.\s*/i, 'Direction ').replace(/^SECT\.\s*/i, 'Section ');
  if (isCaps(s.replace(/^Chapter |^Direction |^Section /, ''))) s = titleCase(s);
  else s = s.replace(/\b[A-Z][A-Z'’]+(?:[ ,]+[A-Z][A-Z'’]+)+\b/g, (m) => (ROMAN_RE.test(m.replace(/\W/g, '')) ? m : titleCase(m)));
  if (s.length > 100) { const cut = s.slice(0, 95).search(/[;:,][^;:,]*$/); s = (cut > 40 ? s.slice(0, cut) : s.slice(0, 95).replace(/\s+\S*$/, '')) + '…'; }
  s = s.replace(/\.{2,}/g, '.').replace(/[.,;:]\s*$/, '').replace(/^(Chapter|Direction|Section) (\d+|[IVXLC]+)\.?(?=\s|$)/, (m, a, n) => `${a} ${/^\d+$/.test(n) ? roman(+n) : n.replace(/IIII/, 'IV')}.`).replace(/\.$/, '');
  return s;
}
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
function tcpStats(book) {
  let unread = 0, foreign = 0;
  for (const c of book.chapters) for (const x of c.blocks) { const t = textOf(x); unread += (t.match(/•|‹◊›/g) || []).length; foreign += (t.match(/‹foreign›/g) || []).length; }
  return { unread, foreign };
}
/** Final clean-up of gap marks left after repair: illegible letters/words become "[…]"-free text */
function finishGaps(b) {
  mapBlocks(b, (x) => {
    const fix = (s) => s
      .replace(/\s*‹foreign›\s*/g, ' ')
      .replace(/[A-Za-z]*•[A-Za-z•]*/g, '[…]')
      .replace(/‹◊›/g, '[…]')
      .replace(/(\[…\]\s*){2,}/g, '[…] ')
      .replace(/\s+([,.;:!?)\]])/g, '$1').replace(/\s{2,}/g, ' ').trim();
    if (typeof x === 'string') { const t = fix(x); return t ? t : null; }
    const t = fix(x.text); return t ? { ...x, text: t } : null;
  });
}

/**
 * Restore words the TCP transcribers could not read from another witness of the same text
 * (an OCR of a scan of the same or a later edition). A gap is filled only when the three words
 * before it and the two after it are found together in the witness, with 1–3 words between, and
 * every such place agrees. OCR of 17th-century type reads long s as f, so f and s are not told
 * apart when matching; the restored word is then spelled as the text's own vocabulary has it.
 */
function witnessFill(book, witnessFiles, rep) {
  const norm = (s) => s.toLowerCase().replace(/ſ/g, 's').replace(/f/g, 's').replace(/[^a-z•‹◊›]+/g, ' ').trim();
  const W = witnessFiles.map((f) => readFileSync(f, 'utf8')).join(' ').replace(/-\s*\n\s*/g, '').replace(/ſ/g, 's');
  const raw = W.replace(/[^A-Za-z]+/g, ' ').trim().split(' ');
  const words = raw.map((w) => w.toLowerCase().replace(/f/g, 's'));
  const index = new Map();
  for (let i = 0; i + 1 < words.length; i++) { const k = words[i] + ' ' + words[i + 1]; (index.get(k) || index.set(k, []).get(k)).push(i); }
  const respell = (w) => {
    // choose the f/s reading the vocabulary knows best
    const variants = new Set([w]);
    const pos = [...w].map((c, i) => (c === 'f' || c === 's' ? i : -1)).filter((i) => i >= 0).slice(0, 6);
    for (let m = 0; m < 1 << pos.length; m++) { const a = [...w]; pos.forEach((p, b) => { a[p] = m & (1 << b) ? 'f' : 's'; }); variants.add(a.join('')); }
    let best = null, bn = 0;
    for (const v of variants) { const n = rep.count(v.toLowerCase()); if (n > bn) { best = v; bn = n; } }
    return bn >= 5 ? best : null;
  };
  let filled = 0, tried = 0;
  const GAP = /(?:[A-Za-z]*•[A-Za-z•]*|‹◊›)(?:\s+(?:[A-Za-z]*•[A-Za-z•]*|‹◊›))*/g;
  mapBlocks(book, (x) => {
    const t0 = textOf(x);
    if (!/•|‹◊›/.test(t0)) return x;
    const t = t0.replace(GAP, (gap, off, all) => {
      tried++;
      const left = norm(all.slice(Math.max(0, off - 80), off)).split(' ').filter(Boolean).slice(-2);
      const right = norm(all.slice(off + gap.length, off + gap.length + 60)).split(' ').filter(Boolean).slice(0, 2);
      if (left.length < 2 || right.length < 2 || /[•‹]/.test(left.join('') + right.join(''))) return gap;
      const hits = index.get(left.join(' ')) || [];
      const fills = new Set();
      for (const p of hits) {
        for (let n = 1; n <= 3; n++) {
          const q = p + 2 + n;
          if (words[q] === right[0] && words[q + 1] === right[1]) fills.add(raw.slice(p + 2, q).join(' '));
        }
      }
      if (fills.size !== 1) return gap;
      const f = [...fills][0];
      const gapWords = gap.split(/\s+/);
      const fWords = f.split(' ');
      // a partly legible word must agree with the witness on its legible letters
      if (gapWords.some((g) => /[A-Za-z]/.test(g)) && gapWords.length !== fWords.length) return gap;
      if (/^[•\s]+$/.test(gap) && (gapWords.length !== fWords.length || gapWords.some((g, i) => g.length !== fWords[i].length))) return gap;
      if (fWords.some((w, i) => w.length < 2 && gapWords[i] !== '•')) return gap;
      if (gapWords.length === fWords.length && !gapWords.every((g, i) => g === '‹◊›' || new RegExp('^' + g.replace(/•/g, '.') + '$', 'i').test(fWords[i].replace(/f/g, 's')) || new RegExp('^' + g.replace(/•/g, '.').replace(/[fs]/g, '[fs]') + '$', 'i').test(fWords[i]))) return gap;
      const out = fWords.map(respell);
      if (out.some((w) => !w)) return gap;
      filled++;
      if (process.env.SHOW_FILLS) console.log(`    ${left.join(' ')} [${gap} → ${out.join(' ')}] ${right.join(' ')}`);
      return out.join(' ');
    });
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  witness: ${filled} of ${tried} remaining gaps restored from ${witnessFiles.length} witness text(s)`);
}

function buildTcp(spec) {
  const files = spec.tcp.map((p) => tcpSrc(p.split(':')[0]));
  const sources = [...new Set(files)].map(tcpVocabSource);
  if (spec.vocabFrom) for (const id of spec.vocabFrom) sources.push(tcpVocabSource(tcpSrc(id)));
  const rep = new Repairer(sources, { regularise: !!spec.regularise, modernVocab: modernVocab() });
  let chapters = [];
  for (const part of spec.parts) chapters.push(...tcpBook(tcpSrc(part.tcp), part, rep).map((c, i) => ({ ...c, keep: part.keep })));
  for (const c of chapters) {
    c.title = tidyTcpTitle(c.title, rep);
    // "Chapter III" followed by a short "Of the Word of God." line: make that the chapter's subject
    const first = c.blocks[0];
    if (spec.subtitles && /^(Chapter|Direction|Section) [IVXLC]+$/.test(c.title) && first && typeof first === 'object' && textOf(first).length < 90) {
      c.title += '. ' + textOf(first).replace(/[.:]$/, '');
      c.blocks.shift();
    }
  }
  chapters = mergeSmall(chapters.filter((c) => c.blocks.length), spec.minChars || 700);
  const book = { ...spec, chapters };
  // a quotation split across verse lines ("wis" / "dom in the grave"): join the pieces
  for (const c of book.chapters) {
    const out = [];
    for (const x of c.blocks) {
      const prev = out[out.length - 1];
      if (prev && typeof prev === 'object' && typeof x === 'object' && prev.t === x.t && (x.t === 'q') && !/[.?!:;"”’)\]]$/.test(prev.text) && /^[a-z]/.test(x.text)) {
        prev.text = /[a-z]$/.test(prev.text) && rep.count((prev.text.match(/[a-z]+$/i)[0] + x.text.match(/^[a-z]+/)[0]).toLowerCase()) > 0 ? prev.text + x.text : `${prev.text} ${x.text}`;
      } else out.push(x);
    }
    c.blocks = out;
    if (spec.sigFirst && c.blocks[0]?.t === 'q') c.blocks[0] = { t: 'sig', text: c.blocks[0].text };
  }
  if (spec.fix) spec.fix(book, rep);
  if (spec.witness) witnessFill(book, spec.witness.map(iaSrc), rep);
  const st = tcpStats(book);
  finishGaps(book);
  console.log(`  repair: ${rep.stats.filled} illegible words restored, ${rep.stats.unfilled} not; ${rep.stats.regular} u/v·i/j regularised; ${st.unread} gaps left as […]`);
  return book;
}

/** Split chapters longer than `max` characters, preferably at sub-headings, else at paragraphs. */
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
  if (spec.to) { const re = new RegExp(spec.to); const i = lines.findIndex((l, k) => k > 0 && re.test(l.trim())); if (i > 0) lines = lines.slice(0, i); }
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
      if (!one) continue;
      const two = one + headNorm(lines[i + 1]) + headNorm(lines[i + 2]);
      if (lines[i].trim().length >= 120 || (/[a-z]{3}/.test(lines[i]) && !ch.lower && !ch.mixed)) continue;
      if (ch.re ? new RegExp(ch.re).test(lines[i].trim()) : (one.startsWith(want) || (two.startsWith(want) && want.startsWith(one)) || (want.length >= 5 && one.length >= 3 && two.length >= want.length - 2 && editDistance(two.slice(0, want.length), want) <= Math.max(1, Math.floor(want.length / 8)) && editDistance(one.slice(0, want.length), want.slice(0, one.length)) <= Math.max(1, Math.floor(Math.min(one.length, want.length) / 5))))) { at = i; break; }
    }
    if (at < 0) throw new Error(`${spec.id}: heading "${ch.find}" not found after line ${pos}`);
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
    const isNote = spec.footnotes !== false && (/^\s*([*^†‡§¶]|\*\s?\*|t|f)\s+["“A-Z(]/.test(para[0]) || (spec.footnoteRe && new RegExp(spec.footnoteRe).test(para[0])));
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
  const raw = witnesses.flatMap((w) => tok(w.startsWith('tcp:') ? tcpVocabSource(tcpSrc(w.slice(4))) : readFileSync(iaSrc(w), 'utf8')));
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

/** A second pass of OCR word repair: one confusable-letter substitution that turns an unknown
 *  word into a common one (tvhich → which, quiclcened → quickened, hy → by). */
const OCR_SHORT = { hy: 'by', aud: 'and', iu: 'in', tbe: 'the', tlie: 'the', thai: 'that', lor: 'for', bv: 'by', ihey: 'they', tne: 'the', tjie: 'the', thej: 'they', ivliat: 'what', foi: 'for', ot: 'of', oi: 'of', ol: 'of', oj: 'of', bnt: 'but', tbat: 'that', wbich: 'which', bim: 'him', bis: 'his', liis: 'his', liim: 'him', aiid: 'and', anil: 'and', thau: 'than', tliat: 'that', tliis: 'this', tbis: 'this', witb: 'with', wliich: 'which', wlio: 'who', wliat: 'what', liave: 'have', bave: 'have', bo: null };
const OCR_SUBS = [['tv', 'w'], ['iv', 'w'], ['vv', 'w'], ['li', 'h'], ['J', 'h'], ['ii', 'u'], ['ii', 'n'], ['rn', 'm'], ['m', 'rn'], ['c', 'e'], ['e', 'c'], ['o', 'e'], ['e', 'o'], ['a', 'o'], ['o', 'a'], ['h', 'b'], ['b', 'h'], ['u', 'n'], ['n', 'u'], ['i', 'l'], ['l', 'i'], ['f', 's'], ['s', 'f'], ['1', 'l'], ['l', 't'], ['t', 'l'], ['0', 'o'], ['y', 'v'], ['v', 'y'], ['cl', 'd'], ['ri', 'n'], ['in', 'm'], ['k', 'h'], ['lc', 'k'], ['ni', 'm'], ['fi', 'h'], ['j', 'g'], ['g', 'q'], ['x', 'z'], ['I', 'l'], ['3', 's'], ['5', 's'], ['2', 'z']];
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
  const [item, file] = spec.gut;
  const { text, titles } = prepareOcr({ ...spec, footnotes: false, keepIndent: true }, gutSrc(item, file), spec.encoding || 'utf8');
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

function buildCcel(spec) {
  const tmpBook = join(RAW, 'work', `${spec.id}.book`);
  mkdirSync(dirname(tmpBook), { recursive: true });
  execFileSync('node', [CCEL, ccelSrc(spec.ccel), '--id', spec.id, '--out', tmpBook, ...(spec.flags || [])], { stdio: ['ignore', 'ignore', 'inherit'] });
  const book = { ...spec, chapters: readJson(tmpBook).chapters };
  if (spec.sigFirst) for (const c of book.chapters) sigFirst(c);
  if (spec.fix) spec.fix(book);
  return book;
}

// ═════════════════════════════ the books ═════════════════════════════
const PERKINS_NOTE = 'Text of the first edition (EEBO-TCP transcription), with u/v and i/j regularised.';
const BOOKS = [
  // ───────────── William Perkins (EEBO-TCP) ─────────────
  {
    id: 'perkins-foundation-of-christian-religion', kind: 'tcp', title: 'The Foundation of Christian Religion', author: 'William Perkins', year: 1591, category: 'catechism',
    description: `Perkins's catechism for "ignorant people": thirty-two common errors of the unlearned, then six principles of the faith in question and answer, each expounded. ${PERKINS_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A09418', tcp: ['A09418'], regularise: true,
    parts: [
      { tcp: 'A09418', chapters: [{ path: '1.2', title: 'To All Ignorant People That Desire to Be Instructed' }, { path: '2.1', title: 'The Six Principles' }] },
      { tcp: 'A09418', chapters: [{ path: '2.2', split: true, titles: ['The First Principle', 'The Second Principle', 'The Third Principle', 'The Fourth Principle', 'The Fifth Principle', 'The Sixth Principle'] }] },
    ],
  },
  {
    id: 'perkins-golden-chain', kind: 'tcp', title: 'A Golden Chain', author: 'William Perkins', year: 1591, category: 'puritan',
    description: `Perkins's "description of theology, containing the order of the causes of salvation and damnation": the decrees of God, the law, the covenant of grace and the sacraments, with the treatise on comfort for those troubled about predestination. Text of the 1600 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: 'https://github.com/textcreationpartnership/A09339', tcp: ['A09339'], regularise: true,
    parts: [{ tcp: 'A09339', chapters: [{ path: '1.1.1.2', title: 'To the Christian Reader' }, { path: '1.1.2', split: true, titles: Object.assign([], { 58: 'A Treatise of Comforting Such as Are Troubled about Their Predestination (from Beza)' }) }] }],
    minChars: 150,
    fix: (b) => {
      // the 1600 printing numbers chapters 5, 7 and 50 twice; renumber in order
      let n = 0;
      for (const c of b.chapters) if (/^Chapter /.test(c.title)) c.title = c.title.replace(/^Chapter [IVXLC]+\.?/, `Chapter ${roman(++n)}.`);
    },
  },
  {
    id: 'perkins-case-of-conscience', kind: 'tcp', title: 'A Case of Conscience', author: 'William Perkins', year: 1592, category: 'puritan',
    description: `"The greatest that ever was: how a man may know whether he be the child of God or no" — answered from the First Epistle of John set out as a dialogue between John and the Church, with a discourse from Zanchius. ${PERKINS_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A09362', tcp: ['A09362'], regularise: true,
    parts: [{ tcp: 'A09362', chapters: [{ path: '1.2', title: 'To the Godly Reader' }, { path: '2.1', split: true, introTitle: 'The First Epistle of John in Form of a Dialogue', titles: ['1 John, Chapter 1', '1 John, Chapter 2', '1 John, Chapter 3', '1 John, Chapter 4', '1 John, Chapter 5', 'Psalm 15'] }, { path: '2.2', split: true, introTitle: 'A Brief Discourse Taken out of the Writings of Zanchius', titles: ['Zanchius: The First Assertion', 'Zanchius: The Second Assertion'] }, { path: '3.1', title: "Bradford's Answer to Careless" }] }],
  },
  {
    id: 'perkins-lords-prayer', kind: 'tcp', title: "An Exposition of the Lord's Prayer", author: 'William Perkins', year: 1592, category: 'puritan',
    description: `Perkins's catechetical exposition of the Lord's Prayer, petition by petition: the meaning of each clause, the wants to be bewailed, the graces to be desired, and the uses. ${PERKINS_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A09410', tcp: ['A09410'], regularise: true, minChars: 1200,
    parts: [{ tcp: 'A09410', chapters: [{ path: '1.2', title: 'Dedication to Edward, Earl of Bedford' }, { path: '2.1', split: true, introTitle: "The Lord's Prayer", titles: Object.assign([], { 0: 'Our Father Which Art in Heaven: The Preface', 18: "Paul's Prayer for the Ephesians (Ephesians 3:14–21)", 19: "Paul's Prayer for the Philippians (Philippians 1:9–11)", 20: "Paul's Prayer for the Colossians (Colossians 1:9–12)" }) }] }],
  },
  {
    id: 'perkins-art-of-prophesying', kind: 'tcp', title: 'The Art of Prophesying', author: 'William Perkins', year: 1607, category: 'puritan',
    description: `Perkins's classic handbook on preaching (Latin 1592; this English translation 1607): the Word of God, its interpretation, the "rightly dividing" and application of the text, the memory and utterance of the sermon, and public prayer. Text of the 1607 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: 'https://github.com/textcreationpartnership/A09449', tcp: ['A09449'], regularise: true,
    parts: [{ tcp: 'A09449', chapters: [{ path: '1.2', title: 'Dedication to Sir William Armin' }, { path: '1.3', title: 'To the Faithful Ministers of the Gospel' }, { path: '1.4', title: 'The Analysis of the Whole Book' }, { path: '2.1', split: true }] }],
    subtitles: true, minChars: 200,
    fix: (b) => { const c1 = b.chapters.find((c) => c.title === 'Chapter I'); if (c1) c1.title = 'Chapter I. Of Prophesying'; const c10 = b.chapters.find((c) => c.title === 'Chapter X'); if (c10) c10.title = 'Chapter X. Of the Uttering of the Sermon'; },
  },
  {
    id: 'perkins-grain-of-mustard-seed', kind: 'tcp', title: 'A Grain of Mustard Seed', author: 'William Perkins', year: 1597, category: 'puritan',
    description: `"The least measure of grace that is or can be effectual to salvation": six short conclusions with expositions, written to comfort weak believers. Text of the 1611 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: 'https://github.com/textcreationpartnership/A09436', tcp: ['A09436'], regularise: true, minChars: 1500,
    parts: [{ tcp: 'A09436', chapters: [{ path: '1.2', title: 'Dedication to the Countess of Cumberland' }, { path: '2.1', split: true }] }],
  },
];

// ───────────── Richard Baxter (EEBO-TCP: first editions, spelling as printed) ─────────────
const TCP_NOTE = 'Text of the first edition (EEBO-TCP transcription), spelling as printed.';
const KNOW = ['The Text Explained: the Knowledge of God the Life of Grace', "Of the Knowledge of God's Being", "Of God's Unity and Indivisibility", "Of God's Immensity, Incomprehensibleness and Omnipresence", "Of God's Eternity", 'Of God as a Spirit: Simple, Invisible, Immortal, Immutable', "Of God's Almightiness", "Of God's Omniscience, or Infinite Wisdom", "Of God's Infinite Goodness and Love", 'Of God as First Cause, Creator and Preserver of All Things', 'Of God as Our Redeemer', 'Of God the Holy Ghost as Our Sanctifier and Comforter', 'Of God as the Absolute Owner and Lord of All', 'Of God as Our Sovereign Governor or King', 'Of God as Our Bountiful Benefactor and Loving Father', 'Of the Freedom of God', 'Of the Justice of God', "Of God's Holiness", "Of God's Veracity, Truth and Faithfulness", "Of God's Mercifulness, Patience and Long-suffering", "Of God's Dreadfulness", 'The Conclusion'];
const WALK = ['What It Is to Walk with God', 'A Lamentation of the Practical Atheism of the World', 'An Answer to Those Who Think God Does Us Good by Necessity of Nature', 'Practical Atheism Further Detected', 'God Regards Thoughts as Well as Deeds', 'The Benefits of Walking with God', 'Five Special Obligations on Believers to Walk with God'];
const SOLITUDE = ['The Context Opened: Christ Forsaken by His Disciples', 'Every Man to His Own: Selfishness, and the Loss of Friends', 'Yet Not Alone, Because the Father Is with Me', 'When Solitude Is Lawful, and When Not', 'The Benefits of Converse with God in Solitude', 'Directions for Conversing with God in Solitude', 'A Caution'];
const roman1 = (arr, prefix) => arr.map((t, i) => `${prefix}${roman(i + 1)}. ${t}`);
BOOKS.push(
  {
    id: 'baxter-dying-thoughts', kind: 'tcp', title: 'Dying Thoughts', author: 'Richard Baxter', year: 1683, category: 'puritan',
    description: `Baxter's meditations near the end of his life on Philippians 1:23, "to depart, and to be with Christ, which is far better" — written "for his own use", on the reasons for desiring heaven and the comforts of a believer's death. ${TCP_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A26921', tcp: ['A26921'], chunk: 45000,
    witness: ['bim_early-english-books-1641-1700_richard-baxters-dying-t_baxter-richard_1683', 'dyingthoughtsofr00baxt'],
    parts: [{ tcp: 'A26921', chapters: [
      { path: '1.3', title: 'The Preface to the Reader' }, { path: '1.5', title: 'The Exercise of Three Sorts of Love' }, { path: '1.6', title: 'The Introduction' },
      { path: '2.1', split: true, introTitle: 'Dying Thoughts upon Philippians 1:23', titles: ['I. To Depart and to Be with Christ Is Far Better', 'II. The Final Reasons', 'III. The Constitutive Reasons from the Intellective State', 'IV. The Constitutive Reasons from the State of My Will', 'V. The Constitutive Reasons from the Heavenly Life or Practice', 'The Concluding Application'] },
      { path: '2.2', split: true, introTitle: 'An Appendix', titles: ['Appendix I. The Differences between This World and That Which I Am Going To', 'Appendix II. The Reasons and Helps of My Belief and Hope', 'Appendix III. The Manifestation of His Kingdom in the Transfiguration'] },
      { path: '2.3', title: 'Short Meditations on Romans 5:1–5' },
    ] }],
  },
  {
    id: 'baxter-divine-life', kind: 'tcp', title: 'The Divine Life', author: 'Richard Baxter', year: 1664, category: 'puritan',
    description: `Three treatises: on the knowledge of God and the impression it should make on the soul, on walking with God (from Genesis 5:24), and on conversing with God in solitude (from John 16:32). ${TCP_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A26919', tcp: ['A26919'], chunk: 45000,
    witness: ['divine00baxt', 'divinelifeinthre00baxt'],
    parts: [{ tcp: 'A26919', chapters: [
      { path: '1.1.1.3', title: 'Dedication to Ann, Countess of Balcarres' }, { path: '1.1.1.4', title: 'To the Reader' },
      { path: '1.1.2.1', split: true, titles: roman1(KNOW, 'The Knowledge of God — ').map((t, i) => (i === 21 ? 'The Knowledge of God: The Conclusion' : t)) },
      { path: '1.2.2.1', split: true, titles: roman1(WALK, 'Walking with God — ') },
      { path: '1.3.2.1', split: true, introTitle: 'Converse with God in Solitude — The Text (John 16:32)', titles: SOLITUDE.map((t) => `Converse with God in Solitude — ${t}`) },
    ] }],
  },
  {
    id: 'baxter-directions-weak-christians', kind: 'tcp', title: 'Directions for Weak Distempered Christians', author: 'Richard Baxter', year: 1669, category: 'puritan',
    description: `Written for his former flock at Kidderminster: directions to young and weak believers to grow up to a confirmed state of grace, followed by the "characters" of a sound, confirmed Christian, a weak Christian, and a seeming Christian. ${TCP_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A26917', tcp: ['A26917'], chunk: 45000,
    witness: ['bim_early-english-books-1641-1700_directions-for-weak-dist_baxter-richard_1669'],
    parts: [{ tcp: 'A26917', chapters: [
      { path: '1.1.1.2', title: 'To the Church of Christ at Kidderminster' }, { path: '1.1.1.3', title: 'The Preface' },
      { path: '1.1.2.1', title: 'Part I. Directions to the Converted, for Their Establishment, Growth and Perseverance' },
      { path: '1.1.2.2', split: true, introTitle: 'Twenty Directions for Confirmation in a State of Grace', titles: Object.assign([], { 3: 'Direction IV. Grow Downwards in Humility', 20: 'The Conclusion of the Directions' }) },
      { path: '1.2.1.2', title: 'Part II. The Preface to the Second Part' }, { path: '1.2.1.4', title: 'To the Reader' },
      { path: '1.2.2.1.1', title: 'The Characters of a Sound, Confirmed Christian, a Weak Christian, and a Seeming Christian' },
    ] }],
    fix: (b) => { for (const c of b.chapters) c.title = c.title.replace(/^Direction ([IVXLC]+)\. (.*)$/, (m, n, t) => `Direction ${n}. ${t.split(/[;:]| or /)[0].replace(/[,.]$/, '')}`); },
  },
  {
    id: 'baxter-now-or-never', kind: 'tcp', title: 'Now or Never', author: 'Richard Baxter', year: 1662, category: 'puritan',
    description: `On Ecclesiastes 9:10, "Whatsoever thy hand findeth to do, do it with thy might": the holy, serious, diligent believer justified, encouraged and directed, and the opposers and neglecters of holiness convinced. ${TCP_NOTE}`,
    source: 'https://github.com/textcreationpartnership/A26967', tcp: ['A26967'], chunk: 40000,
    parts: [{ tcp: 'A26967', chapters: [{ path: '1.3', title: 'The Preface' }, { path: '2.1', title: 'Now or Never' }] }],
  },
  {
    id: 'baxter-self-denial', kind: 'tcp', title: 'A Treatise of Self-Denial', author: 'Richard Baxter', year: 1660, category: 'puritan',
    description: `Baxter's searching treatise on Luke 9:23, "If any man will come after me, let him deny himself": what selfishness is, how it prevails in every relation and interest, and how self must be denied. Text of the second edition, 1675 (EEBO-TCP), spelling as printed.`,
    source: 'https://github.com/textcreationpartnership/A27053', tcp: ['A27053'], chunk: 45000,
    witness: ['selfde00baxt'],
    parts: [{ tcp: 'A27053', chapters: [
      { path: '1.2', title: 'A Premonition Concerning This Second Edition' }, { path: '1.3', title: 'Dedication to Colonel James Berry' }, { path: '1.4', title: 'The Preface' },
      { path: '2.1', split: true }, { path: '3.1', title: 'A Dialogue of Self-Denial: Flesh and Spirit' },
    ] }],
  },
  {
    id: 'baxter-making-light-of-christ', kind: 'tcp', title: 'Making Light of Christ and Salvation', author: 'Richard Baxter', year: 1655, category: 'sermons',
    description: `Baxter's famous sermon on Matthew 22:5, "But they made light of it", preached at Kidderminster and in London: what it is to make light of Christ and salvation, why men do it, and the danger of it. Text of the 1691 edition (EEBO-TCP), spelling as printed.`,
    source: 'https://github.com/textcreationpartnership/A26952', tcp: ['A26952'], chunk: 40000,
    parts: [{ tcp: 'A26952', chapters: [{ path: '1.2', title: 'To the Reader' }, { path: '2.1', title: 'Making Light of Christ and Salvation' }] }],
  },
);

// ───────────── Thomas Boston ─────────────
// (The Evans-TCP transcription of the 1787 printing, N34404, has some 360 illegible words and
// passages, so the text is taken from a scan of the 1850s Presbyterian Board edition instead,
// checked against a scan of the 1811 edition and against that transcription.)
const FOURFOLD = [
  ['^STATE\\s+I\\.?$', 'State I. The State of Innocence, or Primitive Integrity'],
  ['^STATE\\s+(II|11|Il)\\.?$', 'State II. The State of Nature — Head I. The Sinfulness of Man’s Natural State'],
  ['^HEAD\\s+II\\.?$', 'State II, Head II. The Misery of Man’s Natural State'],
  ['^HEAD\\s+III\\.?$', 'State II, Head III. Man’s Utter Inability to Recover Himself'],
  ['^STATE\\s+(III|111|Ill|IIl)\\.?$', 'State III. The State of Grace — Head I. Regeneration'],
  ['^HEAD\\s+II\\.?$', 'State III, Head II. The Mystical Union between Christ and Believers'],
  ['^STATE\\s+(IV|lV)\\.?$', 'State IV. The Eternal State — Head I. Death'],
  ['^HEAD\\s+II\\.?$', 'State IV, Head II. The Difference between the Righteous and the Wicked in Their Death'],
  ['^HEAD\\s+III\\.?$', 'State IV, Head III. The Resurrection'],
  ['^HEAD\\s+(IV|lV)\\.?$', 'State IV, Head IV. The General Judgment'],
  ['^HEAD\\s+V\\.?$', 'State IV, Head V. The Kingdom of Heaven'],
  ['^HEAD\\s+VI\\.?$', 'State IV, Head VI. Hell'],
];
BOOKS.push({
  id: 'boston-fourfold-state', kind: 'ocr', title: 'Human Nature in Its Fourfold State', author: 'Thomas Boston', year: 1720, category: 'puritan',
  description: "Boston's classic of Scottish divinity: man in the state of innocence, the state of nature (entire depravity), the state of grace (regeneration and union with Christ), and the eternal state of heaven or hell. From a scan of the Presbyterian Board of Publication edition (Philadelphia), checked against a second printing.",
  source: 'https://archive.org/details/humannatureinits00bostuoft', ia: 'humannatureinits00bostuoft', chunk: 45000,
  witness: ['humannaturein00bost', 'tcp:N34404'],
  chapters: FOURFOLD.map(([re, title]) => ({ find: '', re, title })),
});

// ───────────── J. C. Ryle ─────────────
const chaps = (list) => list.map(([find, title, after]) => ({ find, title, after }));
const gutenbergFootnotes = (t) => t
  .replace(/\[\d+\]/g, '')
  .split(/\n\s*\n/).filter((p) => !/^\s*\d+:\s/.test(p) && !/^\s*(\*\s*){3,}$/.test(p)).join('\n\n');
BOOKS.push(
  {
    id: 'ryle-holiness', kind: 'ccel', title: 'Holiness', author: 'J. C. Ryle', year: 1879, category: 'theology',
    description: 'Ryle’s best-known book: twenty-one papers on the nature, hindrances, difficulties and roots of holiness — sin, sanctification, the fight, the cost, growth, assurance — with studies of Moses, Lot, Lot’s wife and the penitent thief (enlarged edition, 1883).',
    source: 'https://www.ccel.org/ccel/ryle/holiness.html', ccel: 'ryle/holiness', flags: ['--level', '2'], sigFirst: true,
  },
  {
    id: 'ryle-practical-religion', kind: 'text', title: 'Practical Religion', author: 'J. C. Ryle', year: 1878, category: 'devotional',
    description: 'Plain papers on the daily duties, experience, dangers and privileges of professing Christians: self-inquiry, prayer, Bible-reading, the Lord’s Supper, zeal, the world, sickness, heaven and eternity.',
    source: 'https://www.gutenberg.org/ebooks/38162', gut: ['practicalreligio38162gut', '38162-8.txt'], encoding: 'latin1', sigFirst: true,
    from: '^PREFACE$', to: '^Transcriber.s note:', prep: gutenbergFootnotes,
    chapters: chaps([['PREFACE', 'Preface'], ['SELF-INQUIRY', 'I. Self-Inquiry'], ['SELF-EXERTION', 'II. Self-Exertion'], ['REALITY', 'III. Reality'], ['PRAYER', 'IV. Prayer'], ['BIBLE-READING', 'V. Bible-Reading'], ['GOING TO THE TABLE', 'VI. Going to the Table'], ['CHARITY', 'VII. Charity'], ['ZEAL', 'VIII. Zeal'], ['FREEDOM', 'IX. Freedom'], ['HAPPINESS', 'X. Happiness'], ['FORMALITY', 'XI. Formality'], ['THE WORLD', 'XII. The World'], ['RICHES AND POVERTY', 'XIII. Riches and Poverty'], ['THE BEST FRIEND', 'XIV. The Best Friend'], ['SICKNESS', 'XV. Sickness'], ['THE FAMILY OF GOD', 'XVI. The Family of God'], ['OUR HOME', 'XVII. Our Home!'], ['HEIRS OF GOD', 'XVIII. Heirs of God'], ['THE GREAT GATHERING', 'XIX. The Great Gathering'], ['THE GREAT SEPARATION', 'XX. The Great Separation'], ['ETERNITY', 'XXI. Eternity!']]),
  },
);

const OCR_NOTE = 'From a scan of';
BOOKS.push(
  {
    id: 'ryle-knots-untied', kind: 'ocr', title: 'Knots Untied', author: 'J. C. Ryle', year: 1877, category: 'theology',
    description: `"Plain statements on disputed points in religion from the standpoint of an Evangelical Churchman": evangelical religion, private judgment, the Articles, baptism and regeneration, the Lord's Supper, the Church, the priest, confession, worship, the Sabbath and idolatry. ${OCR_NOTE} the 1885 edition.`,
    source: 'https://archive.org/details/knotsuntied00ryleuoft', ia: 'knotsuntied00ryleuoft', sigFirst: true,
    from: '^PREFACE', chapters: chaps([['PREFACE', 'Preface'], ['EVANGELICAL RELIGION', 'I. Evangelical Religion'], ['ONLY ONE WAY OF SALVATION', 'II. Only One Way of Salvation'], ['PRIVATE JUDGMENT', 'III. Private Judgment'], ['THE THIRTY-NINE ARTICLES', 'IV. The Thirty-nine Articles'], ['BAPTISM', 'V. Baptism'], ['REGENERATION', 'VI. Regeneration'], ['PRAYER-BOOK STATEMENTS ABOUT REGENERATION', 'VII. Prayer-book Statements about Regeneration'], ["THE LORD'S SUPPER", "VIII. The Lord's Supper"], ['THE REAL PRESENCE', 'IX. The Real Presence'], ['THE CHURCH', 'X. The Church'], ['THE PRIEST', 'XI. The Priest'], ['CONFESSION', 'XII. Confession'], ['WORSHIP', 'XIII. Worship'], ['THE SABBATH', 'XIV. The Sabbath'], ['PHARISEES AND SADDUCEES', 'XV. Pharisees and Sadducees'], ['DIVERS AND STRANGE DOCTRINES', 'XVI. Divers and Strange Doctrines'], ['THE FALLIBILITY OF MINISTERS', 'XVII. The Fallibility of Ministers'], ['APOSTOLIC FEARS', 'XVIII. Apostolic Fears'], ['IDOLATRY', 'XIX. Idolatry']]),
  },
  {
    // Not built: the only pre-1925 scan (1878) reads too poorly (about one error per hundred
    // words, garbled italics and numbering). Set skip to false to try it again with a better scan.
    skip: true,
    id: 'ryle-old-paths', kind: 'ocr', title: 'Old Paths', author: 'J. C. Ryle', year: 1877, category: 'theology',
    description: `"Plain statements on some of the weightier matters of Christianity": inspiration, the soul, sin, forgiveness, justification, the cross, the Holy Ghost, conversion, faith, repentance, election and perseverance. ${OCR_NOTE} the 1878 edition.`,
    source: 'https://archive.org/details/oldpathsbeingpla00ryle', ia: 'oldpathsbeingpla00ryle', sigFirst: true,
    from: '^PREFACE', chapters: chaps([['PREFACE', 'Preface'], ['INSPIRATION', 'I. Inspiration', '^OLD\\s+PATHS\\.?$'], ['OUR SOULS', 'II. Our Souls!'], ['FEW SAVED', 'III. Few Saved!'], ['OUR HOPE', 'IV. Our Hope!'], ['ALIVE OR DEAD', 'V. Alive or Dead?'], ['OUR SINS', 'VI. Our Sins!'], ['FORGIVENESS', 'VII. Forgiveness'], ['JUSTIFICATION', 'VIII. Justification'], ['THE CROSS OF CHRIST', 'IX. The Cross of Christ'], ['THE HOLY GHOST', 'X. The Holy Ghost'], ['HAVING THE SPIRIT', 'XI. Having the Spirit'], ['CONVERSION', 'XII. Conversion'], ['THE HEART', 'XIII. The Heart'], ["CHRIST'S INVITATION", "XIV. Christ's Invitation"], ['FAITH', 'XV. Faith'], ['REPENTANCE', 'XVI. Repentance'], ["CHRIST'S POWER TO SAVE", "XVII. Christ's Power to Save"], ['ELECTION', 'XVIII. Election'], ['PERSEVERANCE', 'XIX. Perseverance']]),
  },
);

// ───────────── Richard Baxter: A Christian Directory (Project Gutenberg, from the 1846 Practical Works) ─────────────
const directoryNotes = (t) => t
  .split(/\n\s*\n/)
  .filter((p) => !/^\s*\[(\d+|Sidenote:)/.test(p) && !/^\s*FOOTNOTES:\s*$/.test(p) && !/^\s*Transcriber.s Note/i.test(p))
  .join('\n\n')
  .replace(/\[\d+\]/g, '');
const romanList = (n, f) => Array.from({ length: n }, (_, i) => f(roman(i + 1), i));
const CD1 = ['Directions to Unconverted, Graceless Sinners, for the Attaining of True Saving Grace', 'Directions to Young Christians, or Beginners in Religion, for Their Establishment', 'The General Grand Directions for Walking with God in a Life of Faith and Holiness', 'Subordinate Directions against the Grand Heart Sins Contrary to Godliness', 'Further Subordinate Directions for the Next Great Duties of Religion', 'Directions for the Government of the Thoughts', 'Directions for the Government of the Passions', 'Directions for the Government of the Senses', 'Directions for the Government of the Tongue', 'Directions for the Government of the Body'];
const CD2 = ['Directions about Marriage; for Choice and Contract', 'Directions for the Right Choice of Servants and Masters', 'A Disputation Proving the Necessity of Family Worship and Holiness', 'General Directions for the Holy Government of Families', 'Special Motives to the Holy Governing of Families', 'Motives for a Holy and Careful Education of Children', 'The Mutual Duties of Husbands and Wives', 'The Special Duties of Husbands to Their Wives', 'The Special Duties of Wives to Husbands', 'The Duties of Parents for Their Children', 'The Special Duties of Children towards Their Parents', 'The Special Duties of Children and Youth towards God', 'The Duties of Servants to Their Masters', 'The Duties of Masters towards Their Servants', 'The Duties of Children and Fellow-servants to One Another', 'Directions for Holy Conference of Fellow-servants or Others', 'How Each Member of the Family Should Spend Every Ordinary Day', 'Directions for the Order of Holy Duties', 'Directions for Profitable Hearing the Word Preached', 'Directions for Profitable Reading the Holy Scriptures', 'Directions for Reading Other Books', 'Directions for the Right Teaching of Children and Servants', 'Directions for Prayer in General', "Brief Directions for Families about the Lord's Supper", 'Directions for Fearful, Troubled Christians', 'Directions for Declining or Backsliding Christians, and about Perseverance', 'Directions for the Poor', 'Directions for the Rich', 'Directions for the Aged and Weak', 'Directions for the Sick', 'Directions to the Friends of the Sick'];
BOOKS.push(
  {
    id: 'baxter-christian-directory-ethics', kind: 'text', title: 'A Christian Directory, Part I: Christian Ethics', author: 'Richard Baxter', year: 1673, category: 'puritan',
    description: "The first and most-read part of Baxter's vast \"sum of practical theology and cases of conscience\": directions to the unconverted and to young Christians, the twenty grand directions for walking with God, and the government of the thoughts, passions, senses, tongue and body. Text of the 1846 Practical Works; Baxter's footnotes and side-notes are omitted.",
    source: 'https://www.gutenberg.org/ebooks/41633', gut: ['achristiandirect41633gut', '41633-0.txt'], chunk: 45000,
    from: '^ADVERTISEMENT\\.$', to: '^Transcriber.s Notes:', prep: directoryNotes,
    chapters: [
      { find: 'ADVERTISEMENT', title: 'Advertisement to the Reader' },
      { find: 'THE INTRODUCTION', title: 'The Introduction' },
      ...[0, 1].map((i) => ({ find: '', re: `^CHAPTER ${roman(i + 1)}\\.?$`, title: `Chapter ${roman(i + 1)}. ${CD1[i]}` })),
      { find: '', re: '^CHAPTER III\\.?$', title: `Chapter III. ${CD1[2]}` },
      ...romanList(17, (r) => ({ find: '', re: `^_Grand Direct\\._ ${r}\\.`, lower: true, title: `Chapter III. Grand Direction ${r}` })),
      { find: 'APPENDIX', title: 'Chapter III. Appendix: The True Doctrine of Love to God, to Holiness, to Ourselves and to Others' },
      ...[3, 4, 5, 6, 7, 8, 9].map((i) => ({ find: '', re: `^CHAPTER ${roman(i + 1)}\\.?$`, title: `Chapter ${roman(i + 1)}. ${CD1[i]}` })),
    ],
  },
  {
    id: 'baxter-christian-directory-economics', kind: 'text', title: 'A Christian Directory, Part II: Christian Economics', author: 'Richard Baxter', year: 1673, category: 'puritan',
    description: "\"The Family Directory\": Baxter's directions for marriage, family worship, the duties of husbands, wives, parents, children, masters and servants, the Lord's Day, hearing and reading Scripture, prayer, the Lord's Supper, and for the troubled, the poor, the rich, the aged and the sick. Text of the 1846 Practical Works; footnotes omitted.",
    source: 'https://www.gutenberg.org/ebooks/43800', gut: ['achristiandirect43800gut', '43800-0.txt'], chunk: 45000,
    from: '^CHAPTER I\\.$', to: '^\\*\\*\\* END OF', prep: directoryNotes,
    chapters: CD2.map((t, i) => ({ find: '', re: `^CHAPTER ${roman(i + 1)}\\.?$`, title: `Chapter ${roman(i + 1)}. ${t}` })),
  },
);

/** A part that opens with its text's reference on a line of its own, then the text. */
function refThenText(c) {
  const [r, t] = c.blocks;
  if (typeof r === 'string' && typeof t === 'string' && /^\d?\s*[A-Z][a-z]+\.?\s+[ivxlc]+\.?\s*\d+\.?$/i.test(r) && t.length < 300) c.blocks.splice(0, 2, { t: 'sig', text: `${t} — ${r.replace(/\.$/, '')}` });
}
BOOKS.push(
  {
    id: 'boston-crook-in-the-lot', kind: 'ocr', title: 'The Crook in the Lot', author: 'Thomas Boston', year: 1737, category: 'puritan',
    description: "Boston's beloved treatment of affliction from Ecclesiastes 7:13, \"Consider the work of God: for who can make that straight, which he hath made crooked?\" — with his sermons on the humble spirit (Proverbs 16:19) and on humbling ourselves under God's mighty hand (1 Peter 5:6). From a scan of the 1862 New York edition, checked against an 1844 printing.",
    source: 'https://archive.org/details/crookinlotoradi00bostgoog', ia: 'crookinlotoradi00bostgoog', chunk: 40000,
    witness: ['christiantreasur00memeuoft'],
    from: '^CROOK IN THE LOT\\.?$', to: '^Digitized by|^\\s*THE END',
    chapters: [
      { find: 'CROOK IN THE LOT', title: 'Part I. The Crook in the Lot (Ecclesiastes 7:13)' },
      { find: '', re: '^Prov\\. xvi\\. 19\\.?$', lower: true, title: 'Part II. The Humble Spirit (Proverbs 16:19)' },
      { find: '', re: '^1 Peter v\\. 6', lower: true, title: 'Part III. Humbling Ourselves under the Mighty Hand of God (1 Peter 5:6)' },
    ],
    fix: (b) => { for (const c of b.chapters) refThenText(c); },
  },
  {
    id: 'boston-art-of-man-fishing', kind: 'ocr', title: 'A Soliloquy on the Art of Man-Fishing', author: 'Thomas Boston', year: 1699, category: 'puritan',
    description: 'Written by Boston as a young probationer in 1699 and published after his death: a searching meditation on Matthew 4:19, "Follow me, and I will make you fishers of men", on what it is for a minister to follow Christ and to catch souls. From a scan of the 1899 Paisley edition.',
    source: 'https://archive.org/details/soliloquyonartof00bost', ia: 'soliloquyonartof00bost', chunk: 30000,
    drop: '^(\\d+\\s+)?A\\s+Soliloquy\\s+on\\s+the\\.?$|^Art\\s+of\\s+Man-?\\s?Fishing\\.?\\s*\\d*$',
    chapters: [{ find: 'THE ART OF MAN-FISHING', title: 'A Soliloquy on the Art of Man-Fishing' }],
  },
);

const MEMOIR_PERIODS = ['From My Birth, till I Left the Grammar School (1676–1689)', 'From My Leaving the Grammar School, to My Laureation (1689–1694)', 'From My Laureation, to My Being Licensed to Preach the Gospel (1694–1697)', 'From My Being Licensed, till I Removed into the Bounds of the Presbytery of Stirling (1697–1698)', 'From My Removal into the Bounds of the Presbytery of Stirling, to My Return unto the Merse (1698–1699)', 'From My Return unto the Merse, to My Ordination at Simprin (1699)', 'From My Ordination, to My Marriage (1699–1700)', 'From My Marriage, till My Removal to Ettrick (1700–1707)', 'From My Removal to Ettrick, to the Oath of Abjuration Refused (1707–1712)', 'From the Oath of Abjuration Refused, till the Transportation to Closeburn Refused (1712–1717)', 'From the Transportation to Closeburn Refused, to the Notable Breach in My Health (1717–1724)', 'From the Notable Breach in My Health, to the Closing of This Account (1724–1731)'];
const PERIOD_RE = ['I', 'II', 'III', '(IV|I\\s*Y|lV)', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', '(XI|XL)', 'XII'];
BOOKS.push({
  id: 'boston-memoirs', kind: 'ocr', title: 'Memoirs of Thomas Boston', author: 'Thomas Boston', year: 1776, category: 'biography',
  description: "Boston's own account of his life, written for his children: his conversion, call to the ministry, years at Simprin and Ettrick, family sorrows, the Marrow controversy, and his inner life with God, in twelve periods (1676–1731). From a scan of the 1852 Aberdeen edition, checked against the 1899 edition.",
  source: 'https://archive.org/details/memoirsofthelife00bostuoft', ia: 'memoirsofthelife00bostuoft', chunk: 45000,
  witness: ['memoirsoflifetim00bostrich'],
  from: "^AUTHOR.S\\s+ADDRESS\\s+TO\\s+HIS\\s+CHILDREN", to: '^SUBSTANCE\\s+OF\\s+THE\\s+GOSPEL',
  chapters: [
    { find: "AUTHOR'S ADDRESS TO HIS CHILDREN", title: "The Author's Address to His Children" },
    ...MEMOIR_PERIODS.map((t, i) => ({ find: '', re: `^PERIOD\\s+${PERIOD_RE[i]}\\.?$`, title: `Period ${roman(i + 1)}. ${t}` })),
    { find: 'POSTSCRIPT', title: 'Postscript' },
  ],
});

const AUTOBIO = [
  ['Part One', [['BIRTH AND BOYHOOD', 'Birth and Boyhood'], ['THE RISING STORM', 'The Rising Storm'], ['FIRST KIDDERMINSTER MINISTRY', 'First Kidderminster Ministry'], ['SEPARATION', 'Separation'], ['WITH THE ARMY', 'With the Army'], ['RETROSPECT', 'Retrospect'], ['THE KIDDERMINSTER MINISTRY', 'The Kidderminster Ministry — Success and Opposition'], ['DEATH AND CHARACTER OF CROMWELL', 'Death and Character of Cromwell'], ['CONCERNING SOME OF HIS BOOKS', 'Concerning Some of His Books'], ["RICHARD BAXTER'S SELF-ANALYSIS AND LIFE-REVIEW", 'Self-Analysis and Life-Review'], ["RICHARD BAXTER'S SELF-ANALYSIS AND REVIEW", 'Self-Analysis and Review (continued)']]],
  ['Part Two', [['ENDEAVOURS AFTER CHRISTIAN CONCORD', 'Endeavours after Christian Concord'], ['LONDON', 'London'], ['PROPOSALS FOR CHURCH-GOVERNMENT', 'Proposals for Church-Government'], ['THE SAVOY CONFERENCE', 'The Savoy Conference'], ['THIS FATAL DAY', '“This Fatal Day”'], ['CONFORMISTS AND NONCONFORMISTS', 'Conformists and Nonconformists'], ['PERSECUTION', 'Persecution']]],
  ['Part Three', [['THE PLAGUE AND THE FIRE OF LONDON', 'The Plague and the Fire of London'], ['AT ACTON', 'At Acton'], ['RESIDENCE AT TOTTERIDGE', 'Residence at Totteridge'], ['A MERE CHRISTIAN', 'A Mere Christian'], ['SPIES AND INFORMERS', 'Spies and Informers'], ['AFFLICTIONS AND DISTRESSES', 'Afflictions and Distresses'], ['ANTI-POPERY EXCITEMENT', 'Anti-Popery Excitement']]],
];
BOOKS.push({
  id: 'baxter-autobiography', kind: 'ocr', title: 'The Autobiography of Richard Baxter', author: 'Richard Baxter', year: 1696, category: 'biography',
  description: "Baxter's own narrative of his life and times (Reliquiae Baxterianae, 1696) in J. M. Lloyd Thomas's abridgement of 1925: his youth, conversion, the Kidderminster ministry, the Civil War, the ejection of 1662 and the years of persecution, with his famous self-review and the story of his wife Margaret. From a scan of the 1925 Everyman edition; the editor's introduction and notes are omitted.",
  source: 'https://archive.org/details/autobiographyofr0000jmll', ia: 'autobiographyofr0000jmll', chunk: 45000,
  from: '^PART ONE', to: '^NOTES$', footnoteRe: '^\\s*[1-9]\\s+[A-Z]',
  chapters: [
    ...AUTOBIO.flatMap(([part, list]) => list.map(([find, t], i) => ({ find, mixed: true, title: `${part}, Chapter ${roman(i + 1)}. ${t}`, dropAbove: '^(CHA[PR]TER|PART\\s+(ONE|TWO|THREE))' }))),
    { find: "RICHARD BAXTER'S LOVE-STORY", title: "Appendix: Richard Baxter's Love-Story (from the Breviate of the Life of Margaret Baxter)", dropAbove: '^APPENDIX' },
  ],
});

BOOKS.push({
  id: 'ryle-light-from-old-times', kind: 'ocr', title: 'Light from Old Times', author: 'J. C. Ryle', year: 1890, category: 'biography',
  description: '“Protestant facts and men”: Ryle’s portraits of Wycliffe, the martyred Reformers Rogers, Hooper, Taylor, Latimer, Bradford and Ridley, and of Samuel Ward, Laud, Baxter and Gurnall, with his paper on why our Reformers were burned. From a scan of the 1902 edition, checked against an 1891 printing.',
  source: 'https://archive.org/details/lightfromoldtime00ryleuoft', ia: 'lightfromoldtime00ryleuoft', chunk: 45000,
  witness: ['bwb_T3-CBR-749'],
  chapters: chaps([['INTRODUCTION', 'Introduction for Our Own Days'], ['JOHN WYCLIF', 'John Wycliffe', '^LIGHT\\s+F[RE]+OM\\s+OLD\\s+TIMES\\.$'], ['WHY WERE OUR REFORMERS BURNED', 'Why Were Our Reformers Burned?'], ['JOHN ROGERS', 'John Rogers: Martyr'], ['JOHN HOOPER', 'John Hooper: Bishop and Martyr'], ['ROWLAND TAYLOR', 'Rowland Taylor: Martyr'], ['HUGH LATIMER', 'Hugh Latimer: Bishop and Martyr'], ['JOHN BRADFORD', 'John Bradford: Martyr'], ['NICHOLAS RIDLEY', 'Nicholas Ridley: Bishop and Martyr'], ['SAMUEL WARD', 'Samuel Ward'], ['ARCHBISHOP LAUD', 'Archbishop Laud'], ['RICHARD BAXTER', 'Richard Baxter'], ['WILLIAM GURNALL', 'William Gurnall'], ['JAMES II. AND THE SEVEN BISHOPS', 'James II and the Seven Bishops']]).map((c) => ({ ...c, ...({
    'John Bradford: Martyr': { re: '^JOHN\\s+B[RK]ADFO[RB]D:' },
    'Nicholas Ridley: Bishop and Martyr': { re: '^NICHOLAS\\s+\\S?IDLEY' },
    'Samuel Ward': { re: '^SAMUEL\\s+WARD,\\s+an\\s+eminent', lower: true },
    'Richard Baxter': { re: '^RICHARD\\s+BAXTER\\.$' },
    'William Gurnall': { re: '^WILLIAM\\s+GURNALL,\\s+Rector', lower: true },
    'James II and the Seven Bishops': { re: '^JAMES\\s+I[IT]\\.\\s+AND\\s+THE\\s+SEVEN' },
  })[c.title] })),
});

// ═════════════════════════════ Ryle's Expository Thoughts (commentary) ═════════════════════════════
// Matthew comes from CCEL's transcription of the 1860 Carter edition (one division per passage,
// titled "Matthew 5:1-12"), checked word by word against a scan of the 1857 Carter printing.
// Mark, Luke and John exist only as scans; they are built by build-ryle-gospels.py, which keys
// each section by aligning its printed passage with the KJV. The meta written here keeps them.
function buildRyleCommentary() {
  const outDir = OUT_DIR === LIB ? join(ROOT, 'content', 'commentaries', 'ryle') : join(OUT_DIR, 'commentaries', 'ryle');
  mkdirSync(outDir, { recursive: true });
  console.log('\nryle commentary');
  const tmp = join(RAW, 'work', 'ryle-matthew.book');
  mkdirSync(dirname(tmp), { recursive: true });
  execFileSync('node', [CCEL, ccelSrc('ryle/matthew'), '--id', 'ryle-matthew', '--level', '2', '--min-chars', '0', '--out', tmp], { stdio: ['ignore', 'ignore', 'inherit'] });
  const src = readJson(tmp);
  crossCorrect(src, ['expositorythough01ryle'], modernVocab(), 'cross-check (1857 scan)');
  const counts = kjv('MAT').chapters.map((c) => c.length);
  const entries = [];
  for (const c of src.chapters) {
    const m = /^Matthew (\d+):(\d+)\s*[-–]\s*(\d+)$/.exec(c.title.trim());
    if (!m) { console.warn(`  ! unkeyed division "${c.title}"`); continue; }
    const [ch, v1, v2] = [+m[1], +m[2], +m[3]];
    if (!counts[ch - 1] || v1 < 1 || v2 > counts[ch - 1] || v2 < v1) { console.warn(`  ! bad range ${c.title}`); continue; }
    entries.push({ chapter: ch, verse: v1, endVerse: v2, title: `Verses ${v1}–${v2}`, blocks: c.blocks.map((x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : x)).filter((x) => textOf(x)) });
  }
  entries.sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
  const others = ['MRK', 'LUK', 'JHN'].filter((b) => existsSync(join(outDir, `${b}.cmt`)));
  const old = existsSync(join(outDir, 'meta.json')) ? readJson(join(outDir, 'meta.json')) : {};
  const meta = {
    id: 'ryle', title: 'Expository Thoughts on the Gospels', shortTitle: 'J. C. Ryle', author: 'J. C. Ryle', year: 1856,
    description: others.length && old.description ? old.description : 'Ryle’s plain, practical expositions "for family and private use", passage by passage, drawing out a few searching lessons from each portion of the Gospel. Matthew (1856); text of the 1860 Carter edition.',
    source: 'https://www.ccel.org/ccel/ryle/matthew.html', license: 'public-domain', books: ['MAT', ...others],
  };
  writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  const cmt = { book: 'MAT', intro: [], entries };
  writeFileSync(join(outDir, 'MAT.cmt'), JSON.stringify(cmt) + '\n');
  console.log(`  → ${outDir}: MAT.cmt with ${entries.length} passages, ${(Buffer.byteLength(JSON.stringify(cmt)) / 1024).toFixed(0)} KB`);
}

// ═════════════════════════════ main ═════════════════════════════
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = buildTcp(spec);
  else if (spec.kind === 'ccel') book = buildCcel(spec);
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

const IS_MAIN = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const failed = [];
if (IS_MAIN && !NO_BOOKS) for (const spec of BOOKS) if ((!ONLY && !spec.skip) || ONLY?.includes(spec.id)) { try { buildOne(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.message}`); failed.push(spec.id); } }
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
if (IS_MAIN && DO_COMMENTARY) buildRyleCommentary();
