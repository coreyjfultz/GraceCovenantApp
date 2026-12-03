#!/usr/bin/env node
/**
 * build-library-tcp-authors.mjs — popular works of several seventeenth-century authors for the
 * Library, from EEBO-TCP (William Ames, Isaac Ambrose, John Cotton, Edward Dering, Ezekiel Hopkins,
 * John Howe, William Strong). The TCP converter is copied from build-library-puritans-3.mjs (which
 * exports nothing); its OCR, Gutenberg and CCEL builders are left out, as nothing here needs them.
 * Additions are marked "(tcp-authors)".
 *
 *   node scripts/content/build-library-tcp-authors.mjs <rawDir> [--only id,id] [--out-dir dir]
 *   node scripts/content/build-library-tcp-authors.mjs <rawDir> --outline <tcpId> [--peek path [--heads [--short] [--range a-b]]]
 *
 *   <rawDir>      where the downloaded sources are kept: tcp/<id>.xml, ia/<id>.txt (archive.org
 *                 OCR of later editions, used only as witnesses to fill gaps), gut/ (Gutenberg texts
 *                 for the spelling vocabulary). Missing files are downloaded there first.
 *                 Everything in it is treated as data only.
 *   --only        build only these book ids (comma list; a volume set by its base id or volume ids)
 *   --out-dir     write the .book files here instead of content/library (for checking)
 *   --outline id  print the division tree of a TCP (XML) source and exit; with --peek, the
 *                 opening blocks of each division, or with --heads its headings (--short: and short
 *                 paragraphs; --range a-b: those blocks in full)
 *
 * Text: Text Creation Partnership (EEBO-TCP) TEI transcriptions of the first editions, public
 * domain (CC0): long s → s, abbreviation strokes expanded, u/v, i/j and vv regularised, the
 * pronoun printed "J" read as I, "THe"-style drop capitals mended; letters the transcribers could
 * not read restored from the text's own vocabulary when exactly one reading fits, or from a witness
 * (another TCP copy or edition of the same work, or the OCR of a later public-domain edition) when
 * the surrounding words agree exactly; otherwise shown as "[…]". Greek and Hebrew, which the TCP
 * does not transcribe, are shown as "[Greek]" / "[Hebrew]". Marginal notes, printers'
 * advertisements, errata, tables and indexes are dropped. Spelling otherwise stays as printed.
 *
 * Output: content/library/<id>.book (or <id>-1.book, <id>-2.book … for a work split into volumes).
 * Run `npm run content:index` afterwards.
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
  const words = ordered.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + (textOf(x).match(/\S+/g) || []).length, 0), 0);
  const gaps = ordered.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + (textOf(x).match(/\[…\]/g) || []).length, 0), 0);
  console.log(`  → ${path}: ${ordered.chapters.length} chapters, ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB, ${words.toLocaleString()} words, ${gaps} gaps (${(gaps * 1000 / words).toFixed(2)}/1k)`);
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
      case 'hi': {
        const t = inline(c, opts);
        if (/sup/.test(c.attrs.rend || '') && /^\s*[\d*†]{1,2}\s*$/.test(t)) break; // a superscript note mark
        // (tcp-authors) "y" with a superscript e or t (the thorn abbreviations): yͤ → the, yͭ → that, wͭ → with
        if (/sup/.test(c.attrs.rend || '') && /[yYw]$/.test(s) && /^[et]$/.test(t)) { s += t === 'e' ? 'ͤ' : 'ͭ'; break; }
        s += t; break;
      }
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
      case 'supplied': break; // (tcp-authors) text supplied by the transcribers, not in the printing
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
    .replace(/\{[^{}]*\}/g, '') // (tcp-authors) {supplied} words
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
    // (tcp-authors) "vs" is "us" in sixteenth-century printing ("vs." as versus is not in these texts)
    if (this.regularise) t = t.replace(/\bvs\b/g, 'us').replace(/\bVs\b/g, 'Us').replace(/\bVS\b/g, 'US');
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
        // (tcp-authors) a bracketed choice set as a short list in mid-sentence ("The {Former / Latter}
        // whereof will concern the {Import / Practice} of…") stays in the sentence as "Former / Latter"
        const braced = (k, i) => typeof k === 'object' && k.name === 'list' && kids(k, 'item').length >= 2 && kids(k).every((it) => it.name === 'item' && !kids(it).some((x) => ['list', 'p', 'lg'].includes(x.name)) && cleanTcp(inline(it)).length <= 40)
          && c.children.slice(i + 1).some((x) => (typeof x === 'string' ? /[A-Za-z]/.test(x) : !['list', 'lg', 'table', 'note', 'pb'].includes(x.name) && /[A-Za-z]/.test(inline(x))));
        const pc = c.children.some(braced) ? { ...c, children: c.children.map((k, i) => (braced(k, i) ? ' ' + kids(k, 'item').map((it) => inline(it).trim()).join(' / ') + ' ' : k)) } : c;
        if (kids(pc).some((k) => ['list', 'lg', 'table'].includes(k.name))) {
          let buf = { name: 'p', attrs: {}, children: [] };
          for (const k of pc.children) {
            if (typeof k === 'object' && ['list', 'lg', 'table'].includes(k.name)) { push(para(buf)); buf = { name: 'p', attrs: {}, children: [] }; tcpBlocks({ children: [k] }, rep, out); } else buf.children.push(k);
          }
          push(para(buf));
        } else push(para(pc));
        break;
      }
      case 'q': case 'epigraph': case 'argument': case 'quote': case 'cit': {
        // (tcp-authors) a quotation with only inline content is one block, not one per text node
        if (!kids(c).some((k) => ['p', 'lg', 'l', 'list', 'q', 'quote', 'cit', 'table', 'sp', 'ab', 'div', 'epigraph', 'argument', 'head'].includes(k.name))) {
          const t = para({ ...c, children: c.children.filter((k) => !(typeof k === 'object' && k.name === 'bibl')) });
          const bibl = kids(c, 'bibl').map((b) => para(b)).join(' ');
          if (t) push({ t: 'q', text: t }); else if (bibl) push({ t: 'q', text: bibl });
          break;
        }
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
    if (ch.walk) { walkDiv(byPath(ch.path), [], ch, rep, chapters); continue; }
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
      chapters.push(...splitAnchors({ title: ch.title || divTitle(div), prefix: ch.title ? '' : ch.prefix, noArg: !!ch.title && !ch.argTitle, blocks: tcpBlocks(body, rep) }, ch.anchors));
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
/**
 * (tcp-authors) Every innermost division under a path becomes a chapter; text that a division has
 * before its first sub-division becomes a chapter of its own (merged into the next if short).
 * ch.walk(path, kind) names each: path is [{ head, n, type }] from the outer division inwards,
 * kind 'leaf' or 'intro'.
 */
