#!/usr/bin/env node
/**
 * build-library-manton.mjs — Thomas Manton (1620–1677) for the Library.
 *
 *   node scripts/content/build-library-manton.mjs <rawDir> [--only id,id] [--out-dir dir]
 *   node scripts/content/build-library-manton.mjs <rawDir> --outline <tcpId> [--peek path [--heads [--short] [--range a-b]]]
 *   node scripts/content/build-library-manton.mjs <rawDir> --ccel-outline <vol>   (e.g. 06)
 *
 *   <rawDir>   where the downloaded sources are kept (missing files are downloaded there first;
 *              everything in it is treated as data only):
 *                ccel/mantonNN.xml   CCEL ThML of the Nichol edition, vols 1–8 and 20
 *                                    (https://ccel.org/ccel/manton/mantonNN.xml)
 *                tcp/<id>.xml        EEBO-TCP transcriptions of the first editions (CC0)
 *                ia/<id>.txt         archive.org OCR of the Nichol edition (witnesses; and the
 *                                    text of the sermons on Hebrews 11, which neither CCEL nor
 *                                    the TCP has)
 *
 * Sources, in order of preference:
 *  • CCEL's transcription of the Nichol edition of Manton's Complete Works (London: Nisbet,
 *    1870–75; public domain, modernised spelling). Converted with the helpers exported by
 *    ccel-to-library.mjs; Nichol's footnotes, the CCEL title pages and indexes are dropped. Each
 *    sermon's text becomes a {t:"sig"} block, its reference read from CCEL's scripture markup.
 *    Volume IV (James) has its quotation marks damaged in the CCEL file (‘ typed as ` and ’ as
 *    a comma): these are mended before conversion.
 *  • EEBO-TCP transcriptions of the first editions (1681–1693), for what CCEL lacks: the last
 *    32 sermons on Psalm 119 and the sermons on Matthew 25, John 17, Romans 6, Romans 8,
 *    2 Corinthians 5 and Titus 2:11–14. The TEI pipeline is copied from
 *    build-library-puritans-3.mjs (long s, abbreviations, u/v and i/j, illegible letters
 *    restored from the text's own vocabulary or from the archive.org OCR of the Nichol volumes
 *    when the neighbouring words agree, else "[…]"; Greek/Hebrew shown as "[Greek]"/"[Hebrew]").
 *    Spelling otherwise stays as printed.
 *  • archive.org OCR of Nichol vols 13–15 for the sermons on Hebrews 11 (two scans of each
 *    volume checked against each other).
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXml as parseThml, find as findThml, toBlocks as thmlBlocks, clean as thmlClean, textOf as thmlText } from './ccel-to-library.mjs';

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
const CCEL_OUTLINE = takeOpt('--ccel-outline');
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-manton'));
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
  for (const part of spec.parts) chapters.push(...(part.sermons ? tcpSermons(tcpSrc(part.tcp), part, rep) : tcpBook(tcpSrc(part.tcp), part, rep)).map((c, i) => ({ ...c, keep: part.keep })));
  for (const c of chapters) {
    if (!c.fixedTitle) c.title = (c.prefix || '') + tidyTcpTitle(c.title, rep);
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

// ═════════════════════════════ Manton: scripture references ═════════════════════════════
const BOOK_NAME = {
  Gen: 'Genesis', Exod: 'Exodus', Lev: 'Leviticus', Num: 'Numbers', Deut: 'Deuteronomy', Josh: 'Joshua', Judg: 'Judges',
  Ps: 'Psalm', Psa: 'Psalm', Prov: 'Proverbs', Eccl: 'Ecclesiastes', Isa: 'Isaiah', Jer: 'Jeremiah', Ezek: 'Ezekiel', Dan: 'Daniel',
  Matt: 'Matthew', Mark: 'Mark', Luke: 'Luke', John: 'John', Acts: 'Acts', Rom: 'Romans', '1Cor': '1 Corinthians', '2Cor': '2 Corinthians',
  Gal: 'Galatians', Eph: 'Ephesians', Phil: 'Philippians', Col: 'Colossians', '1Thess': '1 Thessalonians', '2Thess': '2 Thessalonians',
  '1Tim': '1 Timothy', '2Tim': '2 Timothy', Titus: 'Titus', Heb: 'Hebrews', Jas: 'James', '1Pet': '1 Peter', '2Pet': '2 Peter',
  '1John': '1 John', Jude: 'Jude', Rev: 'Revelation',
};
/** CCEL's parsed attribute ("|Ps|119|1|0|0;|Ps|119|2|0|0") → "Psalm 119:1–2" */
function fmtParsed(parsed) {
  const refs = String(parsed || '').split(';').map((p) => p.split('|').slice(1)).filter((r) => r.length >= 3 && r[0]);
  if (!refs.length) return null;
  const out = [];
  let prev = null;
  for (const [bk, ch, v, ch2, v2] of refs) {
    const name = BOOK_NAME[bk] || bk;
    let s = v && v !== '0' ? `${ch}:${v}` : `${ch}`;
    if (v2 && v2 !== '0') s += ch2 && ch2 !== ch && ch2 !== '0' ? `–${ch2}:${v2}` : `–${v2}`;
    if (prev && prev.name === name && prev.ch === ch && /^\d+$/.test(v)) {
      // same chapter: "17:1, 3" or a run "17:1–2"
      const last = out[out.length - 1];
      const lastV = +last.match(/(\d+)$/)[1];
      if (+v === lastV + 1 && !(v2 && v2 !== '0')) out[out.length - 1] = last.replace(/[–-]\d+$/, '') + `–${v}`;
      else out[out.length - 1] = `${last}, ${v}${v2 && v2 !== '0' ? '–' + v2 : ''}`;
    } else out.push(`${name} ${s}`);
    prev = { name, ch };
  }
  return out.join('; ');
}
const refName = (id) => (kjvName(id) === 'Psalms' ? 'Psalm' : kjvName(id));
/** A printed reference ("JOHN XVII.1.", "Rom. 8. 28, 29.", "Ver. 3") → "John 17:1" */
function fmtPrinted(ref, ctx) {
  let t = ref.replace(/\s+/g, ' ').trim().replace(/^[(\[]|[)\].,;:]+$/g, '').trim();
  const ver = /^(?:Ver|Vers|Verse|Verses|v)\.?\s*(\d+)(?:\s*[-–,&]\s*(\d+))?/i.exec(t);
  if (ver && ctx) return `${ctx.name} ${ctx.chapter}:${ver[1]}${ver[2] ? '–' + ver[2] : ''}`;
  t = t.replace(/(\d+)((?:\s*,\s*\d+)+)/, (m, a, rest) => { const ns = [+a, ...rest.match(/\d+/g).map(Number)]; return ns.every((x, i) => !i || x === ns[i - 1] + 1) ? `${a}-${ns[ns.length - 1]}` : a; });
  t = t.replace(/\b([ivxlcIVXLC]+|\d+)\.?\s*,?\s*(?:Ver|Vers|Verse|Verses|v)\.?\s*(?=\d)/, '$1 ').replace(/(\d)\s*\.\s*(\d)/g, '$1 $2').replace(/([A-Za-z])\.?\s*([ivxlcIVXLC]+)\s*\.\s*(\d)/, '$1 $2 $3');
  const r = parseRef(t);
  if (!r) return null;
  return `${refName(r.book)} ${r.chapter}:${r.verse}${r.endVerse ? '–' + r.endVerse : ''}`;
}
/** "James 2:2–4" → the KJV words as a sig: “My brethren, …” — James 2:2–4 */
function kjvSig(ref) {
  const m = /^(.+) (\d+):(\d+)(?:–(\d+))?$/.exec(ref || '');
  if (!m) return null;
  const id = Object.keys(KJV_NAMES || (kjvName('GEN'), KJV_NAMES)).find((k) => KJV_NAMES[k] === m[1] || (KJV_NAMES[k] === 'Psalms' && m[1] === 'Psalm'));
  if (!id) return null;
  const vs = kjv(id).chapters[+m[2] - 1].slice(+m[3] - 1, +(m[4] || m[3]));
  if (!vs.length) return null;
  return `“${vs.join(' ').replace(/[,;:]$/, '.')}” — ${ref}`;
}
/**
 * Mend a misread quotation of verses v1–v2 word by word against the KJV: the quotation is
 * aligned with the verses, and a word that differs from its KJV counterpart is replaced when it
 * is not a known word or is a near miss ("lie" for "he", "Hood" for "blood"). Manton's own
 * wording elsewhere (a clause, "And" before it) is kept.
 */
