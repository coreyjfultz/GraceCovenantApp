#!/usr/bin/env node
/**
 * build-library-owen-hebrews.mjs — John Owen's Exposition of the Epistle to the Hebrews (from
 * archive.org scans of W. H. Goold's edition), more of Owen's works from CCEL, and the Canons of
 * Dort with the Rejection of Errors.
 *
 *   node scripts/content/build-library-owen-hebrews.mjs <rawDir> [--only id,id] [--part a,b,c] [--out-dir dir]
 *
 *   <rawDir>    where the downloads are kept (ccel/, ia/, xml/, meta/, reocr/, tessdata/). Missing
 *               files are downloaded. Everything there is treated as data only; work files go to
 *               <rawDir>/work.
 *   --only      build only these ids (a book in volumes by its base id or any volume id;
 *               owen-hebrews-N-1 builds both parts of Hebrews volume N)
 *   --part      build only these parts: a (Hebrews), b (CCEL Owen), c (Canons of Dort)
 *   --out-dir   write the .book files here instead of content/library
 *   (for checking: --dump-layout <iaId>[:p0-p1[:reocr]] and DUMP_GOOLD=<iaId>[:p0-p1] write the
 *   page layout / paragraphs of a scan to <rawDir>/work; NO_OCR=1 never runs Tesseract)
 *
 * Part A needs `tesseract` (eng; the grc and heb models are fetched) when a volume's page images
 * have not been read yet: about 5,000 pages in all, several hours on four cores.
 *
 * Part B — CCEL (Goold's edition of Owen's Works, 1850–53). ThML is converted with
 * ccel-to-library.mjs as build-library-ccel-gutenberg-2.mjs does for the other Owen books:
 * Goold's prefatory notes, analyses and editorial notes are dropped, CCEL's descriptions,
 * indexes and footnotes are never converted; Owen's own front matter is kept.
 *
 * Part C — The Canons of Dort with the Rejection of Errors, in Thomas Scott's translation
 * (Philadelphia, 1841; see buildDort below for the source and its cross-check).
 *
 * Part A — Owen on Hebrews, in Goold's numbering of the seven Hebrews volumes (see the comment
 * above the Hebrews section): vol. 1 and 2 the Exercitations, 3 Heb. 1:1–3:6, 4 Heb. 3:7–5:14,
 * 6 Heb. 8–10 (Goold), 5 Heb. 6–7 and 7 Heb. 11–13 (the 1840 London edition: Goold's volumes
 * are not on archive.org). For vol. 5 only one scan of the 1840 volume exists: it is checked
 * against archive.org's own reading of that scan. A volume of more than 230,000 words is built in two parts,
 * owen-hebrews-N-1 and -2, divided at a chapter of Hebrews where one falls near the middle.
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
const DUMP = takeOpt('--dump-layout'); // (for checking) write the page-layout text of one archive.org item to <rawDir>/work and stop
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
    if (!argument && argFirst && typeof first === 'string' && first.length < 3000 && /\s—\s/.test(first) && c.blocks.length > 1) { argument = first; c.blocks.shift(); }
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

// ════════════════════════════ scans: shared OCR helpers ════════════════════════════
// (copied from build-library-scans-2.mjs: the page layout of an archive.org _djvu.xml, and the
// vocabulary of the library's transcribed books)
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

// ═════════════════════════════ page layout (archive.org _djvu.xml) ═════════════════════════════
// The plain OCR text (_djvu.txt) loses the page: footnotes in small type run into the text,
// and paragraphs split by a page break cannot be told from new ones. The _djvu.xml has every
// word with its position, so the text can be rebuilt page by page: running heads and page
// numbers dropped, footnotes (a run of small-type lines at the foot of a page) set apart and
// placed after the paragraph they belong to, small-type extracts inside the text marked as
// quotations, and paragraphs found by their indented first line.
const xmlSrc = (id) => rawPath(`xml/${id}.xml`, `https://archive.org/download/${id}/${id}_djvu.xml`);
const decXml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
/** Pages of lines: { text, l, r, t, b, h (median word height), n (words) } */
function xmlPages(id) {
  const xml = readFileSync(xmlSrc(id), 'utf8');
  return xml.split('<OBJECT ').slice(1).map((pg, pageNo) => {
    const lines = [];
    for (const ln of pg.split('<LINE').slice(1)) {
      const ws = [...ln.matchAll(/<WORD coords="(-?\d+),(-?\d+),(-?\d+),(-?\d+)[^"]*"[^>]*>([^<]*)<\/WORD>/g)].map((m) => ({ l: +m[1], b: +m[2], r: +m[3], t: +m[4], w: decXml(m[5]) })).filter((w) => w.w.trim());
      if (!ws.length) continue;
      lines.push({ text: ws.map((w) => w.w).join(' '), words: ws, l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), t: Math.min(...ws.map((w) => w.t)), b: Math.max(...ws.map((w) => w.b)), h: median(ws.map((w) => w.b - w.t)), n: ws.length, page: pageNo });
    }
    // lines without a position (coords 0) stay where the OCR put them
    for (const [i, x] of lines.entries()) if (x.t <= 0 && x.l <= 0) { x.noPos = true; x.t = i > 0 ? lines[i - 1].t + 1 : 0; x.l = i > 0 ? lines[i - 1].l : 0; x.r = i > 0 ? lines[i - 1].r : 0; x.h = i > 0 ? lines[i - 1].h : x.h; }
    lines.sort((a, c) => (Math.abs(a.t - c.t) < Math.min(a.h, c.h) * 0.5 ? a.l - c.l : a.t - c.t));
    // words of one printed line split into two OCR lines (side by side): join them
    const out = [];
    for (const x of lines) { const p = out[out.length - 1]; if (p && Math.abs(p.t - x.t) < Math.min(p.h, x.h) * 0.5 && x.l > p.r) { p.text += ' ' + x.text; p.words = [...p.words, ...x.words]; p.r = x.r; p.b = Math.max(p.b, x.b); p.n += x.n; } else out.push({ ...x }); }
    return out;
  });
}
const NOTE_MARK = /^\s*(?:[*†‡§¶|]|\(\d{1,2}\)|\d{1,2}\b|[a-z/]\s)/;
/**
 * Rebuild the text of an archive.org scan from its page layout. Options:
 *   noteMark  regex for the start of a footnote (default NOTE_MARK)
 *   small     a line is in small type below this share of the body text height (default 0.86)
 *   pages     [first, last] page indexes to use
 * Returns text in the form text-to-library.mjs reads (paragraphs separated by blank lines),
 * with "⟦q⟧" before a small-type extract and "⟦n⟧" before each footnote paragraph.
 */
