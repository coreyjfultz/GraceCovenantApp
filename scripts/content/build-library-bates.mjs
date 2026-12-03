#!/usr/bin/env node
/**
 * build-library-bates.mjs — William Bates (1625–1699) for the Library, from EEBO-TCP.
 * The TCP converter is copied from build-library-puritans-3.mjs (which exports nothing); the
 * OCR, Gutenberg and CCEL builders it also carries are left out, as nothing here needs them.
 *
 *   node scripts/content/build-library-bates.mjs <rawDir> [--only id,id] [--out-dir dir]
 *   node scripts/content/build-library-bates.mjs <rawDir> --outline <tcpId> [--peek path [--heads [--short] [--range a-b]]]
 *
 *   <rawDir>      where the downloaded sources are kept: <id>.xml (TCP; tcp/<id>.xml is also
 *                 accepted), ia/<id>.txt (archive.org OCR of later editions, used only as witnesses
 *                 to fill gaps), gut/ (Gutenberg texts for the spelling vocabulary). Missing files are
 *                 downloaded there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --outline id  print the division tree of a TCP (XML) source and exit; with --peek, the
 *                 opening blocks of each division, or with --heads its headings (--short: and short
 *                 paragraphs; --range a-b: those blocks in full)
 *
 * Text: Text Creation Partnership (EEBO-TCP) TEI transcriptions of the first editions, public
 * domain (CC0): long s → s, abbreviation strokes expanded, u/v, i/j and vv regularised, "THe"-style
 * drop capitals mended; letters the transcribers could not read restored from the text's own
 * vocabulary when exactly one reading fits, or from a witness (the OCR of a later public-domain
 * edition: the 1815 Whole Works, and 18th–19th-century reprints of single works) when the
 * surrounding words agree exactly; otherwise shown as "[…]". Greek and Hebrew, which the TCP does
 * not transcribe, are shown as "[Greek]" / "[Hebrew]". Marginal notes, printers' advertisements,
 * errata, tables and indexes are dropped. Spelling otherwise stays as printed.
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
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
const tcpSrc = (id) => (existsSync(join(RAW, 'tcp', `${id}.xml`)) ? join(RAW, 'tcp', `${id}.xml`) : rawPath(`${id}.xml`, `https://raw.githubusercontent.com/textcreationpartnership/${id}/master/${id}.xml`));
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
        const at = out.length;
        for (const b of inner) out.push(typeof b === 'string' ? { t: 'q', text: b } : b);
        // (Bates) a printed argument is never a chapter's epigraph
        if (c.name === 'argument') for (const b of out.slice(at)) if (b.t === 'q') b.arg = true;
        if (bibl && !inner.length) push({ t: 'q', text: bibl });
        // (Bates) the reference printed over a sermon's text: kept with it, for the epigraph
        else if (bibl && out[at] && typeof out[at] === 'object') out[at].ref = bibl;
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
  let k = 0, seen = 0;
  for (const x of chapter.blocks) {
    // (Bates) an anchor's optional third member: how many earlier matches to pass over
    if (k < anchors.length && new RegExp(anchors[k][0], 'i').test(textOf(x)) && seen++ >= (anchors[k][2] || 0)) {
      seen = 0;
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
    if (spec.sigFirst && c.blocks[0]?.t === 'q' && !c.blocks[0].arg && !c.noSig) {
      const f = c.blocks[0];
      c.blocks[0] = { t: 'sig', text: f.ref ? `“${f.text.replace(/^[“"‘']+|[”"’']+$/g, '').replace(/[,;:]$/, '.')}” — ${fmtRef(f.ref)}` : f.text };
    }
    for (const x of c.blocks) if (typeof x === 'object') { delete x.arg; delete x.ref; }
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

/** A witness text for witnessFill: an archive.org OCR id, or "tcp:<id>" (another TCP transcription). */
function witnessSrc(id) {
  if (id.startsWith('tcp:')) {
    const out = join(RAW, 'work', `witness-${id.slice(4)}.txt`);
    if (!existsSync(out)) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, tcpVocabSource(tcpSrc(id.slice(4)))); }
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


