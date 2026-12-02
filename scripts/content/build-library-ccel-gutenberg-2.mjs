#!/usr/bin/env node
/**
 * build-library-ccel-gutenberg-2.mjs — sixteen public-domain books from CCEL and Project
 * Gutenberg: John Owen (Apostasy, Gospel Grounds, Dominion of Sin and Grace, Two Short
 * Catechisms, Sacramental Discourses), John Flavel (The Fountain of Life, The Method of Grace),
 * Henry Scougal, Jonathan Edwards (History of the Work of Redemption), Horatius Bonar (God's Way
 * of Peace), Samuel Rutherford's Letters, and five works of John Bunyan.
 *
 *   node scripts/content/build-library-ccel-gutenberg-2.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>    where the downloads are kept (ccel/<author>_<work>.xml, gut/pg<n>.txt). Missing
 *               files are downloaded (CCEL from www.ccel.org, Gutenberg from the
 *               gutenberg.pglaf.org mirror, since www.gutenberg.org refuses scripted downloads).
 *               Everything there is treated as data only. Work files go to <rawDir>/work.
 *   --only      build only these ids (a two-volume book is built by its base id, e.g.
 *               owen-apostasy, or by either volume id, e.g. owen-apostasy-1)
 *   --out-dir   write the .book files here instead of content/library
 *
 * Sources and what is left out:
 *  • CCEL ThML is converted with ccel-to-library.mjs, then tidied here. The CCEL staff
 *    descriptions live in the ThML head and are never converted; title pages, tables of
 *    contents and CCEL's indexes are dropped. Owen's texts are W. H. Goold's edition
 *    (1850–53); as in the other Owen books in the library, Goold's "prefatory notes" and
 *    "analyses" are dropped and the original front matter (epistles, prefaces) is kept.
 *    Footnotes (<note>) are dropped.
 *  • Bunyan's treatises are taken from Gutenberg #6046, George Offor's edition of the Works
 *    (vol. 1, 1850s). Offor's "Advertisement by the Editor" before each treatise and his
 *    footnotes are dropped; the footnote markers in the text (bare numbers such as "too.1",
 *    "[3]") are removed in order, guided by each treatise's footnote list. Offor's bracketed
 *    section heads ("[THE EXTENT OF THE GIFT.]") are kept as headings, without the brackets.
 *  • The Holy War is Gutenberg #395 (the Religious Tract Society's 1907 printing; its modern
 *    preface by A. R. Buckland is dropped), divided into chapters where CCEL's edition divides it.
 *  • Rutherford's Letters are Gutenberg #42557, Andrew Bonar's third edition (1891), with
 *    Bonar's numbering, headings, notices of correspondents and dates, in two volumes.
 *    Bonar's footnotes, the contents, the indexes and the appendix are dropped.
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CCEL = join(HERE, 'ccel-to-library.mjs');
const LIB = join(ROOT, 'content', 'library');

// ───────────────────────────── arguments ─────────────────────────────
const argv = process.argv.slice(2);
function takeOpt(name) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
}
const ONLY = takeOpt('--only')?.split(',').map((s) => s.trim()) || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-8'));
const WORK = join(RAW, 'work');
mkdirSync(WORK, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

// ───────────────────────────── downloads ─────────────────────────────
function rawPath(sub, url) {
  const p = join(RAW, sub);
  if (!existsSync(p)) {
    mkdirSync(dirname(p), { recursive: true });
    console.log(`  downloading ${url}`);
    execFileSync('curl', ['-sS', '-L', '--fail', '--retry', '3', '-m', '900', '-o', p, url], { stdio: 'inherit' });
  }
  return p;
}
const ccelSrc = (work) => rawPath(`ccel/${work.replace('/', '_')}.xml`, `https://www.ccel.org/ccel/${work}.xml`);
const gutSrc = (n) => rawPath(`gut/pg${n}.txt`, `https://gutenberg.pglaf.org/cache/epub/${n}/pg${n}.txt`);

// ───────────────────────────── shared helpers ─────────────────────────────
const tx = (x) => (typeof x === 'string' ? x : x.text);
const normKey = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const chapterChars = (c) => c.blocks.reduce((n, x) => n + tx(x).length, 0);
function mapText(book, fn) {
  for (const c of book.chapters) {
    c.blocks = c.blocks.map((x) => {
      const t = fn(tx(x), x, c);
      if (t === null || t === undefined || t === '') return null;
      return typeof x === 'string' ? t : { ...x, text: t };
    }).filter((x) => x !== null);
  }
}
function readJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
const ROMAN_N = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
function fromRoman(r) { r = r.toUpperCase(); let n = 0; for (let i = 0; i < r.length; i++) { const v = ROMAN_N[r[i]], w = ROMAN_N[r[i + 1]] || 0; n += v < w ? -v : v; } return n; }
function toRoman(n) {
  const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s;
}
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'unto', 'upon', 'with', 'is', 'are', 'be', 'that', 'his', 'its', 'their', 'our', 'it', 'him', 'them', 'not']);
const PROPER = new Set(['god', 'god’s', "god's", 'christ', 'christ’s', "christ's", 'jesus', 'lord', 'lord’s', "lord's", 'holy', 'ghost', 'spirit', 'father', 'son', 'scripture', 'scriptures', 'gospel', 'jerusalem', 'i', 'saviour', 'mansoul', 'diabolus', 'shaddai', 'emmanuel', 'adam', 'satan', 'israel', 'zion', 'moses', 'david']);
/** "THE EXTENT OF THE GIFT." → "The Extent of the Gift" */
function titleCase(s) {
  let first = true;
  return s.toLowerCase().replace(/[a-z’'][a-z’'\-]*/g, (w) => {
    const keep = !first && SMALL.has(w);
    first = false;
    return keep ? w : w[0].toUpperCase() + w.slice(1);
  }).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)\b/g, (m) => m.toUpperCase()).replace(/([:—]\s*)([a-z])/g, (m, p, c) => p + c.toUpperCase());
}
/** "WHAT IT IS TO PRAY WITH THE SPIRIT" → "What it is to pray with the Spirit" */
function sentenceCase(s) {
  let first = true;
  return s.toLowerCase().replace(/[a-z’'][a-z’'\-]*/g, (w) => {
    const keep = first || PROPER.has(w);
    first = false;
    return keep ? w[0].toUpperCase() + w.slice(1) : w;
  }).replace(/([.?!:]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase());
}
const isCaps = (s) => /[A-Z]{2}/.test(s) && !/[a-z]/.test(s);

/** Bible-reference paragraph + text paragraph (or a quoted text ending in its reference) → sig */
const REF_ONLY = /^(?:(?:[1-3]|I{1,3})\s?)?[A-Z][A-Za-z]+\.?\s*(?:[0-9]+\s?:\s?[0-9][0-9,\s\-–]*|[ivxlcIVXLC]+\.\s*[0-9][0-9,\s\-–]*)(?:,?\s*&c)?\.?$/;
function tidyRef(r) {
  return r.trim().replace(/[.,;:]+$/, '').replace(/\s*:\s*/g, ':').replace(/^(I{1,3}) /, (m, i) => `${i.length} `)
    .replace(/^([A-Z][a-z]+)\.(\d)/, '$1. $2').replace(/,(?=\d)/g, ', ').replace(/,?\s*&c$/, ', &c.')
    .replace(/^((?:[1-3]\s?)?)([A-Z])([A-Z]+)\b/, (m, n, a, b) => n + a + b.toLowerCase());
}
function sigFromPair(c) {
  for (let i = 0; i < Math.min(2, c.blocks.length - 1); i++) {
    const a = tx(c.blocks[i]).trim(), b = tx(c.blocks[i + 1]).trim();
    if (REF_ONLY.test(a) && b.length < 700 && !REF_ONLY.test(b)) {
      const verse = b.replace(/^[“"‘]+|[”"’]+$/g, '').replace(/[.,;:]$/, '');
      c.blocks.splice(i, 2, { t: 'sig', text: `“${verse}” — ${tidyRef(a)}` });
      return true;
    }
  }
  return false;
}
function sigFromQuote(c) {
  const f = c.blocks[0];
  if (!f || (typeof f !== 'string' && f.t !== 'q')) return false;
  const m = tx(f).match(/^([“"‘].*[”"’][.,]?)\s*[—–-]+\s*((?:[1-3]\s?)?[A-Z][A-Za-z]*\.?\s+[0-9ivxlcIVXLC][^“”]*?)\.?$/);
  if (!m || m[1].length > 700) return false;
  c.blocks[0] = { t: 'sig', text: `${m[1].replace(/[.,]$/, '')} — ${tidyRef(m[2])}` };
  return true;
}

/** Owen chapters open with an "argument": title "Chapter IV. <first head>", argument kept as a quote block. */
function owenTitles(book, { maxLen = 110, argFirst = false } = {}) {
  for (const c of book.chapters) {
    const m = c.title.match(/^(Chapter [IVXLC]+)\.?\s*(.*)$/);
    if (!m) continue;
    let summary = m[2].trim();
    const first = c.blocks[0];
    let argument = '';
    if (typeof first === 'string') {
      const f = first.trim();
      if (summary && normKey(f).startsWith(normKey(summary).slice(0, 60))) { argument = f; c.blocks.shift(); }
    }
    // the argument differs from CCEL's short title: "Dominion the aim of sin" / "What sin is consistent with…"
    if (!argument && argFirst && typeof first === 'string' && first.length < 700 && c.blocks.length > 1) { c.blocks[0] = { t: 'q', text: first.replace(/\s*—\s*/g, ' — ') }; }
    if (!argument && summary.includes('—')) argument = summary;
    let short = summary.split(/\s*—\s*/)[0].replace(/[\s.,;:]+$/, '');
    if (short.length > maxLen) {
      const cut = short.slice(0, maxLen);
      short = cut.slice(0, Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(' '))).replace(/[\s,;:]+$/, '') + '…';
    }
    short = short.replace(/^[a-z]/, (ch) => ch.toUpperCase());
    c.title = `${m[1]}${short ? `. ${short}` : ''}`;
    if (argument && normKey(argument) !== normKey(short)) c.blocks.unshift({ t: 'q', text: argument.replace(/\s*—\s*/g, ' — ').replace(/^[a-z]/, (ch) => ch.toUpperCase()) });
  }
}
const capTitle = (t) => t.replace(/^[a-z]/, (ch) => ch.toUpperCase()).replace(/\b(reader|readers)\b/, (w) => w[0].toUpperCase() + w.slice(1));

