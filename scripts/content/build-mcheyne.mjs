#!/usr/bin/env node
/**
 * Build Robert Murray M'Cheyne's Bible reading calendar (1842) as content/plans/mcheyne.json.
 *
 * Three independent machine-readable transcriptions of the public-domain calendar are read,
 * and every reading is decided by majority vote (at least 2 of 3 must agree exactly):
 *   A. AndBible reading plan (OSIS refs, one line per day)
 *      https://raw.githubusercontent.com/AndBible/and-bible/HEAD/app/src/main/assets/readingplan/y1ot1nt2_mcheyne.properties
 *   B. SIL ptx2pdf M'Cheyne module (USFM codes, one table row per day)
 *      https://raw.githubusercontent.com/sillsdev/ptx2pdf/HEAD/resources/modules/mcheyne.sfm
 *   C. BibleGateway's M'Cheyne plan, month calendar pages (data-osis / data-ref_display attributes)
 *      https://www.biblegateway.com/reading-plans/mcheyne/2010/<MM>/15   (2010 = non-leap year; 12 pages)
 * Readings where one source was out-voted are printed at the end of the build.
 *
 * Columns: the calendar's four daily readings in M'Cheyne's order —
 *   Family (two readings, for household worship) then Secret (two, for private reading).
 *
 * Reading objects follow docs/CONTENT_FORMAT.md:
 *   { track, label, book, chapter, [startVerse], [endChapter], [endVerse] }
 *   - "Genesis 9-10"            → chapter 9, endChapter 10
 *   - "Psalm 119:1-24"          → chapter 119, startVerse 1, endVerse 24
 *   - "Deuteronomy 27:1-28:19"  → chapter 27, startVerse 1, endChapter 28, endVerse 19
 *     (with both endChapter and endVerse present, endVerse is a verse of endChapter)
 *   - Aug 8 "Jeremiah 36, 45" (two non-adjacent chapters in one reading, as M'Cheyne printed it)
 *     → chapter 36 plus  "extra": [{ "book": "JER", "chapter": 45 }]
 *
 * Every reading is validated against the KJV files in content/bible/kjv (run build-kjv.mjs first),
 * and coverage is reported (OT once; NT and Psalms twice).
 *
 * Usage: node scripts/content/build-mcheyne.mjs [rawDir] [--refresh]
 *   rawDir defaults to $MCHEYNE_RAW_DIR or <os tmpdir>/raw-mcheyne. Downloads are cached there;
 *   they are untrusted data and are only parsed as text.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ANDBIBLE_URL =
  'https://raw.githubusercontent.com/AndBible/and-bible/HEAD/app/src/main/assets/readingplan/y1ot1nt2_mcheyne.properties';
const SIL_URL = 'https://raw.githubusercontent.com/sillsdev/ptx2pdf/HEAD/resources/modules/mcheyne.sfm';
const BG_URL = (mm) => `https://www.biblegateway.com/reading-plans/mcheyne/2010/${mm}/15?version=KJV`;
const BG_PLAN_URL = 'https://www.biblegateway.com/reading-plans/mcheyne/';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const KJV_DIR = path.join(ROOT, 'content', 'bible', 'kjv');
const OUT = path.join(ROOT, 'content', 'plans', 'mcheyne.json');

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const rawDir = path.resolve(
  args.find((a) => !a.startsWith('--')) || process.env.MCHEYNE_RAW_DIR || path.join(os.tmpdir(), 'raw-mcheyne'),
);

const OSIS_TO_USFM = {
  Gen: 'GEN', Exod: 'EXO', Lev: 'LEV', Num: 'NUM', Deut: 'DEU', Josh: 'JOS', Judg: 'JDG', Ruth: 'RUT',
  '1Sam': '1SA', '2Sam': '2SA', '1Kgs': '1KI', '2Kgs': '2KI', '1Chr': '1CH', '2Chr': '2CH', Ezra: 'EZR',
  Neh: 'NEH', Esth: 'EST', Job: 'JOB', Ps: 'PSA', Prov: 'PRO', Eccl: 'ECC', Song: 'SNG', Isa: 'ISA',
  Jer: 'JER', Lam: 'LAM', Ezek: 'EZK', Dan: 'DAN', Hos: 'HOS', Joel: 'JOL', Amos: 'AMO', Obad: 'OBA',
  Jonah: 'JON', Mic: 'MIC', Nah: 'NAM', Hab: 'HAB', Zeph: 'ZEP', Hag: 'HAG', Zech: 'ZEC', Mal: 'MAL',
  Matt: 'MAT', Mark: 'MRK', Luke: 'LUK', John: 'JHN', Acts: 'ACT', Rom: 'ROM', '1Cor': '1CO', '2Cor': '2CO',
  Gal: 'GAL', Eph: 'EPH', Phil: 'PHP', Col: 'COL', '1Thess': '1TH', '2Thess': '2TH', '1Tim': '1TI',
  '2Tim': '2TI', Titus: 'TIT', Phlm: 'PHM', Heb: 'HEB', Jas: 'JAS', '1Pet': '1PE', '2Pet': '2PE',
  '1John': '1JN', '2John': '2JN', '3John': '3JN', Jude: 'JUD', Rev: 'REV',
};

const TRACKS = [
  { id: 'family1', label: 'Family' },
  { id: 'family2', label: 'Family' },
  { id: 'secret1', label: 'Secret' },
  { id: 'secret2', label: 'Secret' },
];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const dayOfYear = (m, d) => MONTH_DAYS.slice(0, m - 1).reduce((a, b) => a + b, 0) + d;

async function getRaw(url, name) {
  const file = path.join(rawDir, name);
  if (refresh || !fs.existsSync(file)) {
    const res = await fetch(url, { headers: { 'User-Agent': 'content-build-script' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    fs.writeFileSync(file, await res.text());
  }
  return fs.readFileSync(file, 'utf8');
}

/** Canonical form: {book, chapter, startVerse?, endChapter?, endVerse?, extra?}. */
function normalise(r) {
  const out = { book: r.book, chapter: r.chapter };
  let { startVerse, endChapter, endVerse } = r;
  if (endChapter === r.chapter) endChapter = undefined;
  if (endVerse !== undefined && startVerse === undefined) startVerse = 1;
  if (startVerse !== undefined && endVerse === undefined && endChapter === undefined) endVerse = startVerse;
  if (startVerse !== undefined) out.startVerse = startVerse;
  if (endChapter !== undefined) out.endChapter = endChapter;
  if (endVerse !== undefined) out.endVerse = endVerse;
  if (r.extra?.length) out.extra = r.extra.map(normalise);
  return out;
}
const key = (r) => JSON.stringify(normalise(r));