// ═════════════════════════════ the books ═════════════════════════════
const tcpSource = (id) => `https://github.com/textcreationpartnership/${id}`;
// "HEB. 2.15." → "Hebrews 2:15", "Psal. CXXX. 4." → "Psalm 130:4"
const BOOK_NAMES = { gen: 'Genesis', exod: 'Exodus', deut: 'Deuteronomy', job: 'Job', ps: 'Psalm', psa: 'Psalm', psal: 'Psalm', psalm: 'Psalm', prov: 'Proverbs', eccl: 'Ecclesiastes', eccles: 'Ecclesiastes', isa: 'Isaiah', jer: 'Jeremiah', lam: 'Lamentations', ezek: 'Ezekiel', dan: 'Daniel', hos: 'Hosea', mic: 'Micah', mal: 'Malachi', mat: 'Matthew', matt: 'Matthew', matth: 'Matthew', mark: 'Mark', luke: 'Luke', luk: 'Luke', joh: 'John', john: 'John', act: 'Acts', acts: 'Acts', rom: 'Romans', cor: 'Corinthians', gal: 'Galatians', eph: 'Ephesians', phil: 'Philippians', col: 'Colossians', thess: 'Thessalonians', tim: 'Timothy', tit: 'Titus', heb: 'Hebrews', jam: 'James', pet: 'Peter', rev: 'Revelation' };
function fmtRef(r) {
  const m = /^\s*(?:([123]|I{1,3})\s*)?([A-Za-z]+)\.?\s*([IVXLCivxlc]+|\d+)[.,:]?\s*(?:v(?:er|erse)?\.?\s*)?(\d+)(?:\s*[-–,]\s*(\d+))?/.exec(r);
  const name = m && BOOK_NAMES[m[2].toLowerCase()];
  if (!name) return r.replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
  const n = m[1] ? (/^\d$/.test(m[1]) ? m[1] : String(m[1].length)) + ' ' : '';
  const ch = /^\d+$/.test(m[3]) ? m[3] : fromRoman(m[3]);
  return `${n}${name} ${ch}:${m[4]}${m[5] ? '–' + m[5] : ''}`;
}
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
// ───────────── 1. The Harmony of the Divine Attributes (1674) ─────────────
// Chapter subjects are taken from the printed arguments, which stay at the head of each chapter.
const HARMONY = [
  'Man’s Primitive State, and the Covenant of Works', 'The Fall of Man', 'All Mankind Involved in Adam’s Guilt and Corruption', 'The Impossibility of Man’s Recovery by His Natural Power',
  'The Divine Wisdom in the Contrivance of Man’s Redemption', 'Inferences: Praise Due for the Revelation of the Gospel, and the Study of It', 'The Gospel to Be Believed and Cordially Accepted',
  'The Mercy of God Glorified in Our Redemption: Its Freeness', 'The Greatness of Redeeming Love', 'Divine Mercy Magnified in the State to Which Man Is Advanced',
  'Redeeming Love Deserves Our Highest Admiration and Thankfulness', 'Divine Justice Concurs with Mercy in Our Redemption', 'Divine Justice Declared and Glorified in the Death of Christ',
  'The Completeness of Christ’s Satisfaction', 'Inferences: The Evil of Sin, and the Necessity of Complying with the Gospel', 'The Holiness of God Glorified in Our Redemption',
  'The Perfection of Christ’s Laws, Compared with Moses and the Philosophers', 'The Example of Christ, and the Spirit of Holiness', 'The Completeness of Our Recovery by Jesus Christ',
  'The Divine Power Glorified in Our Redemption', 'The Divine Power Glorified in the Conversion of the World', 'The Divine Power a Proof of the Truth of the Christian Religion',
  'The Truth of God Glorified in Our Redemption',
];
BOOKS.push({
  id: 'bates-harmony-of-the-divine-attributes', kind: 'tcp', title: 'The Harmony of the Divine Attributes in the Contrivance and Accomplishment of Man’s Redemption', author: 'William Bates', year: 1674, category: 'puritan',
  description: 'Bates’s masterpiece: after showing man’s fall and his utter inability to recover himself, he traces how the wisdom, mercy, justice, holiness, power and truth of God each shine and agree in the redemption of sinners by the Lord Jesus Christ, with practical inferences from each. From the first edition of 1674, in its original spelling.',
  source: tcpSource('A26796'), tcp: ['A26796'], regularise: true, chunk: 45000,
  witness: ['harmonyofdivinea00bat', 'harmonyofdivinea00bate_0'],
  parts: [{ tcp: 'A26796', chapters: [
    { path: '1.2', title: 'The Preface' },
    ...HARMONY.map((t, i) => ({ path: `2.${i + 1}`, title: `Chapter ${roman(i + 1)}. ${t}` })),
  ] }],
});

