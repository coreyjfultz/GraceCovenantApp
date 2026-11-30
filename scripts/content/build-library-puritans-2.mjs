#!/usr/bin/env node
/**
 * build-library-puritans-2.mjs — Puritan practical and devotional works for the Library
 * (Gurnall, Charnock, Sibbes, Marshall, Guthrie, Mead, Bayly, Dent, Case, Steele, Lee, Gouge,
 * Brooks, Preston, Bolton, Manton, Swinnock, Watson, T. Gouge, Scudder, Alleine, Flavel,
 * Burroughs).
 *
 *   node scripts/content/build-library-puritans-2.mjs <rawDir> [--only id,id] [--out-dir dir]
 *        [--outline tcpId]
 *
 *   <rawDir>      where the downloaded sources are kept (default .cache/raw-books-4). Missing
 *                 files are downloaded there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --outline id  print the division tree of a TCP (XML) source and exit
 *
 * Sources:
 *   tcp    Text Creation Partnership (EEBO-TCP) TEI XML transcriptions of the original
 *          printings, released into the public domain (CC0). Converted with the TEI reader copied
 *          from build-library-ryle-boston-baxter-perkins.mjs: long s → s, abbreviation strokes
 *          expanded, u/v, i/j and vv regularised (vpon → upon, haue → have, iudge → judge,
 *          vvorld → world), letters the transcribers could not read restored from the text's
 *          own vocabulary when exactly one reading fits, otherwise shown as "[…]"; marginal
 *          notes dropped. Spelling otherwise stays as printed.
 *   ccel   CCEL ThML, converted with ccel-to-library.mjs.
 *   gurnall  CCEL's word-processor HTML transcription of Gurnall's The Christian in Complete
 *          Armour (1864 Blackie edition, "accurately reprinted from the author's own editions"),
 *          read by gurnallBook() below.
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
const OUTLINE = takeOpt('--outline');
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-4'));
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
const GAP_MORE = '◦'; // one or more letters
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
          const plus = /^(\d+)\+ letter/.exec(ext);
          // "1+ letters": one or more letters lost (usually at the edge of the page)
          s += n ? GAP_LETTER.repeat(+n[1]) : plus ? GAP_LETTER.repeat(+plus[1] - 1) + GAP_MORE : GAP_WORD;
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
  let t = s.normalize('NFD')
    .replace(/\s*\u0000\s*/g, '')
    .replace(/ſ/g, 's').replace(/Ʋ/g, 'U').replace(/ʋ/g, 'u').replace(/ꝰ/g, 'us').replace(/[†‖☞☜¶]/g, ' ')
    .replace(/([a-z])J(?=[a-z])/g, '$1i')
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
    const more = lower.includes('◦');
    if (!this.byPattern.has(key)) {
      const re = new RegExp('^' + lower.replace(/[^a-z•◦]/g, '').replace(/•/g, '[a-z]').replace(/◦/g, '[a-z]{1,5}') + '$');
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
    if (more) return /^[A-Z]{2}/.test(w) ? best.toUpperCase() : /^[A-Z]/.test(w) ? best[0].toUpperCase() + best.slice(1) : best;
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
    t = t.replace(/[A-Za-z•◦]*[•◦][A-Za-z•◦]*/g, (w) => {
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
      if (preBlocks.length) chapters.push(...splitAnchors({ title: ch.introTitle || ch.title || divTitle(div), blocks: preBlocks }, ch.anchors));
      if (ch.introOnly) continue;
      subs.forEach((s, i) => {
        if (DIV_SKIP.test(s.attrs.type || '')) return;
        const own = kids(s, 'head')[0];
        const body = { name: 'x', attrs: {}, children: s.children.filter((k) => k !== own) };
        chapters.push({ title: (ch.titles && ch.titles[i]) || divTitle(s) || `${ch.title || ''} ${i + 1}`.trim(), blocks: tcpBlocks(body, rep) });
      });
    } else {
      const own = kids(div, 'head')[0];
      const body = ch.keepHead ? div : { name: 'x', attrs: {}, children: div.children.filter((k) => k !== own) };
      chapters.push(...splitAnchors({ title: ch.title || divTitle(div), blocks: tcpBlocks(body, rep) }, ch.anchors));
    }
  }
  return chapters;
}
/**
 * Split one chapter at anchor paragraphs: anchors = [[regex, title], …], searched in order; the
 * chapter is cut before the first block (after the previous cut) whose text matches. A block that
 * is only the anchor's heading text (a short {t:'h'}) is dropped.
 */