/** "Deut.27-Deut.28.19" / "Ps.119.1-Ps.119.24" / "Phlm" (bare book = whole one-chapter book). */
function parseOsisRange(tok, where) {
  const [a, b, more] = tok.trim().split('-');
  if (more !== undefined) throw new Error(`${where}: cannot parse "${tok}"`);
  const ref = (s) => {
    const p = /^([1-3]?[A-Za-z]+)(?:\.(\d+)(?:\.(\d+))?)?$/.exec(s);
    if (!p || !OSIS_TO_USFM[p[1]]) throw new Error(`${where}: cannot parse "${tok}"`);
    return { book: OSIS_TO_USFM[p[1]], ch: p[2] ? Number(p[2]) : 1, v: p[3] ? Number(p[3]) : undefined };
  };
  const s = ref(a);
  const r = { book: s.book, chapter: s.ch, startVerse: s.v };
  if (b) {
    const e = ref(b);
    if (e.book !== s.book) throw new Error(`${where}: cross-book range "${tok}"`);
    r.endChapter = e.ch;
    r.endVerse = e.v;
  }
  return r;
}

// A. AndBible: "173=Deut.27-Deut.28.19, Ps.119.1-Ps.119.24, Isa.54, Matt.2"
function parseAndBible(text) {
  const days = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d+)=(.*)$/.exec(line.trim());
    if (!m) continue;
    const n = Number(m[1]);
    if (n !== days.length + 1) throw new Error(`AndBible: day ${n} out of order`);
    days.push(m[2].split(',').map((tok) => parseOsisRange(tok, `AndBible day ${n}`)));
  }
  return days;
}