// ───────────── 2. The Four Last Things (1691) ─────────────
// The first edition runs each discourse on without divisions; it is cut where the 1700 Works
// (followed by the 1815 and 1826 reprints) begins its chapters, and the chapters named after them.
const anchored = (prefix, first, rest) => ({ title: `${prefix}, Chapter I. ${first}`, anchors: rest.map(([re, t], i) => [re, `${prefix}, Chapter ${roman(i + 2)}. ${t}`]) });
BOOKS.push({
  id: 'bates-four-last-things', kind: 'tcp', title: 'The Four Last Things: Death, Judgment, Heaven, Hell', author: 'William Bates', year: 1691, category: 'puritan',
  description: 'Four discourses, “practically considered and applied”: on Hebrews 2:15, how Christ frees his people from the fear of death; on Acts 17:31, the certainty and righteousness of the last judgment; on Psalm 16:11, the fulness of joy in God’s presence, with a long application on choosing and seeking heaven; and on Mark 9:48, the extremity and eternity of the punishment of hell. From the first edition of 1691, in its original spelling.',
  source: tcpSource('A26786'), tcp: ['A26786'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['fourlastthingsde00bate', 'fourlastthingsna00bate', 'wholeworksrevwb00bategoog'],
  parts: [{ tcp: 'A26786', chapters: [
    { path: '1.2', title: 'Dedication to Rachel, Lady Russell' },
    { path: '2.1', ...anchored('Of Death', 'The Entrance of Death into the World', [
      ['^II\\. The next Thing to be considered is, What the fear of Death', 'The Fear of Death'],
      ['^III\\. I now come to shew how the Death of Christ frees us', 'The Fear of Death Removed by the Death of Christ'],
      ['^Before I proceed to the third Head, I shall resolve a Question', 'Why Believers Die, and the Certainty of Their Resurrection'],
      ['^The fourth General to be considered is, the Persons', 'Who Are Delivered by Christ from the Fear of Death'],
      ['^To apply this Point, let us', 'Application: Our Obligations to Our Redeemer'],
      ['^4\\. How incongruous is it to delay', 'Application: The Folly of Delaying Reconciliation with God'],
      ['^2\\. The careful preserving our selves from wilful presumptuous Sins', 'Application: How Death Is Made Comfortable, and How Christians Should Die'],
    ]) },
    { path: '2.3', ...anchored('Of Judgment', 'The Reasonableness of a Judgment to Come, and the Person of the Judge', [
      ['^I will now proceed to illustrate and prove the main Point', 'The Equity of the Divine Law'],
      ['^We are next to consider the Sanction of the Law', 'Eternal Death the Just Penalty of the Law'],
      ['^II\\. I shall now proceed to consider the Evidence of the Facts', 'The Evidence Produced in Judgment, and the Impartiality of the Sentence'],
      ['^I shall now come to apply this great Doctrine', 'Application: The Belief of the Judgment to Come Confirmed and Applied'],
      ['^7\\. The Consideration of Eternal Judgment should be a powerful Incentive', 'Application: Preparing for the Judgment'],
    ]) },
    { path: '2.5', ...anchored('Of Heaven', 'The Enjoyment of the Divine Presence in Heaven', [
      ['^This will appear by considering whatever is requisite', 'The Perfection of Heavenly Happiness'],
      ['^To unfold this more particularly', 'The Vision of God'],
      ['^2\\. I will consider the blessed Effects of the Vision of God', 'The Effects of the Vision of God upon the Saints'],
      ['^3\\. Union with God by Knowledg and Love', 'Union with God by Knowledge and Love'],
      ['^4\\. In Heaven the innumerable Company of Angels', 'The Communion of the Saints, and the Eternity of Their Joy'],
      ['^The Application\\.?$', 'Application: The Folly of Refusing Such Happiness'],
      ['^2\\. The Means of our obtaining Heaven are to be considered', 'Application: The Holiness Required of All Who Will Enjoy God'],
      ['^I shall now proceed to consider more particularly what is requisite', 'Application: Faith in the Redeemer, and the Sincere Choice of Heaven'],
      ['^Secondly, The choice of Eternal Felicity must be early', 'Application: The Choice of Heaven Must Be Early and Constant'],
      ['^I shall now come to the Directions how to fix our Choice aright', 'Application: Directions to Fix Our Choice Aright'],
      ['^I shall proceed to shew further what is necessary to direct us', 'Application: Faith and Consideration Necessary to a Right Choice'],
      ['^I shall now take a particular view of those Objects', 'Application: The World and Heaven Compared'],
      ['^To encourage us to seek the Kingdom of Heaven, I shall propound', 'Application: Further Motives, and Prayer for the Spirit'],
    ]) },
    { path: '2.7', ...anchored('Of Hell', 'The Extremity of Future Punishment', [
      ['^2\\. The Eternity of their Misery makes it', 'The Eternity of Future Punishment'],
      ['^I shall now draw some practical In', 'Application: Practical Inferences'],
    ]) },
  ] }],
  fix: (b) => { const c = b.chapters.find((x) => /^Of Hell, Chapter III/.test(x.title)); if (['q', 'sig'].includes(c.blocks[0].t)) c.blocks[0] = c.blocks[0].text; },
});
// ───────────── 3. Spiritual Perfection Unfolded and Enforced (1699) ─────────────
const PERFECTION = [
  'The Text Opened: Cleansing from the Pollutions of the Flesh', 'Anger, Covetousness, and the Lust of the Eyes', 'Pride', 'Pollutions of the Spirit: Infidelity, Hypocrisy and Envy',
  'The Perfection of Holiness', 'Faith, the First Principle of Perfection', 'The Power of Faith to Overcome All That Opposes Our Salvation', 'Love, the Leading Affection',
  'Hope and Fear', 'The Promise That God Will Be Our Father, a Motive to Perfect Holiness', 'Signs of Excellent Holiness', 'The Means of Rising to Perfection: Faith, Prayer and the Word',
  'Continual Watchfulness',
];
BOOKS.push({
  id: 'bates-spiritual-perfection', kind: 'tcp', title: 'Spiritual Perfection Unfolded and Enforced', author: 'William Bates', year: 1699, category: 'puritan',
  description: 'Bates’s last book, on 2 Corinthians 7:1, “let us cleanse ourselves from all filthiness of the flesh and spirit, perfecting holiness in the fear of God”: the sins of flesh and spirit to be purged — sensuality, anger, covetousness, pride, infidelity, hypocrisy and envy — the nature of evangelical perfection, the graces of faith, love, hope and fear in which it consists, the promises that urge it, its signs, and the means of rising to it. From the first edition of 1699, in its original spelling.',
  source: tcpSource('A26810'), tcp: ['A26810'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['spiritualperfect00bate', 'wholeworksrevwb00unkngoog'],

  parts: [{ tcp: 'A26810', chapters: [
    { path: '1.3', title: 'The Preface' },
    ...PERFECTION.map((t, i) => ({ path: `2.${i + 1}`, title: `Chapter ${roman(i + 1)}. ${t}` })),
  ] }],
});

// ───────────── 4. The Great Duty of Resignation (1684) ─────────────
// One continuous discourse in the first edition: divided where the author passes to a new head.
BOOKS.push({
  id: 'bates-duty-of-resignation', kind: 'tcp', title: 'The Great Duty of Resignation to the Divine Will in Afflictions', author: 'William Bates', year: 1684, category: 'puritan',
  description: 'On Matthew 26:39, “not as I will, but as thou wilt”: from the example of our suffering Saviour in Gethsemane, what entire resignation to the will of God under the sharpest afflictions allows and requires, the arguments for it from God’s sovereignty, righteousness, power, fatherly love and wisdom, motives from Christ and the suffering saints, and seven directions for attaining it. From the first edition of 1684, in its original spelling.',
  source: tcpSource('A26794'), tcp: ['A26794'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['wholeworksrevwb00unkngoog'],
  parts: [{ tcp: 'A26794', chapters: [
    { path: '1.3', title: 'The Preface' },
    { path: '2.1', title: 'The Text Opened, and What Is Consistent with Resignation', anchors: [
      ['^Secondly; I shall now proceed to explicate what is included', 'What Is Implied in Resignation'],
      ['^I shall now propound the Arguments that will clearly convince', 'Arguments for Resignation: God’s Right, Righteousness, Power and Fatherly Love'],
      ['^Fifthly; The infinite Wisdom of God orders', 'The Wisdom of God Orders All Things for the Best'],
      ['^First; by way of Reproof', 'Application: Reproof, and the Example of Our Suffering Saviour'],
      ['^Secondly; The Consideration of the Suffering Saints', 'Motives from the Suffering Saints, and from Our Own Perfection and Felicity'],
      ['^Secondly; To these Motives I shall add some Directions', 'Directions for the Performance of This Duty'],
    ] },
  ] }],
});

// ───────────── 5. Sermons of the Forgiveness of Sins, on Psalm 130:4 (1696) ─────────────
BOOKS.push({
  id: 'bates-forgiveness-of-sins', kind: 'tcp', title: 'The Forgiveness of Sins: Sermons upon Psalm 130:4', author: 'William Bates', year: 1696, category: 'puritan',
  description: 'Sermons on Psalm 130:4, “But there is forgiveness with thee, that thou mayest be feared”: what forgiveness contains, that it is God’s prerogative and that he is ready to forgive on the gracious terms of the gospel, the extent and entireness of his pardon, and the uses — a caution against abusing it, comfort for wounded consciences, confession of sin, forgiving others, and thankfulness. From the first edition of 1696, in its original spelling.',
  source: tcpSource('A26806'), tcp: ['A26806'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['wholeworksrevwb00unkngoog'],
  parts: [{ tcp: 'A26806', chapters: [
    { path: '2.1', title: 'The Text Opened, and What Is Contained in Forgiveness', anchors: [
      ['^2\\. I shall next demonstrate, that Forgiveness belongs to God', 'Forgiveness the Prerogative of God'],
      ['^2dly\\. God is ready to forgive', 'God Is Ready to Forgive: The Gracious Terms of the Gospel'],
      ['^3\\. That God is ready to forgive, is fully proved', 'Further Proofs That God Is Ready to Forgive'],
      ['^3\\. I now come to the third general Head', 'God Is Abundant in Forgiveness'],
      ['^The APPLICATION\\.?$', 'Application: A Caution against Abusing This Doctrine, and Comfort for the Wounded in Spirit'],
      ['^3dly\\. Let us be excited to seek the pardoning Mercy', 'Application: Seeking Pardon by the Confession of Sin'],
      ['^2\\. Our pardoning the Offences of others', 'Application: Forgiving Others, and Thankfulness for Pardon'],
    ] },
  ] }],
});

// ───────────── 6. The Soveraign and Final Happiness of Man (1680) ─────────────
// Not built by default: three quarters of it was taken over by Bates into the Application of
// "Of Heaven" in The Four Last Things (1691), which the library has. `--only` builds it.
const FINAL_HAPPINESS = [
  'The False Happiness Men Pursue, and Rules for Finding the True', 'The Revelation of Man’s Final Happiness in the Gospel', 'The Causes of Heavenly Happiness, and the Holiness Required for It',
  'Faith in the Redeemer, and the Sincere Choice of Heaven', 'The Choice of Heaven Must Be Early', 'The Choice of Heaven Must Be Constant',
  'How Men Are Induced to Choose a False Happiness: Directions for Our Choice', 'A Steadfast Belief of Eternal Things', 'Consideration Requisite to a Wise Choice',
  'The Objects of Consideration', 'Further Motives: God Desires the Happiness of Men', 'The Threatening of Hell', 'The Last Direction: Earnest Prayer for the Spirit',
];
BOOKS.push({
  id: 'bates-final-happiness-of-man', kind: 'tcp', skip: true, title: 'The Sovereign and Final Happiness of Man, with the Effectual Means to Obtain It', author: 'William Bates', year: 1680, category: 'puritan',
  description: 'Bates on the true end of man: the false happiness most men pursue, the clear revelation of heavenly blessedness in the gospel, the mercy of God and the obedience of Christ as its causes, and the holiness, faith, and early, sincere and constant choice required of all who would obtain it, with directions and motives for making that choice. From the first edition of 1680, in its original spelling.',
  source: tcpSource('A26808'), tcp: ['A26808'], regularise: true, chunk: 45000,
  witness: ['tcp:A26786'],
  // the printed arguments are set as headings here: shown as each chapter's summary
  fix: (b) => { for (const c of b.chapters) if (c.blocks[0]?.t === 'h' && c.blocks[0].text.length > 80) c.blocks[0] = { t: 'q', text: c.blocks[0].text }; },
  parts: [{ tcp: 'A26808', chapters: [
    { path: '1.2', title: 'The Preface' },
    ...FINAL_HAPPINESS.map((t, i) => ({ path: `2.${i + 1}`, title: `Chapter ${roman(i + 1)}. ${t}` })),
  ] }],
});

// ───────────── 7. The Danger of Prosperity (1685) ─────────────
BOOKS.push({
  id: 'bates-danger-of-prosperity', kind: 'tcp', title: 'The Danger of Prosperity', author: 'William Bates', year: 1685, category: 'puritan',
  description: 'Sermons on Proverbs 1:32, “the prosperity of fools shall destroy them”: how prosperity abused feeds the lusts and passions, breeds neglect of God, exposes to Satan, defeats the means of grace and makes men shrink from suffering for Christ; the folly and certain ruin of prosperous sinners; and rules for using prosperity well. From the first edition of 1685, in its original spelling.',
  source: tcpSource('A26784'), tcp: ['A26784'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['fourlastthingsde00bate', 'wholeworksrevwb00unkngoog'],
  parts: [{ tcp: 'A26784', chapters: [
    { path: '1.2', title: 'The Preface' },
    { path: '2.1', title: 'The Text Opened', anchors: [
      ['^1\\. Prosperity is the continual Incentive', 'Prosperity Inflames the Passions, and Inclines Sinners to Neglect God'],
      ['^3\\. Prosperity exposes dangerously to the tempting Power of Satan', 'Prosperity Exposes Men to Satan’s Temptations, and to Corrupting Others'],
      ['^4\\. The Prosperity of Sinners usually renders the means of Grace ineffectual', 'Prosperity Renders the Means of Grace Ineffectual'],
      ['^5\\. Prosperity renders Men averse from suffering', 'Prosperity Makes Men Averse to Suffering for Christ, and to Repentance'],
      ['^The second thing to be consider.d, is the Folly', 'The Folly of Prosperous Sinners'],
      ['^3\\. We are to consider the Justice, the certainty', 'The Justice, Certainty and Heaviness of Their Destruction'],
      ['^It now follows, that by Application', 'Application: Inferences from the Doctrine'],
      ['^In the last place, from hence we should be warned', 'Application: Rules for Using Prosperity Aright'],
    ] },
  ] }],
});

// ───────────── 8. The Sure Trial of Uprightness (1689) ─────────────
BOOKS.push({
  id: 'bates-sure-trial-of-uprightness', kind: 'tcp', title: 'The Sure Trial of Uprightness', author: 'William Bates', year: 1689, category: 'puritan',
  description: 'Sermons on Psalm 18:23, “I was also upright before him, and I kept myself from mine iniquity”: that keeping oneself from one’s own peculiar sin is an undeceiving evidence of sincerity — how that sin may be found out from temperament, age, calling, condition, company and times, and from its effects — with motives and means for mortifying it. From the first edition of 1689, in its original spelling.',
  source: tcpSource('A26811'), tcp: ['A26811'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['fourlastthingsde00bate', 'wholeworksrevwb00unkngoog'],
  parts: [{ tcp: 'A26811', chapters: [
    { path: '1.3', title: 'The Preface' },
    { path: '2.1', title: 'The Text Opened, and the Doctrine', anchors: [
      ['^1\\. What Sin may be denominated a Man.s own', 'How a Man’s Own Sin Is Found Out: The Temper of the Body and the Ages of Life', 1],
      ['^2\\. I shall now consider the moral Causes of habitual Sins', 'How a Man’s Own Sin Is Found Out: His Calling, Condition, Company and Times'],
      ['^2\\. I come to show how the peculiar Sin may be discovered from its Effects', 'How a Man’s Own Sin Is Discovered from Its Effects'],
      ['^2\\. I will now consider what the preserving himself', 'What Keeping Oneself from One’s Own Sin Implies, and How It Proves Uprightness'],
      ['^The APPLICATION\\.?$', 'Application: Judging Ourselves by This Rule'],
      ['^2\\. Let us be excited to keep our selves with all Diligence', 'Application: Motives to Keep Ourselves from Our Own Sin'],
      ['^4\\. Consider how dearly our Sins cost our Saviour', 'Application: Christ’s Sufferings, the Reward of Uprightness, and the Woeful Effects of Sin'],
      ['^I shall now propound the Means that are requisite', 'Application: Means of Preserving Ourselves from Our Own Sins'],
    ] },
  ] }],
});

// ───────────── 9. Considerations of the Existence of God and of the Immortality of the Soul (1676) ─────────────
const EXISTENCE = [
  'The Being of God Proved from the Frame of the World', 'The Air, the Winds, the Sea and the Earth', 'The Body and Soul of Man', 'The World Not Made by Chance, nor by the Necessity of Nature',
  'The Beginning of the World', 'The Belief of a Deity No Political Invention', 'The Duties of Reasonable Creatures to Their Maker', 'The Immortality of the Soul: Its Spiritual Nature',
  'The Acts of the Will Prove the Soul Spiritual', 'The Moral Arguments for the Soul’s Immortality', 'The Justice of God an Argument of Future Recompences', 'Further Arguments for Future Recompences',
  'What Influence the Doctrine of a Future State Should Have upon Our Practice',
];
BOOKS.push({
  id: 'bates-existence-of-god', kind: 'tcp', title: 'Considerations of the Existence of God and of the Immortality of the Soul', author: 'William Bates', year: 1676, category: 'puritan',
  description: 'Bates’s apologetic “for the cure of infidelity”: the being of God proved from the frame of the world and of man, from the beginning of the world and the universal consent of mankind; the immortality of the soul from its spiritual nature and from the moral arguments of God’s justice; and the influence the belief of future recompences should have upon our lives. From the first edition of 1676, in its original spelling.',
  source: tcpSource('A26782'), tcp: ['A26782'], regularise: true, chunk: 45000,
  witness: ['wholeworksrevwb01bategoog'],
  parts: [{ tcp: 'A26782', chapters: [
    { path: '1.2', title: 'The Preface' },
    ...EXISTENCE.map((t, i) => ({ path: `2.${i + 1}`, title: `Chapter ${roman(i + 1)}. ${t}` })),
  ] }],
});

// ───────────── 10. The funeral sermon for Richard Baxter (1692) ─────────────
BOOKS.push({
  id: 'bates-funeral-sermon-for-baxter', kind: 'tcp', title: 'A Funeral Sermon for Mr. Richard Baxter, with an Account of His Life', author: 'William Bates', year: 1692, category: 'biography',
  description: 'Bates’s sermon at the funeral of his friend Richard Baxter (died 8 December 1691), on Luke 23:46, “Father, into thy hands I commend my spirit” — the ground and blessedness of the saints’ committing their souls to God — followed by his account of Baxter’s life, ministry at Kidderminster, writings, graces, last sickness and dying words. From the first edition of 1692, in its original spelling.',
  source: tcpSource('A26788'), tcp: ['A26788'], regularise: true, sigFirst: true, chunk: 45000,
  witness: ['funeralsermonfor00bate', 'wholeworksrevwb01bategoog'],
  parts: [{ tcp: 'A26788', chapters: [
    { path: '1.2', title: 'Dedication to Sir Henry Ashurst' },
    { path: '2.1', title: 'The Sermon: Committing the Soul into the Hands of God', anchors: [
      ['^The Application\\.?$', 'The Application'],
      ['^I have now finisht my Discourse upon the Text', 'An Account of the Life and Death of Mr. Richard Baxter'],
      ['^Postscript\\.?$', 'Postscript'],
    ] },
  ] }],
});


// ═════════════════════════════ main ═════════════════════════════
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = buildTcp(spec);
  else throw new Error(`unknown kind ${spec.kind}`);
  if (spec.chunk) book.chapters = chunkLong(book.chapters, spec.chunk);
  // stray marks of marginal notes ("*") left in the running text
  // (Bates) and a raised point printed for a full stop ("evil·") or as a stray mark (" · ")
  mapBlocks(book, (x) => { const t = textOf(x).replace(/(^|\s)\*+(?=\s|$)/g, '$1').replace(/(?<=[a-z])·(?=\s|$)/g, '.').replace(/\s·\s/g, ' ').replace(/\s{2,}/g, ' ').trim(); return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null; });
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
