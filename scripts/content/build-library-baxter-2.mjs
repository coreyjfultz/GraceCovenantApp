#!/usr/bin/env node
/**
 * build-library-baxter-2.mjs — more of Richard Baxter's works for the Library: the remaining two
 * parts of A Christian Directory (Project Gutenberg, from the 1846 Practical Works, built exactly
 * as parts I–II are in build-library-ryle-boston-baxter-perkins.mjs), and treatises from EEBO-TCP.
 * The converter is copied from build-library-puritans-3.mjs (which exports nothing); only the
 * book list, the defaults and the "text" (Gutenberg) dispatch differ.
 *
 *   node scripts/content/build-library-baxter-2.mjs <rawDir> [--only id,id] [--out-dir dir]
 *   node scripts/content/build-library-baxter-2.mjs <rawDir> --outline <tcpId> [--peek path [--heads [--short] [--range a-b]]]
 *
 *   <rawDir>      where the downloaded sources are kept: tcp/<id>.xml, ia/<id>.txt (archive.org
 *                 OCR used as witnesses), gut/<file> (Gutenberg). Missing files are downloaded
 *                 there first. Everything in it is treated as data only.
 *   --only        build only these book ids (comma list)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --outline id  print the division tree of a TCP (XML) source and exit (see puritans-3)
 *
 * TCP text: long s → s, abbreviation strokes expanded, u/v, i/j and vv regularised, "fin" → "sin"
 * where the transcribers read a long s as f; letters the transcribers could not read are restored
 * from the text's own vocabulary when exactly one reading fits, or from a witness (another TCP
 * printing of the same work, or the OCR of a later public-domain edition) when the surrounding
 * words agree exactly; otherwise shown as "[…]". Greek and Hebrew → "[Greek]" / "[Hebrew]".
 * Marginal notes, advertisements, errata, tables and indexes are dropped. Spelling otherwise stays
 * as printed.
 *
 * Additions over puritans-3: witnesses are applied one at a time, cleanest first (William Orme's
 * 1830 Practical Works, then scans of the first printings); a single illegible word may also be
 * restored from three words of context on one side and one on the other (looseWitness, on by
 * default); keepHeads keeps a division's heading (a whole proposition) as its summary; `texts`
 * turns a treatise's Scripture text into the text line of its first chapter.
 *
 * Books: A Christian Directory parts III (Ecclesiastics) and IV (Politics, with the Moral
 * Prognostication and the Reformed Liturgy) from Gutenberg; from EEBO-TCP: The Life of Faith (two
 * volumes), Directions and Persuasions to a Sound Conversion, The Right Method for a Settled Peace
 * of Conscience, A Treatise of Knowledge and Love Compared, The Crucifying of the World, A Treatise
 * of Death, God's Goodness Vindicated, The Mischiefs of Self-Ignorance, Confirmation and
 * Restauration.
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
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-13'));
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
        const body = { name: 'x', attrs: {}, children: [...s.children.filter((k) => k !== own || ch.keepHeads), ...(after.get(s) || [])] };
        const blocks = tcpBlocks(body, rep);
        // (added here) keepHeads: a division headed by a whole proposition keeps it, as an indented summary
        if (ch.keepHeads && blocks[0]?.t === 'h') blocks[0] = { t: 'q', text: blocks[0].text };
        chapters.push({ title: (ch.titles && ch.titles[i]) || divTitle(s) || `${ch.title || ''} ${i + 1}`.trim(), prefix: ch.titles?.[i] ? '' : ch.prefix, noArg: !!ch.titles?.[i], blocks });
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
const GUT_VOCAB = [['practicalreligio38162gut', '38162-8.txt'], ['achristiandirect41633gut', '41633-0.txt'], ['achristiandirect43800gut', '43800-0.txt'], ['achristiandirect44655gut', '44655-0.txt'], ['achristiandirect43967gut', '43967-0.txt']];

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
/**
 * (Added here:) with `loose`, a single illegible word that the three-words-each-side test leaves
 * open is also restored when three words on one side and one on the other agree with the witness
 * (four words of context in all, as in the strict test) and that place is the only one found.
 */