// B. SIL: "\tr \tc1 22 \tc2 $a(DEU 27:1-28:19) \tc3 $a(PSA 119:1-24) \tc4 $a(ISA 54) \tc5 $a(MAT 2)"
function parseSil(text) {
  const days = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('\\tr ')) continue;
    const refs = [...line.matchAll(/\$a\(([1-3A-Z]{3}) ([0-9:,-]+)\)/g)];
    if (refs.length !== 4) throw new Error(`SIL: expected 4 readings in "${line}"`);
    days.push(
      refs.map(([, book, fullSpec]) => {
        // "36,45" = chapter 36 plus the separate chapter 45
        const [spec, ...extraChapters] = fullSpec.split(',');
        const [a, b] = spec.split('-');
        const [sc, sv] = a.split(':').map(Number);
        const r = { book, chapter: sc, startVerse: sv };
        if (b !== undefined) {
          if (b.includes(':')) {
            const [ec, ev] = b.split(':').map(Number);
            r.endChapter = ec;
            r.endVerse = ev;
          } else if (sv !== undefined) r.endVerse = Number(b);
          else r.endChapter = Number(b);
        }
        if (extraChapters.length) r.extra = extraChapters.map((c) => ({ book, chapter: Number(c) }));
        return r;
      }),
    );
  }
  return days;
}