function walkDiv(div, anc, ch, rep, out) {
  const own = kids(div, 'head')[0];
  const head = own ? cleanTcp(inline(own)) : '';
  const subs = kids(div, 'div').filter((d) => !DIV_SKIP.test(d.attrs.type || ''));
  const path = [...anc, { head, n: div.attrs.n, type: div.attrs.type || '' }];
  const box = (children) => ({ name: 'x', attrs: {}, children });
  if (!subs.length) { out.push({ title: ch.walk(path, 'leaf'), noArg: !ch.args, blocks: tcpBlocks(box(div.children.filter((k) => k !== own)), rep) }); return; }
  const pre = [], post = [];
  let seen = false;
  for (const k of div.children) {
    if (k === own) continue;
    if (typeof k === 'object' && k.name === 'div') { seen = true; continue; }
    (seen ? post : pre).push(k);
  }
  const preB = tcpBlocks(box(pre), rep);
  if (preB.length) out.push({ title: ch.walk(path, 'intro'), noArg: true, blocks: preB });
  for (const s of subs) walkDiv(s, path, ch, rep, out);
  const postB = tcpBlocks(box(post), rep);
  if (postB.length) out[out.length - 1].blocks.push(...postB);
}
/** (tcp-authors) "SECT. II. Of the Counsel." → "Of the Counsel." */
const subjectOf = (head) => head.replace(/\b([A-Z])([A-Z]{2,})\b/g, (m, a, b) => (ROMAN_RE.test(m) ? m : a + b.toLowerCase()))
  .replace(/^(?:SECT(?:ION)?|Sect(?:ion)?|SET|CHAP(?:TER)?|Chap(?:ter)?)\.?\s*(?:[IVXLC]+\b|\d+)?\.?\s*/, '').trim().replace(/^[a-z]/, (m) => m.toUpperCase());
/** (tcp-authors) the number of a division: its n attribute, or the numeral in its heading */
function divNumber(p) {
  const m = /^(?:SECT|Sect|SET|CHAP|Chap|BOOK|Book)\w*\.?\s*([IVXLC]+|\d+)\b/.exec(p.head);
  if (m) return /^\d+$/.test(m[1]) ? +m[1] : fromRoman(m[1]);
  return p.n && /^\d+$/.test(p.n) ? +p.n : null;
}

/**
 * (tcp-authors) Catechisms: each question becomes a numbered heading "Q. 1. …" and its answer
 * plain paragraphs, as in content/library/westminster-shorter-catechism.book. Handles labels set
 * inline ("Q. What…", "Answ. …") and on a line of their own ("Question." / "Aunswer.").
 */