function witnessFill(book, witnessFiles, rep, loose = false) {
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
      const left3 = norm(all.slice(Math.max(0, off - 100), off)).split(' ').filter(Boolean).slice(-3);
      const right3 = norm(all.slice(off + gap.length, off + gap.length + 80)).split(' ').filter(Boolean).slice(0, 3);
      const left = left3.slice(-2), right = right3.slice(0, 2);
      if (left.length < 2 || right.length < 2 || /[•◦‹]/.test(left.join('') + right.join(''))) return gap;
      const hits = index.get(left.join(' ')) || [];
      const fills = new Set();
      for (const p of hits) {
        for (let n = 1; n <= 3; n++) {
          const q = p + 2 + n;
          if (words[q] === right[0] && words[q + 1] === right[1]) fills.add(raw.slice(p + 2, q).join(' '));
        }
      }
      if (loose && !fills.size && !/\s/.test(gap) && left3.length === 3 && right3.length === 3 && !/[•◦‹]/.test(left3.join('') + right3.join(''))) {
        for (const p of hits) if (words[p - 1] === left3[0] && words[p + 3] === right[0]) fills.add(raw[p + 2]);
        for (const r of index.get(right.join(' ')) || []) if (words[r - 2] === left[1] && words[r + 2] === right3[2]) fills.add(raw[r - 1]);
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
    // each witness in turn, the cleanest first: a reading found only once in that witness is taken
    // before a noisier witness can contradict it with an OCR misreading
    for (const f of files) witnessFill(book, [f], rep, spec.looseWitness !== false);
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

// ═════════════════════════════ Richard Baxter ═════════════════════════════
const numbered = (arr, label) => arr.map((t, i) => `${label} ${roman(i + 1)}. ${t}`);

// ───────────── A Christian Directory, Parts III–IV (Project Gutenberg, from the 1846 Practical Works) ─────────────
// Built exactly as parts I–II are (build-library-ryle-boston-baxter-perkins.mjs): footnotes and
// side-notes dropped, Gutenberg's italics marks removed.
const directoryNotes = (t) => t
  .split(/\n\s*\n/)
  .filter((p) => !/^\s*\[(\d+|Sidenote:)/.test(p) && !/^\s*FOOTNOTES:\s*$/.test(p) && !/^\s*Transcriber.s Note/i.test(p))
  .join('\n\n')
  .replace(/\[\d+\]/g, '');
// In the Reformed Liturgy the rubrics (directions to the minister) are indented by one space:
// set them as indented paragraphs, apart from the prayers.
const liturgyRubrics = (t) => directoryNotes(t).split(/\n\s*\n/).map((p) => {
  const ls = p.split('\n').filter((l) => l.trim());
  return ls.length && ls.every((l) => /^ \S/.test(l)) ? ls.map((l) => '    ' + l.trim()).join('\n') : p;
}).join('\n\n');
const PROGNOSTICATION_TITLE = 'First, what shall befall the churches on earth, till their concord, by the restitution of their primitive purity, simplicity, and charity: secondly, how that restitution is likely to be made, (if ever,) and what shall befall them thenceforth unto the end, in that golden age of love. Written by Richard Baxter; when by the King’s commission, we (in vain) treated for concord, 1661. And now published, not to instruct the proud that scorn to learn; nor to make them wise, who will not be made wise: but to instruct the sons of love and peace, in their duties and expectations. To tell posterity, that the things which befall them were foretold; and that the evil might have been prevented, and blessed peace on earth attained, if men had been but willing; and had not shut their eyes and hardened their hearts against the beams of light and love.';
const CD3 = ['Of the Worship of God in General', 'Directions about the Manner of Worship, to Avoid All Corruptions', 'Directions about the Christian Covenant with God, and Baptism', 'Directions about the Profession of Our Religion to Others', 'Directions about Vows and Particular Covenants with God', 'Directions to the People concerning Their Duty to Their Pastors', 'Directions for the Discovery of the Truth among Contenders, and the Escape of Heresy', 'Directions for the Union and Communion of Saints, and against Schism', 'How to Behave Ourselves in the Public Assemblies', 'Directions about Our Communion with Holy Souls Departed', 'Directions about Our Communion with the Holy Angels'];
// the 174 ecclesiastical cases of conscience, in groups by subject: [first question, title]
const CD3_CASES = [
  [1, 'The True Church, and the Church of Rome'],
  [7, 'The Calling of Ministers, and the Universal and Particular Church'],
  [17, 'The Ministerial Office, Ordination and Church Canons'],
  [32, 'Baptism, and the Right of Infants to It'],
  [42, 'The Gift of the Spirit, and Other Questions about Baptism'],
  [52, 'Particular Churches and the Forms of Church Government'],
  [58, 'The Power of Pastors and People, Discipline and Communion'],
  [71, 'Forms of Prayer, and Liberty to Preach'],
  [81, "The Lord's Day, Public Worship and the Lord's Supper"],
  [100, 'Fasts, the Removal of Pastors, Synods, and the Magistrate'],
  [112, 'Worship of Creatures, Images, Stage-plays, Psalmody and Holy Days'],
  [130, 'The Scripture as Rule, and Human Additions in Worship'],
  [136, 'Fundamentals, Creeds, Catechisms and the Canon of Scripture'],
  [151, "Assemblies, Oaths, Moses's Law, and the Sufficiency of Scripture"],
  [167, 'The Spirit in Preaching and Prayer, Sacrilege, and Private Meetings'],
  [173, 'Directions for Studies, and the Choice of Books'],
];
const CD4 = ['General Rules for an Upright Conversation', "Memorandums to Civil Rulers for the Interest of Christ, the Church, and Men's Salvation", 'Directions for Subjects concerning Their Duty to Their Rulers', 'Directions to Lawyers about Their Duty to God', 'The Duty of Physicians', "Directions to Schoolmasters about Their Duty for Their Children's Souls", 'Directions for Soldiers, about Their Duty in Point of Conscience', 'Advice against Murder', 'Directions for the Forgiving of Enemies; against Wrath, Malice, Revenge and Persecution', 'Cases Resolved about Forgiving Injuries and Debts, and about Self-defence', 'Special Directions to Escape the Guilt of Persecuting; and of Liberty in Religion', 'Directions against Scandal Given', 'Directions against Scandal Taken', "Directions against Soul-murder, and Partaking of Other Men's Sins", 'General Directions for the Furthering of the Salvation of Others', 'Special Directions for Christian Conference, Exhortation and Reproof', 'Directions for Keeping Peace with All Men', 'Directions against All Theft and Fraud', 'Cases of Conscience about Contracts, Buying and Selling, Borrowing, Lending and Usury', 'Directions against Oppression', 'Cases about, and Directions against, Prodigality and Sinful Wastefulness', 'Cases and Directions against Injurious Law-suits, Witnessing and Judgment', 'Cases and Directions against Backbiting, Slandering and Evil Speaking', 'Cases and Directions against Censoriousness and Unwarrantable Judging', 'Cases and Directions about Trusts and Secrets', 'Directions against Selfishness, as Contrary to the Love of Our Neighbour', 'Cases and Directions for Loving Our Neighbour as Ourselves', 'Special Cases and Directions for Love to Godly Persons as Such', 'Cases and Directions for Loving and Doing Good to Enemies', 'Cases and Directions about Works of Charity', 'Cases and Directions about Confessing Sins and Injuries to Others', 'Cases and Directions about Satisfaction and Restitution', 'Cases and Directions about Obtaining Pardon from God', 'Cases and Directions about Self-judging'];
BOOKS.push(
  {
    id: 'baxter-christian-directory-ecclesiastics', kind: 'text', title: 'A Christian Directory, Part III: Christian Ecclesiastics', author: 'Richard Baxter', year: 1673, category: 'puritan',
    description: "Directions to pastors and people about worship, baptism and the Christian covenant, vows, the duty owed to ministers, the escape of heresy, the communion of saints and the avoiding of schism, with Baxter's 174 cases of conscience about church matters, ending with his directions for a student's studies and his lists of books, from “the poorest or smallest library that is tolerable” upward. Text of the 1846 Practical Works; Baxter's footnotes and side-notes are omitted.",
    source: 'https://www.gutenberg.org/ebooks/44655', gut: ['achristiandirect44655gut', '44655-0.txt'], chunk: 45000,
    from: '^READER,$', to: '^End of the Project Gutenberg|^\\*\\*\\* END OF', prep: directoryNotes,
    chapters: [
      { find: '', re: '^READER,$', title: 'To the Reader' },
      ...CD3.map((t, i) => ({ find: '', re: `^CHAPTER ${roman(i + 1)}\\.$`, title: `Chapter ${roman(i + 1)}. ${t}` })),
      { find: '', re: '^CASES OF CONSCIENCE, ABOUT MATTERS ECCLESIASTICAL\\.$', title: 'Cases of Conscience about Matters Ecclesiastical: To the Reader' },
      ...CD3_CASES.map(([n, t], i) => {
        const last = (CD3_CASES[i + 1]?.[0] || 175) - 1;
        return { find: '', re: `^Quest\\. ${roman(n)}\\.`, lower: true, title: `Cases ${roman(n)}–${roman(last)}. ${t}` };
      }),
    ],
  },
  {
    id: 'baxter-christian-directory-politics', kind: 'text', title: 'A Christian Directory, Part IV: Christian Politics', author: 'Richard Baxter', year: 1673, category: 'puritan',
    description: "Baxter's directions for our duties to rulers and to our neighbours: subjects and magistrates, lawyers, physicians, schoolmasters and soldiers, forgiving injuries, scandal, peace, honesty in contracts and trade, slander, charity, restitution and self-judging; with his Moral Prognostication on the future of the churches and the Reformed Liturgy he offered at the Savoy Conference in 1661. Text of the 1846 Practical Works; Baxter's footnotes and side-notes are omitted.",
    source: 'https://www.gutenberg.org/ebooks/43967', gut: ['achristiandirect43967gut', '43967-0.txt'], chunk: 45000,
    from: '^READER,$', to: '^END OF VOL\\. I\\.', prep: liturgyRubrics,
    fix: (b) => {
      // the Prognostication's title page, set in capitals: one paragraph in place of the scattered lines
      const c = b.chapters.find((x) => x.title === 'A Moral Prognostication: To the Reader');
      const i = c.blocks.findIndex((x) => textOf(x) === 'Reader,');
      c.blocks.splice(0, i + 1, { t: 'q', text: PROGNOSTICATION_TITLE });
      for (const x of b.chapters) if (/^A Moral Prognostication, I\./.test(x.title)) while (x.blocks[0]?.t === 'h') x.blocks.shift();
    },
    chapters: [
      { find: '', re: '^READER,$', title: 'To the Reader' },
      ...CD4.map((t, i) => ({ find: '', re: `^CHAPTER ${roman(i + 1)}\\.$`, title: `Chapter ${roman(i + 1)}. ${t}` })),
      { find: '', re: '^A MORAL PROGNOSTICATION,$', title: 'A Moral Prognostication: To the Reader' },
      { find: '', re: '^A MORAL PROGNOSTICATION$', title: 'A Moral Prognostication, I. What Must Be Expected in the Churches till the Golden Age Returns' },
      { find: '', re: '^A PROGNOSTICATION$', title: 'A Moral Prognostication, II. The Changes That Will Be in the Golden Age of True Reformation and Unity' },
      { find: '', re: '^CONSECTARY\\.$', title: 'A Moral Prognostication: Consectary' },
      { find: '', re: "^THE ORDINARY PUBLIC WORSHIP ON THE LORD'S DAY\\.$", title: "The Reformed Liturgy: The Ordinary Public Worship on the Lord's Day", dropAbove: '^THE REFORMED LITURGY' },
      { find: '', re: '^THE ORDER OF CELEBRATING THE SACRAMENT', title: "The Reformed Liturgy: The Lord's Supper" },
      { find: '', re: '^THE CELEBRATION OF THE SACRAMENT OF BAPTISM', title: 'The Reformed Liturgy: Baptism' },
      { find: '', re: '^OF CATECHISING, AND THE APPROBATION', title: "The Reformed Liturgy: Catechising, and Admission to the Lord's Supper" },
      { find: '', re: '^OF THE CELEBRATION OF MATRIMONY', title: 'The Reformed Liturgy: Matrimony' },
      { find: '', re: '^THE VISITATION OF THE SICK', title: 'The Reformed Liturgy: The Visitation of the Sick, and the Burial of the Dead' },
      { find: '', re: '^OF EXTRAORDINARY DAYS OF HUMILIATION', title: 'The Reformed Liturgy: Days of Humiliation and Thanksgiving; Prayer for Particular Members' },
      { find: '', re: '^OF PASTORAL DISCIPLINE', title: 'The Reformed Liturgy: Pastoral Discipline, Public Confession, Absolution and Exclusion' },
      { find: '', re: '^A LARGER LITANY', title: 'The Reformed Liturgy, Appendix: A Larger Litany, and the Church’s Praise for Our Redemption', dropAbove: '^APPENDIX\\.$' },
    ],
  },
);

// ───────────── EEBO-TCP treatises ─────────────
const LF2 = ['How to Strengthen Faith, and the Natural Truths Presupposed', 'The True Method of Enquiry into the Supernatural Evidences of Faith', 'The Evidences of Faith', "The Image of God's Wisdom", "The Image of God's Goodness", "The Image of God's Power", 'The Means of Making All This Infallibly Known to Us', 'The Rest of the Directions for Strengthening Faith', 'General Directions for Exercising the Life of Faith'];
const LF3 = ['The Cases in Which Faith Must Be Used; Living by Faith on God', 'How to Live by Faith on Jesus Christ', 'How to Live by Faith on the Holy Ghost', "How to Exercise Faith upon God's Commandments, for Duty", "How to Live by Faith upon God's Promises", "How Faith Must Be Exercised on God's Threatenings and Judgments", 'How to Exercise Faith about Pardon of Sin and Justification', 'The Dangerous Errors Which Hinder the Work of Faith', 'How to Live by Faith in the Exercise of Other Graces and Duties', 'Practical Directions to Live by Faith a Life of Holiness or Love', 'Of the Order of Graces and Duties', 'How to Use Faith against Particular Sins', 'What Sins the Best Should Most Watchfully Avoid', 'How to Live by Faith in Prosperity', 'How to Be Poor in Spirit, and Escape the Pride of Prosperity', 'How to Escape the Sin of Fulness or Luxury by Faith', 'How to Conquer Sloth and Idleness by the Life of Faith', 'How by Faith to Overcome Unmercifulness to the Needy', 'How to Live by Faith in Adversity', 'How to Live by Faith in Troubles of Conscience', 'How to Live by Faith in the Public Worship of God', 'How to Pray in Faith', 'How to Live by Faith towards Children and Other Relations', 'How by Faith to Order Our Affections to Public Societies and the Unconverted', 'How to Live by Faith in the Love of One Another, against Self-love', 'How by Faith to Follow the Saints, and Profit by Their Examples', 'How to Receive the Sentence of Death, and How to Die by Faith', 'How by Faith to Look Aright to the Coming of Christ in Glory'];
const LF_NOTE = 'From the first edition of 1670, in its original spelling.';
const lfParts = (from, to) => LF3.slice(from, to).map((t, k) => ({ path: `2.3.${from + k + 1}`, title: `Part III, Chapter ${roman(from + k + 1)}. ${t}` }));
BOOKS.push(
  {
    id: 'baxter-life-of-faith-1', kind: 'tcp', title: 'The Life of Faith, Volume 1', author: 'Richard Baxter', year: 1670, category: 'puritan',
    description: `Baxter's sermon on Hebrews 11:1, "Faith is the substance of things hoped for, the evidence of things not seen", preached before Charles II, with its fuller application; his instructions for confirming believers in the Christian faith; and the first chapters of his directions for living by faith — on God, on Christ, on the Holy Ghost, on God's commands, promises and threatenings, and for pardon and justification. ${LF_NOTE}`,
    source: tcpSource('A26951'), tcp: ['A26951'], regularise: true, chunk: 45000,
    texts: [{ chapter: /^Part I, Chapter I\./, ref: 'Hebrews 11:1' }, { head: 'Part I. The Additional Sermon', ref: 'Hebrews 11:1' }],
    witness: ['practicalworksof12baxtuoft', 'lifeoffaithinthr00baxt', 'lifeoffait00baxt', 'lifefaithinthre00baxtgoog', 'bim_eighteenth-century_works-the-practical-wo_baxter-richard_1707_3'],
    parts: [{ tcp: 'A26951', chapters: [
      { path: '1.4', title: 'Dedication to Richard Hampden' }, { path: '1.5', title: 'The Preface' },
      { path: '2.1', split: true, introOnly: true, introTitle: 'Part I, Chapter I. The Sermon before the King: The Nature of Faith (Hebrews 11:1)' },
      { path: '2.1.1', title: 'Part I, Chapter II. Some Uses' },
      { path: '2.1.2', split: true, introTitle: 'Part I. The Additional Sermon', titles: ['Part I, The Additional Sermon, Chapter I. For Conviction', 'Part I, The Additional Sermon, Chapter II. Use of Exhortation', 'Part I, The Additional Sermon, Chapter III. Directions to Believers'] },
      ...LF2.map((t, i) => ({ path: `2.2.${i + 1}`, title: `Part II, Chapter ${roman(i + 1)}. ${t}` })),
      ...lfParts(0, 7),
    ] }],
  },
  {
    id: 'baxter-life-of-faith-2', kind: 'tcp', title: 'The Life of Faith, Volume 2', author: 'Richard Baxter', year: 1670, category: 'puritan',
    description: `The rest of Baxter's directions for living by faith: errors that hinder it, the order of graces and duties, faith against particular sins, in prosperity and adversity, in troubles of conscience, in worship and prayer, towards children, neighbours and the church, in following the saints, in dying, and in looking for Christ's coming in glory. ${LF_NOTE}`,
    source: tcpSource('A26951'), tcp: ['A26951'], regularise: true, chunk: 45000,
    witness: ['practicalworksof12baxtuoft', 'lifeoffaithinthr00baxt', 'lifeoffait00baxt', 'lifefaithinthre00baxtgoog', 'bim_eighteenth-century_works-the-practical-wo_baxter-richard_1707_3'],
    parts: [{ tcp: 'A26951', chapters: lfParts(7, 28) }],
  },
);

const SC = ['Labour after a Right Understanding of the Nature of Christianity', 'Search the Scripture Daily', 'Be Much in Serious Consideration in Secret', 'See That the Work of Humiliation Be Thoroughly Done', 'Close with the Lord Jesus Christ Understandingly and Entirely', 'See That the Flesh Be Thoroughly Mortified, and the Heart Taken Off the World', 'Make an Absolute Resignation of Yourselves and All You Have to God', 'Mistake Not a Mere Change of Opinions and Outward Behaviour for a Saving Change', 'Make the Glory of the Everlasting Kingdom Your Portion and End', "Rest Not till God and His Holy Ways Have Your Love and Delight", 'Turn This Present Day, without Any More Delay', 'Stop Not in Weak Purposes, but Be Resolved'];
BOOKS.push({
  id: 'baxter-sound-conversion', kind: 'tcp', title: 'Directions and Persuasions to a Sound Conversion', author: 'Richard Baxter', year: 1658, category: 'puritan',
  description: 'Written as a sequel to A Call to the Unconverted, for those who have begun to turn: twelve directions to keep the work of conversion from miscarrying — right understanding, searching the Scriptures, serious consideration, true humiliation, closing with Christ, mortifying the flesh, resignation to God, and resolute turning without delay — with persuasions against the half-conversions that deceive so many. From the first edition of 1658, in its original spelling.',
  source: tcpSource('A26915'), tcp: ['A26915'], regularise: true, chunk: 45000,
  witness: ['practicalworksof08baxtuoft', 'directiona00baxt'],
  parts: [{ tcp: 'A26915', chapters: [
    { path: '1.2', title: 'The Preface' },
    { path: '2.1', split: true, introTitle: 'The Introduction: The Danger of Half-Conversions', titles: numbered(SC, 'Direction') },
  ] }],
});

const RM = ['Discover the True Cause of Your Doubts and Troubles', 'Discern How Much Arises from Melancholy and Outward Afflictions', "Lay Sound Apprehensions of God's Nature", 'Apprehend the Gracious Nature and Office of the Mediator', "Consider the Full Sufficiency of Christ's Sacrifice and Ransom", 'The Freeness, Fulness and Universality of the New Covenant', 'The Difference between General and Special Grace', 'Understand the Nature of Saving Faith', 'Perform the Condition by Actual Believing', 'Review Your Own Faith, and Gather Assurance from It', 'Use Only Infallible Signs of Sincerity', 'Assurance Cannot Be Gathered from the Smallest Degree of Grace', 'Christians Cannot Ordinarily Know the Time of Their Conversion', 'Only the Stronger Christians Ordinarily Attain Assurance', 'Many Strong Christians Are Yet Uncertain of Their Salvation', 'The Grounds of the Probability of Our Salvation', 'Gather Up and Improve Your Choicest Experiences', 'The True Nature of Assurance, Faith, Doubting and Despair', 'Assurance Is Neither Perfect Nor Constant', 'Expect No Assurance That Sets You above All Danger', 'Be Thankful for a Settled Peace, without Raptures', 'Spend More Care about Duty than about Comfort', 'Troubles Caused by Wilful Disobedience', 'Content Not Yourself with a Cheap Religion', 'Study Well the Art of Doing Good', 'Trouble Not Your Soul with Needless Scruples', 'Fix the Sense of God’s Love Deep in Your Memory', 'Misinterpret Not Searching Sermons or Providences', 'Distinguish Causes of Doubting from Causes of Humiliation: Twenty Doubts Answered', 'In Every New Doubt, Fall Back on Probability and General Grace', 'Open Your Case to a Faithful Pastor', 'The Height of the Christian Life: Delight in God and Cheerful Obedience'];
BOOKS.push({
  id: 'baxter-peace-of-conscience', kind: 'tcp', title: 'The Right Method for a Settled Peace of Conscience and Spiritual Comfort', author: 'Richard Baxter', year: 1653, category: 'puritan',
  description: "Baxter's thirty-two directions for troubled and doubting Christians, written for a friend in distress: the grounds of comfort in God, in Christ and in the covenant of grace, the nature of faith and assurance, melancholy, the use of signs and experiences, and the answer of twenty common doubts — ending in delight in God and cheerful obedience as the height of the Christian life. From the first edition of 1653, in its original spelling.",
  source: tcpSource('A27009'), tcp: ['A27009'], regularise: true, chunk: 45000, minChars: 400,
  witness: ['practicalworksof09baxtuoft', 'rightmese00baxt'],
  parts: [{ tcp: 'A27009', chapters: [
    { path: '1.3', title: 'Dedication to Colonel John Bridges and Mrs Margaret Bridges' }, { path: '1.4', title: 'To the Poor in Spirit' },
    { path: '2.1', split: true, introTitle: 'The Introduction', titles: numbered(RM, 'Direction') },
  ] }],
});

const KL1 = ['The Scope and Text Opened: What Worldly Wisdom Paul Depresseth', 'What Wisdom, and Esteem of It, Are Not Here Condemned', 'What Pretended Knowledge Is Condemned', 'The Certainties That Must Be Known and Held Fast', 'Of the Several Degrees of Certainty', 'The Uncertainties We Must Not Pretend to Know', 'The Use of Christian Simplicity in the Principles of Religion', 'Of the Use of Catechizing', 'The Preservative of Puzzled Christians from False Teachers', 'The Great Plague and Divider of the Christian World', 'The Signs of a Proud, Self-conceited Understanding', 'The Mischievous Effects of Pretending to More Knowledge than We Have', 'The Benefits of a Humble Understanding', 'The Aggravations of This Sin of Overconfidence', 'Its Special Aggravations in Students and Pastors', 'Proofs of the Little Knowledge That Is in the World', 'The Plainness of Christ and His Apostles Their Praise', 'The True and False Ways of Healing the Churches', 'The Causes of Proud Pretended Knowledge', 'Objections Answered', 'Directions for the Cure of Pretended Knowledge'];
const KL2 = ['Knowledge to Be Valued by Its End', 'The End of Knowledge Is to Make Us Lovers of God', 'Knowledge to Be Sought as It Tends to the Love of God', 'Those Who Love God Most Are the Wisest', "By What Measures to Estimate Men's Knowledge", 'To Abate Our Contempt of Less Learned Christians', 'What Knowledge Is Necessary to Church Communion', 'The Teaching of Christ Fitted to Beget Love', 'Thankfulness for the Christian Religion', 'Ungodly Men Have No Cause to Be Proud of Learning', 'Why the World Hates Holiness and Not Learning', 'The Work of a Faithful Preacher', 'Comfort for Those Who Love God, despite Remaining Ignorance', 'Questions and Objections Answered', 'Overvalue Not a Dead or Unholy Knowledge', 'Love Best the Christians That Have Most Love', 'Plead Not against Love on Pretence of Learning or Order', 'Bend All Your Studies to the Increase of Love', 'Place Your Comfort in Mutual Divine Love', 'Rest in This, That You Are Known with Love by God'];
BOOKS.push({
  id: 'baxter-knowledge-and-love', kind: 'tcp', title: 'A Treatise of Knowledge and Love Compared', author: 'Richard Baxter', year: 1689, category: 'puritan',
  description: 'One of Baxter\'s last books, on 1 Corinthians 8:2–3, "If any man think that he knoweth any thing, he knoweth nothing yet as he ought to know. But if any man love God, the same is known of him": first against the proud pretence of knowledge that divides the churches, then on true saving knowledge as that which makes us lovers of God. From the first edition of 1689, in its original spelling.',
  source: tcpSource('A27051'), tcp: ['A27051'], regularise: true, chunk: 45000,
  texts: [{ head: 'Part I. The Text', ref: '1 Corinthians 8:2–3' }, { head: 'Part II' }],
  witness: ['practicalworksof15baxtuoft'],
  parts: [{ tcp: 'A27051', chapters: [
    { path: '1.2', title: 'Dedication to Sir Henry Ashhurst and Lady Diana Ashhurst' }, { path: '1.3', title: 'To the Reader' },
    { path: '2.1', split: true, introTitle: 'Part I. The Text', titles: numbered(KL1, 'Part I, Chapter') },
    { path: '2.2', split: true, titles: numbered(KL2, 'Part II, Chapter') },
  ] }],
});

const CW = ['The Text and Its Occasion', 'The Doctrines: Carnal Glorying Renounced, and Christ Crucified the Glory of the Saints', 'In What Respects the World Must Be Crucified to Us', 'Wherein the Crucifying of the World Consists', 'The Particular Acts of Crucifying the World', 'How We Are Crucified to the World', 'Objections Answered', 'How This Is Done by the Cross of Christ', 'Proofs That It Is So with True Believers', "The Necessity of This Crucifixion, from God's Interest", 'The Necessity of It, from Our Own Interest', 'The Uses. Use 1: The Cross of Christ the Crucifier of the World', 'Where the Cross Is Effectual, the World Is Crucified', 'Use 2. What It Is to Be a Christian Indeed', 'Marks of Sincere Crucifixion to the World', 'The Self-deceit of Worldly Professors', 'The Charge against the Carnal Worldling', 'Use of Exhortation', 'Motives to Be Crucified to the World', 'Directions for Crucifying the World', 'Use Last: Using the World as a Crucified Thing', 'Use of Consolation: The Benefits of a Crucified State', "Part II. Of the Christian's Glorying: What We May Glory In", 'Use 1. The Antinomians’ Mistake', 'Use 2. Comfort for Disconsolate Christians', 'Glorying in Mortification as the Fruit of the Cross', 'To Glory in Nothing save the Cross of Christ'];
BOOKS.push({
  id: 'baxter-crucifying-of-the-world', kind: 'tcp', title: 'The Crucifying of the World by the Cross of Christ', author: 'Richard Baxter', year: 1658, category: 'puritan',
  description: 'On Galatians 6:14, "God forbid that I should glory, save in the cross of our Lord Jesus Christ, by whom the world is crucified unto me, and I unto the world": what it is to be dead to the world and the world to us, how the cross of Christ does it, its marks, motives and benefits, and the Christian\'s true glorying — with Baxter\'s long preface to the nobility, gentry and all the rich, directing them how they may be richer. From the first edition of 1658, in its original spelling.',
  source: tcpSource('A26905'), tcp: ['A26905'], regularise: true, chunk: 45000,
  texts: [{ head: 'The Text', ref: 'Galatians 6:14' }],
  witness: ['practicalworksof09baxtuoft', 'crorl00baxt', 'bim_eighteenth-century_works-the-practical-wo_baxter-richard_1707_3'],
  parts: [{ tcp: 'A26905', chapters: [
    { path: '1.2', title: 'Dedication to Thomas Foley' }, { path: '1.3', title: 'The Preface to the Nobility, Gentry, and All That Have the Riches of This World' },
    { path: '2.1', split: true, introOnly: true, introTitle: 'The Text' },
    { path: '2.1.1', split: true, titles: numbered(CW.slice(0, 22), 'Section') },
    { path: '2.1.2', split: true, titles: CW.slice(22).map((t, i) => `Section ${roman(i + 23)}. ${t}`) },
  ] }],
});

const DEATH_USES = ['Whether Death Be a Punishment to Believers', 'What Sin Hath Done', 'Our Need of Grace for These Difficulties', 'The Reason of the Sufferings and Death of Christ', 'The Fear of Death No Sure Sign of a Graceless Soul', 'Magnify the Victorious Grace of Our Redeemer'];
BOOKS.push({
  id: 'baxter-treatise-of-death', kind: 'tcp', title: 'A Treatise of Death, the Last Enemy to Be Destroyed', author: 'Richard Baxter', year: 1660, category: 'puritan',
  description: 'Preached in part at the funeral of Elizabeth Baker, on 1 Corinthians 15:26, "The last enemy that shall be destroyed is death": wherein the enmity of death consists, how Christ conquers it, ten directions for overcoming the fear of death, and the comfort of the resurrection — with some imitable passages of her life. From the first edition of 1660, in its original spelling.',
  source: tcpSource('A27048'), tcp: ['A27048'], regularise: true, chunk: 45000,
  texts: [{ head: 'The Text', ref: '1 Corinthians 15:26' }],
  witness: ['tcp:A27061', 'treadeathl00baxt'],
  parts: [{ tcp: 'A27048', chapters: [
    { path: '1.2', title: 'Dedication to the Mayor, Aldermen and Citizens of Worcester' },
    { path: '2.1', split: true, introOnly: true, introTitle: 'The Text' },
    { path: '2.1.1', title: 'Section I. The Enmity of Death' },
    { path: '2.1.2', title: 'Section II. How Christ Conquers Death' },
    ...DEATH_USES.map((t, i) => ({ path: `2.1.${i + 3}`, split: true, titles: [`Section ${roman(i + 3)}. Use ${i + 1}: ${t}`] })),
    { path: '2.1.9', split: true, titles: ['Section IX. Use 7: Ten Directions for Overcoming the Enmity and Fear of Death', 'Section IX. Use 8: Consolation, That Death Shall Be Conquered', "Section IX. Use 9: The Resurrection of Christ, and the Lord's Day", 'Section IX. Use 10: Long and Pray for the Coming of Christ'] },
    { path: '2.2', title: 'Some Imitable Passages of the Life of Elizabeth Baker' },
  ] }],
  // the running title printed after the last line
  fix: (b) => { const c = b.chapters.at(-1); if (/Treatise of DEATH\.?$/.test(textOf(c.blocks.at(-1)))) c.blocks.pop(); },
});

BOOKS.push({
  id: 'baxter-gods-goodness-vindicated', kind: 'tcp', title: "God's Goodness Vindicated", author: 'Richard Baxter', year: 1671, category: 'puritan',
  description: 'A short pastoral tract "for the help of such (especially in melancholy) as are tempted to deny" the goodness of God and to think him cruel because of the damnation of so many: counsel for the melancholy, twenty questions that set God\'s goodness in its true light, the false opinions that feed the temptation, and plain advice to the tempted. From the first edition of 1671, in its original spelling.',
  source: tcpSource('A26935'), tcp: ['A26935'], regularise: true, minChars: 300,
  witness: ['practicalworksof08baxtuoft'],
  parts: [{ tcp: 'A26935', chapters: [
    { path: '1.2', title: 'The Publisher to the Reader' },
    { path: '2.1', title: 'The Case Stated, and Counsel for the Melancholy' },
    { path: '2.2', title: "Twenty Questions Clearing God's Goodness" },
    { path: '2.3', title: 'The False Opinions That Feed This Temptation' },
    { path: '2.4', title: 'Advice to the Tempted' },
  ] }],
});

const SI = ['The Kinds of Self-knowledge: Physical', 'Moral Self-knowledge: Our Duty, Our Sin, and Our State', 'The Mischiefs of Self-ignorance', 'Use: Self-ignorance Found in All Sorts of Men', 'Where the Disease and Misery of the World Lies, and Its Cure', 'Reasons to Move You to Know Yourselves', 'An Invitation to the Study of Yourselves', 'A Caution to Troubled Souls: Avoid Both Extremes', 'Why the Sincere Love to Discourse of the Heart, and to Pray', 'The Unrenewed Have Most Need to Know Themselves', 'Why Faithful Ministers Search So Deep', 'Questions to the Unregenerate', 'To Believers: Know the Root and Remnants of Your Sin', 'To Believers: Know Your Graces and Happiness', 'Reasons to Seek Acquaintance with Your Own Sanctification', 'Hindrances and Helps: I. Ignorance of the Law and Rule', 'Hindrance II. Prosperity and Flattery', 'Direction II. Against the Snares of Prosperity', 'Hindrance III. Conversing Only with the Ungodly', 'Direction III. Converse with Those That Bear God’s Image', 'Internal Hindrance I. Pride', 'Direction I. Be Humbled as a Little Child', 'Hindrance II. An Unreasonable Tenderness of Ourselves', 'Direction II. Bear a Little Present Disturbance', 'Hindrance III. Blinding Self-love', 'Direction III. Subdue Self-love, and Judge Impartially', 'Hindrance IV. Judging the Heart Only out of Temptation', 'Direction IV. Observe the Heart in Times of Trial', 'The Conclusion'];
BOOKS.push({
  id: 'baxter-self-ignorance', kind: 'tcp', title: 'The Mischiefs of Self-Ignorance and the Benefits of Self-Acquaintance', author: 'Richard Baxter', year: 1662, category: 'puritan',
  description: 'Sermons preached at St Dunstan\'s in the West on 2 Corinthians 13:5, "Know ye not your own selves?": the mischiefs of not knowing ourselves, the reasons for self-study, a searching address to the unrenewed and to believers about their sins and their graces, and the hindrances of self-knowledge with directions against each — with Baxter\'s farewell letter to his people at Kidderminster. From the first edition of 1662, in its original spelling.',
  source: tcpSource('A26955'), tcp: ['A26955'], regularise: true, chunk: 45000,
  texts: [{ chapter: /^The Text Opened/, ref: '2 Corinthians 13:5', text: 'Know ye not your own selves?' }],
  witness: ['practicalworksof16baxtuoft', 'onmischiefsofsel00baxt', 'miscselfi00baxt', 'bim_eighteenth-century_works-the-practical-wo_baxter-richard_1707_2'],
  parts: [{ tcp: 'A26955', chapters: [
    { path: '1.2', title: 'Dedication to Anne, Countess of Balcarres' }, { path: '1.3', title: 'Postscript' },
    { path: '1.4', title: 'To My Dearly Beloved, the Inhabitants of Kidderminster' },
    { path: '2.1', split: true, introTitle: 'The Text Opened: Self-examination the Means of Self-knowledge', titles: SI },
  ] }],
});

const CR = ['Infants of Believers to Be Admitted into the Church by Baptism', 'Privileges of Adult Members of Which Infants Are Not Capable', 'The Continuance of Infant Privileges Belongs to the Adult State', 'The Title of Adult Members Differs from That of Infants', 'Profession of Personal Faith the Condition of Adult Privileges', 'What Profession Is Required', 'The Profession to Be Tried and Approved by the Pastors', "Pastors Bound by Christ's Laws in Judging It", 'The Judging Power of Ministers, People and Magistrates', 'A Ministerial Investiture to Follow the Approbation', 'Three Sorts of Investiture: of the Unbaptized, the Confirmed and the Restored', 'Confirmation a Strengthening Ordinance', 'Imposition of Hands a Lawful and Convenient Ceremony', 'The Lives of the Baptized to Be Enquired After', 'Profession Need Not Be Made before the Whole Congregation', 'Admission to Be Known to and Approved by the Church', 'A Register of Adult Members', 'Those Admitted to Communion without Explicit Confirmation', 'The Mischiefs of Neglecting This Transition', 'The Benefits of Confirming All Who Enter the Adult State'];
BOOKS.push({
  id: 'baxter-confirmation-and-restauration', kind: 'tcp', title: 'Confirmation and Restauration the Necessary Means of Reformation and Reconciliation', author: 'Richard Baxter', year: 1658, category: 'puritan',
  description: 'Baxter\'s case that those baptized in infancy should not be admitted to the Lord\'s Supper and the privileges of adult church members without a credible personal profession of faith and repentance, examined and approved by their pastors — "confirmation", or "restoration" for those who have fallen — in twenty propositions on its warrant, manner and benefits, as the means of healing the corruptions and divisions of the churches. From the first edition of 1658, in its original spelling.',
  source: tcpSource('A76157'), tcp: ['A76157'], regularise: true, chunk: 45000, minChars: 300,
  witness: ['practicalworksof14baxtuoft', 'confirest00baxt'],
  parts: [{ tcp: 'A76157', chapters: [
    { path: '1.2', title: 'To the Reader' },
    { path: '2.1', split: true, keepHeads: true, titles: ['The Question Stated', ...numbered(CR, 'Proposition')] },
    { path: '2.2', title: 'Postscript' },
    { path: '2.3', title: 'Postscript: Dr Hammond on Confirmation' },
  ] }],
});

// ═════════════════════════════ main ═════════════════════════════
/**
 * Last touches to a TCP book (added here): a paragraph whose first word is set wholly in capitals
 * after the drop capital ("THE world is …") is given ordinary case; and the Scripture text of a
 * treatise, left as a heading and a quotation over its first chapter, becomes the chapter's text
 * line ("… — Galatians 6:14"). spec.texts: [{ head, ref } | { chapter: RegExp, ref, text? }];
 * an entry with a head and no ref only removes that heading.
 */
function tidyTcpBook(book, spec) {
  mapBlocks(book, (x) => {
    if (typeof x === 'object' && x.t === 'h') return x;
    const t = textOf(x).replace(/^([“"‘(\[]?)([A-Z])([A-Z]{1,9})(?=[\s,;:]+[a-z(])/, (m, p, a, b) => (ROMAN_RE.test(a + b) ? m : p + a + b.toLowerCase()));
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  for (const tx of spec.texts || []) {
    let done = false;
    for (const c of book.chapters) {
      if (done) break;
      if (tx.chapter && !tx.chapter.test(c.title)) continue;
      const i = tx.head ? c.blocks.findIndex((x) => typeof x === 'object' && x.t === 'h' && x.text === tx.head) : c.blocks.findIndex((x) => typeof x === 'object' && x.t === 'q');
      if (i < 0 || (!tx.head && i > 0)) continue;
      done = true;
      if (!tx.ref) { c.blocks.splice(i, 1); continue; }
      const k = tx.head ? i + 1 : i;
      const q = c.blocks[k];
      if (!q || q.t !== 'q') throw new Error(`${spec.id}: no text after "${tx.head}"`);
      const verse = (tx.text || q.text).replace(/[\s—–\]-]+$/, '');
      c.blocks.splice(i, k - i + 1, { t: 'sig', text: `${verse} — ${tx.ref}` });
    }
    if (!done) throw new Error(`${spec.id}: text ${tx.head || tx.chapter} not found`);
  }
  return book;
}
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = tidyTcpBook(buildTcp(spec), spec);
  else if (spec.kind === 'text') book = buildText(spec);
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