function layoutText(id, opts = {}) {
  const pages = opts.pageData || xmlPages(id); // (pageData added here: pages read again with tesseract)
  const [p0, p1] = opts.pages || [0, pages.length - 1];
  const all = pages.slice(p0, p1 + 1).flat().filter((x) => x.n >= 5);
  const H = median(all.map((x) => x.h)); // body type height
  const smallH = H * (opts.small || 0.86);
  // line pitch of the body type, and of each line (distance to the nearest line above or below)
  const pitchOf = (lines, i) => Math.min(i > 0 ? lines[i].t - lines[i - 1].t : 1e9, i + 1 < lines.length ? lines[i + 1].t - lines[i].t : 1e9);
  const P = median(pages.slice(p0, p1 + 1).flatMap((ls) => ls.map((x, i) => (x.n >= 5 && x.h >= smallH ? pitchOf(ls, i) : 0)).filter((d) => d > H && d < H * 4)));
  const isSmall = (lines, i) => {
    const x = lines[i];
    const gaps = [];
    for (let j = Math.max(1, i - 2); j <= Math.min(lines.length - 1, i + 2); j++) { const d = lines[j].t - lines[j - 1].t; if (d > H * 0.5 && d < H * 3) gaps.push(d); }
    if (!gaps.length) return x.h < smallH;
    const sp = median(gaps);
    return sp < P * 0.72 || (x.h < smallH && Math.min(sp, pitchOf(lines, i)) < P * 0.9) || (sp < P * 0.82 && x.h < H * 0.97);
  };
  const markRe = opts.noteMark || NOTE_MARK;
  const paras = []; // { kind: 'p'|'h'|'q'|'n', lines: [] }
  let cur = null; // the open body paragraph
  let pending = []; // notes waiting for the end of the current paragraph
  let openNote = null; // a note that runs on to the next page
  let lastNote = null;
  let prevPageLines = [], pageLines0 = [];
  const close = () => {
    if (cur) {
      // a paragraph mostly in small type is an extract
      if (cur.kind === 'p' && cur.small.filter(Boolean).length / cur.small.length > 0.6) { cur.kind = 'q'; stats.quotes++; }
      paras.push(cur); cur = null;
    } if (pending.length) { paras.push(...pending); pending = []; } };
  const stats = { notes: 0, quotes: 0, heads: 0 };
  if (opts.lineFix) for (const ls of pages) for (const x of ls) x.text = opts.lineFix(x.text);
  for (let p = p0; p <= p1; p++) {
    let lines = pages[p].filter((x) => x.text.trim());
    prevPageLines = pageLines0;
    const pageLines = []; // body lines of this page: { para, idx }
    pageLines0 = pageLines;
    if (!lines.length) continue;
    const wide = lines.filter((x) => x.n >= 4);
    if (!wide.length) { continue; }
    // the text column: the second-outermost line ends (verse or a short page must not narrow it)
    const ls = wide.map((x) => x.l).sort((a, b) => a - b), rs = wide.map((x) => x.r).sort((a, b) => b - a);
    const L = ls[Math.min(1, ls.length - 1)], R = rs[Math.min(1, rs.length - 1)];
    // specks and marks in the margins: words outside the text column
    lines = lines.map((x) => {
      if (x.noPos) return x;
      const ws = x.words.filter((w) => w.l > L - H * 1.5 && w.r < R + H * 1.5);
      if (ws.length === x.words.length) return x;
      if (!ws.length) return null;
      return { ...x, words: ws, text: ws.map((w) => w.w).join(' '), l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), n: ws.length };
    }).filter(Boolean);
    if (!lines.length) continue;
    // running head: the first line, if it is short and carries a page number or recurs (left to dropRunningHeads otherwise)
    const head = lines[0];
    const headNorms = (opts.heads || []).map(normHead);
    const core = normHead(head.text.replace(/^\S{1,4}\s+|\s+\S{1,4}$/g, ''));
    if (headNorms.length && core.length >= 5 && lines.length > 3 && (/[a-z]{2}/.test(head.text) || /\d/.test(head.text) || opts.capsHeads) && headNorms.some((h) => Math.abs(h.length - core.length) <= 4 && editDistance(h, core) <= Math.max(2, Math.floor(h.length / 5)))) lines = lines.slice(1);
    else if (head && (head.r - head.l) < (R - L) * 0.85 && /^\W{0,3}[\dIVXLCivxlc]{1,5}\b|\b[\dIVXLCivxlc]{1,5}\W{0,3}$|^\W*\d+\W*$/.test(head.text.trim()) && !/\b(CHAP|PART|LETTER|SECT|BOOK|SERMON|LECT|PSALM|PSA|VOL)|CHA\s?PTER|PTER\b/i.test(head.text) && lines.length > 3) lines = lines.slice(1);
    // signature marks and specks at the foot
    while (lines.length && lines[lines.length - 1].text.replace(/\s/g, '').length <= 6 && !/[a-z]{3}/.test(lines[lines.length - 1].text)) lines.pop();
    // a scrap of a few words well below the text (a library stamp, show-through)
    while (lines.length > 3) { const z = lines[lines.length - 1], y = lines[lines.length - 2]; if (z.n <= 4 && z.r - z.l < (R - L) * 0.4 && z.t - y.t > H * 3.5) lines.pop(); else break; }
    lines = lines.filter((x) => !(x.text.replace(/[^A-Za-z]/g, '').length === 0 && x.text.trim().length <= 3));
    if (!lines.length) continue;
    // footnotes: the trailing run of small-type lines (unless the small type runs on at the top
    // of the next page: then it is an extract)
    const small0 = lines.map((x, i) => isSmall(lines, i));
    // a single line misjudged among small-type lines is small type too
    const small = small0.map((v, i) => v || (i > 0 && small0[i - 1] && (i + 1 >= lines.length || small0[i + 1]) && lines[i].h < H * 1.05));
    let k = lines.length;
    while (k > 0 && small[k - 1]) k--;
    // the footnotes begin below a wider space: lines between it and the small type are notes too
    if (k < lines.length) {
      for (let j = Math.max(1, k - 4); j < k; j++) {
        if (lines[j].t - lines[j - 1].t > P * 1.4 && lines[j].h < H * 1.02 && small.slice(j).filter(Boolean).length >= (lines.length - j) * 0.6) { k = j; break; }
      }
    }
    let notes = lines.slice(k);
    const next = pages[p + 1]?.filter((x) => x.text.trim()) || [];
    const nextTopSmall = next.length > 2 && isSmall(next, 1) && isSmall(next, 2);
    const runsOn = openNote || lastNote && notes.length && /^\W{0,2}[a-z]/.test(notes[0].text) && lastNote.page === p - 1;
    if (notes.length && (opts.noNotes || k === 0 && !runsOn || notes.every((x) => x.n < 4) || nextTopSmall && !markRe.test(notes[0].text) && !runsOn)) notes = [];
    const body = lines.slice(0, lines.length - notes.length);
    if (process.env.DEBUG_PAGE && +process.env.DEBUG_PAGE === p) lines.forEach((x, i) => console.log(`    ${small[i] ? 'S' : ' '} ${i >= body.length ? 'N' : ' '} h${x.h} t${x.t} ${x.text.slice(0, 60)}`));
    const indent = (x) => x.l - L;
    let pitch = median(body.slice(1).map((x, i) => x.t - body[i].t).filter((d) => d > 0)) || H * 2;
    // lines of verse: indented and ending well short of the margin, two or more together
    const verseLike = body.map((x) => indent(x) > H * 1.2 && R - x.r > H * 3 && x.n >= 2 && !/^[^a-z]*$/.test(x.text));
    const verse = verseLike.map((v, i) => v && (verseLike[i - 1] || verseLike[i + 1]) && opts.verse !== false);
    for (let i = 1; i < body.length; i++) if (!verse[i] && verse[i - 1] && indent(body[i]) > H * 1.2 && R - body[i].r > H && /[a-z]/.test(body[i].text) && !(R - body[i].r > 2 * H && Math.abs(indent(body[i]) - (R - body[i].r)) < 2 * H) && opts.verse !== false) verse[i] = true;
    // a paragraph set with a hanging indent (first line out, the rest in): the second line is not a new paragraph
    const hanging = (i) => i > 0 && cur && cur.lines.length === 1 && indent(body[i - 1]) < H * 0.4 && R - body[i - 1].r < H * 1.5 && Math.abs(indent(body[i]) - indent(body[i + 1] || body[i])) < H * 0.4;
    for (const [i, x] of body.entries()) {
      if (verse[i]) { close(); const v = { kind: 'v', lines: [x.text] }; paras.push(v); pageLines.push({ para: v, idx: 0 }); stats.verse = (stats.verse || 0) + 1; continue; }
      const small = isSmall(body, i) && x.n >= 3;
      const centred = indent(x) > 2 * H && R - x.r > 2 * H && Math.abs(indent(x) - (R - x.r)) < 4 * H;
      const isHead = centred && (x.text.length < 70 || /^[^a-z]*$/.test(x.text));
      const gap = i > 0 ? x.t - body[i - 1].t : 0;
      const kind = isHead ? 'h' : 'p';
      const curKind = cur && (cur.kind === 'h' ? 'h' : 'p');
      // small type continuing across a page break joins the paragraph above it only if it was small too
      const smallTurn = cur && cur.kind !== 'h' && i === 0 && cur.small.length && (cur.small.filter(Boolean).length / cur.small.length > 0.5) !== small;
      // the first line of a page carries on the paragraph above when that ended in a broken word or this begins in lower case
      const carries = !process.env.NOCARRY && cur && cur.kind === 'p' && kind === 'p' && cur.lines.length && (/[a-z][-¬]\s*$/.test(cur.lines[cur.lines.length - 1]) && /^\W{0,2}[a-z]/.test(x.text) || i === 0 && /^\W{0,2}[a-z]/.test(x.text));
      const starts = !carries && (kind !== curKind || smallTurn) || kind === 'h' && gap > pitch * 1.6 || !carries && kind !== 'h' && (indent(x) - (i > 0 && !verse[i - 1] ? Math.max(0, indent(body[i - 1])) : 0) > H * 0.7 && indent(x) < H * 6) && !hanging(i) || i > 0 && gap > pitch * 1.7 && kind !== 'h';
      if (!cur || starts) { close(); cur = { kind, lines: [], small: [] }; if (kind === 'h') stats.heads++; }
      cur.lines.push(x.text);
      pageLines.push({ para: cur, idx: cur.lines.length - 1 });
      cur.small.push(small);
      // a short last line ends a paragraph (not a heading)
      if (kind !== 'h' && R - x.r > H * 4 && /[.!?:;”’"')]\s*$/.test(x.text)) close();
    }
    // notes of this page
    const NL = notes.length ? Math.min(...notes.map((x) => x.l)) : 0;
    const pendingBefore = pending.length;
    for (const [i, x] of notes.entries()) {
      const isStart = markRe.test(x.text) && (i === 0 || x.l - NL > H * 0.3 || /[.!?:;”’"')]\s*$/.test(notes[i - 1].text));
      if (i === 0 && !isStart && !openNote && lastNote && lastNote.page === p - 1 && /^\W{0,2}[a-z]/.test(x.text)) openNote = lastNote; // a note running on from the page before
      if (i === 0 && openNote && !isStart) { openNote.lines.push(x.text); openNote.page = p; lastNote = openNote; continue; }
      if (isStart || !openNote) { openNote = { kind: 'n', lines: [] }; pending.push(openNote); stats.notes++; }
      else if (x.l - NL > H * 0.6 && i > 0 && /[.!?:”’"]\s*$/.test(notes[i - 1].text)) { openNote = { kind: 'n', lines: [], cont: true }; pending.push(openNote); }
      openNote.lines.push(x.text);
      openNote.page = p;
      lastNote = openNote;
    }
    // notes placed after the paragraph that carries their mark ("covenant of works, d")
    if (opts.anchorNotes) {
      const fresh = pending.slice(pendingBefore).filter((n) => n.lines.length);
      let from = 0, target = null;
      for (const n of fresh) {
        if (n.cont) { if (target) { n.anchored = true; target.after.push(n); } continue; }
        target = null;
        const mk = /^\s*(?:([a-z]|\d{1,2}|[*†‡§])\s|(\/))/.exec(n.lines[0])?.slice(1).find(Boolean);
        if (!mk) continue;
        const alts = mk === 'f' || mk === '/' ? ['f', '/'] : mk === 'l' ? ['l', '1', 'I'] : [mk];
        const esc = alts.map((a) => a.replace(/[*/]/g, (c) => '\\' + c)).join('|');
        const weak = /^[aio]$/.test(mk); // also words: only where a word cannot be
        const re = new RegExp(`(^|[\\s,.;:!?)"”’'])(${esc})(?=${weak ? '[,.;:!?)"”’]|\\s*$|\\s+[A-Z]' : '[\\s,.;:!?)"”’]|$'})`);
        // the mark is on this page, or now and then near the foot of the page before
        const search = [...pageLines.slice(from), ...(from === 0 && !weak ? prevPageLines.slice(-30) : [])];
        for (let k = 0; k < search.length; k++) {
          const pl = search[k];
          const line = pl.para.lines[pl.idx];
          const m = re.exec(line);
          if (!m) continue;
          // not a numeral in a Scripture reference ("Gen. i. 27")
          if (/[A-Z][a-z]{1,6}\.\s*$/.test(line.slice(0, m.index + m[1].length)) || /^\.\s*\d/.test(line.slice(m.index + m[0].length))) continue;
          pl.para.lines[pl.idx] = line.slice(0, m.index) + m[1] + line.slice(m.index + m[0].length).replace(/^\s+(?=[,.;:!?)])/, '');
          n.anchored = true; (pl.para.after ||= []).push(n); target = pl.para; stats.anchored = (stats.anchored || 0) + 1;
          if (k + from < pageLines.length) from = k + from;
          break;
        }
      }
      pending = pending.filter((n) => !n.anchored);
    }
    if (openNote && /[.!?”’"]\s*$/.test(openNote.lines[openNote.lines.length - 1] || '.')) openNote = null;
    if (!notes.length) openNote = null;
    if (!cur && pending.length) close();
  }
  close();
  if (opts.log !== false) console.log(`  layout: ${p1 - p0 + 1} pages, body height ${H}, ${stats.notes} footnotes, ${stats.quotes} small-type extracts, ${stats.heads} heading lines`);
  if (stats.verse) console.log(`  layout: ${stats.verse} lines of verse`);
  if (stats.anchored) console.log(`  layout: ${stats.anchored} footnotes placed by their marks`);
  const ser = (x) => (x.kind === 'q' ? '⟦q⟧' : x.kind === 'n' ? '⟦n⟧' : x.kind === 'v' ? '⟦v⟧' : '') + x.lines.join('\n');
  return paras.flatMap((x) => [x, ...(x.after || [])]).filter((x) => x.lines.length).map(ser).join('\n\n');
}


const iaSrc = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);
let MODERN = null;
/** Word counts from transcribed (non-OCR) books in the library and the KJV. */
function modernVocab() {
  if (MODERN) return MODERN;
  MODERN = new Map();
  const add = (s) => { for (const w of s.toLowerCase().match(/[a-z]+/g) || []) MODERN.set(w, (MODERN.get(w) || 0) + 1); };
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || /^owen-hebrews|^canons-of-dort/.test(f)) continue;
    try {
      const b = readJson(join(LIB, f));
      if (/archive\.org|textcreationpartnership|quod\.lib|hathitrust/.test(b.source || '')) continue;
      for (const c of b.chapters || []) for (const x of c.blocks) add(tx(x));
    } catch { /* ignore */ }
  }
  const kjvDir = join(ROOT, 'content', 'bible', 'kjv', 'books');
  for (const f of readdirSync(kjvDir)) for (const ch of readJson(join(kjvDir, f)).chapters) for (const v of ch) add(v);
  return MODERN;
}

// (also from build-library-scans-2.mjs: word-level correction from other scans of the same text)
function mapBlocks(b, fn) {
  for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => { const r = fn(x, c); return r == null ? [] : r; });
}
const textOf = tx;
/** Correct OCR misreadings by comparing with another scan (or a transcription) of the same text. */
function crossCorrect(book, witnesses, vocab, label = 'cross-check') {
  const tok = (s) => s.replace(/-\s*\n\s*/g, '').replace(/[^A-Za-z']+/g, ' ').trim().split(' ').filter(Boolean);
  const raw = witnesses.flatMap((w) => tok(readFileSync(iaSrc(w), 'utf8')));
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

/** Real words that are common misreadings of other words ("hut" for "but", "he" for "be"):
 *  take the other scan's reading where it agrees on the words before and after. */
const CONFUSABLE = { hut: ['but'], he: ['be'], lie: ['he', 'be'], arc: ['are'], bad: ['had'], hare: ['have'], tho: ['the'], ho: ['he', 'be'], bo: ['be'], sec: ['see'], wo: ['we'], hy: ['by'], tbe: ['the'], ail: ['all'], fiom: ['from'], bis: ['his'], tbat: ['that'], liis: ['his'], lias: ['has'], liave: ['have'], tlie: ['the'], ot: ['of'], ou: ['on'], iu: ['in'], aud: ['and'], wliich: ['which'], wbich: ['which'], lier: ['her'], tlien: ['then'], wlio: ['who'], wben: ['when'], bim: ['him'] };
function crossConfusables(book, witnesses) {
  const tok = (s) => s.replace(/-\s*\n\s*/g, '').replace(/[^A-Za-z']+/g, ' ').trim().split(' ').filter(Boolean).map((w) => w.toLowerCase());
  const words = witnesses.flatMap((w) => tok(readFileSync(iaSrc(w), 'utf8')));
  const idx = new Map();
  for (let i = 0; i + 1 < words.length; i++) { const k = words[i] + ' ' + words[i + 1]; (idx.get(k) || idx.set(k, []).get(k)).push(i); }
  let fixed = 0;
  mapBlocks(book, (x) => {
    const parts = textOf(x).split(/([A-Za-z]+(?:['’][a-z]+)?)/);
    const at = []; for (let i = 1; i < parts.length; i += 2) at.push(i);
    for (let wi = 0; wi < at.length; wi++) {
      const w = parts[at[wi]], alt = CONFUSABLE[w.toLowerCase()];
      if (!alt || wi < 2 || wi + 1 >= at.length) continue;
      const p2 = parts[at[wi - 2]].toLowerCase(), p1 = parts[at[wi - 1]].toLowerCase(), n1 = parts[at[wi + 1]].toLowerCase();
      const seen = new Set((idx.get(p2 + ' ' + p1) || []).filter((q) => words[q + 3] === n1).map((q) => words[q + 2]));
      const hit = alt.filter((a) => seen.has(a));
      if (hit.length === 1 && !seen.has(w.toLowerCase())) { parts[at[wi]] = /^[A-Z]/.test(w) ? hit[0][0].toUpperCase() + hit[0].slice(1) : hit[0]; fixed++; }
    }
    const t = parts.join('');
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  confusable words corrected from the other scan: ${fixed}`);
}

/** A second pass of OCR word repair: one confusable-letter substitution that turns an unknown
 *  word into a common one (tvhich → which, quiclcened → quickened, hy → by). */
const OCR_SHORT = { hy: 'by', aud: 'and', iu: 'in', tbe: 'the', tlie: 'the', thai: 'that', lor: 'for', bv: 'by', ihey: 'they', tne: 'the', tjie: 'the', thej: 'they', ivliat: 'what', foi: 'for', ot: 'of', oi: 'of', ol: 'of', oj: 'of', bnt: 'but', tbat: 'that', wbich: 'which', bim: 'him', bis: 'his', liis: 'his', liim: 'him', aiid: 'and', anil: 'and', thau: 'than', tliat: 'that', tliis: 'this', tbis: 'this', witb: 'with', wliich: 'which', wlio: 'who', wliat: 'what', liave: 'have', bave: 'have', bo: null, istew: 'new', jstow: 'now', jsto: 'no', eomans: 'romans', uithout: 'without', shoion: 'shown', heejp: 'keep', sjpirit: 'spirit', fowrth: 'fourth', tlic: 'the', wliicli: 'which', tliem: 'them', tlie: 'the' };
const OCR_SUBS = [['tv', 'w'], ['iv', 'w'], ['vv', 'w'], ['li', 'h'], ['J', 'h'], ['ii', 'u'], ['ii', 'n'], ['rn', 'm'], ['m', 'rn'], ['c', 'e'], ['e', 'c'], ['o', 'e'], ['e', 'o'], ['a', 'o'], ['o', 'a'], ['h', 'b'], ['b', 'h'], ['u', 'n'], ['n', 'u'], ['i', 'l'], ['l', 'i'], ['f', 's'], ['s', 'f'], ['1', 'l'], ['l', 't'], ['t', 'l'], ['0', 'o'], ['y', 'v'], ['v', 'y'], ['cl', 'd'], ['ri', 'n'], ['in', 'm'], ['k', 'h'], ['lc', 'k'], ['ni', 'm'], ['fi', 'h'], ['j', 'g'], ['g', 'q'], ['x', 'z'], ['I', 'l'], ['3', 's'], ['5', 's'], ['2', 'z'], ['j3', 'p'], ['23', 'p'], ['jp', 'p'], ['7n', 'm'], ['7i', 'n'], ['¥', 'W'], ['tl', 'd'], ['E', 'R'], ['IV', 'W'], ['rp', 'T'], ['Tv', 'W'], ['av', 'w'], ['h', 'li'], ['7n', 'n'], ['7i', 'n']];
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
    .replace(/(\s)”(?=[A-Za-z])/g, '$1“').replace(/([,.;:!?])“(?=[A-Za-z])/g, '$1” ')
    .replace(/\s*[«»±]\s*/g, ' ').replace(/(?<=[a-z])¥/g, 'f').replace(/€\s?/g, '‘').replace(/\b([aA])v(ere|as|hich|ould|ith|ill|hen|hat|here|ho|hom|hose|ay|ays|ell|ork|orks|ord|ords|orld|ithout|ithin|hole|hether|orship|ants|ise|isdom)\b/g, (m, a, r) => (a === 'A' ? 'W' : 'w') + r).replace(/\b([wW])[tT7]([hiaeo][a-z]+)/g, (m, w, r) => (/^(?:[hi][a-z]+|ords?|as|ere|ere|ay|ays|e)$/.test(r) ? w + r : m))
    .replace(/\s+([,;:!?])/g, '$1')
    .replace(/,(?=[A-Za-z])/g, ', ')
    .replace(/\s*—\s*/g, '—')
    .replace(/(\w)\s*-\s+(?=[a-z])/g, '$1') // "ne- cessary" left by a line break
    .replace(/\s*\.\s*\.\s*\./g, '...')
    .replace(/\s{2,}/g, ' ')
    .trim();
}


// ════════════════════════════ fresh OCR of page images (Tesseract, English + Greek + Hebrew) ════════════════════════════
// archive.org's own OCR of Goold's Hebrews reads Owen's Greek and Hebrew as Latin-letter
// nonsense ("TloAumepas xal rorurpirws"), which cannot be told from misread English. The page
// images are therefore read again with Tesseract using its English, ancient Greek and Hebrew
// models together, so that Greek and Hebrew come out in their own scripts and can be marked
// "[Greek]" / "[Hebrew]" with certainty. The language models (tessdata_fast grc and heb, with the
// system's eng) are fetched into <rawDir>/tessdata; the page images (archive.org /page/n<i>.jpg)
// and the word boxes (TSV) are kept in <rawDir>/reocr/<id>/. Needs `tesseract` only for pages
// whose TSV is missing.
function ensureTessdata() {
  const dir = join(RAW, 'tessdata');
  mkdirSync(dir, { recursive: true });
  for (const l of ['grc', 'heb']) rawPath(`tessdata/${l}.traineddata`, `https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@main/${l}.traineddata`);
  for (const f of ['eng.traineddata', 'osd.traineddata', 'configs', 'tessconfigs']) {
    const sys = ['/usr/share/tesseract-ocr/5/tessdata', '/usr/share/tesseract-ocr/4.00/tessdata', '/usr/share/tessdata'].map((d) => join(d, f)).find((p) => existsSync(p));
    if (!existsSync(join(dir, f)) && sys) execFileSync('cp', ['-r', sys, join(dir, f)]);
  }
  return dir;
}
function iaImageCount(id) {
  const p = rawPath(`meta/${id}.json`, `https://archive.org/metadata/${id}/metadata`);
  return Number(readJson(p).result?.imagecount || 0);
}
function reocrPages(id, count = iaImageCount(id), range = [0, count - 1]) {
  const dir = join(RAW, 'reocr', id);
  mkdirSync(dir, { recursive: true });
  const missing = [];
  for (let i = range[0]; i <= Math.min(range[1], count - 1); i++) if (!existsSync(join(dir, `n${i}.tsv`))) missing.push(String(i));
  if (missing.length && !process.env.NO_OCR) {
    console.log(`  reading ${missing.length} page images of ${id} with tesseract (eng+grc+heb) …`);
    const tess = ensureTessdata();
    const list = join(dir, 'missing.txt');
    writeFileSync(list, missing.join('\n') + '\n');
    const one = 'd="$1"; id="$2"; i="$3"; img="$d/n$i.jpg"; '
      + '[ -s "$img" ] || curl -sS -L --fail --retry 3 -m 300 -o "$img" "https://archive.org/download/$id/page/n$i.jpg" || exit 0; '
      + 'OMP_THREAD_LIMIT=1 tesseract "$img" "$d/n$i.tmp" -l eng+grc+heb --psm 4 tsv >/dev/null 2>&1; mv "$d/n$i.tmp.tsv" "$d/n$i.tsv"';
    execFileSync('bash', ['-c', `TESSDATA_PREFIX="$3" xargs -P 4 -I{} bash -c '${one}' _ "$0" "$1" {} < "$2"`, dir, id, list, tess], { stdio: 'inherit' });
  }
  const pages = [];
  for (let i = 0; i < count; i++) {
    const f = join(dir, `n${i}.tsv`);
    if (!existsSync(f)) { pages.push([]); continue; }
    const rows = readFileSync(f, 'utf8').split('\n').slice(1).map((r) => r.split('\t')).filter((r) => r[0] === '5' && r[11] && r[11].trim());
    const byLine = new Map();
    for (const r of rows) {
      const key = `${r[2]}.${r[3]}.${r[4]}`;
      const w = { l: +r[6], t: +r[7], r: +r[6] + +r[8], b: +r[7] + +r[9], c: Math.round(+r[10]), w: r[11] };
      (byLine.get(key) || byLine.set(key, []).get(key)).push(w);
    }
    // the height of a line is that of its lower-case letters' bodies: use the median of the word boxes
    const lines = [...byLine.values()].map((ws) => ({ text: ws.map((w) => w.w).join(' '), words: ws, l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), t: Math.min(...ws.map((w) => w.t)), b: Math.max(...ws.map((w) => w.b)), h: median(ws.map((w) => w.b - w.t)), n: ws.length, page: i }));
    lines.sort((a, c) => (Math.abs(a.t - c.t) < Math.min(a.h, c.h) * 0.5 ? a.l - c.l : a.t - c.t));
    const out = [];
    for (const x of lines) { const p = out[out.length - 1]; if (p && Math.abs(p.t - x.t) < Math.min(p.h, x.h) * 0.5 && x.l > p.r) { p.text += ' ' + x.text; p.words = [...p.words, ...x.words]; p.r = x.r; p.b = Math.max(p.b, x.b); p.n += x.n; } else out.push({ ...x }); }
    pages.push(out);
  }
  return pages;
}

// ════════════════════════════ Part A: Owen on Hebrews (Goold's edition) ════════════════════════════
// W. H. Goold's edition of the Exposition of the Epistle to the Hebrews (Edinburgh: Johnstone &
// Hunter, 1854–55; Works vols. XVIII–XXIV, Hebrews vols. I–VII). The archive.org scans of the
// Graduate Theological Union's set (worksofjohnowend00NNowen) are read again with Tesseract
// (reocrPages) and the text is rebuilt from the page layout here:
//  • running heads, page numbers and printer's signatures are dropped;
//  • Owen's side-notes (the Greek word under discussion, set in the margin beside the text) are
//    dropped: they repeat a word of the text;
//  • Goold's footnotes (his "Various readings", "Exposition", "Translations" and other notes, in
//    the smallest type below a rule at the foot of the page) are dropped, as in the library's other
//    Owen books; Owen's own critical notes on each verse (in a middle size of type) are kept;
//  • every word in Greek or Hebrew letters (Owen prints the Syriac version in Hebrew letters too)
//    becomes "[Greek]" or "[Hebrew]", as elsewhere in the library;
//  • the text is then checked word by word against archive.org's own reading of the same scan and
//    against a second copy of the edition, or, where no second scan of Goold's edition exists,
//    against the 1840 London edition (Tegg), which prints the same text.
/** Lines of one page: { text, words, l, r, t, b, h, n }, from the Tesseract word boxes. */
function gooldParas(id, { pages: range } = {}) {
  const pages = reocrPages(id, iaImageCount(id), range);
  const [p0, p1] = range || [0, pages.length - 1];
  const paras = []; // { kind: 'p'|'h', lines: [], small: [], page }
  let cur = null;
  const close = () => { if (cur && cur.lines.length) paras.push(cur); cur = null; };
  const stats = { notes: 0, side: 0, heads: 0 };
  // the line pitch of the body type, over the whole volume
  const allPitch = [];
  for (let p = p0; p <= p1; p++) { const ls = pages[p].filter((x) => x.n >= 5); for (let i = 1; i < ls.length; i++) allPitch.push(ls[i].t - ls[i - 1].t); }
  const hist = new Map(); for (const d of allPitch) if (d > 20 && d < 150) hist.set(d, (hist.get(d) || 0) + 1);
  const PB = [...hist].sort((a, b) => b[1] - a[1])[0]?.[0] || 55;
  console.log(`  ${id}: body line pitch ${PB}`);
  for (let p = p0; p <= p1; p++) {
    let lines = pages[p].filter((x) => x.text.trim());
    if (lines.length < 3) continue;
    const H = median(lines.flatMap((x) => x.words.map((w) => w.b - w.t)).filter((h) => h > 8)) || 30; // word height
    let wide = lines.filter((x) => x.n >= 5);
    if (!wide.length) continue;
    // specks at the edge of the page, read as marks before or after a line
    {
      const pct = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(q * (s.length - 1))]; };
      const real = (w) => /[A-Za-zͰ-Ͽ֐-׿]{2}/.test(w.w);
      const L0 = pct(wide.map((x) => (x.words.find(real) || x).l), 0.5), R0 = pct(wide.map((x) => ([...x.words].reverse().find(real) || x).r), 0.5);
      lines = lines.map((x) => {
        const ws = x.words.filter((w) => !((w.r < L0 - 0.4 * H || w.l > R0 + 0.4 * H) && !/[A-Za-zͰ-Ͽ֐-׿]{3}/.test(w.w)));
        if (ws.length === x.words.length) return x;
        return ws.length ? { ...x, words: ws, text: ws.map((w) => w.w).join(' '), l: Math.min(...ws.map((w) => w.l)), r: Math.max(...ws.map((w) => w.r)), n: ws.length } : null;
      }).filter(Boolean);
      wide = lines.filter((x) => x.n >= 5);
      if (!wide.length) continue;
    }
    // the text column: line ends near the usual ones (a speck read into a line must not widen it)
    const medL = median(wide.map((x) => x.l)), medR = median(wide.map((x) => x.r));
    const ls = wide.map((x) => x.l).filter((l) => l > medL - 1.2 * H).sort((a, b) => a - b), rs = wide.map((x) => x.r).filter((r) => r < medR + 1.2 * H).sort((a, b) => b - a);
    const L = ls[Math.min(2, ls.length - 1)] ?? medL, R = rs[Math.min(2, rs.length - 1)] ?? medR, W = R - L;
    for (const x of lines) if (x.l < L - 0.5 * H && x.l < L) x.l = Math.max(x.l, L); // (an indent is measured from the column)
    // running head (first line) and signature mark (a "VOL. XX." line at the foot)
    if (p > p0 + 20 && lines.slice(0, 3).some((x) => /\b(GENERAL\s+INDEX|INDEX\s+OF\s+(TEXTS|PASSAGES|SCRIPTURE))\b/.test(x.text))) break; // the indexes at the end
    const isHead = (x) => /EXPOSITION|EPISTLE|HEBREWS|\bCHAP\b|\bCHAP\.|EXERCITATION|PREFACE|CONTENTS|INDEX/.test(x.text) && x.n <= 9 || /^\W*\d{1,3}\W*$/.test(x.text) || /^\W*\d{1,3}\s|\s\d{1,3}\W*$/.test(x.text) && x.n <= 8 && !/[a-z]{4}/.test(x.text);
    { const top = (lines.find((x) => x.n >= 3 && /[A-Za-z]{3}/.test(x.text)) || lines[0]).t; lines = lines.filter((x, i) => !(i < 6 && lines.length > 4 && (x.t < top - 0.3 * H && x.n <= 3 || x.t < top + 0.6 * H && (isHead(x) || x.n <= 2 && !/[a-z]{3}/.test(x.text))))); }
    while (lines.length && /^\W*VOL\b|^\W*[A-Z]{0,3}\W*$|^\W*\d{1,3}\W*$/.test(lines[lines.length - 1].text) && lines[lines.length - 1].n <= 5) lines.pop();
    // side-notes: a short cluster of words at the edge of a line, set off by a wide space, or a
    // short line at the edge of the column beside lines narrowed to make room for it
    lines = lines.map((x) => {
      const ws = [...x.words].sort((a, b) => a.l - b.l);
      const groups = [[ws[0]]];
      for (let i = 1; i < ws.length; i++) { if (ws[i].l - ws[i - 1].r > 2.6 * H) groups.push([]); groups[groups.length - 1].push(ws[i]); }
      if (groups.length < 2) return x;
      const width = (g) => g[g.length - 1].r - g[0].l;
      let keep = groups;
      if (groups[0].length <= 4 && width(groups[0]) < 0.3 * W && groups[0][0].l < L + 0.1 * W) { keep = keep.slice(1); stats.side++; }
      if (keep.length > 1 && keep[keep.length - 1].length <= 4 && width(keep[keep.length - 1]) < 0.3 * W && keep[keep.length - 1].slice(-1)[0].r > R - 0.1 * W) { keep = keep.slice(0, -1); stats.side++; }
      if (keep === groups) return x;
      const nw = keep.flat();
      return { ...x, words: nw, text: nw.map((w) => w.w).join(' '), l: Math.min(...nw.map((w) => w.l)), r: Math.max(...nw.map((w) => w.r)), n: nw.length, side: true };
    });
    const narrowL = (x) => x.l > L + 0.12 * W, narrowR = (x) => x.r < R - 0.12 * W;
    lines = lines.filter((x, i) => {
      if (x.n > 4 || x.r - x.l > 0.3 * W) return true;
      const near = lines.filter((y, j) => j !== i && Math.abs(y.t - x.t) < 1.25 * H && y.n >= 4);
      if (x.l < L + 0.06 * W && x.r < L + 0.32 * W && near.length && near.every(narrowL)) { stats.side++; near.forEach((y) => { y.side = true; }); return false; }
      if (x.r > R - 0.06 * W && x.l > R - 0.32 * W && near.length && near.every(narrowR)) { stats.side++; return false; }
      return true;
    });
    if (!lines.length) continue;
    // line pitch: the distance to the line above (or below, for the first)
    const pitch = lines.map((x, i) => (i > 0 ? x.t - lines[i - 1].t : (lines[1] ? lines[1].t - x.t : 0)));
    // Goold's footnotes: the run of lines at the foot of the page in the smallest type (about four
    // fifths of the body's line pitch), below a wider space
    const P = median(pitch.filter((d) => d > H && d < 3 * H)) || 2 * H;
    const Tf = 0.8 * PB;
    while (lines.length > 3 && lines[lines.length - 1].n <= 2 && !/[a-z]{3}/.test(lines[lines.length - 1].text)) { lines.pop(); pitch.pop(); }
    let k = lines.length;
    for (let i = lines.length - 1; i > 0; i--) {
      const gap = lines[i].t - lines[i - 1].t;
      if (gap <= 0.93 * PB) continue; // still in small type (or in the body)
      const run = pitch.slice(i + 1);
      const marked = /^\W{0,2}(?:[1-9*†‡§¹²³⁴]\s*[A-Z“‘"])/.test(lines[i].text) || /^\W{0,4}(Various\s+R|EXPOSITION|TRANSLATION)/i.test(lines[i].text);
      if (gap > 1.22 * Tf && (run.length >= 3 && median(run) <= Tf * 1.02 || marked && (run.length < 3 || median(run) <= 0.92 * PB))) k = i;
      break;
    }
    if (k < lines.length) { stats.notes++; if (process.env.DEBUG_NOTES) console.log(`p${p} notes: ${lines.slice(k).map((x) => x.text.slice(0, 40)).join(' | ')}`); lines = lines.slice(0, k); }
    // paragraphs: a first-line indent, a centred heading, or a short line ending the one before
    for (const [i, x] of lines.entries()) {
      const ind = x.l - L, rgap = R - x.r;
      const centred = ind > 2 * H && rgap > 2 * H && Math.abs(ind - rgap) < Math.max(3 * H, 0.12 * W) && (!/[a-z]{3}/.test(x.text) && /[A-Z]{3}/.test(x.text) || /^(VERSES?|Verses?|CHAPTER)\b/.test(x.text) || x.text.length <= 18 && /\d[.,]?$/.test(x.text) && x.n <= 4);
      const kind = centred ? 'h' : 'p';
      const prev = i > 0 ? lines[i - 1] : null;
      const prevShort = cur && cur.kind === 'p' && cur.lastR !== undefined && cur.lastR < cur.R - 3 * H && /[.!?:;”’"')—]\s*$/.test(cur.lines[cur.lines.length - 1]);
      const indented = ind > 0.8 * H && ind < 4.2 * H && !x.side && !(prev && Math.abs(prev.l - x.l) < 0.5 * H && i > 0 && cur && cur.lines.length > 1);
      const carries = cur && cur.kind === 'p' && kind === 'p' && (i === 0 || /[a-z,;-]\s*$/.test(cur.lines[cur.lines.length - 1])) && /^\W{0,2}[a-z]/.test(x.text);
      const start = !cur || kind !== cur.kind || kind === 'h' && prev && x.t - prev.t > 1.6 * P || kind === 'p' && !carries && (indented || prevShort);
      if (start) { close(); cur = { kind, lines: [], page: p }; if (kind === 'h') stats.heads++; }
      cur.lines.push(x.text);
      cur.lastR = x.r; cur.R = R;
    }
  }
  close();
  console.log(`  ${id}: pages ${p0}–${p1}, ${paras.length} paragraphs, ${stats.heads} headings, ${stats.notes} pages of footnotes dropped, ${stats.side} side-notes dropped`);
  return paras;
}

// ───── from paragraphs of lines to text ─────
const GREEK_CH = /[Ͱ-Ͽἀ-῿]/;
const HEBREW_CH = /[֐-׿יִ-ﭏ₪]/;
const LATIN_WORD = /^[A-Za-zæœÆŒ]+$/;
/** A token that is no word, number or reference: Hebrew (or Syriac) read as figures and signs, "5°82)", "7%", "M822" */
const JUNK_TOK = (w) => {
  const core = w.replace(/^[“‘"(\[]+|[”’"),.;:!?\]]+$/g, '');
  if (!core || /^(\d+(st|nd|rd|th|d)|\d+[,.:]\d+|[ivxlc]+\.\d+)$/i.test(core)) return false;
  return /[°%¥¢™©@#{}<>»«\\]/.test(core) && /[A-Za-z0-9]/.test(core) || /^[A-Z]+\d+[A-Z]*$/.test(core) || /^\d+[A-Z]+$/.test(core) || /\d[a-z]+\d|[a-z]\d+[a-z]/i.test(core);
};
let KNOWN_CACHE = null;
function knownWord(w) {
  const V = modernVocab();
  const k = w.toLowerCase().replace(/[’']s$/, '');
  return (V.get(k) || 0) >= 2;
}
const ROMAN_TOK = /^(?=[ivxlcdm]+$)m*(c[md]|d?c{0,3})(x[cl]|l?x{0,3})(i[xv]|v?i{0,3})$/i;
/** Is a token plausible English/Latin text (a known word, a number, a reference, an abbreviation)? */
function plausible(tok, strict = false) {
  const core = tok.replace(/^[“‘"(\[—–-]+|[”’"),.;:!?\]—–-]+$/g, '');
  if (!core) return true;
  if (/^\d+[a-z]{0,2}$/.test(core) || /^[\d,.\-–:]+$/.test(core)) return true;
  if (ROMAN_TOK.test(core) && core.length <= 6) return true;
  if (/^\[(Greek|Hebrew)\]$/.test(core)) return true;
  if (!LATIN_WORD.test(core.replace(/[’'-]/g, ''))) return false;
  if (core.split(/[-’']/).every((p) => !p || knownWord(p))) return true;
  if (/^[A-Z][a-z]+$/.test(core) && core.length > 2 && !strict) return true; // a proper name
  return false;
}
/** Words in Greek or Hebrew letters → [Greek] / [Hebrew]; misread runs next to them go too. */
function markScripts(t) {
  t = t.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
  // stray marks standing alone (a misread speck or quotation mark)
  t = t.replace(/(^|\s)[=~+»«©®|¦>°¢@#{}<\\]+(?=\s|$)/g, '$1').replace(/(^|\s)[~>]+(?=[A-Za-z(])/g, '$1');
  let toks = t.split(/\s+/).filter(Boolean).map((w) => ({ w, s: HEBREW_CH.test(w) ? 'H' : GREEK_CH.test(w) ? 'G' : JUNK_TOK(w) ? 'H' : null }));
  // the roman numeral of a chapter read as Hebrew vavs ("Acts וו. 28")
  toks.forEach((x, i) => { if (x.s === 'H' && /^[.,]?[וןי]{1,4}[.,;:]?$/.test(x.w) && toks[i - 1] && /^(?:[1-3]\s?)?[A-Z][a-z]{1,6}\.?$|^[ivxlc]+[.,;]$|^chap\.$/.test(toks[i - 1].w)) { x.w = x.w.replace(/[וןי]/g, 'i').replace(/^[.,]/, ''); x.s = null; } });
  // a single Greek letter standing for an English "a" between English words
  toks.forEach((x, i) => { if (x.s === 'G' && /^[ἀἁἂἃἄἅάὰα]$/.test(x.w) && toks[i + 1] && !toks[i + 1].s && /^[a-z]{2,}/.test(toks[i + 1].w) && knownWord(toks[i + 1].w.replace(/[^A-Za-z]/g, ''))) { x.w = 'a'; x.s = null; } });
  // absorb misread neighbours: a token that is not plausible text, next to a marked one (repeat)
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    toks.forEach((x, i) => {
      if (x.s) return;
      const nb = [toks[i - 1], toks[i + 1]].find((y) => y && y.s);
      if (!nb) return;
      const core = x.w.replace(/^[“‘"(\[]+|[”’"),.;:!?\]—–-]+$/g, '');
      if (!core || /^(Syr|Vulg|Heb|Gr|Lat|Chald|LXX|Targ|ver|chap|Isa|Ps|Gen|Rom|cap|lib|i\.e|viz|etc|&c)\.?$/i.test(core)) return;
      if (!plausible(x.w, nb.s === 'G') || core.length <= 2 && !/^(a|I|O|of|in|to|is|it|as|by|or|be|he|we|so|no|on|at|an|do|if|my|ye|us|me|up|am)$/i.test(core) && !/^\d+$/.test(core)) { x.s = nb.s; changed = true; return; }
      // figures beside Hebrew are Hebrew letters misread, unless they are a reference ("Dan. x. 18")
      if (/^\d+$/.test(core) && nb.s === 'H' && !/^([ivxlc]+|[A-Z][a-z]*|ver|chap|verse|p|pp)\.,?$/i.test(toks[i - 1]?.w || '') && !/^[ivxlc]+[.,]/.test(toks[i + 1]?.w || '')) { x.s = 'H'; changed = true; }
    });
    if (!changed) break;
  }
  // "<Greek word>. <misread Syriac>, Syr." — the few words before ", Syr." after a Greek word are Syriac in Hebrew letters
  for (let i = 0; i < toks.length; i++) {
    if (!/^Syr[.,]/.test(toks[i].w) || !/,$/.test(toks[i - 1]?.w || '')) continue;
    let j = i - 1;
    while (j >= 0 && i - j <= 4 && !toks[j].s && !/[.;:]$/.test(toks[j].w) || j === i - 1 && j >= 0 && !toks[j].s) j--;
    const run = toks.slice(j + 1, i);
    if (run.length && run.length <= 4 && (j < 0 || toks[j].s || /[.;:”]$/.test(toks[j].w)) && run.some((x) => !plausible(x.w) || /^\d/.test(x.w))) run.forEach((x) => { x.s = 'H'; });
  }
  // runs of marked tokens become one marker, keeping the punctuation after the last
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const x = toks[i];
    if (!x.s) { out.push(x.w); continue; }
    let j = i;
    while (toks[j + 1] && toks[j + 1].s === x.s) j++;
    const tail = (toks[j].w.match(/[,.;:!?”’)]+$/) || [''])[0].replace(/^[”’)]+/, '');
    const head = (toks[i].w.match(/^[“‘(]+/) || [''])[0];
    out.push(`${head && x.s === 'G' ? '' : ''}[${x.s === 'G' ? 'Greek' : 'Hebrew'}]${tail}`);
    i = j;
  }
  return out.join(' ').replace(/\[(Greek|Hebrew)\]\s+\[\1\]/g, '[$1]').replace(/\[(Greek|Hebrew)\]([,;:.]?)\s+\[\1\]/g, '[$1]$2');
}
/** Join the lines of a paragraph: words broken at a line end, and lines of misread noise. */
function joinLines(lines) {
  const keep = lines.filter((l, i) => {
    const ws = l.trim().split(/\s+/);
    if (ws.length > 3 || i === 0 && lines.length === 1) return true;
    return ws.some((w) => GREEK_CH.test(w) || HEBREW_CH.test(w) || /[a-z]{3}/.test(w) || /^\d/.test(w));
  });
  let t = '';
  for (const l0 of keep) {
    const l = l0.trim();
    const m = /([A-Za-z]+)[-¬=~+»]$/.exec(t);
    const n = /^([a-z]+)/.exec(l);
    if (m && n) {
      const joined = m[1] + n[1];
      if (knownWord(joined) || !(knownWord(m[1]) && knownWord(n[1]))) t = t.slice(0, -1) + l;
      else t = t + l; // a hyphened compound: keep the hyphen
    } else t = t ? `${t} ${l}` : l;
  }
  return t;
}
/** OCR slips common in these scans. */
function gooldTidy(t) {
  return t
    .replace(/\[([^\]\[|]{1,80})[|}]/g, '[$1]').replace(/\s[|¦]\s/g, ' ')
    .replace(/([“*]\s?)60\b/g, '$1to').replace(/(^|\s)[*>»]\s?(?=[A-Za-z])/g, '$1“').replace(/(^|\s)[|¦_](?=\s)/g, '$1')
    .replace(/([a-z][,.;:]?)[¹²³1!](?=[\s—]|$)/g, (m, a) => a) // footnote marks
    .replace(/“\s+/g, '“').replace(/\s+”/g, '”').replace(/‘\s+/g, '‘')
    .replace(/,,/g, ',').replace(/\s+([,;:.!?])(?=\s|$)/g, '$1')
    .replace(/\s*—\s*/g, '—').replace(/\s*[-–]{2,}\s*/g, '—')
    .replace(/(\w)\s*-\s+(?=[a-z])/g, '$1')
    .replace(/\bLorp\b/g, 'Lord').replace(/\bLorD\b/g, 'Lord').replace(/\bGop\b/g, 'God').replace(/\bJEHOVAH\b/g, 'Jehovah')
    .replace(/\s{2,}/g, ' ').trim();
}
const GOOLD_NOTE = /^\W{0,4}(?:[1-9*†‡§]\s*)?(Various\s+R[eE][aA][dD]|EXPOSITION\s*\.?\s*[—-]|Exposition\s*\.?\s*[—-]|TRANSLATIONS?\s*\.?\s*[—-]|Translations?\s*\.?\s*[—-])/;
/** Paragraphs → blocks: [{ kind: 'chapter'|'verse'|'h'|'p'|'q', text, n?, a?, b? }] */
function gooldBlocks(paras) {
  const out = [];
  let inNote = false;
  for (const p of paras) {
    let t = gooldTidy(markScripts(joinLines(p.lines)));
    if (!t) continue;
    if (/^END OF (VOL|THE)\b/i.test(t) || p.kind === 'h' && /^(GENERAL\s+)?INDEX\b/i.test(t)) break; // what follows is the index or the library's back matter
    if (p.kind === 'h') {
      inNote = false;
      if (/^CHAP/i.test(t)) { out.push({ kind: 'chapter', text: t }); continue; }
      if (/^VERSES?\b/i.test(t)) { out.push({ kind: 'verse', text: t, nums: (t.match(/\d+/g) || []).map(Number) }); continue; }
      // a verse heading misread ("VERSE 1." as "ἰ מא‎ 1.")
      if (t.length <= 22 && /\d+(?:\s*[,–-]\s*\d+)*\.?$/.test(t) && !/[a-z]{3}/.test(t)) { out.push({ kind: 'verse', text: t, nums: (t.match(/\d+/g) || []).map(Number) }); continue; }
      if (!/[A-Za-z]{3}/.test(t) || /^END OF\b/i.test(t)) continue;
      out.push({ kind: 'h', text: /[a-z]/.test(t) ? t : titleCase(t).replace(/\.$/, '') });
      continue;
    }
    // Goold's notes that were not set apart at the foot of the page
    if (GOOLD_NOTE.test(t)) { inNote = true; continue; }
    if (inNote && (/—\s*(?:[A-Z][a-z]+|ED)\.$/.test(t) || /—(Stuart|Ebrard|Tholuck|Bloomfield|Delitzsch|De Wette|Craik|Turner|Conybeare|Alford|Bleek|Scholefield|Moll|Lünemann|Kuinoel)/.test(t))) continue;
    inNote = false;
    if (/—\s?E[Dd]\.$/.test(t) && t.length < 2500) continue;
    // nothing but Greek or Hebrew (the text of a verse, a side-note)
    const bare = t.replace(/\[(Greek|Hebrew)\]/g, '').replace(/^Ver(?:ses?|\.|,)?\s*[\d,\s\-–]+\.?—?/i, '').replace(/[\W\d_]/g, '');
    if (bare.length < 4) {
      // the Greek text of a verse, "Ver. 1.—[Greek]": it marks the start of that verse's section
      const v = /^Ver(?:ses?|\.|,)?\s*([\d,\s\-–]+)/i.exec(t);
      if (v) out.push({ kind: 'verseText', text: t, nums: (v[1].match(/\d+/g) || []).map(Number) });
      continue;
    }
    const kind = /^Ver(?:ses?|\.|,)\s*[\d,\s\-–]+\.?\s*—/.test(t) ? 'q' : 'p';
    if (kind === 'q') t = t.replace(/^Ver(?:ses?|\.|,)\s*/, 'Ver. ');
    out.push({ kind, text: t });
  }
  return out;
}

/** A short word read as figures ("16" for "he", "18" for "is") between two words: take the other
 *  scans' reading where they have a word between the same two words. */
function crossNumbers(book, witnesses) {
  const tok = (s) => s.replace(/-\s*\n\s*/g, '').replace(/[^A-Za-z0-9']+/g, ' ').trim().split(' ').filter(Boolean);
  const raw = witnesses.flatMap((w) => tok(readFileSync(iaSrc(w), 'utf8')));
  const words = raw.map((w) => w.toLowerCase());
  const idx = new Map();
  for (let i = 0; i + 2 < words.length; i++) { const k = words[i] + ' ' + words[i + 2]; (idx.get(k) || idx.set(k, []).get(k)).push(i + 1); }
  let fixed = 0;
  mapBlocks(book, (x) => {
    const t = tx(x).replace(/(\b[A-Za-z]{2,}\b)(\s+)(\d{1,7})(\s+)(\b[a-z]{2,}\b)/g, (m, a, s1, n, s2, b, off, all) => {
      if (/\b(ver|verse|verses|chap|chapter|psalm|part|book|lib|cap|sect|page|vol|art|no|year|years|about|above|than)\s*$/i.test(all.slice(0, off) + a)) return m;
      const seen = (idx.get(a.toLowerCase() + ' ' + b.toLowerCase()) || []).map((q) => raw[q].toLowerCase());
      const counts = new Map(); for (const w of seen) counts.set(w, (counts.get(w) || 0) + 1);
      const ranked = [...counts].sort((p, q) => q[1] - p[1]);
      if (!ranked.length || !/^[a-z]+$/.test(ranked[0][0]) || ranked[1] && ranked[1][1] * 2 > ranked[0][1]) return m;
      fixed++;
      return a + s1 + ranked[0][0] + s2 + b;
    });
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  console.log(`  words read as figures, taken from the other scans: ${fixed}`);
}
// ───── the books ─────
const HEB_DESC_END = 'From a scan of Goold’s edition (Edinburgh, 1854–55), checked against a second copy.';
const wordsOf = (c) => c.blocks.reduce((n, x) => n + (tx(x).match(/\S+/g) || []).length, 0);
/** Blocks → sections, one for each verse-section of the exposition as printed. */
function heSections(blocks, { firstChapter, firstVerse = 1, verseParas = false, requireChapter = false, lastChapter = 99 }) {
  const secs = [];
  let ch = firstChapter - 1, next = firstVerse, cur = null;
  const open = (s) => { cur = { ...s, blocks: [] }; secs.push(cur); };
  for (const b of blocks) {
    // (a volume may open in the middle of a chapter, under that chapter's heading)
    if (b.kind === 'chapter' && ch >= lastChapter) break; // (the next volume's chapters, in a volume taken from the middle of a larger one)
    if (b.kind === 'chapter') { if (ch < firstChapter && firstVerse > 1) { ch = firstChapter; next = firstVerse; } else { ch = Math.max(ch + 1, firstChapter); next = 1; open({ ch, intro: true }); } continue; }
    if (b.kind === 'verse') {
      if (requireChapter && ch < firstChapter) continue; // (the end of the chapter before, in a volume begun part way)
      if (ch < firstChapter) { ch = firstChapter; next = firstVerse; }
      // the printed numbers, where they make sense here (Owen gives a group of verses, "Verses 14–16",
      // and then expounds them one by one); otherwise the next verse in order
      const max = HEB_VERSES[ch] || 40;
      const prevA = cur && !cur.intro && cur.ch === ch ? cur.a : 1;
      const a = b.nums.length && b.nums[0] >= prevA && b.nums[0] <= Math.min(max, next + 3) ? b.nums[0] : next;
      const nums = b.nums.filter((n) => n >= a && n < a + 12 && n <= max);
      const end = Math.min(max, nums.length ? Math.max(...nums) : a);
      if (a > next && cur && !cur.intro && cur.ch === ch) cur.b = a - 1; // (the verses passed over belong to the section before)
      open({ ch, a, b: end });
      next = Math.max(next, end + 1);
      continue;
    }
    if (b.kind === 'verseText') {
      // a verse whose heading was misread: its Greek text opens its section
      if (b.nums.length && b.nums[0] === next && cur && (cur.intro || cur.b < next)) { const end = Math.max(...b.nums.filter((n) => n >= next && n < next + 12)); open({ ch: Math.max(ch, firstChapter), a: next, b: end }); next = end + 1; }
      continue;
    }
    if (!cur) continue; // the title pages, before the first heading
    // (the 1840 edition has no verse headings: a verse's exposition opens "Ver. 4.—From the proposition …")
    if (verseParas && b.kind === 'q' && cur.ch >= firstChapter) {
      const m = /^Ver\.\s*(\d+)(?:\s*[,–-]\s*(\d+))?\.?\s*—\s*(.*)$/s.exec(b.text);
      const n0 = m && Number(m[1]);
      if (m && n0 >= next && n0 <= next + 3 && (cur.intro || cur.b < n0)) {
        const end = Math.min(HEB_VERSES[cur.ch] || 40, Math.max(n0, Number(m[2] || 0)));
        if (n0 > next && !cur.intro) cur.b = n0 - 1;
        open({ ch: cur.ch, a: n0, b: end }); next = end + 1;
        if (m[3].length > 350) { cur.blocks.push(capFirst(m[3])); continue; } // the opening of the exposition, not the translation
      }
    }
    cur.blocks.push(b.kind === 'p' ? b.text : { t: b.kind, text: b.text });
  }
  const out = [];
  for (const s of secs) {
    if (!s.blocks.length) continue;
    s.title = s.intro ? `Hebrews ${s.ch}: Introduction` : `Hebrews ${s.ch}:${s.a}${s.b > s.a ? `–${s.b}` : ''}`;
    out.push(s);
  }
  // a short introduction opens the first verse-section of its chapter
  for (let i = out.length - 2; i >= 0; i--) {
    const s = out[i];
    if (s.intro && chapterChars(s) < 4000 && out[i + 1] && out[i + 1].ch === s.ch) { out[i + 1].blocks.unshift(...s.blocks); out.splice(i, 1); }
  }
  // a very short verse-section goes with the next (a group of verses whose notes come before
  // the verses are taken one by one keeps the next one's title)
  for (let i = out.length - 2; i >= 0; i--) {
    const s = out[i], n = out[i + 1];
    if (s.intro || n.intro || n.ch !== s.ch || chapterChars(s) >= 6000) continue;
    n.blocks.unshift(...s.blocks);
    if (s.b <= n.b) n.a = Math.min(n.a, s.a);
    out.splice(i, 1);
  }
  for (const s of out) s.title = s.intro ? `Hebrews ${s.ch}: Introduction` : `Hebrews ${s.ch}:${s.a}${s.b > s.a ? `–${s.b}` : ''}`;
  return out;
}
const heRange = (secs) => {
  const f = secs[0], l = secs[secs.length - 1];
  const start = `${f.ch}:${f.intro ? 1 : f.a}`;
  const lastCh = l.ch;
  return { f, l, label: `Hebrews ${f.ch}${f.intro || f.a === 1 ? '' : `:${f.a}`}–${l.ch === f.ch && !(f.intro || f.a === 1) ? '' : lastCh}${(l.intro ? '' : (l.b ? `:${l.b}` : ''))}`, start };
};
function heLabel(secs, versesInChapter) {
  const f = secs[0], l = secs[secs.length - 1];
  const fa = f.intro ? 1 : f.a;
  const lb = l.intro ? null : l.b;
  const whole = (c, v) => v === 1;
  const endWhole = lb && versesInChapter[l.ch] === lb;
  if (fa === 1 && (endWhole || !lb)) return f.ch === l.ch ? `Hebrews ${f.ch}` : `Hebrews ${f.ch}–${l.ch}`;
  return `Hebrews ${f.ch}:${fa}–${l.ch === f.ch ? '' : `${l.ch}:`}${lb || versesInChapter[l.ch]}`;
}
const HEB_VERSES = { 1: 14, 2: 18, 3: 19, 4: 16, 5: 14, 6: 20, 7: 28, 8: 13, 9: 28, 10: 39, 11: 40, 12: 29, 13: 25 };
/** Split sections into parts of at most `max` words, at a chapter of Hebrews where one falls near the even split. */
function splitParts(secs, max = 230000) {
  const total = secs.reduce((n, s) => n + wordsOf(s), 0);
  const n = Math.ceil(total / max);
  if (n <= 1) return [secs];
  const parts = [];
  let start = 0;
  for (let k = 1; k < n; k++) {
    const target = (total * k) / n;
    let acc = 0, best = -1, bestScore = Infinity;
    for (let i = 0; i < secs.length; i++) {
      if (i > start) {
        const score = Math.abs(acc - target) / total - (secs[i].ch !== secs[i - 1].ch ? 0.12 : 0);
        if (score < bestScore) { bestScore = score; best = i; }
      }
      acc += wordsOf(secs[i]);
    }
    parts.push(secs.slice(start, best));
    start = best;
  }
  parts.push(secs.slice(start));
  return parts;
}
function buildHebrewsVolume(spec) {
  console.log(`\n▶ owen-hebrews-${spec.vol} (${spec.ia})`);
  const paras = gooldParas(spec.ia, { pages: spec.pages });
  const blocks = gooldBlocks(paras);
  let secs = heSections(blocks, spec);
  const book = { chapters: secs };
  // the word-by-word check against archive.org's reading of the same scan and the other copies
  const vocab = new Map(modernVocab());
  for (const c of book.chapters) for (const x of c.blocks) for (const w of tx(x).toLowerCase().match(/[a-z]+/g) || []) vocab.set(w, (vocab.get(w) || 0) + 0.25);
  crossCorrect(book, spec.witness, vocab);
  crossConfusables(book, spec.witness);
  crossNumbers(book, spec.witness);
  mapBlocks(book, (x) => { const t = heFinal(tx(x)); return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null; });
  secs = book.chapters.filter((c) => c.blocks.length);
  const parts = splitParts(secs);
  const written = [];
  parts.forEach((p, i) => {
    const label = heLabel(p, HEB_VERSES);
    const id = parts.length > 1 ? `owen-hebrews-${spec.vol}-${i + 1}` : `owen-hebrews-${spec.vol}`;
    const title = `An Exposition of the Epistle to the Hebrews, Volume ${spec.vol}${parts.length > 1 ? `, Part ${i + 1}` : ''}: ${label}`;
    written.push(writeBook({
      id, title, author: 'John Owen', year: spec.year || 1680, category: 'puritan',
      description: `${spec.description(label, parts.length > 1 ? i : -1)} ${spec.descEnd || HEB_DESC_END}`,
      source: `https://archive.org/details/${spec.ia}`,
      chapters: chunkLong(p.map((s) => ({ title: s.title, blocks: s.blocks })), 90000),
      note: spec.note,
    }));
  });
  return written;
}
/** Last fixes of the joined text. */
/** A word in small capitals at the head of a paragraph, misread ("Tue", "TueE", "Wuen") */
function smallCaps(t) {
  return t.replace(/^((?:Ver\.\s*[\d,\s–-]+\.?—)?[“‘(]?)([A-Z][a-zA-Z]{1,9})\b/, (m, pre, w) => {
    if (knownWord(w)) return m;
    let v = w.replace(/^([A-Z][a-z]+)[A-Z]$/, '$1').replace(/^Tu/, 'Th').replace(/^Wu/, 'Wh');
    if (!knownWord(v)) v = v[0] + v.slice(1).replace(/u/g, 'h');
    return knownWord(v) ? pre + v : m;
  });
}
/** Two words run together where the type was close-set ("Thatis", "onthe", "sucha"): split them
 *  when one part is a common short word and the whole is no word. */
const SHORT_WORDS = new Set(['a', 'i', 'o', 'an', 'as', 'at', 'be', 'by', 'he', 'if', 'in', 'is', 'it', 'me', 'my', 'no', 'of', 'on', 'or', 'so', 'to', 'up', 'us', 'we', 'ye', 'and', 'are', 'but', 'can', 'did', 'for', 'had', 'has', 'him', 'his', 'how', 'its', 'may', 'not', 'nor', 'our', 'she', 'the', 'was', 'who', 'yet', 'all', 'any', 'one', 'that', 'this', 'such', 'they', 'them', 'then', 'than', 'what', 'with', 'unto', 'upon', 'from', 'have', 'which', 'there', 'their', 'these', 'those', 'shall', 'will', 'doth', 'hath']);
function splitJoined(t) {
  const V = modernVocab();
  const common = (w) => (V.get(w) || 0) >= 20;
  return t.replace(/\b([A-Za-z]{4,14})\b/g, (w) => {
    const lw = w.toLowerCase();
    if ((V.get(lw) || 0) >= 2 || /^[A-Z][a-z]+$/.test(w) && !SHORT_WORDS.has(lw.slice(0, 4)) && !/^(That|This|But|In|On|Is|It|So|And|As|The|For|With|Such|Then|What)/.test(w)) return w;
    for (let k = 1; k < lw.length; k++) {
      const a = lw.slice(0, k), b = lw.slice(k);
      if ((SHORT_WORDS.has(a) && common(b) && b.length >= 2) || (SHORT_WORDS.has(b) && common(a) && a.length >= 3)) return `${w.slice(0, k)} ${w.slice(k)}`;
    }
    return w;
  });
}
function heFinal(t) {
  t = splitJoined(smallCaps(t));
  return t
    // a chapter's roman numeral read as figures after the name of a book: "Phil. 11. 5" → "Phil. ii. 5"
    .replace(/\b((?:[1-3] )?[A-Z][a-z]{1,6}\.,? )([1lI]{2,3}|[1lI]?v|v[1lI]{1,3}|[1lI]?x|x[1lI]{1,3})([.,;])/g, (m, b, r, p) => (/^(Ver|Chap|Part|Book|Vol|Art|No|Sect|Cap|Lib|Page)\./.test(b) ? m : b + r.replace(/[1lI]/g, 'i') + p))
    // "so" and "is" in italic, read as figures
    .replace(/([a-z,;] )80 (?=(?:it|the|is|that|far|much|many|also|great|he|they|we|doth|did|was)\b)/g, '$1so ')
    .replace(/(\b(?![Vv]er\b|[Vv]erse\b|[Cc]hap\b|[Pp]salm\b|[Pp]age\b|[Pp]art\b|[Bb]ook\b)[a-z]{2,} )18 (?=(?:a|an|the|in|it|not|no|to|of|that|this|his|our|their|one|by|so|said|called|here|there)\b)/g, '$1is ')
    .replace(/\binthe\b/g, 'in the').replace(/\bitis\b/g, 'it is').replace(/\bItis\b/g, 'It is').replace(/\bisno\b/g, 'is no').replace(/\bThisis\b/g, 'This is').replace(/\ballthings\b/g, 'all things').replace(/\bete\.(?=[\s,;:)]|$)/g, 'etc.').replace(/\bJast\b/g, 'last').replace(/“ns\.”/g, '“us.”')
    .replace(/\[(Greek|Hebrew)\]\s*\[(Greek|Hebrew)\]/g, '[$1] [$2]')
    .replace(/^[’‘]\s+/, '').replace(/(^|\s)\[\s(?=[A-Z(“])/g, '$1').replace(/^([“‘(]?)([A-Z])([A-Z]{2,})(?=[\s,;:]+[a-z])/, (m, q, a, b) => (/^(II|III|IV|VI|VII|VIII|IX|XI|XII|XIII|XIV|XV|XVI|XVII|XVIII|XIX|XX)$/.test(a + b) ? m : q + a + b.toLowerCase()))
    .replace(/\s+([,;:.!?])(?=\s|$)/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

// ───── the Exercitations (Hebrews vols. I–II) ─────
const parseRoman = (s) => { const m = /\b([IVXL]{1,7})\b/.exec(s.replace(/[lL](?=[IVX]|\b)/g, 'I')); return m ? fromRoman(m[1]) : null; };
/** Blocks → chapters: the author's dedication and prefaces, then one chapter for each Exercitation.
 *  Goold's general preface, his notes on the prefaces and his "Subsidiary notes" after the
 *  Exercitations are left out. */
function exSections(blocks, { firstEx = 1, front: frontRule = true, exByTitle = [] } = {}) {
  const out = [];
  let cur = null, n = firstEx - 1, started = false, wantTitle = false, pendingPart = [], skip = false, dedication = false, prefaces = 0, series = '';
  const open = (title, opts = {}) => { cur = { title, blocks: [], ...opts }; out.push(cur); };
  const seenHeads = new Set();
  for (const b of blocks) {
    const t = b.text;
    // the editor's summary of the doctrinal and practical observations of the whole exposition, at the end
    if (/^(Summary|Doctrinal and Practical Observations)\b/i.test(t) && b.kind === 'h' && started) break;
    // an Exercitation whose heading was lost, known by its title
    const byTitle = (exByTitle || []).find((x) => b.kind === 'h' && x.re.test(t) && n === x.n - 1);
    if (byTitle) { n = byTitle.n; open(`${series}Exercitation ${toRoman(n)}. ${byTitle.title}`, { ex: n }); wantTitle = false; seenHeads.clear(); skip = false; continue; }
    if (b.kind === 'h' && (/^Exercitations?\s+[IVXLl1]+\b/i.test(t) || /^EXERCITATION\s+\S+$/i.test(t) && t.length < 30) && !/^Exercitations\s+(on|concerning)/i.test(t)) {
      const r = parseRoman(t.toUpperCase());
      const restart = r === 1 && n > 2;
      n = r && (r === 1 && (n === 0 || restart) || r >= n + 1 && r <= n + 2) ? r : n + 1;
      if (restart) series = 'Of a Day of Sacred Rest, ';
      if (cur && cur.sabbathPreface && !cur.blocks.length) out.pop();
      open(`${series}Exercitation ${toRoman(n)}`, { ex: n });
      if (pendingPart.length) { cur.blocks.push(...pendingPart); pendingPart = []; }
      started = true; wantTitle = true; skip = false; seenHeads.clear();
      continue;
    }
    // Goold's notes after an Exercitation
    if (b.kind === 'h' && /^(Subsidiary|Supplementary)?\s*Notes?\s+on\s+Exercitation|^Subsidiary\s+Note|^Supplementary\s+Note|^By the Editor/i.test(t)) { skip = true; continue; }
    // the preface to the Exercitations on the sabbath, part way through the second volume
    if (b.kind === 'h' && started && /^To the Reader/i.test(t)) { open('Of a Day of Sacred Rest: To the Reader', { sabbathPreface: true }); wantTitle = false; skip = false; continue; }
    if (b.kind === 'h' && !pendingPart.length && /^(Exercitations|Concerning|Wherein|Together With|And Also)\b/i.test(t)) continue; // (a title page)
    if (skip) { if (b.kind === 'h' && /^Part\s+[IVXl]+/i.test(t)) skip = false; else continue; }
    if (b.kind === 'h' && wantTitle && cur && !cur.blocks.length) { cur.title += `${/\.\s/.test(cur.title) ? ' ' : '. '}${t.replace(/^[‘'“]/, '').replace(/\.$/, '')}`; continue; }
    // the dedication and Owen's prefaces (after Goold's general preface and his note on the prefaces)
    if (frontRule && b.kind === 'h' && !started) {
      if (/Right Honourable/i.test(t)) { open('Epistle Dedicatory, to Sir William Morrice'); dedication = true; continue; }
      if (/^General Preface|^Note in Regard|^Prefatory Notices/i.test(t)) { if (!dedication) cur = null; continue; }
      if ((dedication || prefaces) && /Christian\s+Reader|Preface|To the Reader/i.test(t)) {
        // only a numbered heading ("II.—TO THE CHRISTIAN READER") begins a preface: the same words alone are its salutation or running head
        if (!/^\W{0,3}(?:\S{1,6}\s*[.,]?\s*[—–-]+|\[Greek\])\s*/.test(t)) continue;
        prefaces++;
        const label = /Preface to the Reader/i.test(t) ? 'The Preface to the Reader' : /Preface/i.test(t) ? 'The Preface' : 'To the Christian Reader';
        open(`Preface ${toRoman(prefaces)}: ${label}`);
        continue;
      }
    }
    if (b.kind === 'h' && /^Part\s+[IVXl]+/i.test(t)) { pendingPart.push({ t: 'h', text: t.replace(/[.,]$/, '') }); continue; }
    if (b.kind === 'h' && pendingPart.length && !(cur && cur.blocks.length && started && !/^[A-Z][a-z]/.test(t))) { pendingPart[pendingPart.length - 1].text += `: ${t.replace(/[.,]$/, '')}`; continue; }
    if (!cur) continue;
    if (!dedication && !started && !prefaces) continue;
    // the title and the numbered argument at the head of an Exercitation: "THE CANONICAL AUTHORITY … 1. The canonical …"
    if (wantTitle && b.kind === 'p' && !/[a-z]/.test(t) && t.length < 200) { cur.title += `${/\.\s/.test(cur.title) ? ' ' : '. '}${titleCase(t.replace(/^[‘'“]/, '').replace(/[.,]$/, ''))}`; continue; }
    if (wantTitle && b.kind === 'p') {
      wantTitle = false;
      const m = /^([A-Z][A-Z ,;:’'—-]{8,}?[A-Z][.,]?)\s+(?=\d|[A-Z][a-z])(.*)$/s.exec(t);
      let rest = t;
      if (m && !/[a-z]/.test(m[1])) { if (!/\.\s/.test(cur.title)) cur.title += `. ${titleCase(m[1].replace(/[.,]$/, ''))}`; rest = m[2]; }
      cur.title = cur.title.replace(/\[\s*/g, '[').replace(/\s*\]/g, ']');
      if (rest.length < 5000 && (/\b2\.\s/.test(rest) && /\b3\.\s/.test(rest) || /^\d[\d\-–,]*\.?\s/.test(rest) && /—|\b\d+[\-–]\d+\./.test(rest) || (rest.match(/—/g) || []).length >= 2)) { cur.blocks.push({ t: 'q', text: rest }); continue; }
      if (rest !== t) { cur.blocks.push(rest); continue; }
    }
    if (b.kind === 'chapter' || b.kind === 'verse' || b.kind === 'verseText') continue;
    if (b.kind === 'h') { const k = normKey(t); if (seenHeads.has(k)) continue; seenHeads.add(k); } // (a running head)
    cur.blocks.push(b.kind === 'p' ? t : { t: b.kind, text: t });
  }
  for (const c of out) {
    // a running head read into the title: "… Sin and Grace Necessity of the Priest…"
    const m = /^((?:Of a Day of Sacred Rest, )?Exercitation [IVXL]+\. )(.*)$/.exec(c.title);
    if (m) { const k = m[2].indexOf(m[2].slice(0, 12), 12); if (k > 0) c.title = m[1] + m[2].slice(0, k).trim(); }
    c.blocks = c.blocks.filter((x) => !/^[“"]?Search the Scriptures/i.test(tx(x)));
  }
  for (const c of out) c.title = c.title.replace(/\s+/g, ' ').replace(/[.,;:]\s*$/, '').replace(/^(Of a Day of Sacred Rest, Exercitation [IVX]+)\. Concerning (a|the) Day of Sacred Rest\.?\s*/i, '$1. ');
  return out.filter((c) => c.blocks.length);
}
function buildExercitations(spec) {
  console.log(`\n▶ owen-hebrews-${spec.vol} (${spec.ia})`);
  const paras = gooldParas(spec.ia, { pages: spec.pages });
  const blocks = gooldBlocks(paras);
  const secs = exSections(blocks, spec);
  const book = { chapters: secs };
  const vocab = new Map(modernVocab());
  for (const c of book.chapters) for (const x of c.blocks) for (const w of tx(x).toLowerCase().match(/[a-z]+/g) || []) vocab.set(w, (vocab.get(w) || 0) + 0.25);
  crossCorrect(book, spec.witness, vocab);
  crossConfusables(book, spec.witness);
  crossNumbers(book, spec.witness);
  mapBlocks(book, (x) => { const t = heFinal(tx(x)); return t ? (typeof x === 'string' ? t : { ...x, text: t }) : null; });
  const chapters = book.chapters.filter((c) => c.blocks.length).map((c) => ({ title: c.title.replace(/\s+/g, ' '), blocks: c.blocks }));
  const parts = splitParts(chapters.map((c) => ({ ...c, ch: c.title.startsWith('Exercitation') ? 1 : 0 })));
  return parts.map((p, i) => {
    const id = parts.length > 1 ? `owen-hebrews-${spec.vol}-${i + 1}` : `owen-hebrews-${spec.vol}`;
    const exs = p.map((c) => (/^Exercitation ([IVXL]+)/.exec(c.title) || [])[1]).filter(Boolean);
    const range = parts.length === 1 && spec.rangeLabel || (exs.length ? `Exercitations ${exs[0]}–${exs[exs.length - 1]}` : '');
    return writeBook({
      id, title: `An Exposition of the Epistle to the Hebrews, Volume ${spec.vol}${parts.length > 1 ? `, Part ${i + 1}` : ''}: ${spec.subtitle}${range ? ` (${range})` : ''}`,
      author: 'John Owen', year: spec.year || 1668, category: 'puritan',
      description: `${spec.description(range, parts.length > 1 ? i : -1)} ${spec.descEnd || HEB_DESC_END}`,
      source: `https://archive.org/details/${spec.ia}`,
      chapters: chunkLong(p.map((c) => ({ title: c.title, blocks: c.blocks })), 90000),
      note: spec.note,
    });
  });
}

// ════════════════════════════ Part C: the Canons of Dort with the Rejection of Errors ════════════════════════════
// Thomas Scott's translation, "The Articles of the Synod of Dort, and its Rejection of Errors"
// (London, 1818), in the American edition with Samuel Miller's introduction (Philadelphia:
// Presbyterian Board of Publication, 1841). Scott translated from the Latin of the Sylloge
// Confessionum, calling each head of doctrine a "chapter". The text is rebuilt from the page
// layout of one scan (footnotes, which are Scott's, set apart and dropped) and checked word by
// word against four other scans of the same edition. Scott's remarks between the heads (his
// notes on the abridgements of Tilenus and Heylin), the list of subscribers, the sentence on the
// Remonstrants, the States General's approbation and his closing remarks are left out: only the
// canons, their rejections of errors and the conclusion are kept.
const DORT_MAIN = 'articlesofsynodo00syno_0';
const DORT_WITNESS = ['articlesofsynodo1841syno', 'articlesofsynodo00syno_1', 'articlesofsynodo00syno_2', 'articlesofsynodo0000syno'];
const DORT_HEADS = [
  { re: /^CHAPTER\s+I\.?$/, title: 'The First Head of Doctrine: Of Divine Predestination', articles: 18, errors: 9 },
  { re: /^CHAPTER\s+II\.?$/, title: 'The Second Head of Doctrine: Of the Death of Christ, and the Redemption of Men Thereby', articles: 9, errors: 7 },
  { re: /^CHAPTERS\s+III\.?\s*&\s*IV\.?$/, title: 'The Third and Fourth Heads of Doctrine: Of Man’s Corruption, and the Manner of His Conversion to God', articles: 17, errors: 9 },
  { re: /^CHAPTER\s+V\b/, title: 'The Fifth Head of Doctrine: Of the Perseverance of the Saints', articles: 15, errors: 9 },
];
function buildDort() {
  const V = modernVocab();
  const known = (w) => (V.get(w.toLowerCase()) || 0) >= 2;
  let paras = layoutText(DORT_MAIN).split(/\n\n+/);
  // Scott's footnotes and the running heads go (lines are kept until the articles are counted)
  const RUNHEAD = /^\s*(?:(?:A\s?R\s?T\s?I\s?C\s?L\s?E\s?S|AUTI\s?CLES|A\s?RTIC\s?I?ES|AR\s?TIC\s?L\s?E\s?S)\s+O\s?F\s+T\s?H\s?E|S\s?Y\s?N\s?O\s?D\s+O[FP]\s+D\s?O\s?[RE]\s?[TU]\s?T?)[.,]?\s*$|^\s*\d{1,3}\s*$/;
  // Scott marks his footnotes with * † ‡ §: a "footnote" without a mark is body text set close above them
  // (a page's footnotes carry on at the foot of the next without a mark: only a numbered article is taken back)
  const isHead = (l) => { const k = normHead(l); return RUNHEAD.test(l) || (k.length >= 9 && k.length <= 15 && !/[a-z]{2}/.test(l) && (editDistance(k, 'ARTICLESOFTHE') <= 3 || editDistance(k, 'SYNODOFDORT') <= 3)); };
  paras = paras.map((p) => (/^⟦n⟧\s*(?:Art\.\s*)?\d{1,2}\.\s+[A-Z][a-z]/.test(p) && !/(Confession|England)[.,]?\s*(Art[^\n]*)?$/.test(p) ? p.slice(3) : p))
    .filter((p) => !p.startsWith('⟦n⟧')).map((p) => p.replace(/^⟦[qv]⟧/, '').split('\n').map((l) => l.replace(/\s+(?:S\s?Y\s?N\s?O\s?D|A\s?R\s?T\s?I\s?C\s?L\s?E\s?S)\s+O[FP]\s+(?:D\s?O\s?R\s?T|T\s?H\s?E)[.,]?\s*$/, '')).filter((l) => !isHead(l)).join('\n').trim()).filter(Boolean);
  const flat = (p) => p.replace(/\s*\n\s*/g, ' ');
  const join = (t) => t.replace(/([A-Za-z]+)[-¬]\s*\n\s*([a-z]+)/g, (m, a, b) => (known(a + b) || !(known(a) && known(b)) ? a + b : `${a}-${b}`)).replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  const at = (re, from = 0) => { const i = paras.findIndex((p, k) => k >= from && re.test(flat(p))); if (i < 0) throw new Error(`canons-of-dort-full: ${re} not found after paragraph ${from}`); return i; };
  // the numbered items of a run of paragraphs, line by line: a line that begins with the next
  // number (or a misreading of it) after a line that ends a sentence starts the next item
  const NUM = /^\s*(?:Art\.\s*)?(1\s\d|l\s?\d|\d{1,2}|[LlIiS]|li)[.,]?\s+(?=\S)/;
  const items = (list, n, label) => {
    const out = [];
    const lines = list.flatMap((p) => p.split('\n').map((l, i) => ({ l, first: i === 0 })));
    let prevEnds = true;
    for (const { l, first } of lines) {
      const m = NUM.exec(l);
      const want = out.length + 1;
      const num = m && (/^\d|^l\s?\d/.test(m[1]) ? Number(m[1].replace(/\s/g, '').replace(/^l/, '1')) : null);
      if (m && want <= n && (num === want || /^\s*Who\s+(teach|usurp)/.test(l.slice(m[0].length)) || (num === null && (/^\s*(Who|They|The|But|And|That|This|God)\b/.test(l.slice(m[0].length)) || first))) && (prevEnds || first)) out.push(l.slice(m[0].length));
      else if (out.length) out[out.length - 1] += '\n' + l;
      prevEnds = /[.?!:;"”*)'’][*†‡tfX]?\s*$/.test(l);
    }
    if (process.env.DEBUG_DORT) console.log(label + '\n' + out.map((p, i) => `    ${i + 1}. ${flat(p).slice(0, 60)}`).join('\n'));
    if (out.length !== n) console.warn(`  ! canons-of-dort-full: ${label}: ${out.length} items (expected ${n})`);
    return out.map(join);
  };
  const chapters = [];
  let pos = 0;
  for (const [k, h] of DORT_HEADS.entries()) {
    const start = at(h.re, pos);
    const artEnd = at(/^These\s+\S+\s+articles\b/, start);
    const rejHead = at(/^REJECTION\s+OF\s+ERRORS/, artEnd);
    const rejIntro = at(/rejects\s+the\s+errors/, rejHead);
    const next = k + 1 < DORT_HEADS.length ? at(DORT_HEADS[k + 1].re, rejIntro) : at(/^CONCLUSION\.?$/, rejIntro);
    const firstArt = start + 1;
    let rejEnd = paras.findIndex((p, i) => i > rejIntro && i < next && /^"?\s*That we thus think and judge/.test(flat(p)));
    if (rejEnd < 0) rejEnd = next;
    const arts = items(paras.slice(firstArt, artEnd), h.articles, `${h.title}, articles`);
    const errs = items(paras.slice(rejIntro + 1, rejEnd), h.errors, `${h.title}, rejection of errors`);
    // the subscription, and Scott's note on the subscribers, follow the first head's last error
    errs[errs.length - 1] = errs[errs.length - 1].replace(/\s*[“"]?\s*That we thus think and judge[\s\S]*$/, '');
    chapters.push({ title: h.title, blocks: [
      ...arts.map((t, i) => `Article ${i + 1}. ${t}`),
      { t: 'h', text: 'Rejection of Errors' },
      join(paras[rejIntro]).replace(/^.*?(The\s+orthodox\s+doctrine)/i, '$1'),
      ...errs.map((t, i) => `${i + 1}. ${t}`),
    ] });
    pos = next;
  }
  const c0 = at(/^CONCLUSION\.?$/, pos);
  const c1 = at(/^THE\s+DECISION\s+OF\s+THE\s+SYNOD/, c0);
  const concl = [];
  for (const p0 of paras.slice(c0 + 1, c1)) {
    const p = join(p0);
    const prev = concl[concl.length - 1];
    if (prev && /[a-z]-$/.test(prev)) concl[concl.length - 1] = prev.slice(0, -1) + p;
    else if (prev && /^[a-z(]/.test(p)) concl[concl.length - 1] += ' ' + p; else concl.push(p);
  }
  chapters.push({ title: 'Conclusion', blocks: concl });
  const book = {
    // The church chose Scott's translation (with the Rejection of Errors) as the library's Canons
    // of Dort (Dec 2026), replacing the Schaff-based version built by build-library-confessions-theology.mjs.
    id: 'canons-of-dort', title: 'The Canons of Dort, with the Rejection of Errors', author: 'Synod of Dort', year: 1619, category: 'confession',
    description: 'The judgment of the Synod of Dort (1618–19) on the five points in dispute with the Remonstrants — predestination, the death of Christ, man’s corruption and conversion, and the perseverance of the saints — each head of doctrine with its articles and its rejection of errors, and the Synod’s conclusion. In Thomas Scott’s translation from the Latin (1818), from a scan of the Philadelphia edition of 1841, checked against four other copies; Scott’s notes and remarks are left out.',
    source: `https://archive.org/details/${DORT_MAIN}`, chapters,
  };
  // tidy: footnote marks, OCR slips, quotation marks
  mapBlocks(book, (x) => {
    const t = tx(x)
      .replace(/([.,;:!?)"”'’a-z])\s?[*†‡§]+(?=\s|$)/g, '$1').replace(/([.,;:!?)"”])[tfX](?=\s|$)/g, '$1').replace(/\s[*†‡§]\s/g, ' ')
      .replace(/\{/g, '(').replace(/\}/g, ')').replace(/\s+([,;:.!?)])/g, '$1').replace(/\(\s+/g, '(').replace(/\s{2,}/g, ' ')
      .replace(/(^|[\s(—])"\s*/g, '$1“').replace(/\s*"(?=[\s,.;:!?)—]|$)/g, '”').replace(/"/g, '”')
      .replace(/(^|[\s(“])'(?=\w)/g, '$1‘').replace(/'/g, '’').trim();
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  const vocab = new Map(V);
  crossCorrect(book, DORT_WITNESS, vocab);
  crossConfusables(book, DORT_WITNESS);
  ocrRepairWords(book, V);
  if (DORT_FIX.length) mapBlocks(book, (x) => { let t = tx(x); for (const [a, b] of DORT_FIX) t = t.replace(a, b); return typeof x === 'string' ? t : { ...x, text: t }; });
  writeBook(book);
}
// misreadings left after the cross-check (checked against the page images)
const DORT_FIX = [
  // a footnote (the Collect for Easter Day) run into the last error of the third and fourth heads
  [/\s*“Almighty God, we humbly beseech thee[\s\S]*$/, ''],
  [/, but the Spirit suffered them not\.$/, ', but the Spirit suffered them not.”'],
  [/Apostle, 66 All/, 'Apostle, “All'], [/souls\.J$/, 'souls.'], [/world\. t$/, 'world.'],
  // Greek, misread
  [/\(%v7tri xata Qsov — /, '([Greek] — '], [/\(\^vz<<xo\$\)/, '([Greek])'], [/\$v%ixov/, '[Greek]'], [/\(<\\v™<>t\)/, '([Greek])'], [/rtoufcrft sx6a\(Sly\./, '[Greek].'], [/\(sTtuj\^yiaav\)/, '([Greek])'],
  // Latin glosses and figures, misread (read from the page images)
  [/vita eternd donantur/, 'vita æterna donantur'], [/fabidantes/, 'fabulantes'], [/ubtrius/, 'uberioris'], [/certitadine/, 'certitudine'], [/\[multiplicem\)/, '(multiplicem)'],
  [/\(prse aliis\)\]/, '(præ aliis);'], [/\(pre aliis\)/, '(præ aliis)'], [/\(prae aliis\)/, '(præ aliis)'], [/nomi\?iatim/, 'nominatim'], [/\(nnmeris,\)/, '(numeris,)'], [/Rev\. xiii\. S\. xvii\. S\./, 'Rev. xiii. 8. xvii. 8.'],
  [/Eph\. ii\. S\./, 'Eph. ii. 8.'], [/ii\. S— 10/, 'ii. 8—10'], [/Rom\. v\. S, 9/, 'Rom. v. 8, 9'], [/peccaiwn/, 'peccatum'], [/\(Jit\)/, '(fit)'], [/vivijicatio/, 'vivificatio'], [/vere Jideles/, 'vere fideles'],
  [/concupiscent Us/, 'concupiscentiis'], [/\(nasvi\)/, '(nævi)'], [/prxstat/, 'præstat'], [/\[erutos\)/, '(erutos)'], [/\[or pursuit, studio\)/, '(or pursuit, studio)'], [/\[mater i am\)/, '(materiam)'],
  [/\(Turci\$mum:\)\\/, '(Turcismum:)'], [/\[hinc i\?ide,\)/, '(hinc inde,)'], [/ \(views intuitu\)/, ''], [/\(admit hint,\)/, '(admittunt,)'], [/\(repute\)/, '(reputet)'], [/\(pugnat eum\.\)/, '(pugnat cum,)'],
  [/(^|[\s(])[M«] (?=[A-Z])/g, '$1“'], [/\/’/g, '.”'], [/:’\^/, ':”'], [/:’5/, ':”'], [/heaven\. “Luke/, 'heaven.” Luke'], [/is death\. “$/, 'is death.”'], [/2 Thess\. i\. 1 1\./, '2 Thess. i. 11.'],
  [/Ps\. ex\. 4/, 'Ps. cx. 4'], [/1 John hi\. 9/, '1 John iii. 9'], [/\bMatt, /g, 'Matt. '], [/“0 (man|Father)/g, '“O $1'], [/, 0 Father/, ', O Father'], [/By-nature/, 'By nature'], [/Holy- Spirit/, 'Holy Spirit'], [/doublings/, 'doubtings'], [/run neth/, 'runneth'],
  [/sin\. and born/, 'sin, and born'], [/strength, But God/, 'strength. But God'], [/perseverence/, 'perseverance'], [/&c$/, '&c.'], [/Pelagianism,$/, 'Pelagianism.'], [/before hand/, 'beforehand'],
];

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

if (process.env.DUMP_GOOLD) {
  const [id, range] = process.env.DUMP_GOOLD.split(':');
  const ps = gooldParas(id, range ? { pages: range.split('-').map(Number) } : {});
  writeFileSync(join(WORK, `${id}.goold.txt`), ps.map((x) => `[${x.kind} p${x.page}] ${x.lines.join(' / ')}`).join('\n'));
  writeFileSync(join(WORK, `${id}.blocks.txt`), gooldBlocks(ps).map((x) => `[${x.kind}] ${x.text}`).join('\n\n'));
  process.exit(0);
}
if (DUMP) {
  const [id, range, reocr] = DUMP.split(':');
  const out = join(WORK, `${id}.layout.txt`);
  const o = range ? { pages: range.split('-').map(Number) } : {};
  if (reocr) o.pageData = reocrPages(id);
  writeFileSync(out, layoutText(id, o));
  console.log(out);
  process.exit(0);
}
runCcelBooks();
const HEB_INTRO = 'Owen’s great exposition of Hebrews, verse by verse: the Greek and the ancient versions weighed word by word, Owen’s own translation, the exposition, and the doctrines and observations drawn from each verse.';
const TEGG_END = 'Goold’s volume is not to be had in a scan, so this is from a scan of the London edition of 1840 (Thomas Tegg), which prints the same text, checked against a second copy.';
const HEBREWS = [
  { vol: 3, year: 1668, ia: 'worksofjohnowend0020owen', firstChapter: 1, witness: ['worksofjohnowend0020owen', 'owensworks20owenuoft', 'expositionofepis184002owen'],
    description: (r, i) => `${HEB_INTRO} Volume 3${i >= 0 ? `, Part ${i + 1}` : ''} (${r}): ${[
      'God’s speaking of old in the prophets and now in the Son, heir and maker of all, the brightness of his glory and upholder of all things, his purging of our sins and his exaltation, and his pre-eminence above the angels, ministering spirits to the heirs of salvation.',
      'the warning not to neglect so great salvation, the world to come put in subjection to the Son, his humiliation and sufferings, the captain of salvation made perfect through sufferings, his taking part of flesh and blood to destroy the devil, his being made like his brethren as a merciful and faithful high priest, and Christ faithful over the house of God as a Son.',
    ][Math.max(0, i)]}`,
    note: 'Goold vol. XX; second copy: the 1862 Edinburgh issue of the same edition (T. & T. Clark); also checked against the 1840 London edition' },
  { vol: 4, year: 1674, ia: 'worksofjohnowend0021owen', firstChapter: 3, firstVerse: 7, witness: ['worksofjohnowend0021owen', 'expositionofepis184002owen', 'expositionofepis184003owen'],
    description: (r, i) => `${HEB_INTRO} Volume 4${i >= 0 ? `, Part ${i + 1}` : ''} (${r}): ${[
      'the warning from Israel’s unbelief in the wilderness, “To-day if ye will hear his voice,” the danger of an evil heart of unbelief and the deceitfulness of sin, the call to exhort one another daily, the promise of entering into God’s rest left to us, and the rest of God from the creation.',
      'the rest that remains for the people of God, the call to labour to enter into it, the power of the word of God, our great high priest touched with the feeling of our infirmities and the throne of grace, the qualifications and call of a high priest, Christ called a priest after the order of Melchizedek, his prayers and tears in the days of his flesh, and the dullness of the Hebrews in hearing.',
    ][Math.max(0, i)]}`,
    descEnd: 'From a scan of Goold’s edition (Edinburgh, 1854–55), checked against the 1840 London edition (no second scan of Goold’s volume is to be had).',
    note: 'Goold vol. XXI; no second scan of the Goold volume: checked against the 1840 London edition' },
  { vol: 5, year: 1680, ia: 'expositionofepis184003owen', pages: [168, 684], firstChapter: 6, lastChapter: 7, verseParas: true, requireChapter: true, witness: ['expositionofepis184003owen'],
    description: (r, i) => `${HEB_INTRO} Volume 5${i >= 0 ? `, Part ${i + 1}` : ''} (${r}): ${[
      'leaving the first principles to go on to perfection, the six foundation doctrines, the warning against falling away after being enlightened, the better things that accompany salvation, the faithfulness of God who will not forget the work of love, and the promise to Abraham confirmed by an oath, the hope that is the anchor of the soul.',
      'Melchizedek, king of righteousness and priest of the most high God, his greatness above Abraham and Levi, the change of the priesthood and of the law, Christ a priest for ever by an oath, the surety of a better testament, his unchangeable priesthood and his intercession, able to save to the uttermost, a high priest holy, harmless and undefiled.',
    ][Math.max(0, i)]}`,
    descEnd: 'From a scan of the 1840 London (Tegg) edition; no second copy was available to check against.',
    note: 'Goold vol. XXII is not on archive.org: built from the 1840 London (Tegg) edition, vol. III, read again with Tesseract and checked against archive.org\'s own reading of the same scan' },
  { vol: 6, year: 1680, ia: 'worksofjohnowend0023owen', firstChapter: 8, witness: ['worksofjohnowend0023owen', 'expositionofepis184003owen', 'vindicationofdis00walk'],
    description: (r, i) => `${HEB_INTRO} Volume 6${i >= 0 ? `, Part ${i + 1}` : ''} (${r}): ${[
      'Christ the minister of the sanctuary and of the true tabernacle, the pattern shown in the mount, the better covenant established upon better promises, the new covenant of Jeremiah 31 opened at length, the first tabernacle and its furniture, the service of the priests and of the high priest, and Christ come a high priest of good things to come, entering by his own blood into the holy place.',
      'the blood of Christ that purges the conscience, the mediator of the new testament, the necessity of his death and of the shedding of blood, his entrance into heaven itself and his one offering, the shadow of the law and the will of God done in the body of Christ, boldness to enter the holiest by his blood, the warning against sinning wilfully, and the call to remember former days and to live by faith.',
    ][Math.max(0, i)]}`,
    descEnd: 'From a scan of Goold’s edition (Edinburgh, 1854–55), checked against the 1840 London edition (no second scan of Goold’s volume is to be had).',
    note: 'Goold vol. XXIII; no second scan of the Goold volume: checked against the 1840 London edition' },
  { vol: 7, ia: 'vindicationofdis00walk', pages: [390, 815], firstChapter: 11, verseParas: true, requireChapter: true, witness: ['vindicationofdis00walk', 'anexpositionepi01unkngoog'], year: 1684,
    description: (r, i) => `${HEB_INTRO} Volume 7${i >= 0 ? `, Part ${i + 1}` : ''} (${r}): ${[
      'the nature of faith, “the substance of things hoped for,” and its works in the elders from Abel, Enoch and Noah, through Abraham, Isaac, Jacob and Joseph, to Moses, the passage of the Red Sea, Rahab, and the judges, kings and prophets who through faith subdued kingdoms and were tortured, not accepting deliverance.',
      'the race set before us, looking unto Jesus, the fatherly chastening of God, the call to follow peace and holiness, the warning from Esau, mount Sinai and mount Zion, the shaking of heaven and earth and the kingdom that cannot be moved, and the closing exhortations to brotherly love, contentment, remembrance of those who rule, steadfastness in grace, bearing Christ’s reproach without the camp, the sacrifice of praise, and the apostle’s prayer to the God of peace.',
    ][Math.max(0, i)]}`,
    descEnd: TEGG_END,
    note: 'Goold vol. XXIV is not on archive.org: built from the 1840 London (Tegg) edition, vol. IV, and checked against a second copy of it' },
];
const EXERCITATIONS = [
  { vol: 1, year: 1668, ia: 'worksofjohnowend0018owen', subtitle: 'Exercitations on the Epistle and on the Messiah', witness: ['worksofjohnowend0018owen', 'expositionofepis184001owen'],
    description: (r, i) => `The preliminary Exercitations to Owen’s Hebrews${i >= 0 ? `, Part ${i + 1}` : ''} (${r}): ${[
      'Owen’s dedication and his five prefaces to the four folio volumes of the work; then the canonical authority, writer, time and language of the epistle, its citations of the Old Testament, the oneness of the church and the Jewish division of the Old Testament, and the promises of the Messiah given of old, vindicated against the Jews.',
      'the proof that the Messiah is come, from Haggai, Malachi and Daniel’s weeks; Jesus of Nazareth proved the only true Messiah and the objections of the Jews answered; and the state and institutions of the Jewish church referred to in the epistle — the law and its sanction, the tabernacle and ark, the priesthood and the sacrifices.',
    ][Math.max(0, i)]}`,
    descEnd: 'From a scan of Goold’s edition (Edinburgh, 1854–55), checked against the 1840 London edition (no second scan of Goold’s volume is to be had).',
    note: 'Goold vol. XVIII; no second scan of the Goold volume: checked against the 1840 London edition' },
  { vol: 2, year: 1674, firstEx: 25, rangeLabel: 'Exercitations XXV–XXXIV, and Exercitations I–VI on the Sabbath', exByTitle: [{ re: /^The Practical Observance of the Lord’s Day$/, n: 6, title: 'The Practical Observance of the Lord’s Day' }], ia: 'worksofjohnowend0019owen', subtitle: 'The Priesthood of Christ and the Day of Sacred Rest', witness: ['worksofjohnowend0019owen', 'owensworks19owenuoft', 'worksjohnowenvo03unkngoog'],
    description: (r) => `The later Exercitations to Owen’s Hebrews (${r}): the original, nature and discharge of the priesthood of Christ, the covenant of the Redeemer and his call to the office, against the Socinians; and the original, nature, use and continuance of a day of sacred rest.`,
    note: 'Goold vol. XIX; second copies: the 1862 Edinburgh issue (T. & T. Clark) and a second 1854 copy' },
];
const vIds = (v) => [`owen-hebrews-${v.vol}`, `owen-hebrews-${v.vol}-1`, `owen-hebrews-${v.vol}-2`, `owen-hebrews-${v.vol}-3`];
const hasPages = (v) => existsSync(join(RAW, 'reocr', v.ia)) || !process.env.NO_OCR;
if (PARTS.includes('a')) {
  for (const v of HEBREWS) if ((!ONLY || vIds(v).some((id) => ONLY.includes(id))) && hasPages(v)) buildHebrewsVolume(v);
  for (const v of EXERCITATIONS) if ((!ONLY || vIds(v).some((id) => ONLY.includes(id))) && hasPages(v)) buildExercitations(v);
}
if (PARTS.includes('c') && (!ONLY || ONLY.includes('canons-of-dort') || ONLY.includes('canons-of-dort-full'))) { console.log('\n▶ canons-of-dort'); buildDort(); }
console.log('\n' + summary.map((s) => `${s.id}: ${s.chapters} chapters, ${s.kb.toFixed(0)} KB, ${s.words} words${s.note ? ' — ' + s.note : ''}`).join('\n'));
