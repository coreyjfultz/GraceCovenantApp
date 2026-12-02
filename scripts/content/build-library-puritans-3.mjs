#!/usr/bin/env node
/**
 * build-library-puritans-3.mjs — 25 more Puritan books for the Library, all from EEBO-TCP
 * (Goodwin, Brooks, Sibbes, Flavel, Burroughs, Bridge, Watson, Shepard, Venning, Vincent,
 * James Janeway, Spurstowe, Wilcox, Richard and Joseph Alleine, Traill, Love). The converter is
 * copied from build-library-puritans-2.mjs (which exports nothing), with additions marked below.
 *
 *   node scripts/content/build-library-puritans-3.mjs <rawDir> [--only id,id] [--out-dir dir]
 *   node scripts/content/build-library-puritans-3.mjs <rawDir> --outline <tcpId> [--peek path [--heads [--short] [--range a-b]]]
 *
 *   <rawDir>      where the downloaded sources are kept: tcp/<id>.xml, ia/<id>.txt (archive.org
 *                 OCR used as witnesses), ccel/<work>.xml. Missing files are downloaded there first.
 *                 Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --outline id  print the division tree of a TCP (XML) source and exit; with --peek, the
 *                 opening blocks of each division, or with --heads its headings (--short: and short
 *                 paragraphs; --range a-b: those blocks in full)
 *
 * Text: Text Creation Partnership (EEBO-TCP, and Evans-TCP for Wilcox) TEI transcriptions of
 * the original printings, public domain (CC0): long s → s, abbreviation strokes expanded, u/v,
 * i/j and vv regularised, the pronoun printed "J" read as I, "THe"-style drop capitals mended;
 * letters the transcribers could not read restored from the text's own vocabulary when exactly
 * one reading fits, or from a witness (another TCP copy, or the OCR of a later public-domain
 * edition: Nichol's Goodwin, Brooks and Sibbes, the 1845 Bridge, the 1810 Traill, ...) when the
 * surrounding words agree exactly; otherwise shown as "[…]". Greek and Hebrew, which the TCP does
 * not transcribe, are shown as "[Greek]" / "[Hebrew]". Marginal notes, printers' advertisements,
 * errata, tables and indexes are dropped. Spelling otherwise stays as printed.
 *
 * Additions over puritans-2: argTitles (a chapter headed only "Chapter IV" takes the first clause
 * of its printed argument as its subject; the full argument stays as an indented summary),
 * textTitles (a sermon is named by the opening words of its text), prefix (for chapter numbers that
 * restart in each part), text following a sub-division kept with it when splitting, witnesses
 * from "tcp:<id>" and "ccel:<work>".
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
const PEEK = takeOpt('--peek');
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
// The transcriptions occasionally have "f" for a long s in common words ("for their fin").
const LONG_S = { fin: 'sin', fins: 'sins', finful: 'sinful', finner: 'sinner', finners: 'sinners', felf: 'self', Fin: 'Sin' };
const fixLongS = (t) => t.replace(/\b(fin|fins|finful|finner|finners|felf|Fin)\b/g, (w) => LONG_S[w]);
function writeBook(book) {
  mapBlocks(book, (x) => (typeof x === 'string' ? fixLongS(x) : { ...x, text: fixLongS(x.text) }));
  for (const c of book.chapters) c.title = fixLongS(c.title);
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
    if (ROMAN_RE.test(core.toUpperCase()) && core.length <= 9 && /^[ivxlc]+$/.test(core) && !['civil', 'lid', 'mix', 'dim', 'mild', 'ill', 'lc', 'li', 'mi', 'di'].includes(core) || (core === 'i' && /\./.test(w))) return w.toUpperCase();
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
      case 'label': if (c.attrs.type === 'milestone') break; s += ' ' + inline(c, opts) + ' '; break; // marginal milestones ("Use 3")
      case 'hi': { const t = inline(c, opts); if (/sup/.test(c.attrs.rend || '') && /^\s*[\d*†]{1,2}\s*$/.test(t)) break; s += t; break; } // a superscript note mark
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
    // the pronoun printed as "J" (an italic capital I): "J will heale"
    if (this.regularise) t = t.replace(/(^|[\s(“‘"'—])J(?=\s+[a-z]|[’']|\s*[,;:])/g, '$1I');
    // V for U inside words set in capitals: RETVRNE → RETURNE, HONOVRED → HONOURED
    if (this.regularise) t = t.replace(/\b[A-Z]{3,}\b/g, (w) => (ROMAN_RE.test(w) ? w : w.replace(/(?<=[A-Z])V(?=[BCDFGHJKLMNPQRSTXZ])/g, 'U')));
    // VV → W in capitals (VVHO), and a lone "&" stays
    if (this.regularise) t = t.replace(/VV/g, 'W').replace(/\bV(?=[^aeiouyAEIOUY\W\d])/g, 'U');
    // printers' "vv" for w (Baxter's 1660s–80s printings use it too): vvith → with, VVorld → World
    t = t.replace(/VV/g, 'W').replace(/Vv/g, 'W').replace(/vv/g, 'w');
    // a drop capital and the next letter both in capitals: "THe" → "The", "OUr" → "Our"
    t = t.replace(/\b([A-Z])([A-Z])([a-z]+)\b/g, (m, a, b, c) => (this.modern?.has((a + b + c).toLowerCase()) || this.vocab.has((a + b + c).toLowerCase()) ? a + b.toLowerCase() + c : m));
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
      const after = new Map(); // text that follows a child division (before the next) belongs to it
      for (const k of div.children) {
        if (typeof k === 'object' && k.name === 'div') subs.push(k);
        else if (!subs.length && !(typeof k === 'object' && k.name === 'head')) pre.children.push(k);
        else if (subs.length && !(typeof k === 'string' && !k.trim())) { const last = subs[subs.length - 1]; (after.get(last) || after.set(last, []).get(last)).push(k); }
      }
      const preBlocks = tcpBlocks(pre, rep);
      if (preBlocks.length) chapters.push(...splitAnchors({ title: ch.introTitle || ch.title || divTitle(div), blocks: preBlocks }, ch.anchors).map((c) => ({ ...c, noArg: true })));
      if (ch.introOnly) continue;
      subs.forEach((s, i) => {
        if (DIV_SKIP.test(s.attrs.type || '')) return;
        const own = kids(s, 'head')[0];
        const body = { name: 'x', attrs: {}, children: [...s.children.filter((k) => k !== own), ...(after.get(s) || [])] };
        chapters.push({ title: (ch.titles && ch.titles[i]) || divTitle(s) || `${ch.title || ''} ${i + 1}`.trim(), prefix: ch.titles?.[i] ? '' : ch.prefix, noArg: !!ch.titles?.[i], blocks: tcpBlocks(body, rep) });
      });
    } else {
      const own = kids(div, 'head')[0];
      const body = ch.keepHead ? div : { name: 'x', attrs: {}, children: div.children.filter((k) => k !== own) };
      chapters.push(...splitAnchors({ title: ch.title || divTitle(div), prefix: ch.title ? '' : ch.prefix, noArg: !!ch.title, blocks: tcpBlocks(body, rep) }, ch.anchors));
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
  if (PEEK && process.argv.includes('--heads')) tcpHeads(p, PEEK); else if (PEEK) tcpPeek(p, PEEK); else tcpOutline(p);
  process.exit(0);
}
/** --peek path --heads: every heading (and short paragraph that may be one) inside a division */
function tcpHeads(file, at) {
  const doc = parseXml(readFileSync(file, 'utf8'));
  let el = findAll(doc, 'text')[0];
  for (const i of String(at).split('.').map(Number)) el = kids(el).filter((k) => ['div', 'front', 'body', 'back', 'group', 'text'].includes(k.name))[i - 1];
  const bl = tcpBlocks(el, null);
  let pos = 0;
  const rg = process.argv.includes('--range') ? process.argv[process.argv.indexOf('--range') + 1].split('-').map(Number) : null;
  bl.forEach((b, i) => { const t = textOf(b); if (rg) { if (i >= rg[0] && i <= rg[1]) console.log(`${String(i).padStart(5)} ${typeof b === 'object' ? b.t : 'p'}: ${t.slice(0, 300)}`); return; } if ((typeof b === 'object' && b.t === 'h') || (process.argv.includes('--short') && t.length < 120)) console.log(`${String(i).padStart(5)} @${pos} ${typeof b === 'object' ? b.t : 'p'}: ${t.slice(0, 160)}`); pos += t.length; });
}
/** --peek path: print the head and opening words of each division under a path (default: all). */
function tcpPeek(file, at) {
  const doc = parseXml(readFileSync(file, 'utf8'));
  const text = findAll(doc, 'text')[0];
  const sub = (el) => kids(el).filter((k) => ['div', 'front', 'body', 'back', 'group', 'text'].includes(k.name));
  let el = text;
  if (at !== true && at !== 'all') for (const i of String(at).split('.').map(Number)) el = sub(el)[i - 1];
  const walk = (e, path, depth) => sub(e).forEach((d, i) => {
    const id = `${path}${path ? '.' : ''}${i + 1}`;
    if (d.name === 'div') {
      const own = kids(d, 'head')[0];
      const bl = tcpBlocks({ name: 'x', attrs: {}, children: d.children.filter((k) => k !== own && !(typeof k === 'object' && k.name === 'div')) }, null).slice(0, 3);
      console.log(`${'  '.repeat(depth)}[${id}] ${divTitle(d).slice(0, 150)}`);
      for (const b of bl) console.log(`${'  '.repeat(depth)}    ${typeof b === 'object' ? b.t + ': ' : ''}${textOf(b).slice(0, 220)}`);
    }
    walk(d, id, depth + 1);
  });
  walk(el, at === true || at === 'all' ? '' : String(at), 0);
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
const ORDINAL = { first: 1, second: 2, third: 3, fourth: 4, fovrth: 4, fifth: 5, fift: 5, sixth: 6, sixt: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, tvvelfth: 12, thirteenth: 13, fourteenth: 14, fovrteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
function tidyTcpTitle(t, rep) {
  let s = t.replace(/^❧\s*/, '').replace(/\s+/g, ' ').trim();
  if (rep?.regularise) s = rep.repair(s);
  s = s.replace(/^(?:The )?(First|Second|Third|Fourth|Fovrth|Fifth|Fift|Sixth|Sixt|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth|Tvvelfth|Thirteenth|Fourteenth|Fovrteenth|Fifteenth|Sixteenth|Seventeenth|Eighteenth|Nineteenth|Twentieth) Sermon\.?$/i, (m, n) => `Sermon ${roman(ORDINAL[n.toLowerCase()])}`)
    .replace(/^(?:Sar|Ser)mon\.? ?([IVXLC]+)\.?\s*$/i, 'Sermon $1').replace(/^([IVXLC]+)\.? Sermon\b\.?/i, 'Sermon $1.').replace(/^§\.\s*/, 'Section ')
    .replace(/^C(?:HA|A)P(?:TER)?\b\.?\s*/i, 'Chapter ').replace(/^DIRECT(?:ION)?\b\.?\s*/i, 'Direction ').replace(/^SECT(?:ION)?\b\.?\s*/i, 'Section ').replace(/^SERMON\b\.?\s*/i, 'Sermon ');
  if (isCaps(s.replace(/^(Chapter|Direction|Section|Sermon) /, ''))) s = titleCase(s);
  else s = s.replace(/\b[A-Z][A-Z'’]+(?:[ ,]+[A-Z][A-Z'’]+)+\b/g, (m) => (ROMAN_RE.test(m.replace(/\W/g, '')) ? m : titleCase(m)));
  s = s.replace(/^(Chapter|Direction|Section|Sermon|Letter|Part|Example) ([ivxlcIVXLC]+)\b/, (m, a, n) => `${a} ${n.toUpperCase()}`);
  if (s.length > 100) { const cut = s.slice(0, 95).search(/[;:,][^;:,]*$/); s = (cut > 40 ? s.slice(0, cut) : s.slice(0, 95).replace(/\s+\S*$/, '')) + '…'; }
  s = s.replace(/\.{2,}/g, '.').replace(/[.,;:]\s*$/, '').replace(/^(Chapter|Direction|Section|Sermon|Letter|Example|Part|Use|Motive|Rule|Lecture|Discourse) (\d+|[IVXLC]+)\.?(?=\s|$)/, (m, a, n) => `${a} ${/^\d+$/.test(n) ? roman(+n) : n.replace(/IIII/, 'IV')}.`).replace(/\.$/, '');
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
      // Greek and Hebrew words, which the TCP does not transcribe: "[Greek]", or "[Hebrew]" when the
      // sentence says so
      .replace(/\s*‹foreign›\s*/g, (m, off, all) => { const ctx = all.slice(Math.max(0, off - 80), off + 80); return /Hebrew|Heb\.|Hebr\b/.test(ctx) && !/Greek|Gr\./.test(ctx) ? ' [Hebrew] ' : ' [Greek] '; })
      .replace(/\[\s*(\[(?:Greek|Hebrew)\])\s*\]/g, '$1')
      .replace(/(\[(Greek|Hebrew)\])(\s*\1)+/g, '$1')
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
    c.title = (c.prefix || '') + tidyTcpTitle(c.title, rep);
    // "Chapter III" followed by a short "Of the Word of God." line: make that the chapter's subject
    const first = c.blocks[0];
    const subMax = spec.subtitles === true ? 90 : spec.subtitles;
    if (subMax && /^(Chapter|Direction|Section|Sermon|Argument|Doctrine|Case|Use) [IVXLC]+$/.test(c.title) && first && (typeof first === 'object' || spec.subtitlePara) && textOf(first).length < subMax) {
      c.title += '. ' + textOf(first).replace(/[.:]$/, '');
      c.title = tidyTcpTitle(c.title, rep);
      c.blocks.shift();
    }
    // a heading that only repeats the chapter's number ("Sermon, II.", "The Eleventh SERMON.")
    while (c.blocks[0] && typeof c.blocks[0] === 'object' && c.blocks[0].t === 'h' && /^(The )?(\w+ )?(Sermon|Serm|Chap|Chapter|Section|Sect|Letter)\.?,? ?([IVXLC]+|\d+)?\.?$/i.test(c.blocks[0].text.trim())) c.blocks.shift();
    if (spec.argTitles && !c.noArg) argTitle(c, rep, spec);

  }
  chapters = mergeSmall(chapters.filter((c) => c.blocks.length), spec.minChars || 700);
  const book = { ...spec, chapters };
  // a quotation split across verse lines ("wis" / "dom in the grave"): join the pieces
  for (const c of book.chapters) {
    const out = [];
    for (const x of c.blocks) {
      const prev = out[out.length - 1];
      if (prev && typeof prev === 'object' && typeof x === 'object' && prev.t === x.t && (x.t === 'q') && !prev.arg && !x.arg && !/[.?!:;,"”’)\]]$/.test(prev.text) && prev.text.length < 25 && /^[A-Z]/.test(x.text) && !/^[A-Z]$/.test(prev.text)) {
        prev.text = `${prev.text} ${x.text}`;
      } else if (prev && typeof prev === 'object' && typeof x === 'object' && prev.t === x.t && (x.t === 'q') && !/[.?!:;"”’)\]]$/.test(prev.text) && /^[a-z]/.test(x.text)) {
        prev.text = /^[A-Z]$/.test(prev.text) ? prev.text + x.text : /[a-z]$/.test(prev.text) && rep.count((prev.text.match(/[a-z]+$/i)[0] + x.text.match(/^[a-z]+/)[0]).toLowerCase()) > 0 ? prev.text + x.text : `${prev.text} ${x.text}`;
      } else out.push(x);
    }
    c.blocks = out;
    if (spec.textTitles && !c.noArg && LABEL_RE.test(c.title) && c.blocks[0]?.t === 'q') {
      // a sermon headed only "Sermon IV": name it by the opening words of its text
      const q = c.blocks[0].text.replace(/^[\s—–-]+/, '');
      const m = /^(.{12,60}?)[,;:.?!](\s|$)/.exec(q);
      const words = m ? m[1] : q.split(/\s+/).slice(0, 7).join(' ').replace(/[,;:.]+$/, '') + '…';
      c.title += '. ' + titleCase(words.replace(/[,;:.\s]+$/, '')).replace(/\b(O|I)\b/gi, (x) => x.toUpperCase());
    }
    if (spec.dropArgument && /^Chapter /.test(c.title)) while (c.blocks[0] && typeof c.blocks[0] === 'object' && textOf(c.blocks[0]).length < 300) c.blocks.shift();
    if (spec.sigFirst && c.blocks[0]?.t === 'q' && !c.blocks[0].arg) c.blocks[0] = { t: 'sig', text: c.blocks[0].text };
    for (const x of c.blocks) if (typeof x === 'object') delete x.arg;
  }
  if (spec.fix) spec.fix(book, rep);
  if (spec.witness) {
    const files = spec.witness.flatMap((id) => { try { return [witnessSrc(id)]; } catch { console.warn(`  ! witness ${id} not available`); return []; } });
    if (files.length) witnessFill(book, files, rep);
  }
  const st = tcpStats(book);
  finishGaps(book);
  for (const c of book.chapters) c.title = c.title.replace(/[A-Za-z]*[•◦][A-Za-z•◦]*|‹◊›/g, '[…]').replace(/\s*‹foreign›\s*/g, ' [Greek] ').replace(/\s+([,.;:])/g, '$1').trim();
  console.log(`  repair: ${rep.stats.filled} illegible words restored, ${rep.stats.unfilled} not; ${rep.stats.regular} u/v·i/j regularised; ${st.unread} gaps left as […]`);
  return book;
}

/**
 * A witness text for witnessFill: an archive.org OCR id, "tcp:<id>" (another TCP transcription of
 * the same work) or "ccel:<work>" (a CCEL ThML file, tags stripped).
 */
function witnessSrc(id) {
  if (id.startsWith('tcp:')) {
    const out = join(RAW, 'work', `witness-${id.slice(4)}.txt`);
    if (!existsSync(out)) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, tcpVocabSource(tcpSrc(id.slice(4)))); }
    return out;
  }
  if (id.startsWith('ccel:')) {
    const out = join(RAW, 'work', `witness-${id.slice(5).replace('/', '_')}.txt`);
    if (!existsSync(out)) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, decodeEntities(readFileSync(ccelSrc(id.slice(5)), 'utf8').replace(/<note[\s\S]*?<\/note>/g, ' ').replace(/<[^>]+>/g, ' '))); }
    return out;
  }
  return iaSrc(id);
}

