#!/usr/bin/env node
/**
 * build-library-prayer.mjs — Library books on prayer:
 *
 *   • spurgeon-sermons-on-prayer — a new selection of C. H. Spurgeon's sermons on prayer from
 *     the Metropolitan Tabernacle Pulpit, one chapter per sermon, in order of publication.
 *   • E. M. Bounds's books on prayer, from CCEL (bounds-*).
 *
 *   node scripts/content/build-library-prayer.mjs [rawDir] [--only id,id] [--out-dir dir] [--verbose]
 *
 *   rawDir      where downloads are kept (default .cache/raw-books-12); missing files are
 *               downloaded there first (CCEL ThML → ccel/, archive.org OCR text → ia/).
 *               Everything in it is treated as data only.
 *   --only      build only these book ids
 *   --out-dir   write the .book files here instead of content/library (for checking)
 *   --verbose   print every OCR correction made in the Spurgeon sermons taken from scans
 *
 * Spurgeon: the sermons come from two kinds of source.
 *   ccel  Most of CCEL's Metropolitan Tabernacle Pulpit volumes (spurgeon/sermons07 … 63) are NOT
 *         the sermons as printed but a modernised adaptation ("thee/thou" → "you", "Holy Ghost" →
 *         "Holy Spirit", capitalised divine pronouns, "Brothers and Sisters", bracketed editorial
 *         notes pointing to spurgeongems.org). Only sermons that CCEL transcribed from the printed
 *         text (old spelling and pronouns, "Portion of Scripture read before sermon" note) are
 *         taken from CCEL; they are converted with ccel-to-library.mjs --sermons, like
 *         spurgeon-sermons-vol-1…6.
 *   ocr   Other sermons are read from archive.org scans of the original Passmore & Alabaster
 *         volumes (pre-1928 printings). CCEL's modernised text of the same sermon is used only as
 *         a guide: to find the sermon in the scan, to restore its paragraph breaks, and to mend
 *         words the OCR misread (a scan word that is not an English word is replaced by the
 *         CCEL word, or by its old form — "you" → "thee", "has" → "hath" — whichever is nearer
 *         to what the scan shows). Words the scan reads as real words are kept as printed.
 *         The sermon's text (sig) and date line are written out by hand in SERMONS below.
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
function takeOpt(name, hasValue = true) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = hasValue ? argv[i + 1] : true;
  argv.splice(i, hasValue ? 2 : 1);
  return v;
}
const ONLY = takeOpt('--only')?.split(',') || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const VERBOSE = !!takeOpt('--verbose', false);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-12'));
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
const iaSrc = (id) => rawPath(`ia/${id}.txt`, `https://archive.org/download/${id}/${id}_djvu.txt`);

// ───────────────────────────── shared helpers ─────────────────────────────
const textOf = (x) => (typeof x === 'string' ? x : x.text);
function mapBlocks(b, fn) {
  for (const c of b.chapters) c.blocks = c.blocks.flatMap((x) => { const r = fn(x, c); return r == null ? [] : r; });
}
function readJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
const ROMAN_RE = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'unto', 'upon', 'with']);
function titleCase(s) {
  return s.toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w)) return w;
    const core = w.replace(/^[^a-z]+|[^a-z]+$/g, '');
    if (core && ROMAN_RE.test(core.toUpperCase()) && core.length <= 5 && !['mix', 'dim', 'mild', 'ill', 'civil', 'lid', 'did'].includes(core)) return w.toUpperCase();
    if (i > 0 && SMALL.has(core)) return w;
    return w.replace(/[a-z]/, (c) => c.toUpperCase());
  }).join('').replace(/’S\b/g, '’s');
}
const isCaps = (s) => /[A-Z]{2}/.test(s) && !/[a-z]/.test(s);
/** Straight quotes → typographic. */
function smartQuotes(s) {
  return s
    .replace(/(^|[\s(\[—–-])"(?=\S)/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s(\[—–-])'(?=\S)/g, '$1‘').replace(/'/g, '’');
}
function editDistance(a, b, max = 99) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > max) return max + 1;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= n; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[n];
}
function checkBook(b) {
  const problems = [];
  for (const c of b.chapters) {
    if (!c.blocks.length) problems.push(`empty chapter "${c.title}"`);
    for (const x of c.blocks) {
      const t = textOf(x);
      if (!t || !t.trim()) problems.push(`empty block in "${c.title}"`);
      else if (/<\/?[a-z][^>]*>/i.test(t)) problems.push(`markup in "${c.title}": ${t.slice(0, 60)}`);
      else if (/\u0000|�|\s--\s|\[\s*see sermon|spurgeongems|ccel/i.test(t)) problems.push(`junk in "${c.title}": ${t.slice(0, 80)}`);
    }
  }
  if (problems.length) console.warn('  ! ' + problems.slice(0, 12).join('\n  ! '));
}
function writeBook(book) {
  checkBook(book);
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
/** Convert a CCEL work with ccel-to-library.mjs and return the parsed book. */
function ccelBook(work, flags, tag) {
  const out = join(RAW, 'work', `${tag}.book`);
  mkdirSync(dirname(out), { recursive: true });
  execFileSync('node', [CCEL, ccelSrc(work), '--id', tag, '--out', out, ...flags], { stdio: ['ignore', 'ignore', 'inherit'] });
  return readJson(out);
}

// ═════════════════════════════ E. M. Bounds (CCEL) ═════════════════════════════
// Copyright: Bounds died in 1913; most of these were edited from his manuscripts by Homer W. Hodge
// and published after his death. Those first published in the US in or before 1928 are public
// domain. The Necessity of Prayer (1929) and The Weapon of Prayer (1931) are included because no
// renewal of their copyrights appears in the Copyright Office's renewal records for 1950–1977
// (Project Gutenberg's transcription, eBook #11800: no entry under Bounds, Hodge or either title),
// so their copyrights lapsed after 28 years.
const BOUNDS_TAIL = (year) => `First published in ${year}; as transcribed by CCEL.`;
const BOUNDS = [
  {
    id: 'bounds-power-through-prayer', work: 'bounds/power', title: 'Power Through Prayer', year: 1907, keepFront: true,
    description: `Bounds's best-known book, written for preachers but searching for every Christian: the Church is looking for better methods, God is looking for better men — men of prayer. Twenty short chapters on prayer as the secret of a holy life and a fruitful ministry, each opening with words from praying men of the past. First published in 1907 (as Preacher and Prayer); as transcribed by CCEL.`,
  },
  {
    id: 'bounds-purpose-in-prayer', work: 'bounds/purpose', title: 'Purpose in Prayer', year: 1920,
    description: `"God shapes the world by prayer": thirteen chapters on the place of prayer in God's government of the world and in the Christian's life — prayer that is deathless, prayer and the promises, prayer and the Word, and the praying men whose lives prove it. Edited from Bounds's manuscripts by Homer W. Hodge. ${BOUNDS_TAIL(1920)}`,
  },
  {
    id: 'bounds-prayer-and-praying-men', work: 'bounds/prayingmen', title: 'Prayer and Praying Men', year: 1921,
    description: `Prayer seen in the lives of the praying saints of the Bible — Abraham, Moses, Elijah, Hezekiah, Ezra, Nehemiah, Samuel, Daniel — and above all in Paul, the teacher of prayer, his praying and his requests for the prayers of others. With an introduction by Claudius L. Chilton. ${BOUNDS_TAIL(1921)}`,
  },
  {
    id: 'bounds-reality-of-prayer', work: 'bounds/reality', title: 'The Reality of Prayer', year: 1924,
    description: `Prayer as a privilege and a reality that fills man's poverty with God's riches: Christ as the teacher and example of prayer, the prayer incidents of his life, the model prayer, his high-priestly prayer and Gethsemane, and the Holy Spirit as our helper in prayer. Edited by Homer W. Hodge. ${BOUNDS_TAIL(1924)}`,
  },
  {
    id: 'bounds-essentials-of-prayer', work: 'bounds/essentials', title: 'The Essentials of Prayer', year: 1925,
    description: `Prayer that takes in the whole man: prayer and humility, devotion, praise and thanksgiving, trouble, God's work, consecration, a definite religious standard, compassion, concerted prayer, the universality of prayer, and prayer and missions. Edited by Homer W. Hodge. ${BOUNDS_TAIL(1925)}`,
  },
  {
    id: 'bounds-necessity-of-prayer', work: 'bounds/necessity', title: 'The Necessity of Prayer', year: 1929,
    description: `Prayer in its bonds with the rest of the Christian life: prayer and faith, trust, desire, fervency, importunity, character and conduct, obedience, vigilance, the Word of God and the house of God. Edited by Homer W. Hodge, with a foreword by Claude Chilton. ${BOUNDS_TAIL(1929)}`,
  },
  {
    id: 'bounds-weapon-of-prayer', work: 'bounds/weapon', title: 'The Weapon of Prayer', year: 1931,
    description: `"God shapes the world by prayer": prayer as essential to God's working, God's need of praying men, prayerless Christians, the ministry and prayer, prayerlessness in the pulpit, the preacher's cry "Pray for us!", and examples of prayer from later times. ${BOUNDS_TAIL(1931)}`,
  },
];
for (const b of BOUNDS) {
  b.description = b.description.replace(/\s+/g, ' ').trim();
  Object.assign(b, { kind: 'bounds', author: 'E. M. Bounds', category: 'devotional', source: `https://www.ccel.org/ccel/${b.work}.html` });
}
const normT = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');
function tidyBoundsText(t) {
  return smartQuotes(t.replace(/!Ý/g, '!”').replace(/\bnowHis\b/g, 'now His').replace(/O Israel! "The modern/, 'O Israel!" The modern')
    .replace(/\s*--\s*/g, '—').replace(/\s+—\s+/g, '—')
    .replace(/\.\s*\.\s*\./g, '…')
    .replace(/“\s+/g, '“').replace(/\s+”/g, '”')
    .replace(/\s{2,}/g, ' ').trim());
}
function buildBounds(spec) {
  const b = ccelBook(spec.work, spec.keepFront ? ['--keep-front'] : [], spec.id);
  let chapters = b.chapters;
  if (spec.keepFront) {
    // CCEL's title page carries a modern publisher's blurb ("…has been called one of the truly
    // great masterpieces…") followed by the book's two epigraphs (Baxter, Cecil): keep the epigraphs
    // at the head of chapter 1 and drop the rest of the page.
    const front = chapters.shift();
    const quotes = front.blocks.filter((x) => x.t === 'q');
    if (quotes.length !== 2) throw new Error(`${spec.id}: expected 2 epigraphs on the title page, found ${quotes.length}`);
    chapters[0].blocks.unshift(...quotes);
  }
  for (const c of chapters) {
    // chapter titles: "FOREWARD" → "Foreword", capitals → title case
    let t = c.title.replace(/^FOREWARD$/i, 'Foreword').replace(/\s+/g, ' ').trim();
    if (/[A-Z]{3}/.test(t.replace(/\b[IVXLC]+\b/g, ''))) t = titleCase(t).replace(/\(continued\)/i, '(Continued)');
    t = t.replace(/^(\d+)\.\s+/, '$1. ').replace(/—\s+/g, '—');
    c.title = t;
    // a heading that only repeats the book title, the chapter title or the chapter number
    while (c.blocks[0]?.t === 'h' && [normT(spec.title), normT(c.title), normT(c.title.replace(/^Chapter\s+/, ''))].includes(normT(c.blocks[0].text))) c.blocks.shift();
  }
  const book = { ...spec, chapters };
  mapBlocks(book, (x) => {
    const t = tidyBoundsText(textOf(x));
    if (!t) return null;
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  return book;
}

// ═════════════════════════════ Spurgeon: sermons on prayer ═════════════════════════════
const MTP = 'Metropolitan Tabernacle, Newington';
/**
 * The selection, in order of publication. vol = volume of the Metropolitan Tabernacle Pulpit
 * (CCEL spurgeon/sermonsNN). ocr = archive.org scan(s) of that volume (otherwise the sermon is
 * taken from CCEL). title/sig/date override what the source gives; cutAt = text of the first
 * paragraph after the sermon (a letter or notice printed with it).
 */
const SERMONS = [
  { no: 404, vol: 7, fix: [['THE LORD turned the captivity of Job.”', '“THE LORD turned the captivity of Job.”']] },
  { no: 700, vol: 12 },
  { no: 897, vol: 15 },
  { no: 985, vol: 17 },
  { no: 994, vol: 17, sig: '“Oh that thou wouldest bless me indeed!” — 1 Chronicles 4:10', cutAt: /^Letter from Mr\. Spurgeon/ },
  { no: 1018, vol: 17 },
  { no: 1023, vol: 17, sig: '“Praise waiteth for thee, O God, in Sion: and unto thee shall the vow be performed. O thou that hearest prayer, unto thee shall all flesh come.” — Psalm 65:1-2' },
  { no: 1024, vol: 17, cutAt: /^Rome, Dec\./ },
  {
    no: 1039, vol: 18, ocr: 'metropolitantab13spurgoog', ccelWords: true, title: '“Pray without Ceasing”',
    fix: [['the the-last', 'the last'], ['keep on E praying till thou dost Come', 'keep on praying till thou dost. Come'], ['that he he is ready', 'that he is ready']],
    sig: '“Pray without ceasing.” — 1 Thessalonians 5:17', date: `Delivered on Lord’s-day Morning, March 10th, 1872, at the ${MTP}.`,
  },
  { no: 1435, vol: 24 },
  { no: 1469, vol: 25 },
  { no: 1480, vol: 25 },
  { no: 1532, vol: 26, fixQuotes: true, sig: '“Likewise the Spirit also helpeth our infirmities: for we know not what we should pray for as we ought: but the Spirit itself maketh intercession for us with groanings which cannot be uttered. And he that searcheth the hearts knoweth what is the mind of the Spirit, because he maketh intercession for the saints according to the will of God.” — Romans 8:26-27' },
  { no: 1890, vol: 32 },
  {
    // not in CCEL's volume 34 at all: read from the scan alone
    no: 2002, vol: 34, ocr: 'metropolitantabe0034chsp_y3t8', alone: { from: '^Tue gifts of grace are not enjoyed', title: 'The Secret of Power in Prayer', fix: [['Tue gifts', 'THE gifts'], ['sie The privilege of mighty prayerfulness—now IS IT', 'II. The privilege of mighty prayerfulness—HOW IS IT'], ['We live cm him, dy him, for him, fo him', 'We live in him, by him, for him, to him'], ['He has. strong', 'He has strong'], ['Ko do I understand', 'So do I understand'], ['it shall be even So.', 'it shall be even so.']] },
    sig: '“If ye abide in me, and my words abide in you, ye shall ask what ye will, and it shall be done unto you.” — John 15:7',
    date: `Delivered on Lord’s-day Morning, January 8th, 1888, at the ${MTP}.`,
  },
  {
    no: 2312, vol: 39, ocr: 'metropolitantabe0039chsp', title: 'Achsah’s Asking, a Pattern of Prayer',
    fix: [['they say,” Well', 'they say, “Well'], ['a month ago;”?', 'a month ago;”'], ['that you ever have,’ “Ah!”', 'that you ever have.” “Ah!”']],
    sig: '“And Caleb said, He that smiteth Kirjath-sepher, and taketh it, to him will I give Achsah my daughter to wife. And Othniel the son of Kenaz, Caleb’s younger brother, took it: and he gave him Achsah his daughter to wife. And it came to pass, when she came to him, that she moved him to ask of her father a field: and she lighted from off her ass; and Caleb said unto her, What wilt thou? And she said unto him, Give me a blessing; for thou hast given me a south land; give me also springs of water. And Caleb gave her the upper springs and the nether springs.” — Judges 1:12-15',
    date: `Intended for reading on Lord’s-day, June 11th, 1893; delivered at the ${MTP}, on Lord’s-day Evening, June 2nd, 1889.`,
  },
  {
    no: 2426, vol: 41, ocr: 'metropolitantabe4141chsp',
    sig: '“Wilt thou not revive us again: that thy people may rejoice in thee?” — Psalm 85:6',
    date: `Intended for reading on Lord’s-day, August 18th, 1895; delivered at the ${MTP}, on Lord’s-day Evening, August 14th, 1887.`,
  },
  {
    no: 2437, vol: 41, ocr: 'metropolitantabe4141chsp', title: 'Prayer, the Proof of Godliness', fix: [['At men are not godly', 'All men are not godly'], ['Ttis no task', 'It is no task'], ['engirdsit', 'engirds it']],
    sig: '“For this shall every one that is godly pray unto thee in a time when thou mayest be found.” — Psalm 32:6',
    date: `Intended for reading on Lord’s-day, November 3rd, 1895; delivered at the ${MTP}, on Thursday Evening, October 27th, 1887.`,
  },
  {
    no: 2696, vol: 46, ocr: 'metropolitantabe0046chsp',
    sig: '“When the poor and needy seek water, and there is none, and their tongue faileth for thirst, I the Lord will hear them, I the God of Israel will not forsake them.” — Isaiah 41:17',
    date: `Intended for reading on Lord’s-day, October 14th, 1900; delivered at the ${MTP}, on Thursday Evening, September 8th, 1881.`,
  },
  {
    no: 2800, vol: 48, ocr: 'metropolitantabe0048chsp', title: '“Pray, Always Pray”',
    sig: '“At that day ye shall ask in my name: and I say not unto you, that I will pray the Father for you: for the Father himself loveth you, because ye have loved me, and have believed that I came out from God.” — John 16:26-27',
    date: `Intended for reading on Lord’s-day, October 12th, 1902; delivered at the ${MTP}, on Lord’s-day Evening, November 3rd, 1878.`,
  },
  {
    no: 2869, vol: 50, ocr: 'metropolitantabe0050chsp',
    sig: '“Therefore hath thy servant found in his heart to pray this prayer unto thee.” — 2 Samuel 7:27',
    date: `Published on Thursday, February 4th, 1904; delivered at the ${MTP}, on Lord’s-day Evening, January 16th, 1876.`,
  },
];
const SPURGEON = {
  id: 'spurgeon-sermons-on-prayer', kind: 'spurgeon', title: 'Spurgeon on Prayer: Sermons', author: 'C. H. Spurgeon', year: 1861, category: 'sermons',
  description: `A new selection of ${SERMONS.length} of Spurgeon's sermons on prayer from the Metropolitan Tabernacle Pulpit, preached between 1861 and 1889 — among them "Intercessory Prayer," "Order and Argument in Prayer," "Pleading," "The Throne of Grace," "Pray without Ceasing," "Prayer Perfumed with Praise," "The Holy Spirit's Intercession," "The Secret of Power in Prayer" and "A Prayer for Revival." From CCEL's transcription and, for ${SERMONS.filter((x) => x.ocr).length} sermons that CCEL gives only in a modernised adaptation, from scans of the original volumes.`,
  source: 'https://www.ccel.org/ccel/spurgeon',
};

const BIBLE_BOOKS = { 'Chron.': 'Chronicles', 'Thess.': 'Thessalonians', 'Psalms': 'Psalm' };
const HEADER_RE = /^(C\.\s*H\.\s*SPURGEON,?|BY C\.\s*H\.\s*SPURGEON,?|Delivered by C\. H\. Spurgeon,?|A sermon (delivered|published|intended)\b.*|Intended for reading\b.*|At the metropolitan tabernacle\b.*|Delivered\b.*(Tabernacle|Hall|Newington|1[89]\d\d)\b.*)$/i;
const END_RE = /^(PORTION OF SCRIPTURE|PORTIONS OF SCRIPTURE|HYMNS FROM|Hymns from|EXPOSITION BY|Exposition by|EXPOSITIONS? BY)/;
/** The sermons of one CCEL volume, by number. */
const volCache = new Map();
function ccelVolume(vol) {
  if (!volCache.has(vol)) {
    const nn = String(vol).padStart(2, '0');
    const b = ccelBook(`spurgeon/sermons${nn}`, ['--sermons'], `spurgeon-sermons${nn}`);
    const map = new Map();
    for (const c of b.chapters) { const m = /^No\. (\d+)/.exec(c.title); if (m) map.set(+m[1], c); }
    volCache.set(vol, map);
  }
  return volCache.get(vol);
}
function sermonTitle(spec, c) {
  if (spec.title) return `No. ${spec.no} — ${spec.title}`;
  return c.title.replace(/'S\b/g, '’s').replace(/'/g, '’').replace(/—The\b/, '—the');
}
/** "— 1 Chron. 4:10" → "— 1 Chronicles 4:10" */
function tidySig(s) {
  return smartQuotes(s).replace(/—\s*(\d?\s*)([A-Z][a-z]+\.?)\s+(\d)/, (m, n, b, d) => `— ${n}${BIBLE_BOOKS[b] || b} ${d}`).replace(/\s{2,}/g, ' ');
}
/** Some CCEL transcriptions Americanised the spelling; the printed sermons have "Saviour", "honour"… */
const US_GB = /\b(Savio|hono|favo|labo|neighbo|colo|endeavo|fervo|ardo|vigo|savo|behavio|rumo|clamo|harbo)r(s|ed|ing|able|ably|ite|ites|less|y)?\b/gi;
function tidySermonText(t) {
  return t.replace(US_GB, (m, a, b = '') => `${a}ur${b}`).replace(/\bcenter(s|ed)?\b/g, 'centre$1')
    .replace(/([,;:!?])’(?=[A-Za-z])/g, '$1—') // an em dash printed as ’ in some CCEL transcriptions ("you,’what")
    .replace(/‚lite\b/g, 'élite').replace(/([.,!?])“(?=\s|$)/g, '$1”').replace(/\band and\b/g, 'and')
    .replace(/\s{2,}/g, ' ').trim();
}
/** A transcription that printed every “ ” as ‘ ’ and every em dash as ’ ("comfort’namely"). */
function singleToDouble(t) {
  let open = false;
  return t.replace(/([A-Za-z]?)([‘’])([A-Za-z]?)/g, (m, b, q, a, off, str) => {
    if (q === '‘') { open = true; return `${b}“${a}`; }
    if (a) {
      if (b && /^(s|t|ll|re|ve|d|m)\b/.test(str.slice(off + m.length - 1))) return m; // God’s, don’t
      return `${b}—${a}`;
    }
    if (open) { open = false; return `${b}”`; }
    return m;
  }).replace(/\s{2,}/g, ' ').trim();
}

function buildSpurgeon(book) {
  const chapters = [];
  for (const spec of SERMONS) {
    const c = spec.alone ? null : ccelVolume(spec.vol).get(spec.no);
    if (!c && !spec.alone) throw new Error(`No. ${spec.no} not found in CCEL sermons${spec.vol}`);
    const ch = spec.alone ? scanOnlySermon(spec) : spec.ocr ? ocrSermon(spec, c) : ccelSermon(spec, c);
    const words = ch.blocks.reduce((n, x) => n + textOf(x).split(/\s+/).length, 0);
    console.log(`  ${ch.title}  (${spec.ocr ? 'scan ' + spec.ocr : 'CCEL vol. ' + spec.vol}, ${words} words)`);
    if (ch.report) console.log(ch.report.join('\n'));
    chapters.push({ title: ch.title, blocks: ch.blocks });
  }
  return { ...book, chapters };
}

/** A sermon CCEL transcribed from the printed text. */
function ccelSermon(spec, c) {
  let blocks = c.blocks.map((x) => (typeof x === 'string' ? x : { ...x }));
  // the sermon's text: CCEL puts it first; a few volumes put it after the date line
  let sig = blocks.find((x) => x.t === 'sig');
  if (!sig) {
    const i = blocks.findIndex((x, k) => k < 4 && /^[‘“'"]/.test(textOf(x)) && /[—’”]\s*\d?\s*[A-Z][a-z]+\.?\s+\d+[:,.]/.test(textOf(x)));
    if (i >= 0) { sig = { t: 'sig', text: textOf(blocks[i]).replace(/^‘/, '“').replace(/[’”]?\s*—\s*/, '” — ') }; blocks.splice(i, 1, sig); }
  }
  if (!sig && !spec.sig) throw new Error(`No. ${spec.no}: no text found`);
  blocks = blocks.filter((x) => x !== sig);
  // header lines: date line, "C. H. SPURGEON,"
  let date = spec.date || null;
  while (blocks.length && HEADER_RE.test(textOf(blocks[0]).trim())) {
    const t = textOf(blocks.shift()).trim();
    if (!date && /^Delivered\b/.test(t) && /Tabernacle|Hall/.test(t)) date = t.replace(/^Delivered,\s+/, 'Delivered ');
  }
  if (spec.date) while (blocks.length && /^On [A-Z][a-z]+ \d/.test(textOf(blocks[0]))) blocks.shift();
  if (!date) throw new Error(`No. ${spec.no}: no date line`);
  // what follows the sermon: the Scripture read, hymns, letters and notices
  let end = blocks.findIndex((x) => END_RE.test(textOf(x).trim()));
  if (spec.cutAt) { const k = blocks.findIndex((x) => spec.cutAt.test(textOf(x).trim())); if (k > 0 && (end < 0 || k < end)) end = k; }
  if (end > 0) blocks = blocks.slice(0, end);
  for (const [a, b] of spec.fix || []) blocks = blocks.map((x) => (typeof x === 'string' ? x.split(a).join(b) : { ...x, text: x.text.split(a).join(b) }));
  const straight = !blocks.slice(0, 20).some((x) => /[“”]/.test(textOf(x)));
  blocks = blocks.map((x) => {
    let t = spec.fixQuotes ? singleToDouble(textOf(x)) : tidySermonText(textOf(x));
    if (straight) t = smartQuotes(t);
    t = balanceQuotes(t);
    return typeof x === 'string' ? t : { ...x, t: x.t === 'h' && t.length > 120 ? undefined : x.t, text: t };
  }).map((x) => (typeof x === 'object' && !x.t ? x.text : x)).filter((x) => textOf(x));
  return { title: sermonTitle(spec, c), blocks: [{ t: 'sig', text: tidySig(spec.sig || sig.text) }, smartQuotes(date), ...blocks] };
}

// ───────────── sermons read from a scan, guided by CCEL's modernised text ─────────────
let VOCAB = null;
/** Word counts (and hyphenated forms) from transcribed books in the library and the KJV. */
function vocab() {
  if (VOCAB) return VOCAB;
  const words = new Map(), hyph = new Map();
  const add = (s) => {
    for (const w of s.toLowerCase().match(/[a-z]+(?:[-'’][a-z]+)*/g) || []) {
      if (/-/.test(w)) hyph.set(w, (hyph.get(w) || 0) + 1);
      for (const p of w.split(/-/)) { const k = p.replace(/['’]/g, ''); words.set(k, (words.get(k) || 0) + 1); }
      if (/-/.test(w)) { const k = w.replace(/[-'’]/g, ''); words.set(k, words.get(k) || 0); }
    }
  };
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || f.startsWith('spurgeon-sermons-on-prayer')) continue;
    try {
      const b = readJson(join(LIB, f));
      if (!/ccel\.org|gutenberg/.test(b.source || '')) continue;
      for (const c of b.chapters || []) for (const x of c.blocks) add(textOf(x));
    } catch { /* a book another job is writing just now */ }
  }
  const kjvDir = join(ROOT, 'content', 'bible', 'kjv', 'books');
  for (const f of readdirSync(kjvDir)) for (const ch of readJson(join(kjvDir, f)).chapters) for (const v of ch) add(v);
  // solid compounds counted with their parts only when the corpus never writes them solid
  for (const [k, v] of words) if (v === 0) words.delete(k);
  VOCAB = { words, hyph };
  return VOCAB;
}
const freq = (k) => vocab().words.get(k) || 0;
const britToUs = (k) => k.replace(/our/g, 'or').replace(/ll/g, 'l').replace(/is(e|ed|es|ing)\b/g, 'iz$1').replace(/tre\b/g, 'ter');
/** A word: in the vocabulary, or an inflection or spelling variant of one, or a compound of words. */
function known(k) {
  if ((vocab().words.get(k) || 0) >= 2) return true;
  if (/^[a-z]+$/.test(k) && k.length > 4) {
    for (const suf of ['s', 'es', 'ed', 'd', 'ing', 'est', 'st', 'eth', 'th', 'ly', 'ness']) if (k.endsWith(suf) && freq(k.slice(0, -suf.length)) >= 3) return true;
    if (freq(britToUs(k)) >= 3) return true;
  }
  return false;
}
const knownTok = (core) => (/-/.test(core) ? core.toLowerCase().split('-').every((p) => p && known(p.replace(/[^a-z]/g, ''))) : known(core.toLowerCase().replace(/[^a-z0-9]/g, '')));
/** Words the OCR ran together ("torun", "donot"): the split into two or three common words. */
function segment(core) {
  const k = core.toLowerCase();
  if (k.length < 3 || !/^[a-z]+$/.test(k) || known(k)) return null;
  const best = new Array(k.length + 1).fill(null);
  best[0] = [];
  for (let i = 0; i < k.length; i++) {
    if (!best[i]) continue;
    for (let j = i + 1; j <= k.length; j++) {
      const part = k.slice(i, j);
      const ok = part.length === 1 ? part === 'a' || part === 'i' : freq(part) >= 60;
      if (ok && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], j];
    }
  }
  const cuts = best[k.length];
  if (!cuts || cuts.length < 2 || cuts.length > 3) return null;
  let at = 0;
  return cuts.map((c) => { const p = core.slice(at, c); at = c; return p; });
}
const isSubseq = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };

/** OCR text of a scanned volume, as lines, without running heads, page numbers and marks. */
const scanCache = new Map();
function scanLines(id) {
  if (scanCache.has(id)) return scanCache.get(id);
  const lines = readFileSync(iaSrc(id), 'utf8').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  const out = lines.filter((l) => {
    const t = l.trim();
    if (!t) return false;
    if (/METROPOLITAN\s+TABERNACLE\s+PULPIT/i.test(t) && t.length < 60) return false;
    if (/^N[oO0]s?[.,]\s*[\d,\s\-–]+\.?$/.test(t)) return false;
    if (/^[\dIl|]{1,4}[.,]?$/.test(t)) return false;
    if (/^VOL\.?\s+[XLVI]+/i.test(t)) return false;
    const letters = (t.match(/[A-Za-z]/g) || []).length;
    const upper = (t.match(/[A-Z]/g) || []).length;
    if (t.length < 90 && letters >= 6 && upper / letters >= 0.75 && /\d/.test(t)) return false; // running head
    if (t.length < 25 && letters / t.length < 0.5) return false;
    return true;
  });
  // words broken at a line end
  const { hyph } = vocab();
  const joined = [];
  for (const l of out) {
    const prev = joined.length ? joined[joined.length - 1] : null;
    const m = prev && /([A-Za-z]+)[-–]$/.exec(prev);
    const n = /^\s*([a-z]+)(.*)$/.exec(l);
    // a capitalised compound broken at the line end ("Wotton-under-" / "Edge")
    if (m && !n && /[A-Z][a-z]*-[a-z]+-$/.test(prev) && /^[A-Z][a-z]/.test(l.trim())) { joined[joined.length - 1] = prev + l.trim(); continue; }
    if (m && n) {
      const a = m[1], b = n[1];
      const keepHyphen = hyph.has(`${a}-${b}`.toLowerCase()) && (hyph.get(`${a}-${b}`.toLowerCase()) || 0) >= freq(`${a}${b}`.toLowerCase());
      joined[joined.length - 1] = prev.slice(0, -1) + (keepHyphen ? '-' : '') + b + n[2];
      continue;
    }
    joined.push(l);
  }
  const tokens = [];
  for (const l of joined) {
    const t = l
      .replace(/\*\*|'\*|\*'|''|‘‘|’’|«|»|„/g, '"').replace(/‘¢|¢/g, '“')
      .replace(/[\^|\\*~•■□©{}<>_]/g, ' ')
      .replace(/\s+([,;:.?!])/g, '$1').replace(/--/g, '—').replace(/([a-z])([,;])(?=[a-z])/g, '$1$2 ');
    const raws = t.split(/\s+|(?<=—)(?=[A-Za-z“‘"'])/).filter(Boolean);
    for (let r = 0; r < raws.length; r++) {
      let raw = raws[r];
      const key = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!key) {
        // a mark standing alone: a double quotation mark whose side the scan does not show is kept
        // as ¤ (settled per paragraph in tidyScanText); other marks belong to the word before
        if (/^[“‘]+$/.test(raw) && r + 1 < raws.length) { raws[r + 1] = '“' + raws[r + 1]; continue; }
        if (/^["]+[.,;:!?]*$/.test(raw) || /^['‘’]{2}$/.test(raw)) {
          const mark = raw.replace(/^["‘’']+/, '¤');
          if (tokens.length) tokens[tokens.length - 1].text += ` ${mark}`; else if (r + 1 < raws.length) raws[r + 1] = `¤ ${raws[r + 1]}`;
          continue;
        }
        if (tokens.length) tokens[tokens.length - 1].text += raw.replace(/[A-Za-z0-9]/g, '');
        continue;
      }
      tokens.push({ text: raw, key });
    }
  }
  scanCache.set(id, tokens);
  return tokens;
}

/** Words of CCEL's text of a sermon, with the paragraph each belongs to. */
function witnessTokens(c) {
  const blocks = c.blocks.filter((x) => x.t !== 'sig').map(textOf);
  while (blocks.length && HEADER_RE.test(blocks[0].trim())) blocks.shift();
  const end = blocks.findIndex((t) => END_RE.test(t.trim()));
  const body = end > 0 ? blocks.slice(0, end) : blocks;
  const toks = [];
  body.forEach((p, pi) => {
    for (const raw of p.replace(/\[[^\]]*\]/g, ' ').split(/[\s—]+/)) {
      const core = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
      const key = core.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (key) toks.push({ core, key, para: pi });
    }
  });
  return toks;
}

/** Where a run of words begins in the scan: the position matching most of them (±1 word). */
function findRun(tokens, keys, from = 0, to = tokens.length) {
  let best = -1, bestScore = -1;
  for (let i = from; i < Math.min(to, tokens.length - keys.length); i++) {
    let s = 0;
    for (let j = 0; j < keys.length; j++) if (tokens[i + j].key === keys[j] || tokens[i + j - 1]?.key === keys[j] || tokens[i + j + 1]?.key === keys[j]) s++;
    if (s > bestScore) { bestScore = s; best = i; }
  }
  return { at: best, score: bestScore / keys.length };
}

const OLD_FORMS = { you: ['thee', 'thou', 'ye'], your: ['thy', 'thine'], yours: ['thine'], yourself: ['thyself'], has: ['hath'], does: ['doth'], says: ['saith'], show: ['shew'], showed: ['shewed'], spirit: ['ghost'], are: ['art'], have: ['hast'], will: ['wilt'], shall: ['shalt'], do: ['dost'], can: ['canst'], were: ['wast', 'wert'], oh: ['o'], to: ['unto'], my: ['mine'], a: ['an'], is: ['be'] };
function oldForms(w) {
  const k = w.toLowerCase();
  const out = [...(OLD_FORMS[k] || [])];
  if (/[^s]s$/.test(k) && k.length > 3) out.push(k.replace(/s$/, 'th'), k.replace(/s$/, 'eth'), k.replace(/es$/, 'eth'));
  return out;
}
/** British spellings of an American one, as the printed sermons have them ("labor" → "labour"). */
function britForms(w) {
  const out = [];
  if (/or/.test(w)) out.push(w.replace(/or(?=s?$|ed$|ing$|ite|able|ous)/, 'our'));
  if (/iz/.test(w)) out.push(w.replace(/iz/g, 'is'));
  if (/ter(s?)$/.test(w)) out.push(w.replace(/ter(s?)$/, 'tre$1'));
  if (/[aeiou]l(ed|ing|er)$/.test(w)) out.push(w.replace(/l(ed|ing|er)$/, 'll$1'));
  if (/ice$/.test(w)) out.push(w.replace(/ice$/, 'ise'));
  return out.filter((x) => x !== w);
}
const SAME_PAIRS = new Set(['art|are', 'shew|show', 'thy|the', 'o|a']);
function similar(a, b) {
  if (a === b) return 2;
  if ((OLD_FORMS[b] || []).includes(a)) return 1;
  if (Math.abs(a.length - b.length) > 2) return -1;
  if (a[0] !== b[0] && a[a.length - 1] !== b[b.length - 1]) return -1;
  return editDistance(a, b, 2) <= (Math.max(a.length, b.length) <= 4 ? 1 : 2) ? 1 : -1;
}
/** Align scan words o[] with CCEL words w[] (banded global alignment); returns, for each scan
 *  word, the index of its CCEL word or -1, and for each CCEL word its scan word or -1. */
function align(o, w) {
  const n = o.length, m = w.length;
  const W = 400 + Math.abs(n - m);
  const width = 2 * W + 1;
  const lo = (i) => Math.max(0, Math.round((i * m) / n) - W);
  const NEG = -1e9;
  const score = new Int32Array((n + 1) * width).fill(NEG);
  const dir = new Uint8Array((n + 1) * width);
  const at = (i, j) => { const k = j - lo(i); return k < 0 || k >= width || j > m ? -1 : i * width + k; };
  const ids = new Map();
  const id = (k) => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const oi = o.map((x) => id(x.key)), wi = w.map((x) => id(x.key));
  for (let j = 0; j <= Math.min(m, W); j++) { const p = at(0, j); if (p >= 0) { score[p] = -j; dir[p] = 2; } }
  for (let i = 1; i <= n; i++) {
    const l = lo(i), h = Math.min(m, l + width - 1);
    for (let j = l; j <= h; j++) {
      const p = at(i, j);
      let best = NEG, d = 0;
      if (j > 0) {
        const q = at(i - 1, j - 1);
        if (q >= 0 && score[q] > NEG) { const s = score[q] + (oi[i - 1] === wi[j - 1] ? 2 : similar(o[i - 1].key, w[j - 1].key)); if (s > best) { best = s; d = 0; } }
      }
      const u = at(i - 1, j);
      if (u >= 0 && score[u] > NEG && score[u] - 1 > best) { best = score[u] - 1; d = 1; }
      const lf = j > 0 ? at(i, j - 1) : -1;
      if (lf >= 0 && score[lf] > NEG && score[lf] - 1 > best) { best = score[lf] - 1; d = 2; }
      if (j === 0 && best === NEG) { best = -i; d = 1; }
      score[p] = best; dir[p] = d;
    }
  }
  const oToW = new Array(n).fill(-1), wToO = new Array(m).fill(-1);
  const ops = [];
  let i = n, j = m;
  if (at(n, m) < 0) throw new Error('alignment band too narrow');
  while (i > 0 || j > 0) {
    const p = at(i, j);
    const d = i === 0 ? 2 : j === 0 ? 1 : dir[p];
    if (d === 0) { oToW[i - 1] = j - 1; wToO[j - 1] = i - 1; ops.push([i - 1, j - 1]); i--; j--; } else if (d === 1) { ops.push([i - 1, -1]); i--; } else { ops.push([-1, j - 1]); j--; }
  }
  return { oToW, wToO, ops: ops.reverse() };
}
function adaptCase(oCore, wCore) {
  if (/^[IVXL]+$/.test(wCore)) return wCore;
  const base = wCore === wCore.toUpperCase() && wCore.length > 1 ? wCore.toLowerCase() : wCore;
  if (isCaps(oCore) && oCore.length > 1) return base.toUpperCase();
  if (/^[A-Z]/.test(oCore)) return base[0].toUpperCase() + base.slice(1);
  return base;
}
const splitTok = (text) => { const m = /^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/.exec(text); return { lead: m[1], core: m[2], trail: m[3] }; };

/**
 * A sermon read from a scan. Each scan word is matched with CCEL's word; a scan word that is not
 * an English word is mended from CCEL (see the header). spec.ccelWords: CCEL's text of this sermon
 * keeps the printed wording (only its spelling is Americanised and its dashes and quotation marks
 * damaged), so every scan word that is not a word is replaced by CCEL's, however garbled, and
 * words the scan lost are filled in from CCEL.
 */
function ocrSermon(spec, c) {
  const toks = scanLines(spec.ocr);
  const w = witnessTokens(c);
  const N = 14;
  const start = findRun(toks, w.slice(0, N).map((x) => x.key));
  const endRun = findRun(toks, w.slice(-N).map((x) => x.key), start.at + Math.round(w.length * 0.7), start.at + Math.round(w.length * 1.4));
  if (start.score < 0.6 || endRun.score < 0.6) throw new Error(`No. ${spec.no}: sermon not found in ${spec.ocr} (start ${start.score.toFixed(2)}, end ${endRun.score.toFixed(2)})`);
  const o = toks.slice(Math.max(0, start.at - 3), endRun.at + N + 3).map((x) => ({ ...x }));
  const { oToW, wToO, ops } = align(o, w);
  // leave out scan words before the first and after the last word matched exactly
  const exact = (i) => oToW[i] >= 0 && o[i].key === w[oToW[i]].key;
  let first = 0, last = o.length - 1;
  while (first < o.length && !exact(first)) first++;
  while (last > first && !exact(last)) last--;
  // but keep a misread first or last word of the sermon ("Ir is", "At men", small capitals)
  if (wToO[0] >= 0 && wToO[0] < first) first = wToO[0];
  if (wToO[w.length - 1] > last) last = wToO[w.length - 1];
  const firstW = oToW[first], lastW = oToW[last];
  const paraOf = (k) => w[k].para;
  const log = [];
  const paras = [];
  let cur = [], curPara = -1;
  let fixes = 0, dropped = 0, kept = 0;
  const emit = (text, k) => {
    if (k >= 0 && paraOf(k) !== curPara) { if (cur.length) paras.push(cur); cur = []; curPara = paraOf(k); }
    cur.push(text);
  };
  // a run of three or more unmatched words in capitals is a running head the line filter missed
  const headRun = new Set();
  for (let i = 0; i < o.length;) {
    let j = i;
    while (j < o.length && oToW[j] < 0 && isCaps(splitTok(o[j].text).core)) j++;
    if (j - i >= 3) for (let q = i; q < j; q++) headRun.add(q);
    i = j > i ? j : i + 1;
  }
  // a scan word that is two CCEL words run together ("Iam", "How.shall"), the other one unmatched
  const merged = new Map(), absorbed = new Set();
  for (let i = first; i <= last; i++) {
    const k = oToW[i];
    if (k < 0 || o[i].key === w[k].key || /[^A-Za-z’'-]/.test(w[k].core)) continue;
    if (k > 0 && wToO[k - 1] < 0 && o[i].key === w[k - 1].key + w[k].key) { merged.set(i, [k - 1, k]); absorbed.add(k - 1); } else if (k + 1 < w.length && wToO[k + 1] < 0 && o[i].key === w[k].key + w[k + 1].key) { merged.set(i, [k, k + 1]); absorbed.add(k + 1); }
  }
  for (const [i, k] of ops) {
    if (i >= 0 && (i < first || i > last)) continue;
    if (i < 0 && absorbed.has(k)) continue;
    if (merged.has(i)) {
      const [a, b] = merged.get(i);
      const { lead, core, trail } = splitTok(o[i].text);
      const cut = core.replace(/[^A-Za-z0-9]/g, '').length - w[b].key.length;
      let n = 0, at = 0;
      while (at < core.length && n < cut) { if (/[A-Za-z0-9]/.test(core[at])) n++; at++; }
      const first2 = core.slice(0, at).replace(/[^A-Za-z0-9’']+$/, ''), second = core.slice(at).replace(/^[^A-Za-z0-9]+/, '');
      emit(`${lead}${first2} ${second}${trail}`, a); fixes++; log.push(`${core} → ${first2} ${second}`);
      continue;
    }
    if (headRun.has(i)) { dropped++; log.push(`- dropped "${o[i].text}" (running head)`); continue; }
    if (i < 0) {
      // a CCEL word with nothing in the scan
      if (spec.ccelWords && k > firstW && k < lastW && /^[A-Za-z]+(-[A-Za-z]+)*$/.test(w[k].core)) { emit(w[k].core, k); fixes++; log.push(`+ ${w[k].core}`); }
      continue;
    }
    const tok = o[i];
    const { lead, core, trail } = splitTok(tok.text);
    if (k < 0) {
      // a scan word with no counterpart: keep real words, drop stray marks and broken running heads
      const word = knownTok(core) && !/\d/.test(tok.key) || /^\d+(st|nd|rd|th)?$/.test(tok.key) && !/[a-z]/i.test(core.replace(/(st|nd|rd|th)$/, ''));
      if (!word) { dropped++; log.push(`- dropped "${tok.text}"`); continue; }
      cur.push(tok.text);
      continue;
    }
    const wt = w[k];
    let outCore = core;
    if (/[^A-Za-z’'-]|['’]{2}/.test(wt.core)) {
      // CCEL's word is itself damaged ("text,'never"): keep the scan's
    } else if (tok.key === wt.key) {
      if (/-/.test(wt.core) && !/-/.test(core) && vocab().hyph.has(wt.core.toLowerCase())) outCore = wt.core; // a compound joined at a line end
    } else if (britToUs(tok.key) === britToUs(wt.key) || (OLD_FORMS[wt.key] || []).includes(tok.key) || !spec.ccelWords && (knownTok(core) && !/\d/.test(tok.key) || isSubseq(wt.key, tok.key) && tok.key.length - wt.key.length >= 2 && /^[a-z]+$/.test(tok.key))) {
      // a real word (or the printed word that the adaptation shortened or respelled): keep it,
      // unless it is a one-letter misreading of a commoner word ("bad" for "had")
      if (known(tok.key) && tok.key.length <= 4 && tok.key.length === wt.key.length && known(wt.key) && editDistance(tok.key, wt.key, 1) === 1 && !SAME_PAIRS.has(`${tok.key}|${wt.key}`) && !(OLD_FORMS[wt.key] || []).includes(tok.key) && freq(wt.key) > 20 * freq(tok.key)) {
        outCore = adaptCase(core, wt.core); fixes++; log.push(`${core} → ${outCore}`);
      }
    } else {
      // not a word: take CCEL's word, or its old form if that is nearer to what the scan shows
      const cands = [wt.core, ...oldForms(wt.core), ...britForms(wt.core)];
      let best = cands[0], bd = 99;
      for (const cnd of cands) { const d = editDistance(tok.key, cnd.toLowerCase().replace(/[^a-z0-9]/g, '')); if (d < bd) { bd = d; best = cnd; } }
      const garbage = /\d/.test(tok.key) && /[a-z]/.test(wt.key) || !/[a-z]/.test(tok.key);
      if (garbage || spec.ccelWords || bd <= Math.max(2, Math.ceil(Math.max(tok.key.length, best.length) * 0.6))) {
        outCore = adaptCase(core, best); fixes++; log.push(`${core} → ${outCore}`);
      } else { kept++; log.push(`? kept "${core}" (CCEL "${wt.core}")`); }
    }
    emit(lead + outCore + trail, k);
  }
  if (cur.length) paras.push(cur);
  // runs of CCEL words with nothing in the scan (text lost in the scan, or added by the adaptation)
  let run = [];
  const gaps = [];
  for (let k = firstW; k <= lastW + 1; k++) {
    if (k <= lastW && wToO[k] < 0) { run.push(w[k].core); continue; }
    if (run.length >= 4) gaps.push(run.join(' '));
    run = [];
  }
  const report = [`    scan words mended: ${fixes}, dropped: ${dropped}, unclear kept: ${kept}; CCEL runs of 4+ words missing from the scan: ${gaps.length}`];
  if (VERBOSE) report.push(...log.map((l) => `      ${l}`), ...gaps.map((g) => `      gap: ${g}`));
  const blocks = paras.map((p) => {
    let t = p.join(' ');
    for (const [a, b] of spec.fix || []) t = t.split(a).join(b);
    return tidyScanText(t);
  }).filter(Boolean);
  return { title: sermonTitle(spec, c), blocks: [{ t: 'sig', text: spec.sig }, spec.date, ...blocks], report };
}
/** Is this scan line a running head, page number, sermon number or printer's mark? */
function furniture(t) {
  if (/METROPOLITAN\s+TABERNACLE\s+PULPIT/i.test(t) && t.length < 60) return true;
  if (/^N[oO0]s?[.,]\s*[\d,\s\-–]+\.?$/.test(t)) return true;
  if (/^[\dIl|]{1,4}[.,]?$/.test(t)) return true;
  if (/^VOL\.?\s+[XLVI]+/i.test(t)) return true;
  const letters = (t.match(/[A-Za-z]/g) || []).length, upper = (t.match(/[A-Z]/g) || []).length;
  if (t.length < 90 && letters >= 6 && upper / letters >= 0.75 && /\d/.test(t)) return true;
  return t.length < 25 && letters / t.length < 0.5;
}
/**
 * A sermon CCEL does not have: read from a good scan alone. Paragraphs are the scan's (a blank
 * line ends one); across a page break a paragraph continues when the last line before the break
 * is a full line. Words run together by the OCR ("torun") are separated.
 */
function scanOnlySermon(spec) {
  const lines = readFileSync(iaSrc(spec.ocr), 'utf8').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  const from = lines.findIndex((l) => new RegExp(spec.alone.from).test(l.trim()));
  if (from < 0) throw new Error(`No. ${spec.no}: start not found in ${spec.ocr}`);
  let to = lines.findIndex((l, i) => i > from && /^(portions? of scripture|hymns from|exposition by)/i.test(l.trim()));
  if (to < 0) throw new Error(`No. ${spec.no}: end not found in ${spec.ocr}`);
  const full = 0.85 * [...lines.slice(from, to).map((l) => l.trim().length)].sort((a, b) => a - b)[Math.floor((to - from) * 0.6)];
  const paras = [];
  let cur = [], pageBreak = false;
  for (const raw of lines.slice(from, to)) {
    const t = raw.trim();
    if (!t) { if (cur.length) { paras.push({ lines: cur, pageBreak: false }); cur = []; } continue; }
    if (furniture(t)) { if (cur.length) { paras.push({ lines: cur, pageBreak: false }); cur = []; } pageBreak = true; continue; }
    if (pageBreak && paras.length && !cur.length) {
      const prev = paras[paras.length - 1];
      const lastLine = prev.lines[prev.lines.length - 1];
      if (lastLine.length >= full || /[-–,;a-z]$/.test(lastLine) || /^[a-z]/.test(t)) { cur = prev.lines; paras.pop(); }
    }
    pageBreak = false;
    cur.push(t);
  }
  if (cur.length) paras.push({ lines: cur });
  const { hyph } = vocab();
  const blocks = paras.map((p) => {
    let text = '';
    for (const l of p.lines) {
      const m = /([A-Za-z]+)[-–]$/.exec(text), n = /^([a-z]+)(.*)$/.exec(l);
      if (m && n) {
        const a = m[1], b = n[1], hy = `${a}-${b}`.toLowerCase();
        const keep = hyph.has(hy) && hyph.get(hy) >= freq(`${a}${b}`.toLowerCase()) || /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/i.test(a);
        text = text.slice(0, -1) + (keep ? '-' : '') + l;
      } else text += (text ? ' ' : '') + l;
    }
    text = text.replace(/[\^|\\*~•■□©{}<>_]/g, ' ').replace(/(“|‘‘|‘)\s*[‘“]+/g, '“').replace(/\s+([,;:.?!])/g, '$1').replace(/--/g, '—');
    // words run together ("torun", "shallask", "donot")
    text = text.replace(/[A-Za-z]{3,}/g, (w) => segment(w)?.join(' ') || w);
    for (const [a, b] of spec.alone.fix || []) text = text.split(a).join(b);
    return tidyScanText(text);
  }).filter(Boolean);
  return { title: `No. ${spec.no} — ${spec.alone.title}`, blocks: [{ t: 'sig', text: spec.sig }, spec.date, ...blocks] };
}

/** A closing double quotation mark that plainly opens a quotation: attached to the word after it
 *  ("as Luther calls it, ”bombarda"), or after a comma or colon where no quotation is open
 *  ("they say,” Well, now"). */
function balanceQuotes(t) {
  let open = false;
  return t.replace(/([“”])(\s?)(?=(.?))/g, (m, q, sp, next, off, str) => {
    const before = str[off - 1] || '';
    if (q === '“') { open = true; return m; }
    if (/[A-Za-z]/.test(next) && (!sp && /^$|[\s—(]/.test(before) || sp && !open && /[,:;—]/.test(before))) { open = true; return /[,:;]/.test(before) ? ' “' : '“'; }
    open = false;
    return m;
  });
}
/** Quotes, dashes and spacing of a paragraph read from a scan. */
function tidyScanText(t) {
  // runs of quotation marks misread from one mark (‘‘ “" ’“" …): one double mark, opening or closing
  t = t.replace(/[«»]/g, '"').replace(/[“”‘’"]{2,}/g, (m, off, str) => {
    if (m === '’”' || m === '“‘') return m;
    const prev = str[off - 1] || ' ', next = str[off + m.length] || ' ';
    return /[A-Za-z0-9]/.test(next) || /[\s(—]/.test(prev) ? '“' : '”';
  }).replace(/([,;:])“/g, '$1 “').replace(/”’/g, '”').replace(/([:,])’\s+(?=[A-Z])/g, '$1 “')
    // a quotation opened with a single mark and closed with a double one is a double quotation
    .replace(/‘(?=[^‘’“”]*”)/g, '“')
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/\s*—\s*/g, '—').replace(/\s+-\s+/g, '—')
    .replace(/,"(?=[A-Za-z])/g, ', "')
    .replace(/\s{2,}/g, ' ').trim()
    // a quotation mark with a stray space inside it: "said, " If" / "pray . "
    .replace(/(^|[\s(—])"\s+(?=[A-Za-z‘'])/g, '$1"').replace(/([A-Za-z.,;:!?’'])\s+"(?=[\s,.;:!?)—]|$)/g, '$1"');
  // straight quotes → typographic, alternating within the paragraph where the side is unclear
  let open = false;
  t = t.replace(/(^|.)(["¤])(?=(.|$))/g, (m, before, mark, after) => {
    if (mark === '¤') { const q = open ? '”' : '“'; open = !open; return before + q; }
    const sb = !before || /[\s(\[—]/.test(before), sa = !after || /[\s,.;:!?)—]/.test(after);
    let q;
    if (sb && !sa) q = '“'; else if (!sb && sa) q = '”'; else q = open ? '”' : '“';
    open = q === '“';
    return before + q;
  });
  t = t.replace(/(^|[\s(\[—“])'(?=[A-Za-z])/g, '$1‘').replace(/'/g, '’').replace(/\?’\?/g, '?”');
  return balanceQuotes(t).replace(/“\s+/g, '“').replace(/\s+”/g, '”').replace(/‘\s+/g, '‘').replace(/\s+([,;:.?!’])/g, '$1').replace(/\bhut\b/g, 'but')
    // common misreadings of these scans
    .replace(/\bi tis\b/g, 'it is').replace(/\bi sin\b/g, 'is in').replace(/\bIthe\b/g, 'I the').replace(/\boutof\b/g, 'out of')
    .replace(/([,:;.!?—] )u (?=[A-Z][a-z])/g, '$1“').replace(/\/’/g, '.”').replace(/(?<!\.)\.\.(?!\.)/g, '.').replace(/\bA\. (?=[a-z])/g, 'A ')
    .replace(/\bisa\b/g, 'is a').replace(/\bim\b/g, 'in')
    // an opening single mark that is never closed is a speck on the scan (‘The answer is)
    .replace(/‘(?=(tis|twas|twere|prentice)\b)/g, '’').replace(/‘(?=[A-Za-z])(?![^‘]*’(?![A-Za-z]))/g, '')
    .replace(/\s+[a-zA-Z]$/, '').trim();
}

// ═════════════════════════════ main ═════════════════════════════
const BOOKS = [SPURGEON, ...BOUNDS];
const failed = [];
for (const spec of BOOKS) {
  if (ONLY && !ONLY.includes(spec.id)) continue;
  console.log(`\n${spec.id}`);
  try {
    const book = spec.kind === 'spurgeon' ? buildSpurgeon(spec) : buildBounds(spec);
    writeBook(book);
  } catch (e) { console.error(`  ! ${spec.id} failed: ${e.stack}`); failed.push(spec.id); }
}
if (failed.length) { console.error(`\nFailed: ${failed.join(', ')}`); process.exitCode = 1; }