/** Common last-pass clean-up of every block. */
function tidyText(t) {
  return t
    .replace(/&c;/g, '&c.;')
    .replace(/([a-z,])([1-3]) ([A-Z][a-z]+\.? [0-9ivxlc])/g, '$1 $2 $3') // "Israel,2 Sam. xxiii" → "Israel, 2 Sam."
    .replace(/\bdevi1\./g, 'devil.')
    .replace(/­/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ([,;:.!?])(?=\s|$)/g, '$1')
    .replace(/\s+$/, '').replace(/^\s+/, '');
}

function writeBook(book) {
  mapText(book, (t) => tidyText(t));
  for (const c of book.chapters) while (c.blocks.length && /^(the )?end\.?$/i.test(tx(c.blocks[c.blocks.length - 1]))) c.blocks.pop();
  book.chapters = book.chapters.filter((c) => c.blocks.length);
  const ordered = {
    id: book.id, title: book.title, author: book.author, year: book.year, category: book.category,
    description: book.description, source: book.source, license: 'public-domain',
    chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  const json = JSON.stringify(ordered);
  const path = join(OUT_DIR, `${book.id}.book`);
  writeFileSync(path, json + '\n');
  const kb = Buffer.byteLength(json) / 1024;
  console.log(`  → ${book.id}: ${ordered.chapters.length} chapters, ${kb.toFixed(0)} KB`);
  if (kb > 6 * 1024) console.warn('  ! larger than 6 MB');
  return { id: book.id, title: book.title, chapters: ordered.chapters.length, kb };
}

/** Split a built book into volumes. vols: [{ suffix, title, description, from: RegExp of the first chapter title }] */
function writeVolumes(book, vols) {
  const starts = vols.map((v, i) => {
    if (i === 0) return 0;
    const k = book.chapters.findIndex((c) => v.from.test(c.title));
    if (k < 0) throw new Error(`${book.id}: no chapter matching ${v.from}`);
    return k;
  });
  return vols.map((v, i) => writeBook({
    ...book, id: `${book.id}-${i + 1}`, title: v.title, description: v.description,
    chapters: book.chapters.slice(starts[i], starts[i + 1] ?? book.chapters.length),
  }));
}

/** Run ccel-to-library on a (possibly pre-processed) CCEL file and return its chapters. */
function convertCcel(id, work, flags = [], prep = null) {
  let file = ccelSrc(work);
  if (prep) {
    const prepped = join(WORK, `${id}.xml`);
    writeFileSync(prepped, prep(readFileSync(file, 'utf8')));
    file = prepped;
  }
  const out = join(WORK, `${id}.book`);
  execFileSync(process.execPath, [CCEL, file, '--id', id, '--out', out, ...flags], { stdio: ['ignore', 'ignore', 'inherit'] });
  return readJson(out).chapters;
}

// ════════════════════════════════ the books ════════════════════════════════
const BOOKS = [];
const OWEN_SKIP = '^(prefatory note|analysis|imprimatur|title)';
const GOOLD = 'From the 1850–53 Goold edition of Owen’s Works.';

BOOKS.push(
  {
    id: 'owen-apostasy', kind: 'ccel', work: 'owen/apostasy', title: 'The Nature and Causes of Apostasy from the Gospel', author: 'John Owen', year: 1676, category: 'puritan',
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => {
      for (const c of b.chapters) {
        c.title = c.title.replace(/^(Chapter VII\. )nstance/, '$1Instance');
        if (typeof c.blocks[0] === 'string') c.blocks[0] = c.blocks[0].replace(/^nstance of a peculiar/, 'Instance of a peculiar');
      }
      owenTitles(b);
      for (const c of b.chapters) c.title = capTitle(c.title);
    },
    volumes: [
      { title: 'The Nature and Causes of Apostasy from the Gospel, Volume 1', from: null,
        description: 'Owen’s searching inquiry into the decay of true religion, opened from Hebrews 6:4–6. Volume 1: the nature of apostasy, and its causes in men’s enmity to spiritual things, ignorance, pride, sloth and love of the world (Chapters I–VII). ' + GOOLD },
      { title: 'The Nature and Causes of Apostasy from the Gospel, Volume 2', from: /^Chapter VIII\b/,
        description: 'Owen on apostasy from the holiness and worship of the gospel, the causes of decay in godliness, the danger of the times, and directions for standing fast against a prevailing apostasy (Chapters VIII–XIII). ' + GOOLD },
    ],
  },
  {
    id: 'owen-gospel-grounds', kind: 'ccel', work: 'owen/faith', title: 'Gospel Grounds and Evidences of the Faith of God’s Elect', author: 'John Owen', year: 1695, category: 'puritan',
    description: 'Owen’s last, short treatise on assurance: how true saving faith shows itself — by approving God’s way of saving sinners through Christ, by a constant endeavour after holiness, by keeping grace in exercise in all duties, and by an abiding repentance. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => {
      // the first division is the original title page with its summary of the four evidences
      b.chapters = b.chapters.filter((c) => !/^Gospel Grounds/i.test(c.title));
      for (const c of b.chapters) {
        c.title = capTitle(c.title).replace(/^Evidences of the faith of God’s elect$/, 'Introduction: The Securing of Spiritual Comfort')
          .replace(/^The (first|second|third|fourth) evidence$/, (m, n) => `The ${n[0].toUpperCase() + n.slice(1)} Evidence`);
        if (typeof c.blocks[0] === 'string' && /^[IV]+\. The (second|third|fourth) evidence of the faith of God’s elect\.?$/.test(c.blocks[0])) c.blocks.shift();
        const last = c.blocks[c.blocks.length - 1];
        if (/^To the reader/i.test(c.title) && last === 'Isaac Chauncey') c.title = 'To the Reader, by Isaac Chauncey';
      }
    },
  },
  {
    id: 'owen-dominion-of-sin-and-grace', kind: 'ccel', work: 'owen/sin_grace', title: 'A Treatise of the Dominion of Sin and Grace', author: 'John Owen', year: 1688, category: 'puritan',
    description: 'Owen on Romans 6:14, “Sin shall not have dominion over you: for ye are not under the law, but under grace” — what the reign of sin is, how it may be known, why it cannot rule in a believer, and the comfort and duty that follow. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => { owenTitles(b, { argFirst: true }); for (const c of b.chapters) c.title = capTitle(c.title); },
  },
  {
    id: 'owen-two-short-catechisms', kind: 'ccel', work: 'owen/catechisms', title: 'The Principles of the Doctrine of Christ: Two Short Catechisms', author: 'John Owen', year: 1645, category: 'catechism',
    description: 'The two catechisms Owen wrote for his parishioners at Fordham, Essex: a Lesser Catechism for the young and a Greater Catechism, in twenty-seven short chapters with Scripture proofs, on God, Christ’s person and offices, faith, the sacraments and the church. ' + GOOLD,
    flags: ['--level', '2', '--skip', OWEN_SKIP],
    // Owen's superscript letters tie each phrase of an answer to its proof texts: keep them as superscripts
    prep: (xml) => xml.replace(/<sup>([a-z])<\/sup>/g, (m, l) => SUPERSCRIPT[l] || `(${l})`),
    fix: (b) => {
      const cs = b.chapters;
      // the first chapter starts with the title page
      const d = cs.findIndex((c) => /Epistle Dedicatory/.test(c.title));
      if (d >= 0) {
        const k = cs[d].blocks.findIndex((x) => tx(x) === 'To my Loving Neighbours and Christian Friends');
        if (k > 0) cs[d].blocks.splice(0, k + 1, { t: 'h', text: 'To My Loving Neighbours and Christian Friends' });
        cs[d].blocks = cs[d].blocks.map((x) => (tx(x) === 'From my Study, September the last,.' ? 'From my Study, September the last.' : x));
      }
      for (const c of cs) {
        c.title = c.title.replace(/^Chapter ([IVXL]+) — /, 'Chapter $1. ').replace(/particulalr/, 'particular');
        if (c.blocks[0]?.t === 'h' && /^Chap\. [IVXL]+\. — /.test(c.blocks[0].text)) c.blocks.shift();
      }
      // "Ques." / "Q." questions as headings; answers as paragraphs
      for (const c of cs) {
        c.blocks = c.blocks.map((x) => {
          if (typeof x !== 'string') return x;
          const q = x.match(/^(?:Ques|Q)\.\s*(\d+\.)?\s*(.*)$/);
          if (q) return { t: 'h', text: `${q[1] ? `Q. ${q[1]} ` : 'Q. '}${q[2]}` };
          return x.replace(/^(?:Ans|A)\.\s+/, '');
        });
      }
      for (const c of cs) if (/^Chapter [IVXL]+\./.test(c.title)) c.title = `The Greater Catechism, ${c.title}`;
    },
  },
  {
    id: 'owen-sacramental-discourses', kind: 'ccel', work: 'owen/discourses', title: 'Sacramental Discourses', author: 'John Owen', year: 1682, category: 'sermons',
    description: 'Twenty-five short addresses Owen gave at the Lord’s Table between 1669 and 1682, taken down by Sir John Hartopp and first published in 1760, with three further communion discourses of 1673 — each a help to meditation before and at the Supper. ' + GOOLD,
    flags: ['--level', '2', '--skip', OWEN_SKIP, '--rename', 'ii.iii=Three Discourses Suitable to the Lord’s Supper, I|ii.iv=Three Discourses Suitable to the Lord’s Supper, II|ii.v=Three Discourses Suitable to the Lord’s Supper, III'],
    fix: (b) => {
      for (const c of b.chapters) {
        sigFromQuote(c);
        if (c.blocks[0]?.t === 'q' && /^“For I have received of the Lord,” etc\. — 1 Cor\. xi\. 23–26\.$/.test(c.blocks[0].text)) c.blocks[0] = { t: 'sig', text: '“For I have received of the Lord,” etc. — 1 Cor. xi. 23–26' };
        c.title = c.title.replace(/^Epistle Dedicatory$/, 'Epistle Dedicatory, by Richard Winter').replace(/1 Corinthians\. /, '1 Corinthians ');
        if (c.blocks[0]?.t === 'h' && /^Discourse [IVX]+$/.test(c.blocks[0].text)) c.blocks.shift();
        if (/^Three Discourses/.test(c.title) && /^[A-Z][a-z]+ \d+, 16\d\d\.$/.test(tx(c.blocks[0]))) c.title += ` (${tx(c.blocks.shift()).replace(/\.$/, '')})`;
      }
    },
  },
);
const SUPERSCRIPT = { a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ' };

// ───────────── John Flavel (CCEL: the 1820 Whole Works) ─────────────
const FLAVEL = 'From the 1820 edition of Flavel’s Whole Works.';
function flavelFix(b, { continued = {} } = {}) {
  for (const c of b.chapters) {
    // "1 COR. 2: 2." + text, or two heading blocks (reference, text) → sig
    for (let i = 0; i < 2; i++) if (c.blocks[i]?.t === 'h') c.blocks[i] = c.blocks[i].text;
    if (!sigFromPair(c)) {
      // a sermon that continues the previous text opens with the text alone
      const m = c.title.match(/^Sermon (\d+)\. ((?:[1-3] )?[A-Z][a-z]*\.? \d+:[\d, ]+)$/);
      if (m && typeof c.blocks[0] === 'string' && c.blocks[0].length < 400 && /^[A-Z]/.test(c.blocks[0]) && !/^Doct\./.test(c.blocks[0])) {
        c.blocks[0] = { t: 'sig', text: `“${c.blocks[0].replace(/[.,;:]$/, '')}” — ${m[2]}` };
      } else if (m) {
        const prevText = continued[m[1]];
        if (prevText) c.blocks.unshift({ t: 'sig', text: `“${prevText}” — ${m[2]}` });
      }
    }
    if (c.blocks[0]?.t === 'sig') {
      c.blocks[0].text = c.blocks[0].text.replace(/^“-+\s*/, '“… ').replace(/&c”/, '&c.”').replace(/\bthc\b/, 'the').replace(/gospel he hid/, 'gospel be hid')
        .replace(/to then that/, 'to them that').replace(/commend any spirit/, 'commend my spirit').replace(/all nation shall/, 'all nations shall').replace(/Son, of God/, 'Son of God')
        .replace(/1 John 11:6/, '1 John 2:6').replace(/abided in him, ought himself also to walk/, 'abideth in him ought himself also so to walk');
    }
    c.title = c.title.replace(/1 John 11:6/, '1 John 2:6')
      .replace(/^Sermon (\d+)\.? /, 'Sermon $1. ')
      .replace(/^Sermon (\d+)\. ((?:[1-3] )?[A-Z][a-z]*\.? \d+:[\d, ]+)$/, 'Sermon $1. $2 (continued)')
      .replace(/ en primeval/, ' and primeval').replace(/\bCHRIST\b/g, 'Christ').replace(/\bGOD\b/g, 'God')
      .replace(/^To the Christian Readers$/, 'To the Christian Readers')
      .replace(/^To his much honoured.*$/, 'Epistle Dedicatory: To Mr. John Flavel, of London, Merchant, and His Consort');
  }
  // the doctrine of each sermon is set as several short centred lines: join a paragraph that
  // begins in lower case to the one before it
  for (const c of b.chapters) {
    const out = [];
    for (const x of c.blocks) {
      const prev = out[out.length - 1];
      if (typeof x === 'string' && typeof prev === 'string' && /^[a-z]/.test(x)) out[out.length - 1] = `${prev} ${x}`;
      else out.push(x);
    }
    c.blocks = out;
  }
  // the brace diagrams of the printed page, flattened by the transcription
  const DIAGRAMS = new Map([
    ['/ Subject, \\ The | Act, and | of this work of faith, or coming to Christ.', 'The subject, act, and enemies of this work of faith, or coming to Christ.'],
    ['\\ Enemies /', null],
    ['1. Information, | 3. Exhortation, and,', '1. Information, 2. Examination, 3. Exhortation, and, 4. Direction.'],
    ['2. Examination, | 4. Direction.', null],
    ['1. Natural. | 2. Spiritual.', '1. Natural. 2. Spiritual.'],
    ['/ Antecedents \\', null],
    ['The | Concomitants | of Faith.', 'The antecedents, concomitants, and consequents of faith.'],
    ['\\ Consequent /', null],
  ]);
  mapText(b, (t) => (DIAGRAMS.has(t) ? DIAGRAMS.get(t) : t
    .replace(/(\w)- (?=[a-z])/g, '$1-').replace(/(\d):\s+(\d)/g, '$1:$2').replace(/(\d):\s?l(\d)/g, '$1:1$2')
    .replace(/\ba\}I\b/, 'all').replace(/\bg\}ad\b/, 'glad').replace(/\[received him;\}/, '“received him;”').replace(/; \{or, /, '; for, ')
    .replace(/\bwil1\b/, 'will').replace(/\ba11\b/, 'all').replace(/\bMa1\. /, 'Mal. ')
    .replace(/\b(Isa|Rom|Heb|Gal|Eph|Col|Psal|Matt|John)\.(\d)/g, '$1. $2')));
}
BOOKS.push(
  {
    id: 'flavel-fountain-of-life', kind: 'ccel', work: 'flavel/fountain', title: 'The Fountain of Life Opened Up', author: 'John Flavel', year: 1671, category: 'puritan',
    flags: ['--level', '2'],
    fix: (b) => flavelFix(b),
    volumes: [
      { title: 'The Fountain of Life Opened Up, Volume 1', from: null,
        description: 'Flavel’s forty-two sermons setting forth Christ “in his essential and mediatorial glory.” Volume 1: the excellency of the subject, the covenant of redemption, Christ’s person, his prophetical, priestly and kingly offices, and his humiliation in his incarnation and life (Sermons 1–19). ' + FLAVEL },
      { title: 'The Fountain of Life Opened Up, Volume 2', from: /^Sermon 20\b/,
        description: 'Flavel on the sufferings and glory of Christ. Volume 2: his preparation for death, his betrayal, trial and crucifixion, his seven last words, his burial, and his exaltation in resurrection, ascension, session and return to judge (Sermons 20–42). ' + FLAVEL },
    ],
  },
  {
    id: 'flavel-method-of-grace', kind: 'ccel', work: 'flavel/grace', title: 'The Method of Grace', author: 'John Flavel', year: 1681, category: 'puritan',
    flags: ['--level', '2'],
    fix: (b) => flavelFix(b, {
      continued: { 7: 'But as many as received him, to them gave he power to become the sons of God, even to them that believe on his name' },
    }),
    volumes: [
      { title: 'The Method of Grace, Volume 1', from: null,
        description: 'Flavel’s sequel to The Fountain of Life: how the Spirit applies to the soul the redemption purchased by Christ. Volume 1: union with Christ, the gospel ministry and the Spirit as means of applying Christ, saving faith, fellowship with Christ, and the general invitation to come to him, pressed by the titles and benefits of Christ (Sermons 1–19). ' + FLAVEL },
      { title: 'The Method of Grace, Volume 2', from: /^Sermon 20\b/,
        description: 'Flavel on the marks of those to whom Christ is applied. Volume 2: the work of the law, the teachings of God, the Spirit’s indwelling, the new creature, mortification and the imitation of Christ, with the misery of the unbeliever and the policies of Satan that keep men from Christ (Sermons 20–35). ' + FLAVEL },
    ],
  },
);