/**
 * A chapter headed only "Chapter IV" (or Section, Sermon, Letter…) whose first block is the printed
 * argument: take the argument's first clause as the chapter's subject. The full argument stays
 * as an indented summary unless the clause is all of it.
 */
const LABEL_RE = /^(?:[^.]*, )?(Chapter|Section|Sermon|Part|Direction|Use|Letter|Example|Lecture|Discourse|Treatise|Motive|Head|Rule|§)\.? ?([IVXLC]+|\d+)$/;
function shortClause(arg, max = 90) {
  const t = arg.replace(/^[\s\-—–]+/, '').replace(/\s+/g, ' ').replace(/^((?:The |A )?\w+ Cor[oa]ll?ar(?:ie|y))\.?\]\s*/i, '$1: ').replace(/^[IVXL]+\.\s+(?=[A-Z])/, '').trim();
  const re = /[;:?!]|\.(?=\s+[A-Z(]|\s*$)/g;
  let m, s = null;
  while ((m = re.exec(t))) {
    const before = t.slice(0, m.index);
    if (m[0] === '.' && /(\b(Mr|Mrs|Dr|St|S|viz|i\.e|e\.g|&c|ver|vers|chap|cap|sect|Ps|Psal|Rom|Ioh|Joh)|\b[A-Z]|\b[IVXL]+)$/.test(before)) continue;
    if (before.replace(/\W/g, '').length < 25) continue;
    s = before; break;
  }
  if (s == null) s = t;
  // an enumeration of heads ("…, viz 1. Sin is not…", "How sin resists God: 1 It's a hating"): stop before it
  const en = s.search(/[,;:.]?\s+(viz\.?\s*)?\(?1\.?\)?\s+[A-Z]/);
  if (en >= 12) s = s.slice(0, en);
  s = s.replace(/[,;:]?\s*(viz\.?)?\s*\(?1\.?\)?$/, '');
  s = s.replace(/^(First|Secondly|Thirdly|Fourthly|Fifthly|Sixtly|Sixthly|Seventhly|Eighthly|Ninthly|Tenthly|Lastly|Now|And),?\s+(?=[A-Za-z])/, '');
  if (s.length > max) { const c2 = s.slice(0, max).search(/,[^,]*$/); s = c2 > 40 ? s.slice(0, c2) : s.slice(0, max - 3).replace(/\s+\S*$/, '').replace(/[.,;:\s]+$/, '') + '…'; }
  return s.replace(/[.,;:\s]+$/, '').replace(/^[a-z]/, (c) => c.toUpperCase());
}
function argTitle(c, rep, spec) {
  const f = c.blocks[0];
  if (!f || typeof f !== 'object' || !['h', 'q'].includes(f.t) || !LABEL_RE.test(c.title)) return;
  const arg = textOf(f);
  if (arg.length > (spec.argMax || 800) || /^[“"‘]/.test(arg)) return;
  const short = tidyTcpTitle(shortClause(arg, Math.max(55, (spec.titleMax || 115) - c.title.length)), rep);
  if (short.length < 4) return;
  c.title = `${c.title}. ${short}`;
  const norm = (x) => x.toLowerCase().replace(/[^a-z]/g, '');
  if (norm(arg).length - norm(short).length < 25) c.blocks.shift(); else c.blocks[0] = { t: 'q', text: arg, arg: true };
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
const tcpSource = (id) => `https://github.com/textcreationpartnership/${id}`;
function sentenceTitle(prefix, strip) {
  return (t) => {
    let s = t.replace(strip, '').trim();
    const end = s.search(/[?.!;:](\s|$)/);
    if (end > 20) s = s.slice(0, end);
    if (s.length > 95) s = s.slice(0, 92).replace(/[\s,;:]+\S*$/, '') + '…';
    return `${prefix}${s.charAt(0).toUpperCase()}${s.slice(1)}`;
  };
}
const nth = (n) => ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth'][n - 1];
const BOOKS = [];

// ───────────── Thomas Goodwin ─────────────
BOOKS.push(
  {
    id: 'goodwin-heart-of-christ', kind: 'tcp', title: 'Christ Set Forth, and The Heart of Christ in Heaven towards Sinners on Earth', author: 'Thomas Goodwin', year: 1642, category: 'puritan',
    description: 'Two treatises in one volume: Christ Set Forth, on Romans 8:34 — Christ in his death, resurrection, ascension and intercession as the object and support of justifying faith — and The Heart of Christ in Heaven, on Hebrews 4:15, demonstrating the tender affection of Christ in glory towards sinners on earth. From the first edition of 1642, in its original spelling.',
    source: tcpSource('A85428'), tcp: ['A85428'], regularise: true, argTitles: true, chunk: 45000,
    witness: ['theworksofthomas04gooduoft'],
    fix: (b) => { const c = b.chapters.find((x) => /^Section V, Chapter VIII\. Thirdly|^Section V, Chapter VIII\. The prevalencie/.test(x.title)); if (c) c.title = c.title.replace('Chapter VIII', 'Chapter VII'); },
    parts: [{ tcp: 'A85428', chapters: [
      { path: '1.1.1.2', title: 'To the Reader' },
      ...['Christ the Example and Object of Justifying Faith', 'Christ in His Death the Object and Support of Faith', 'Faith Supported by Christ’s Resurrection', 'Faith Supported by Christ’s Ascension and Sitting at God’s Right Hand', 'The Triumph of Faith from Christ’s Intercession']
        .map((t, i) => ({ path: `1.1.2.${i + 1}`, split: true, prefix: `Section ${roman(i + 1)}, `, introTitle: `Christ Set Forth, Section ${roman(i + 1)}. ${t}` })),
      { path: '1.2.2.1.1', title: 'The Heart of Christ in Heaven, Part I. The Introduction' },
      { path: '1.2.2.1.2', split: true, prefix: 'Part I, ', introTitle: 'Part I. Demonstrations Extrinsical' },
      { path: '1.2.2.1.3', split: true, prefix: 'Part II, ', introTitle: 'The Heart of Christ in Heaven, Part II. Demonstrations Intrinsical' },
      { path: '1.2.2.1.4', split: true, prefix: 'Part III, ', introTitle: 'The Heart of Christ in Heaven, Part III', titles: [null, null, 'Part III, Section III. How Christ’s Heart Can Be Touched with Our Sins; with the Uses of All'] },
    ] }],
  },
  {
    id: 'goodwin-child-of-light', kind: 'tcp', title: 'A Child of Light Walking in Darkness', author: 'Thomas Goodwin', year: 1636, category: 'puritan',
    description: 'Goodwin’s sermons on Isaiah 50:10, “Who is among you that feareth the Lord … that walketh in darkness, and hath no light?”: the causes of spiritual darkness and desertion in true believers, the cases in which God leaves his children in it and his ends in doing so, with directions for recovering light and comfort, and the contrary state of those who walk in the light of their own fire. From the first edition of 1636, in its original spelling.',
    source: tcpSource('A01898'), tcp: ['A01898'], regularise: true, argTitles: true, sigFirst: true, chunk: 45000,
    witness: ['goodwinsworks03gooduoft'],
    parts: [{ tcp: 'A01898', chapters: [
      { path: '1.3', title: 'To the Reader' },
      { path: '2.1', split: true, introTitle: 'The Words Paraphrased', titles: ['The Words Paraphrased'] },
      { path: '2.2.1', title: 'Use I. To Those Who Fear Not the Lord' }, { path: '2.2.2', title: 'Use II. To Those Who Have Never Been in This Darkness' }, { path: '2.2.3', title: 'Use III. To Those Who Have Been Brought out of Darkness' }, { path: '2.2.4', title: 'Use IV. To Such as Fear God and Walk in Darkness' },
      { path: '2.2.5', split: true, introTitle: 'Ten Directions for Those Who Are More Deeply Troubled', titles: Array.from({ length: 10 }, (_, i) => `Direction ${roman(i + 1)}`) },
      { path: '2.3', title: 'Some Gleanings of the Text' },
      { path: '2.4', title: 'A Child of Darkness Walking in Light' },
    ] }],
  },
  {
    id: 'goodwin-return-of-prayers', kind: 'tcp', title: 'The Return of Prayers', author: 'Thomas Goodwin', year: 1636, category: 'puritan',
    description: 'Goodwin’s treatise on Psalm 85:8, “I will hear what God the Lord will speak”: how to discern God’s answers to our prayers — prayers for the church, for others, and our own — with two companion pieces from the same verse, Tidings of Peace to Be Spoken to Consciences Distressed and The Folly of Relapsing after Peace Spoken. From the first edition of 1636, in its original spelling.',
    source: tcpSource('A01902'), tcp: ['A01902'], regularise: true, argTitles: true, sigFirst: true, chunk: 45000,
    witness: ['goodwinsworks03gooduoft'],
    parts: [{ tcp: 'A01902', chapters: [
      { path: '1.2', title: 'Dedication to Sir Nathaniel Rich' },
      { path: '2.1', split: true, introTitle: 'The Text' },
      { path: '2.2', title: 'Tidings of Peace to Be Spoken to Consciences Distressed' },
      { path: '2.3', title: 'The Folly of Relapsing after Peace Spoken' },
    ] }],
  },
);

// ───────────── Thomas Brooks ─────────────
BOOKS.push(
  {
    id: 'brooks-mute-christian', kind: 'tcp', title: 'The Mute Christian under the Smarting Rod', author: 'Thomas Brooks', year: 1659, category: 'puritan',
    description: 'Brooks on Psalm 39:9, “I was dumb, I opened not my mouth, because thou didst it”: what holy silence under affliction is and is not, why Christians must be mute under the rod, the evil of murmuring, ten objections answered, and helps to quiet the soul under the sharpest trials. From the 1660 issue (titled The Silent Soul), in its original spelling.',
    source: tcpSource('A77618'), tcp: ['A77618'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['completeworksoft01broo', 'completeworksoft01broouoft', 'mutechristianu00broo'],
    parts: [{ tcp: 'A77618', chapters: [
      { path: '1.3', title: 'The Epistle Dedicatory: To All Afflicted Christians' },
      { path: '2.1', split: true, introOnly: true, introTitle: 'The Text Opened' },
      { path: '2.1.1', title: 'What Silence Is Here Meant: A Sevenfold Silence' },
      { path: '2.1.2', title: 'What a Gracious, Holy Silence Includes' },
      { path: '2.1.3', title: 'What a Holy Silence Does Not Exclude' },
      { path: '2.1.4', title: 'Why Christians Must Be Mute and Silent under Their Afflictions' },
      { path: '2.1.5', title: 'The Uses: Reproof of Murmurers and Fretters' },
      { path: '2.1.6', title: 'Considerations against Sinning to Get out of Affliction' },
      { path: '2.1.7', title: 'Considerations to Move the Soul to Silence' },
      { path: '2.1.8', title: 'Considerations against Murmuring' },
      { path: '2.1.9', split: true, introTitle: 'Objections Answered', titles: [
        'Objection I. Did I But Know That I Were Afflicted in Love', 'Objection II. The Lord Hath Smitten Me in My Nearest and Dearest Comforts', 'Objection III. My Afflictions Have Been Long upon Me',
        'Objection IV. My Afflictions Daily Multiply upon Me', 'Objection V. My Afflictions Are Very Great', 'Objection VI. My Afflictions Are Greater than Other Men’s',
        'Objection VII. My Affliction Is Attended with Sore Temptations', 'Objection VIII. God Hath Deserted Me', 'Objection IX. I Am Falsely Accused and Reproached',
        'Objection X. I Have Sought the Lord, and Still He Delays Me'] },
      { path: '2.1.10', title: 'Why God Delays His People' },
      { path: '2.1.11', title: 'Helps and Directions for Silencing the Soul under Affliction' },
    ] }],
  },
  {
    id: 'brooks-apples-of-gold', kind: 'tcp', title: 'Apples of Gold for Young Men and Women', author: 'Thomas Brooks', year: 1657, category: 'puritan',
    description: 'Brooks’s book for the young, on 1 Kings 14:13, “because in him there is found some good thing toward the Lord”: the duty and honour of being good betimes, the vanity of youth, encouragements and counsels for young men and women, their objections answered, and a word to the old. From the first edition of 1657, in its original spelling.',
    source: tcpSource('A29676'), tcp: ['A29676'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['completeworksoft01broo', 'completeworksoft01broouoft', 'applesgoldforyo01broogoog'],
    parts: [{ tcp: 'A29676', chapters: [
      { path: '1.2', title: 'To All Young Persons throughout the Nations' },
      { path: '2.1', split: true, introTitle: 'The Text', titles: [
        'The Young Man’s Duty and Excellency', 'It Is an Honour to Be an Old Disciple', 'The Vanity of Youth', 'Encouragements to Young Men',
        'Good Counsel to Young Men', 'The Young Man’s Objections Answered', 'The Old Man’s Doubts Resolved'] },
    ] }],
  },
  {
    id: 'brooks-unsearchable-riches', kind: 'tcp', title: 'The Unsearchable Riches of Christ', author: 'Thomas Brooks', year: 1655, category: 'puritan',
    description: 'Brooks’s sermons on Ephesians 3:8, “Unto me, who am less than the least of all saints, is this grace given, that I should preach among the Gentiles the unsearchable riches of Christ”: humility and pride, weak and strong saints, Christ’s best gifts to his best beloved, the improving of gifts and graces, the riches of Christ and spiritual riches, and the preaching and honour of the ministry. From the first edition of 1655, in its original spelling.',
    source: tcpSource('A77593'), tcp: ['A77593'], regularise: true, chunk: 45000,
    fix: (b) => { for (const c of b.chapters) if (c.blocks[0]?.t === 'q' && /Unto me|Unsearchable Riches/.test(c.blocks[0].text)) c.blocks[0] = { t: 'sig', text: c.blocks[0].text }; },
    witness: ['completeworksoft03broouoft'],
    parts: [{ tcp: 'A77593', chapters: [
      { path: '1.3', title: 'The Epistle Dedicatory: To All True Israelites' },
      { path: '2.1', split: true, introTitle: 'The Text Opened: The Holiest Souls the Most Humble', anchors: [
        ['^The second thing that I am to do+e?, is, To shew you the Properties of humble', 'The Properties of Humble Souls'],
        ['^I come now to the next thing, and that is, to shew you the Reasons', 'Why the Best Men Are the Most Humble'],
        ['^And so I have done with the Reasons of the point', 'Motives and Directions to Humility'],
        ['^And the first is this\\.$', 'Ten Propositions concerning Pride'],
        ['^I shall now proceed to a second Observation', 'All Saints Not of Equal Growth: Weak Christians Deciphered'],
        ['^Thus by Divine assistance I have dispatched the first thing', 'Supports and Comforts for Weak Saints'],
        ['^And the first duty that I shall presse upon weak Saints', 'The Duties of Weak Saints'],
      ], titles: ['The Duties of Strong Saints to the Weak'] },
      { path: '2.2', split: true, introTitle: 'Christ’s Best Gifts', titles: ['The Lord Gives His Best Gifts to His Best Beloved', 'The Difference between Christ’s Giving and the World’s Giving', 'The Excellency of Christ’s Gifts above All the World’s Gifts', 'Why God Gives His Best Gifts to His Dearest Ones'] },
      { path: '2.3', split: true, introTitle: 'The Improving of Gifts and Graces', titles: ['Gifts and Graces Are to Be Improved, Employed and Exercised', 'The Special Ends for Which Gifts and Graces Are to Be Improved'] },
      { path: '2.4', split: true, introTitle: 'The Unsearchable Riches of Christ Opened', titles: ['Why the Lord Jesus Is Held Forth in the Word as So Very Rich', 'The Excellency of the Riches of Christ above All Other Riches', 'The Uses of This Point: Considerations and Helps to Be Rich in Grace', 'Propositions concerning Spiritual Riches', 'Notes of a Person That Is Spiritually Rich'] },
      { path: '2.5', split: true, introTitle: 'The Preaching of Christ', titles: ['The Great Duty of Preachers to Preach Jesus Christ', 'How Ministers Are to Preach Christ to the People'] },
      { path: '2.6', split: true, introTitle: 'The Honour of the Ministry', titles: ['The Office of a Minister Is Honourable', 'What Honour Is Justly Due to Faithful Ministers'] },
    ] }],
  },
);

// ───────────── Richard Sibbes ─────────────
BOOKS.push(
  {
    id: 'sibbes-bowels-opened', kind: 'tcp', title: 'Bowels Opened: Sermons on the Song of Songs 4–6', author: 'Richard Sibbes', year: 1639, category: 'puritan',
    description: 'Twenty sermons on Canticles 4:16–6:3, “a discovery of the near and dear love, union and communion betwixt Christ and the church, and consequently betwixt him and every believing soul”: the garden of the church, the spouse’s sleep and Christ’s knocking, desertion and seeking, and the loveliness of Christ. From the first edition of 1639, in its original spelling.',
    source: tcpSource('A12167'), tcp: ['A12167'], regularise: true, sigFirst: true, textTitles: true, chunk: 45000,
    fix: (b) => {
      // the first page of John Dod's epistle is missing from the TCP copy: supplied from the 1641
      // edition (archive.org bowedi00sibb), in its spelling
      const c = b.chapters.find((x) => x.title === 'To the Reader');
      if (!/^both to the understanding/.test(c.blocks[0])) throw new Error('Dod epistle: unexpected start');
      c.blocks[0] = 'The perusall of this Book being committed unto me by an antient and a faithfull friend of mine, I found it (I confesse) so full of heavenly treasure, and such lively expressions of the unvaluable riches of the love of Christ toward all his poore servants that sue and seeke unto him, that I sent unto the godly and learned Author earnestly intreating him to publish the same, judging it altogether unmeet that so precious matter should be concealed from publike use. When he excused himselfe by undervaluing his owne meditations; but withall signified his desire of the Churches good, if by any thing in his works it might never so little be promoted, I could not but declare my selfe in recommending this Treatise, as a very profitable and excellent help ' + c.blocks[0];
      c.title = 'To the Christian Reader, by John Dod';
    },
    witness: ['completeworksofr02sibb', 'bowedi00sibb'],
    parts: [{ tcp: 'A12167', chapters: [
      { path: '1.4', title: 'To the Reader' },
      ...Array.from({ length: 20 }, (_, i) => ({ path: `2.${i + 1}` })),
    ] }],
  },
  {
    id: 'sibbes-returning-backslider', kind: 'tcp', title: 'The Returning Backslider', author: 'Richard Sibbes', year: 1639, category: 'puritan',
    description: 'Sibbes’s sixteen sermons on Hosea 14, “O Israel, return unto the Lord thy God”: God’s call to the backslider, the form of words he puts into the penitent’s mouth, his free love in healing their backsliding, and the fruitfulness of the restored. From the first edition of 1639, in its original spelling.',
    source: tcpSource('A12190'), tcp: ['A12190'], regularise: true, sigFirst: true, textTitles: true, chunk: 45000,
    witness: ['completeworksofr02sibb'],
    parts: [{ tcp: 'A12190', chapters: [
      { path: '1.1.1.3', title: 'To the Reader' },
      { path: '1.1.2.1', split: true, introTitle: 'The Returning Backslider' },
    ] }],
  },
);

// ───────────── John Flavel, Jeremiah Burroughs, William Bridge ─────────────
const GOSPEL_WORSHIP = ['The Occasion and Meaning of the Words', 'Observations from the Story of Nadab and Abihu', 'Drawing Nigh to God in Worship', 'Cases of Conscience about Preparation for Worship', 'High Thoughts of God and High Ends in Worship', 'Natural Conscience and the Sanctifying of God’s Name', 'Why God Will Be Sanctified in All the Duties of His Worship', 'Sanctifying God’s Name in Hearing the Word', 'How the Word Must Be Received', 'Why God Will Be Glorified in Those Who Hear His Word', 'Sanctifying God’s Name in Receiving the Lord’s Supper', 'The Qualifications for Receiving the Lord’s Supper', 'Keeping to the Institution of the Sacrament; Sanctifying God’s Name in Prayer', 'The Manner of Prayer, and Wandering Thoughts in Prayer'];
const BRIDGE = ['The Good Man’s Peace', 'True Peace May Be Interrupted', 'Saints Should Not Be Discouraged, Whatever Their Condition Be', 'A Lifting Up in Case of Great Sins', 'A Lifting Up in Case of Weak Grace', 'A Lifting Up in Case of Miscarriage of Duties', 'A Lifting Up in the Want of Assurance', 'A Lifting Up in Case of Temptation', 'A Lifting Up in Case of Desertion', 'A Lifting Up in Case of Affliction', 'A Lifting Up in Case of Unserviceableness', 'A Lifting Up in Case of Discouragements Drawn from the Condition Itself', 'The Cure of Discouragements by Faith in Jesus Christ'];
BOOKS.push(
  {
    id: 'flavel-token-for-mourners', kind: 'tcp', title: 'A Token for Mourners', author: 'John Flavel', year: 1674, category: 'puritan',
    description: 'Flavel’s counsel to the bereaved, from Luke 7:13, “Weep not” — “the advice of Christ to a distressed mother, bewailing the death of her dear and only son”: what sorrow is allowed, when it becomes sinful, considerations to moderate it, the pleas for excessive grief answered, and rules for its cure. From the first edition of 1674, in its original spelling.',
    source: tcpSource('A39690'), tcp: ['A39690'], regularise: true, sigFirst: true, chunk: 40000,
    witness: ['wholeworksofjohn05flav', 'tokenformourners00flav'],
    parts: [{ tcp: 'A39690', chapters: [
      { path: '1.2', title: 'The Epistle Dedicatory' },
      { path: '2.1', title: 'The Text Opened' },
      { path: '2.2', title: 'What Sorrow May Be Allowed to the Christian Mourner' },
      { path: '2.3', title: 'When Sorrow Becomes Sinful and Excessive', anchors: [['^I shall therefore turn from you to them', 'Considerations and Comforts for Christian Mourners']] },
      { path: '2.4', title: 'The Pleas for Excessive Grief Answered' },
      { path: '2.5', title: 'Rules for Curing and Preventing Excessive Sorrow' },
    ] }],
  },
  {
    id: 'burroughs-evil-of-evils', kind: 'tcp', title: 'The Evil of Evils, or the Exceeding Sinfulness of Sin', author: 'Jeremiah Burroughs', year: 1654, category: 'puritan',
    description: 'Burroughs’s sermons on Job 36:21, “this hast thou chosen rather than affliction”: that there is more evil in the least sin than in the greatest affliction — sin is most opposite to God, to man’s good and to all good, is the poison of all evils, has a kind of infiniteness, and makes a man like the devil — with many corollaries. From the first edition of 1654, in its original spelling.',
    source: tcpSource('A77976'), tcp: ['A77976'], regularise: true, argTitles: true, argMax: 1500, chunk: 45000,
    parts: [{ tcp: 'A77976', chapters: [
      { path: '1.4', title: 'To the Reader' },
      { path: '2.1', split: true, introTitle: 'The Text' },
      { path: '2.2', split: true, introTitle: 'The Second Part: Sin Most Opposite to Man’s Good' },
      { path: '2.3', split: true }, { path: '2.4', split: true }, { path: '2.5', split: true }, { path: '2.6', split: true },
      { path: '2.7', split: true, introTitle: 'Corollaries and Consequences from All the Former Particulars' },
    ] }],
  },
  {
    id: 'burroughs-gospel-worship', kind: 'tcp', title: 'Gospel Worship', author: 'Jeremiah Burroughs', year: 1648, category: 'puritan',
    description: 'Fourteen sermons on Leviticus 10:3, “I will be sanctified in them that come nigh me”: the right manner of sanctifying the name of God in worship in general, and particularly in hearing the Word, receiving the Lord’s Supper and prayer. From the first edition (dated 1648), in its original spelling.',
    source: tcpSource('A77988'), tcp: ['A77988'], regularise: true, sigFirst: true, chunk: 45000,
    parts: [{ tcp: 'A77988', chapters: [
      { path: '1.2', title: 'To the Reader' },
      { path: '2.1', split: true, titles: GOSPEL_WORSHIP.map((t, i) => `Sermon ${roman(i + 1)}. ${t}`) },
    ] }],
  },
  {
    id: 'burroughs-earthly-mindedness', kind: 'tcp', title: 'A Treatise of Earthly-Mindedness, and of Heavenly Conversation', author: 'Jeremiah Burroughs', year: 1649, category: 'puritan',
    description: 'Burroughs’s two practical treatises: Of Earthly-Mindedness, on Philippians 3:19 — what it is, its evils and its cure — and Of Conversing in Heaven and Walking with God, on Philippians 3:20 and Genesis 5:24 — the saints’ heavenly conversation, and what it is to walk with God. From the edition of 1652, in its original spelling.',
    source: tcpSource('A30615'), tcp: ['A30615'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['two-treatises'],
    minChars: 500,
    fix: (b) => {
      const USE = { X: 'The First Use', XI: 'The Second Use', XII: 'The Third Use', XIII: 'The Fourth Use' };
      for (const c of b.chapters) {
        c.title = c.title.replace(/^(Earthly-Mindedness, Chapter )VII\. Exhortation$/, '$1VI. Exhortation').replace(/^(Heavenly Conversation, Chapter )I\.? (Rebuke)/, '$1III. $2')
          .replace(/^Earthly-Mindedness, Chapter V$/, 'Earthly-Mindedness, Chapter V. Eleven Considerations to Take Off Men’s Hearts from Earthly-Mindedness')
          .replace(/^(Heavenly Conversation, Chapter )(X|XI|XII|XIII)$/, (m, a, n) => `${a}${n}. ${USE[n]}`);
        if (/^The (First|Second|Third|Fourth) Use\.?$/.test(textOf(c.blocks[0] || ''))) c.blocks.shift();
      }
    },
    parts: [{ tcp: 'A30615', chapters: [
      { path: '1.2', title: 'To the Reader' },
      { path: '2.1', split: true, prefix: 'Earthly-Mindedness, ', introTitle: 'A Treatise of Earthly-Mindedness' },
      { path: '2.2', split: true, prefix: 'Heavenly Conversation, ', introTitle: 'An Heavenly Conversation' },
      { path: '2.3', split: true, prefix: 'Walking with God, ', introTitle: 'Of Walking with God' },
    ] }],
  },
  {
    id: 'bridge-lifting-up-for-the-downcast', kind: 'tcp', title: 'A Lifting Up for the Downcast', author: 'William Bridge', year: 1649, category: 'puritan',
    description: 'Thirteen sermons on Psalm 42:11, “Why art thou cast down, O my soul?”: the good man’s peace and how it may be interrupted, and comfort for the discouraged believer in case of great sins, weak grace, failure in duties, want of assurance, temptation, desertion, affliction and unserviceableness, with the cure of discouragement by faith in Christ. From Part III of Bridge’s collected sermons of 1656, in its original spelling.',
    source: tcpSource('A29371'), tcp: ['A29371'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['worksofrevwillia02brid'],
    parts: [{ tcp: 'A29371', chapters: [
      { path: '1.3', title: 'To the Reader' },
      ...BRIDGE.map((t, i) => ({ path: `2.3.2.${i + 1}`, title: `Sermon ${roman(i + 1)}. ${t}` })),
    ] }],
  },
);

// ───────────── Watson, Shepard, Venning, Vincent ─────────────
BOOKS.push(
  {
    id: 'watson-lords-supper', kind: 'tcp', title: 'The Holy Eucharist, or The Mystery of the Lord’s Supper', author: 'Thomas Watson', year: 1665, category: 'puritan',
    description: 'Watson on Matthew 26:26–28: the author, time, manner, guests and benefits of the Lord’s Supper, how to come prepared, objections answered, and the signs of a great faith — with two sermons added in the second impression, The Fiery Serpents and The Spiritual Vine. From the second impression of 1668, in its original spelling.',
    source: tcpSource('A65300'), tcp: ['A65300'], regularise: true, sigFirst: true, chunk: 40000,
    witness: ['bim_early-english-books-1641-1700_the-holy-eucharist-_watson-thomas_1668', 'bim_early-english-books-1641-1700_the-holy-eucharist-_watson-thomas-d-1689_1665'],
    parts: [{ tcp: 'A65300', chapters: [
      { path: '1.2', title: 'Dedication to Mrs. Dorothy Wolstenholm' },
      { path: '1.3', title: 'To the Reader' },
      { path: '2.1', title: 'The Institution of the Lord’s Supper', anchors: [
        ['^So I come to the Text', 'The Author, Time and Manner of the Institution'],
        ['^4\\. The fourth thing, is, The Guests', 'The Guests and the Benefit of the Supper'],
        ['^2\\. The second Use is of Exhortation', 'The Use of Exhortation'],
        ['^Quest\\. How should we be rightly qualified', 'How We Should Be Prepared for the Lord’s Supper'],
        ['^Object\\. 1\\. But I am sinful', 'Objections against Coming to the Lord’s Table Answered'],
        ['^Quest\\. How may I know, Whether I have this great Faith', 'Signs of a Great Faith'],
      ] },
      { path: '2.2.1', title: 'To the Reader, before the Additions' },
      { path: '2.2.2', title: 'The Fiery Serpents' },
      { path: '2.2.3', title: 'The Spiritual Vine' },
    ] }],
  },
  {
    id: 'shepard-sincere-convert', kind: 'tcp', title: 'The Sincere Convert', author: 'Thomas Shepard', year: 1640, category: 'puritan',
    description: 'Shepard’s plain and searching evangelistic treatise: that there is one most glorious God, that man was made in a happy estate and is fallen into misery, that Christ is the only means of redemption, that those who are saved are few and saved with difficulty, and that the cause of men’s ruin lies in themselves. From the edition of 1641, in its original spelling.',
    source: tcpSource('A59669'), tcp: ['A59669'], regularise: true, chunk: 40000,
    witness: ['ccel:shepard/worksthomas', 'bim_early-english-books-1475-1640_the-sincere-convert-dis_shepard-thomas_1640'],
    parts: [{ tcp: 'A59669', chapters: [
      { path: '1.2', title: 'To the Christian Reader' },
      { path: '1.3', title: 'An Introduction to the Work' },
      { path: '2.1.1', title: 'Chapter I. There Is One Most Glorious God' },
      { path: '2.1.2', title: 'Chapter II. God Made All Mankind at First in a Most Glorious and Happy Estate' },
      { path: '2.1.3', title: 'Chapter III. All Mankind Is Fallen by Sin into a Most Woeful and Miserable Condition' },
      { path: '2.1.4', title: 'Chapter IV. The Lord Jesus Christ the Only Means of Redemption' },
      { path: '2.1.5', title: 'Chapter V. Those That Are Saved Are Very Few, and Saved with Much Difficulty' },
      { path: '2.1.6', title: 'Chapter VI. The Grand Cause of Man’s Eternal Ruin Is from Themselves' },
    ] }],
  },
  {
    id: 'venning-sinfulness-of-sin', kind: 'tcp', title: 'Sin, the Plague of Plagues (The Sinfulness of Sin)', author: 'Ralph Venning', year: 1669, category: 'puritan',
    description: 'Venning on Romans 7:13, “that sin by the commandment might become exceeding sinful”: sin’s contrariety to God and to man’s good, damnation, the witnesses against sin, the sinfulness of sin seen by the law, and the application — inferences, the call to repent and believe, and cautions against sinful thoughts, words and deeds. From the first edition of 1669, in its original spelling.',
    source: tcpSource('A64834'), tcp: ['A64834'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['bim_early-english-books-1641-1700_sin-the-plague-of-plagu_venning-ralph_1669'],
    parts: [{ tcp: 'A64834', chapters: [
      { path: '1.3', title: 'To All That Were Hearers, and to All That Shall Be Readers' },
      { path: '2.1', split: true, introTitle: 'The Text and the Introduction', titles: [
        'Sin’s Contrariety to God', 'Sin’s Contrariety to Man: Against His Present Good', 'Sin Has Degraded and Defiled Man', 'Sin Has Separated Man from God',
        'What Damnation Is: The Punishment of Loss', 'The Second Part of Damnation: The Punishment of Sense', 'The State of Damnation Considered under Six Heads',
        'The Witnesses against Sin', 'The Law Witnesses against Sin', 'The Sinfulness of Sin Appears by the Commandment',
        'The Application: Sin the Worst of Evils', 'Repent, and Believe the Gospel', 'A Caution against Sinful Words', 'A Caution against Deed-Sins: Sins of Omission', 'Take Heed of Sins of Commission'] },
    ] }],
    fix: (b) => {
      // the application and exhortation chapters are long: cut them where the author turns
      const cut = (title, re, newTitle) => {
        const i = b.chapters.findIndex((c) => c.title === title);
        if (i < 0) throw new Error(`no chapter ${title}`);
        const k = b.chapters[i].blocks.findIndex((x) => re.test(textOf(x)));
        if (k < 0) throw new Error(`${title}: ${re} not found`);
        b.chapters.splice(i + 1, 0, { title: newTitle, blocks: b.chapters[i].blocks.splice(k) });
      };
      cut('The Application: Sin the Worst of Evils', /^Secondly, I shall draw some Inferences from the Consideration of Sin, as .tis contrary to the good of Man/, 'Inferences from Sin’s Contrariety to the Good of Man');
      cut('Inferences from Sin’s Contrariety to the Good of Man', /^I shall take an occasion from hence to pass to Exhortation/, 'Exhortation and Counsel');
      cut('Repent, and Believe the Gospel', /^Caution against$/, 'A Caution against Sinful Thoughts');
      // the short opening of the exhortation goes with its first branch
      const i = b.chapters.findIndex((c) => c.title === 'Exhortation and Counsel');
      b.chapters[i + 1].blocks.unshift(...b.chapters[i].blocks);
      b.chapters[i + 1].title = 'Exhortation: Repent, and Believe the Gospel';
      b.chapters.splice(i, 1);
      const th = b.chapters.find((c) => c.title === 'A Caution against Sinful Thoughts');
      if (/^Caution against$/.test(textOf(th.blocks[0]))) th.blocks.shift();
    },
  },
  {
    id: 'vincent-love-to-the-unseen-christ', kind: 'tcp', title: 'The True Christian’s Love to the Unseen Christ', author: 'Thomas Vincent', year: 1677, category: 'puritan',
    description: 'Vincent on 1 Peter 1:8, “whom having not seen, ye love”: who the true Christian is, who the unseen Christ is, what love to him is and why Christians love him, with uses of examination and reproof, motives and directions for attaining and showing love to Christ, and an appendix on Christ’s manifesting himself to those who love him. From the first edition of 1677, in its original spelling.',
    source: tcpSource('A64995'), tcp: ['A64995'], regularise: true, sigFirst: true, minChars: 400, chunk: 45000,
    witness: ['onlovetochristch00vinc', 'bim_eighteenth-century_the-true-christians-love_vincent-thomas_1701'],
    parts: [{ tcp: 'A64995', chapters: [
      { path: '1.2', title: 'To the Reader' },
      { path: '2.1', split: true, introTitle: 'The Text Opened', titles: [
        'Section I. The Doctrine: True Christians Love the Unseen Christ', 'Section II. The Object of Their Love: Jesus Christ, Whom They Have Not Seen', 'Section III. The Love Which True Christians Bear unto Christ',
        'Section IV. It Is the Property of All True Christians to Love the Unseen Christ', 'Section V. It Is the Duty of All True Christians to Love Him', 'Section VI. How Christians Ought to Love the Unseen Christ',
        'Section VII. Why True Christians Love Christ, Whom They Have Never Seen', 'Section VIII. Use of Information: Few True Christians', 'Section IX. Use of Examination: How We May Know Whether We Love Christ',
        'Section X. Use of Reproof', 'Section XI. Use of Exhortation: Motives from What Christ Is', 'Section XII. Motives from Christ’s Love', 'Section XIII. Motives from Christ’s Benefits',
        'Section XIV. Motives from the Love Christians Have to Him', 'Section XV. Directions How to Attain Love to Christ', 'Section XVI. Directions for Attaining Much of This Love', 'Section XVII. Directions How to Show Your Love to Christ'] },
      { path: '2.2', split: true, introTitle: 'An Appendix concerning Christ’s Manifestation of Himself to Them That Love Him', titles: [
        'Appendix, Section I. What It Is for Christ to Manifest Himself', 'Appendix, Section II. That Christ Will Manifest Himself to Them That Love Him', 'Appendix, Section III. How Christ Manifests Himself',
        'Appendix, Section IV. When Christ Manifests Himself', 'Appendix, Section V. Where Christ Manifests Himself', 'Appendix, Section VI. Use to Those Who Have No Love to Christ',
        'Appendix, Section VII. Use to Those Who Love Christ but Want These Manifestations', 'Appendix, Section VIII. Use to Those Who Enjoy These Manifestations'] },
    ] }],
  },
);

// ───────────── Janeway, Spurstowe, Wilcox, Richard Alleine, Joseph Alleine ─────────────
// Joseph Alleine's letters, numbered as printed in 1672 (the printer skipped XIV and repeated XXXV–XXXVII)
const LETTERS = [
  ['I', 'To His Wife, to Dispose Her to His Acceptance of Taunton'], ['II', 'Prepare for Suffering'], ['III', 'Warning to Professors'], ['IV', 'A Call to the Unconverted'],
  ['V', 'Trust God, and Be Sincere'], ['VI', 'Look out of Your Graves upon the World'], ['VII', 'Christian Marks and Duties'], ['VIII', 'How to Show Love to Ministers, and Live Joyfully'],
  ['IX', 'Easy Sufferings'], ['X', 'The Love of Christ'], ['XI', 'Remember Christ Crucified, and Crucify Sin'], ['XII', 'For Daily Self-Examination'],
  ['XIII', 'Motives and Marks of Growth'], ['XV', 'Persuasion to Sinners, and Comfort to Saints'], ['XVI', 'How to Live to God'], ['XVII', 'Motives to Set Ourselves to Please God'],
  ['XVIII', 'The Worth of Holiness'], ['XIX', 'Try, and Rejoice'], ['XX', 'The Felicity of Believers'], ['XXI', 'What Do You More than Others?'],
  ['XXII', 'Christian Care, Faith, Self-Denial'], ['XXIII', 'Right Reasons in Suffering'], ['XXIV', 'Counsel for Salvation'], ['XXV', 'To the Servants of God in Taunton'],
  ['XXVI', 'The Character and Privileges of True Believers'], ['XXVII', 'Of the Second Coming of Christ'], ['XXVIII', 'Of the Love of Christ'], ['XXIX', 'Warning to Professors of Their Danger'],
  ['XXX', 'An Admiration of the Love of God'], ['XXXI', 'To the Inhabitants of Taunton'], ['XXXII', 'He That Endureth to the End Shall Be Saved'], ['XXXIII', 'For Perseverance'],
  ['XXXIV', 'To a Backsliding Fellow-Student'], ['XXXV', 'Good Counsel to His Wife'], ['XXXVI', 'To His Wife: Desires after Heaven'], ['XXXVII', 'God Is a Satisfying Portion'],
  ['XXXVII', 'To a Person of Quality, to Be Constant'], ['XXXVII', 'To His Cousin'], ['XXXV', 'The Concerns of Our Souls Especially to Be Regarded'], ['XXXVI', 'Godly Counsels'],
  ['XXXVII', 'To His Cousins'], ['XXXVIII', 'Do All in Reference to God and His Glory'], ['XXXIX', 'Prison Comforts: To a Minister in Prison'], ['XL', 'Directions to the Ministers of Somersetshire and Wiltshire'],
].map(([n, t]) => `Letter ${n}. ${t}`);
BOOKS.push(
  {
    id: 'janeway-token-for-children', kind: 'tcp', title: 'A Token for Children', author: 'James Janeway', year: 1671, category: 'biography',
    description: 'Janeway’s “exact account of the conversion, holy and exemplary lives and joyful deaths of several young children”, in two parts, with his directions to children and his appeal to parents and teachers — read in Christian homes for three centuries. From the edition of 1676, in its original spelling.',
    source: tcpSource('A46669'), tcp: ['A46669'], regularise: true, minChars: 400,
    parts: [{ tcp: 'A46669', chapters: [
      { path: '1.1.1.3', title: 'To All Parents, Schoolmasters and Schoolmistresses' },
      { path: '1.1.1.4', title: 'A Preface Containing Directions to Children' },
      { path: '1.1.2.1', split: true, introTitle: 'A Token for Children, Part I', titles: [
        'Example I. Sarah Howley, Converted between Eight and Nine Years Old', 'Example II. A Child Affected with the Things of God between Two and Three Years Old',
        'Example III. Mary A., Wrought upon between Four and Five Years Old', 'Example IV. A Child That Began to Look towards Heaven at About Four Years Old',
        'Example V. Charles Bridgman, Who Died at About Twelve Years Old', 'Example VI. A Poor Child Awakened at About Five Years Old',
        'Example VII. A Notorious Wicked Child, Taken Up from Begging and Converted'] },
      { path: '1.2.1.2', title: 'The Second Part: A Preface to the Reader' },
      { path: '1.2.2.1', split: true, introTitle: 'A Token for Children, Part II', titles: [
        'Example VIII. John Sudlow, Serious at Four Years Old', 'Example IX. Anne Lane, Eminent between Five and Six Years Old', 'Example X. Tabitha Alder, Awakened between Seven and Eight Years Old',
        'Example XI. Susanna Bicks of Leiden', 'Example XII. Jacob Bicks, upon His Deathbed at Seven Years Old', 'Example XIII. John Harvy, Who Began to Look towards Heaven Very Young'] },
    ] }],
  },
  {
    id: 'spurstowe-wells-of-salvation', kind: 'tcp', title: 'The Wells of Salvation Opened: A Treatise on Gospel Promises', author: 'William Spurstowe', year: 1655, category: 'puritan',
    description: 'Spurstowe’s treatise on 2 Peter 1:4, “exceeding great and precious promises”: what a promise is, the preciousness and effects of the promises, positive and cautionary rules for applying them, cases of conscience, temporal promises, and motives to live by faith on them. From the first edition of 1655, in its original spelling.',
    source: tcpSource('A93724'), tcp: ['A93724'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['bim_early-english-books-1641-1700_the-wels-of-salvation-op_spurstowe-william_1659'],
    parts: [{ tcp: 'A93724', chapters: [
      { path: '1.3', title: 'Dedication to Edward, Earl of Manchester' },
      { path: '1.4', title: 'To the Christian Reader' },
      { path: '2.1', split: true, introTitle: 'The Text', titles: Object.assign([], {
        0: 'Chapter I. The Words of the Text Opened, and the Principal Particulars Proposed', 2: 'Chapter III. The Excellency and Preciousness of the Promises, in Three Particulars',
        6: 'Chapter VII. The Second, Third, Fourth and Fifth Positive Rules for Applying the Promises', 7: 'Chapter VIII. Five Other Positive Rules for Applying the Promises',
        9: 'Chapter X. The Third, Fourth and Fifth Cautionary Rules for Applying the Promises', 10: 'Chapter XI. The Sixth and Seventh Cautionary Rules for Applying the Promises',
        11: 'Chapter XII. Divers Queries Resolved: Whether Faith Is a Full Assurance', 12: 'Chapter XIII. The Second Query: How Far a Believer Ought to Censure Himself after Great Sins',
        13: 'Chapter XIV. The Third Query: What Use May Be Made of Promises Whose Performance We Cannot Expect to See', 14: 'Chapter XV. The Fourth Query: Whether Believers Always Enjoy the Comfort of Assurance in Death',
        16: 'Chapter XVII. It Is an Horrible Sin to Neglect or Abuse the Promises', 20: 'Chapter XXI. Motives to Act Faith in the Promises' }) },
    ] }],
  },
  {
    id: 'wilcox-choice-drop-of-honey', kind: 'tcp', title: 'A Choice Drop of Honey from the Rock Christ', author: 'Thomas Wilcox', year: 1690, category: 'devotional',
    description: 'Wilcox’s little “short word of advice to all saints and sinners”, reprinted scores of times: a searching warning against resting on duties, profession or a righteousness of one’s own, and a call to rest on the blood and righteousness of Christ alone. From the Boston reprint of 1741, in its original spelling.',
    source: tcpSource('N03945'), tcp: ['N03945'], regularise: true,
    witness: ['tcp:A65993'],
    parts: [{ tcp: 'N03945', chapters: [{ path: '2.1', title: 'A Choice Drop of Honey from the Rock Christ' }] }],
  },
  {
    id: 'richard-alleine-heaven-opened', kind: 'tcp', title: 'Heaven Opened: The Riches of God’s Covenant of Grace', author: 'Richard Alleine', year: 1665, category: 'puritan',
    description: 'Richard Alleine’s “brief and plain discovery of the riches of God’s covenant of grace”, the third part of his Vindiciae Pietatis: God, Christ, the Spirit, the world, angels, death and the kingdom given in the covenant, the new heart it promises, the gospel in a map, the believer’s soliloquy, and exhortations to sinners and saints. From the first edition of 1665, in its original spelling.',
    source: tcpSource('A26711'), tcp: ['A26711'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['heavenopenedorbr00rari'],
    parts: [{ tcp: 'A26711', chapters: [
      { path: '1.2', title: 'To the Reader' },
      { path: '2.1', split: true, titles: Object.assign([], { 17: 'Chapter XVII. God Speaking from Mount Gerizim, or the Gospel in a Map', 18: 'Chapter XVIII. A Soliloquy, Representing the Believer’s Triumph in God’s Covenant' }) },
    ] }],
  },
  {
    id: 'alleine-life-and-letters', kind: 'tcp', title: 'The Life and Death of Joseph Alleine, with His Christian Letters', author: 'Joseph Alleine', year: 1672, category: 'biography',
    description: 'The memoir of Joseph Alleine (1634–1668), author of the Alarm to the Unconverted, by Richard Baxter, his widow Theodosia and his friends — his youth, ministry at Taunton, catechizing, imprisonment and death — with his Christian letters, many written from Ilchester gaol, and George Newton’s sermon at his funeral. From the first edition of 1672 (three damaged letters from the 1673 edition of the Letters), in its original spelling.',
    source: tcpSource('A23622'), tcp: ['A23622', 'A26687'], regularise: true, chunk: 45000, minChars: 500,
    witness: ['tcp:A26687', 'tcp:A23622', 'anaccountoftheli00baxtuoft', 'lifedeathofrevjo00baxt'],
    parts: [{ tcp: 'A23622', chapters: [
      { path: '2.1.1.2', title: 'To the Reader' },
      { path: '2.1.2.1.1', title: 'Chapter I. The Introduction, by Richard Baxter' },
      { path: '2.1.2.1.2', title: 'Chapter II. His Early Life and His Studies at Oxford' },
      { path: '2.1.2.1.3', title: 'Chapter III. A Brief Character of Him, by Richard Alleine' },
      { path: '2.1.2.1.4', title: 'Chapter IV. His Godly Life and His Ministry at Taunton, by George Newton' },
      { path: '2.1.2.1.5', title: 'Chapter V. His Catechizing, Public and Private' },
      { path: '2.1.2.1.6', title: 'Useful Questions, Whereby a Christian May Every Day Examine Himself' },
      { path: '2.1.2.1.7', title: 'Chapter VI. A Full Narrative of His Life from His Silencing till His Death, by His Widow' },
      { path: '2.1.2.1.8', title: 'Chapter VII. Some Notes from Mr. F., in Whose House He Lodged' },
      { path: '2.1.2.1.9', title: 'Chapter VIII. An Entire and Exact Delineation of This Holy Person' },
      { path: '2.1.2.1.10', title: 'Chapter X. A Few Additions to the Former Character, by Mr. R. F.' },
      { path: '2.2.2.1', split: true, introTitle: 'Christian Letters', titles: LETTERS },
      { path: '2.3.2.1', title: 'A Sermon Preached at the Funeral of Mr. Joseph Alleine, by George Newton' },
    ] }, {
      // three letters are badly damaged in this copy (Letters V, XXXI and XL): they are taken from
      // the TCP transcription of the 1673 edition of the Letters instead
      tcp: 'A26687', chapters: [{ path: '2.1.5', title: '@5' }, { path: '2.1.30', title: '@30' }, { path: '2.1.44', title: '@44' }],
    }],
    fix: (b) => {
      for (const n of [5, 30, 44]) {
        const k = b.chapters.findIndex((c) => c.title === `@${n}`);
        const i = b.chapters.findIndex((c) => c.title === LETTERS[n - 1]);
        if (k < 0 || i < 0) throw new Error(`letter ${n}: not found`);
        const old = b.chapters[i].blocks;
        b.chapters[i].blocks = [...(old[0]?.t === 'q' ? [old[0]] : []), ...b.chapters[k].blocks];
        b.chapters.splice(k, 1);
      }
    },
  },
);

// ───────────── Traill, Love, James Janeway ─────────────
const TRAILL = ['The Throne of Grace Erected in the Gospel', 'What This Throne of Grace Is', 'The Privilege of a Throne of Grace', 'The Nature of the Boldness Allowed', 'The Ground of This Boldness', 'Coming Boldly to the Throne of Grace', 'Obtaining Mercy', 'Finding Grace to Help', 'The Helpfulness of God’s Grace', 'Our Need of God’s Grace', 'Grace to Help in Time of Need: Temptation', 'Seasons in Which Grace Is Specially Needful', 'Grace to Help in the Time of Dying'];
const JANEWAY_DIRECTIONS = ['Get a Thorough Sense of Your Estrangement from God', 'Get an Humble Heart', 'Visit Him Often', 'Get Christ Along with You When You Go to God', 'Come Much Where He Is Wont to Be', 'Get Acquainted with Some of His Friends', 'Entertain His Messengers Kindly', 'Seek His Acquaintance Most Earnestly', 'Be Much in Pleading with God', 'Look after It Speedily', 'Take Heed of What Keeps God and Man at a Distance', 'Give Yourself Up to Him in a Solemn Covenant'];
BOOKS.push(
  {
    id: 'traill-throne-of-grace', kind: 'tcp', title: 'The Throne of Grace', author: 'Robert Traill', year: 1696, category: 'sermons',
    description: 'Thirteen sermons on Hebrews 4:16, “Let us therefore come boldly unto the throne of grace, that we may obtain mercy, and find grace to help in time of need”: what the throne of grace is, the boldness allowed in coming to it and its ground, and the mercy and grace to be had there in every time of need, even in dying. From the first edition of 1696, in its original spelling.',
    source: tcpSource('A63050'), tcp: ['A63050'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['workslaterevere01traigoog', 'selectpracticalw00trai'],
    parts: [{ tcp: 'A63050', chapters: [
      { path: '1.2', title: 'Preface' },
      { path: '2.1', split: true, titles: [...TRAILL.map((t, i) => `Sermon ${roman(i + 1)}. ${t}`), 'The Close: “Even So, Come, Lord Jesus”'] },
    ] }],
  },
  {
    id: 'love-grace-truth-and-growth', kind: 'tcp', title: 'Grace: The Truth, Growth, and Different Degrees Thereof', author: 'Christopher Love', year: 1652, category: 'puritan',
    description: 'Fifteen sermons preached at St Lawrence Jewry in the weeks before Love’s execution in 1651 — on 1 Kings 14:13, the least measure of true grace, and on 2 Timothy 2:1, the growth and strength of grace, with cases of conscience — and his last sermon, preached at a funeral. From the first edition of 1652, in its original spelling.',
    source: tcpSource('A49244'), tcp: ['A49244'], regularise: true, sigFirst: true, chunk: 45000,
    witness: ['gracetruthgrowth00love'],
    fix: (b) => {
      const dup = b.chapters.filter((c) => /^Sermon XIII\b/.test(c.title));
      if (dup.length === 2) dup[1].title = dup[1].title.replace('Sermon XIII', 'Sermon XIV');
      for (const c of b.chapters) c.title = c.title.replace(/^Sermon ([IVX]+)\.? (?:at|At) Lawrence J\w*,? London\.? ?/, 'Sermon $1. Preached at St Lawrence Jewry, ').replace(/\.? ?This was the last Sermon.*$/, '');
    },
    parts: [{ tcp: 'A49244', chapters: [
      { path: '1.3', title: 'To the Christian Reader' },
      ...Array.from({ length: 15 }, (_, i) => ({ path: `2.${i + 1}` })),
      { path: '2.16', title: 'A Funeral Sermon, the Last Sermon He Preached' },
    ] }],
  },
  {
    id: 'janeway-heaven-upon-earth', kind: 'tcp', title: 'Heaven upon Earth, or The Best Friend in the Worst of Times', author: 'James Janeway', year: 1671, category: 'puritan',
    description: 'Janeway’s exhortation from Job 22:21, “Acquaint now thyself with him, and be at peace”, written after the plague and the fire of London: what acquaintance with God is, motives drawn from what a friend God is, from its effects and from the danger of strangeness to him, and twelve directions for getting acquainted with God. From the first edition of 1671, in its original spelling.',
    source: tcpSource('A87500'), tcp: ['A87500'], regularise: true, sigFirst: true, chunk: 32000,
    witness: ['heavenuponeartho00janeuoft'],
    parts: [{ tcp: 'A87500', chapters: [
      { path: '1.2', title: 'The Epistle to the Reader' },
      { path: '2.1', split: true, introTitle: 'The Text Opened', titles: [
        'The Doctrine: What Acquaintance with God Is, and That It Is Man’s Duty', 'Use I. Wonder at the Condescension of God', 'Use II. Judge Rightly of Our Own Excellency', 'Use III. Examine Whether You Are Acquainted with God',
        'An Exhortation to Acquaintance with God', 'The First Head of Motives: What a Friend God Is', 'The Second Head of Motives: The Effects of Acquaintance with God', 'The Third Head of Motives: The Danger of Strangeness to God',
        ...JANEWAY_DIRECTIONS.map((t, i) => `Direction ${roman(i + 1)}. ${t}`), 'The Conclusion'] },
    ] }],
  },
);

// ═════════════════════════════ main ═════════════════════════════
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = buildTcp(spec);
  else if (spec.kind === 'ccel') book = buildCcel(spec);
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