// C. BibleGateway calendar cells:
//   data-ref_display="Family: Ruth 1; Acts 26. Secret: Jeremiah 36; 45; Psalm 9."
//   data-osis="Ruth.1,Acts.26,Jer.36,Jer.45,Ps.9"  …  href="/reading-plans/mcheyne/2010/08/08…"
// A display segment that is only a number ("45") continues the previous reading's book,
// so its OSIS item becomes an `extra` of that reading.
function parseBibleGateway(pages) {
  const byDay = new Map();
  const re =
    /data-ref_display="([^"]*)" data-osis="([^"]*)"[^>]*href="\/reading-plans\/mcheyne\/2010\/(\d+)\/(\d+)/g;
  for (const html of pages) {
    for (const m of html.matchAll(re)) {
      const doy = dayOfYear(Number(m[3]), Number(m[4]));
      const where = `BibleGateway day ${doy}`;
      const osis = m[2].split(',');
      const segs = m[1]
        .replace(/&[a-z]+;/g, '-')
        .split(/(?:Family|Secret):/)
        .flatMap((part) => part.replace(/\.\s*$/, '').split(';'))
        .map((s) => s.trim())
        .filter(Boolean);
      if (segs.length !== osis.length) throw new Error(`${where}: display/osis mismatch`);
      const readings = [];
      segs.forEach((seg, i) => {
        const r = parseOsisRange(osis[i], where);
        if (/^[\d:-]+$/.test(seg) && readings.length) (readings.at(-1).extra ??= []).push(r);
        else readings.push(r);
      });
      byDay.set(doy, readings);
    }
  }
  return Array.from({ length: 365 }, (_, i) => {
    if (!byDay.has(i + 1)) throw new Error(`BibleGateway: missing day ${i + 1}`);
    return byDay.get(i + 1);
  });
}

function loadKjv() {
  const meta = JSON.parse(fs.readFileSync(path.join(KJV_DIR, 'meta.json'), 'utf8'));
  const verses = {};
  const names = {};
  for (const b of meta.books) {
    names[b.id] = b.name;
    verses[b.id] = JSON.parse(fs.readFileSync(path.join(KJV_DIR, 'books', `${b.id}.json`), 'utf8')).chapters.map(
      (c) => c.length,
    );
  }
  return { verses, names, nt: new Set(meta.books.filter((b) => b.testament === 'NT').map((b) => b.id)) };
}

function label(r, names) {
  let name = names[r.book];
  const multiChapter = r.endChapter !== undefined;
  if (r.book === 'PSA') name = multiChapter ? 'Psalms' : 'Psalm';
  let ref;
  if (!multiChapter && r.startVerse === undefined) ref = `${r.chapter}`;
  else if (!multiChapter) ref = `${r.chapter}:${r.startVerse}-${r.endVerse}`;
  else if (r.endVerse === undefined) ref = `${r.chapter}-${r.endChapter}`;
  else ref = `${r.chapter}:${r.startVerse}-${r.endChapter}:${r.endVerse}`;
  for (const x of r.extra ?? []) ref += `, ${x.chapter}`;
  return `${name} ${ref}`;
}

function validate(r, kjv, where) {
  const ch = kjv.verses[r.book];
  if (!ch) return [`${where}: unknown book ${r.book}`];
  const errs = [];
  const last = r.endChapter ?? r.chapter;
  if (r.chapter < 1 || r.chapter > ch.length) errs.push(`${where}: ${r.book} has no chapter ${r.chapter}`);
  if (last < r.chapter || last > ch.length) errs.push(`${where}: bad endChapter ${last}`);
  if (r.startVerse !== undefined && (r.startVerse < 1 || r.startVerse > ch[r.chapter - 1]))
    errs.push(`${where}: ${r.book} ${r.chapter} has no verse ${r.startVerse}`);
  if (r.endVerse !== undefined && (r.endVerse < 1 || r.endVerse > ch[last - 1]))
    errs.push(`${where}: ${r.book} ${last} has no verse ${r.endVerse}`);
  if (r.endChapter === undefined && r.startVerse !== undefined && r.endVerse < r.startVerse)
    errs.push(`${where}: verse range reversed`);
  for (const x of r.extra ?? []) errs.push(...validate(x, kjv, `${where} (extra)`));
  return errs;
}

/** How many times each verse is read: OT should be 1×, NT and Psalms 2×. */
function coverage(days, kjv) {
  const hits = {};
  const add = (r) => {
    const lastCh = r.endChapter ?? r.chapter;
    for (let c = r.chapter; c <= lastCh; c++) {
      const from = c === r.chapter && r.startVerse ? r.startVerse : 1;
      const to = c === lastCh && r.endVerse ? r.endVerse : kjv.verses[r.book][c - 1];
      for (let v = from; v <= to; v++) hits[`${r.book} ${c}:${v}`] = (hits[`${r.book} ${c}:${v}`] || 0) + 1;
    }
    (r.extra ?? []).forEach(add);
  };
  days.forEach((d) => d.readings.forEach(add));
  const summary = {};
  const odd = [];
  for (const [b, chs] of Object.entries(kjv.verses)) {
    const grp = b === 'PSA' || kjv.nt.has(b) ? 'NT+Psalms' : 'OT excl. Psalms';
    const want = grp === 'NT+Psalms' ? 2 : 1;
    chs.forEach((n, ci) => {
      for (let v = 1; v <= n; v++) {
        const h = hits[`${b} ${ci + 1}:${v}`] || 0;
        summary[grp] ??= {};
        summary[grp][`${h}x`] = (summary[grp][`${h}x`] || 0) + 1;
        if (h !== want) odd.push(`${b} ${ci + 1}:${v} read ${h}x`);
      }
    });
  }
  return { summary, odd };
}

async function main() {
  fs.mkdirSync(rawDir, { recursive: true });
  const srcA = parseAndBible(await getRaw(ANDBIBLE_URL, 'andbible_mcheyne.properties'));
  const srcB = parseSil(await getRaw(SIL_URL, 'sillsdev_mcheyne.sfm'));
  const bgPages = [];
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    bgPages.push(await getRaw(BG_URL(mm), `biblegateway-2010-${mm}.html`));
  }
  const srcC = parseBibleGateway(bgPages);
  const sources = [
    ['AndBible', srcA],
    ['SIL', srcB],
    ['BibleGateway', srcC],
  ];
  for (const [name, s] of sources) if (s.length !== 365) throw new Error(`${name} has ${s.length} days`);

  const kjv = loadKjv();
  const problems = [];
  const outvoted = [];
  const days = [];
  let month = 1;
  let date = 1;
  for (let i = 0; i < 365; i++) {
    const readings = [];
    for (let j = 0; j < 4; j++) {
      const where = `day ${i + 1} (${month}/${date}) reading ${j + 1}`;
      const votes = new Map();
      for (const [name, s] of sources) {
        if (s[i].length !== 4) problems.push(`${where}: ${name} has ${s[i].length} readings`);
        if (!s[i][j]) continue;
        const k = key(s[i][j]);
        votes.set(k, [...(votes.get(k) ?? []), name]);
      }
      const [winner, voters] = [...votes.entries()].sort((a, b) => b[1].length - a[1].length)[0];
      if (voters.length < 2) {
        problems.push(`${where}: no majority: ${[...votes].map(([k, v]) => `${v}=${k}`).join(' ')}`);
        continue;
      }
      for (const [k, v] of votes) if (k !== winner) outvoted.push(`${where}: ${v.join('+')} said ${k}; used ${winner}`);
      const r = JSON.parse(winner);
      problems.push(...validate(r, kjv, where));
      const { extra, ...rest } = r;
      readings.push({ track: TRACKS[j].id, label: label(r, kjv.names), ...rest, ...(extra ? { extra } : {}) });
    }
    days.push({ day: i + 1, month, date, readings });
    if (++date > MONTH_DAYS[month - 1]) {
      month++;
      date = 1;
    }
  }

  if (problems.length) {
    console.error(problems.join('\n'));
    throw new Error(`${problems.length} problem(s)`);
  }

  const plan = {
    id: 'mcheyne',
    title: "M'Cheyne Bible Reading Calendar",
    author: "Robert Murray M'Cheyne",
    description:
      "Robert Murray M'Cheyne's 1842 calendar for daily reading of the Scriptures: four chapters a day, " +
      'two for family worship and two for private ("secret") reading, taking the reader through the ' +
      'Old Testament once and the New Testament and Psalms twice in a year.',
    source: BG_PLAN_URL,
    sources: [ANDBIBLE_URL, SIL_URL, BG_PLAN_URL],
    license: 'public-domain',
    tracks: TRACKS,
    days,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(plan, null, 1) + '\n');

  const all = days.flatMap((d) => d.readings);
  console.log(
    `days=${days.length} readings=${all.length} withVerses=${all.filter((r) => r.startVerse).length} ` +
      `multiChapter=${all.filter((r) => r.endChapter).length} withExtra=${all.filter((r) => r.extra).length}`,
  );
  console.log('Jan 1:', days[0].readings.map((r) => r.label).join(' | '));
  console.log('Dec 31:', days[364].readings.map((r) => r.label).join(' | '));
  const cov = coverage(days, kjv);
  console.log('coverage (verses by times read):', JSON.stringify(cov.summary));
  if (cov.odd.length) console.log(`coverage exceptions (${cov.odd.length}):\n  ` + cov.odd.slice(0, 50).join('\n  '));
  console.log(`out-voted source readings (${outvoted.length}):\n  ` + outvoted.join('\n  '));
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