function splitAnchors(chapter, anchors) {
  if (!anchors || !anchors.length) return [chapter];
  const out = [{ title: chapter.title, blocks: [] }];
  let k = 0;
  for (const x of chapter.blocks) {
    if (k < anchors.length && new RegExp(anchors[k][0], 'i').test(textOf(x))) {
      out.push({ title: typeof anchors[k][1] === 'function' ? anchors[k][1](textOf(x)) : anchors[k][1], blocks: [] });
      k++;
      if (typeof x === 'object' && x.t === 'h' && textOf(x).length < 120) continue;
    }
    out[out.length - 1].blocks.push(x);
  }
  if (k < anchors.length) throw new Error(`${chapter.title}: anchor ${k + 1} /${anchors[k][0]}/ not found`);
  return out.filter((c) => c.blocks.length);
}
function tcpVocabSource(file) {
  return cleanTcp(inline(findAll(parseXml(readFileSync(file, 'utf8')), 'text')[0]));
}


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
  s = s.replace(/^C(?:HA|A)P(?:TER)?\b\.?\s*/i, 'Chapter ').replace(/^DIRECT(?:ION)?\b\.?\s*/i, 'Direction ').replace(/^SECT(?:ION)?\b\.?\s*/i, 'Section ').replace(/^SERMON\b\.?\s*/i, 'Sermon ');
  if (isCaps(s.replace(/^(Chapter|Direction|Section|Sermon) /, ''))) s = titleCase(s);
  else s = s.replace(/\b[A-Z][A-Z'’]+(?:[ ,]+[A-Z][A-Z'’]+)+\b/g, (m) => (ROMAN_RE.test(m.replace(/\W/g, '')) ? m : titleCase(m)));
  if (s.length > 100) { const cut = s.slice(0, 95).search(/[;:,][^;:,]*$/); s = (cut > 40 ? s.slice(0, cut) : s.slice(0, 95).replace(/\s+\S*$/, '')) + '…'; }
  s = s.replace(/\.{2,}/g, '.').replace(/[.,;:]\s*$/, '').replace(/^(Chapter|Direction|Section|Sermon) (\d+|[IVXLC]+)\.?(?=\s|$)/, (m, a, n) => `${a} ${/^\d+$/.test(n) ? roman(+n) : n.replace(/IIII/, 'IV')}.`).replace(/\.$/, '');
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
  for (const c of book.chapters) for (const x of c.blocks) { const t = textOf(x); unread += (t.match(/[A-Za-z]*[•◦][A-Za-z•◦]*|‹◊›/g) || []).length; foreign += (t.match(/‹foreign›/g) || []).length; }
  return { unread, foreign };
}
/** Final clean-up of gap marks left after repair: illegible letters/words become "[…]"-free text */
function finishGaps(b) {
  mapBlocks(b, (x) => {
    const fix = (s) => s
      .replace(/\s*‹foreign›\s*/g, ' ')
      .replace(/[A-Za-z]*[•◦][A-Za-z•◦]*/g, '[…]')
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
  const norm = (s) => s.toLowerCase().replace(/ſ/g, 's').replace(/f/g, 's').replace(/[^a-z•◦‹◊›]+/g, ' ').trim();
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
  const GAP = /(?:[A-Za-z]*[•◦][A-Za-z•◦]*|‹◊›)(?:\s+(?:[A-Za-z]*[•◦][A-Za-z•◦]*|‹◊›))*/g;
  mapBlocks(book, (x) => {
    const t0 = textOf(x);
    if (!/[•◦]|‹◊›/.test(t0)) return x;
    const t = t0.replace(GAP, (gap, off, all) => {
      tried++;
      const left = norm(all.slice(Math.max(0, off - 80), off)).split(' ').filter(Boolean).slice(-2);
      const right = norm(all.slice(off + gap.length, off + gap.length + 60)).split(' ').filter(Boolean).slice(0, 2);
      if (left.length < 2 || right.length < 2 || /[•◦‹]/.test(left.join('') + right.join(''))) return gap;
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
      if (/^[•◦\s]+$/.test(gap) && !/◦/.test(gap) && (gapWords.length !== fWords.length || gapWords.some((g, i) => g.length !== fWords[i].length))) return gap;
      if (fWords.some((w, i) => w.length < 2 && gapWords[i] !== '•')) return gap;
      const gre = (g) => g.replace(/•/g, '.').replace(/◦/g, '.+');
      if (gapWords.length === fWords.length && !gapWords.every((g, i) => g === '‹◊›' || new RegExp('^' + gre(g) + '$', 'i').test(fWords[i].replace(/f/g, 's')) || new RegExp('^' + gre(g).replace(/[fs]/g, '[fs]') + '$', 'i').test(fWords[i]))) return gap;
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
    const subMax = spec.subtitles === true ? 90 : spec.subtitles;
    if (subMax && /^(Chapter|Direction|Section|Sermon|Argument|Doctrine|Case|Use) [IVXLC]+$/.test(c.title) && first && (typeof first === 'object' || spec.subtitlePara) && textOf(first).length < subMax) {
      c.title += '. ' + textOf(first).replace(/[.:]$/, '');
      c.title = tidyTcpTitle(c.title, rep);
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
    if (spec.dropArgument && /^Chapter /.test(c.title)) while (c.blocks[0] && typeof c.blocks[0] === 'object' && textOf(c.blocks[0]).length < 300) c.blocks.shift();
    if (spec.sigFirst && c.blocks[0]?.t === 'q') c.blocks[0] = { t: 'sig', text: c.blocks[0].text };
  }
  if (spec.fix) spec.fix(book, rep);
  if (spec.witness) {
    const files = spec.witness.flatMap((id) => { try { return [iaSrc(id)]; } catch { console.warn(`  ! witness ${id} not available`); return []; } });
    if (files.length) witnessFill(book, files, rep);
  }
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
const TCP_NOTE = 'Text of the first edition (EEBO-TCP transcription), spelling as printed.';
const TCP_REG = 'Text of the first edition (EEBO-TCP transcription), with u/v and i/j regularised; spelling otherwise as printed.';
const tcpSource = (id) => `https://github.com/textcreationpartnership/${id}`;
const BOOKS = [];

// ───────────── Stephen Charnock ─────────────
const CHARNOCK = ['The Existence of God', 'Practical Atheism', "God's Being a Spirit", 'Spiritual Worship', 'The Eternity of God', 'The Immutability of God', "God's Omnipresence", "God's Knowledge", 'The Wisdom of God', 'The Power of God', 'The Holiness of God', 'The Goodness of God', "God's Dominion", "God's Patience"];
const charnockPart = (from, to) => CHARNOCK.slice(from, to).map((t, i) => ({ path: `2.${from + i + 1}`, title: `Discourse ${roman(from + i + 1)}. ${t}` }));
BOOKS.push(
  {
    id: 'charnock-attributes-1', kind: 'tcp', title: 'The Existence and Attributes of God, Part 1', author: 'Stephen Charnock', year: 1682, category: 'puritan',
    description: `Charnock's great work on the being and perfections of God, Part 1: the existence of God, practical atheism, God as a Spirit, spiritual worship, and God's eternity, immutability, omnipresence, knowledge and wisdom (Discourses I–IX). ${TCP_NOTE}`,
    source: tcpSource('A32723'), tcp: ['A32723'], chunk: 45000,
    parts: [{ tcp: 'A32723', chapters: [{ path: '1.2', title: 'To the Reader' }, ...charnockPart(0, 9)] }],
  },
  {
    id: 'charnock-attributes-2', kind: 'tcp', title: 'The Existence and Attributes of God, Part 2', author: 'Stephen Charnock', year: 1682, category: 'puritan',
    description: `Charnock's great work on the being and perfections of God, Part 2: the power, holiness, goodness, dominion and patience of God (Discourses X–XIV). ${TCP_NOTE}`,
    source: tcpSource('A32723'), tcp: ['A32723'], chunk: 45000,
    parts: [{ tcp: 'A32723', chapters: charnockPart(9, 14) }],
  },
);

// ───────────── Richard Sibbes ─────────────
// Chapter titles of The Bruised Reed are A. B. Grosart's (Nichol's Works, 1862), placed at the
// matching paragraphs of the 1630 text; those of The Soul's Conflict are the 1635 table of contents.
const BRUISED = [
  [null, 'The Text Opened and Divided: What the Reed Is, and What the Bruising'],
  ['This bruising is requir', 'Those That Christ Hath to Do Withal Are Bruised'],
  ['The second point is, that Christ will not', 'Christ Will Not Break the Bruised Reed'],
  ['how shall we+ know whether we+ are such', 'Signs of One Truly Bruised; Means and Measure of Bruising, and Comfort to Such'],
  ['For the second branch', 'Grace Is Little at First'],
  ['not only little|not onely little', 'Grace Is Mingled with Corruption'],
  ['for the second observation', 'Christ Will Not Quench Small and Weak Beginnings'],
  ['Divines had need', 'Tenderness Required in Ministers toward Young Beginners'],
  ['in the censures of the church', 'Governors Should Be Tender of Weak Ones, and Also Private Christians'],
  ['to let us see whether we+ be', 'Rules to Try Whether We Be Such as Christ Will Not Quench'],
  ['^These things premised', 'Signs of Smoking Flax Which Christ Will Not Quench'],
  ['From the meditations? of these', 'Scruples Hindering Comfort Removed'],
  ['use of (in|en)couragement to dut', 'Set upon Duties Notwithstanding Weaknesses'],
  ['some.? little addit', 'The Case of Indisposition Resolved; Discouragements and Infirmities, and How to Recover Peace Lost'],
  ['Since Christ is thus comfortably', 'Satan Not to Be Believed, as He Representeth Christ unto Us'],
  ['take notice of .{0,8}sorts', 'Reproof of Such as Sin against This Merciful Disposition in Christ; of Quenching the Spirit'],
  ['come to the third part', "Of Christ's Judgment in Us, and His Victory, What It Is"],
  ['there are divers conclusions', 'The Spiritual Government of Christ Is Joined with Judgment and Wisdom'],
  ['wheresoever true wis', 'Where True Wisdom and Judgment Is, There Christ Sets Up His Government'],
  ['conclusion is, that this government is', "Christ's Government Is Victorious"],
  ['^For the second, that is,? directions', 'Means to Make Grace Victorious'],
  ['best way for nations', 'All Should Side with Christ'],
  ['bring it openly', "Christ's Government Shall Be Openly Victorious"],
  ['advanced by Christ alone', 'Christ Alone Advanceth This Government'],
  ['prevailing government shall not', 'Victory Not to Be Had without Fighting'],
  ['For conclusion and generall? application', 'Be Encouraged to Go On Cheerfully, with Confidence of Prevailing'],
];
const SOULS = ['General Observations upon the Text', 'Of Discouragements from Without', 'Of Discouragements from Within', 'Of Casting Down Ourselves, and Specially by Sorrow; Evils Thereof', 'Remedies of Casting Down: To Cite the Soul, and Press It to Give an Account', 'Other Observations of the Same Nature', 'Difference between Good Men and Others in Conflicts with Sin', 'Of Unfitting Dejection, and When It Is Excessive; and the Right Temper of the Soul Herein', "Of the Soul's Disquiets, God's Dealings, and Power to Contain Ourselves in Order", 'Means Not to Be Overcharged with Sorrow', 'Signs of Victory over Ourselves, and of a Subdued Spirit', "Of Original Righteousness, Natural Corruption, Satan's Joining with It, and Our Duty Thereupon", 'Of Imagination, the Sin of It, and Remedies for It', 'Of Help by Others; of True Comforters and Their Graces', 'Of Flying to God in Disquiets of Soul: Eight Observations out of the Text', 'Of Trust in God: Grounds of It, Specially His Providence', 'Of Graces to Be Exercised in Respect of Divine Providence', 'Other Grounds of Trusting in God, Namely the Promises; and Twelve Directions about the Same', 'Faith to Be Prized, and Other Things Undervalued', 'Of the Method of Trusting in God, and the Trial of That Trust', 'Of Quieting the Spirit in Troubles for Sin; and Objections Answered', 'Of Sorrow for Sin, and Hatred of Sin, When Right and Sufficient; Helps Thereto', "Other Spiritual Causes of the Soul's Trouble Discovered and Removed", 'Of Outward Troubles Disquieting the Spirit, and Comforts in Them', 'Of the Defects of Gifts Disquieting the Soul; as Also the Afflictions of the Church', 'Of Divine Reasons in a Believer; of His Minding to Praise God More than to Be Delivered', 'In Our Worst Condition We Have Cause to Praise God', "Divers Qualities of the Praise Due to God, with Helps Therein, and Notes of God's Hearing Our Prayers", "Of God's Manifold Salvation for His People", 'Of God, Our God, and of Particular Application', 'Means of Proving and Evidencing to Our Souls That God Is Our God', 'Of Improving Our Evidences for Comfort in Several Passages of Our Lives', 'Of Experience and Faith, and How to Wait on God Comfortably', 'Of Confirming This Trust in God: Seek It of God Himself; Conclusion and Soliloquy'];
BOOKS.push(
  {
    id: 'sibbes-bruised-reed', kind: 'tcp', title: 'The Bruised Reed', author: 'Richard Sibbes', year: 1630, category: 'puritan',
    description: `Sibbes's tender treatise on Matthew 12:20, "A bruised reed shall he not break, and smoking flax shall he not quench", written "for the good of weaker Christians". ${TCP_REG} Chapter titles from Grosart's 1862 edition.`,
    source: tcpSource('A12171'), tcp: ['A12171'], regularise: true, sigFirst: true, minChars: 400,
    parts: [{ tcp: 'A12171', chapters: [
      { path: '1.2', title: 'Dedication to Sir Horatio Vere' }, { path: '1.3', title: 'To the Christian Reader' },
      { path: '2.1', title: `Chapter I. ${BRUISED[0][1]}`, anchors: BRUISED.slice(1).map(([re, t], i) => [re, `Chapter ${roman(i + 2)}. ${t}`]) },
    ] }],
  },
  {
    id: 'sibbes-souls-conflict', kind: 'tcp', title: "The Soul's Conflict with Itself", author: 'Richard Sibbes', year: 1635, category: 'puritan',
    description: `Sibbes's treatise on Psalm 42:11, "Why art thou cast down, O my soul?" — on the inward disquiets of distressed spirits, with comfortable remedies, and the soul's victory over itself by faith. ${TCP_REG} Words illegible in the surviving copy are shown as […].`,
    source: tcpSource('A12198'), tcp: ['A12198'], regularise: true, sigFirst: true, dropArgument: true, chunk: 45000,
    witness: ['bim_early-english-books-1475-1640_the-soules-conflict-with_sibbes-richard_1635', 'bim_early-english-books-1475-1640_the-soules-conflict-with_sibbes-richard_1638', 'completeworksofr01sibbuoft', 'completeworksofr01sibb'],
    parts: [{ tcp: 'A12198', chapters: [
      { path: '1.3', title: 'To the Christian Reader' },
      { path: '2.1', split: true, introTitle: 'The Text', titles: SOULS.map((t, i) => `Chapter ${roman(i + 1)}. ${t}`) },
    ] }],
  },
  {
    id: 'sibbes-description-of-christ', kind: 'tcp', title: 'A Description of Christ', author: 'Richard Sibbes', year: 1639, category: 'puritan',
    description: `Three sermons on Matthew 12:18, "Behold my servant, whom I have chosen; my beloved, in whom my soul is well pleased: I will put my spirit upon him", on Christ's calling, qualification and gentle government. From Beams of Divine Light (1639), EEBO-TCP transcription, with u/v and i/j regularised.`,
    source: tcpSource('A12166'), tcp: ['A12166'], regularise: true, minChars: 2500,
    parts: [{ tcp: 'A12166', chapters: [
      { path: '2.1.2.1', split: true, introTitle: 'Behold My Servant: The Text Opened', titles: ['The Text', 'Behold', 'Why Christ Is Set Forth', 'My Servant', 'Whom I Have Chosen', 'My Beloved, in Whom My Soul Is Well Pleased', 'I Will Put My Spirit upon Him', 'How the Spirit Is Put upon Christ', 'And He Shall Shew Judgment to the Gentiles', 'He Shall Not Strive, nor Cry'] },
    ] }],
  },
);

// ───────────── Walter Marshall, William Guthrie, Matthew Mead ─────────────
const MEAD = ['Have Much Knowledge', 'Have Great and Eminent Gifts', 'Have a High Profession of Religion', 'Go Far in Opposing His Sin', 'Desire Grace', 'Tremble at the Word of God', 'Delight in the Word and Ordinances of God', 'Be a Member of the Church of Christ', 'Have Great Hopes of Heaven', 'Be under Great and Visible Changes', 'Be Very Zealous in the Matters of Religion', 'Be Much in Prayer', 'Suffer for Christ', 'Be Called of God, and Embrace the Call', 'Have the Spirit of God', 'Have Faith', 'Have a Love to the People of God', 'Obey the Commands of God', 'Be Sanctified'];
BOOKS.push(
  {
    id: 'marshall-gospel-mystery-of-sanctification', kind: 'tcp', title: 'The Gospel Mystery of Sanctification', author: 'Walter Marshall', year: 1692, category: 'puritan',
    description: `Marshall's classic on how holiness is attained — not by our own resolutions but by union with Christ through faith — set out in fourteen directions, with his sermon on justification. ${TCP_NOTE}`,
    source: tcpSource('A52074'), tcp: ['A52074'], chunk: 45000, subtitles: 600,
    fix: (b) => { for (const c of b.chapters) c.title = c.title.replace('Righteonsness', 'Righteousness').replace('meansappointed', 'means appointed').replace('holy. Endowments', 'holy Endowments'); },
    parts: [{ tcp: 'A52074', chapters: [
      { path: '1.2', title: 'The Preface' },
      { path: '2.1', split: true },
      { path: '3.3', title: 'The Doctrine of Justification Opened and Applied' },
    ] }],
  },
  {
    id: 'guthrie-christians-great-interest', kind: 'tcp', title: "The Christian's Great Interest", author: 'William Guthrie', year: 1658, category: 'puritan',
    description: `Guthrie's beloved Scottish treatise in two parts: the trial of a saving interest in Christ, and how to attain it — with the whole resumed in questions and answers. Text of the 1681 London edition (EEBO-TCP), spelling as printed.`,
    source: tcpSource('A42363'), tcp: ['A42363'], witness: ['bim_eighteenth-century_the-christians-great-in_guthrie-william_1751'],
    parts: [{ tcp: 'A42363', chapters: [
      { path: '1.2', title: 'The Stationer to the Reader, and an Epistle Commendatory' }, { path: '1.3', title: 'To the Reader' },
      { path: '2.1', title: 'Part I, Chapter I. Things Premised about the Trial of a Saving Interest in Christ', anchors: [
        ['^Having premised these things, it now followeth', 'Part I, Chapter II. The Preparatory Work of the Law'],
        ['^Object\\. Hypocrites and reprobates have great stirrings', 'Part I, Chapter III. How the Law-Work in the Elect Differs from That in Others'],
        ['^We come now to speak of some more clear', 'Part I, Chapter IV. The First Mark: Closing with Christ by Faith'],
        ['^The second great mark', 'Part I, Chapter V. The Second Mark: The New Creature'],
        ['^Object\\. I do not partake', 'Part I, Chapter VI. Of the Special Communications of the Spirit'],
      ] },
      { path: '2.2', title: 'Part II, Chapter I. How to Attain a Saving Interest in Christ: Things Premised', anchors: [
        ['^Having premised these things, I say', 'Part II, Chapter II. What It Is to Close with Christ, and That It Is the Necessary Duty of All'],
        ['^We come now to speak of the Third thing', 'Part II, Chapter III. What Is Required of Those Who Would Believe'],
        ['^The fourth thing we propose', 'Part II, Chapter IV. The Properties of True Believing'],
        ['^We come now to speak to the fifth', 'Part II, Chapter V. The Consequents of Believing: Union and Communion with Christ'],
        ['^Object\\. I am so base', 'Part II, Chapter VI. Objections against Closing with Christ Answered'],
        ['^Object\\. I suspect I am guilty', 'Part II, Chapter VII. Of the Sin against the Holy Ghost'],
        ['^Object\\. Although I be not excluded', 'Part II, Chapter VIII. Further Objections Answered'],
        ['^Before I speak directly to this express', 'Part II, Chapter IX. Of Express Covenanting with God'],
      ] },
      { path: '2.3', title: 'The Whole Treatise Resumed in a Few Questions and Answers' },
    ] }],
  },
  {
    id: 'mead-almost-christian', kind: 'tcp', title: 'The Almost Christian Discovered', author: 'Matthew Mead', year: 1662, category: 'puritan',
    description: `Mead's searching sermons on Acts 26:28, "Almost thou persuadest me to be a Christian": how far a man may go in religion and yet be but almost a Christian, why so many go no further, and how to be altogether a Christian. ${TCP_NOTE}`,
    source: tcpSource('A50480'), tcp: ['A50480'], chunk: 45000,
    parts: [{ tcp: 'A50480', chapters: [
      { path: '1.2', title: 'To the Congregation at Sepulchres' }, { path: '1.3', title: 'To the Reader' },
      { path: '2.1.1', title: 'Introduction: The Text Opened' },
      { path: '2.1.2', title: 'The Doctrine: Many Are Almost, and Yet but Almost Christians' },
      { path: '2.1.3', title: 'The Doctrine Proved from Scripture', anchors: [
        ['^1\\. How far may a man go', 'The First Question: How Far a Man May Go and Yet Be but Almost a Christian'],
        ...MEAD.map((t, i) => [`^${i + 1}\\. (To come yet nearer, )?A.?man may`, `${i + 1}. A Man May ${t}, and Yet Be but Almost a Christian`]),
      ] },
      { path: '2.1.4', title: 'The Second Question: Why Many Go So Far as to Be Almost Christians' },
      { path: '2.1.5', title: 'The Third Question: Whence It Is That Many Are but Almost Christians' },
      { path: '2.1.6', title: 'The Fourth Question: Why Many Go No Farther; with the Application' },
    ] }],
  },
);

// ───────────── William Gurnall (CCEL's word-processor HTML of the 1864 edition) ─────────────
const gurnallSrc = (f) => rawPath(`gurnall-ccel/${f}`, `https://ccel.org/ccel/g/gurnall/armour/files/${f}`);
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
/** Paragraphs of one HTML file: { center, text } (footnotes, Greek-font words and markup removed). */
function gurnallParas(file) {
  let s = new TextDecoder('windows-1252').decode(readFileSync(file));
  s = s.replace(/<head[\s\S]*?<\/head>/i, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[(?:if|endif)[^\]]*\]>/g, '')
    .replace(/<div[^>]*mso-element:\s*(foot|end)note-list[\s\S]*$/i, '')
    .replace(/<a[^>]*href="#_(ftn|edn)\d+"[^>]*>[\s\S]*?<\/a>/g, '')
    .replace(/<span[^>]*WP Greek[^>]*>[^<]*<\/span>/g, '');
  const out = [];
  for (const m of s.matchAll(/<(p|h\d)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const center = /align="?center|text-align:\s*center|tab-stops:\s*center/i.test(m[2]);
    const text = decodeEntities(m[3].replace(/<br[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' '))
      .replace(/[\u0080-\u009f­�µ]/g, '').replace(/\s+/g, ' ')
      // a few notes by the modern transcribers stand in the running text
      .replace(/\s*Niclaes gained many followers[\s\S]*?—\s*From Encyclop\S* Britannica\.\s*/, ' ')
      .replace(/Quoted from the Funk and Wagnalls online Encyclopedia\s*—\s*L\. B\. W\./, '')
      .replace(/From Webster.s\.\s*—\s*SDB/, '').replace(/Tallness; highth of stature\.\s*—\s*From Webster.s/, '')
      .replace(/^\[\d+\][\s\S]*$/, '') // a note paragraph
      .replace(/(?<=\S)\s?\[\d+\]/g, '').replace(/\[(The Greek word|the nominative case|with a choice)\]/g, '$1')
      // words the modern transcribers supplied in {braces} are not in the 1864 text — drop them
      .replace(/\s*\{[^{}]*\}/g, '')
      .replace(/\s+/g, ' ').trim();
    out.push({ center, text });
  }
  return out;
}
const G_MARK = /^(The Introduction|Part First|Part Second\.?$|Objection Answered|Direction \w+\.?$|DIRECTION [A-Z]+\.?$|Part Second\.\s*—\s*Direction|DIRECTION [IVX]+\.?\s*—|BRANCH|BRANCHES|(FIRST|SECOND|THIRD|FOURTH) BRANCH|Division \w+\.?\s*—|(FIRST|SECOND|THIRD|FOURTH|FIFTH) (OBSERVABLE|POINT|GIRDING|INQUIRY|KIND OF PEACE|DOCTRINE|OFFICE|GENERAL HEAD|PROPOSITION)|(First|Second) Argument|FAITH.S \w+ QUENCHING|Connection of the (Breastplate|Helmet))/;
function gurnallBook(files) {
  const chapters = [];
  let cur = null;
  const ctx = { dir: '', gen: '' };
  const quoteLike = (t) => /^["'‘“]/.test(t) || /\((Eph|Ephesians)\.? \d/.test(t) || /—\s*Eph(esians)?\.?,? (chap\. )?\d/.test(t);
  const latin = (t) => /\b(quœ|est|non|sunt|habeo|homines|nocte|serves|jugulent)\b/.test(t) && !/\b(the|and|of)\b/.test(t);
  const tc = (t) => titleCase(t.replace(/\.$/, ''));
  for (const f of files) {
    const ps = gurnallParas(gurnallSrc(f));
    // merge runs of centred paragraphs into one heading
    const items = [];
    for (const p of ps) {
      if (!p.text) { items.push(null); continue; }
      const prev = items[items.length - 1];
      const startsNew = /^[\[{'‘"“]/.test(p.text) || /\]$/.test(prev?.text || '') || G_MARK.test(p.text) || (prev && G_MARK.test(prev.text) && !/—\s*$/.test(prev.text));
      if (p.center && prev && prev.center && !startsNew) prev.text += ' ' + p.text;
      else items.push({ ...p });
    }
    for (const it of items) {
      if (!it) continue;
      const t = it.text.replace(/\s*\|\s*/g, ' ');
      if (!it.center) {
        if (!cur) continue; // title matter before the first heading
        cur.blocks.push(t);
        continue;
      }
      if (/^(A treatise of|The Christian In Complete Armour|Volume Two|The Whole Armour of God|End of Volume|The End Of)/i.test(t)) continue;
      if (G_MARK.test(t)) {
        // a marker heading starts a new chapter
        let m;
        if ((m = /^Direction (\w+)\.?$/i.exec(t)) && ORD[m[1].toLowerCase()]) { ctx.dir = roman(ORD[m[1].toLowerCase()]); ctx.gen = ''; }
        else if ((m = /Direction (\w+)\.?$/i.exec(t)) && ORD[m[1].toLowerCase()]) { ctx.dir = roman(ORD[m[1].toLowerCase()]); ctx.gen = ''; }
        else if ((m = /^DIRECTION ([IVX]+)\.?\s*—\s*(\w+) GENERAL PART/i.exec(t))) { ctx.dir = m[1]; ctx.gen = `${tc(m[2])} General Part`; }
        else if (/^Part First/.test(t)) { ctx.dir = ''; ctx.gen = 'Part First'; }
        else if (/^Part Second\.?$/.test(t)) { continue; }
        let label;
        if (/^Direction|^DIRECTION [A-Z]+\.?$|Part Second\.\s*—/i.test(t) && !/GENERAL PART/i.test(t)) label = `Direction ${ctx.dir}`;
        else if (/GENERAL PART/i.test(t)) label = `Direction ${ctx.dir}, ${ctx.gen}`;
        else if (/^Part First|^The Introduction/.test(t)) label = tc(t);
        else label = `${ctx.dir ? `Direction ${ctx.dir}` : 'Part First'}${ctx.gen && ctx.dir ? `, ${ctx.gen.replace(' General Part', ' Part')}` : ''}, ${tc(t.replace(/\s*—\s*.*$/, '').replace(/^Division (\w+)$/i, 'Division $1'))}`;
        const sub = /—\s*(.+)$/.exec(t);
        cur = { title: label, sub: sub && !/GENERAL PART/i.test(t) && !/^Part Second/.test(t) ? sub[1].replace(/\.$/, '') : '', blocks: [] };
        chapters.push(cur);
        continue;
      }
      if (!cur) continue;
      if (quoteLike(t) || latin(t)) { cur.blocks.push({ t: latin(t) ? 'v' : 'q', text: t }); continue; }
      const h = t.replace(/^[\[{]\s*/, '').replace(/\s*\]$/, '').replace(/\s*—\s*/g, '—');
      // the first descriptive heading of a chapter becomes part of its title
      if (!cur.sub && !cur.blocks.some((b) => typeof b === 'string') && !/^(USE|Use)\b|APPLICATION/i.test(h)) { cur.sub = h.replace(/\.$/, ''); continue; }
      cur.blocks.push({ t: 'h', text: /^[A-Z ’'.]+$/.test(h) ? tc(h) : h });
    }
  }
  for (const c of chapters) {
    if (c.sub) c.title += `: ${c.sub.charAt(0).toUpperCase()}${c.sub.slice(1)}`;
    c.title = smartQuotes(c.title.replace(/[\[\]{}]/g, '').replace(/,: (\w)/, (m, x) => ` ${x.toLowerCase()}`).replace(/\s+/g, ' ').replace(/[.:,]$/, ''));
    if (c.title.length > 110) c.title = c.title.slice(0, 105).replace(/\s+\S*$/, '') + '…';
    c.blocks = c.blocks.map((b) => (typeof b === 'string' ? smartQuotes(b) : { ...b, text: smartQuotes(b.text) }));
  }
  return mergeSmall(chapters.filter((c) => c.blocks.length), 1500);
}
function buildGurnall(spec) {
  const book = { ...spec, chapters: gurnallBook(spec.files) };
  if (spec.fix) spec.fix(book);
  return book;
}
BOOKS.push(
  {
    id: 'gurnall-complete-armour-1', kind: 'gurnall', title: 'The Christian in Complete Armour, Volume 1', author: 'William Gurnall', year: 1655, category: 'puritan',
    description: "Gurnall's vast and vivid treatise on the Christian's war against the devil from Ephesians 6:10–20, volume 1: the call to be strong in the Lord, the Christian's enemies and their wiles, and the girdle of truth, the breastplate of righteousness and the shoes of the gospel of peace. Text of the 1864 edition (\"accurately reprinted from the author's own editions\"), as transcribed for CCEL; footnotes omitted.",
    source: 'https://ccel.org/ccel/gurnall/armour', chunk: 50000,
    files: ['01a', '02a', '03a', '04a', '05a', '06a', '07a', '08a', '09a', '10a'].map((n) => `gurnal${n}.htm`),
  },
  {
    id: 'gurnall-complete-armour-2', kind: 'gurnall', title: 'The Christian in Complete Armour, Volume 2', author: 'William Gurnall', year: 1662, category: 'puritan',
    description: "Gurnall's treatise on the Christian's armour, volume 2: the shield of faith, the helmet of salvation, the sword of the Spirit, praying always with all prayer, and praying for the ministers of Christ. Text of the 1864 edition (\"accurately reprinted from the author's own editions\"), as transcribed for CCEL; footnotes omitted.",
    source: 'https://ccel.org/ccel/gurnall/armour', chunk: 50000,
    files: ['01b', '02b', '03b', '04b', '05b', '06b', '07b', '08b'].map((n) => `gurnal${n}.htm`),
  },
);

// ───────────── helpers for titles taken from the text ─────────────
/** "Case 3. How a Christian may …?" → "Case III. How a Christian may …" (cut at the first sentence, ≤ 100 chars). */
function sentenceTitle(prefix, strip) {
  return (t) => {
    let s = t.replace(strip, '').trim();
    const end = s.search(/[?.!;:](\s|$)/);
    if (end > 20) s = s.slice(0, end);
    if (s.length > 95) s = s.slice(0, 92).replace(/[\s,;:]+\S*$/, '') + '…';
    return `${prefix}${s.charAt(0).toUpperCase()}${s.slice(1)}`;
  };
}
const nth = (n) => ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'][n - 1];

// ───────────── John Flavel, Joseph Alleine, Jeremiah Burroughs ─────────────
const CASE_RE = (n) => `^(${n}\\. Ca[sf]e\\.?|Case ${n}\\.)`;
BOOKS.push(
  {
    id: 'flavel-keeping-the-heart', kind: 'tcp', title: 'A Saint Indeed, or Keeping the Heart', author: 'John Flavel', year: 1668, category: 'puritan',
    description: `Flavel's treatise on Proverbs 4:23, "Keep thy heart with all diligence": what keeping the heart is, why it is the great work of a Christian, and how to keep it in twelve special seasons of life, with the uses of the doctrine. ${TCP_NOTE}`,
    source: tcpSource('A39682'), tcp: ['A39682'], sigFirst: true,
    witness: ['saintindeedandto00flav', 'bim_eighteenth-century_a-saint-indeed-or-the-_flavel-john_1701'],
    parts: [{ tcp: 'A39682', chapters: [
      { path: '1.2', title: 'The Epistle Dedicatory' },
      { path: '2.1', split: true, introTitle: 'The Text Opened', titles: ['The First Use: Information', 'The Second Use: Exhortation', 'The Third Use: Direction', 'The Fourth Use: Consolation'], anchors: [
        ['^Doct\\. That the keeping', 'The Doctrine: What the Keeping of the Heart Is, and Why It Is the Great Work of a Christian'],
        ['^3\\. Next, according to the method', 'The Special Seasons Calling for Diligence in Keeping the Heart'],
        ...Array.from({ length: 12 }, (_, i) => [CASE_RE(i + 1), sentenceTitle(`Case ${roman(i + 1)}. `, /^(\d+\.\s*Ca[sf]e\.?|Case \d+\.)\s*(The third Case that comes next to be spoken to is this,\s*)?/)]),
      ] },
    ] }],
  },
  {
    id: 'flavel-mystery-of-providence', kind: 'tcp', title: 'The Mystery of Providence', author: 'John Flavel', year: 1678, category: 'puritan',
    description: `Flavel's "Divine Conduct" on Psalm 57:2, "God that performeth all things for me": the being and care of special providence proved, its performances for the saints from birth to death traced, and directions and motives for meditating on the providences of God. ${TCP_NOTE}`,
    source: tcpSource('A39659'), tcp: ['A39659'], sigFirst: true, chunk: 45000,
    fix: (b) => { for (const c of b.chapters) c.title = c.title.replace(/^(The )?(First|Second|Third|Fourth|Fifth) Case$/, (m, x, n) => `The Fifth Head: The ${n} Case of Conscience about Providence`); },
    witness: ['divineconductorm00flavuoft', 'bim_eighteenth-century_divine-conduct-or-the-_flavel-john_1791'],
    parts: [{ tcp: 'A39659', chapters: [
      { path: '1.2', title: 'Dedication to William, Earl of Bedford' }, { path: '1.3', title: 'To the Ingenuous Readers' },
      { path: '2.1', split: true, introOnly: true, introTitle: 'The Text Opened' },
      { path: '2.1.1', title: 'The First General Head: The Affairs of the Saints Are Conducted by Special Providence' },
      { path: '2.1.2', split: true, introTitle: 'The Second General Head: The Performances of Providence for the Saints', titles: ['The First Performance of Providence: Our Formation and Protection in the Womb', 'The Second Performance: The Time and Place of Our Birth', 'The Third Performance: The Stock and Family from Which We Descend', 'The Fourth Performance: The Means and Instruments of Our Conversion', 'The Fifth Performance', 'The Sixth Performance', 'The Seventh Performance', 'The Eighth Performance', 'The Ninth Performance', 'The Tenth Performance'] },
      { path: '2.1.3', title: 'The Third General Head: It Is the Duty of the Saints to Meditate on the Performances of Providence' },
      { path: '2.1.4', title: 'The Fourth General Head: How We Are to Reflect upon the Performances of Providence' },
      { path: '2.1.5', split: true, introTitle: 'The Fifth Head: Motives to the Duty', titles: Array.from({ length: 10 }, (_, i) => `The ${nth(i + 1)} Motive`) },
      { path: '2.2', title: 'Postscript' },
    ] }],
  },
  {
    id: 'alleine-alarm-to-the-unconverted', kind: 'tcp', title: 'An Alarm to the Unconverted', author: 'Joseph Alleine', year: 1672, category: 'puritan',
    description: `Alleine's earnest call to sinners to turn to God: what conversion is not and what it is, its necessity, the marks of the unconverted, the miseries of the unconverted, directions and motives to conversion. ${TCP_NOTE}`,
    source: tcpSource('A26682'), tcp: ['A26682'], subtitles: 300, regularise: true, chunk: 45000,
    witness: ['alarmtounconvert00allerich', 'bim_eighteenth-century_an-alarm-to-unconverted-_alleine-joseph_1703'],
    parts: [{ tcp: 'A26682', chapters: [
      { path: '1.2', title: 'To All the Ignorant, Carnal and Ungodly' }, { path: '1.3', title: 'To the Unconverted Reader' },
      { path: '2.1', title: 'The Introduction' },
      ...[2, 3, 4, 5, 6, 7, 8].map((n) => ({ path: `2.${n}` })),
      { path: '2.9', title: 'The Conclusion of the Whole' },
    ] }],
  },
);

// ───────────── Burroughs, Brooks, Swinnock, Steele, Thomas Gouge, Scudder, Case, Dent, Bayly ─────────────
BOOKS.push(
  {
    id: 'burroughs-rare-jewel-of-contentment', kind: 'tcp', title: 'The Rare Jewel of Christian Contentment', author: 'Jeremiah Burroughs', year: 1648, category: 'puritan',
    description: `Burroughs's sermons on Philippians 4:11, "I have learned, in whatsoever state I am, therewith to be content": what contentment is, the mystery of it, the lessons by which Christ teaches it, its excellence, the evils of murmuring and its excuses, and how to attain it. Text of the 1649 edition (EEBO-TCP), spelling as printed.`,
    source: tcpSource('A30598'), tcp: ['A30598'], sigFirst: true, chunk: 45000,
    witness: ['bim_early-english-books-1641-1700_the-rare-jewel-of-christ_burroughes-jeremiah_1655', 'rarejewelchrist00burrgoog'],
    parts: [{ tcp: 'A30598', chapters: [
      { path: '1.3', title: 'To the Reader' },
      { path: '2.1', split: true, introTitle: 'Sermon I', titles: Array.from({ length: 12 }, (_, i) => `Sermon ${roman(i + 2)}`) },
    ] }],
  },
  {
    id: 'brooks-privy-key-of-heaven', kind: 'tcp', title: 'The Privy Key of Heaven', author: 'Thomas Brooks', year: 1665, category: 'puritan',
    description: `Brooks on closet prayer, from Matthew 6:6: twenty arguments for secret prayer, with the resolution of questions and cases about it, written in the year of the Great Plague; with his long epistle on afflictions. ${TCP_NOTE}`,
    source: tcpSource('A29703'), tcp: ['A29703'], sigFirst: true, chunk: 45000,
    parts: [{ tcp: 'A29703', chapters: [
      { path: '1.2', title: 'The Epistle Dedicatory' }, { path: '1.3', title: 'To the Reader' },
      { path: '2.1', split: true, introTitle: 'The Text Opened: Closet Prayer a Duty', titles: Array.from({ length: 20 }, (_, i) => `Argument ${roman(i + 1)} for Closet Prayer`) },
    ] }],
  },
  {
    id: 'brooks-heaven-on-earth', kind: 'tcp', title: 'Heaven on Earth', author: 'Thomas Brooks', year: 1654, category: 'puritan',
    description: `Brooks's "serious discourse touching a well-grounded assurance": that believers may attain assurance, propositions about it, the hindrances to it, motives to seek it, the means of gaining it, the difference between true and false assurance, and how to keep or recover it. ${TCP_NOTE}`,
    source: tcpSource('A77608'), tcp: ['A77608'], chunk: 45000,
    parts: [{ tcp: 'A77608', chapters: [
      { path: '1.3', title: 'Dedication to the Generals of the Fleets' }, { path: '1.4', title: 'To All Saints' }, { path: '1.5', title: 'The Preface: Touching the Nature of Assurance' },
      { path: '2.1', split: true, titles: [
        'Chapter I. That Believers May in This Life Attain unto a Well-Grounded Assurance', 'Chapter II. Propositions concerning Assurance', 'Chapter III. Hindrances That Keep Souls from Assurance', 'Chapter IV. Motives to Be Restless till Assurance Is Obtained', 'Chapter V. The Ways and Means of Gaining a Well-Grounded Assurance', 'Chapter VI. The Difference between True and Counterfeit Assurance', 'Chapter VII. Answers to Special Questions about Assurance'] },
    ] }],
  },
  {
    id: 'brooks-cabinet-of-jewels', kind: 'tcp', title: 'A Cabinet of Choice Jewels', author: 'Thomas Brooks', year: 1669, category: 'puritan',
    description: `Brooks's "box of precious ointment" on what men are worth for eternity: eighteen maxims for clearing up one's interest in Christ, the evidences of saving grace, sound repentance, how far a hypocrite cannot go, and cases of conscience. ${TCP_NOTE}`,
    source: tcpSource('A29686'), tcp: ['A29686'], chunk: 45000,
    parts: [{ tcp: 'A29686', chapters: [
      { path: '1.2', title: 'Dedication to Sir John and Lady Mary Frederick' },
      { path: '2.1', split: true, titles: ["Chapter I. Eighteen Maxims for Clearing Up a Man's Interest in Christ", 'Chapter II. Evidences of True Saving Grace', 'Chapter III. Sound, Saving Repentance', 'Chapter IV. How Far an Hypocrite Cannot Go', 'Chapter V. Propositions for Owning and Improving the Least Measure of Grace'] },
    ] }],
  },
  {
    id: 'swinnock-fading-of-the-flesh', kind: 'tcp', title: 'The Fading of the Flesh and Flourishing of Faith', author: 'George Swinnock', year: 1662, category: 'puritan',
    description: `Swinnock's sermons on Psalm 73:26, "My flesh and my heart faileth: but God is the strength of my heart, and my portion for ever": man's mortality and preparation for death, and God as the comfort and portion of a Christian. ${TCP_NOTE}`,
    source: tcpSource('A62047'), tcp: ['A62047'], chunk: 45000,
    parts: [{ tcp: 'A62047', chapters: [
      { path: '1.3', title: 'Dedication to Mrs. Jane Swinnock' }, { path: '1.4', title: 'To the Mayor and People of Maidstone' },
      { path: '2.1', split: true },
    ] }],
  },
  {
    id: 'steele-religious-tradesman', kind: 'tcp', title: "The Tradesman's Calling", author: 'Richard Steele', year: 1684, category: 'puritan',
    description: `Steele's guide for Christians in business (later reprinted as The Religious Tradesman): the nature, necessity, choice and right entrance into a calling, and the prudence, diligence, justice, truth, contentedness and religiousness that should govern a trade. ${TCP_NOTE}`,
    source: tcpSource('A61398'), tcp: ['A61398'], chunk: 45000,
    parts: [{ tcp: 'A61398', chapters: [
      { path: '1.2', title: 'The Epistle to the Reader' },
      { path: '2.1.1' }, { path: '2.1.2' }, { path: '2.1.3' }, { path: '2.1.4' },
      { path: '2.1.5', split: true, introTitle: 'Chapter V. Of the Due Managing of a Trade or Calling', titles: ['Chapter V, Section 1. Of Prudence in a Trade', 'Chapter V, Section 2. Of Diligence in a Trade', 'Chapter V, Section 3. Of Justice in a Trade', 'Chapter V, Section 4. Of Truth or Veracity in a Trade', 'Chapter V, Section 5. Of Contentedness in a Trade', 'Chapter V, Section 6. Of Religiousness in a Trade'] },
      { path: '2.1.6' },
    ] }],
  },
  {
    id: 'steele-remedy-for-wandering-thoughts', kind: 'tcp', title: 'An Antidote against Distractions', author: 'Richard Steele', year: 1667, category: 'puritan',
    description: `Steele's treatise on 1 Corinthians 7:35, "that ye may attend upon the Lord without distraction" (later reprinted as A Remedy for Wandering Thoughts in the Worship of God): the kinds, causes, evil and cure of distractions in worship, with encouragements. ${TCP_NOTE}`,
    source: tcpSource('A61386'), tcp: ['A61386'], chunk: 45000, sigFirst: true,
    parts: [{ tcp: 'A61386', chapters: [
      { path: '1.2', title: 'To the Most Holy Trinity' }, { path: '1.3', title: 'To the Serious Reader' },
      ...Array.from({ length: 10 }, (_, i) => ({ path: `2.${i + 1}` })),
    ] }],
  },
  {
    id: 'gouge-riches-increased-by-giving', kind: 'tcp', title: 'The Surest and Safest Way of Thriving', author: 'Thomas Gouge', year: 1673, category: 'puritan',
    description: `Thomas Gouge's plea for generous giving to the poor (later reprinted as Riches Increased by Giving): that what is given to the poor is no loss to the giver, proved from Scripture, with the measure and manner of giving and a word of application. ${TCP_NOTE}`,
    source: tcpSource('A41657'), tcp: ['A41657'], chunk: 30000, sigFirst: true,
    parts: [{ tcp: 'A41657', chapters: [
      { path: '2.1', split: true, introTitle: 'The Surest and Safest Way of Thriving', titles: ['A Word of Application'] },
    ] }],
  },
  {
    id: 'scudder-christians-daily-walk', kind: 'tcp', title: "The Christian's Daily Walk", author: 'Henry Scudder', year: 1627, category: 'puritan',
    description: `Scudder's much-loved guide to walking with God "in holy security and peace": beginning, continuing and ending the day with God, fasting, the Sabbath, company, prosperity and adversity, uprightness, care, and the peace of God against presumption and false fears. Text of the 1631 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: tcpSource('A11818'), tcp: ['A11818'], regularise: true, chunk: 45000,
    witness: ['christiansdailyw00scud', 'christiansdaily00unkngoog', 'bim_early-english-books-1475-1640_the-christians-daily-wal_scudder-henry_1637'],
    parts: [{ tcp: 'A11818', chapters: [
      { path: '1.2', title: 'The Epistle to the Reader' },
      { path: '2.1', split: true },
    ] }],
  },
);

// ───────────── Case, Dent, Bayly, William Gouge, Preston, Manton, the Morning Exercises ─────────────
BOOKS.push(
  {
    id: 'case-treatise-of-afflictions', kind: 'tcp', title: 'Correction, Instruction: A Treatise of Afflictions', author: 'Thomas Case', year: 1652, category: 'puritan',
    description: `Written by Case while imprisoned in the Tower, on Psalm 94:12, "Blessed is the man whom thou chastenest, O Lord, and teachest him out of thy law": the rod and the word, the properties of divine teaching under affliction, and its blessedness. ${TCP_NOTE}`,
    source: tcpSource('A81235'), tcp: ['A81235'], sigFirst: true, chunk: 40000,
    parts: [{ tcp: 'A81235', chapters: [
      { path: '1.2', title: 'To My Reverend Friend, Mr. Thomas Case' }, { path: '1.3', title: 'To the Reader' },
      { path: '2.1', split: true, introTitle: 'The Rod and the Word: The Text Opened', titles: ['The Nature or Properties of Divine Teaching', 'The Sixfold Property of Divine Teaching', 'A Twofold Caution from This Doctrine', 'Considerations for the Afflicted', 'Glorify God: The Application'] },
    ] }],
  },
  {
    id: 'case-mount-pisgah', kind: 'tcp', title: 'Mount Pisgah, or A Prospect of Heaven', author: 'Thomas Case', year: 1670, category: 'puritan',
    description: `Case's "words of comfort over the death of our gracious relations", an exposition of 1 Thessalonians 4:13–18 in three parts: the sleep of the saints in Jesus, the resurrection and the coming of Christ, and the saints' being ever with the Lord. ${TCP_NOTE}`,
    source: tcpSource('A35583'), tcp: ['A35583'], chunk: 45000,
    parts: [{ tcp: 'A35583', chapters: [
      { path: '1.2', title: 'Dedication to Sir Robert Booth' }, { path: '1.3', title: 'To William and Elizabeth Hawes' }, { path: '1.4', title: 'To the Reverend Author' }, { path: '1.5', title: 'To the Reader' },
      { path: '2.1', title: 'Part I. Words of Comfort over the Death of Our Gracious Relations' },
      { path: '2.2', title: 'Part II. Consolatory Arguments: The Resurrection and the Coming of Christ' },
      { path: '2.3', title: 'Part III. Ever with the Lord' },
    ] }],
  },
  {
    id: 'dent-plain-mans-pathway', kind: 'tcp', title: "The Plain Man's Pathway to Heaven", author: 'Arthur Dent', year: 1601, category: 'puritan',
    description: `Dent's hugely popular dialogue between Theologus the divine, Philagathus the honest man, Asunetus the ignorant man and Antilegon the caviller — on man's misery, the marks of the children of God and of the reprobate, and the way to salvation — with prayers for families. Text of the 1607 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: tcpSource('A20202'), tcp: ['A20202'], regularise: true, chunk: 40000,
    parts: [{ tcp: 'A20202', chapters: [
      { path: '1.3', title: 'Dedication to Sir Julius Caesar' }, { path: '1.4', title: 'The Epistle to the Reader' }, { path: '1.2', title: 'The Contents of This Dialogue' },
      { path: '2.1', title: "The Plain Man's Pathway to Heaven" },
      { path: '3.2', title: 'A Morning Prayer for Private Families' }, { path: '3.3', title: 'An Evening Prayer for Private Families' }, { path: '3.4', title: 'A Prayer to Be Used at Any Time, by One Alone Privately' },
    ] }],
  },
  {
    id: 'bayly-practice-of-piety', kind: 'tcp', title: 'The Practice of Piety', author: 'Lewis Bayly', year: 1613, category: 'devotional',
    description: `Bayly's devotional manual, the most widely read in the 17th century: the knowledge of God, man's misery and the Christian's blessedness, hindrances to piety, private and family devotion morning and evening, the Lord's Day, the Lord's Supper, sickness and dying — with many prayers. Text of the 1613 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: tcpSource('A05817'), tcp: ['A05817'], regularise: true, chunk: 45000, minChars: 1500,
    fix: (b) => { for (const c of b.chapters) c.title = c.title.replace(/^The Practise of Pietie$/, 'The Sum of the Practice of Piety').replace(' rhe ', ' the '); },
    parts: [{ tcp: 'A05817', chapters: [
      { path: '1.1', title: 'Dedication to Charles, Prince of Wales' }, { path: '1.3', title: 'To the Devout Reader' },
      { path: '2.1', split: true, titles: Object.assign([], { 0: 'A Plain Description of the Essence and Attributes of God', 6: 'Prayer in the Morning', 25: 'Meditations in Sickness' }) },
    ] }],
  },
  {
    id: 'gouge-domestical-duties', kind: 'tcp', title: 'Of Domestical Duties', author: 'William Gouge', year: 1622, category: 'puritan',
    description: `Gouge's eight treatises on the Christian household, from Ephesians 5:21–6:9: the duties of husbands and wives, children and parents, servants and masters, preached at Blackfriars. Text of the first edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: tcpSource('A68107'), tcp: ['A68107'], regularise: true, chunk: 40000,
    parts: [{ tcp: 'A68107', chapters: [
      { path: '1.2', title: 'To My Beloved Parishioners of Blackfriars' },
      { path: '2.1', title: 'Treatise I. An Exposition of Ephesians 5:21–6:9' },
      { path: '2.2', title: 'Treatise II, Part I. Of Husband and Wife' },
      { path: '2.3', title: 'Treatise II, Part II. Of Common-Mutual Duties betwixt Man and Wife' },
      { path: '2.4', title: "Treatise III. Of Wives' Particular Duties" },
      { path: '2.5', title: "Treatise IV. Husbands' Particular Duties" },
      { path: '2.6', title: 'Treatise V. Duties of Children' },
      { path: '2.7', title: 'Treatise VI. The Duties of Parents' },
      { path: '2.8', title: 'Treatise VII. Duties of Servants' },
      { path: '2.9', title: 'Treatise VIII. Duties of Masters' },
    ] }],
  },
  {
    id: 'manton-jude', kind: 'tcp', title: 'An Exposition of the Epistle of Jude', author: 'Thomas Manton', year: 1658, category: 'puritan',
    description: `Manton's practical commentary on Jude, verse by verse, delivered for the most part in weekly lectures at Stoke Newington: on contending for the faith, apostasy and false teachers, and keeping ourselves in the love of God. ${TCP_NOTE}`,
    source: tcpSource('A89503'), tcp: ['A89503'], chunk: 45000,
    parts: [{ tcp: 'A89503', chapters: [
      { path: '1.2', title: 'Dedication to Lady Letitia Popham' }, { path: '1.3', title: 'The Epistle to the Reader' },
      { path: '2.1', split: true, titles: [...Array.from({ length: 21 }, (_, i) => `Verse ${i + 1}`), 'Verses 22–23', 'Verse 24', 'Verse 25'] },
    ] }],
  },
  {
    id: 'watson-reading-the-scriptures', kind: 'tcp', title: 'How We May Read the Scriptures with Most Spiritual Profit', author: 'Thomas Watson', year: 1676, category: 'puritan',
    description: `Watson's sermon from the Morning Exercise at Cripplegate on Deuteronomy 17:19, "he shall read therein all the days of his life", with directions for reading the Bible profitably and marks of profiting by it. From A Supplement to the Morning-Exercise at Cripplegate (1676), EEBO-TCP transcription, spelling as printed.`,
    source: tcpSource('A25478'), tcp: ['A25478'], minChars: 1000,
    parts: [{ tcp: 'A25478', chapters: [{ path: '2.8', title: 'How We May Read the Scriptures with Most Spiritual Profit' }] }],
  },
  {
    id: 'lee-secret-prayer', kind: 'tcp', title: 'Secret Prayer Successfully Managed', author: 'Samuel Lee', year: 1676, category: 'puritan',
    description: `Samuel Lee's Morning Exercise sermon on Matthew 6:6, "How to manage secret prayer, that it may be prevalent with God to the comfort and satisfaction of the soul". From A Supplement to the Morning-Exercise at Cripplegate (1676), EEBO-TCP transcription, spelling as printed.`,
    source: tcpSource('A25478'), tcp: ['A25478'], chunk: 30000,
    parts: [{ tcp: 'A25478', chapters: [{ path: '2.14', title: 'Secret Prayer Successfully Managed' }] }],
  },
  {
    id: 'preston-golden-sceptre', kind: 'tcp', title: 'The Golden Sceptre Held Forth to the Humble', author: 'John Preston', year: 1638, category: 'puritan',
    description: `Preston's sermons on 2 Chronicles 7:14, "If my people … shall humble themselves, and pray": God's mercy to his afflicted people, humiliation, prayer, seeking God's face and turning from sin, with a digression on fasting. Text of the 1638 edition (EEBO-TCP), with u/v and i/j regularised.`,
    source: tcpSource('A09970'), tcp: ['A09970'], regularise: true, chunk: 45000, sigFirst: true,
    parts: [{ tcp: 'A09970', chapters: [
      { path: '1.3', title: 'Dedication to Richard Knightley' },
      { path: '2.1', split: true, titles: ['Doctrine I. God Will Hear in Heaven: The Text Opened', "Doctrine II. In Sharpest Afflictions God's Compassions to His People Are Great", "Doctrine III. The Lord's Name Is Called upon His People", 'Doctrine IV. Without Humiliation No Interest in the Promises', 'Doctrine V. The Lord Will Be Merciful unto the Humble', "Doctrine VI. Except a Man Seek God's Face, All His Labour Is Lost", 'Doctrine VII. Except a Man Turn from His Evil Ways, He Has No Interest in the Promises', 'Doctrine VIII. It Is a Very Difficult Thing to Turn from a Man\'s Evil Ways', 'Doctrine IX. Whatever a Man\'s Sins Are, If He Be Humbled and Forsake Them, They Shall Be Forgiven', 'Doctrine X. All Calamities Proceed from Sin', 'Doctrine XI. If the Calamity Be Removed and the Sin Not Healed, It Is in Judgment', 'Doctrine XII. Take Away the Sin, and the Cross Will Be Taken Away'] },
    ] }],
  },
);

// ═════════════════════════════ main ═════════════════════════════
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = buildTcp(spec);
  else if (spec.kind === 'ccel') book = buildCcel(spec);
  else if (spec.kind === 'gurnall') book = buildGurnall(spec);
  else throw new Error(`unknown kind ${spec.kind}`);
  if (spec.chunk) book.chapters = chunkLong(book.chapters, spec.chunk);
  // stray marks of marginal notes ("*") left in the running text
  mapBlocks(book, (x) => { const t = textOf(x).replace(/(^|\s)\*+(?=\s|$)/g, '$1').replace(/\s{2,}/g, ' ').trim(); return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null; });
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
if (IS_MAIN) for (const spec of BOOKS) if ((!ONLY && !spec.skip) || ONLY?.includes(spec.id)) { try { buildOne(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); } }
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