function kjvWindow(bookId, ch, v1, v2, quote, vocab) {
  const verses = kjv(bookId).chapters[ch - 1].slice(v1 - 1, v2);
  if (!verses.length) return null;
  const k = verses.join(' ').split(/\s+/);
  const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
  const kn = k.map(norm);
  const toks = quote.split(/\s+/).filter(Boolean);
  const qn = toks.map(norm);
  // longest common subsequence alignment
  const n = qn.length, m = kn.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = qn[i] && qn[i] === kn[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  if (L[0][0] < Math.max(2, qn.filter(Boolean).length * 0.5)) return null;
  const pairs = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (qn[i] && qn[i] === kn[j]) { pairs.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  const known = (w) => (vocab?.get(w) || 0) >= 2;
  const out = toks.slice();
  // the gaps between matched words: replace when the counts agree, or when all the quotation's words are unknown
  const anchors = [[-1, pairs.length ? pairs[0][1] - Math.min(pairs[0][0], pairs[0][1]) - 1 : -1], ...pairs, [n, pairs.length ? pairs[pairs.length - 1][1] + (n - pairs[pairs.length - 1][0]) : m]];
  for (let p = 0; p + 1 < anchors.length; p++) {
    const [qa, ka] = anchors[p], [qb, kb] = anchors[p + 1];
    const qs = [], ks = [];
    for (let i = qa + 1; i < qb; i++) qs.push(i);
    for (let j = ka + 1; j < kb && j < m; j++) if (j >= 0) ks.push(j);
    if (!qs.length || !ks.length) continue;
    if (qs.length === ks.length) {
      qs.forEach((i, t) => { const w = qn[i], kw = kn[ks[t]]; if (w && w !== kw && (!known(w) || (editDistance(w, kw) <= 2 && w.length >= 3))) out[i] = toks[i].replace(/[A-Za-z]+(?:[-'][A-Za-z]+)*/, (x) => (/^[A-Z]/.test(x) ? kw[0].toUpperCase() + kw.slice(1) : kw)); });
    } else if (qs.every((i) => !known(qn[i])) && Math.abs(qs.length - ks.length) <= 2) {
      const punct = (toks[qs[qs.length - 1]].match(/[^A-Za-z]+$/) || [''])[0];
      out.splice(qs[0], qs.length, ...ks.map((j, t) => (t === ks.length - 1 ? kn[j] + punct : kn[j])), ...new Array(qs.length - 1).fill(null));
    }
  }
  const res = out.filter((x) => x !== null);
  // words still not in the verse (misread, or broken: "righteous ness"): give the KJV words of the matched stretch
  if (res.some((t, i) => { const w = norm(t); return w && !kn.includes(w) && !(i === 0 && w === 'and'); }) || /\[Greek\]/.test(quote)) {
    const j0 = Math.max(0, pairs[0][1] - pairs[0][0]), j1 = Math.min(m - 1, pairs[pairs.length - 1][1] + (n - 1 - pairs[pairs.length - 1][0]));
    let span = k.slice(j0, j1 + 1).join(' ');
    if (/^and$/i.test(qn[0]) && kn[j0] !== 'and') span = `And ${span[0].toLowerCase()}${span.slice(1)}`;
    return span.replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/[,;:]$/, '');
  }
  return res.join(' ');
}
/** The verse(s) of `bookId` chapter `ch` whose KJV words best match a printed text. */
function kjvLocate(bookId, ch, text) {
  const verses = kjv(bookId).chapters[ch - 1];
  const norm = (s) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  const want = new Set(norm(text));
  let best = null;
  for (let a = 0; a < verses.length; a++) for (let b = a; b < Math.min(verses.length, a + 4); b++) {
    const ws = norm(verses.slice(a, b + 1).join(' '));
    const hit = ws.filter((w) => want.has(w)).length;
    const score = hit / Math.max(want.size, ws.length);
    if (!best || score > best.score + 1e-9) best = { a: a + 1, b: b + 1, score };
  }
  return best && best.score > 0.45 ? best : null;
}

// ═════════════════════════════ Manton: CCEL (Nichol edition) ═════════════════════════════
const ccelVolPath = (v) => rawPath(`ccel/manton${v}.xml`, `https://ccel.org/ccel/manton/manton${v}.xml`);
const ccelPage = (v) => `https://ccel.org/ccel/manton/manton${v}`;
const VOLS = new Map();
const MARKS = [];
/**
 * Volume IV's file has ‘ typed as ` and the closing ’ lost, or typed as a comma after the
 * quotation's last stop ("…heavy laden., In the"). Restore them paragraph by paragraph: an
 * opened quotation closes at the first stop-and-comma, at "&c.", or at the comma before a
 * scripture reference; one that cannot be closed loses its opening mark.
 */
const BIBLE_ABBR = 'Gen|Exod|Ex|Lev|Num|Deut|Josh|Judg|Ruth|Sam|Kings|Chron|Ezra|Neh|Esth|Job|Ps|Psa|Psal|Prov|Eccles|Eccl|Cant|Isa|Jer|Lam|Ezek|Dan|Hos|Joel|Amos|Obad|Jonah|Micah|Mic|Nah|Hab|Zeph|Hag|Zech|Mal|Mat|Matt|Mark|Luke|John|Acts|Rom|Cor|Gal|Eph|Phil|Col|Thes|Thess|Tim|Titus|Philem|Heb|James|Pet|Jude|Rev';
const STOP_ABBR = new RegExp(`(?:\\b(?:${BIBLE_ABBR}|ver|vers|chap|cap|viz|lib|ibid|ep|serm|tom|i\\.e|e\\.g|cf|sc|vid|art|sect|p|pp|v|ch|q|qu|dist|Mr|Dr|St|ib)|\\b[IVXLCivxlc]+|\\d)$`);
const REF_AHEAD = new RegExp(`^,(\\s+)(?=(?:[1-3]\\s?)?(?:${BIBLE_ABBR})\\.?\\s+[ivxlcIVXLC]+\\.|ver\\.\\s*\\d|Ver\\.\\s*\\d)`);
let QSTATS = { opened: 0, closed: 0, dropped: 0 };
function mendQuotes(t) {
  if (!/‘|[.;:?!],/.test(t)) return t;
  let out = '', open = -1;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '‘') { if (open >= 0) { out = out.slice(0, open) + out.slice(open + 1); QSTATS.dropped++; } open = out.length; QSTATS.opened++; out += ch; continue; }
    if (open >= 0) {
      if (/[.;:?!]/.test(ch) && t[i + 1] === ',' && /^(\s|$)/.test(t.slice(i + 2, i + 3) || ' ') && !(ch === '.' && STOP_ABBR.test(t.slice(Math.max(0, i - 8), i)))) { out += ch + '’'; i++; open = -1; QSTATS.closed++; continue; }
      if (ch === '&' && t.slice(i, i + 3) === '&c.') { out += '&c.’'; i += 2; open = -1; QSTATS.closed++; continue; }
      if (ch === ',') { const m = REF_AHEAD.exec(t.slice(i)); if (m) { out += ',’'; open = -1; QSTATS.closed++; continue; } }
    } else if (/[.;:?!]/.test(ch) && t[i + 1] === ',' && /^(\s|$)/.test(t.slice(i + 2, i + 3) || ' ') && !(ch === '.' && STOP_ABBR.test(t.slice(Math.max(0, i - 8), i))) && !/&c$/.test(t.slice(Math.max(0, i - 2), i))) { out += ch; i++; continue; } // a stray closing mark
    out += ch;
  }
  if (open >= 0) { out = out.slice(0, open) + out.slice(open + 1); QSTATS.dropped++; }
  return out;
}
function ccelVol(v) {
  if (!VOLS.has(v)) {
    let src = readFileSync(ccelVolPath(v), 'utf8');
    if (v === '04') src = src.replace(/`/g, '‘');
    VOLS.set(v, parseThml(src));
  }
  return VOLS.get(v);
}
function ccelDiv(v, id) {
  const d = findThml(ccelVol(v), (e) => /^div\d$/.test(e.name) && e.attrs.id === id);
  if (!d) throw new Error(`CCEL vol ${v}: no division ${id}`);
  if (!d.marked) {
    // mark the paragraphs that carry a text (centred or hanging, or opening with a verse marker)
    const walk = (n) => {
      for (const c of n.children) {
        if (typeof c === 'string' || c.name === 'note') continue;
        if (c.name === 'p') {
          const kids = c.children.filter((k) => typeof k !== 'string' || !/^[\s,.;]*$/.test(k));
          const verse = kids[0] && typeof kids[0] === 'object' && kids[0].name === 'scripCom';
          const els = c.children.filter((k) => typeof k === 'object' && k.name !== 'pb');
          const tail = c.children.slice(c.children.lastIndexOf(els[els.length - 1]) + 1).filter((k) => typeof k === 'string').join('');
          const italicText = kids[0] && typeof kids[0] === 'object' && kids[0].name === 'i' && els.length && els[els.length - 1].name === 'scripRef' && /^[\s.;,)]*$/.test(tail);
          const centre = /center|hang/.test(c.attrs.class || '') || italicText;
          if (verse || centre) {
            const sr = findThml(c, (e) => e.name === 'scripRef' || e.name === 'scripCom');
            const n2 = MARKS.push({ ref: sr ? fmtParsed(sr.attrs.parsed) : null, kind: verse ? 'verse' : 'centre' }) - 1;
            c.children.unshift(`⟦${n2}⟧`);
          }
        }
        walk(c);
      }
    };
    walk(d);
    d.marked = true;
  }
  return d;
}
const markOf = (b) => { const m = /^⟦(\d+)⟧\s*/.exec(textOf(b)); return m ? { ...MARKS[+m[1]], len: m[0].length } : null; };
const unmark = (s) => s.replace(/⟦\d+⟧\s*/g, '');
// headings that only repeat the work's title, the sermon number, the volume's end, …
const JUNK_HEAD = /^(several sermons|sermons? upon|sermon [ivxlc]+\b\.?$|sermond?\s|a practical (exposition|commentary)|an exposition|exposition|upon the|on the|of|or|and|the|with|containing|in several sermons|practically explained|the end of vol|printed by|epistle of james|chapter [ivxl]+\.?$|the (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) verse|the lord’s prayer|fifty-third chapter of isaiah|προλεγ)/i;
/** All the blocks of a CCEL division (its sub-divisions flattened), lightly tidied. */
function ccelBlocks(v, id, { keepHeads = false } = {}) {
  const raw = thmlBlocks(ccelDiv(v, id), {});
  const out = [];
  for (const b of raw) {
    let t = (v === '04' ? mendQuotes(textOf(b)) : textOf(b))
      .replace(/(?<=[a-z]) m (?=the |a |his |her |their |our |my |thy |this |that |all |him |them |it |which |whom )/g, ' in ') // "walk m the law"
      .replace(/(?<=[a-z]) lohich\b/g, ' which').replace('above fine god.', 'above fine gold.').replace('Preliminary Questionsare', 'Preliminary Questions Are')
      .replace(/\s*‘\s*’/g, '')
      .replace(/\s{2,}/g, ' ').trim();
    if (!unmark(t).trim()) continue;
    if (typeof b === 'object' && b.t === 'h') {
      if (!keepHeads && JUNK_HEAD.test(t.replace(/[.,:]$/, ''))) continue;
      out.push({ t: 'h', text: t });
    } else out.push(typeof b === 'string' ? t : { ...b, text: t });
  }
  return out;
}
const isMarkedText = (b) => { const m = markOf(b); return m && m.ref && textOf(b).length < 900; };
/** "Blessed are the undefiled … Lord.—Ver. 1." → { words: 'Blessed … Lord.', printed: 'Ver. 1' } */
function splitText(t) {
  const s = unmark(t).replace(/[;,]?\s*with,?\s*$/i, '').trim();
  const m = /^(.*?)[.,;:!?]?\s*[—–-]+\s*\(?((?:Ver|Vers|Verse|Verses)\.?\s*[\d, \-–&]+|(?:[1-3]\s*)?[A-Z][A-Za-z]+\.?\s+[ivxlcIVXLC]+\.?\s*[\d, \-–&]+)\.?\)?[.;,]*\s*$/.exec(s);
  if (!m) return { words: s, printed: null };
  let words = m[1].trim();
  const stop = /[.,;:!?]$/.test(words) ? '' : (s.slice(m[1].length).match(/^[.,;:!?]/) || [''])[0];
  return { words: words + stop, printed: m[2] };
}
const quoteWords = (w) => {
  let t = w.replace(/^\s*(?:[1-3]\s*)?[A-Z]{3,}[A-Za-z]*\.?\s+[IVXLC]+\.?\s*(?:v\.|ver\.|vers\.)?\s*[\d, ]+\.?\s*/, '') // a reference printed inside the quotation
    .replace(/^[\s—–.,;:-]+/, '').replace(/^[“"‘']+|[”"’']+$/g, '').replace(/[\s—–-]+([.?!]?)$/, '$1').replace(/[,;:]$/, '.').trim();
  t = t.replace(/^[a-z]/, (c) => c.toUpperCase());
  return `“${t}”`.replace(/([^.?!])”$/, '$1.”');
};
/** A sermon from CCEL: its text (one or more leading text paragraphs) becomes a sig block. */
function ccelSermon(v, id, n, { prefix = '', ref: refOverride, title, book, kjvBook } = {}) {
  let blocks = ccelBlocks(v, id);
  while (blocks.length && typeof blocks[0] === 'object' && blocks[0].t === 'h') blocks.shift();
  const texts = [];
  // the text, and a parallel text joined to it by "with,"
  while (blocks.length && markOf(blocks[0]) && textOf(blocks[0]).length < 900 && (texts.length === 0 ? (isMarkedText(blocks[0]) || markOf(blocks[0]).kind === 'centre') : texts[texts.length - 1].with)) {
    const m = markOf(blocks[0]);
    const raw = unmark(textOf(blocks[0]));
    const { words, printed } = splitText(raw);
    let ref = m.ref;
    if (kjvBook) {
      // the printed "Ver. 94" is more reliable than CCEL's markup (which has slips: "Ps 119:49")
      const pv = printed && /^(?:Ver|Vers|Verse|Verses)\.?\s*(\d+)(?:\s*[-–,&]\s*(\d+))?/i.exec(printed);
      if (pv) ref = `${refName(kjvBook[0])} ${kjvBook[1]}:${pv[1]}${pv[2] ? '–' + pv[2] : ''}`;
      else if (!ref || !ref.startsWith(refName(kjvBook[0]) + ' ')) {
        const loc = kjvLocate(kjvBook[0], kjvBook[1], words);
        if (loc) ref = `${refName(kjvBook[0])} ${kjvBook[1]}:${loc.a}${loc.b > loc.a ? '–' + loc.b : ''}`;
      }
    }
    texts.push({ words, ref, with: /with,?\s*$/i.test(raw) });
    blocks.shift();
  }
  if (!texts.length) throw new Error(`vol ${v} ${id}: no text found for sermon ${n}`);
  if (book) for (const x of texts) if (x.ref && !x.ref.startsWith(book[0] + ' ') && x.ref.includes(` ${book[1]}:`) && texts.length === 1) x.ref = x.ref.replace(/^.* (\d+:)/, `${book[0]} $1`); // a misparsed book name
  const ref = refOverride || texts[0].ref;
  const sig = texts.map((x, i) => `${i ? 'with ' : ''}${quoteWords(x.words)}${x.ref ? ' — ' + x.ref : ''}`).join('; ');
  return { title: title || `${prefix}Sermon ${n}. ${ref}`, blocks: [{ t: 'sig', text: sig }, ...finishMarks(blocks)] };
}
/** Remaining marked paragraphs: a short centred line ("APPLICATION.") is a heading. */
function finishMarks(blocks) {
  return blocks.map((b) => {
    const m = markOf(b);
    if (!m) return b;
    const t = unmark(textOf(b)).trim();
    if (!m.ref && t.length < 80 && !/[a-z].*[.;,]\s+[a-z]/.test(t) && !/,$/.test(t)) return { t: 'h', text: /[a-z]/.test(t) ? t.replace(/\.$/, '') : titleCase(t).replace(/\.$/, '') };
    if (m.ref && t.length < 900) { const { words } = splitText(t); return { t: 'q', text: `${quoteWords(words)} — ${m.ref}` }; }
    if (m.ref) return t;
    return typeof b === 'string' ? t : { ...b, text: t };
  });
}
/** A whole division as one chapter (prefaces, epistles). */
function ccelWhole(v, id, title) {
  const blocks = ccelBlocks(v, id);
  while (blocks.length && typeof blocks[0] === 'object' && blocks[0].t === 'h' && blocks[0].text.length < 60) blocks.shift();
  return { title, blocks: finishMarks(blocks) };
}
/**
 * Split divisions at their marked text paragraphs (James's verses, the clauses of the Lord's
 * Prayer): each piece is titled by `titleFor(mark, text)`; a piece's text becomes its sig.
 */
function ccelSplit(v, ids, { isCut, titleFor, leadTitle, sigFor }) {
  const chapters = [];
  for (const id of ids) {
    const blocks = ccelBlocks(v, id);
    let cur = null;
    for (const b of blocks) {
      const m = markOf(b);
      if (m && isCut(m, unmark(textOf(b)))) {
        // a sub-division's title just before its text (CCEL's, sometimes wrong) is not wanted
        while (cur && cur.blocks.length && cur.blocks[cur.blocks.length - 1].t === 'h') cur.blocks.pop();
        const t = unmark(textOf(b));
        const { words } = splitText(t);
        const sig = (sigFor && sigFor(m, words)) || `${quoteWords(words.replace(/^[—–-]+\s*/, '').replace(/^Ver\.?\s*[\d\-–, ]+\.\s*/i, ''))}${m.ref ? ' — ' + m.ref : ''}`;
        cur = { title: titleFor(m, words), blocks: [{ t: 'sig', text: sig }] };
        chapters.push(cur);
        continue;
      }
      if (!cur) { cur = { title: leadTitle ? leadTitle(id) : 'Introduction', blocks: [] }; chapters.push(cur); }
      cur.blocks.push(b);
    }
  }
  for (const c of chapters) c.blocks = finishMarks(c.blocks);
  return chapters.filter((c) => c.blocks.some((b) => typeof b === 'string'));
}

// ═════════════════════════════ Manton: TCP sermon series ═════════════════════════════
/**
 * The sermons (child divisions) of a TCP division, each opening with its text: an <epigraph>
 * or paragraph holding <bibl> (the reference) and <q> (the words). The text becomes a sig and
 * the title "Sermon N. John 17:1". part: { tcp, path, from?, to?, number?: first number,
 * book?: KJV id and chapter for texts printed without a reference, e.g. ['PSA', 119] }
 */
function tcpSermons(file, part, rep) {
  const doc = parseXml(readFileSync(file, 'utf8'));
  let el = findAll(doc, 'text')[0];
  for (const i of part.path.split('.').map(Number)) el = kids(el).filter((k) => ['div', 'front', 'body', 'back', 'group', 'text'].includes(k.name))[i - 1];
  const subs = kids(el, 'div').filter((d) => /sermon|part/i.test(d.attrs.type || '') && !DIV_SKIP.test(d.attrs.type || ''));
  const from = part.from || 1, to = part.to || subs.length;
  const out = [];
  let ctx = part.book ? { name: refName(part.book[0]), chapter: part.book[1] } : null;
  let prevRef = null;
  subs.slice(from - 1, to).forEach((d, k) => {
    const n = (part.number || from) + k;
    const own = kids(d, 'head')[0];
    const body = d.children.filter((c) => c !== own);
    const texts = [];
    let i = 0;
    for (; i < body.length; i++) {
      const c = body[i];
      if (typeof c === 'string') { if (c.trim()) break; continue; }
      if (['pb', 'milestone', 'lb', 'fw', 'note', 'figure'].includes(c.name)) continue;
      if (c.name === 'head' && texts.length === 0 && /epistle|chapter/i.test(inline(c))) continue; // "The Second Epistle to the Corinthians, Chapter V."
      const bibls = findAll(c, 'bibl'), qs = c.name === 'q' ? [c] : findAll(c, 'q');
      if (c.name === 'epigraph' || ((c.name === 'p' || c.name === 'q') && (bibls.length || qs.length) && (c.name === 'q' || !kids(c).length || kids(c).every((x) => ['bibl', 'q', 'hi', 'lb', 'note'].includes(x.name))))) {
        const refs = bibls.map((b) => cleanTcp(inline(b), rep));
        const words = qs.length ? qs.map((q) => cleanTcp(inline(q), rep)) : [cleanTcp(inline({ ...c, children: c.children.filter((x) => !(typeof x === 'object' && x.name === 'bibl')) }), rep)];
        words.forEach((w, j) => texts.push({ words: w, printed: refs[j] ?? (j === 0 ? refs[0] : null) }));
        if (!qs.length && !refs.length) break;
        continue;
      }
      break;
    }
    if (!texts.length) {
      // a sermon that continues the application of the last one, without a text of its own
      console.log(`  sermon ${n}: no text printed; continues ${prevRef}`);
      out.push({ title: `${part.prefix || ''}Sermon ${n}. ${prevRef}`, fixedTitle: true, noArg: true, blocks: tcpBlocks({ name: 'x', attrs: {}, children: body }, rep) });
      return;
    }
    for (const x of texts) {
      x.ref = x.printed ? fmtPrinted(x.printed, ctx) : null;
      if (x.ref && part.book && !x.ref.startsWith(`${refName(part.book[0])} ${part.book[1]}:`)) {
        const loc = kjvLocate(part.book[0], part.book[1], x.words);
        console.log(`  sermon ${n}: printed “${x.printed}” → ${loc ? `${refName(part.book[0])} ${part.book[1]}:${loc.a}` : 'kept'}`);
        if (loc) x.ref = `${refName(part.book[0])} ${part.book[1]}:${loc.a}${loc.b > loc.a ? '–' + loc.b : ''}`;
      }
      if (!x.ref && part.book) {
        const loc = kjvLocate(part.book[0], part.book[1], x.words);
        if (loc) x.ref = `${refName(part.book[0])} ${part.book[1]}:${loc.a}${loc.b > loc.a ? '–' + loc.b : ''}`;
      }
      const m = x.ref && /^(.*) (\d+):/.exec(x.ref);
      if (m) ctx = { name: m[1], chapter: +m[2] };
    }
    // texts that are consecutive verses of one passage: one reference "John 17:1–2"
    const refs = texts.map((x) => x.ref).filter(Boolean);
    let ref = refs[0] || '';
    if (refs.length > 1) {
      const ms = refs.map((r) => /^(.*) (\d+):(\d+)(?:–(\d+))?$/.exec(r));
      if (ms.every((m) => m && m[1] === ms[0][1] && m[2] === ms[0][2])) ref = `${ms[0][1]} ${ms[0][2]}:${ms[0][3]}–${ms[ms.length - 1][4] || ms[ms.length - 1][3]}`;
    }
    if (!ref) console.warn(`  ! ${part.path} sermon ${n}: no reference for “${texts[0].words.slice(0, 60)}”`);
    const sameRef = texts.every((x) => !x.ref || x.ref === texts[0].ref);
    const sig = sameRef && texts.length > 1
      ? `${quoteWords(texts.map((x) => x.words.replace(/^[—–-]+\s*/, '')).join(' '))}${ref ? ' — ' + ref : ''}`
      : texts.map((x) => `${quoteWords(x.words.replace(/^[—–-]+\s*/, '').replace(/^\.\s*/, ''))}${x.ref ? ' — ' + x.ref : ''}`).join(' ');
    const blocks = tcpBlocks({ name: 'x', attrs: {}, children: body.slice(i) }, rep);
    prevRef = ref;
    out.push({ title: `${part.prefix || ''}Sermon ${n}${ref ? '. ' + ref : ''}`, fixedTitle: true, noArg: true, blocks: [{ t: 'sig', text: sig }, ...blocks] });
  });
  return out;
}
/** TCP front matter (an epistle or preface) as one chapter */
function tcpFront(file, path, title, rep) { return tcpBook(file, { chapters: [{ path, title }] }, rep).map((c) => ({ ...c, fixedTitle: true })); }

// ═════════════════════════════ Manton: Hebrews 11 from the Nichol OCR ═════════════════════════════
/**
 * The sermons on Hebrews 11 (Nichol vols XIII–XV) are in neither CCEL nor the TCP. Their text
 * is the archive.org OCR of the Toronto scans (…mantuoft), cross-checked word by word against
 * the Princeton scans (…mant) of the same volumes; the text of each sermon is mended from the
 * KJV where the OCR misread it, and Greek and Hebrew words (which OCR turns to gibberish) are
 * shown as "[Greek]".
 */
const HEB_RUNNING = /SERM[O0]NS?\s+UP[O0][NXK]\s+HEB|^\s*\[?S[EK]R\.\s+[IVXLC]+\.?\]?\s*$|^\s*(?:VER|YER|VEK|YEK)\S*\.?\s*[\dIl]+\.?\]/i;
/**
 * The three volumes' text, cut to the sermons on Hebrews 11, with a "@@S n" line where sermon n
 * begins. A sermon's heading is looked for between the last page headed with the previous
 * sermon's number ("[SER. XXXV.") and the first page headed with its own; when the OCR lost the
 * heading, the sermon begins at its text ("… — HEB. xi. 7.") in that stretch.
 */
let HEB_LINES = null;
function hebrewsText() {
  if (HEB_LINES) return HEB_LINES;
  const vol = (v) => readFileSync(iaSrc(`completeworksoft${v}mantuoft`), 'utf8').replace(/\r/g, '').split('\n');
  const from = (lines, re, nth = 1) => { let k = 0; const i = lines.findIndex((l) => re.test(l.trim()) && ++k === nth); if (i < 0) throw new Error(`hebrews: ${re} not found`); return i; };
  const v13 = vol('13'), v14 = vol('14'), v15 = vol('15');
  const c15 = v15.slice(from(v15, /^S\w+\s+LXIII\.?$/) - 4);
  const parts = [
    v13.slice(from(v13, /^ELEVENTH\s+CHAPTER\s+OF\s+HEBREWS/)),
    v14.slice(from(v14, /^S\w+\s+XVIII\.?$/) - 4),
    c15.slice(0, from(c15, /^A\s+TREATISE\b/)),
  ];
  const romanOcr = (r) => { const t = r.replace(/Y/g, 'V').replace(/[l1]/g, 'I'); return /^[IVXLC]+$/.test(t) ? fromRoman(t) : 0; };
  const out = [];
  let expect = 1;
  for (const lines of parts) {
    // the sermon named in each page's running head
    const head = lines.map((l) => { if (!/HEB/i.test(l) || l.length > 70) return 0; const m = /\[\s*\S{1,4}\.?,?\s*([IVXLCYl1]{1,8})\s*[.,;]?\s*$/.exec(l.trim()); return m ? romanOcr(m[1]) : 0; });
    const anchors = new Map();
    let lo = 0;
    while (expect <= 65) {
      const firstOwn = head.findIndex((n, i) => i >= lo && n === expect);
      const nextHead = head.findIndex((n, i) => i >= lo && n > expect);
      if (firstOwn < 0 && nextHead < 0) break; // continues in the next volume
      let hi = firstOwn >= 0 ? firstOwn : nextHead;
      const lastPrev = (() => { let k = -1; head.forEach((n, i) => { if (i < hi && n && n < expect) k = i; }); return k; })();
      // the page on which a sermon begins already carries its number, so look a page further
      const nextOther = head.findIndex((n, i) => i > hi && n > expect);
      const win = [Math.max(lo, lastPrev + 1), Math.min(hi + 90, nextOther < 0 ? lines.length : nextOther)];
      const headRe = new RegExp(`S\\W*[EK]\\W*[RKB]\\W*[MN]\\W*[O0]\\W*[NX]\\W*\\s+${romanRe(expect)}\\s*[.,]?\\s*$`);
      let at = -1;
      for (let i = win[0]; i < win[1] && i < lines.length; i++) if (lines[i].trim().length < 30 && headRe.test(lines[i].trim())) { at = i + 1; break; }
      if (at < 0) for (let i = win[0]; i < win[1] && i < lines.length; i++) {
        if (/H\s*E\s*B\s*\.?\s*x\S{0,2}\.?\s*[\d, \-]+\.\s*$/.test(lines[i]) && /[—-]\s*H|^\W*H\s*E\s*B/.test(lines[i].trim())) { let k = i; while (k > win[0] && lines[k - 1].trim()) k--; at = k; break; }
      }
      if (at < 0) throw new Error(`hebrews: sermon ${expect} not found (lines ${win[0]}–${win[1]})`);
      anchors.set(at, expect);
      lo = at;
      expect++;
    }
    lines.forEach((l, i) => { if (anchors.has(i)) out.push('', `@@S ${anchors.get(i)}`, ''); if (!HEB_RUNNING.test(l)) out.push(l); });
  }
  if (expect !== 66) throw new Error(`hebrews: only ${expect - 1} sermons found`);
  HEB_LINES = out;
  return out;
}
const romanRe = (n) => roman(n).split('').map((ch) => (ch === 'I' ? '[IlL1]' : ch === 'V' ? '[VY]' : ch === 'X' ? '[XK]' : ch)).join('\\s*');
/** Greek words come out of the OCR as runs of nonsense ("8v<ria or irlffTt^"): mark them. */
function markGreek(t, vocab) {
  const known = (w) => (vocab.get(w.toLowerCase()) || 0) >= 2;
  const odd = (w) => {
    const L = w.replace(/[^A-Za-z]/g, '');
    if (!L || L.length < 2 && !/[<>^~{}|\\*#@$%=+]/.test(w)) return false;
    if (known(L) || /^[ivxlcIVXLC]+$/.test(L)) return false;
    return /[<>^~{}|\\*#@$%=+]/.test(w) || /[a-z][A-Z]/.test(w) || /\d[A-Za-z]|[A-Za-z]\d/.test(w) || /[^aeiouy\W\d]{5,}/i.test(L);
  };
  const toks = t.replace(/—/g, ' \u2014 ').split(/(\s+)/);
  let changed = false;
  for (let i = 0; i < toks.length; i += 2) {
    if (!toks[i] || !odd(toks[i])) continue;
    let j = i;
    while (j + 2 < toks.length && j - i < 8 && toks[j + 2] && (odd(toks[j + 2]) || (!known(toks[j + 2].replace(/[^A-Za-z]/g, '')) && toks[j + 2].replace(/[^A-Za-z]/g, '').length > 1 && !/^[ivxlcIVXLC]+[.,;]?$/.test(toks[j + 2])))) j += 2;
    const trail = (toks[j].match(/[,;:.)]+$/) || [''])[0];
    toks.splice(i, j - i + 1, `[Greek]${trail}`);
    changed = true;
  }
  return changed ? toks.join('').replace(/(\[Greek\][,;:]?\s*){2,}/g, '[Greek] ').replace(/ \u2014 /g, '—') : t;
}
function buildHebrews(spec) {
  const all = hebrewsText();
  const at = (n) => all.indexOf(`@@S ${n}`);
  const [first, last] = spec.range;
  const raw = all.slice(at(first), last < 65 ? at(last + 1) : all.length);
  const chapters = [];
  for (let n = first; n <= last; n++) chapters.push({ find: '@@S', re: `^@@S ${n}$`, title: `Sermon ${n}` });
  const part = join(RAW, 'work', `${spec.id}.src.txt`);
  mkdirSync(dirname(part), { recursive: true });
  writeFileSync(part, raw.join('\n'));
  const { text, titles } = prepareOcr({ ...spec, chapters }, part);
  const tmpTxt = join(RAW, 'work', `${spec.id}.txt`);
  const tmpBook = join(RAW, 'work', `${spec.id}.book`);
  writeFileSync(tmpTxt, text);
  execFileSync('node', [TEXT, tmpTxt, '--id', spec.id, '--ocr', '--chapter', '^@@CHAPTER', '--titles', titles.join('|'), '--min-chars', '50', '--out', tmpBook], { stdio: ['ignore', 'ignore', 'inherit'] });
  const book = { ...spec, chapters: readJson(tmpBook).chapters };
  const vocab = new Map(modernVocab());
  for (const c of book.chapters) for (const x of c.blocks) for (const w of textOf(x).toLowerCase().match(/[a-z]+/g) || []) vocab.set(w, (vocab.get(w) || 0) + 0.25);
  const fixAbbr = (t) => t
    .replace(/\b[KEB]om\.(?=\s)/g, 'Rom.').replace(/\bKev\.(?=\s)/g, 'Rev.').replace(/\bEev\.(?=\s)/g, 'Rev.').replace(/\bMai\.(?=\s)/g, 'Mal.').replace(/\bBxod\.(?=\s)/g, 'Exod.').replace(/\bGrod\b/g, 'God')
    .replace(/\b[Il](?=[xvi]{1,6}\b)/g, 'l').replace(/\bxr\.(?=\s)/g, 'xi.').replace(/(^|[—\s])(?:ll|Il|lI|II|H)EB\.(?=\s)/g, '$1HEB.').replace(/\bHeb\.\s+xL\b/g, 'Heb. xi.')
    .replace(/\b(\w{2,})\s+(tion|tions|sion|sions|ment|ments|ness|ance|ence|dence|ings|ledge|ture|eousness)\b/g, (m, a, b) => ((vocab.get((a + b).toLowerCase()) || 0) >= 2 && !((vocab.get(a.toLowerCase()) || 0) >= 2 && (vocab.get(b) || 0) >= 2) ? a + b : m));
  // "w" read as "i v" or "iu" ("i vas", "iuas"), a closing quote read as "/"
  const fixW = (t) => t.replace(/\b([iI]) ?[vu]([a-z]{1,9})\b/g, (m, i, rest) => ((vocab.get('w' + rest) || 0) >= 5 && !((vocab.get(m.toLowerCase().replace(/ /g, '')) || 0) >= 2) ? (i === 'I' ? 'W' : 'w') + rest : m))
    .replace(/([a-z.,;?!])\/(?=\s|$)/g, '$1’');
  // a text whose reference fell into the next paragraph ("…pleased God.—" / "HEB. xi. 5.")
  for (const c of book.chapters) for (let k = 0; k < Math.min(3, c.blocks.length - 1); k++) {
    if (/[—-]\s*$/.test(textOf(c.blocks[k])) && /^H\s*E\s*B\.?\s*x\S{0,2}\.?\s*[\d, \-]+\.?$/.test(textOf(c.blocks[k + 1]).trim())) { c.blocks.splice(k, 2, `${textOf(c.blocks[k])}${textOf(c.blocks[k + 1]).trim()}`); break; }
  }
  mapBlocks(book, (x) => {
    const t = smartQuotes(markGreek(fixW(fixAbbr(ocrTidy(textOf(x)))), vocab)).replace(/&c;/g, '&c.;')
      .replace(/\bVOL\.\s+[xvilXVIL1]+\.\s+\d*\s*[A-Z]{0,2}\s+(?=[a-z])/g, '') // a printer's signature mark
      // an opening quotation mark the OCR lost after a reference: "2 Sam. x. 12, Be of good courage … good.’"
      .replace(/((?:[1-3]\s)?[A-Z][a-z]+\.?\s+[ivxlc]+\.\s*[\d\-–, ]*\d,\s)(?=[A-Z][^‘’]{2,400}’)/g, '$1‘')
      .replace(/—(?=[A-Z][^‘’—]{2,300}’)/g, '—‘');
    if (!t || /^[\W\d]{0,3}$/.test(t)) return null;
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  crossCorrect(book, spec.witness, vocab);
  ocrRepairWords(book, modernVocab());
  // the text of each sermon: "By which he obtained witness … gifts.—HEB. XI. 4." → a sig, mended from the KJV
  book.chapters.forEach((c, ci) => {
    // a text left at the end of the previous sermon, its reference opening this one
    const prev = book.chapters[ci - 1];
    if (prev && /^\W*H\s*E\s*B\.?\s*x\S{0,2}\.?\s*[\d, \-]+\.?$/.test(textOf(c.blocks[0]).trim()) && /[—-]\s*$/.test(textOf(prev.blocks[prev.blocks.length - 1]))) {
      c.blocks[0] = `${textOf(prev.blocks.pop())}${textOf(c.blocks[0]).trim()}`;
    }
  });
  for (const c of book.chapters) {
    const i = c.blocks.findIndex((x, k) => k < 3 && /(?:—|-|\s)\s*H\s*E\s*B\s*\.?\s*[xX][iIlL1]\.?\s*[\d, \-–]+\.?\s*$/.test(textOf(x)) && textOf(x).length < 700);
    if (i < 0) { console.warn(`  ! ${c.title}: no text found`); continue; }
    const t = textOf(c.blocks[i]).replace(/^[“"‘']+/, '');
    const m = /^(.*?)[\s.,;:]*[—-]*\s*H\s*E\s*B\s*\.?\s*[xX][iIlL1]\.?\s*([\d, \-–]+)\.?\s*$/.exec(t);
    const vs = m[2].match(/\d+/g).map(Number);
    const ref = `Hebrews 11:${vs[0]}${vs.length > 1 ? '–' + vs[vs.length - 1] : ''}`;
    const mended = kjvWindow('HEB', 11, vs[0], vs[vs.length - 1], m[1], vocab);
    c.blocks.splice(0, i + 1, { t: 'sig', text: `${quoteWords(mended || m[1])} — ${ref}` });
    c.title = `${c.title}. ${ref}`;
  }
  return book;
}

// ═════════════════════════════ the books ═════════════════════════════
const NICHOL = 'From the Nichol edition of Manton’s Works (1870–75), as transcribed by CCEL.';
const sectionsOf = (node) => node.children.filter((c) => typeof c !== 'string' && /^div\d$/.test(c.name));
/** The sermon divisions of a CCEL work (its child divisions, without prefaces). */
function ccelSermonIds(v, id) {
  return sectionsOf(ccelDiv(v, id)).filter((d) => !/^(to the|the epistle|preface|editorial)/i.test(d.attrs.title || '')).map((d) => d.attrs.id);
}
/** Psalm 119, sermons 1–158 (Nichol vols VI–VIII): [{ v, id, n }] */
let PS119 = null;
function ps119Ccel() {
  if (PS119) return PS119;
  PS119 = [];
  for (const v of ['06', '07', '08']) for (const id of ccelSermonIds(v, 'iii')) PS119.push({ v, id, n: PS119.length + 1 });
  if (PS119.length !== 158) throw new Error(`Psalm 119: expected 158 sermons in CCEL, found ${PS119.length}`);
  return PS119;
}
/** Psalm 119 volumes: sermons [from, to] — the first five from CCEL, the sixth from the TCP. */
const PS119_VOLS = [[1, 35], [36, 63], [64, 92], [93, 123], [124, 158], [159, 190]]; // each begins a Hebrew letter section
/** The CCEL Psalm 119 sermons from..to, numbered through the whole series */
function ps119Chapters(from, to) {
  return ps119Ccel().slice(from - 1, to).map((s) => {
    const ch = ccelSermon(s.v, s.id, s.n, { kjvBook: ['PSA', 119] });
    s.verse = +((/119:(\d+)/.exec(ch.title) || [])[1] || 0);
    if (!s.verse) throw new Error(`Psalm 119 sermon ${s.n}: no verse (${ch.title})`);
    return ch;
  });
}

const BOOKS = [];
BOOKS.push(
  {
    id: 'manton-james', kind: 'ccel', title: 'A Practical Commentary on the Epistle of James', author: 'Thomas Manton', year: 1651, category: 'puritan', chunk: 45000,
    description: `Manton’s verse-by-verse exposition of James, “with notes” of doctrine and application drawn from every clause: trials and temptations, hearing and doing the word, respect of persons, faith and works, the tongue, worldliness, patience and prayer. ${NICHOL}`,
    source: ccelPage('04'),
    build: () => [
      ccelWhole('04', 'i_2', 'The Epistle Dedicatory'),
      ccelWhole('04', 'iii.ii', 'An Advertisement to the Reader'),
      ccelWhole('04', 'iii.iii', 'A Preface to the Whole Epistle'),
      ...ccelSplit('04', ['iv', 'v', 'vi', 'vii', 'viii'], { isCut: (m) => m.kind === 'verse' || (m.ref && /^James 1:1$/.test(m.ref)), sigFor: (m) => kjvSig(m.ref), titleFor: (m) => m.ref.replace(/^James (\d+):(\d+)(?:–(\d+))?$/, (x, c, a, b) => `James ${c}:${a}${b ? '–' + b : ''}`) }),
    ],
  },
  {
    id: 'manton-lords-prayer', kind: 'ccel', title: 'A Practical Exposition of the Lord’s Prayer', author: 'Thomas Manton', year: 1684, category: 'puritan', chunk: 45000,
    description: `Manton opens the pattern prayer clause by clause — the address to “Our Father which art in heaven,” the six petitions and the doxology — after an introduction on Matthew 6:6–8 about secret prayer and the right manner of praying. ${NICHOL}`,
    source: ccelPage('01'),
    build: () => {
      const CLAUSES = ['Our Father which art in heaven', 'Which art in heaven', 'Hallowed be thy name', 'Thy kingdom come', 'Thy will be done in earth, as it is in heaven', 'Give us this day our daily bread', 'And forgive us our debts, as we forgive our debtors', 'As we forgive our debtors', 'And lead us not into temptation', 'But deliver us from evil', 'For thine is the kingdom, and the power, and the glory, for ever. Amen', 'For ever. Amen'];
      const VERSE = { 'Our Father which art in heaven': 9, 'Which art in heaven': 9, 'Hallowed be thy name': 9, 'Thy kingdom come': 10, 'Thy will be done in earth, as it is in heaven': 10, 'Give us this day our daily bread': 11, 'And forgive us our debts, as we forgive our debtors': 12, 'As we forgive our debtors': 12, 'And lead us not into temptation': 13, 'But deliver us from evil': 13, 'For thine is the kingdom, and the power, and the glory, for ever. Amen': 13, 'For ever. Amen': 13 };
      const key = (t) => CLAUSES.find((c) => c.toLowerCase() === t.replace(/[.\s]+$/, '').toLowerCase());
      const chs = ccelSplit('01', ['iv'], {
        isCut: (m, t) => !!key(t) || /^But thou, when thou prayest/.test(t),
        titleFor: (m, w) => (/^But thou/.test(w) ? 'Introduction: Secret Prayer' : key(w)),
        leadTitle: () => 'Preface',
      });
      for (const c of chs) {
        const k = CLAUSES.find((x) => x === c.title);
        if (k && c.blocks[0].t === 'sig') c.blocks[0].text = `“${k}${/Amen$/.test(k) ? '.' : '.'}” — Matthew 6:${VERSE[k]}`;
        if (/^Introduction/.test(c.title)) c.blocks[0].text = c.blocks[0].text.replace(/ — .*$/, '') + ' — Matthew 6:6–8';
      }
      return chs;
    },
  },
  {
    id: 'manton-temptation-and-transfiguration', kind: 'ccel', title: 'Christ’s Temptation and Transfiguration', author: 'Thomas Manton', year: 1685, category: 'puritan', chunk: 45000,
    description: `Fourteen sermons: seven on Christ’s temptation in the wilderness (Matthew 4:1–11), showing how the Captain of our salvation met Satan with the written word, and seven on his transfiguration (Matthew 17:1–8), a pledge of the glory reserved for his people. ${NICHOL}`,
    source: ccelPage('01'),
    build: () => [
      ccelWhole('01', 'i_4', 'To the Reader'),
      ...ccelSermonIds('01', 'v_1').map((id, i) => ccelSermon('01', id, i + 1, { prefix: 'The Temptation, ' })),
      ...ccelSermonIds('01', 'vi_2').map((id, i) => ccelSermon('01', id, i + 1, { prefix: 'The Transfiguration, ' })),
    ],
  },
  {
    id: 'manton-christs-eternal-existence', kind: 'ccel', title: 'Christ’s Eternal Existence and the Dignity of His Person', author: 'Thomas Manton', year: 1685, category: 'puritan', chunk: 45000,
    description: `Eight sermons on Colossians 1:14–20 — redemption through Christ’s blood, Christ the image of the invisible God, the Creator and upholder of all things, the head of the church, in whom all fulness dwells, who made peace by the blood of his cross — asserting his eternal Godhead against the Socinians. ${NICHOL}`,
    source: ccelPage('01'),
    build: () => [
      ccelWhole('01', 'i_6', 'To the Christian Reader'),
      ...ccelSermonIds('01', 'vii_3').map((id, i) => ccelSermon('01', id, i + 1)),
    ],
  },
  {
    id: 'manton-2-thessalonians-2', kind: 'ccel', title: 'Eighteen Sermons on 2 Thessalonians 2', author: 'Thomas Manton', year: 1679, category: 'puritan', chunk: 45000,
    description: `Manton’s sermons on the second chapter of Second Thessalonians: the coming of Christ and the falling away, the rise, growth and fall of the man of sin, the strong delusion sent on those who receive not the love of the truth, and the comfort and establishment of the elect who are chosen to salvation. ${NICHOL}`,
    source: ccelPage('03'),
    build: () => [
      ccelWhole('03', 'i_2', 'To the Reader'),
      ...ccelSermonIds('03', 'iii').map((id, i) => ccelSermon('03', id, i + 1, { book: ['2 Thessalonians', 2] })),
    ],
  },
  {
    id: 'manton-isaiah-53', kind: 'ccel', title: 'A Practical Exposition of Isaiah 53', author: 'Thomas Manton', year: 1703, category: 'puritan', chunk: 45000,
    description: `Manton’s exposition, verse by verse, of the fifty-third chapter of Isaiah — the man of sorrows despised and rejected, wounded for our transgressions, the Lord laying on him the iniquity of us all, his silence before his shearers, and his seeing the travail of his soul and justifying many. ${NICHOL}`,
    source: ccelPage('03'),
    build: () => {
      const ids = ['iv.ii', 'iv.iii', 'iv.iv', 'v_1', 'vi_1', 'vii_1', 'viii_1', 'ix_1', 'x_1', 'xi_1', 'xii_1', 'xiii_1'];
      return [ccelWhole('03', 'i_3', 'To the Reader'), ...ids.map((id, i) => {
        const c = ccelWhole('03', id, `Isaiah 53:${i + 1}`);
        const v = kjv('ISA').chapters[52][i];
        if (typeof c.blocks[0] === 'string' && c.blocks[0].length < 400 && /—\s*Isa/.test(c.blocks[0])) c.blocks.shift();
        else if (typeof c.blocks[0] === 'string' && c.blocks[0].length < 300 && !/[a-z]\. [A-Z]/.test(c.blocks[0].replace(/\.$/, ''))) c.blocks.shift();
        c.blocks.unshift({ t: 'sig', text: `“${v.replace(/[,;:]$/, '.')}” — Isaiah 53:${i + 1}` });
        return c;
      })];
    },
  },
);
BOOKS.push({
  id: 'manton-philippians-3', kind: 'ccel', title: 'Sermons on Philippians 3:7–21', author: 'Thomas Manton', year: 1701, category: 'puritan', chunk: 45000,
  description: `Seventeen sermons on Paul’s counting all things loss for the excellency of the knowledge of Christ Jesus: to win Christ and be found in him, to know the power of his resurrection, to forget the things behind and press toward the mark, to walk by the apostle’s pattern, and to wait as citizens of heaven for the Saviour who shall change our vile body. ${NICHOL}`,
  source: ccelPage('20'),
  build: () => ccelSermonIds('20', 'i_2').map((id, i) => ccelSermon('20', id, i + 1, { kjvBook: ['PHP', 3] })),
});
// Psalm 119: five volumes from CCEL, the sixth (sermons 159–190) from the first edition
const PS119_DESC = (a, b, va, vb) => `Sermons ${a}–${b} of Manton’s one hundred and ninety sermons on Psalm 119, preached verse by verse: the blessedness of the undefiled, delight in God’s word, affliction and comfort, and the life of obedience (verses ${va}–${vb}).`;
PS119_VOLS.slice(0, 5).forEach(([a, b], i) => BOOKS.push({
  id: `manton-psalm-119-${i + 1}`, kind: 'ccel', title: `Sermons on Psalm 119, Volume ${i + 1}`, author: 'Thomas Manton', year: 1681, category: 'puritan', chunk: 45000,
  description: null, ps119: [a, b], source: ccelPage(['06', '06', '07', '07', '08'][i]),
  build() { const chs = ps119Chapters(a, b); const vs = ps119Ccel().slice(a - 1, b).map((s) => s.verse); this.description = `${PS119_DESC(a, b, vs[0], vs[vs.length - 1])} ${NICHOL}`; this.title = `Sermons on Psalm 119, Volume ${i + 1} (Verses ${vs[0]}–${vs[vs.length - 1]})`; return chs; },
}));
const FIRST = (y) => `From the first edition of ${y}, in its original spelling.`;
const IA = (...vols) => vols.flatMap((v) => (v === '12' ? ['completeworksoft12mant', 'completeworkoft12mantuoft'] : [`completeworksoft${v}mant`, `completeworksoft${v}mantuoft`]));
BOOKS.push(
  {
    id: 'manton-psalm-119-6', kind: 'tcp', title: 'Sermons on Psalm 119, Volume 6 (Verses 142–176)', author: 'Thomas Manton', year: 1681, category: 'puritan',
    description: `${PS119_DESC(159, 190, 142, 176).replace(/\)\.$/, ') — the last thirty-two sermons, ending with “I have gone astray like a lost sheep; seek thy servant.”')} ${FIRST(1681)}`,
    source: tcpSource('A51842'), tcp: ['A51842'], regularise: true, chunk: 45000, witness: IA('09'),
    parts: [{ tcp: 'A51842', sermons: true, path: '2.1', from: 159, to: 190, book: ['PSA', 119] }],
  },
  {
    id: 'manton-matthew-25', kind: 'tcp', title: 'Sermons on Matthew 25', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `Twenty-seven sermons on the twenty-fifth chapter of Matthew: the parable of the ten virgins, wise and foolish, waiting for the Bridegroom; the parable of the talents; and Christ’s coming to judge all nations. ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('09', '10'),
    parts: [{ tcp: 'A51846', sermons: true, path: '2.1.2.1', book: ['MAT', 25] }],
  },
  {
    id: 'manton-john-17-1', kind: 'tcp', title: 'Sermons on John 17, Part 1 (Verses 1–13)', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `The first twenty-one of Manton’s forty-five sermons on Christ’s prayer in John 17: the hour come, the Son glorifying the Father and glorified by him, eternal life in knowing the only true God and Jesus Christ, the finished work, and Christ’s intercession for those the Father gave him out of the world — that he would keep them through his own name. ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('10'),
    parts: [{ tcp: 'A51846', sermons: true, path: '2.1.2.2', from: 1, to: 21, book: ['JHN', 17] }],
  },
  {
    id: 'manton-john-17-2', kind: 'tcp', title: 'Sermons on John 17, Part 2 (Verses 14–26)', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `The last twenty-four of Manton’s sermons on John 17: the disciples hated by the world and kept from the evil, sanctified through the truth, sent into the world as Christ was sent; his prayer for all who shall believe through their word, that they may be one, and that they may be with him where he is to behold his glory. ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('10', '11'),
    parts: [{ tcp: 'A51846', sermons: true, path: '2.1.2.2', from: 22, to: 45, book: ['JHN', 17] }],
  },
  {
    id: 'manton-romans-6', kind: 'tcp', title: 'Sermons on Romans 6', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `Twenty-four sermons on the sixth chapter of Romans: that grace gives no licence to sin, our death to sin and newness of life by union with Christ in his death and resurrection, reckoning ourselves dead to sin and alive to God, yielding our members as instruments of righteousness, and the wages of sin set against the gift of God. ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('11'),
    parts: [{ tcp: 'A51846', sermons: true, path: '2.1.2.3', book: ['ROM', 6] }],
  },
  {
    id: 'manton-romans-8-1', kind: 'tcp', title: 'Sermons on Romans 8, Part 1 (Verses 1–16)', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `The first half of Manton’s sermons on Romans 8: no condemnation to them that are in Christ Jesus, the law of the Spirit of life, walking after the Spirit, the carnal and the spiritual mind, the indwelling Spirit, mortifying the deeds of the body, and the Spirit of adoption bearing witness with our spirit that we are the children of God. ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('11', '12'),
    parts: [{ tcp: 'A51846', chapters: [{ path: '2.2.1.2', title: 'To the Lord and Lady Wharton, by John Howe' }] }, { tcp: 'A51846', sermons: true, path: '2.2.2.1', from: 1, to: 24, book: ['ROM', 8] }],
  },
  {
    id: 'manton-romans-8-2', kind: 'tcp', title: 'Sermons on Romans 8, Part 2 (Verses 17–37)', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `The second half of Manton’s sermons on Romans 8: heirs of God and joint-heirs with Christ, the sufferings of this present time, the earnest expectation of the creature, the groaning of creation and of the saints, the Spirit helping our infirmities in prayer, all things working together for good, the golden chain of predestination, calling, justification and glorification, and the triumph of faith: “Who shall separate us from the love of Christ?” ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('12'),
    parts: [{ tcp: 'A51846', sermons: true, path: '2.2.2.1', from: 25, to: 47, book: ['ROM', 8] }],
  },
  {
    id: 'manton-2-corinthians-5', kind: 'tcp', title: 'Sermons on 2 Corinthians 5', author: 'Thomas Manton', year: 1684, category: 'puritan',
    description: `Manton’s sermons on the fifth chapter of Second Corinthians, verse by verse: the house not made with hands, groaning to be clothed upon, walking by faith and not by sight, the judgment seat of Christ, the constraining love of Christ, the new creature, and the ministry of reconciliation — God made him to be sin for us, that we might be made the righteousness of God in him. ${FIRST(1684)}`,
    source: tcpSource('A51846'), tcp: ['A51846'], regularise: true, chunk: 45000, witness: IA('12', '13'),
    parts: [{ tcp: 'A51846', sermons: true, path: '2.2.2.2', book: ['2CO', 5] }],
  },
  {
    id: 'manton-titus-2', kind: 'tcp', title: 'Sermons on Titus 2:11–14', author: 'Thomas Manton', year: 1693, category: 'puritan',
    description: `Twenty-two sermons on “the grace of God that bringeth salvation hath appeared to all men, teaching us that, denying ungodliness and worldly lusts, we should live soberly, righteously, and godly in this present world; looking for that blessed hope,” and on Christ who gave himself for us to purify a peculiar people, zealous of good works. ${FIRST(1693)}`,
    source: tcpSource('A51840'), tcp: ['A51840'], regularise: true, chunk: 45000, witness: IA('16'),
    parts: [{ tcp: 'A51840', sermons: true, path: '2.1.2.1', book: ['TIT', 2] }],
    fix: (b) => { for (const c of b.chapters) c.blocks = c.blocks.map((x) => (x.t === 'h' ? { ...x, text: x.text.replace(/^J(I+d)\b/, 'I$1').replace(/^Ivth\b/, 'IVth').replace(/\.$/, '') } : x)); },
  },
);

const HEB_SOURCE = 'https://archive.org/details/completeworksoft14mantuoft';
const OCR_NOTE = 'From scans of the Nichol edition of Manton’s Works (1870–75), vols. XIII–XV.';
BOOKS.push(
  {
    id: 'manton-hebrews-11-1', kind: 'ocr', title: 'By Faith: Sermons on Hebrews 11, Part 1 (Verses 1–5)', author: 'Thomas Manton', year: 1689, category: 'puritan', chunk: 45000,
    description: `The first of three volumes of Manton’s sixty-five sermons on the eleventh chapter of Hebrews: faith the substance of things hoped for and the evidence of things not seen, the elders’ good report, the worlds framed by the word of God, Abel’s more excellent sacrifice, and Enoch who walked with God and pleased him. ${OCR_NOTE}`,
    source: HEB_SOURCE, range: [1, 23], witness: ['completeworksoft13mant', 'completeworksoft14mant'],
  },
  {
    id: 'manton-hebrews-11-2', kind: 'ocr', title: 'By Faith: Sermons on Hebrews 11, Part 2 (Verses 6–10)', author: 'Thomas Manton', year: 1689, category: 'puritan', chunk: 45000,
    description: `Manton’s sermons on Hebrews 11:6–10: without faith it is impossible to please God, he that cometh to God must believe that he is and that he is a rewarder of them that diligently seek him; Noah moved with fear preparing the ark; and Abraham going out, not knowing whither he went, and looking for a city which hath foundations. ${OCR_NOTE}`,
    source: HEB_SOURCE, range: [24, 43], witness: ['completeworksoft14mant'],
  },
  {
    id: 'manton-hebrews-11-3', kind: 'ocr', title: 'By Faith: Sermons on Hebrews 11, Part 3 (Verses 11–31)', author: 'Thomas Manton', year: 1689, category: 'puritan', chunk: 45000,
    description: `Manton’s sermons on Hebrews 11:11–31: Sarah’s faith, the patriarchs who died in faith confessing themselves strangers and pilgrims, Abraham’s offering of Isaac, the blessings of Isaac and Jacob, Joseph’s charge concerning his bones, Moses choosing affliction with the people of God and enduring as seeing him who is invisible, the passover, the Red Sea, Jericho and Rahab. ${OCR_NOTE}`,
    source: HEB_SOURCE, range: [44, 65], witness: ['completeworksoft14mant', 'completeworksoft15mant'],
  },
);

// ═════════════════════════════ main ═════════════════════════════
function buildManton(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = buildTcp(spec);
  else if (spec.kind === 'ccel') book = { ...spec, chapters: spec.build.call(spec) };
  else if (spec.kind === 'ocr') book = buildHebrews(spec);
  else throw new Error(`unknown kind ${spec.kind}`);
  book.description = spec.description; book.title = spec.title;
  if (spec.chunk) book.chapters = chunkLong(book.chapters, spec.chunk);
  mapBlocks(book, (x) => { const t = textOf(x).replace(/(^|\s)\*+(?=\s|$)/g, '$1').replace(/⟦\d+⟧\s*/g, '').replace(/\s{2,}/g, ' ').trim(); return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null; });
  // OCR debris in the sources: "^" read for a comma ("afar off:^ when") or a space, a stray
  // backslash, and "{" for an opening bracket in the scanned Hebrews 11.
  mapBlocks(book, (x) => {
    const t = textOf(x).replace(/([A-Za-z)])\^+(?=\s+[a-z])/g, '$1,').replace(/\^+(?=[a-z])/g, ' ').replace(/\s*\^+/g, '').replace(/\\+/g, '').replace(/\{\s?(?=[A-Z!(])/g, '').replace(/ {2,}/g, ' ').trim();
    return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null;
  });
  checkBook(book);
  report(book);
  if (spec.kind === 'ccel') writeBookPlain(book); else writeBook(book);
}
function writeBookPlain(book) {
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
function report(b) {
  let words = 0, gaps = 0, greek = 0;
  for (const c of b.chapters) for (const x of c.blocks) { const t = textOf(x); words += t.split(/\s+/).length; gaps += (t.match(/\[…\]/g) || []).length; greek += (t.match(/\[(Greek|Hebrew)\]/g) || []).length; }
  const small = b.chapters.filter((c) => c.blocks.reduce((n, x) => n + textOf(x).length, 0) < 1500).map((c) => c.title);
  console.log(`  ${b.chapters.length} chapters, ${words.toLocaleString()} words, ${gaps} […] (${(gaps / words * 1000).toFixed(2)}/1k words), ${greek} [Greek]/[Hebrew]${small.length ? '; short: ' + small.join(' | ') : ''}`);
}
function checkBook(b) {
  const problems = [];
  for (const c of b.chapters) {
    if (!c.blocks.length) problems.push(`empty chapter "${c.title}"`);
    for (const x of c.blocks) {
      const t = textOf(x);
      if (/<\/?[a-z][^>]*>/i.test(t)) problems.push(`markup in "${c.title}": ${t.slice(0, 60)}`);
      if (/\u0000|�|⟦|`/.test(t)) problems.push(`bad character in "${c.title}": ${t.slice(0, 60)}`);
    }
  }
  if (problems.length) console.warn('  ! ' + problems.slice(0, 8).join('\n  ! '));
}

const IS_MAIN = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (IS_MAIN && CCEL_OUTLINE) {
  execFileSync('node', [join(HERE, 'ccel-to-library.mjs'), ccelVolPath(CCEL_OUTLINE), '--outline'], { stdio: 'inherit' });
  process.exit(0);
}
const failed = [];
if (IS_MAIN) for (const spec of BOOKS) if ((!ONLY && !spec.skip) || ONLY?.includes(spec.id)) { try { buildManton(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); } }
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
