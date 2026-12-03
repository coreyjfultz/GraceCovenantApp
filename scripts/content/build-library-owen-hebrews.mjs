#!/usr/bin/env node
/**
 * build-library-owen-hebrews.mjs — John Owen's Exposition of the Epistle to the Hebrews (from
 * archive.org scans of W. H. Goold's edition), more of Owen's works from CCEL, and the Canons of
 * Dort with the Rejection of Errors.
 *
 *   node scripts/content/build-library-owen-hebrews.mjs <rawDir> [--only id,id] [--part a,b,c] [--out-dir dir]
 *
 *   <rawDir>    where the downloads are kept (ccel/, ia/, xml/, img/ …). Missing files are
 *               downloaded. Everything there is treated as data only; work files go to <rawDir>/work.
 *   --only      build only these ids (a book in volumes by its base id or any volume id)
 *   --part      build only these parts: a (Hebrews), b (CCEL Owen), c (Canons of Dort)
 *   --out-dir   write the .book files here instead of content/library
 *
 * Part B — CCEL (Goold's edition of Owen's Works, 1850–53). ThML is converted with
 * ccel-to-library.mjs as build-library-ccel-gutenberg-2.mjs does for the other Owen books:
 * Goold's prefatory notes, analyses and editorial notes are dropped, CCEL's descriptions,
 * indexes and footnotes are never converted; Owen's own front matter is kept.
 *
 * Part C — The Canons of Dort with the Rejection of Errors, in the English of the Reformed
 * Protestant Dutch Church (see buildDort below for the source and its cross-check).
 *
 * Part A — Owen on Hebrews (see the comment above the Hebrews section).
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
const PARTS = takeOpt('--part')?.split(',').map((s) => s.trim().toLowerCase()) || ['a', 'b', 'c'];
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-owen-hebrews'));
const WORK = join(RAW, 'work');
mkdirSync(WORK, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

// ───────────────────────────── downloads ─────────────────────────────
function rawPath(sub, url) {
  const p = join(RAW, sub);
  if (!existsSync(p)) {
    if (!url) throw new Error(`missing ${p}`);
    mkdirSync(dirname(p), { recursive: true });
    console.log(`  downloading ${url}`);
    execFileSync('curl', ['-sS', '-L', '--fail', '--retry', '3', '-m', '1800', '-o', p, url], { stdio: 'inherit' });
  }
  return p;
}
const ccelSrc = (work) => rawPath(`ccel/${work.replace('/', '_')}.xml`, `https://www.ccel.org/ccel/${work}.xml`);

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
/** "THE EXTENT OF THE GIFT." → "The Extent of the Gift" */
function titleCase(s) {
  let first = true;
  return s.toLowerCase().replace(/[a-z’'][a-z’'\-]*/g, (w) => {
    const keep = !first && SMALL.has(w);
    first = false;
    return keep ? w : w[0].toUpperCase() + w.slice(1);
  }).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Xiii|Xiv|Xv|Xvi|Xvii|Xviii|Xix|Xx)\b/g, (m) => m.toUpperCase()).replace(/([:—]\s*)([a-z])/g, (m, p, c) => p + c.toUpperCase());
}
const capFirst = (t) => t.replace(/^([“‘"(]*)([a-z])/, (m, q, ch) => q + ch.toUpperCase());
/** Shorten a title at a word boundary. */
function shorten(s, maxLen = 110) {
  s = s.replace(/[\s.,;:]+$/, '');
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  return cut.slice(0, Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(' '))).replace(/[\s,;:]+$/, '') + '…';
}

function tidyRef(r) {
  return r.trim().replace(/[.,;:]+$/, '').replace(/\s*:\s*/g, ':').replace(/^(I{1,3}) /, (m, i) => `${i.length} `)
    .replace(/^([A-Z][a-z]+)\.(\d)/, '$1. $2').replace(/,(?=\d)/g, ', ').replace(/,?\s*&c$/, ', &c.')
    .replace(/^((?:[1-3]\s?)?)([A-Z])([A-Z]+)\b/, (m, n, a, b) => n + a + b.toLowerCase());
}
/** A quoted text ending in its reference → sig */
function sigFromQuote(c, at = 0) {
  const f = c.blocks[at];
  if (!f || (typeof f !== 'string' && f.t !== 'q')) return false;
  const m = tx(f).match(/^([“"‘].*?[”"’]?[.,!?]?)\s*[—–-]+\s*((?:[1-3]\s?)?[A-Z][A-Za-z]*\.?\s+[0-9ivxlcIVXLC][^“”]*?)\.?$/)
    || tx(f).match(/^([“"‘].*[”"’][.,!?]?)\s+((?:[1-3]\s?)?[A-Z][A-Za-z]*\.?\s+[0-9ivxlcIVXLC][^“”]*?)\.?$/);
  if (!m || m[1].length > 1500) return false;
  let quote = m[1].replace(/[.,]$/, '').replace(/,” etc”$/, ',” etc.').replace(/ etc”$/, ' etc.”');
  if (!/[”"’]$/.test(quote)) quote += '”';
  c.blocks.splice(at, 1);
  c.blocks.unshift({ t: 'sig', text: `${quote} — ${tidyRef(m[2])}` });
  return true;
}

/** Owen chapters open with an "argument": title "Chapter IV. <first head>", argument kept as a quote block. */
function owenTitles(book, { maxLen = 110, argFirst = false } = {}) {
  for (const c of book.chapters) {
    const m = c.title.match(/^(Chapter [IVXLC]+)\.?\s*(.*)$/);
    if (!m) continue;
    let summary = m[2].trim();
    let first = c.blocks[0];
    // a heading repeating the chapter title ("Chapter I. Justifying faith; …"): it is the better reading
    if (first && first.t === 'h' && /^(Chapter\s+)?[IVXLC]+\.\s/.test(first.text)) {
      const h = first.text.replace(/^(Chapter\s+)?[IVXLC]+\.\s*/, '').trim();
      if (normKey(h).slice(0, 12) === normKey(summary).slice(0, 12) || !summary) { summary = h; c.blocks.shift(); first = c.blocks[0]; }
    }
    let argument = '';
    if (typeof first === 'string') {
      const f = first.trim();
      if (summary && normKey(f).startsWith(normKey(summary).slice(0, 60))) { argument = f; c.blocks.shift(); }
      else if (!summary && f.includes(' — ') && f.length < 3000) { argument = f; c.blocks.shift(); summary = f; }
    }
    if (!argument && argFirst && typeof first === 'string' && first.length < 1500 && /\s—\s/.test(first) && c.blocks.length > 1) { argument = first; c.blocks.shift(); }
    if (!argument && summary.includes('—')) argument = summary;
    let short = summary.split(/\s*—\s*/)[0].replace(/[\s.,;:]+$/, '');
    short = capFirst(shorten(short, maxLen));
    c.title = `${m[1]}${short ? `. ${short}` : ''}`;
    if (argument && normKey(argument) !== normKey(short)) c.blocks.unshift({ t: 'q', text: capFirst(argument.replace(/\s*—\s*/g, ' — ')) });
  }
}

/** Common last-pass clean-up of every block. */
function tidyText(t) {
  return t
    .replace(/&c;/g, '&c.;')
    .replace(/([a-z,])([1-3]) ([A-Z][a-z]+\.? [0-9ivxlc])/g, '$1 $2 $3')
    .replace(/­/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ([,;:.!?])(?=\s|$)/g, '$1')
    .replace(/\s+$/, '').replace(/^\s+/, '');
}

/** Split a chapter longer than max characters at its headings or paragraphs: "… (1 of 3)". */
function chunkLong(chapters, max = 90000) {
  const out = [];
  for (const c of chapters) {
    const len = chapterChars(c);
    if (len <= max) { out.push(c); continue; }
    const parts = [];
    let cur = [], curLen = 0;
    const target = len / Math.ceil(len / max);
    for (const x of c.blocks) {
      const isHead = typeof x === 'object' && x.t === 'h';
      if (cur.length && curLen > target * 0.6 && (isHead || curLen > target * 1.12) && !(typeof cur[cur.length - 1] === 'object' && cur[cur.length - 1].t === 'h')) { parts.push(cur); cur = []; curLen = 0; }
      cur.push(x); curLen += tx(x).length;
    }
    if (cur.length) {
      const curChars = cur.reduce((n, x) => n + tx(x).length, 0);
      if (parts.length && curChars < target * 0.25) parts[parts.length - 1].push(...cur); else parts.push(cur);
    }
    parts.forEach((p, i) => out.push({ ...c, title: `${c.title} (${i + 1} of ${parts.length})`, blocks: p }));
  }
  return out;
}

const summary = [];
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
  const words = ordered.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + (tx(x).match(/\S+/g) || []).length, 0), 0);
  console.log(`  → ${book.id}: ${ordered.chapters.length} chapters, ${kb.toFixed(0)} KB, ${words} words`);
  if (kb > 6 * 1024) console.warn('  ! larger than 6 MB');
  if (words > 250000) console.warn('  ! more than 250k words');
  const s = { id: book.id, title: book.title, chapters: ordered.chapters.length, kb, words, note: book.note || '' };
  summary.push(s);
  return s;
}

/** Split a built book into volumes. vols: [{ title, description, from: RegExp of the first chapter title }] */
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
const SUPERSCRIPT = { a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ' };

// ════════════════════════════ Part B: more Owen from CCEL ════════════════════════════
const BOOKS = [];
const OWEN_SKIP = '^(prefatory note|analysis|imprimatur|title|title page|original title page|note by the editor|to the public)\\.?$';
const GOOLD = 'From the 1850–53 Goold edition of Owen’s Works, as transcribed by CCEL.';
const dropBookTitleHead = (b) => {
  for (const c of b.chapters) if (c.blocks[0]?.t === 'h' && normKey(c.blocks[0].text).startsWith(normKey(b.title).slice(0, 25))) c.blocks.shift();
  // what is left of a title page at the head of the first chapter: short headings and the motto
  const c = b.chapters[0];
  if (c && c.blocks[0]?.t === 'h' && c.blocks[1]?.t === 'h') {
    while (c.blocks.length > 1 && (c.blocks[0].t === 'h' && c.blocks[0].text.length < 160 || /^[“"]?Search the Scriptures/i.test(tx(c.blocks[0])))) c.blocks.shift();
  }
};
const capTitle = (t) => t.replace(/^[a-z]/, (ch) => ch.toUpperCase()).replace(/\b(reader|readers)\b/, (w) => w[0].toUpperCase() + w.slice(1));

BOOKS.push(
  {
    part: 'b', id: 'owen-justification', kind: 'ccel', work: 'owen/just', title: 'The Doctrine of Justification by Faith', author: 'John Owen', year: 1677, category: 'puritan',
    description: 'Owen’s fullest treatise on justification, “through the imputation of the righteousness of Christ, explained, confirmed, and vindicated”: general considerations on the doctrine, the nature and use of justifying faith, the imputation of Christ’s obedience and of the church’s sins to Christ, the testimonies of the Gospels and of Paul’s epistles, and the agreement of Paul and James. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => {
      dropBookTitleHead(b);
      const ord = ['First', 'Secondly', 'Thirdly', 'Fourthly', 'Fifthly', 'Sixthly', 'Seventhly', 'Eighthly'];
      let g = 0;
      for (const c of b.chapters) {
        c.title = c.title.replace(/Justifiying/, 'Justifying');
        // the eight "General considerations" before Chapter I
        if (!/^Chapter|^To the reader|^Romans|^[12] Corinthians|^Galatians|^Ephesians|^Philippians/.test(c.title) && g < 8) {
          g++;
          const f = c.blocks[0];
          if (typeof f === 'string' && new RegExp(`^${ord[g - 1]},?\\s`).test(f) && f.length < 1500) { c.blocks[0] = { t: 'q', text: f.replace(/\s*—\s*/g, ' — ') }; }
          c.title = `General Considerations, ${toRoman(g)}. ${capTitle(c.title)}`;
        }
        // Chapter XVIII is printed in ten sections, one for each text of Paul
        if (/^(Romans|[12] Corinthians|Galatians|Ephesians|Philippians)\b/.test(c.title)) {
          const f = c.blocks[0];
          if (typeof f === 'string' && f.length < 1500 && /\s—\s|^(Rom|Chap|1 Cor|2 Cor|Gal|Eph|Phil)\./.test(f)) c.blocks[0] = { t: 'q', text: f.replace(/\s*—\s*/g, ' — ') };
          c.title = `Chapter XVIII. Testimonies from St Paul: ${c.title.replace(/\.?$/, '')}`;
        }
      }
      owenTitles(b, { argFirst: true });
      for (const c of b.chapters) c.title = capTitle(c.title);
      const x18 = b.chapters.findIndex((c) => /^Chapter XVIII\. Testimonies/.test(c.title));
      if (x18 >= 0 && !b.chapters.some((c) => /^Chapter XVIII\. The nature of justification/.test(c.title))) {
        b.chapters[x18].blocks.unshift({ t: 'h', text: 'Chapter XVIII. The nature of justification as declared in the epistles of St Paul, in that unto the Romans especially' });
      }
      b.chapters = chunkLong(b.chapters);
    },
  },
  {
    part: 'b', id: 'owen-saints-perseverance', kind: 'ccel', work: 'owen/perseverance', title: 'The Doctrine of the Saints’ Perseverance Explained and Confirmed', author: 'John Owen', year: 1654, category: 'puritan',
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => {
      dropBookTitleHead(b);
      owenTitles(b, { argFirst: true });
      for (const c of b.chapters) {
        c.title = capTitle(c.title).replace(/doctrime/, 'doctrine').replace(/^Dedication\.?$/, 'To His Highness Oliver, Lord Protector').replace(/^Epistle dedicatory$/i, 'Epistle Dedicatory, to the Heads of the Colleges and Halls in Oxford').replace(/^A preface to the Reader$/i, 'A Preface to the Reader');
      }
      b.chapters = chunkLong(b.chapters);
    },
    volumes: [
      { title: 'The Doctrine of the Saints’ Perseverance, Volume 1', from: null,
        description: 'Owen’s great reply to John Goodwin’s Redemption Redeemed, proving that true believers shall persevere to the end. Volume 1: the epistle dedicatory and the long preface to the reader, the state of the controversy, and the arguments from the immutability of God’s nature and purposes, the covenant of grace and the promises (Chapters I–VI). ' + GOOLD },
      { title: 'The Doctrine of the Saints’ Perseverance, Volume 2', from: /^Chapter VII\b/,
        description: 'Owen on the saints’ perseverance. Volume 2: the arguments from the mediation of Christ, the indwelling of the Spirit and the intercession of Christ, the improvement of the doctrine, and the answer to the arguments and objections brought against it (Chapters VII–XII). ' + GOOLD },
      { title: 'The Doctrine of the Saints’ Perseverance, Volume 3', from: /^Chapter XIII\b/,
        description: 'Owen on the saints’ perseverance. Volume 3: the assertors and adversaries of the doctrine compared, the arguments drawn against it from the exhortations of the gospel and the sins of believers, its bearing on the consolation of the saints, and a review of the texts brought to prove their apostasy (Chapters XIII–XVII). ' + GOOLD },
    ],
  },
  {
    part: 'b', id: 'owen-trinity', kind: 'ccel', work: 'owen/trinity', title: 'A Brief Declaration and Vindication of the Doctrine of the Trinity', author: 'John Owen', year: 1669, category: 'puritan',
    description: 'Owen’s short defence, written “for the use of ordinary Christians,” of the doctrine of the Trinity as revealed in Scripture, with the person of Christ and the satisfaction of Christ, and an appendix answering the Socinian objections. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => { dropBookTitleHead(b); for (const c of b.chapters) c.title = c.title.replace(/^The Preface$/, 'The Preface'); },
  },
  {
    part: 'b', id: 'owen-display-of-arminianism', kind: 'ccel', work: 'owen/display', title: 'A Display of Arminianism', author: 'John Owen', year: 1643, category: 'puritan',
    description: 'Owen’s first book, “a discovery of the old Pelagian idol, free-will, with the new goddess, contingency”: how the Arminian doctrines of the decrees, foreknowledge and providence of God, predestination, original sin, the death of Christ, grace and free-will depart from the received doctrine of the Reformed churches. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP + '|^specimen$'],
    fix: (b) => {
      dropBookTitleHead(b);
      owenTitles(b, { argFirst: true });
      for (const c of b.chapters) {
        c.title = capTitle(c.title).replace(/^To the right honourable the lords and gentlemen of the committee for religion$/i, 'To the Lords and Gentlemen of the Committee for Religion').replace(/^To the Christian Reader$/i, 'To the Christian Reader');
        if (c.blocks[0]?.t === 'q' && normKey(c.blocks[0].text) === normKey(c.title.replace(/^Chapter [IVXL]+\.\s*/, ''))) c.blocks.shift();
      }
    },
  },
  {
    part: 'b', id: 'owen-divine-justice', kind: 'ccel', work: 'owen/justice', title: 'A Dissertation on Divine Justice', author: 'John Owen', year: 1653, category: 'puritan',
    description: 'Owen’s Diatriba de Justitia Divina, in the English translation printed in Goold’s edition: that punitive or vindicatory justice is essential to God, so that sin could not be forgiven without satisfaction, argued from Scripture, conscience and providence against the Socinians, and in friendly dispute with Twisse, Rutherford and others. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => {
      dropBookTitleHead(b);
      owenTitles(b, { argFirst: true });
      for (const c of b.chapters) c.title = capTitle(c.title).replace(/^To his illustrious highness Lord Oliver Cromwell$/i, 'To His Illustrious Highness Lord Oliver Cromwell').replace(/^The preface to the Reader$/i, 'The Preface to the Reader');
    },
  },
  {
    part: 'b', id: 'owen-duty-of-pastors-and-people', kind: 'ccel', work: 'owen/pastorspeople', title: 'The Duty of Pastors and People Distinguished', author: 'John Owen', year: 1644, category: 'puritan',
    description: 'Owen’s early treatise on the bounds of the ministry and of the people in the worship of God: the administration of holy things among the patriarchs and the Jews, the priesthood of all believers, extraordinary callings, and the liberty and duty of gifted Christians who are not called to office. ' + GOOLD,
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => {
      dropBookTitleHead(b);
      owenTitles(b, { argFirst: true });
      for (const c of b.chapters) {
        c.title = capTitle(c.title).replace(/^To the truly noble.*$/i, 'To Sir Edward Scot, of Scot’s Hall in Kent');
        if (c.blocks[0]?.t === 'q' && normKey(c.blocks[0].text) === normKey(c.title.replace(/^Chapter [IVXL]+\.\s*/, ''))) c.blocks.shift();
      }
    },
  },
  {
    part: 'b', id: 'owen-eshcol', kind: 'ccel', work: 'owen/eshcol', title: 'Eshcol: A Cluster of the Fruit of Canaan', author: 'John Owen', year: 1648, category: 'puritan',
    description: 'Owen’s little book of rules for church fellowship, “brought to the borders, for the encouragement of the saints travelling thitherward”: the duties of members toward their pastor, and fifteen rules of mutual duty among those who walk together in a church, each opened from Scripture. ' + GOOLD,
    flags: ['--level', '3', '--skip', OWEN_SKIP],
    fix: (b) => {
      dropBookTitleHead(b);
      // two sets of rules, each numbered from I: toward the pastor, then of mutual duty
      let part = 'Toward the Pastor', prev = 0;
      for (const c of b.chapters) {
        const rule = c.title.match(/^Rule ([IVX]+)\.\s*(.*)$/i);
        if (!rule) { c.title = capTitle(c.title); continue; }
        const k = fromRoman(rule[1]);
        if (k <= prev) part = 'Mutual Duties';
        prev = k;
        // the heading of each set of rules opens its first rule
        if (typeof c.blocks[0] === 'string' && /^Rules (of walking|to be observed)/.test(c.blocks[0])) c.blocks[0] = { t: 'h', text: c.blocks[0].replace(/rememberance/, 'remembrance').replace(/[.]$/, '') };
        const h = c.blocks.findIndex((x, i) => i < 3 && new RegExp(`^Rule ${rule[1]}\\.`, 'i').test(tx(x)));
        if (h >= 0) c.blocks[h] = { t: 'q', text: tx(c.blocks[h]).replace(/^Rule [ivx]+\./i, `Rule ${rule[1].toUpperCase()}.`) };
        c.title = `${part}, Rule ${rule[1].toUpperCase()}. ${shorten(rule[2], 90)}`;
      }
    },
  },
  {
    part: 'b', id: 'owen-worship-of-god', kind: 'ccel', work: 'owen/worship', title: 'A Brief Instruction in the Worship of God', author: 'John Owen', year: 1667, category: 'puritan',
    description: 'Owen’s “Independents’ catechism”: fifty-three questions and answers, each with its Scripture proofs and an explication, on the worship God has appointed in the gospel, the nature of a gospel church, its officers, discipline and communion. ' + GOOLD,
    flags: ['--level', '3', '--skip', OWEN_SKIP, '--min-chars', '0'],
    prep: (xml) => xml.replace(/<sup>([a-z])<\/sup>/g, (m, l) => SUPERSCRIPT[l] || `(${l})`),
    fix: (b) => {
      dropBookTitleHead(b);
      for (const c of b.chapters) {
        const m = c.title.match(/^Question (\d+)\s*—\s*(.*)$/);
        if (!m) continue;
        c.title = `Question ${m[1]}. ${shorten(m[2], 100)}`;
        const f = c.blocks[0];
        if (f && /^Question \d+\s*—/.test(tx(f))) c.blocks[0] = { t: 'h', text: tx(f).replace(/^Question (\d+)\s*—\s*/, 'Question $1. ') };
      }
    },
  },
  {
    part: 'b', id: 'owen-gospel-church', kind: 'ccel', work: 'owen/evangelicalchurches', title: 'The True Nature of a Gospel Church and Its Government', author: 'John Owen', year: 1689, category: 'puritan',
    description: 'Owen’s last word on church order, published after his death: the members, form and polity of a particular church, its officers — pastors, teachers, ruling elders and deacons — and their duties, excommunication, and the communion of churches. ' + GOOLD,
    flags: ['--only', 'iii', '--skip', OWEN_SKIP],
    fix: (b) => {
      dropBookTitleHead(b);
      owenTitles(b, { argFirst: true });
      for (const c of b.chapters) {
        c.title = capTitle(c.title).replace(/^The preface to the Reader$/i, 'The Preface to the Reader');
        if (c.blocks[0]?.t === 'q' && normKey(c.blocks[0].text) === normKey(c.title.replace(/^Chapter [IVXL]+\.\s*/, ''))) c.blocks.shift();
      }
      b.chapters = chunkLong(b.chapters);
    },
  },
);

// ── Owen's sermons (Goold vols. VIII–IX): the sermons only; title pages, dedications, Goold's
// notes and the tracts printed with some of the sermons are left out.
const SERMON_IDS = {
  lifetime: ['ii.i.v', 'ii.ii.v', 'ii.iii.v', 'ii.iv.v', 'ii.v.v', 'ii.vi.iv', 'ii.vii.v', 'ii.viii.iv', 'ii.ix.iii', 'ii.x.v', 'ii.xi.v', 'ii.xii.iv', 'ii.xiii.iii', 'ii.xiv.ii', 'ii.xv.ii', 'ii.xvi.iv'],
};
function sermonFix(label) {
  return (b) => {
    for (const c of b.chapters) {
      // the full title of a sermon published in Owen's lifetime is its first heading
      if (c.blocks[0]?.t === 'h' && /^Sermon [IVXL]+\./.test(c.blocks[0].text)) {
        const ref = (c.title.match(/((?:[12] )?[A-Z][a-z]+ [ivxlc]+\.?[\s\d,–-]*)\.?$/) || [, ''])[1].trim();
        c.title = `${c.blocks.shift().text.replace(/[\s.]+$/, '')}${ref ? ` (${ref.replace(/[.,]$/, '')})` : ''}`;
      }
      // a date or a question set above the text goes below it
      const notes = [];
      while (typeof c.blocks[0] === 'string' && /^(Preached\b|\[|Question:)/.test(c.blocks[0]) && c.blocks[0].length < 250 && notes.length < 2) notes.push(c.blocks.shift());
      if (c.blocks[0]?.t === 'q' && /^[A-Z][^“”]*”/.test(c.blocks[0].text)) c.blocks[0].text = '“' + c.blocks[0].text; // the opening quotation mark lost
      if (!sigFromQuote(c)) {
        const f = c.blocks[0];
        if (f?.t === 'q' && f.text.length < 1500) c.blocks[0] = { t: 'sig', text: f.text };
      }
      if (notes.length) c.blocks.splice(c.blocks[0]?.t === 'sig' ? 1 : 0, 0, ...notes);
      if (c.blocks[0]?.t !== 'sig' && !/\(\d of \d\)$/.test(c.title)) {
        // the text quoted after a few words of introduction
        const k = c.blocks.findIndex((x, i) => i < 4 && x.t === 'q' && /^“[^“]+”\.?$/.test(x.text) && x.text.length < 600);
        const ref = (c.title.match(/\(([^()]+)\)$/) || [])[1];
        if (k >= 0 && ref) c.blocks.unshift({ t: 'sig', text: `${c.blocks.splice(k, 1)[0].text.replace(/\.$/, '')} — ${ref}` });
      }
      c.title = c.title.replace(/\.\s+((?:[12] )?[A-Z][a-z]+ [ivxlc]+\.?[\s\d,–-]*)\.?$/, ' ($1)').replace(/\(\s*/g, '(').replace(/\s+\)/g, ')').replace(/\.\)$/, ')');
      c.title = c.title.replace(/Habukkuk/, 'Habakkuk').replace(/\bpoper\b/, 'popery').replace(/Psalm xiv 6/, 'Psalm xiv. 6').replace(/Psalm xlviii 12/, 'Psalm xlviii. 12');
      if (label) c.title = c.title.replace(/^Sermon ([IVXL]+)\./, `Sermon $1 (${label}).`);
    }
    // a sermon that carries on the text of the one before it: repeat that text
    for (let i = 1; i < b.chapters.length; i++) {
      const c = b.chapters[i], p = b.chapters[i - 1];
      const ref = (t) => (t.match(/\(([^()]+)\)$/) || [])[1];
      if (c.blocks[0]?.t !== 'sig' && p.blocks[0]?.t === 'sig' && ref(c.title) && ref(c.title) === ref(p.title)) c.blocks.unshift({ ...p.blocks[0] });
    }
    b.chapters = chunkLong(b.chapters, 100000);
  };
}
BOOKS.push(
  {
    part: 'b', id: 'owen-sermons-1', kind: 'ccel', work: 'owen/sermons', title: 'Sermons, Volume 1: Sermons on Public Occasions, 1646–1652', author: 'John Owen', year: 1646, category: 'sermons',
    description: 'The first nine sermons Owen published in his lifetime, most of them preached before Parliament in the years of the civil war and the Commonwealth, on God’s free mercy in sending the gospel, the deliverance of Essex, righteous zeal, the steadfastness of the promises, the shaking of heaven and earth, the beauty of Zion, and Christ’s kingdom. Without the dedications and the tracts printed with them. ' + GOOLD,
    flags: ['--only', SERMON_IDS.lifetime.slice(0, 9).join(','), '--min-chars', '0'],
    fix: sermonFix(null),
  },
  {
    part: 'b', id: 'owen-sermons-2', kind: 'ccel', work: 'owen/sermons', title: 'Sermons, Volume 2: Sermons on Public Occasions, 1652–1680', author: 'John Owen', year: 1652, category: 'sermons',
    description: 'Seven more of the sermons Owen published in his lifetime: God’s work in founding Zion, God’s presence the spring of a people’s prosperity, the glory of nations professing the gospel, how to bear reproofs, why we believe the Scripture to be the word of God, the chamber of imagery in the church of Rome, and a humble testimony to the goodness and severity of God. Without the dedications. ' + GOOLD,
    flags: ['--only', SERMON_IDS.lifetime.slice(9).join(','), '--min-chars', '0'],
    fix: sermonFix(null),
  },
  {
    part: 'b', id: 'owen-sermons-3', kind: 'ccel', work: 'owen/sermons', title: 'Sermons, Volume 3: Posthumous Sermons of 1690 and 1721', author: 'John Owen', year: 1721, category: 'sermons',
    description: 'Sermons published after Owen’s death: “Seasonable Words for English Protestants” (1690), and the thirty sermons of 1721 — on the strength of faith, gospel worship, walking humbly with God, providential changes, spiritual barrenness, the power of the gospel, God the saint’s rock, Christ’s pastoral care, perilous times, dying daily and more. ' + GOOLD,
    flags: ['--only', 'iii.iv,' + Array.from({ length: 30 }, (_, i) => `iv.${toRoman(i + 4).toLowerCase()}`).join(','), '--min-chars', '0'],
    fix: (b) => {
      sermonFix(null)(b);
      for (const c of b.chapters) c.title = c.title.replace(/^Sermon\. Seasonable words for English protestants/, 'Seasonable Words for English Protestants');
    },
  },
  {
    part: 'b', id: 'owen-sermons-4', kind: 'ccel', work: 'owen/sermons', title: 'Sermons, Volume 4: Posthumous Sermons of 1756 and 1854', author: 'John Owen', year: 1756, category: 'sermons',
    description: 'Two later collections of Owen’s sermons: thirteen published in 1756 — on the everlasting covenant, the ministry as Christ’s gift, the duty of a pastor, the excellency of Christ and the use of faith in evil times — and thirteen first printed by Goold in 1854 from Owen’s manuscripts, including Enoch’s walk with God and the humiliation of Christ. ' + GOOLD,
    flags: ['--only', Array.from({ length: 13 }, (_, i) => `v.${toRoman(i + 4).toLowerCase()}`).join(',') + ',' + Array.from({ length: 13 }, (_, i) => `vi.${toRoman(i + 4).toLowerCase()}`).join(','), '--min-chars', '0'],
    fix: (b) => {
      const n = b.chapters.length;
      sermonFix(null)(b);
      // the two series are numbered from I each: name them by year
      let year = '1756', prev = 0;
      for (const c of b.chapters) {
        const m = c.title.match(/^Sermon ([IVXL]+)\./);
        if (!m) continue;
        const k = fromRoman(m[1]);
        if (k <= prev) year = '1854';
        prev = k;
        c.title = c.title.replace(/^Sermon ([IVXL]+)\./, `Sermon $1 (${year}).`);
      }
      if (n !== 26) console.warn(`  ! owen-sermons-4: ${n} sermons`);
    },
  },
);

// ════════════════════════════ run ════════════════════════════
function runCcelBooks() {
  for (const bk of BOOKS) {
    if (!PARTS.includes(bk.part)) continue;
    const ids = bk.volumes ? bk.volumes.map((_, i) => `${bk.id}-${i + 1}`) : [bk.id];
    if (ONLY && !ONLY.includes(bk.id) && !ids.some((id) => ONLY.includes(id))) continue;
    console.log(`\n▶ ${bk.id}`);
    const chapters = convertCcel(bk.id, bk.work, bk.flags, bk.prep);
    const book = {
      id: bk.id, title: bk.title, author: bk.author, year: bk.year, category: bk.category, description: bk.description,
      source: bk.source || `https://www.ccel.org/ccel/${bk.work}.html`, chapters,
    };
    if (bk.fix) bk.fix(book);
    if (bk.volumes) writeVolumes(book, bk.volumes);
    else writeBook(book);
  }
}

runCcelBooks();
// (Parts A and C follow.)
console.log('\n' + summary.map((s) => `${s.id}: ${s.chapters} chapters, ${s.kb.toFixed(0)} KB, ${s.words} words${s.note ? ' — ' + s.note : ''}`).join('\n'));