const Q_LABEL = /^(?:Quest(?:ion)?|Qu|Q)\.?\s*$/i;
const A_LABEL = /^(?:Answ(?:er|ere)?|Aunsw(?:er|ere)?|Ans|Anſw|A)\.?\s*$/i;
const Q_INLINE = /^(?:Quest(?:ion)?|Qu|Q)\.\s+/;
const A_INLINE = /^(?:Answ(?:er|ere)?|Aunsw(?:er|ere)?|Ans|A)\.\s+/;
function catechize(book, { start = 1 } = {}) {
  let n = start - 1;
  for (const c of book.chapters) {
    if (c.noCatechism) continue;
    const out = [];
    let wantQ = false;
    for (const x of c.blocks) {
      let t = textOf(x).trim();
      if (Q_LABEL.test(t)) { wantQ = true; continue; }
      if (A_LABEL.test(t)) { wantQ = false; continue; }
      const q = Q_INLINE.exec(t);
      if (wantQ || q) {
        if (q) t = t.slice(q[0].length);
        t = t.replace(/^([A-Z])([A-Z]+)(?=\s+[a-z])/, (m, a, b) => a + b.toLowerCase()); // a drop capital: "IS the Lords Prayer"
        wantQ = false;
        n++;
        out.push({ t: 'h', text: `Q. ${n}. ${t.replace(/^[a-z]/, (m) => m.toUpperCase())}` });
        continue;
      }
      const a = A_INLINE.exec(t);
      if (a) t = t.slice(a[0].length);
      t = t.replace(/^\(\w\)\s+/, '').replace(/^[a-z]/, (m) => m.toUpperCase()); // a stray note mark "(k)"; a lost drop capital
      out.push(typeof x === 'string' || a ? t : { ...x, text: t });
    }
    c.blocks = out;
  }
  return n;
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
function tidyTcpTitle(t, rep, max = 100) { // (tcp-authors) max: the longest title kept whole
  let s = t.replace(/^❧\s*/, '').replace(/\s+/g, ' ').trim();
  if (rep?.regularise) s = rep.repair(s);
  // (tcp-authors) "The first Chapter." → "Chapter I"
  s = s.replace(/^The (First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth) Chapter\.?$/i, (m, n) => `Chapter ${roman(ORDINAL[n.toLowerCase()])}`);
  s = s.replace(/^(?:The )?(First|Second|Third|Fourth|Fovrth|Fifth|Fift|Sixth|Sixt|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth|Tvvelfth|Thirteenth|Fourteenth|Fovrteenth|Fifteenth|Sixteenth|Seventeenth|Eighteenth|Nineteenth|Twentieth) Sermon\.?$/i, (m, n) => `Sermon ${roman(ORDINAL[n.toLowerCase()])}`)
    .replace(/^(?:Sar|Ser)mon\.? ?([IVXLC]+)\.?\s*$/i, 'Sermon $1').replace(/^([IVXLC]+)\.? Sermon\b\.?/i, 'Sermon $1.').replace(/^§\.\s*/, 'Section ')
    .replace(/^C(?:HA|A)P(?:TER)?\b\.?\s*/i, 'Chapter ').replace(/^DIRECT(?:ION)?\b\.?\s*/i, 'Direction ').replace(/^SECT(?:ION)?\b\.?\s*/i, 'Section ').replace(/^SERMON\b\.?\s*/i, 'Sermon ');
  if (isCaps(s.replace(/^(Chapter|Direction|Section|Sermon) /, ''))) s = titleCase(s);
  else s = s.replace(/\b[A-Z][A-Z'’]+(?:[ ,]+[A-Z][A-Z'’]+)+\b/g, (m) => (ROMAN_RE.test(m.replace(/\W/g, '')) ? m : titleCase(m)));
  s = s.replace(/^(Chapter|Direction|Section|Sermon|Letter|Part|Example) ([ivxlcIVXLC]+)\b/, (m, a, n) => `${a} ${n.toUpperCase()}`);
  if (s.length > max) { const cut = s.slice(0, max - 5).search(/[;:,][^;:,]*$/); s = (cut > 40 ? s.slice(0, cut) : s.slice(0, max - 5).replace(/\s+\S*$/, '')) + '…'; }
  s = s.replace(/\.{2,}/g, '.').replace(/[.,;:]\s*$/, '').replace(/^(Chapter|Direction|Section|Sermon|Letter|Example|Part|Use|Motive|Rule|Lecture|Discourse) (\d+|[IVXLC]+)\.?(?=\s|$)/, (m, a, n) => `${a} ${/^\d+$/.test(n) ? roman(+n) : n.replace(/IIII/, 'IV')}.`).replace(/\.$/, '');
  return s;
}
function mergeSmall(chapters, min = 700) {
  const out = [];
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    const len = c.blocks.reduce((n, x) => n + textOf(x).length, 0);
    // (tcp-authors) a chapter with no title (an untitled division's opening) merges without a heading
    const head = c.title ? [{ t: 'h', text: c.title }] : [];
    if (len < min && chapters[i + 1] && !c.keep) { chapters[i + 1].blocks.unshift(...head, ...c.blocks); continue; }
    if (len < min && out.length && !c.keep) { out[out.length - 1].blocks.push(...head, ...c.blocks); continue; }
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
    c.title = (c.prefix || '') + tidyTcpTitle(c.title, rep, spec.titleLen);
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
// ───────────── William Ames ─────────────
BOOKS.push({
  id: 'ames-marrow-of-divinity', kind: 'tcp', title: 'The Marrow of Sacred Divinity', author: 'William Ames', year: 1642, category: 'theology',
  description: 'The English translation of Ames’s Medulla Theologiae, the Puritan textbook of divinity — “the doctrine of living to God” — set out in two books: faith (God and his works, the fall, redemption by Christ, the application of it in calling, justification, adoption, sanctification and glorification, the church and the sacraments) and observance (virtue, good works, religion and worship, and justice and charity toward our neighbour, through the Ten Commandments). From the London edition of 1642, in its original spelling.',
  source: tcpSource('A25291'), tcp: ['A25291'], regularise: true, argTitles: true, chunk: 45000,
  parts: [{ tcp: 'A25291', chapters: [
    { path: '1.2', title: 'A Brief Premonition of the Author' },
    { path: '1.3', title: 'To the Reader' },
    { path: '2.1', split: true, prefix: 'Book I, ', introTitle: 'The First Book of Divinity' },
    { path: '2.2', split: true, prefix: 'Book II, ', introTitle: 'The Second Book of Sacred Theology' },
  ] }],
  witness: ['marrowsacdi00ames'],
  fix(book) {
    for (const c of book.chapters) {
      c.title = c.title.replace(/^Book I, Chapter LX\b/, 'Book I, Chapter XL').replace(/^(Book I, Chapter XXVI)\. Of [•◦].*$/, '$1. Of Calling').replace(/\bOftempting\b/, 'Of tempting');
    }
  },
});

// ───────────── John Cotton ─────────────
BOOKS.push({
  id: 'cotton-milk-for-babes', kind: 'tcp', title: 'Milk for Babes, Drawn out of the Breasts of Both Testaments', author: 'John Cotton', year: 1646, category: 'catechism',
  description: 'John Cotton’s short catechism “chiefly for the spiritual nourishment of Boston babes in either England, but may be of like use for any children”: God and our first parents, sin and the Law, Christ and the covenant of grace, faith and repentance, the church, the Word, sacraments and prayer, and the resurrection and judgement. As “Spiritual Milk for Boston Babes” it was taught to New England children in the New England Primer for a century and a half. From the first edition of 1646, in its original spelling.',
  source: tcpSource('A80625'), tcp: ['A80625'], regularise: true, minChars: 100,
  witness: ['tcp:A80636', 'tcp:N29458'],
  parts: [{ tcp: 'A80625', chapters: [{ path: '2.1', title: 'Milk for Babes' }] }],
  fix(book) { catechize(book); },
});

// The Way of Life (1641) is not in the TCP; Cotton's second book here is his sermons on 1 John 5.
const FOUNTAIN = [
  ['Having Christ by Worship', '1 John 5:12'], ['Having Christ by Purchase', '1 John 5:12'], ['Having Christ by Covenant, and by Receiving Him', '1 John 5:12'],
  ['Having Christ as the Son', '1 John 5:12'], ['Having the Son by His Spirit: Union and Liberty', '1 John 5:12'], ['Having Christ for Saviour and Prince', '1 John 5:12'],
  ['Signs of Spiritual Life from Its Causes', '1 John 5:12'], ['Signs of Life from Its Effects: Justification and Sanctification', '1 John 5:12'],
  ['The Effects of Sanctification in the Christian’s Life', '1 John 5:12'], ['The Properties of Spiritual Life', '1 John 5:12'],
  ['The Danger of Being without Christ, and the Means of Having Him', '1 John 5:12'], ['That Ye May Know That Ye Have Eternal Life', '1 John 5:13'],
  ['That Ye May Believe on the Name of the Son of God', '1 John 5:13'], ['The Confidence of Believers in Prayer', '1 John 5:14–15'],
  ['Assurance That Our Petitions Are Granted', '1 John 5:15'], ['Prayer for a Brother’s Sin, and the Sin unto Death', '1 John 5:16'],
];
BOOKS.push({
  id: 'cotton-christ-the-fountain-of-life', kind: 'tcp', title: 'Christ the Fountain of Life', author: 'John Cotton', year: 1651, category: 'sermons',
  description: 'Sixteen of John Cotton’s sermons on 1 John 5:12–16, preached in England before he sailed for New England: “He that hath the Son hath life” — the ways of having Christ, by worship, purchase, covenant and receiving him; the signs of spiritual life in its causes, effects and properties; the misery of being without Christ; the assurance of eternal life; and the believer’s confidence in prayer. From the first edition of 1651, in its original spelling.',
  source: tcpSource('A80611'), tcp: ['A80611'], regularise: true, chunk: 45000,
  parts: [{ tcp: 'A80611', chapters: FOUNTAIN.map(([t], i) => ({ path: `2.${i + 1}`, title: `Sermon ${roman(i + 1)}. ${t}` })) }],
  fix(book) {
    book.chapters.forEach((c, i) => {
      let n = 0; while (c.blocks[n]?.t === 'q') n++;
      if (n) c.blocks.splice(0, n, { t: 'sig', text: `“${c.blocks.slice(0, n).map((x) => x.text).join(' ').replace(/[.,;:]$/, '')}.” — ${FOUNTAIN[i][1]}` });
    });
  },
});

// ───────────── Edward Dering ─────────────
BOOKS.push({
  id: 'dering-catechism', kind: 'tcp', title: 'A Brief and Necessary Instruction, Very Needful to Be Known of All Householders', author: 'Edward Dering', year: 1572, category: 'catechism',
  description: 'The Elizabethan Puritan Edward Dering’s catechism (prepared with John More) “whereby they may the better teach and instruct their families”, later printed as A Brief and Necessary Catechism: sin and the Law in the Ten Commandments, our redemption by Christ alone, the Creed, faith, the two sacraments and the Lord’s Prayer — with Dering’s searching preface to the Christian reader on the want of a preaching ministry. From the first edition of 1572, in its original spelling.',
  source: tcpSource('A20262'), tcp: ['A20262'], regularise: true, minChars: 100,
  parts: [{ tcp: 'A20262', chapters: [
    { path: '1.2', title: 'To the Christian Reader' },
    { path: '2.1', title: 'A Short Instruction for All Such as Shall Be Received to the Lord’s Supper' },
  ] }],
  fix(book) {
    book.chapters[0].noCatechism = true;
    // the first question is damaged in the TCP copy; the STC note in its header quotes it in full:
    // "What is the chiefest dutie of a Christian man in this lyfe?"
    mapBlocks(book, (x) => {
      const t = textOf(x).replace(/Christian [•◦]an ‹◊› this lyfe/, 'Christian man in this lyfe').replace(/Lord\.vE\. D\./, 'Lord. E. D.');
      return typeof x === 'string' ? t : { ...x, text: t };
    });
    catechize(book);
  },
});

// ───────────── John Howe ─────────────
BOOKS.push({
  id: 'howe-delighting-in-god', kind: 'tcp', title: 'A Treatise of Delighting in God', author: 'John Howe', year: 1674, category: 'puritan',
  description: 'Howe’s treatise on Psalm 37:4, “Delight thyself also in the Lord, and he shall give thee the desires of thine heart”, dedicated to his old flock at Great Torrington: in the first part, what it is to delight in God — God as our Lord and portion, his enlightening, transforming and love-assuring communications to the soul, and the nature and measure of delight in him; in the second, its practice — a religion that is truly delightful, expostulation with the averse and the careless, and directions and motives for living a life of delight in God. From the first edition of 1674, in its original spelling.',
  source: tcpSource('A44697'), tcp: ['A44697'], regularise: true, chunk: 45000,
  parts: [{ tcp: 'A44697', chapters: [
    { path: '1.2', title: 'To the Magistrates and Inhabitants of Great Torrington' },
    { path: '1.3', title: 'To the Reader' },
    { path: '2.1.1', title: 'Part I. The Text, and the Delectable Object', anchors: [
      ['^1\\. That all delightful injoyment of God, supposes some communication', 'Divine Communication: An Enlightening Revelation of God'],
      ['^2\\. A transforming impression of his image', 'Divine Communication: A Transforming Impression of His Image'],
      ['^It is upon the whole \\(that we may sum up', 'The Characters of This Communication; Mistakes and Doubts Removed'],
      ['^This divine communication is delectable as it includes', 'The Manifestation of God’s Love to the Soul'],
      ['^We art next to say somewhat briefly of the Delight it self', 'The Delight Itself; Delight in God as Spiritual Sense'],
      ['^We therefore proceed to speak,$', 'Explicit Delight in God: Its Nature and Measure'],
      ['^2\\. We are next to shew How we are called to it', 'How We Are Called to Delight in God'],
    ] },
    { path: '2.1.2', title: 'Part II. The Practice of Delight in God: A Religion Not Delightful', anchors: [
      ['^2\\. To the other Head we proposed, The positive judgment', 'What Religion Is Fit to Be Chosen: Rules for Direction'],
      ['^2\\. For Excitation\\. Little one would think', 'Excitation to a Delightful Religion'],
      ['^BUT I forbear here to insist further', 'Expostulation with Those Who Are Averse to Delighting in God'],
      ['^2\\. But we are also to expostulate with another sort', 'Expostulation with Those Who Are Defective in It'],
      ['^2\\. Invitation thereunto\\. Wherein yet', 'Invitation: Directions to the Less Disposed'],
      ['^And what remains to be said, will concern you as persons in a nearer capacity', 'Directions to Those Who Have Grown Strange to God'],
      ['^And when you are thus returned into the way and course of your duty', 'Directions for Growing in Delight in God'],
      ['^3\\. Imploy your knowledg in frequent', 'Directions: Thinking Often of God'],
      ['^And having thus given some account in what way delight in God is to be exercised', 'Motives to Delight in God'],
      ['^To these I add the consideration in the other part of the verse', 'And He Shall Give Thee the Desires of Thine Heart'],
    ] },
  ] }],
});
BOOKS.push({
  id: 'howe-redeemers-tears', kind: 'tcp', title: 'The Redeemer’s Tears Wept over Lost Souls', author: 'John Howe', year: 1684, category: 'puritan',
  description: 'Howe’s treatise on Luke 19:41–42, Christ weeping over Jerusalem — “If thou hadst known, even thou, at least in this thy day, the things which belong unto thy peace! but now they are hid from thine eyes”: the things that belong to our peace, the day of grace that the Gospel gives, its bounds and limits, and the Redeemer’s real and tender sorrow over those who will not be saved, with earnest counsel to the careless and to the fearful; and an appendix on the unpardonable sin and on how grief may be ascribed to the glorified Christ. From the first edition of 1684, in its original spelling.',
  source: tcpSource('A44688'), tcp: ['A44688'], regularise: true, chunk: 45000,
  parts: [{ tcp: 'A44688', chapters: [
    { path: '1.2', title: 'The Preface' },
    { path: '2.1', title: 'The Text Opened', anchors: [
      ['^1\\. What are the things necessary, to be known', 'I. The Things Which Belong to Our Peace'],
      ['^II\\. Such as live under the Gospel have a day', 'II. The Day of Grace under the Gospel'],
      ['^III\\. This day hath its bounds and limits', 'III. The Bounds and Limits of the Day of Grace'],
      ['^IV\\. If with any that have liv.d under the Gospel', 'IV. The Redeemer’s Lamentation over Those Whose Day Is Past'],
      ['^And now let us consider what use is to be made of all this', 'Use: To Those Who Are Reconciled to God'],
      ['^2\\. For such as may be in great fear', 'Use: To Those in Danger Who Fear Nothing'],
      ['^2\\. Such as feel themselves afflicted with the apprehension', 'Use: To Those Who Dread That Their Day Is Past'],
      ['^And that thou may.st, and not throw away thy soul', 'What the Redeemer’s Tears Signify'],
    ] },
    { path: '3.1', title: 'Appendix' },
  ] }],
});
// chapter subjects, after the printed arguments
const BLESSEDNESS = ['The Text Introduced and Opened', 'The Doctrine Proposed and Divided', 'The Vision of God’s Face', 'Likeness to God, and the Satisfaction That Results',
  'How Vision, Likeness and Satisfaction Are Related', 'What the Vision of God’s Face Contributes to Satisfaction', 'What Likeness to God Contributes to Satisfaction',
  'The Satisfaction of God’s Image Impressed, Shown by Instances', 'The Pleasure of Knowing Ourselves Like God', 'The Season of This Satisfaction',
  'The Use: Blessedness Not Sensual, and Man’s Spirit Capable of It', 'A Change of Heart Necessary to This Blessedness', 'The Changed Soul Pursues It, and Knowing God Satisfies Even Now',
  'The Unrighteous Excluded; Righteousness No Vain Thing', 'Inferences from the Season of This Blessedness', 'Rules of Duty: The True Notion of Blessedness',
  'Rule III: To Those Who Find an Aversion to It in Themselves', 'Rule IV: Growing in a Disposition toward This Blessedness', 'Rule V: Raising Our Desires above Present Attainments',
  'Rules VII and VIII: Waiting for It, and Not Loving This Life Too Much'];
BOOKS.push({
  id: 'howe-blessedness-of-the-righteous', kind: 'tcp', title: 'The Blessedness of the Righteous', author: 'John Howe', year: 1668, category: 'puritan',
  description: 'Howe’s first and best-loved book, on Psalm 17:15, “As for me, I will behold thy face in righteousness: I shall be satisfied, when I awake, with thy likeness”: the vision of God’s face, the soul’s likeness to him and the satisfaction that results, the righteousness that qualifies for it and the season of it at the resurrection — with searching application to the ungodly and rich encouragement to believers, and Richard Baxter’s commendatory epistle. From the first edition of 1668, in its original spelling.',
  source: tcpSource('A44666'), tcp: ['A44666'], regularise: true, chunk: 45000,
  witness: ['blessednessrigh00howegoog', 'bim_early-english-books-1641-1700_the-blessedness-of-the-r_howe-john_1668'],
  parts: [{ tcp: 'A44666', chapters: [
    { path: '1.2', title: 'To the Reader' },
    { path: '1.3', title: 'Christian Reader (by Richard Baxter)' },
    { path: '1.4', title: 'A Proemial Discourse to the Intended Subject' },
    ...BLESSEDNESS.map((t, i) => ({ path: `2.${i + 1}`, title: `Chapter ${roman(i + 1)}. ${t}` })),
  ] }],
  fix(book) {
    // chapter I opens with the text, then a "Chap. I." heading, then the argument
    const c = book.chapters.find((x) => x.title.startsWith('Chapter I.'));
    if (c.blocks[0].t === 'q' && /^As for me/.test(c.blocks[0].text)) c.blocks[0] = { t: 'sig', text: `“${c.blocks[0].text.replace(/[.]$/, '')}.” — Psalm 17:15` };
    c.blocks = c.blocks.filter((x) => !(x.t === 'h' && /^Chap\. I\.?$/.test(x.text)));
  },
});

// ───────────── Ezekiel Hopkins ─────────────
BOOKS.push({
  id: 'hopkins-lords-prayer', kind: 'tcp', title: 'An Exposition on the Lord’s Prayer', author: 'Ezekiel Hopkins', year: 1692, category: 'theology',
  description: 'Bishop Hopkins of Derry’s practical exposition of the Lord’s Prayer, preached to his people: the preface, each of the six petitions — God’s name hallowed, his kingdom come, his will done, our daily bread, the forgiveness of our debts as we forgive our debtors, and deliverance from temptation and evil — the doxology’s kingdom, power, glory and eternity, and the closing Amen; with the catechism by which he examined the youth each Lord’s Day while he preached on the Prayer, and two discourses, on Providence and on the use of the Holy Scriptures. From the first edition of 1692, in its original spelling.',
  source: tcpSource('A44434'), tcp: ['A44434'], regularise: true, chunk: 45000,
  parts: [{ tcp: 'A44434', chapters: [
    { path: '1.4', title: 'The Preface to the Reader' },
    { path: '2.1', title: 'The Lord’s Prayer: Its Use and Parts', anchors: [
      ['^First therefore, Let us consider the Preface in these Words', 'The Preface: Our Father Which Art in Heaven'],
      ['^Of those which relate to God.s Glory; the First desireth', 'The First Petition: Hallowed Be Thy Name'],
      ['^The Second Petition follows, Thy Kingdom come', 'The Second Petition: Thy Kingdom Come'],
      ['^The Third follows, Thy Will be done', 'The Third Petition: Thy Will Be Done in Earth, as It Is in Heaven'],
      ['^I now come to treat of those Petitions which immediately concern our own Good', 'The Fourth Petition: Give Us This Day Our Daily Bread'],
      ['^Having prayed for our daily Bread, we are next taught to pray for Pardon', 'The Fifth Petition: Forgive Us Our Debts'],
      ['^And thus I have considered the Petition it self, Forgive us our Debts', 'The Fifth Petition: As We Forgive Our Debtors'],
      ['^We are now come unto the Sixth and Last Petition', 'The Sixth Petition: Lead Us Not into Temptation'],
      ['^And thus I have finished the former part of this Petition', 'The Sixth Petition: But Deliver Us from Evil'],
      ['^This Prayer of our Saviour now expounded unto you', 'The Doxology: For Thine Is the Kingdom'],
      ['^The Second Attribute that we are to consider, as a Reason', 'The Doxology: And the Power'],
      ['^Thus have I finished the two first Attributes of God', 'The Doxology: And the Glory'],
      ['^Thus we have treated on three of God.s Attributes ascribed to him in this Doxology', 'The Doxology: For Ever'],
      ['^There remains but one thing more to be spoken of in this Prayer', 'The Conclusion: Amen'],
    ] },
    { path: '2.2', title: 'A Catechistical Exposition of the Lord’s Prayer' },
    { path: '2.3.1', title: 'A Discourse upon Providence' },
    { path: '2.3.2', title: 'A Discourse Concerning the Use of the Holy Scriptures' },
  ] }],
  fix(book) {
    for (const c of book.chapters) if (!/^A Catechistical/.test(c.title)) c.noCatechism = true;
    catechize(book);
    for (const c of book.chapters) c.blocks = c.blocks.filter((x) => !/^The End of the (Larger Exposition|first Sermon)\.?$/.test(textOf(x)));
    // the texts at the head of the exposition and of the two discourses
    const texts = { 'The Lord’s Prayer: Its Use and Parts': 'Matthew 6:9–13', 'A Discourse upon Providence': 'Matthew 10:29–30', 'A Discourse Concerning the Use of the Holy Scriptures': 'Colossians 3:16' };
    for (const c of book.chapters) {
      const ref = texts[c.title];
      if (!ref) continue;
      let n = 0; while (c.blocks[n]?.t === 'q') n++;
      if (n) c.blocks.splice(0, n, { t: 'sig', text: `“${c.blocks.slice(0, n).map((x) => x.text).join(' ').replace(/[.,;:]$/, '')}.” — ${ref}` });
    }
  },
});

// ───────────── Isaac Ambrose ─────────────
// TCP A25241 is the 1680 London edition of Looking unto Jesus by itself (not the folio Works);
// the first edition of 1658 is not in the TCP. Ten books, split here into three volumes.
const AMBROSE_THEMES = ['', 'Looking unto Jesus', 'Looking unto Jesus in His Eternity', 'Looking unto Jesus from the Creation until His First Coming', 'Looking unto Jesus in His Birth',
  'Looking unto Jesus in His Life', 'Looking unto Jesus in His Death', 'Looking unto Jesus in His Resurrection', 'Looking unto Jesus in His Ascension, Session, and Mission of His Spirit',
  'Looking unto Jesus in His Intercession', 'Looking unto Jesus in His Second Coming'];
function ambroseTitle(path, kind) {
  const b = divNumber(path[0]);
  if (path.length === 1 || kind === 'intro') return path.length <= 2 && (path.length === 1 || divNumber(path[1]) === 1) ? `Book ${roman(b)}. ${AMBROSE_THEMES[b]}` : '';
  return `Book ${roman(b)}. ${subjectOf(path[path.length - 1].head)}`;
}
const AMBROSE = {
  kind: 'tcp', group: 'ambrose-looking-unto-jesus', author: 'Isaac Ambrose', year: 1658, category: 'puritan', titleLen: 130,
  source: tcpSource('A25241'), tcp: ['A25241'], regularise: true, chunk: 45000,
  witness: ['lookinguntojesus00ambruoft'],
  fix(book) { for (const c of book.chapters) c.title = c.title.replace(/^(Book [IVX]+\. )Of Hopeing\b/, '$1Of Hoping'); },
};
const AMBROSE_DESC = 'Ambrose’s devotional classic on Hebrews 12:2, “Looking unto Jesus the author and finisher of our faith”: Jesus carrying on the great work of man’s salvation from eternity to his second coming, each stage set out and then “looked upon” — known, considered, desired, hoped in, believed, loved, joyed in, called upon and conformed to.';
const AMBROSE_END = ' From the London edition of 1680 (first published 1658), in its original spelling.';
BOOKS.push({
  ...AMBROSE, id: 'ambrose-looking-unto-jesus-1', title: 'Looking unto Jesus, Volume 1',
  description: `${AMBROSE_DESC} Volume 1: the dedication and preface; Book I, the duty of looking off all other things and looking unto Jesus; Book II, Jesus in his eternal generation, election and covenant before all worlds; Book III, Christ promised to Adam, Abraham, Moses, David and Israel; and Book IV, Jesus in his birth.${AMBROSE_END}`,
  parts: [{ tcp: 'A25241', chapters: [
    { path: '1.2', title: 'To the Earl of Bedford (the Dedication)' },
    { path: '1.3', title: 'To the Reader' },
    ...[1, 2, 3, 4].map((b) => ({ path: `2.${b}`, walk: ambroseTitle })),
  ] }],
});
BOOKS.push({
  ...AMBROSE, id: 'ambrose-looking-unto-jesus-2', title: 'Looking unto Jesus, Volume 2',
  description: `${AMBROSE_DESC} Volume 2: Book V, Jesus in his life — his baptism and temptation, his ministry year by year, his miracles, his reception of sinners, his easy yoke and his righteousness; Book VI, Jesus in his sufferings and death, hour by hour; and Book VII, Jesus in his resurrection.${AMBROSE_END}`,
  parts: [{ tcp: 'A25241', chapters: [5, 6, 7].map((b) => ({ path: `2.${b}`, walk: ambroseTitle })) }],
});
BOOKS.push({
  ...AMBROSE, id: 'ambrose-looking-unto-jesus-3', title: 'Looking unto Jesus, Volume 3',
  description: `${AMBROSE_DESC} Volume 3: Book VIII, Jesus in his ascension, his session at God’s right hand and the mission of his Spirit; Book IX, Jesus in his intercession; and Book X, Jesus in his second coming to judgement.${AMBROSE_END}`,
  parts: [{ tcp: 'A25241', chapters: [8, 9, 10].map((b) => ({ path: `2.${b}`, walk: ambroseTitle })) }],
});

// ───────────── William Strong ─────────────
function strongTitle(path, kind) {
  if (path.length === 1) return '';
  const C = roman(divNumber(path[1]));
  if (path.length === 2) return `Chapter ${C}. ${subjectOf(path[1].head)}`;
  return `Chapter ${C}, Section ${roman(divNumber(path[2]))}. ${subjectOf(path[2].head)}`;
}
const STRONG = {
  kind: 'tcp', group: 'strong-two-covenants', author: 'William Strong', year: 1678, category: 'theology', titleLen: 150,
  source: tcpSource('A61847'), tcp: ['A61847'], regularise: true, chunk: 45000,
  fix(book) { for (const c of book.chapters) c.blocks = c.blocks.filter((x) => !/^The END of the \w+ Book\.?$/i.test(textOf(x))); },
};
const STRONG_DESC = 'The sermons of William Strong (d. 1654), preacher at Westminster Abbey and member of the Westminster Assembly, on the covenant of works and the covenant of grace, published from his notes by Theophilus Gale:';
const STRONG_END = ' From the first edition of 1678, in its original spelling.';
BOOKS.push({
  ...STRONG, id: 'strong-two-covenants-1', title: 'A Discourse of the Two Covenants, Book I: Of the Covenant of Works',
  description: `${STRONG_DESC} Gale’s dedication and summary of the whole, and Book I, the covenant of works — its curse, temporal and spiritual; why men naturally desire to be under the Law; how the Law irritates sin and binds by its rigour; the believer’s translation from under it by union with Christ; and how the Law, though abolished as a covenant, serves the Gospel.${STRONG_END}`,
  parts: [{ tcp: 'A61847', chapters: [
    { path: '1.2', title: 'To the Lady Elizabeth Rich (by Theophilus Gale)' },
    { path: '1.3', title: 'A Summary of the Two Covenants (by Theophilus Gale)' },
    { path: '2.1', walk: strongTitle },
  ] }],
});
BOOKS.push({
  ...STRONG, id: 'strong-two-covenants-2', title: 'A Discourse of the Two Covenants, Book II: The Covenant of Grace, Its Author and Parties',
  description: `${STRONG_DESC} Book II, the covenant of grace — Jehovah its author and free grace its fountain; the covenant made first with Christ, the second Adam, as Mediator and as head of the Church; the covenant as made with believers; and the covenant as it reaches the seed of the faithful, with twelve questions on children’s covenant-right resolved.${STRONG_END}`,
  parts: [{ tcp: 'A61847', chapters: [{ path: '2.2', walk: strongTitle }] }],
});
BOOKS.push({
  ...STRONG, id: 'strong-two-covenants-3', title: 'A Discourse of the Two Covenants, Book III: The Covenant of Grace, Its Nature and Benefits',
  description: `${STRONG_DESC} Book III, the nature and benefits of the covenant of grace — God’s part consisting in promises; God made over to believers as their God in all his attributes; the beatific vision; the three Persons of the Trinity in the covenant; God’s all-sufficiency, and his sovereignty and providential kingdom, made over to the saints.${STRONG_END}`,
  parts: [{ tcp: 'A61847', chapters: [{ path: '2.3', walk: strongTitle }] }],
});

// ═════════════════════════════ main ═════════════════════════════
function buildOne(spec) {
  console.log(`\n${spec.id} (${spec.kind})`);
  let book;
  if (spec.kind === 'tcp') book = buildTcp(spec);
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
if (IS_MAIN) for (const spec of BOOKS) if ((!ONLY && !spec.skip) || ONLY?.includes(spec.id) || (spec.group && ONLY?.includes(spec.group))) { try { buildOne(spec); } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); } }
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