// ───────────── Scougal, Edwards, Bonar (CCEL) ─────────────
BOOKS.push(
  {
    id: 'scougal-life-of-god', kind: 'ccel', work: 'scougal/life', title: 'The Life of God in the Soul of Man', author: 'Henry Scougal', year: 1677, category: 'devotional',
    description: 'The young Aberdeen professor’s letter to a friend on the nature of true religion — “a union of the soul with God, a real participation of the divine nature” — its excellency, and the means of attaining it, each part closing with a prayer. The book that awakened George Whitefield. From a nineteenth-century printing, as transcribed for CCEL.',
    flags: [],
    fix: (b) => {
      for (const c of b.chapters) {
        if (c.blocks[0]?.t === 'h' && /^Part [IVX]+$/i.test(c.blocks[0].text)) c.blocks.shift();
        c.title = c.title.replace(/the Natural Divine Life/, 'the Natural and Divine Life').replace(/Savior$/, 'Saviour').replace(/^Part ([IVX]+)\. /, 'Part $1: ');
        // the subtitle paragraph repeats the title
        if (typeof c.blocks[0] === 'string' && normKey(c.title).includes(normKey(c.blocks[0]).slice(0, 30))) c.blocks.shift();
      }
      mapText(b, (t) => (t === 'my dear friend,' ? 'My dear friend,' : t));
    },
  },
  {
    id: 'edwards-history-of-redemption', kind: 'ccel', work: 'edwards/works1', title: 'A History of the Work of Redemption', author: 'Jonathan Edwards', year: 1774, category: 'theology',
    flags: ['--only', 'xii', '--level', '3'],
    fix: (b) => {
      const cs = b.chapters;
      let period = '';
      for (const c of cs) {
        // the short introduction to the third period is merged into its first section
        if (c.blocks[0]?.t === 'h' && /^From Christ.s Resurrection to the End of the World$/.test(c.blocks[0].text)) { period = 'III'; c.blocks.shift(); }
        // "Sect. I" + "An use of reproof" → one heading
        for (let i = 0; i < c.blocks.length - 1; i++) {
          const [a, n] = [c.blocks[i], c.blocks[i + 1]];
          if (a.t === 'h' && /^Sect\. [IVX]+$/.test(a.text) && n.t === 'h') c.blocks.splice(i, 2, { t: 'h', text: `${a.text}. ${n.text}` });
        }
        const p = c.title.match(/^PERIOD ([IVX]+)\. (.*)$/);
        if (p) { period = p[1]; c.title = `Period ${p[1]}: ${p[2].replace(/the End/, 'to the End')}`; continue; }
        const s = c.title.match(/^(PART|SECTION) ([IVX]+)\. (.*)$/);
        if (s) c.title = `Period ${period}, ${s[1][0] + s[1].slice(1).toLowerCase()} ${s[2]}: ${s[3].replace(/\bPERIOD\b/g, 'Period')}`;
        if (c.blocks[0]?.t === 'h' && /^(Part|Section) [IVX]+$/i.test(c.blocks[0].text)) c.blocks.shift();
      }
      for (const c of cs) {
        if (c.title === 'Preface') c.title = 'Preface, by Jonathan Edwards the Younger (1773)';
        if (c.title === 'Advertisement') {
          c.title = 'Advertisement, by John Erskine (1774)';
          c.blocks = c.blocks.filter((x) => !/^ADVERTISEMENT\.?$/.test(tx(x)) && !(x.t === 'h' && /History Of the Work/i.test(x.text)));
        }
        if (c.title === 'General Introduction') sigFromPair(c);
      }
      // words lost with the drop capitals of the 1834 printing
      mapText(b, (t) => t
        .replace(/^the great works of God in the world during this whole space/, 'The great works of God in the world during this whole space')
        .replace(/^though this period was the most distant/, 'Though this period was the most distant')
        .replace(/^christ became incarnate,/, 'Christ became incarnate,')
        .replace(/^But here, for the greater clearness and distinctness, shall subdivide/, 'But here, for the greater clearness and distinctness, I shall subdivide')
        .replace(/^jonathan edwards\.$/, 'Jonathan Edwards.'));
    },
    volumes: [
      { title: 'A History of the Work of Redemption, Volume 1', from: null,
        description: 'Edwards’s sermons of 1739 on Isaiah 51:8, tracing God’s one great work of redemption through all history. Volume 1: the general introduction and the first period, from the Fall to the incarnation of Christ — the preparation for Christ through the ages of the Old Testament. From the 1834 Hickman edition of Edwards’s Works.' },
      { title: 'A History of the Work of Redemption, Volume 2', from: /^Period II:/,
        description: 'Edwards on redemption purchased and applied. Volume 2: Christ’s incarnation and the purchase of redemption, then the success of the gospel from the resurrection through the church’s history to the fall of Antichrist, the last judgment and the consummation, with the improvement of the whole. From the 1834 Hickman edition of Edwards’s Works.' },
    ],
  },
  {
    id: 'bonar-gods-way-of-peace', kind: 'ccel', work: 'bonar/peace', title: 'God’s Way of Peace', author: 'Horatius Bonar', year: 1862, category: 'devotional',
    description: 'Bonar’s “book for the anxious”: twelve short chapters leading the troubled soul away from its own feelings, works and faith to the finished work of Christ and the free testimony of God concerning his Son. From the American edition of the Presbyterian Publication Committee, as transcribed for CCEL.',
    flags: ['--skip', '^preface$'],
    fix: (b) => {
      for (const c of b.chapters) {
        const h = c.blocks[0];
        if (h?.t === 'h' && /^Chapter [IVX]+\.? /.test(h.text)) { c.title = h.text.replace(/^(Chapter [IVX]+)\.? /, '$1. '); c.blocks.shift(); }
      }
      mapText(b, (t) => t.replace(/ - /g, ' — ').replace(/;\s*-\s*/g, '; — ').replace(/,\s*-\s+/g, ', — '));
    },
  },
);

// ════════════════════════════════ Project Gutenberg ════════════════════════════════
/** The text between the Gutenberg header and footer, with Unix line ends. */
function gutText(n) {
  let t = readFileSync(gutSrc(n), 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const a = t.search(/^\*\*\* ?START OF/m);
  if (a >= 0) t = t.slice(t.indexOf('\n', a) + 1);
  const e = t.search(/^\*\*\* ?END OF/m);
  if (e >= 0) t = t.slice(0, e);
  return t;
}
/** Index of the line matching `re` (the nth match, counting from line `from`). */
function findLine(lines, re, from = 0, nth = 1) {
  for (let i = from; i < lines.length; i++) if (re.test(lines[i]) && --nth === 0) return i;
  throw new Error(`line ${re} not found`);
}
const splitParas = (text) => text.split(/\n[ \t]*\n/).filter((p) => p.trim());
const indentOf = (l) => l.match(/^ */)[0].length;
/** Indented lines are verse when most of them begin with a capital (prose that is merely
 *  indented, like a quoted commission, wraps onto lines beginning in lower case). */
const looksLikeVerse = (ls) => ls.length >= 2 && ls.filter((l) => /^\s*[“‘"(]*[A-Z0-9]/.test(l)).length >= 0.7 * ls.length;
/** "IN my travels" → "In my travels" (the printer's capitals on a paragraph's first word) */
const firstWordCase = (t) => t.replace(/^([“‘"(]*)([A-Z])([A-Z’']+)(?=[,;:]?\s+[a-z])/, (m, q, a, b) => (/^(I|II|III|IV|VI|VII|VIII|IX|XI|XII|O)$/.test(a + b) ? m : q + a + b.toLowerCase()));
/** “ALL THAT THE FATHER GIVETH ME…”—JOHN 6:37. → sig block */
function scriptureSig(t) {
  const m = t.match(/^([“‘"].+?[”’"])[.,]?\s*—\s*\(?((?:[1-3I]{1,3}\s?)?[A-Za-z]+\.?\s+\d+:\d[\d,:\- ]*)\)?\.?$/);
  if (!m || m[1].length > 600) return null;
  let q = m[1].replace(/^[‘"]/, '“').replace(/[’"]$/, '”');
  if (isCaps(q)) q = sentenceCase(q);
  q = q.replace(/[.,;:]+”$/, '”');
  let ref = m[2].replace(/^I /, '1 ').replace(/^II /, '2 ');
  if (isCaps(ref)) ref = ref.replace(/[A-Z]+/, (w) => w[0] + w.slice(1).toLowerCase());
  return { t: 'sig', text: `${q} — ${ref}` };
}

// ───────────── Offor's Works of John Bunyan (Gutenberg #6046) ─────────────
/**
 * Remove Offor's footnote markers. The footnotes of each treatise are numbered from 1 and
 * listed after it under "FOOTNOTES:"; each marker is a bare number set against the word or
 * stop before it ("too.1", "s12", "[3]") or on a line of its own. Markers are found in order,
 * each after the one before, so that Scripture references ("Psa 76:1,2") are not touched.
 */
function stripOfforNotes(body, notes, label) {
  const nums = [...notes.matchAll(/(?:^|\n)\s*(?:\[(\d{1,3})\]|(\d{1,3}):?\s)/g)].map((m) => Number(m[1] || m[2]));
  let pos = 0, found = 0;
  const missed = [];
  for (const n of nums) {
    const re = new RegExp(`\\[${n}\\]|(?<=[A-Za-z.,;:!?’”)\\]—])${n}(?![0-9])|(?<=\\n)${n}(?=\\n)`, 'g');
    re.lastIndex = pos;
    let m;
    while ((m = re.exec(body))) {
      const before = body.slice(Math.max(0, m.index - 2), m.index);
      const after = body.slice(m.index + m[0].length, m.index + m[0].length + 2);
      // a verse number: "76:1", "1,2", "14:15-" (but "says,11 " after a word is a marker)
      if (!m[0].startsWith('[') && (/\d[:,]$/.test(before) || /^[:\-–]\d/.test(after) || /^,\d/.test(after))) continue;
      break;
    }
    if (!m) {
      // a marker set off by a space after a stop: "with the mind. 4 “And it shall…" (not "1 Cor")
      // or after a comma before a word in lower case: "the love of professors, 2 but their love"
      const loose = new RegExp(`(?<=[a-z][.!?’”]{1,2}\\s)${n}(?=\\s[“‘A-Z])(?!\\s(?:Cor|Corinthians|Kings|Sam|Samuel|Chron|Chronicles|Thess|Thessalonians|Tim|Timothy|Pet|Peter|John|Jn|Esd|Macc)\\b)|(?<=[a-z][,:;]\\s)${n}(?=\\s[a-z])`, 'g');
      loose.lastIndex = pos;
      m = loose.exec(body);
      if (m) m.loose = true;
    }
    if (!m) { missed.push(n); continue; }
    if (process.env.SHOW_NOTES) console.log(`    [${label} ${n}${m.loose ? ' loose' : ''}] …${body.slice(Math.max(0, m.index - 30), m.index).replace(/\n/g, ' ')}⟦${m[0]}⟧${body.slice(m.index + m[0].length, m.index + m[0].length + 20).replace(/\n/g, ' ')}`);
    body = body.slice(0, m.index) + body.slice(m.index + m[0].length);
    pos = m.index;
    found++;
  }
  console.log(`  ${label}: ${found} of ${nums.length} footnote markers removed${missed.length ? `; not found: ${missed.join(', ')}` : ''}`);
  return body;
}
/** One paragraph of Offor's text → blocks. */
function offorBlocks(para) {
  const lines = para.split('\n').filter((l) => l.trim());
  if (lines.length >= 2 && lines.some((l) => indentOf(l) >= 2) && lines.every((l) => l.trim().length <= 64) && looksLikeVerse(lines)) {
    return lines.map((l) => ({ t: 'v', text: l.trim() }));
  }
  let t = lines.map((l) => l.trim()).join(' ').replace(/\s+/g, ' ').trim();
  const sig = scriptureSig(t);
  if (sig) return [sig];
  let m;
  if ((m = t.match(/^\[([^\]]+)\]\.?$/))) return [{ t: 'h', text: headText(m[1]) }];
  if ((m = t.match(/^\[([^\]]{3,80})\]\s*—\s*(.*)$/))) {
    if (m[2].length < 100) return [{ t: 'h', text: `${headText(m[1])} — ${m[2]}` }];
    return [{ t: 'h', text: headText(m[1]) }, firstWordCase(m[2])];
  }
  if ((m = t.match(/^([A-Z]+\.)\s*\[([^\]]+)\]\.?$/))) return [{ t: 'h', text: headText(`${m[1]} ${m[2]}`) }];
  if (isCaps(t) && t.length < 160) return [{ t: 'h', text: headText(t) }];
  return [firstWordCase(t)];
}
function headText(s) {
  s = s.trim().replace(/[.;,]+$/, '');
  if (/^[“‘"]/.test(s) && isCaps(s)) return sentenceCase(s);
  return isCaps(s) ? titleCase(s) : s.replace(/^[a-z]/, (c) => c.toUpperCase());
}
/** Move a heading left at the end of a chapter to the start of the next one. */
function carryHeadings(chapters) {
  for (let i = 0; i < chapters.length - 1; i++) {
    const c = chapters[i];
    while (c.blocks.length && c.blocks[c.blocks.length - 1].t === 'h') chapters[i + 1].blocks.unshift(c.blocks.pop());
  }
}
/**
 * Build a treatise from Offor's volume. spec.offor = {
 *   title: [regex, nth]  — the treatise's title line in the volume
 *   begin: regex         — the first line of Bunyan's own matter (after Offor's advertisement)
 *   drop: [regex]        — title lines inside the text to leave out
 *   firstTitle           — title of the opening chapter
 *   chapters: [[regex, title]] — paragraphs that open the following chapters (dropped when a heading)
 * }
 */
function buildOffor(spec) {
  const o = spec.offor;
  const lines = gutText(6046).split('\n');
  const a = findLine(lines, o.title[0], 0, o.title[1] || 1);
  const f = findLine(lines, /^FOOTNOTES:\s*$/, a);
  const nEnd = (() => { for (let i = f + 1; i < lines.length; i++) if (/^[A-Z][A-Z’' ,;.\-]{12,}$/.test(lines[i]) && !lines[i - 1].trim() && !lines[i + 1]?.trim() && !/^\s*\d/.test(lines[i])) return i; return lines.length; })();
  let body = lines.slice(a, f).join('\n');
  body = stripOfforNotes(body, lines.slice(f + 1, nEnd).join('\n'), spec.id);
  const bl = body.split('\n');
  body = bl.slice(findLine(bl, o.begin)).join('\n');
  const chapters = [{ title: o.firstTitle, blocks: [] }];
  const starts = (o.chapters || []).map(([re, title]) => ({ re, title, used: false }));
  for (const para of splitParas(body)) {
    const flat = para.split('\n').map((l) => l.trim()).join(' ');
    if ((o.drop || []).some((re) => re.test(flat))) continue;
    const st = starts.find((s) => !s.used && s.re.test(flat));
    const blocks = offorBlocks(para);
    if (st) {
      st.used = true;
      chapters.push({ title: st.title, blocks: blocks.length === 1 && blocks[0].t === 'h' ? [] : blocks });
      continue;
    }
    chapters[chapters.length - 1].blocks.push(...blocks);
  }
  const unused = starts.filter((s) => !s.used);
  if (unused.length) throw new Error(`${spec.id}: chapter openings not found: ${unused.map((s) => s.re).join(', ')}`);
  carryHeadings(chapters);
  // a paragraph broken where a footnote stood: join a paragraph beginning in lower case to the one before
  for (const c of chapters) {
    const out = [];
    for (const x of c.blocks) {
      const prev = out[out.length - 1];
      if (typeof x === 'string' && typeof prev === 'string' && /^[a-z]/.test(x)) out[out.length - 1] = `${prev} ${x}`;
      else out.push(x);
    }
    c.blocks = out;
  }
  return chapters.filter((c) => c.blocks.length);
}
const OFFOR = 'From George Offor’s edition of Bunyan’s Works (1850s), without the editor’s notes.';
BOOKS.push(
  {
    id: 'bunyan-come-and-welcome', kind: 'gut', title: 'Come and Welcome to Jesus Christ', author: 'John Bunyan', year: 1678, category: 'puritan',
    source: 'https://www.gutenberg.org/ebooks/6046',
    description: 'Bunyan’s most-loved evangelistic treatise, opening John 6:37, “Him that cometh to me I will in no wise cast out”: who are given to Christ, what it is to come to him, the fears that hold sinners back, and the welcome that awaits every comer. ' + OFFOR,
    build: buildOffor,
    offor: {
      title: [/^COME AND WELCOME TO JESUS CHRIST;$/], begin: /^COME AND WELCOME TO JESUS CHRIST\.$/, drop: [/^COME AND WELCOME TO JESUS CHRIST\.$/],
      firstTitle: 'The Occasion of the Words',
      chapters: [
        [/^\[THE EXTENT OF THE GIFT\.\]$/, 'The Extent of the Gift'],
        [/^\[THE PERSON GIVING, THE FATHER\.\]$/, 'The Person Giving, the Father'],
        [/^\[THE FATHER’S INTENT IN GIVING\.\]$/, 'The Father’s Intent in Giving'],
        [/^\[THE SON’S RECEPTION OF THE GIFT\.\]$/, 'The Son’s Reception of the Gift'],
        [/^\[WHAT IT IS TO COME TO CHRIST\.\]$/, 'What It Is to Come to Christ'],
        [/^\[WHAT FORCE THERE IS IN THE PROMISE/, 'What Force There Is in the Promise to Make Them Come to Christ'],
        [/^\[THE PROMISE TO THOSE COMING TO CHRIST\.\]$/, 'The Promise to Those Coming to Christ'],
        [/^\[TWO SORTS OF SINNERS COMING TO CHRIST\.\]$/, 'Two Sorts of Sinners Coming to Christ'],
        [/^\[WHAT IT IS TO CAST OUT\.\]$/, 'What It Is to Cast Out'],
        [/^\[THE POWER OF CHRIST TO SAVE, OR TO CAST OUT\.\]$/, 'The Power of Christ to Save, or to Cast Out'],
        [/^\[SECOND, THE TEXT TREATED BY WAY OF OBSERVATION\.\]$/, 'The Text Treated by Way of Observation'],
        [/^\[COMERS OFTTIMES AFRAID/, 'Comers Ofttimes Afraid That Christ Will Not Receive Them'],
        [/^\[CHRIST WOULD HAVE COMERS NOT ONCE THINK/, 'Christ Would Have Comers Not Once Think That He Will Cast Them Out'],
        [/^\[USE AND APPLICATION\.\]$/, 'Use and Application'],
      ],
    },
  },
  {
    id: 'bunyan-jerusalem-sinner-saved', kind: 'gut', title: 'The Jerusalem Sinner Saved', author: 'John Bunyan', year: 1688, category: 'puritan',
    source: 'https://www.gutenberg.org/ebooks/6046',
    description: '“Good news for the vilest of men”: Bunyan’s last treatise, on Luke 24:47, “beginning at Jerusalem” — why Christ would have mercy offered first to the biggest sinners, with answers to the objections of those who fear they have sinned beyond pardon. ' + OFFOR,
    build: buildOffor,
    offor: {
      title: [/^THE JERUSALEM SINNER SAVED;$/], begin: /^TO THE READER\.$/,
      drop: [/^TO THE READER\.$/, /^GOOD NEWS FOR THE VILEST OF MEN;$/, /^OR,$/, /^A HELP FOR DESPAIRING SOULS\.$/],
      firstTitle: 'To the Reader',
      chapters: [
        [/^‘BEGINNING AT JERUSALEM\.’/, 'The Text Opened'],
        [/^\[DOCTRINE\.\]$/, 'The Doctrine'],
        [/^\[THE REASONS OF THE POINT\.\]$/, 'The Reasons of the Point'],
        [/^THE APPLICATION\.$/, 'The Application'],
        [/^\[A gentle reproof\.\]$/, 'A Gentle Reproof, and the Conclusion'],
        [/^\[Answers to Objections\.\]$/, 'Answers to Objections'],
      ],
    },
  },
  {
    id: 'bunyan-fear-of-god', kind: 'gut', title: 'A Treatise of the Fear of God', author: 'John Bunyan', year: 1679, category: 'puritan',
    source: 'https://www.gutenberg.org/ebooks/6046',
    description: 'Bunyan on Revelation 14:7, “Fear God”: what the fear of God is, how godly fear differs from the servile dread wrought by the devil, whence it comes, its effects, and the privileges of those who fear the Lord. ' + OFFOR,
    build: buildOffor,
    offor: {
      title: [/^A TREATISE OF THE FEAR OF GOD;$/], begin: /^A TREATISE ON THE FEAR OF GOD$/, drop: [/^A TREATISE ON THE FEAR OF GOD$/],
      firstTitle: 'Introduction',
      chapters: [
        [/^\[THIS WORD FEAR AS TAKEN FOR GOD HIMSELF\.\]$/, 'Of This Word Fear as Taken for God Himself'],
        [/^OF THIS WORD FEAR AS IT IS TAKEN FOR THE WORD OF GOD\.$/, 'Of This Word Fear as It Is Taken for the Word of God'],
        [/^OF SEVERAL SORTS OF FEAR OF GOD/, 'Of Several Sorts of Fear of God in the Heart of the Children of Men'],
        [/^OF THE GRACE OF FEAR MORE IMMEDIATELY/, 'Of the Grace of Fear More Immediately Intended in the Text'],
        [/^OF THE PRIVILEGES OF THEM THAT THUS DO FEAR THE LORD\.$/, 'Of the Privileges of Them That Thus Do Fear the Lord'],
        [/^THE USE OF THIS DOCTRINE\.$/, 'The Use of This Doctrine: Use First, of Examination'],
        [/^\[USE SECOND, an exhortation to fear God\.\]$/, 'Use Second: An Exhortation to Fear God'],
        [/^USE THIRD, of encouragement\.$/, 'Use Third: Of Encouragement'],
      ],
    },
  },
  {
    id: 'bunyan-prayer', kind: 'gut', title: 'I Will Pray with the Spirit (A Discourse Touching Prayer)', author: 'John Bunyan', year: 1663, category: 'puritan',
    source: 'https://www.gutenberg.org/ebooks/6046',
    description: 'Written in Bedford gaol in 1662: Bunyan on 1 Corinthians 14:15, what prayer is, what it is to pray with the Spirit and with the understanding also, with a word of information, encouragement and reproof against prayer without the Spirit. ' + OFFOR,
    build: buildOffor,
    offor: {
      title: [/^I WILL PRAY WITH THE SPIRIT AND WITH THE UNDERSTANDING ALSO-$/], begin: /^ON PRAYING IN THE SPIRIT\.$/, drop: [/^ON PRAYING IN THE SPIRIT\.$/],
      firstTitle: 'Of Praying in the Spirit',
      chapters: [
        [/^WHAT PRAYER IS\.$/, 'What Prayer Is'],
        [/^\[WHAT IT IS TO PRAY WITH THE SPIRIT\.\]$/, 'What It Is to Pray with the Spirit'],
        [/^WHAT IT IS TO PRAY WITH THE SPIRIT, AND WITH THE UNDERSTANDING\.$/, 'What It Is to Pray with the Spirit and with the Understanding'],
        [/^\[Queries and Objections answered\.\]$/, 'Queries and Objections Answered'],
        [/^FOURTH\. \[USE AND APPLICATION\.\]$/, 'Use and Application'],
      ],
    },
  },
);

// ───────────── The Holy War (Gutenberg #395, divided as CCEL divides it) ─────────────
const HOLY_WAR_TITLES = [
  'Mansoul, and How Diabolus Took It', 'Diabolus Fortifies Mansoul against Shaddai', 'The Four Captains Sent against Mansoul',
  'The Captains’ Petition, and Emmanuel’s Coming', 'Emmanuel Takes Mansoul and Casts Out Diabolus', 'Mansoul Petitions for Pardon',
  'Emmanuel Pardons Mansoul and Dwells There', 'The Trial of the Diabolonians', 'Mansoul New-Modelled',
  'Carnal-Security, and Emmanuel’s Departure', 'The Diabolonian Plot', 'The Council in Hell, and the Plot Discovered',
  'Diabolus Marches against Mansoul with His Doubters', 'The Second Siege of Mansoul', 'Captain Credence’s Petition and the Prince’s Answer',
  'Emmanuel Returns and Delivers Mansoul', 'The Army of Doubters and Bloodmen Overthrown', 'The Trial of Evil-Questioning and the Doubters',
  'Emmanuel’s Last Charge to Mansoul',
];
function buildHolyWar(spec) {
  let text = gutText(395);
  text = text.slice(text.search(/^TO THE READER\.$/m), text.search(/^FOOTNOTES$/m));
  // where CCEL's edition begins each of its chapters
  const ccel = convertCcel(`${spec.id}-ccel`, 'bunyan/holy_war');
  const openings = ccel.filter((c) => /^(Relation of the Holy War|Chapter \d+)$/.test(c.title)).map((c) => normKey(tx(c.blocks[0]).slice(0, 140)).slice(0, 70));
  if (openings.length !== 19) throw new Error(`holy war: expected 19 CCEL chapters, found ${openings.length}`);
  const chapters = [];
  for (const para of splitParas(text)) {
    const lines = para.split('\n').filter((l) => l.trim());
    const flat = lines.map((l) => l.trim()).join(' ').replace(/_/g, '').replace(/\s+/g, ' ');
    if (/^TO THE READER\.$/.test(flat)) { chapters.push({ title: 'To the Reader', blocks: [] }); continue; }
    if (/^AN ADVERTISEMENT TO THE READER\.$/.test(flat)) { chapters.push({ title: 'An Advertisement to the Reader', blocks: [] }); continue; }
    if (/^A RELATION OF THE HOLY WAR\.$/.test(flat)) continue;
    const k = openings.indexOf(normKey(flat.slice(0, 140)).slice(0, 70));
    if (k >= 0 && !chapters.some((c) => c.k === k)) chapters.push({ title: `Chapter ${k + 1}. ${HOLY_WAR_TITLES[k]}`, blocks: [], k });
    else if (k >= 0) console.log(`  holy war: opening ${k + 1} seen again: ${flat.slice(0, 80)}`);
    const cur = chapters[chapters.length - 1];
    if (lines.length === 1 && indentOf(lines[0]) >= 20) { cur.blocks.push(titleCase(flat).replace(/\.?$/, '.')); continue; } // the signature
    if (lines.every((l) => indentOf(l) >= 4)) {
      if (looksLikeVerse(lines)) cur.blocks.push(...lines.map((l) => ({ t: 'v', text: l.trim().replace(/_/g, '') })));
      else cur.blocks.push({ t: 'q', text: flat });
      continue;
    }
    cur.blocks.push(firstWordCase(flat));
  }
  const n = chapters.filter((c) => /^Chapter/.test(c.title)).length;
  if (n !== 19) throw new Error(`holy war: matched ${n} of 19 chapter openings`);
  return chapters;
}
BOOKS.push({
  id: 'bunyan-holy-war', kind: 'gut', title: 'The Holy War', author: 'John Bunyan', year: 1682, category: 'puritan',
  source: 'https://www.gutenberg.org/ebooks/395',
  description: 'Bunyan’s second great allegory: “the Holy War made by Shaddai upon Diabolus, for the regaining of the metropolis of the world; or, the losing and taking again of the town of Mansoul” — the soul’s fall, its recovery by Prince Emmanuel, its backsliding and its final deliverance. Text of the Religious Tract Society’s 1907 printing (without its modern preface), in the chapters of CCEL’s edition.',
  build: buildHolyWar,
});

// ───────────── Rutherford's Letters (Gutenberg #42557, Bonar's third edition) ─────────────
/** "MARION M'NAUGHT" → "Marion M'Naught", "VISCOUNTESS OF KENMURE" → "Viscountess of Kenmure" */
function nameCase(s) {
  return s.replace(/\b([A-Z][A-Z'’]+(?:-[A-Z][A-Z'’]+)*)\b/g, (w) => {
    if (/^(I|II|III|IV|V|VI|VII|VIII|IX|X|S|R)$/.test(w)) return w;
    const lw = w.toLowerCase();
    if (['of', 'the', 'and', 'in', 'at', 'to', 'for'].includes(lw)) return lw;
    return lw.replace(/(^|-)([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/^M['’]([a-z])/, (m, c) => `M'${c.toUpperCase()}`);
  });
}
const rutherfordInline = (t) => t.replace(/\[\d{1,3}\]/g, '').replace(/_/g, '').replace(/=([^=\s][^=]*)=/g, '$1').replace(/\^([a-z])/g, (m, l) => SUPERSCRIPT[l] || l)
  .replace(/--/g, '—').replace(/\s+/g, ' ').trim();
function buildRutherford(spec) {
  const lines = gutText(42557).split('\n');
  const sketchAt = findLine(lines, /^SKETCH$/, 0);
  const lettersAt = findLine(lines, /^LETTERS\.$/, sketchAt);
  const indexAt = findLine(lines, /^INDEX$/, lettersAt);
  const glossAt = findLine(lines, /^GLOSSARY\.$/, indexAt);
  const appendixAt = findLine(lines, /^APPENDIX\.$/, glossAt);
  const chapters = [];
  let inNotice = false;
  const addParas = (text, ch) => {
    for (const para of splitParas(text)) {
      const ls = para.split('\n').filter((l) => l.trim());
      const flat = rutherfordInline(ls.map((l) => l.trim()).join(' '));
      if (/^\[Illustration/.test(ls[0].trim())) continue;
      if (/^\s*\[\d{1,3}\]/.test(ls[0])) continue; // Bonar's footnote
      let m;
      const head = ls.map((l) => l.trim()).join(' ').match(/^([CLXVI]+)\.(?:\[\d+\])?\s*-+_?-?\s*(.*)$/);
      if (head && indentOf(ls[0]) === 0) {
        let rest = rutherfordInline(head[2]).replace(/\.$/, '');
        const see = rest.match(/\s*\[(See [^\]]+|Letter [^\]]+)\]\.?$/);
        if (see) rest = rest.slice(0, see.index);
        ch = { title: `Letter ${head[1]}. ${nameCase(rest).replace(/[.,;]$/, '')}`, blocks: [] };
        if (see) ch.blocks.push({ t: 'q', text: see[1].replace(/\.?$/, '.') });
        chapters.push(ch);
        continue;
      }
      if (!ch) continue;
      if ((m = flat.match(/^\((.+)\)\.?$/)) && isCaps(m[1].replace(/[^A-Za-z]/g, '') ? m[1] : 'x')) { ch.blocks.push({ t: 'h', text: sentenceCase(m[1].replace(/\.$/, '')) }); continue; }
      const ind = ls.map(indentOf);
      if (/^\*( \*)+$/.test(flat)) continue;
      if (/^POSTSCRIPT\.?$/.test(flat)) { ch.blocks.push({ t: 'h', text: 'Postscript' }); continue; }
      // Bonar's notice of the correspondent, in brackets before the letter (it may run over several paragraphs)
      const beforeBody = ch.title.startsWith('Letter') && ch.blocks.every((x) => x.t === 'q' || x.t === 'v');
      if (beforeBody && (inNotice || /^\[/.test(flat))) {
        inNotice = !/\]\.?$/.test(flat);
        if (ind.some((n) => n === 4 || n >= 6) && looksLikeVerse(ls)) { for (const l of ls) { const v = rutherfordInline(l).replace(/^\[/, '').replace(/\]$/, ''); if (v) ch.blocks.push({ t: 'v', text: v }); } continue; }
        ch.blocks.push({ t: 'q', text: flat.replace(/^\[/, '').replace(/\]$/, '') });
        continue;
      }
      inNotice = false;
      if (ind.every((n) => n === 5) || (ind[0] === 5 && /^\[/.test(ls[0].trim()))) { ch.blocks.push({ t: 'q', text: flat.replace(/^\[/, '').replace(/\]$/, '') }); continue; }
      if (ind.some((n) => n === 4 || n >= 6) && ls.every((l) => l.trim().length < 75) && !looksLikeVerse(ls) && ls.length >= 2) { ch.blocks.push({ t: 'q', text: flat.replace(/^\[/, '').replace(/\]$/, '') }); continue; }
      if (ls.length >= 1 && ind.some((n) => n === 4 || n >= 6) && ls.every((l) => l.trim().length < 75)) {
        for (const l of ls) { const v = rutherfordInline(l).replace(/^\[/, '').replace(/\]$/, ''); if (v) ch.blocks.push({ t: 'v', text: v }); }
        continue;
      }
      if (ind.every((n) => n === 2) && ls.length <= 3) {
        // sign-off, signature, place and date
        ch.blocks.push(flat.replace(/^([A-Z][A-Z .']+)(,|\.|$)/, (w, p, e) => nameCase(p) + e));
        continue;
      }
      // the salutation in capitals: "WELL-BELOVED AND DEAR SISTER,—My love…"
      ch.blocks.push(firstWordCase(flat.replace(/^([A-Z][A-Z' ,.\-]{2,90}?),—/, (w, sal) => `${sentenceCase(sal).replace(/\b([Mm])y lord\b/g, '$1y Lord')},—`)));
    }
    return ch;
  };
  const sketch = { title: 'Sketch of Samuel Rutherford, by Andrew A. Bonar', blocks: [] };
  chapters.push(sketch);
  addParas(lines.slice(sketchAt, lettersAt).join('\n').replace(/^SKETCH\s+OF\s+SAMUEL RUTHERFORD\.\s*/, ''), sketch);
  addParas(lines.slice(lettersAt + 1, indexAt).join('\n'), null);
  // Bonar's glossary of Scottish and old words, as the last chapter
  const gloss = { title: 'Glossary of Scottish and Old Words, by Andrew A. Bonar', blocks: [] };
  for (const para of splitParas(lines.slice(glossAt + 1, appendixAt).join('\n'))) {
    const flat = rutherfordInline(para);
    if (/^\[THE REFERENCES/.test(flat)) continue;
    if (/^\[Illustration/.test(flat) || !flat) continue;
    if (isCaps(flat) && flat.length < 40) { gloss.blocks.push({ t: 'h', text: titleCase(flat.replace(/\.$/, '')) }); continue; }
    gloss.blocks.push(flat.replace(/^\((The Figures refer to the Letters\.)\)$/i, 'The figures refer to the numbers of the Letters.'));
  }
  chapters.push(gloss);
  const nums = chapters.map((c) => c.title.match(/^Letter ([CLXVI]+)\./)).filter(Boolean).map((m) => fromRoman(m[1]));
  nums.forEach((n, i) => { if (n !== i + 1) throw new Error(`rutherford: letter ${i + 1} is numbered ${n}`); });
  console.log(`  ${nums.length} letters`);
  return chapters;
}
BOOKS.push({
  id: 'rutherford-letters', kind: 'gut', title: 'Letters of Samuel Rutherford', author: 'Samuel Rutherford', year: 1664, category: 'devotional',
  source: 'https://www.gutenberg.org/ebooks/42557',
  build: buildRutherford,
  volumes: [
    { title: 'Letters of Samuel Rutherford, Volume 1', from: null,
      description: 'The letters of the Scottish minister of Anwoth, full of the loveliness of Christ, written to his parishioners, friends and noble correspondents. Volume 1: Bonar’s sketch of Rutherford’s life and Letters I–CLXXX, from Anwoth (1627–1636) and the first year of his banishment to Aberdeen (to June 1637). From Andrew A. Bonar’s third edition (1891), with his notices of the correspondents.' },
    { title: 'Letters of Samuel Rutherford, Volume 2', from: /^Letter CLXXXI\./,
      description: 'Rutherford’s letters from his Aberdeen exile, “Christ’s palace,” and from his later years at St Andrews and the Westminster Assembly, to his last letters before his death in 1661. Volume 2: Letters CLXXXI–CCCLXV, with Bonar’s glossary of Scottish words. From Andrew A. Bonar’s third edition (1891), with his notices of the correspondents.' },
  ],
});

// ════════════════════════════════ run ════════════════════════════════
const summary = [];
for (const bk of BOOKS) {
  const ids = bk.volumes ? bk.volumes.map((_, i) => `${bk.id}-${i + 1}`) : [bk.id];
  if (ONLY && !ONLY.includes(bk.id) && !ids.some((id) => ONLY.includes(id))) continue;
  console.log(`\n▶ ${bk.id}`);
  let chapters;
  if (bk.kind === 'ccel') chapters = convertCcel(bk.id, bk.work, bk.flags, bk.prep);
  else chapters = bk.build(bk);
  const book = {
    id: bk.id, title: bk.title, author: bk.author, year: bk.year, category: bk.category, description: bk.description,
    source: bk.source || (bk.kind === 'ccel' ? `https://www.ccel.org/ccel/${bk.work}.html` : ''), chapters,
  };
  if (bk.fix) bk.fix(book);
  if (bk.volumes) summary.push(...writeVolumes(book, bk.volumes));
  else summary.push(writeBook(book));
}
console.log('\n' + summary.map((s) => `${s.id}: ${s.chapters} chapters, ${s.kb.toFixed(0)} KB`).join('\n'));
