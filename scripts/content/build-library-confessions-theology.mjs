#!/usr/bin/env node
/**
 * build-library-confessions-theology.mjs — build the Library's Reformed confessions, catechisms,
 * catechism expositions and works of systematic theology.
 *
 *   node scripts/content/build-library-confessions-theology.mjs [rawDir] [--only <id,id>]
 *
 * Downloads go to <rawDir> (default .cache/library-raw-confessions) and are reused when present;
 * output is content/library/<id>.book. Every source is named in BOOKS at the bottom. Sources:
 *
 *  • CCEL ThML files, converted with ccel-to-library.mjs (Calvin's Institutes in Beveridge's
 *    1845 translation; Boyce's Abstract) or read directly (the Heidelberg Catechism with its
 *    proof texts; the Belgic Confession and Canons of Dort in the old translation of the
 *    Reformed Dutch Church in America, from Schaff's Creeds of Christendom, vol. 3, 1877).
 *    Modern material on those pages is left out: John Murray's 1953 introduction to the
 *    Institutes, and CCEL's own "Canons of Dort" (a modern translation quoting the NIV).
 *  • EEBO-TCP transcriptions (CC0) of 17th-century printings: the Westminster Confession and
 *    Larger Catechism (London 1649, with the gaps the TCP could not read restored from the
 *    Edinburgh 1671 and London 1658 printings), the Savoy Declaration (1659), the First London
 *    Baptist Confession (1644), the Directory for Family Worship (1647) and Thomas Vincent's
 *    Explicatory Catechism (1675). Original spelling is kept; only u/v, i/j, long s and the
 *    printers' "vv" are regularised. The marginal proof texts are rewritten in modern
 *    notation ("Pſal. 19. 1, 2▪ 3." → "Ps. 19:1-3") and checked against the KJV's verse counts;
 *    misprints found by collating the printings are corrected in the *_FIXES tables.
 *  • archive.org scans of 19th-century printings (Dagg's Manual of Theology, A. A. Hodge's and
 *    Robert Shaw's expositions of the Westminster Confession, Ursinus's Commentary on the
 *    Heidelberg Catechism): the OCR text is checked against a second, independent scan
 *    (crossCheck), page-foot reference notes are dropped, and the result is converted with
 *    text-to-library.mjs --ocr and tidied (running heads, split paragraphs, OCR slips).
 *
 *  • More archive.org scans, built the same way but with a page-level clean-up (cleanPages: running
 *    heads and foot-notes dropped page by page; Dagg's numbered Scripture notes put in brackets after
 *    their marks) and checked against two further scans each: Fisher's Catechism (Edinburgh 1849)
 *    and Vincent's Explicatory Catechism (Edinburgh 1837) — chapter per Shorter Catechism question,
 *    under-questions as "Q. n." headings (catechismPrep/catechismBlocks) — Dagg's Elements of Moral
 *    Science (New York 1860) and Gill's Cause of God and Truth (London 1838; its Greek, unreadable in
 *    the scan, becomes "[Greek]", logged in <rawDir>/greek-log.txt). Those were built with
 *    rawDir = the session scratchpad's raw-books-6.
 *
 * Proof notes that no printing gives cleanly, and TCP gaps left unrestored, are listed in
 * <rawDir>/build-log.txt after a run.
 * Grace Gems (rewritten texts), the Encyclopedia Puritannica Project (copyrighted
 * transcriptions) and modern translations (e.g. the CRC/URC Heidelberg and Dort) are not used.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXml, find, clean, cleanTitle, titleCase } from './ccel-to-library.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LIB = process.env.LIB_OUT ? resolve(process.env.LIB_OUT) : join(ROOT, 'content', 'library');
const CCEL = join(HERE, 'ccel-to-library.mjs');
const TEXT = join(HERE, 'text-to-library.mjs');
const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args.splice(onlyIdx, 2)[1].split(',') : null;
const RAW = resolve(args[0] || join(ROOT, '.cache', 'library-raw-confessions'));
const MAX_BYTES = 6 * 1024 * 1024;

// ════════════════════════════════ downloads ════════════════════════════════
function download(url, rel) {
  const file = join(RAW, rel);
  if (existsSync(file) && statSync(file).size > 0) return file;
  mkdirSync(dirname(file), { recursive: true });
  console.log(`  downloading ${url}`);
  execFileSync('curl', ['-sSL', '--fail', '--retry', '3', '-o', file, url], { stdio: ['ignore', 'inherit', 'inherit'] });
  return file;
}
const ccelXml = (work) => download(`https://www.ccel.org/ccel/${work}.xml`, `ccel/${work.replace('/', '_')}.xml`);
const tcpXml = (id) => download(`https://raw.githubusercontent.com/textcreationpartnership/${id}/master/${id}.xml`, `tcp/${id}.xml`);

/** Run ccel-to-library.mjs on a ThML file and return the book object (not yet saved). */
function convertCcel(xml, meta, flags = []) {
  const out = join(RAW, 'tmp', `${meta.id}.json`);
  mkdirSync(dirname(out), { recursive: true });
  const m = ['--id', meta.id, '--title', meta.title, '--author', meta.author, '--year', String(meta.year),
    '--category', meta.category, '--description', meta.description, '--source', meta.source];
  execFileSync(process.execPath, [CCEL, xml, ...m, '--out', out, ...flags], { encoding: 'utf8' });
  return JSON.parse(readFileSync(out, 'utf8'));
}

// ════════════════════════════════ output ════════════════════════════════
const txt = (b) => (typeof b === 'string' ? b : b.text);
function saveBook(book) {
  const ordered = {
    id: book.id, title: book.title, author: book.author, year: book.year, category: book.category,
    description: book.description, source: book.source, license: 'public-domain',
    chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks.filter((b) => txt(b).trim()) })).filter((c) => c.blocks.length),
  };
  const json = JSON.stringify(ordered);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new Error(`${book.id} is ${Buffer.byteLength(json)} bytes (> 6 MB)`);
  // sanity: no markup, no TCP gap markers left behind
  const bad = [];
  for (const c of ordered.chapters) for (const b of c.blocks) {
    const t = txt(b);
    if (/<\/?[a-z][^>]*>|&[a-z]+;|[⟦⟧•◊]|〈|�/.test(t)) bad.push(`${c.title}: ${t.slice(0, 120)}`);
  }
  if (bad.length) console.warn(`  ! ${book.id}: ${bad.length} blocks with leftover markup, e.g.\n    ${bad.slice(0, 5).join('\n    ')}`);
  writeFileSync(join(LIB, `${book.id}.book`), json);
  const kb = (Buffer.byteLength(json) / 1024).toFixed(0);
  console.log(`  ✓ ${book.id}.book — ${ordered.chapters.length} chapters, ${kb} KB`);
}

// ════════════════════════════════ Scripture references ════════════════════════════════
const BOOK_ORDER = ['GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL', 'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV'];
// How a reference is written in the output (the app's reference finder knows all of these)
const SHORT = {
  GEN: 'Gen.', EXO: 'Exod.', LEV: 'Lev.', NUM: 'Num.', DEU: 'Deut.', JOS: 'Josh.', JDG: 'Judg.', RUT: 'Ruth', '1SA': '1 Sam.', '2SA': '2 Sam.',
  '1KI': '1 Kgs.', '2KI': '2 Kgs.', '1CH': '1 Chr.', '2CH': '2 Chr.', EZR: 'Ezra', NEH: 'Neh.', EST: 'Esth.', JOB: 'Job', PSA: 'Ps.', PRO: 'Prov.',
  ECC: 'Eccl.', SNG: 'Song', ISA: 'Isa.', JER: 'Jer.', LAM: 'Lam.', EZK: 'Ezek.', DAN: 'Dan.', HOS: 'Hos.', JOL: 'Joel', AMO: 'Amos', OBA: 'Obad.',
  JON: 'Jonah', MIC: 'Mic.', NAM: 'Nah.', HAB: 'Hab.', ZEP: 'Zeph.', HAG: 'Hag.', ZEC: 'Zech.', MAL: 'Mal.', MAT: 'Matt.', MRK: 'Mark', LUK: 'Luke',
  JHN: 'John', ACT: 'Acts', ROM: 'Rom.', '1CO': '1 Cor.', '2CO': '2 Cor.', GAL: 'Gal.', EPH: 'Eph.', PHP: 'Phil.', COL: 'Col.', '1TH': '1 Thess.',
  '2TH': '2 Thess.', '1TI': '1 Tim.', '2TI': '2 Tim.', TIT: 'Titus', PHM: 'Philem.', HEB: 'Heb.', JAS: 'Jas.', '1PE': '1 Pet.', '2PE': '2 Pet.',
  '1JN': '1 John', '2JN': '2 John', '3JN': '3 John', JUD: 'Jude', REV: 'Rev.',
};
let VERSES = null; // VERSES[id][chapter-1] = number of verses (KJV)
function verseCounts() {
  if (VERSES) return VERSES;
  VERSES = {};
  const dir = join(ROOT, 'content', 'bible', 'kjv', 'books');
  for (const id of BOOK_ORDER) VERSES[id] = JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')).chapters.map((c) => c.length);
  return VERSES;
}
const validRef = (id, ch, v) => { const vc = verseCounts()[id]; return !!vc && ch >= 1 && ch <= vc.length && (v == null || (v >= 1 && v <= vc[ch - 1])); };

// Book names and abbreviations as 17th–19th-century printers wrote them (after ſ→s), lower-case,
// without the final period. Longest first when matching.
const NAMES = {};
{
  const add = (id, ...ns) => { for (const n of ns) NAMES[n] = id; };
  add('GEN', 'genesis', 'gen', 'gn'); add('EXO', 'exodus', 'exod', 'exo', 'ex'); add('LEV', 'leviticus', 'levit', 'lev'); add('NUM', 'numbers', 'numb', 'num');
  add('DEU', 'deuteronomy', 'deuteronomie', 'deut', 'deu', 'dt'); add('JOS', 'joshua', 'josh', 'jos'); add('JDG', 'judges', 'judg', 'jud', 'judg'); add('RUT', 'ruth');
  add('1SA', '1 samuel', '1 sam', 'i sam', '1 sa'); add('2SA', '2 samuel', '2 sam', 'ii sam', '2 sa'); add('1KI', '1 kings', '1 king', '1 kin', '1 kgs', 'i kings', '1 reg', '1 ki');
  add('2KI', '2 kings', '2 king', '2 kin', '2 kgs', 'ii kings', '2 reg', '2 ki'); add('1CH', '1 chronicles', '1 chron', '1 chro', '1 chr', '1 ch');
  add('2CH', '2 chronicles', '2 chron', '2 chro', '2 chr', '2 ch'); add('EZR', 'ezra', 'ezr'); add('NEH', 'nehemiah', 'nehem', 'neh'); add('EST', 'esther', 'esth', 'est');
  add('JOB', 'job'); add('PSA', 'psalms', 'psalm', 'psal', 'psa', 'ps', 'pss'); add('PRO', 'proverbs', 'prov', 'pro', 'prv'); add('ECC', 'ecclesiastes', 'eccles', 'eccl', 'ecc', 'eccle');
  add('SNG', 'song of solomon', 'song of songs', 'song', 'cant', 'canticles', 'cantic'); add('ISA', 'isaiah', 'isai', 'isa', 'esa', 'esay', 'esai');
  add('JER', 'jeremiah', 'jerem', 'jer'); add('LAM', 'lamentations', 'lament', 'lam'); add('EZK', 'ezekiel', 'ezek', 'ezech', 'eze', 'ezk');
  add('DAN', 'daniel', 'dan'); add('HOS', 'hosea', 'hos', 'hose'); add('JOL', 'joel'); add('AMO', 'amos'); add('OBA', 'obadiah', 'obad');
  add('JON', 'jonah', 'jon', 'jonas'); add('MIC', 'micah', 'mic', 'mich'); add('NAM', 'nahum', 'nah'); add('HAB', 'habakkuk', 'habak', 'hab');
  add('ZEP', 'zephaniah', 'zeph', 'zep'); add('HAG', 'haggai', 'hag'); add('ZEC', 'zechariah', 'zech', 'zach', 'zec', 'zac'); add('MAL', 'malachi', 'mal');
  add('MAT', 'matthew', 'matth', 'matt', 'mat', 'mt'); add('MRK', 'mark', 'mar', 'mk', 'marc'); add('LUK', 'luke', 'luk', 'lk');
  add('JHN', 'john', 'joh', 'jn'); add('ACT', 'acts', 'act'); add('ROM', 'romans', 'rom', 'ro');
  add('1CO', '1 corinthians', '1 cor', '1 co', 'i cor'); add('2CO', '2 corinthians', '2 cor', '2 co', 'ii cor'); add('GAL', 'galatians', 'gal', 'galat');
  add('EPH', 'ephesians', 'ephes', 'eph', 'ephe'); add('PHP', 'philippians', 'philip', 'phil', 'php', 'philipp'); add('COL', 'colossians', 'coloss', 'col');
  add('1TH', '1 thessalonians', '1 thess', '1 thes', '1 th'); add('2TH', '2 thessalonians', '2 thess', '2 thes', '2 th'); add('1TI', '1 timothy', '1 tim', '1 ti');
  add('2TI', '2 timothy', '2 tim', '2 ti'); add('TIT', 'titus', 'tit'); add('PHM', 'philemon', 'philem', 'phlm'); add('HEB', 'hebrews', 'hebr', 'heb');
  add('JAS', 'james', 'jam', 'jas', 'jac'); add('1PE', '1 peter', '1 pet', '1 pe'); add('2PE', '2 peter', '2 pet', '2 pe'); add('1JN', '1 john', '1 joh', '1 jo', '1 jn');
  add('2JN', '2 john', '2 joh', '2 jo'); add('3JN', '3 john', '3 joh', '3 jo'); add('JUD', 'jude'); add('REV', 'revelation', 'revel', 'rev', 'apoc', 'apocalypse');
}
const NAME_RE = new RegExp(`(?<![a-z])(${Object.keys(NAMES).sort((a, b) => b.length - a.length).map((n) => n.replace(/ /g, '\\s*')).join('|')})(?![a-z])\\.?`, 'gi');

/** Collapse a verse list: [6,7,13] → "6-7, 13". */
function verseList(vs) {
  const s = [...new Set(vs)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    parts.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`);
    i = j;
  }
  return parts.join(', ');
}
/** {id, ch, vs, tail} → "Rom. 1:19-20, 22" */
function fmtRef(r) {
  let s = `${SHORT[r.id]} ${r.ch}`;
  if (r.vs && r.vs.length) s += `:${verseList(r.vs)}`;
  if (r.toEnd) s += ' to the end';
  return s;
}

/**
 * Parse a marginal proof note as printed in the 1640s–1670s ("Rom. 2 14. 15. Rom. 1. 19, 20.
 * Pſal. 19. 1, 2▪ 3. with chap. 2, 1.") into references. After a book name the first number is
 * the chapter and the following ones are verses, until "chap.", "&" or "and" starts a new
 * chapter of the same book ("Jude v. 6": one-chapter books take verses directly). Each ref is
 * { id, ch, vs, bad } — bad when it had an unreadable digit (•) or a chapter/verse the KJV
 * doesn't have (those are dropped from it). Text that is not a reference ends the current one.
 */
const ONE_CHAPTER = new Set(['OBA', 'PHM', '2JN', '3JN', 'JUD']);
function parseProofNote(raw) {
  const s = ' ' + raw.replace(/ſ/g, 's').replace(/[▪·]/g, '.').replace(/〈◊〉/g, ' • ').replace(/\b([Ii])(?=(oh|ohn|er|erem|am|ames|ob|ud|udg|ude|os|osh|oel|onah|on)\b)/g, (m, c) => (c === 'I' ? 'J' : 'j'))
    .replace(/(?<![0-9])([1-3])\s*\.?\s*(?=[A-Za-z])/g, '$1 ')
    .replace(/\bI\s+(?=(Sam|King|Kin|Chron|Cor|Thes|Tim|Pet|Joh|John)\b)/g, '1 ').replace(/\bII\s+(?=(Sam|King|Kin|Chron|Cor|Thes|Tim|Pet|Joh|John)\b)/g, '2 ') + ' ';
  const lower = s.toLowerCase();
  const books = [];
  for (const m of s.matchAll(NAME_RE)) {
    // "11 Iohn" is "… 11. John", not "1 John"
    if (/^[1-3]/.test(m[0]) && /[0-9]/.test(s[m.index - 1] || '')) continue;
    // "… 2 Ioh. 17. 20": a one-chapter epistle is cited by verse ("2 Ioh. v. 9"), so a number before
    // "John" followed by chapter and verse is the previous reference's verse
    if (/^[23]\s*j/i.test(m[0]) && !/^\s*(v|ver|vers|verse)\b/i.test(s.slice(m.index + m[0].length))) {
      const at = m.index + m[0].search(/j/i);
      books.push({ at, end: m.index + m[0].length, id: 'JHN' });
      continue;
    }
    books.push({ at: m.index, end: m.index + m[0].length, id: NAMES[m[1].toLowerCase().replace(/\s+/g, ' ')] });
  }
  const tokens = [];
  let i = 0, bi = 0;
  while (i < s.length) {
    while (bi < books.length && books[bi].at < i) bi++;
    if (bi < books.length && books[bi].at === i) { tokens.push({ t: 'book', id: books[bi].id }); i = books[bi].end; bi++; continue; }
    const rest = s.slice(i), low = lower.slice(i);
    let m;
    if ((m = rest.match(/^[0-9•]+/))) { tokens.push({ t: 'num', v: m[0] }); i += m[0].length; continue; }
    if ((m = low.match(/^chapters?\.?|^chap\.?\s*(?=[a-z])/)) && /^chapters?/.test(low)) { tokens.push({ t: 'chapters' }); i += m[0].length; continue; }
    if ((m = low.match(/^(chap|ch|cap)\.?(?![a-z])/))) { tokens.push({ t: 'chap' }); i += m[0].length; continue; }
    if ((m = low.match(/^(verses|verse|vers|ver|vs|v)\.?(?![a-z])/))) { tokens.push({ t: 'ver' }); i += m[0].length; continue; }
    if ((m = low.match(/^(&|and|with|compared with|compared|cum|item)(?![a-z])/))) { tokens.push({ t: 'and' }); i += m[0].length; continue; }
    if ((m = low.match(/^to the end( of the chap(ter)?)?\.?/))) { tokens.push({ t: 'end' }); i += m[0].length; continue; }
    if ((m = low.match(/^(to|-|–)(?![a-z])/))) { tokens.push({ t: 'to' }); i += m[0].length; continue; }
    if ((m = low.match(/^(throughout|thoughout|per totum|the whole chapter|whole chap(ter)?|at large|title|see|also|ibid|in the margin|etc|&c)\.?/))) { i += m[0].length; continue; }
    if ((m = rest.match(/^[\s.,;:()\[\]'’]+/))) { i += m[0].length; continue; }
    if ((m = rest.match(/^[A-Za-z]+/))) { tokens.push({ t: 'word', v: m[0] }); i += m[0].length; continue; }
    i++;
  }
  const refs = [];
  let cur = null, expect = 'none', pendingRange = false, stray = false;
  const flush = () => { if (cur && (cur.ch || cur.bad)) refs.push(cur); cur = null; };
  for (const tk of tokens) {
    if (tk.t === 'book') { flush(); cur = { id: tk.id, ch: 0, vs: [], bad: false }; expect = 'ch'; if (ONE_CHAPTER.has(tk.id)) { cur.ch = 1; expect = 'v'; } continue; }
    if (tk.t === 'word') { if (cur) { cur.bad = cur.bad || !cur.ch; flush(); } stray = true; continue; }
    if (!cur) { if (tk.t === 'num') stray = true; continue; }
    if (tk.t === 'chap' || tk.t === 'and') { const id = cur.id; if (cur.ch) { flush(); cur = { id, ch: 0, vs: [], bad: false }; } expect = 'ch'; continue; }
    if (tk.t === 'chapters') { // "Job 38, 39, 40, 41. chapters"
      if (cur.ch && cur.vs.length) { const chs = [cur.ch, ...cur.vs]; const id = cur.id; cur = null; for (const c of chs) refs.push({ id, ch: c, vs: [], bad: false }); }
      continue;
    }
    if (tk.t === 'ver') { if (cur.ch) expect = 'v'; continue; }
    if (tk.t === 'end') { cur.toEnd = true; continue; }
    if (tk.t === 'to') { pendingRange = true; continue; }
    if (tk.t === 'num') {
      if (tk.v.includes('•')) { cur.bad = true; if (expect === 'ch') { cur.ch = -1; expect = 'v'; } continue; }
      const n = Number(tk.v);
      if (expect === 'ch') { cur.ch = n; expect = 'v'; pendingRange = false; continue; }
      if (cur.ch < 0) continue;
      if (pendingRange && cur.vs.length) { const a = cur.vs[cur.vs.length - 1]; for (let v = a + 1; v <= n && v - a < 60; v++) cur.vs.push(v); pendingRange = false; continue; }
      cur.vs.push(n);
    }
  }
  flush();
  const out = [];
  for (const r of refs) {
    if (r.ch < 0 || !validRef(r.id, r.ch)) { out.push({ ...r, ch: 0, vs: [], bad: true }); continue; }
    const ok = r.vs.filter((v) => validRef(r.id, r.ch, v));
    if (ok.length !== r.vs.length) r.bad = true;
    r.vs = ok;
    out.push(r);
  }
  return { refs: out, unsure: stray || !out.length || out.some((r) => r.bad) };
}
const fmtRefs = (refs) => refs.filter((r) => r.ch > 0).map(fmtRef).join('; ');

/** CCEL scripRef parsed="|Rom|14|7|0|0" → {id, ch, vs} */
const OSIS = { Gen: 'GEN', Exod: 'EXO', Lev: 'LEV', Num: 'NUM', Deut: 'DEU', Josh: 'JOS', Judg: 'JDG', Ruth: 'RUT', '1Sam': '1SA', '2Sam': '2SA', '1Kgs': '1KI', '2Kgs': '2KI', '1Chr': '1CH', '2Chr': '2CH', Ezra: 'EZR', Neh: 'NEH', Esth: 'EST', Job: 'JOB', Ps: 'PSA', Prov: 'PRO', Eccl: 'ECC', Song: 'SNG', Isa: 'ISA', Jer: 'JER', Lam: 'LAM', Ezek: 'EZK', Dan: 'DAN', Hos: 'HOS', Joel: 'JOL', Amos: 'AMO', Obad: 'OBA', Jonah: 'JON', Mic: 'MIC', Nah: 'NAM', Hab: 'HAB', Zeph: 'ZEP', Hag: 'HAG', Zech: 'ZEC', Mal: 'MAL', Matt: 'MAT', Mark: 'MRK', Luke: 'LUK', John: 'JHN', Acts: 'ACT', Rom: 'ROM', '1Cor': '1CO', '2Cor': '2CO', Gal: 'GAL', Eph: 'EPH', Phil: 'PHP', Col: 'COL', '1Thess': '1TH', '2Thess': '2TH', '1Tim': '1TI', '2Tim': '2TI', Titus: 'TIT', Phlm: 'PHM', Heb: 'HEB', Jas: 'JAS', '1Pet': '1PE', '2Pet': '2PE', '1John': '1JN', '2John': '2JN', '3John': '3JN', Jude: 'JUD', Rev: 'REV' };
function parsedRef(p) {
  const [, b, c1, v1, c2, v2] = p.split('|');
  const id = OSIS[b];
  if (!id) return null;
  const ch = Number(c1), v = Number(v1), ec = Number(c2), ev = Number(v2);
  const r = { id, ch, vs: [] };
  if (v) {
    if (ec && ec !== ch) return { ...r, vs: [v], cross: { ch: ec, v: ev } };
    r.vs.push(v);
    if (ev && ev > v) for (let x = v + 1; x <= ev; x++) r.vs.push(x);
  }
  return r;
}
/** Merge consecutive refs to the same chapter: [Rom 14:7][Rom 14:8] → Rom 14:7-8 */
function mergeRefs(refs) {
  const out = [];
  for (const r of refs) {
    const last = out[out.length - 1];
    if (last && last.id === r.id && last.ch === r.ch && !last.cross && !r.cross && last.vs.length && r.vs.length) last.vs.push(...r.vs);
    else out.push({ ...r, vs: [...r.vs] });
  }
  return out;
}
const fmtAnyRef = (r) => (r.cross ? `${SHORT[r.id]} ${r.ch}:${r.vs[0]}-${r.cross.ch}:${r.cross.v}` : fmtRef(r));

const SUP = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
const sup = (n) => String(n).split('').map((d) => SUP[+d]).join('');

// ════════════════════════════════ EEBO-TCP texts ════════════════════════════════
let VOCAB = null; // word → count, from the KJV and the (transcribed, not scanned) books already in the library
function vocab() {
  if (VOCAB) return VOCAB;
  VOCAB = new Map();
  const addText = (t) => { for (const w of t.toLowerCase().match(/[a-z]+/g) || []) VOCAB.set(w, (VOCAB.get(w) || 0) + 1); };
  const kjv = join(ROOT, 'content', 'bible', 'kjv', 'books');
  for (const f of readdirSync(kjv)) for (const c of JSON.parse(readFileSync(join(kjv, f), 'utf8')).chapters) for (const v of c) addText(v);
  const lib = join(ROOT, 'content', 'library');
  const mine = new Set(BOOKS.map((b) => `${b.id}.book`));
  for (const f of readdirSync(lib)) {
    if (!f.endsWith('.book') || mine.has(f)) continue;
    try {
      const b = JSON.parse(readFileSync(join(lib, f), 'utf8'));
      if (/archive\.org|textcreationpartnership/.test(b.source || '')) continue; // modern-spelled transcriptions only
      for (const c of b.chapters || []) for (const x of c.blocks) addText(txt(x));
    } catch { /* a book another script is writing right now */ }
  }
  return VOCAB;
}
const known = (w) => vocab().has(w.toLowerCase());

/**
 * Regularise the printer's letter forms only: long s, "vv"/"VV" for w, u/v and i/j used by
 * position ("vnto", "haue", "Iesus"). A swap is made only when the result is a known word and
 * the original is not, so the original spelling ("shew", "Sathan", "woorks") is untouched.
 */
function regularise(s) {
  s = s.replace(/ſ/g, 's').replace(/VV/g, 'W').replace(/vv/g, 'w').replace(/Vv/g, 'W');
  return s.replace(/[A-Za-z]+/g, (w) => {
    if (known(w) || !/[uvijUVIJ]/.test(w)) return w;
    const cands = new Set();
    if (/^[IJ][a-z]/.test(w)) cands.add('J' + w.slice(1));
    if (/^[ij][a-z]/.test(w)) cands.add('j' + w.slice(1));
    if (/^V[bcdfghklmnprstvwxz]/.test(w)) return 'U' + w.slice(1); // "Vnto", "Vniversall", "Vse" (V before a consonant is always U)
    if (/^[VU]/.test(w)) cands.add('U' + w.slice(1));
    if (/^v/.test(w)) cands.add('u' + w.slice(1));
    const swapped = w.replace(/(?<=.)v/g, 'u').replace(/^([A-Za-z])/, '$1');
    for (const base of [w, ...cands]) {
      if (known(base)) return base;
      // inner u→v / v→u swaps, one at a time and all at once
      const inner = [base.replace(/(?<=.)u(?=[aeiou])/g, 'v'), base.replace(/(?<=.)v(?![aeiou])/g, 'u'), base.replace(/(?<=.)v/g, 'u')];
      for (const c of inner) if (known(c)) return c;
    }
    void swapped;
    return [...cands].find(known) || w;
  });
}

/** Undo TCP markup that isn't structure: hyphenation, glyphs, abbreviation strokes, gaps. */
function tcpPrep(xml) {
  return xml
    .replace(/<g ref="char:EOL(?:un)?hyphen"\/>\s*(?:<pb[^>]*\/>\s*)*/g, '')
    .replace(/<g ref="char:punc">([^<]*)<\/g>/g, (m, c) => (c === '▪' ? '.' : c))
    .replace(/<g ref="char:V">[^<]*<\/g>/g, 'U')
    .replace(/([a-zA-Z])<g ref="char:cmbAbbrStroke">[^<]*<\/g>(?=([a-z]?))/g, (m, v, nx) => v + (/[bpm]/.test(nx) ? 'm' : 'n'))
    .replace(/<g ref="char:[^"]*">([^<]*)<\/g>/g, '$1')
    .replace(/<gap\b[^>]*reason="foreign"[^>]*>[\s\S]*?<\/gap>/g, '[Greek]')
    .replace(/<gap\b[^>]*reason="missing"[^>]*>[\s\S]*?<\/gap>/g, ' ⟦MISSING⟧ ')
    .replace(/<gap\b[^>]*extent="(\d+) letters?"[^>]*>[\s\S]*?<\/gap>/g, (m, n) => '•'.repeat(Number(n)))
    .replace(/<gap\b[^>]*extent="1 letter"[^>]*\/>/g, '•')
    .replace(/<gap\b[^>]*>[\s\S]*?<\/gap>|<gap\b[^>]*\/>/g, ' 〈◊〉 ')
    .replace(/<seg rend="decorInit">([^<]*)<\/seg>/g, '$1');
}
const tcpDoc = (id) => parseXml(tcpPrep(readFileSync(tcpXml(id), 'utf8')));
const kids = (n, name) => (typeof n === 'string' ? [] : n.children.filter((c) => typeof c !== 'string' && (!name || c.name === name)));
const flat = (s) => s.replace(/\s+/g, ' ').trim();
/** Text of a TEI element. Notes become markers \u0001k\u0001 (k = index into `notes`); pb/figure dropped. */
function teiText(node, notes) {
  if (typeof node === 'string') return node;
  if (['pb', 'figure', 'milestone', 'fw'].includes(node.name)) return '';
  if (node.name === 'note') {
    if (!notes) return '';
    notes.push(flat(teiText({ ...node, name: 'span' }, null)));
    return `\u0001${notes.length - 1}\u0001`;
  }
  if (node.name === 'lb') return ' ';
  return node.children.map((c) => teiText(c, notes)).join('');
}
/** Tidy a paragraph: spacing, punctuation spacing, letter-form regularisation. */
function tidy(s) {
  return regularise(flat(s))
    .replace(/\s+([,.;:?!)])/g, '$1').replace(/\(\s+/g, '(')
    .replace(/([,;:])(?=[A-Za-z])/g, '$1 ')
    .replace(/&/g, '&').replace(/\s{2,}/g, ' ').trim();
}

// ── restoring the letters the TCP keyers could not read ──
const normTok = (w) => w.toLowerCase().replace(/ſ/g, 's').replace(/[^a-z0-9•]/g, '').replace(/v/g, 'u').replace(/j/g, 'i').replace(/e$/, '');
/**
 * Fill gaps (• or 〈◊〉) in `base` from `alt`, another printing of the same text: the two are
 * aligned word by word (LCS on normalised words) and each unreadable word in `base` takes the
 * word at the same place in `alt`, when that one is legible.
 */
function fillFrom(base, alt) {
  if (!/[•◊]/.test(base) || !alt) return base;
  const A = base.split(/(\s+)/).filter((x) => x && !/^\s+$/.test(x));
  const B = alt.split(/(\s+)/).filter((x) => x && !/^\s+$/.test(x));
  const a = A.map(normTok), b = B.map(normTok);
  const n = a.length, m = b.length;
  if (n * m > 4e6) return base;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] && !/[•◊]/.test(A[i]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs = []; // matched (i,j)
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] === b[j] && !/[•◊]/.test(A[i])) { pairs.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  pairs.unshift([-1, -1]); pairs.push([n, m]);
  const out = [...A];
  for (let k = 0; k + 1 < pairs.length; k++) {
    const [i0, j0] = pairs[k], [i1, j1] = pairs[k + 1];
    const ga = A.slice(i0 + 1, i1), gb = B.slice(j0 + 1, j1);
    if (!ga.length || !ga.some((w) => /[•◊]/.test(w))) continue;
    if (ga.length === gb.length) {
      ga.forEach((w, x) => {
        if (/[•◊]/.test(w) && !/[•◊]/.test(gb[x])) {
          // keep base punctuation around the word if alt lacks it
          const core = gb[x];
          out[i0 + 1 + x] = core;
        }
      });
    } else if (ga.length === 1 && ga[0].includes('〈◊〉') && gb.length && gb.length <= 4 && !gb.some((w) => /[•◊]/.test(w))) {
      out[i0 + 1] = gb.join(' ');
    } else {
      // a "〈◊〉" token standing for one or more words: take the alt words between the anchors
      const g = ga.findIndex((w) => w === '〈◊〉');
      if (g >= 0 && gb.length === ga.length - 1 + 1) out[i0 + 1 + g] = gb[g] || out[i0 + 1 + g];
    }
  }
  return out.join(' ');
}
/** Restore single unreadable letters when exactly one known word fits ("sal•ation" → "salvation"). */
function fillByVocab(s) {
  return s.replace(/[A-Za-zſ]*•+[A-Za-zſ•]*/g, (w) => {
    if (!/[A-Za-z]/.test(w) || (w.match(/•/g) || []).length > 2) return w;
    const re = new RegExp(`^${w.toLowerCase().replace(/ſ/g, 's').replace(/•/g, '[a-z]')}$`);
    const hits = [...vocab().keys()].filter((k) => re.test(k));
    if (hits.length === 1 || (hits.length > 1 && (vocab().get(hits.sort((x, y) => vocab().get(y) - vocab().get(x))[0]) > 20 * (vocab().get(hits[1]) || 1)))) {
      const h = hits[0];
      return /^[A-Z]/.test(w) ? h[0].toUpperCase() + h.slice(1) : h;
    }
    return w;
  });
}

// ════════════════════════════════ shared ThML helpers ════════════════════════════════
const ROMAN_N = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
function roman(r) { r = r.toUpperCase(); let n = 0; for (let i = 0; i < r.length; i++) { const v = ROMAN_N[r[i]], w = ROMAN_N[r[i + 1]] || 0; n += v < w ? -v : v; } return n; }
/** "Rom. iii. 19" → "Rom. 3:19", "vi. 23" → "6:23", "1 Chron. xxix. 10,11, 12" → "1 Chron. 29:10-12" */
function modernRef(s) {
  return s.replace(/\b([ivxlc]+)\.\s*(\d+)/g, (m, r, v) => `${roman(r)}:${v}`)
    .replace(/(\d+):(\d+(?:\s*,\s*\d+)+)/g, (m, c, vs) => `${c}:${verseList(vs.split(/\s*,\s*/).map(Number))}`);
}
/** Plain text of a ThML node: notes/pb dropped; scripRef text modernised; <br> → space. */
function thmlText(node, opts = {}) {
  if (typeof node === 'string') return node;
  if (['note', 'pb', 'index', 'insertIndex', 'img'].includes(node.name)) return '';
  if (node.name === 'br') return opts.br ?? ' ';
  if (node.name === 'scripRef' && opts.modernRefs) return modernRef(node.children.map((c) => thmlText(c, opts)).join(''));
  return node.children.map((c) => thmlText(c, opts)).join('');
}
function findAll(node, pred, acc = []) {
  if (typeof node === 'string') return acc;
  if (pred(node)) acc.push(node);
  for (const c of node.children) findAll(c, pred, acc);
  return acc;
}
const byId = (doc, id) => find(doc, (e) => e.attrs && e.attrs.id === id);
const capFirst = (s) => s.replace(/^[a-z]/, (c) => c.toUpperCase());

// ════════════════════════════════ builders ════════════════════════════════
function calvinTitles(book, bookNo) {
  const ORD = ['First', 'Second', 'Third', 'Fourth'];
  for (const c of book.chapters) {
    c.title = c.title.replace(/^Chapter (\d+)\.\s*-\s*/, 'Chapter $1. ').replace(/\s+—/g, '—').replace(/—([a-z])/g, (m, x) => '—' + x.toUpperCase())
      .replace(/^(Chapter \d+\. )([a-z])/, (m, p, x) => p + x.toUpperCase()).replace(/\. ([a-z])/g, (m, x) => '. ' + x.toUpperCase());
    if (/^Argument$/i.test(c.title)) c.title = `Argument of the ${ORD[bookNo - 1]} Book`;
    // The section summaries Beveridge put at the head of each chapter: "Sections." then 1., 2., … ;
    // the chapter itself starts when the numbering returns to 1.
    const i = c.blocks.findIndex((b) => txt(b).trim() === 'Sections.');
    if (i >= 0) {
      c.blocks[i] = { t: 'h', text: 'Sections' };
      let last = 0;
      for (let k = i + 1; k < c.blocks.length; k++) {
        const m = txt(c.blocks[k]).match(/^(\d+)\.\s/);
        if (!m) { if (typeof c.blocks[k] === 'string' && last) { c.blocks[k] = { t: 'q', text: c.blocks[k] }; continue; } break; }
        const n = Number(m[1]);
        if (n <= last && n === 1) break;
        last = n;
        c.blocks[k] = { t: 'q', text: txt(c.blocks[k]) };
      }
    }
    for (const [k, b] of c.blocks.entries()) if (typeof b === 'string') c.blocks[k] = b.replace(/\[From an epitome of the institutions, by gaspar olevian\.\]/i, '[From an Epitome of the Institutions, by Gaspar Olevian.]')
      .replace(/^\[prefixed to/, '[Prefixed to').replace(/\b(strasburg|geneva|french)\b/g, (w) => w[0].toUpperCase() + w.slice(1));
  }
}
function buildCalvin(meta) {
  const xml = ccelXml('calvin/institutes');
  const book = convertCcel(xml, meta, ['--level', '2', '--only', meta.part, '--min-chars', '300']);
  calvinTitles(book, meta.bookNo);
  return book;
}

// The first question of each Lord's Day (the CCEL file misnumbers a few of its Lord's Day headings)
const LORDS_DAYS = [1, 3, 6, 9, 12, 16, 20, 24, 26, 27, 29, 31, 33, 35, 37, 40, 45, 46, 50, 53, 54, 57, 59, 62, 65, 69, 72, 75, 78, 80, 83, 86, 88, 92, 96, 99, 101, 103, 104, 105, 108, 110, 112, 113, 116, 120, 122, 123, 124, 125, 126, 127];
const HEIDELBERG_PARTS = { 1: 'The First Part: Of the Misery of Man', 12: 'The Second Part: Of Man’s Deliverance', 86: 'The Third Part: Of Thankfulness' };
function buildHeidelberg(meta) {
  const doc = parseXml(readFileSync(ccelXml('anonymous/heidelberg'), 'utf8'));
  const body = byId(doc, 'ii');
  const chapters = [];
  let ch = null;
  let q = null; // { letters: Map(letter → n) }
  for (const p of findAll(body, (e) => e.name === 'p')) {
    const raw = clean(thmlText(p)).replace(/^\d+\.\s*Lord['’]s Day\s+(?=Question)/, '')
      .replace(/\bDenteronomy\b/g, 'Deuteronomy').replace(/\bdump images\b/g, 'dumb images');
    if (/^(\d+\.\s*)?Lord['’]s Day$/i.test(raw)) continue;
    if (/^Question \d+\./.test(raw)) {
      const m = raw.match(/^Question (\d+)\.\s*(.*?)\s*Answer\.\s*(.*)$/s);
      if (!m) throw new Error(`Heidelberg: cannot split ${raw.slice(0, 80)}`);
      const qn = Number(m[1]);
      const ld = LORDS_DAYS.indexOf(qn);
      if (ld >= 0) {
        ch = { title: `Lord’s Day ${ld + 1}`, blocks: [] };
        if (HEIDELBERG_PARTS[qn]) ch.blocks.push({ t: 'h', text: HEIDELBERG_PARTS[qn] });
        chapters.push(ch);
      }
      q = { letters: new Map() };
      let n = 0;
      const ans = m[3].replace(/\s*\(([a-z])\)/g, (mm, l) => { if (!q.letters.has(l)) q.letters.set(l, ++n); return sup(q.letters.get(l)); });
      ch.blocks.push({ t: 'h', text: `Q. ${qn}. ${m[2]}` }, ans);
      continue;
    }
    if (/^\([a-z]\)/.test(raw) && q) {
      // proof texts written out: "(a) Rom. 14:7 For none of us … (b) 1 Cor. 6:19 …"
      const groups = [];
      let cur = null;
      const walk = (node) => {
        for (const c of node.children) {
          if (typeof c === 'string') { for (const mm of c.matchAll(/\(([a-z])\)/g)) { cur = { l: mm[1], refs: [] }; groups.push(cur); } continue; }
          if (c.name === 'scripRef') { const r = c.attrs.parsed && parsedRef(c.attrs.parsed.split(';')[0]); if (r && cur) cur.refs.push(r); continue; }
          walk(c);
        }
      };
      walk(p);
      const items = groups.filter((g) => g.refs.length).map((g) => `${sup(q.letters.get(g.l) ?? '?')} ${mergeRefs(g.refs).map(fmtAnyRef).join('; ')}`);
      if (items.length) ch.blocks.push(`Scripture proofs: ${items.join(' · ')}`);
      continue;
    }
    if (raw && ch) ch.blocks.push(raw);
  }
  if (chapters.length !== 52) throw new Error(`Heidelberg: ${chapters.length} Lord's Days`);
  return { ...meta, chapters };
}

/** The English column of Schaff's parallel French/English Belgic Confession, with the proof texts from the French notes. */
function buildBelgic(meta) {
  const doc = parseXml(readFileSync(ccelXml('schaff/creeds3'), 'utf8'));
  const div = byId(doc, 'iv.viii');
  const chapters = [];
  let art = null, para = null, refs = [];
  const finish = () => {
    if (!art) return;
    refs = [];
  };
  for (const tr of findAll(div, (e) => e.name === 'tr')) {
    const tds = kids(tr, 'td');
    if (tds.length !== 2) continue;
    const en = clean(thmlText(tds[1]));
    const fr = tds[0];
    const am = en.match(/^Art\.\s*([IVXL]+)\.?$/i);
    if (am) { finish(); art = { title: `Article ${roman(am[1])}`, blocks: [] }; chapters.push(art); para = null; continue; }
    if (!art) continue;
    for (const sr of findAll(fr, (e) => e.name === 'scripRef')) { const r = sr.attrs.parsed && parsedRef(sr.attrs.parsed.split(';')[0]); if (r) refs.push(r); }
    if (!en) continue;
    const style = tds[1].attrs.style || '';
    if (/text-align:\s*center/.test(style) && !/[a-z]/.test(en) && art.title.match(/^Article \d+$/)) { art.title += `. ${cleanTitle(en)}`; continue; }
    if (/text-indent/.test(style) || !para) { para = { i: art.blocks.length }; art.blocks.push(en); } else art.blocks[para.i] = `${art.blocks[para.i]} ${en}`.replace(/\s+/g, ' ');
  }
  finish();
  const TYPO = [[/\bOp\b/g, 'of'], [/\bProm\b/g, 'from'], [/\btheii\b/g, 'their'], [/Christ' Intercession/g, 'Christ’s Intercession'], [/\bnpon\b/g, 'upon'], [/\btbeir\b/g, 'their'], [/\bsonls\b/g, 'souls'], [/\bJesns\b/g, 'Jesus'], [/\bby Mm\b/g, 'by him'], [/\bassumer\b/g, 'assume']];
  for (const c of chapters) { for (const [a, b] of TYPO) c.title = c.title.replace(a, b); c.title = c.title.replace(/^(Article \d+\. )([a-z])/, (m, p, x) => p + x.toUpperCase()); c.blocks = c.blocks.map((b) => TYPO.reduce((x, [r, w]) => x.replace(r, w), b)); }
  return { ...meta, chapters };
}

/** The English Canons of Dort (RDC translation) at the end of Schaff's Latin text. */
function buildDort(meta) {
  const doc = parseXml(readFileSync(ccelXml('schaff/creeds3'), 'utf8'));
  const div = byId(doc, 'iv.xvi');
  const all = kids(div).filter((e) => ['p', 'h4'].includes(e.name));
  const start = all.findIndex((e) => e.name === 'h4' && /Canons of the/i.test(thmlText(e)));
  const chapters = [];
  let ch = null;
  for (const e of all.slice(start + 1)) {
    const t = clean(thmlText(e, { modernRefs: true })).replace(/^A\s?rt\s?\.?\s*([IVXL]+)\./, (m, r) => `Article ${roman(r)}.`);
    if (!t || /^\[We append/.test(t) || /^As held by/.test(t)) continue;
    if (/^Conclusion\b/.test(t) && ch && !/^Conclusion/.test(ch.title)) { ch = { title: 'Conclusion', blocks: [] }; chapters.push(ch); }
    if (/HEADS? OF DOCTRINE/.test(t)) { ch = { title: cleanTitle(t).replace(/\.$/, ''), blocks: [] }; chapters.push(ch); continue; }
    if (!ch) continue;
    if (ch.blocks.length === 0 && /font-style:\s*italic/.test(e.attrs.style || '')) { ch.title += `: ${t.replace(/\.$/, '')}`; continue; }
    ch.blocks.push(t.replace(/(^|\s)' (?=[A-Z])/g, "$1'"));
  }
  return { ...meta, chapters };
}

/**
 * CCEL's Boyce spells Greek words letter by letter ("[pi][nu][epsilon][upsilon]ua (pneuma)").
 * Where Boyce gives a transliteration in brackets, keep that; otherwise write the Greek letters.
 */
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω' };
const GREEK_WORD = String.raw`[A-Za-z]*(?:\[(?:${Object.keys(GREEK).join('|')})\][A-Za-z]*)+`;
function fixBoyceGreek(book) {
  const phrase = new RegExp(`${GREEK_WORD}(?:\\s${GREEK_WORD})*`, 'g');
  const withTr = new RegExp(`(${GREEK_WORD}(?:\\s${GREEK_WORD})*)\\s?\\(([^),]+)(?:,\\s*([^)]*))?\\)`, 'g');
  const toGreek = (w) => w.replace(/\[([a-z]+)\]/g, (m, n) => GREEK[n]).replace(/[aAdu]/g, (c) => ({ a: 'α', A: 'Α', d: 'δ', u: 'μ' })[c]);
  const fix = (t) => t.replace(withTr, (m, g, tr, rest) => (rest ? `${tr.trim()} (${rest.trim()})` : tr.trim()))
    .replace(phrase, (m) => toGreek(m)).replace(/\baand\b/g, 'and');
  for (const c of book.chapters) c.blocks = c.blocks.map((b) => (typeof b === 'string' ? fix(b) : { ...b, text: fix(b.text) }));
  return book;
}

// ════════════════════════════════ EEBO-TCP builders ════════════════════════════════
/** "ALthough" / "GOd" / "THere" / "IT pleased" (a decorated initial) → "Although" … */
const fixInitial = (t) => t.replace(/^OVr\b/, 'Our').replace(/^([A-Z])([A-Z]+)(?=[a-z])/, (m, a, b) => a + b.toLowerCase()).replace(/^([A-Z])([A-Z]{1,2})\b(?= [a-z])/, (m, a, b) => a + b.toLowerCase());
/** Block items (head / p / list) of a TEI element in reading order: { kind, text (note markers \u0001k\u0001), notes } */
function teiItems(el, out = []) {
  for (const c of kids(el)) {
    if (c.name === 'div') { teiItems(c, out); continue; }
    if (c.name === 'head' || c.name === 'p' || c.name === 'l' || c.name === 'item') {
      const notes = [];
      const text = flat(teiText(c, notes).replace(/\u0001(\d+)\u0001/g, ' \u0001$1\u0001 '));
      if (text || notes.length) out.push({ kind: c.name, text, notes });
      continue;
    }
    if (['list', 'lg', 'q', 'sp', 'closer', 'opener', 'argument', 'floatingText', 'body', 'trailer', 'signed', 'salute', 'dateline', 'byline'].includes(c.name)) { teiItems(c, out); continue; }
  }
  return out;
}
/** Turn note markers into superscript numbers, continuing the count `state.n`. Returns { text, notes: [{n, raw}] }. */
function numberNotes(item, state) {
  const used = [];
  const text = item.text.replace(/\s*\u0001(\d+)\u0001\s*/g, (m, k) => { const n = ++state.n; used.push({ n, raw: item.notes[Number(k)] }); return `${sup(n)} `; })
    .replace(/(\S)\s+([¹²³⁴⁵⁶⁷⁸⁹⁰]+)/g, '$1$2').replace(/([¹²³⁴⁵⁶⁷⁸⁹⁰]+)\s+([,.;:?!)])/g, '$1$2').replace(/([¹²³⁴⁵⁶⁷⁸⁹⁰]+)([,.;:])/g, '$2$1')
    .replace(/\s{2,}/g, ' ').trim();
  return { text, notes: used };
}
const stripMarkers = (t) => t.replace(/\s*\u0001\d+\u0001\s*/g, ' ');
/**
 * Resolve a proof note: parse the base printing's note; if it has an unreadable or impossible
 * reference, use the same note in another printing when that one reads cleanly.
 */
const proofLog = [];
/**
 * Resolve a proof note. Each reference the base printing gives cleanly is kept; one with an
 * unreadable or impossible number is replaced by the same reference (same book, same place in
 * the list) in another printing when that one is clean, else cut back to what is certain.
 */
function resolveProof(raw, alts, where) {
  const a = parseProofNote(raw);
  if (!a.unsure) return a.refs;
  const others = alts.filter(Boolean).map(parseProofNote);
  const out = a.refs.map((r, k) => {
    if (!r.bad) return r;
    for (const o of others) {
      // the same book at the same position, or the only ref to that book
      const cands = o.refs.filter((x) => x.id === r.id && !x.bad && x.ch > 0);
      const same = o.refs[k] && o.refs[k].id === r.id && !o.refs[k].bad && o.refs[k].ch > 0 ? o.refs[k] : (cands.length === 1 ? cands[0] : null);
      if (same) return { ...same, fixed: true };
    }
    return r;
  });
  const left = out.filter((r) => r.bad && !r.fixed);
  if (left.length) proofLog.push(`${where}: "${flat(raw)}"${alts.filter(Boolean).map((x) => ` | "${flat(x)}"`).join('')} → ${fmtRefs(out) || '(none)'}`);
  return out;
}
function proofLine(notes) {
  const parts = notes.map((x) => (fmtRefs(x.refs) ? `${sup(x.n)} ${fmtRefs(x.refs)}` : null)).filter(Boolean);
  return parts.length ? `Scripture proofs: ${parts.join(' · ')}` : null;
}
/** Fill gaps in `text` from the alternatives in turn, then single letters from the vocabulary. */
function restore(text, alts) {
  let t = text;
  for (const a of alts) if (a && /[•◊]/.test(t)) t = fillFrom(t, a);
  return fillByVocab(t);
}
const gapLog = [];
/** Letters no printing let us restore automatically, read from the context (keys keep the TCP's gap marks). */
const GAP_FIXES = [
  ['th• Powers', 'the Powers'], ['our ••ith', 'our Faith'], ['greater ••••tude', 'greater latitude'], ['nor ••tisfie', 'nor satisfie'], ['more humbl• and', 'more humble and'],
  ['Bel•evers', 'Believers'], ['particular Church•,', 'particular Churches,'], ['themselv•s', 'themselves'], ['cohab••ation', 'cohabitation'], ['plan•ed', 'planted'],
  ['cases o• difficulties', 'cases of difficulties'], ['Reasons, 〈◊〉 well', 'Reasons, as well'], ['is to ••r up', 'is to stir up'], ['hastened •nto the', 'hastened into the'], ['so non• are', 'so none are'], ['among •hem', 'among them'], ['o• •n Administrations', 'or in Administrations'], ['in •he Censures', 'in the Censures'], ['joyn h•mself', 'joyn himself'], ['in general ••e concerned', 'in general are concerned'], ['Union an• Edification', 'Union and Edification'], ['any Church 〈◊〉 injured', 'any Church are injured'],
];
function finalText(t, where) {
  for (const [a, b] of GAP_FIXES) if (t.includes(a)) t = t.split(a).join(b);
  t = tidy(t);
  if (/[•◊]/.test(t)) {
    gapLog.push(`${where}: ${t.match(/.{0,40}[•◊〈〉]+.{0,40}/)?.[0]}`);
    t = t.replace(/\s*〈◊〉\s*/g, ' … ').replace(/[A-Za-z]*•+[A-Za-z•]*/g, '…').replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ');
  }
  return t;
}

/**
 * Misprints and keying slips in the base printing, found by collating it word by word with the
 * other printing(s) (see the header). Each pair is applied to the finished text and must match.
 */
function applyFixes(book, fixes) {
  const used = new Set();
  const fix = (t) => { for (const [a, b] of fixes) if (t.includes(a)) { t = t.split(a).join(b); used.add(a); } return t; };
  for (const c of book.chapters) { c.title = fix(c.title); c.blocks = c.blocks.map((b) => (typeof b === 'string' ? fix(b) : { ...b, text: fix(b.text) })); }
  for (const [a] of fixes) if (!used.has(a)) console.warn(`  ! ${book.id}: correction not applied: "${a}"`);
  return book;
}
/** Margin-note letters the keyers left in the text ("care ſ, that", "Election t. So"). */
function dropStrayLetters(book) {
  const f = (t) => t.replace(/([a-z])\s+[b-hj-np-zſ](?=[,.;:\]])/g, '$1').replace(/^W Hat\b/, 'What')
    .replace(/\b([A-Z]) ([A-Z][a-z]+)/g, (m, a, w) => (known((a + w).toLowerCase()) && !known(w.toLowerCase()) ? a + w.toLowerCase() : m));
  for (const c of book.chapters) c.blocks = c.blocks.map((b) => (typeof b === 'string' ? f(b) : { ...b, text: f(b.text) }));
  return book;
}
/** Keying slips and misprints of single words (each checked against the other printing). */
const WESTMINSTER_WORDS = {
  furure: 'future', ocasions: 'occasions', estectually: 'effectually', tanslates: 'translates', domininion: 'dominion', whatsover: 'whatsoever',
  hypoctites: 'hypocrites', approbarion: 'approbation', whethe: 'whether', carelessy: 'carelessly', mostrighteous: 'most righteous', saltion: 'salvation',
  crated: 'created', admistred: 'administred', conceiyed: 'conceived', Iutification: 'Justification', commnuion: 'communion', Commandemnets: 'Commandements',
  Relgion: 'Religion', unwife: 'unwise', guiltiesse: 'guiltlesse', thanskgiving: 'thanksgiving', drunkennessee: 'drunkennesse', Wbat: 'What',
  Iewes: 'Jewes', fot: 'for', maitaining: 'maintaining', Congations: 'Congregations', Assemby: 'Assembly', Athough: 'Although', Caufe: 'Cause', Hicrarchie: 'Hierarchie', unhapy: 'unhappy', Iudiciall: 'Judiciall', notwithstandding: 'notwithstanding', Asscention: 'Ascension', refurrection: 'resurrection',
};
function wordFixes(book, map) {
  const re = new RegExp(`\\b(${Object.keys(map).join('|')})\\b`, 'g');
  const f = (t) => t.replace(re, (w) => map[w]);
  for (const c of book.chapters) c.blocks = c.blocks.map((b) => (typeof b === 'string' ? f(b) : { ...b, text: f(b.text) }));
  return book;
}
const WCF_FIXES = [
  ['yet are they sufficient to give', 'yet are they not sufficient to give'], ['receive, d because', 'received because'],
  ['it is to made voluntarily', 'it is to be made voluntarily'], ['Sun of Perdition', 'Son of Perdition'], ['in fringe the title', 'infringe the title'],
  ['might in fect the', 'might infect the'], ['carrying he about', 'carrying them about'], ['Supertitions, ye,', 'Superstitions; yea,'],
  ['Directions for better ordering', 'Directions for the better ordering'], ['regenerate partdoth', 'regenerate part doth'],
  ['to fall our, according', 'to fall out, according'], ['Henry …, Scriba', 'Henry Roborough, Scriba'], ['each man hath in goods', 'each man hath in his goods'],
];
const WLC_FIXES = [
  ['& … no. thing', '& requiring nothing'], ['… disposednesse', 'indisposednesse'], ['Sanctication', 'Sanctification'], ['perversenesse o-heart', 'perversenesse of heart'],
  ['What are the Decrees of?', 'What are the Decrees of God?'], ['forbidding to eat the Tree', 'forbidding to eat of the Tree'],
  ['execute the Office a King', 'execute the Office of a King'], ['advanced to highest favour', 'advanced to the highest favour'],
  ['Sacrament of Lords Supper', 'Sacrament of the Lords Supper'], ['acknowledging by nature', 'acknowledging that by nature'],
  ['to be get the Son', 'to beget the Son'], ['in comprehensible', 'incomprehensible'], ['in tha the who', 'in that he who'],
  ['Sanctificati-be', 'Sanctification be'], ['all may wacth and', 'all may watch and'], ['by the Spirit² and work of God', 'by the Spirit² and word of God'],
  ['he was creared', 'he was created'], ['as Godman he', 'as God-man he'], ['other Wise', 'otherwise'], ['resissing', 'resisting'],
  ['grace,¹ where by,', 'grace,¹ whereby,'], ['are for given', 'are forgiven'], ['vexations, law suits', 'vexatious law-suits'],
  ['in cur nature', 'in our nature'], ['they he again united', 'they be again united'], ['the nor having', 'the not having'], ['worke, thon,', 'worke, thou,'],
  ['nor his or nor', 'nor his ox, nor'], ['rule bath God', 'rule hath God'], ['the Law, be requireth', 'the Law, he requireth'], ['resurrectionn', 'resurrection'],
  ['more to enfore', 'more to enforce'],
];
const DIRECTORY_FIXES = [['Let him befor his obstinacy, insuch an offenc, e suspended', 'Let him be for his obstinacy, in such an offence, suspended']];

// ── Westminster Confession and Larger Catechism (London 1649, gaps from Edinburgh 1671, London 1658) ──
function wcfChapters(doc) {
  const text = find(doc, (e) => e.name === 'text');
  const part = findAll(text, (e) => e.name === 'div' && kids(e, 'div').some((d) => d.attrs.type === 'chapter'))[0];
  return kids(part, 'div').filter((d) => d.attrs.type === 'chapter');
}
function buildWcf(meta) {
  const base = wcfChapters(tcpDoc('A80320'));
  const alt = wcfChapters(tcpDoc('A34242'));
  if (base.length !== 33 || alt.length !== 33) throw new Error(`WCF: ${base.length}/${alt.length} chapters`);
  const chapters = [];
  base.forEach((div, ci) => {
    const items = teiItems(div);
    const altItems = teiItems(alt[ci]);
    const head = items.shift();
    const altHead = altItems.shift();
    const title = finalText(restore(stripMarkers(head.text), [stripMarkers(altHead.text)]), `WCF ${ci + 1} title`)
      .replace(/^CH\w*P\.\s*([IVXL]+)[.·]\s*/, (m, r) => `Chapter ${roman(r)}. `).replace(/[.,]$/, '');
    const ch = { title: capFirst(title.replace(/ of the ([a-z])/, (m, c) => ` of the ${c.toUpperCase()}`)), blocks: [] };
    const state = { n: 0 };
    const altPs = altItems.filter((x) => x.kind === 'p');
    let pi = 0;
    for (const it of items) {
      if (it.kind === 'head') { ch.blocks.push({ t: 'h', text: finalText(stripMarkers(it.text), 'WCF head').replace(/\.$/, '') }); continue; }
      if (it.kind === 'item') { // the books of the Bible: one line each, joined
        const last = ch.blocks[ch.blocks.length - 1];
        const name = finalText(stripMarkers(it.text), 'WCF list').replace(/\.$/, '');
        if (typeof last === 'string' && last.startsWith('\u0002')) ch.blocks[ch.blocks.length - 1] = `${last}, ${name}`;
        else ch.blocks.push(`\u0002${name}`);
        continue;
      }
      const ap = altPs[pi++];
      const filled = { ...it, text: restore(it.text, [ap && ap.text]) };
      if (process.env.DEBUG_GAP && it.text.includes(process.env.DEBUG_GAP)) console.log('BASE', it.text, '\nALT', ap && ap.text, '\nOUT', filled.text);
      const { text, notes } = numberNotes(filled, state);
      let para = fixInitial(finalText(text, `WCF ${ci + 1}.${pi}`));
      if (pi === 1 && items.filter((x) => x.kind === 'p').length > 1 && !/^I\.\s/.test(para)) para = `I. ${para}`;
      ch.blocks.push(para);
      const altNotes = ap ? ap.notes : [];
      const resolved = notes.map((x, k) => ({ n: x.n, refs: resolveProof(x.raw, [altNotes.length === notes.length ? altNotes[k] : null], `WCF ${ci + 1}.${pi} note ${x.n}`) }));
      const pl = proofLine(resolved);
      if (pl) ch.blocks.push(pl);
    }
    ch.blocks = ch.blocks.map((b) => (typeof b === 'string' ? b.replace(/^\u0002/, '') : b));
    chapters.push(ch);
  });
  return { ...meta, chapters };
}

/** The Larger Catechism of a printing as [{ q, a: [items] }] (answers may run over several paragraphs). */
function lcQuestions(doc) {
  const text = find(doc, (e) => e.name === 'text');
  const start = findAll(text, (e) => (e.name === 'head') && /LARGER\s+CATECHISM/i.test(teiText(e, null)))[0];
  let top = start;
  while (top.parent && top.parent.name !== 'body') top = top.parent;
  const sibs = kids(top.parent, 'div');
  const items = [];
  for (let k = sibs.indexOf(top); k < sibs.length; k++) {
    const first = flat(teiText(sibs[k], null)).slice(0, 300);
    if (k > sibs.indexOf(top) && /SHORTER\s+CATECHISM|LESSER\s+CATECHISM|RIGHT\s+HONOU?RABLE|Ten\s+COMMANDMENTS|^\s*THE\s+CREED/i.test(first)) break;
    teiItems(sibs[k], items);
  }
  const qs = [];
  let cur = null, wantQ = false, intro = null;
  for (const it of items) {
    const plain = flat(stripMarkers(it.text));
    if (/LARGER\s+CATECHISM/i.test(plain)) continue;
    if (/^Having\s+seen/i.test(plain)) { intro = it.text; continue; }
    if (/^Q(uestion)?\s*[.▪,]?\s*\d*\s*[.▪]?\s*$/i.test(plain)) { wantQ = true; continue; }
    const qm = plain.match(/^Q(?:uest(?:ion)?)?\s*[.▪,:]?\s*(?:\d+\s*[.▪,]?)?\s*(.+)$/);
    if (wantQ || (qm && /^Q[\s.▪,:u]/.test(plain) && !/^A[.\s]/.test(plain))) {
      cur = { q: wantQ ? it.text : it.text.replace(/^\s*Q(?:uest(?:ion)?)?\s*[.▪,:]?\s*(?:\d+\s*[.▪,]?)?\s*/, ''), a: [], intro };
      intro = null;
      qs.push(cur); wantQ = false; continue;
    }
    if (!cur) continue;
    cur.a.push({ ...it, text: cur.a.length ? it.text : it.text.replace(/^\s*A\s*[.▪,:]\s*/, '') });
  }
  return qs;
}
const LC_TOPICS = [
  [1, 'The Chief End of Man and the Word of God'], [6, 'God and the Holy Trinity'], [12, 'The Decrees of God, Creation and Providence'],
  [21, 'The Fall of Man, Sin and Misery'], [30, 'The Covenant of Grace'], [36, 'Christ the Mediator: His Person and Offices'],
  [46, 'The Humiliation and Exaltation of Christ'], [57, 'The Benefits of Christ and the Church'], [65, 'Union and Communion with Christ in Grace'],
  [82, 'Communion with Christ in Glory'], [91, 'The Duty Required of Man: the Moral Law'], [98, 'The Ten Commandments: the First Table'],
  [122, 'The Ten Commandments: the Second Table'], [149, 'Sin, its Desert, and the Means of Grace: the Word'], [161, 'The Sacraments'],
  [178, 'Prayer and the Lord’s Prayer'],
];
function buildWlc(meta) {
  const base = lcQuestions(tcpDoc('A80320'));
  const alt = lcQuestions(tcpDoc('A34242'));
  const alt2 = lcQuestions(tcpDoc('A74916'));
  for (const [nm, l] of [['A80320', base], ['A34242', alt], ['A74916', alt2]]) if (l.length !== 196) console.warn(`  ! LC ${nm}: ${l.length} questions`);
  if (base.length !== 196) throw new Error(`LC base has ${base.length} questions`);
  const chapters = [];
  let ch = null;
  base.forEach((Q, i) => {
    const n = i + 1;
    const topic = LC_TOPICS.find(([s]) => s === n);
    if (topic) {
      const end = (LC_TOPICS[LC_TOPICS.indexOf(topic) + 1] || [197])[0] - 1;
      ch = { title: `Questions ${n}–${end}: ${topic[1]}`, blocks: [] };
      chapters.push(ch);
    }
    const A = alt.length === 196 ? alt[i] : null, B = alt2.length === 196 ? alt2[i] : null;
    if (Q.intro) ch.blocks.push({ t: 'h', text: finalText(stripMarkers(Q.intro), `LC ${n} intro`) });
    const q = finalText(restore(stripMarkers(Q.q), [A && stripMarkers(A.q), B && stripMarkers(B.q)]), `LC ${n} question`);
    ch.blocks.push({ t: 'h', text: `Q. ${n}. ${capFirst(fixInitial(q))}` });
    const state = { n: 0 };
    const resolvedAll = [];
    Q.a.forEach((it, k) => {
      const ai = A && A.a.length === Q.a.length ? A.a[k] : (A && k === 0 ? { text: A.a.map((x) => x.text).join(' '), notes: [] } : null);
      const bi = B && B.a.length === Q.a.length ? B.a[k] : (B && k === 0 ? { text: B.a.map((x) => x.text).join(' '), notes: [] } : null);
      const filled = { ...it, text: restore(it.text, [ai && ai.text, bi && stripMarkers(bi.text)]) };
      const { text, notes } = numberNotes(filled, state);
      ch.blocks.push(fixInitial(finalText(text, `LC ${n}`)));
      const altNotes = A ? A.a.flatMap((x) => x.notes) : [];
      const alt2Notes = B ? B.a.flatMap((x) => x.notes) : [];
      const baseCount = Q.a.reduce((s, x) => s + x.notes.length, 0);
      for (const x of notes) {
        const idx = x.n - 1;
        resolvedAll.push({ n: x.n, refs: resolveProof(x.raw, [altNotes.length === baseCount ? altNotes[idx] : null, alt2Notes.length === baseCount ? alt2Notes[idx] : null], `LC ${n} note ${x.n}`) });
      }
    });
    const pl = proofLine(resolvedAll);
    if (pl) ch.blocks.push(pl);
  });
  return { ...meta, chapters };
}

// ── Other TCP texts: one chapter per selected division ──
const SKIP_DIVS = new Set(['title_page', 'publishers_advertisement', 'errata', 'imprimatur', 'license', 'index', 'table_of_contents', 'contents', 'advertisement', 'catalogue', 'bookseller_advertisement']);
/** Divisions that make chapters, in order (a division that contains chapter divisions is opened up). */
function chapterDivs(doc, isChapter) {
  const text = find(doc, (e) => e.name === 'text');
  const out = [];
  const walk = (el) => {
    for (const d of kids(el)) {
      if (['front', 'body', 'back', 'group', 'text'].includes(d.name)) { walk(d); continue; }
      if (d.name !== 'div' || SKIP_DIVS.has(d.attrs.type)) continue;
      if (isChapter(d)) out.push(d);
      else if (findAll(d, (x) => x !== d && x.name === 'div' && isChapter(x)).length) { out.push({ intro: d }); walk(d); }
      else out.push(d);
    }
  };
  walk(text);
  return out;
}
const cleanHead = (t) => fixInitial(t.replace(/\.$/, '').trim())
  .replace(/^CHAP\.?\s*([IVXLC]+)[.,]?\s*/i, (m, r) => `Chapter ${roman(r)}. `);
/**
 * Build a book from a TCP text: each chapter division (isChapter) becomes a chapter titled by its
 * first heading; numbered section heads ("II.") are joined to their paragraph; marginal notes
 * become a "Scripture proofs" line when they are references (and are dropped otherwise).
 */
function buildTcpBook(meta, { tcp, alt, isChapter, title = (h) => h, proofs = true, keepIntro = false }) {
  const doc = tcpDoc(tcp);
  const divs = chapterDivs(doc, isChapter);
  // pair each chapter with the other printing's chapter of the same heading (or the same place)
  const headKey = (d) => { const h = teiItems(d).find((x) => x.kind === 'head'); return h ? normTok(stripMarkers(h.text).replace(/\s+/g, '')).slice(0, 24) : ''; };
  const altAll = alt ? chapterDivs(tcpDoc(alt), isChapter).filter((d) => !d.intro) : [];
  const altByHead = new Map(altAll.map((d) => [headKey(d), d]));
  const baseChs = divs.filter((d) => !d.intro);
  const altDivs = baseChs.map((d, k) => altByHead.get(headKey(d)) || (altAll.length === baseChs.length ? altAll[k] : null));
  if (alt) baseChs.forEach((d, k) => { if (!altDivs[k]) console.warn(`  ! ${meta.id}: no match in ${alt} for "${headKey(d)}" (${altAll.length} vs ${baseChs.length} chapters; alt keys: ${[...altByHead.keys()].slice(0, 3).join(' | ')} …)`); });
  const chapters = [];
  let ci = 0;
  for (const d of divs) {
    let items;
    if (d.intro) {
      // the part's own heading/paragraphs (before its first chapter) go at the head of that chapter
      items = [];
      for (const c of kids(d.intro)) if (c.name !== 'div') teiItems({ name: 'x', children: [c] }, items);
      if (!items.length) continue;
      if (!keepIntro) { d.pending = items; pendingIntro = items; continue; }
    } else items = teiItems(d);
    const a = !d.intro ? altDivs[ci++] : null;
    const altPs = a ? teiItems(a).filter((x) => x.kind === 'p') : [];
    const ch = { title: '', blocks: [] };
    const state = { n: 0 };
    let pi = 0, sectionNo = null;
    if (!d.intro && pendingIntro) { for (const it of pendingIntro) ch.blocks.push({ t: 'h', text: cleanHead(finalText(stripMarkers(it.text), `${meta.id} intro`)) }); pendingIntro = null; }
    // pages missing from the base copy: take the rest of the chapter from the other printing
    const miss = items.findIndex((x) => x.text.includes('⟦MISSING⟧'));
    if (miss >= 0) {
      const ap = bestMatch(items[miss].text.replace(/⟦MISSING⟧.*$/s, ''), altPs, miss);
      if (!ap) throw new Error(`${meta.id}: pages missing and no other printing to supply them`);
      items.splice(miss, items.length - miss, ...altPs.slice(altPs.indexOf(ap)));
      console.log(`  (${meta.id}: ${items.length - miss} paragraphs missing from ${tcp} supplied from ${alt})`);
    }
    for (const it of items) {
      const plain = finalText(stripMarkers(it.text), `${meta.id} ${ci}`);
      if (it.kind === 'head') {
        if (!ch.title) { ch.title = title(smartTitle(cleanHead(plain)), chapters.length); continue; }
        if (/^[IVXLC]+\.?$/.test(plain)) { sectionNo = plain.replace(/\.?$/, '.'); continue; }
        ch.blocks.push({ t: 'h', text: smartTitle(cleanHead(plain)) });
        continue;
      }
      const ap = bestMatch(it.text, altPs, pi++);
      const filled = { ...it, text: restore(it.text, [ap && ap.text]) };
      if (process.env.DEBUG_GAP && it.text.includes(process.env.DEBUG_GAP)) console.log('BASE', it.text, '\nALT', ap && ap.text, '\nOUT', filled.text);
      const { text, notes } = numberNotes(filled, state);
      let para = fixInitial(finalText(text, `${meta.id} ch${chapters.length + 1}`).replace(/^[.,;:]\s*/, ''));
      if (sectionNo) { para = `${sectionNo} ${para}`; sectionNo = null; }
      if (!para) continue;
      ch.blocks.push(para);
      if (proofs && notes.length) {
        const altNotes = ap ? ap.notes : [];
        const resolved = notes.map((x, k) => ({ n: x.n, refs: resolveProof(x.raw, [altNotes.length === notes.length ? altNotes[k] : null], `${meta.id} ch${chapters.length + 1} note ${x.n}`) }));
        const pl = proofLine(resolved);
        if (pl) ch.blocks.push(pl);
      }
    }
    if (!ch.title) ch.title = title('', chapters.length);
    chapters.push(ch);
  }
  return { ...meta, chapters };
}
let pendingIntro = null;
/** The paragraph of the other printing nearest index k that shares most words with `text`. */
function bestMatch(text, ps, k) {
  const words = (t) => new Set(stripMarkers(t).split(/\s+/).map(normTok).filter((w) => w.length > 3));
  const a = words(text);
  let best = null, score = 0;
  for (let j = 0; j < ps.length; j++) {
    const b = words(ps[j].text);
    let n = 0; for (const w of a) if (b.has(w)) n++;
    const sc = n / Math.max(1, Math.min(a.size, b.size));
    if (sc > score + 1e-9 || (Math.abs(sc - score) < 1e-9 && best && Math.abs(j - k) < Math.abs(ps.indexOf(best) - k))) { score = sc; best = ps[j]; }
  }
  return score > 0.5 ? best : null;
}
/** "OF THE INSTITUTION OF CHURCHES, AND THE ORDER Appointed in them by JESUS CHRIST" → "Of the Institution of Churches, and the Order Appointed in Them by Jesus Christ" */
function smartTitle(t) {
  const caps = (t.match(/\b[A-Z]{2,}\b/g) || []).length, words = (t.match(/[A-Za-z]+/g) || []).length;
  if (caps < 2 || caps < words / 3) return t;
  return t.split(' ').map((w, i) => {
    if (/^[IVXLC]+[.,]?$/.test(w)) return w;
    const l = w.toLowerCase();
    if (i > 0 && /^(a|an|and|as|at|but|by|for|from|in|into|nor|of|on|or|the|to|unto|upon|with|them|their|thereof)[,.;:]?$/.test(l)) return l;
    return l.replace(/^([^a-z]*)([a-z])/, (m, p, c) => p + c.toUpperCase());
  }).join(' ');
}

// ════════════════════════════════ archive.org scans ════════════════════════════════
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/**
 * Compare a scan's OCR with an independent scan of the same book: wherever this scan's word is
 * not a real word, and the other scan has a real word within two letters of it between the same
 * two neighbours, take the other scan's reading.
 */
function crossCheck(primary, secondary) {
  const sec = [...secondary.matchAll(/[A-Za-z']+/g)].map((m) => m[0].toLowerCase());
  const ctx = new Map();
  for (let i = 1; i < sec.length - 1; i++) {
    const k = `${sec[i - 1]}|${sec[i + 1]}`;
    if (!ctx.has(k)) ctx.set(k, new Map());
    const m = ctx.get(k); m.set(sec[i], (m.get(sec[i]) || 0) + 1);
  }
  const toks = [...primary.matchAll(/[A-Za-z']+/g)];
  const edits = [];
  for (let i = 1; i < toks.length - 1; i++) {
    const w = toks[i][0];
    if (known(w) || w.length < 3) continue;
    const m = ctx.get(`${toks[i - 1][0].toLowerCase()}|${toks[i + 1][0].toLowerCase()}`);
    if (!m) continue;
    const best = [...m.entries()].filter(([c]) => c !== w.toLowerCase() && known(c) && editDistance(c, w.toLowerCase()) <= 2).sort((a, b) => b[1] - a[1])[0];
    if (!best) continue;
    let c = best[0];
    if (/^[A-Z]+$/.test(w) && w.length > 1) c = c.toUpperCase(); else if (/^[A-Z]/.test(w)) c = c[0].toUpperCase() + c.slice(1);
    edits.push([toks[i].index, w.length, c]);
  }
  let out = primary;
  for (const [at, len, c] of edits.reverse()) out = out.slice(0, at) + c + out.slice(at + len);
  return { text: out, fixed: edits.length };
}
/** A page-foot line of Scripture references ("1 Lam. iii. 39. 2 2 Cor. iv. 17. 8 Luke x. 42."). */
function isFootnoteLine(l) {
  const t = l.trim().replace(/\.(?=[A-Za-z0-9])/g, '. ');
  if (!t || t.length > 160) return false;
  if (!/\b[ivxlc]+\.\s*\d/i.test(t) && !/^[•*†‡]/.test(t)) return false;
  const toks = t.split(/\s+/);
  const refish = toks.filter((w) => /^([•*†‡]?\d{1,3}[.,;:]?|[ivxlcIVXLC]+[.,;:]?|[•*†‡]?[1-3]?[A-Z][a-z]{0,6}\.?|[,;:.\-–]|ver\.?|vs?\.?|and|&|Comp\.?|See|Ib\.?|Ibid\.?)$/.test(w)).length;
  return refish / toks.length >= 0.8;
}
/**
 * Page-level clean-up of an archive.org djvu.txt file, whose pages are separated by two blank
 * lines: drop each page's running head (its first line, when `head` accepts it) and its foot-notes
 * (from the first line `foot` accepts among the page's last `footLines` lines to the end of the
 * page), then join the pages again — straight on when a page ends inside a sentence, so that the
 * paragraph runs on, with a paragraph break otherwise.
 */
/**
 * Scripture references printed as numbered foot-notes ("“… a tooth for a tooth.”2" with "2 Verse
 * 38." at the foot of the page): put each reference in brackets after its mark, and drop the notes.
 */
const NOTE_LINE = /^[1-9]\s+(?:[1-3]\s?)?[A-Z][a-z]{0,10}\.?\s/;
function inlineNotes(lines) {
  let k = lines.length;
  while (k > 0 && !lines[k - 1].trim()) k--;
  let start = k;
  while (start > 0 && (NOTE_LINE.test(lines[start - 1].trim()) || (/^[a-z(\d]/.test(lines[start - 1].trim()) && start < k && lines[start - 1].trim().length < 40 && isFootnoteLine(lines[start - 1])))) start--;
  if (start === k) return lines;
  const notesText = lines.slice(start, k).map((l) => l.trim()).join(' ');
  const notes = new Map();
  for (const m of notesText.matchAll(/(?:^|\s)([1-9])\s+(.+?)(?=\s[1-9]\s+(?:[1-3]\s?)?[A-Z]|$)/g)) notes.set(m[1], m[2].trim().replace(/[.;,]$/, ''));
  const body = lines.slice(0, start).join('\n')
    .replace(/([a-z.,;:!?"”’')])([1-9])(?=[\s,.;:—-]|$)/gm, (m, p, n) => (notes.has(n) ? `${p} (${notes.get(n)})` : m));
  return body.split('\n');
}
function cleanPages(text, { head, foot, footLines = 14, keepPage, notes }) {
  const test = (re, l) => (typeof re === 'function' ? re(l) : re.test(l));
  const pages = text.replace(/\r/g, '').split(/\n[ \t]*\n[ \t]*\n/);
  const out = [];
  for (const p of pages) {
    const lines = p.split('\n');
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    if (i < lines.length && head && test(head, lines[i].trim())) lines.splice(i, 1);
    if (foot) {
      for (let k = Math.max(i + 1, lines.length - footLines); k < lines.length; k++) if (test(foot, lines[k].trim())) { lines.splice(k); break; }
    }
    const t = (notes ? inlineNotes(lines) : lines).join('\n').trim();
    if (t && (!keepPage || keepPage(t))) out.push(t);
  }
  let s = '';
  for (const p of out) {
    if (!s) { s = p; continue; }
    // a page that ends inside a sentence runs on; one that ends a sentence ends its paragraph
    s += /[A-Za-z,;-]$/.test(s) && !/^(CHAPTER|SECTION|PART)\b/.test(p) ? `\n${p}` : `\n\n${p}`;
  }
  return s;
}
/** Text of the Shorter Catechism's 107 questions, for the chapter titles of the expositions. */
let WSC_QS = null;
function wscQuestions() {
  if (WSC_QS) return WSC_QS;
  const b = JSON.parse(readFileSync(join(ROOT, 'content', 'library', 'westminster-shorter-catechism.book'), 'utf8'));
  WSC_QS = [];
  for (const c of b.chapters) for (const x of c.blocks) {
    const m = typeof x !== 'string' && x.text.match(/^Q\. (\d+)\. (.*)$/);
    if (m) WSC_QS[Number(m[1])] = m[2].replace(/\bHim\b/g, 'him').replace('conclusion the Lord', 'conclusion of the Lord')
      .replace('What is the forbidden', 'What is forbidden').replace('all transgression of', 'all transgressions of').replace('required to be the worthy', 'required to the worthy')
      .replace('What is the Ninth', 'Which is the Ninth').replace(/\b(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth) Commandment\b/g, (m, o) => `${o.toLowerCase()} commandment`);
  }
  if (WSC_QS.filter(Boolean).length !== 107) throw new Error('westminster-shorter-catechism.book: expected 107 questions');
  return WSC_QS;
}
/** "3G" → 36, "1l" → 11 (arabic) or "XCVIL" → 97 (roman): the number of a question as the OCR read it. */
function ocrNumber(tok, isRoman = false) {
  const t = tok.replace(/[.,\s]/g, '');
  if (isRoman) return /^[IVXLCl1]+$/.test(t) ? roman(t.replace(/[l1]/g, 'I')) : NaN;
  const d = t.replace(/[Il|\]]/g, '1').replace(/[OoD]/g, '0').replace(/S/g, '5').replace(/G/g, '6').replace(/B/g, '8').replace(/Z/g, '2');
  return /^\d+$/.test(d) ? Number(d) : NaN;
}
/** An under-question: "Q. 12. Why…", as the OCR may give it: "Q. ] 2. Why", "Q. 7- Why", "Q. 1 7- Why", "Q. J 3. Is". */
const SUBQ = /^(?:Q|Qu\w{0,3})\s*[.,]{0,2}\s*([0-9IlJjSOoDGtfbikhdHBQCa&()\]\/|?<>'*-]{1,4}(?:\s[0-9IlJjSOoDGtfbikhdHBQCa&()\]\/|?<>'*-]{1,2})?)\s*[.,\-'’`*]?\s+(?=[A-Z"“'‘(])/;
/**
 * Prepare the OCR text of a Shorter Catechism exposition (Fisher, Vincent) for text-to-library:
 * each Shorter Catechism question (`main`, e.g. "1. Q. What is…" or "I. Ques. What is…") starts a
 * chapter — its own wording is replaced by the clean text later, so it is skipped up to the
 * answer, which is marked SCANSWER — and every under-question ("Q. 3.") and answer ("A.") starts a
 * paragraph of its own.
 */
function catechismPrep(text, { main, answer = /^[[(|]?\s*(A|Ans|Answ)\s*[.,]\s*/, chapters = [], drop = [] }) {
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (drop.some((re) => re.test(l))) continue;
    if (chapters.some((re) => re.test(l))) out.push('', 'CHAPTERSTART', '');
    const m = l.match(main);
    if (m) {
      out.push('', 'CHAPTERSTART', '', `mainq:${m[1].replace(/\s/g, '')}`, '');
      let j = i + 1;
      const mainAnswer = /^[[(|/]?\s*(A|\S{0,4}[sS])\s*[.,]\s/;
      while (j < lines.length && j < i + 10 && !mainAnswer.test(lines[j].trim()) && !main.test(lines[j].trim())) j++;
      if (j < lines.length && mainAnswer.test(lines[j].trim())) { out.push(`SCANSWER ${lines[j].trim().replace(mainAnswer, '')}`); i = j; } else console.warn(`  ! no answer after main question ${m[1]}`);
      continue;
    }
    if (SUBQ.test(l) || answer.test(l) && /^\S{1,5}\s+\S/.test(l)) out.push('');
    out.push(lines[i]);
  }
  return out.join('\n');
}
/** Shape the chapters of a catechism exposition: titles from the Shorter Catechism, Q./A. blocks. */
function catechismBlocks(book, { titles = [], isRoman = false } = {}) {
  const qs = wscQuestions();
  let prev = 0, other = 0;
  const chapters = [];
  for (const c of book.chapters) {
    const first = typeof c.blocks[0] === 'string' ? c.blocks[0] : '';
    const mq = first.match(/^mainq:(\S+)/);
    if (!mq) { if (titles[other]) c.title = titles[other]; else console.warn(`  ! untitled chapter "${c.title}"`); other++; chapters.push(c); continue; }
    let n = ocrNumber(mq[1], isRoman);
    if (isRoman && !(n > prev && n <= prev + 3) && /L$/.test(mq[1])) n = ocrNumber(mq[1].replace(/L$/, 'I'), true); // "XCVIL"
    if (!(n > prev && n <= prev + 3)) { console.warn(`  ! question number "${mq[1]}" read as ${n}; using ${prev + 1}`); n = prev + 1; }
    if (n !== prev + 1) console.warn(`  ! question ${prev + 1}${n - 1 > prev + 1 ? `–${n - 1}` : ''} has no heading of its own (the next is ${n})`);
    prev = n;
    const blocks = [];
    // an under-question the OCR ran into the paragraph before it ("… eternal life.” Q. 79 What is …")
    const pieces = c.blocks.slice(1).flatMap((b) => (typeof b === 'string' && !b.startsWith('SCANSWER ') ? b.split(/(?<=[.?!”"’;:,'])\s+(?=(?:Q|\(J|0\*)\s*[.,]?\s*\d{1,3}\s*[^\sA-Za-z]?\s+[A-Z])/) : [b]));
    for (let b of pieces) {
      if (typeof b !== 'string') { blocks.push(b); continue; }
      if (b.startsWith('SCANSWER ')) { blocks.push({ t: 'q', text: b.slice(9) }); continue; }
      b = b.replace(/^[J|\][(',]\s?(?=Q\s*[.,])/, '').replace(/^(?:\(J|0\*)\s*[.,]?\s*(?=\d{1,3}\s*[.,\-])/, 'Q. ');
      if (/^Q/.test(b)) b = b.slice(0, 14).replace(/[\^\\|{}~■«»•]/g, '') + b.slice(14);
      // an under-question whose number the OCR lost or garbled ("Q. Why is this sin called original sin?")
      const q = b.match(SUBQ) || (b.length < 400 && /\?[’”'"]?$/.test(b) && b.match(/^(?:Q|Qu\w{0,3})\s*[.,]{1,2}\s*(?:(\S{1,3})\s*[.,]\s+)?(?=[A-Za-z"“'‘(])/));
      if (q) {
        if (q[1] === undefined) q[1] = '?';
        const k = ocrNumber(q[1].replace(/\s/g, ''));
        // a question run together with its answer: "… ? A. Yes; …"
        const [qt, ...ans] = b.slice(q[0].length).split(/(?<=\?)\s+(?:A|Ans)\s*[.,]\s+/);
        blocks.push({ t: 'h', text: `Q. ${Number.isNaN(k) ? q[1].replace(/\s/g, '') : k}. ${capFirst(qt)}` });
        if (ans.length) blocks.push(ans.join(' '));
        continue;
      }
      blocks.push(b.replace(/^(?:A|Ans|Answ)\s*[.,]\s*/, ''));
    }
    chapters.push({ title: `Question ${n}. ${qs[n]}`, blocks });
  }
  if (prev !== 107) console.warn(`  ! last question is ${prev}`);
  if (other !== titles.length) console.warn(`  ! ${other} chapters besides the questions, ${titles.length} titles`);
  book.chapters = chapters;
  return book;
}
/**
 * Chapter numbers in 18th–19th-century references are lower-case Roman ("Rom. viii. 28"); the OCR
 * often reads them as figures or capitals ("1 Cor. 11. 9", "Psal. Ixxiii. 25", "Rom. V. 19").
 * Put them back when the result is a chapter and verse the KJV has ("Psal. 1. 23" → "Psal. l. 23",
 * since Psalm 1 has six verses).
 */
const ROMAN_OK = /^(c{0,1})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/;
const REF_NAMES = Object.keys(NAMES).filter((n) => n.length > 1).sort((a, b) => b.length - a.length).map((n) => n.replace(/ /g, '\\s*')).join('|');
const ROMAN_REF = new RegExp(`(?<![A-Za-z])(${REF_NAMES}|chap|ch)(\\.?,?\\s+)([IVXLCivxlc1|]{1,8})(\\s*[.,]\\s*)(\\d{1,3})(?!\\d)`, 'gi');
function fixRomanRefs(s) {
  s = s.replace(new RegExp(`(?<![A-Za-z])(${REF_NAMES})(\\.?\\s+)[Il1]\\s(?=[xvi]{1,6}\\.\\s*\\d)`, 'gi'), '$1$2l');
  return s.replace(/\b(I|II)\s+(?=(Pet|Cor|John|Joh|Tim|Thess|Thes|Kings|Kin|Sam|Chron|Chr)\.?\s)/g, (m, r) => (r === 'I' ? '1 ' : '2 '))
    .replace(ROMAN_REF, (m, name, sp, tok, sep, v) => {
      const lower = name.toLowerCase().replace(/\s+/g, ' ');
      const id = NAMES[lower.replace(/^i /, '1 ')] || null;
      const plain = tok.replace(/\|/g, '1');
      if (/^[ivxlc]+$/.test(plain) && ROMAN_OK.test(plain) && (!id || validRef(id, roman(plain), Number(v)))) return m; // already right
      // a verse with a 3 read as 8 ("Deut. v. 82")
      if (id && /^[ivxlc]+$/.test(plain) && ROMAN_OK.test(plain) && /8/.test(v) && validRef(id, roman(plain), Number(v.replace(/8/, '3')))) return `${name}${sp}${plain}${sep}${v.replace(/8/, '3')}`;
      const base = plain.toLowerCase().replace(/1/g, 'i');
      const cands = [base, base.replace(/^i(?=[xv])/, 'l'), base.replace(/^i/, 'l'), base.replace(/i$/, 'l')].filter((c, k, a) => ROMAN_OK.test(c) && a.indexOf(c) === k);
      const ok = cands.filter((c) => (id ? validRef(id, roman(c), Number(v)) : true));
      if (!ok.length || (!id && /^[ivxlc]+$/.test(plain))) return m;
      // "Psal. 1. 3": Psalm i. or l.? keep the figure when both readings are possible
      if (id && ok.length > 1 && !ok.every((c) => roman(c) === roman(ok[0]))) return m;
      return `${name}${sp}${ok[0]}${sep}${v}`;
    });
}
/** Clean-up shared by the scanned books added with Fisher, Vincent, Gill and Dagg's Moral Science. */
function ocrTidy(s) {
  s = s.replace(/(?<=[A-Za-z])[\^\\|•](?=[a-z])/g, '').replace(/(?<=\d)\](?=[\d\s,.;:]|$)/g, '1').replace(/(?<=[\s(.])\](?=\d)/g, '1').replace(/(?<=[a-z])\](?=[\s,.;:?]|$)/g, 'l')
    .replace(/(?<=[\s.])<>(?=[\s,.;:])/g, '6').replace(/(?<=\w)_(?=\w)/g, '-')
    // "Johnxiv. 6" → "John xiv. 6"
    .replace(/\b([1-3]?\s?[A-Z][a-z]{1,9})([xivlc]{1,7})(?=[.,]\s*\d)/g, (m, a, r) => (NAMES[a.toLowerCase()] && ROMAN_OK.test(r) && !NAMES[m.toLowerCase()] && !known(m) ? `${a} ${r}` : m));
  s = s.replace(/(\b[ivxlc]{1,7}\.\s)([\dIlGSOB]{2,3})(?=[\s,.;:-])/g, (m, r, v) => { const d = v.replace(/[Il]/g, '1').replace(/G/g, '6').replace(/S/g, '5').replace(/O/g, '0').replace(/B/g, '8'); return /^\d+$/.test(d) ? r + d : m; })
    .replace(/(?<=[a-z,;] )1(?= [a-z])/g, 'I').replace(/(?<=\s)\](?=\.\s)/g, '1').replace(/(?<=\w)_(?=[,.;:\s])/g, '').replace(/(?<=\s)_(?=\w)/g, '')
    // capital M and L as the OCR reads them: "IVIay", "INIy", "IIatth", "Iord", "liord"
    .replace(/\b(?:IV|II|Il|IN|INI|IVI|IM|lM|JM)([a-z]{1,12})\b/g, (m, r) => (!known(m) && known(`m${r}`) ? `M${r}` : m))
    .replace(/\b(?:I|li|Ii|1)([a-z]{2,12})\b/g, (m, r) => (!known(m) && !known(`i${r}`) && known(`l${r}`) ? `L${r}` : m));
  return splitRunTogether(fixRomanRefs(s))
    .replace(/(\w)\^(?=\s)/g, '$1,').replace(/[\^\\|{}~■«»]/g, '').replace(/\s•\s/g, ' ').replace(/•/g, '')
    .replace(/\s+([,.;:?!])/g, '$1').replace(/ {2,}/g, ' ').trim();
}
/**
 * Words the OCR ran together ("threepersonsin", "doctrineof"): an unknown word that splits into
 * common known words is split. Parts of one or two letters must be very common words.
 */
const SHORT_OK = new Set(['a', 'an', 'as', 'at', 'be', 'by', 'do', 'he', 'if', 'in', 'is', 'it', 'me', 'my', 'no', 'of', 'on', 'or', 'so', 'to', 'up', 'us', 'we']);
function segment(w) {
  const v = vocab();
  const lw = w.toLowerCase();
  const best = Array(lw.length + 1).fill(null);
  best[0] = [];
  for (let i = 1; i <= lw.length; i++) {
    for (let j = Math.max(0, i - 20); j < i; j++) {
      if (!best[j]) continue;
      const part = lw.slice(j, i);
      const ok = part.length <= 2 ? SHORT_OK.has(part) : (v.get(part) || 0) >= (part.length <= 4 ? 40 : 3);
      if (!ok) continue;
      const cand = [...best[j], part];
      if (!best[i] || cand.length < best[i].length) best[i] = cand;
    }
  }
  return best[lw.length];
}
/** Words found in every one of a book's scans: real words, though the vocabulary may lack them. */
let SCAN_WORDS = new Set();
function scanWords(texts) {
  const seen = new Map();
  texts.forEach((t, k) => { for (const w of new Set(t.toLowerCase().match(/[a-z]{4,}/g) || [])) seen.set(w, (seen.get(w) || 0) + 1); });
  return new Set([...seen].filter(([, n]) => n >= texts.length).map(([w]) => w));
}
function splitRunTogether(s) {
  return s.replace(/[A-Za-z]{7,}/g, (w) => {
    if (known(w) || SCAN_WORDS.has(w.toLowerCase()) || /[a-z][A-Z]/.test(w.slice(1)) && !/^[a-z]+[A-Z][a-z]+$/.test(w) || /^[A-Z]{2}/.test(w)) return w;
    const parts = segment(w);
    if (!parts || parts.length < 2 || parts.length > 5) return w;
    // keep the capitals where they were
    let k = 0;
    return parts.map((p) => { const o = w.slice(k, k + p.length); k += p.length; return o; }).join(' ');
  });
}
/**
 * A word broken with a hyphen at a line end is joined by text-to-library ("re-\nprinting" →
 * "reprinting"); when the joined word is not a word but both halves are ("church-\ngovernment"),
 * the hyphen was the printer's, so the whole word is kept on the first line with its hyphen.
 */
function keepCompoundHyphens(text) {
  // a line holding only the end of a reference ("x. 17.") would be taken for a page number: join it to the line before
  text = text.replace(/(?<=[a-z])[\^\\](?=[a-z])/g, '');
  text = text.replace(/([A-Za-z.,])[ \t]*\n[ \t]*([ivxlc]{1,7}\.\s*\d{1,3}(?:\s*[-,—]\s*\d{1,3})*[.,;:]?)[ \t]*(?=\n)/g, '$1 $2');
  return text.replace(/([A-Za-z]+)-[ \t]*\n([ \t]*)([a-z]+)([,;:.!?)]?)(?=[ \t]|$)/gm, (m, a, sp, b, p) => {
    if (known(a + b) || !known(a) || !known(b) || a.length < 2) return m;
    return `${a}-${b}${p}\n${sp}`;
  });
}
function tidyBook(book, fn = ocrTidy, titleFn = fn) {
  for (const c of book.chapters) {
    c.title = titleFn(c.title);
    // paragraphs that are only scanning debris: "p", "s 3", "Y"
    c.blocks = c.blocks.map((b) => (typeof b === 'string' ? fn(b) : { ...b, text: fn(b.text) })).filter((b) => txt(b) && !/^[\W\d]*[A-Za-z]?[\W\d]*$|^\S{1,2}\s\d{1,3}$/.test(txt(b)));
  }
  return book;
}
/** Fisher's under-question numbers rise by one: mend those the OCR misread ("Q. ]2." "Q. 7-"). */
function renumberSubQuestions(book) {
  let mended = 0;
  for (const c of book.chapters) {
    const hs = c.blocks.map((b, i) => ({ i, m: typeof b !== 'string' && b.t === 'h' && b.text.match(/^Q\. (\S+)\. (.*)$/) })).filter((h) => h.m);
    let last = 0;
    hs.forEach((h, k) => {
      const n = Number(h.m[1]);
      const next = k + 1 < hs.length ? Number(hs[k + 1].m[1]) : NaN;
      // the next number in turn; or a fresh count / a jump that the following question confirms
      let fixed = n === last + 1 || (Number.isFinite(n) && (next === n + 1 || (k + 1 === hs.length && n > last && n <= last + 3))) ? n : last + 1;
      if (fixed !== n && Number.isFinite(next) && next - 1 > last && next - 1 <= last + 2) fixed = next - 1; // between its neighbours
      if (fixed !== n) mended++;
      last = fixed;
      c.blocks[h.i] = { t: 'h', text: `Q. ${fixed}. ${h.m[2]}` };
    });
  }
  console.log(`  ${mended} under-question numbers mended from the sequence`);
  return book;
}
function buildOcr(meta, o) {
  const [main, ...others] = o.scans.map((id) => readFileSync(download(`https://archive.org/download/${id}/${id}_djvu.txt`, `ia/${id}.txt`), 'utf8'));
  SCAN_WORDS = others.length ? scanWords([main, ...others]) : new Set();
  const pagesOf = (t) => { if (o.pages) t = cleanPages(t, o.pages); return o.pre ? o.pre(t) : t; };
  let text = pagesOf(main);
  if (o.dropFootnotes) text = text.split('\n').filter((l) => !isFootnoteLine(l)).join('\n');
  // each further scan (another copy or another printing) is consulted in turn
  others.forEach((other, k) => {
    const r = crossCheck(text, o.pages || o.pre ? pagesOf(other) : other);
    text = r.text;
    console.log(`  cross-check with ${o.scans[k + 1]}: ${r.fixed} words corrected`);
  });
  if (o.hyphens) text = keepCompoundHyphens(text);
  if (o.prep) text = o.prep(text);
  if (o.dropFootnotes) text = text.replace(/([a-z.,;:!?"”’')])[1-9•*†‡](?=[\s,.;:]|$)/gm, '$1'); // footnote markers in the text
  if (o.insertChapters) {
    // insert a chapter marker before each line `insertChapters(line)` accepts (it is called in order)
    const lines = text.split('\n');
    const out = [];
    for (const l of lines) { if (o.insertChapters(l.trim())) out.push('CHAPTERSTART', ''); out.push(l); }
    text = out.join('\n');
  }
  if (o.markChapters) {
    // a chapter starts at a line like `markChapters.line` whose next non-blank line matches `markChapters.next`
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!o.markChapters.line.test(lines[i].trim())) continue;
      let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && o.markChapters.next.test(lines[j].trim())) lines[i] = 'CHAPTERSTART';
    }
    text = lines.join('\n');
  }
  const work = join(RAW, 'work', `${meta.id}.txt`);
  mkdirSync(dirname(work), { recursive: true });
  writeFileSync(work, text);
  const out = join(RAW, 'tmp', `${meta.id}.json`);
  mkdirSync(dirname(out), { recursive: true });
  const args = [TEXT, work, '--id', meta.id, '--title', meta.title, '--author', meta.author, '--year', String(meta.year), '--category', meta.category,
    '--description', meta.description, '--source', meta.source, '--ocr', '--out', out, '--chapter', o.chapter];
  for (const k of ['start', 'end', 'drop', 'min-chars']) if (o[k]) args.push(`--${k}`, String(o[k]));
  execFileSync(process.execPath, args, { encoding: 'utf8' });
  const book = JSON.parse(readFileSync(out, 'utf8'));
  if (o.dropFootnotes) for (const c of book.chapters) c.blocks = c.blocks.filter((b) => !isFootnoteLine(txt(b).replace(/[•*†‡]/g, ' '))).map((b) => (typeof b === 'string' ? b.replace(/^[•*†‡]\s*/, '').replace(/\s[•*†‡](?=\s)/g, '') : b));
  const fixed = o.fix ? o.fix(book) || book : book;
  if (o.titles && fixed.chapters.length !== o.titles.length) throw new Error(`${meta.id}: ${fixed.chapters.length} chapters, expected ${o.titles.length}: ${fixed.chapters.map((c) => c.title.slice(0, 30)).join(' / ')}`);
  if (o.titles) fixed.chapters.forEach((c, i) => { c.title = o.titles[i]; });
  return fixed;
}

// ════════════════════════════════ the books ════════════════════════════════
const DAGG_TITLES = [
  'Book I, Chapter 1. The Obligation', 'Book I, Chapter 2. Sources of Knowledge', 'Book I, Appendix. Origin and Authority of the Bible',
  'Book II, Introduction. Duty of Love to God', 'Book II, Chapter 1. Existence of God', 'Book II, Chapter 2. Attributes of God',
  'Book III, Introduction. Duty of Delighting in the Will and Works of God', 'Book III, Chapter 1. Will of God', 'Book III, Chapter 2. Creation', 'Book III, Chapter 3. Providence',
  'Book IV, Introduction. Duty of Repentance', 'Book IV, Chapter 1. Original State of Man', 'Book IV, Chapter 2. The Fall', 'Book IV, Chapter 3. Man’s Present State',
  'Book V, Introduction. Duty of Believing in Jesus Christ', 'Book V, Chapter 1. Person of Christ', 'Book V, Chapter 2. States of Christ', 'Book V, Chapter 3. Offices of Christ',
  'Book VI, Introduction. Duty of Living and Walking in the Holy Spirit', 'Book VI, Chapter 1. Personality of the Holy Spirit', 'Book VI, Chapter 2. Divinity of the Holy Spirit', 'Book VI, Chapter 3. Office of the Holy Spirit',
  'Book VII, Introduction. Duty of Gratitude for Divine Grace', 'Book VII, Chapter 1. The Trinity', 'Book VII, Chapter 2. Covenant of Grace', 'Book VII, Chapter 3. Blessings of Grace', 'Book VII, Chapter 4. Sovereignty of Grace',
  'Book VIII, Introduction. Duty of Preparing for the Future World', 'Book VIII, Chapter 1. Immortality and Separate State of the Soul', 'Book VIII, Chapter 2. Resurrection', 'Book VIII, Chapter 3. Last Judgment', 'Book VIII, Chapter 4. Heaven', 'Book VIII, Chapter 5. Hell',
];
function daggFix(book) {
  const tc = (t) => t.replace(/\.$/, '').toLowerCase().replace(/(^|[\s—:(])([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/ (Of|The|And|In|To|Concerning|A)\b/g, (m) => m.toLowerCase()).replace(/\bgod\b/gi, 'God');
  for (const c of book.chapters) {
    const out = [];
    for (const b of c.blocks) {
      if (typeof b !== 'string') {
        if (/^Preface$/.test(b.text)) continue;
        const prev = out[out.length - 1];
        if (prev && typeof prev !== 'string' && /^Book \w+$/.test(prev.text) && /^Doctrine/i.test(b.text)) { prev.text = `${prev.text}: ${tc(b.text)}`; continue; }
        const bm = b.text.match(/^(Book \w+)[.,]\s*(.*)$/i);
        if (bm) { out.push({ t: 'h', text: tc(bm[1]) + (bm[2] ? `: ${tc(bm[2])}` : '') }); continue; }
        out.push(b);
        continue;
      }
      const t = b.replace(/\s*•$/, '');
      const sm = t.match(/^Sec(?:tion|\.)\s*([IVXL\d]+)\.?\s*[—–-]+\s*(.{2,60}?)\.?$/);
      if (sm) { out.push({ t: 'h', text: `Section ${sm[1].replace(/^1$/, 'I')}. ${tc(unspace(sm[2].split('.')[0]))}${sm[2].includes('.') ? '.' + sm[2].split('.').slice(1).join('.') : ''}` }); continue; }
      out.push(t);
    }
    c.blocks = out.filter((b) => typeof b === 'string' || !/^(Men|Blessings of grace)\.$/.test(b.text))
      .map((b) => (typeof b === 'string' ? b : { ...b, text: b.text.replace('Go Vernment', 'Government').replace('S Anc T I Sic At Ion', 'Sanctification').replace(/\. ALL MEN ARE BY NATURE TOTALLY DEPRAVED$/, '') }));
  }
  // "Book Fourth: …" was read at the end of the previous book's last chapter: move it to the next chapter
  book.chapters.forEach((c, i) => {
    const last = c.blocks[c.blocks.length - 1];
    if (last && typeof last !== 'string' && /^Book \w+:/.test(last.text) && book.chapters[i + 1]) { c.blocks.pop(); book.chapters[i + 1].blocks.unshift(last); }
  });
  return book;
}
/** "IMME N SI T Y, OMNIPRESENCE" (letter-spaced small capitals) → "IMMENSITY, OMNIPRESENCE" */
function unspace(t) {
  return t.split(/(,\s*|\s+and\s+)/i).map((seg) => {
    if (/^(,\s*|\s+and\s+)$/i.test(seg)) return seg;
    const joined = seg.replace(/\s+/g, '').replace(/10/g, 'IO').replace(/1/g, 'I').replace(/0/g, 'O');
    return seg.includes(' ') && known(joined.toLowerCase()) ? joined : seg;
  }).join('');
}
const WCF_TITLES = ['Of the Holy Scripture', 'Of God, and of the Holy Trinity', 'Of God’s Eternal Decree', 'Of Creation', 'Of Providence', 'Of the Fall of Man, of Sin, and of the Punishment Thereof',
  'Of God’s Covenant with Man', 'Of Christ the Mediator', 'Of Free Will', 'Of Effectual Calling', 'Of Justification', 'Of Adoption', 'Of Sanctification', 'Of Saving Faith',
  'Of Repentance unto Life', 'Of Good Works', 'Of the Perseverance of the Saints', 'Of the Assurance of Grace and Salvation', 'Of the Law of God', 'Of Christian Liberty, and Liberty of Conscience',
  'Of Religious Worship, and the Sabbath Day', 'Of Lawful Oaths and Vows', 'Of the Civil Magistrate', 'Of Marriage and Divorce', 'Of the Church', 'Of the Communion of Saints',
  'Of the Sacraments', 'Of Baptism', 'Of the Lord’s Supper', 'Of Church Censures', 'Of Synods and Councils', 'Of the State of Men after Death, and of the Resurrection of the Dead', 'Of the Last Judgment'];
/** Hodge's scan: running heads read as headings, proof-note debris, "(6.)" for "(b.)" and similar. */
function hodgeFix(book) {
  const fixWords = (t) => t.replace(/\s?•\s?/g, (m) => (m.trim() === m ? '' : ' ')).replace(/obli- at ion/g, 'obligation').replace(/\s*[*'"]?\^+['"]?(?=[\s,.;:]|$)/g, '').replace(/\^/g, '').replace(/\((6|h)\.\)/g, '(b.)').replace(/\(\/\.\)/g, '(f.)').replace(/\[a\.\)/g, '(a.)')
    .replace(/\bWhatisthe\b/g, 'What is the').replace(/\bWhatis\b/g, 'What is').replace(/\bJirst\b/g, 'first').replace(/\bGrod\b/g, 'God').replace(/\bnnd\b/g, 'and')
    .replace(/ {2,}/g, ' ');
  for (const c of book.chapters) {
    const out = [];
    for (const b of c.blocks) {
      if (typeof b !== 'string') {
        if (/^Be done on earth/i.test(b.text) && typeof out[out.length - 1] === 'string') { out[out.length - 1] += ` ${b.text.toLowerCase()}`; continue; }
        if (/^\W*\d*\s*(C\S{0,3}nfession o[fp] faith|Commentary on the confession|Introdu\w+|Preface|The end|Expositions)\.?$/i.test(b.text) || /introductory essay|\]|\[|£|chap\.|\s\d+\.?$/i.test(b.text)
          || normKey(c.title).endsWith(normKey(b.text))
          || (WCF_TITLES.some((w) => normKey(w) === normKey(b.text)) && !c.title.toLowerCase().includes(b.text.toLowerCase().replace(/\.$/, '')))) { out.push(null); continue; } // a running head
        out.push({ ...b, text: fixWords(b.text) });
        continue;
      }
      let t = fixWords(b);
      if (/^\W*\d*\s*(C\S{0,3}nfession o[fp] faith|Commentary on the confession)\.?\s*\d*$/i.test(t)) { out.push(null); continue; } // a running head
      // the Confession's own text: drop the proof-note numbers set after its clauses ("inexcusable ; * yet", "salvation : 2 therefore")
      if (/^Section [IVXL]+\.?\s*[—–-]/.test(t)) t = t.replace(/\s*([;:,.])\s*(?:[1-9*]|[1-9]\d)(?=\s|$)/g, '$1').replace(/\s+([;:,.])/g, '$1');
      if (/^[—–-]/.test(t) && isFootnoteLine(t.replace(/^[—–\s-]+/, '').replace(/[—–]/g, ' '))) continue; // proof-note debris
      if (t.length < 300 && (/^[*†‡§|]\s|^t\s[A-Z]/.test(t) || /\bvol\.\s*[ivx]+\.?,?\s*pp?\.\s*\d/i.test(t)) && !/^Section\b/.test(t)) continue; // an author's citation footnote
      if (t.length < 300 && (t.match(/\b(vol|book|ch|chap|sect|part|pp?|lib|cap)\.\s*[ivxlc\d]+/gi) || []).length >= 2) continue; // a citation footnote
      if (/^EXPOSITION\.\s+/.test(t)) { out.push({ t: 'h', text: 'Exposition.' }); t = t.replace(/^EXPOSITION\.\s+/, ''); }
      if (t.length < 40 && /^[\d,.;\s-]+(?:[1-3]?\s?[A-Z][a-z]+\.?\s*[ivxlc0-9.,\s-]+)*$/.test(t)) continue; // stray reference numbers
      if (t.length < 120 && /^\d{1,2}\s+(?:[1-3]\s)?[A-Z][a-z]+\.?\s+[ivxlcIVXL]+\.\s/.test(t) && !/[a-z]{4,}\s+[a-z]{4,}/.test(t.replace(/^\d+\s+\S+/, ''))) continue;
      const prev = out[out.length - 1];
      // a paragraph split by a page break / running head: rejoin
      if (typeof prev === 'string' && /^[a-z]/.test(t) && (!/[.!?:"”]$/.test(prev) || /^[a-z]+[\s,;]/.test(t) && !/^(and|but|or|for)\b/.test(t) && t.length > 60)) { out[out.length - 1] = `${prev} ${t}`; continue; }
      if (prev === null && out.length > 1 && typeof out[out.length - 2] === 'string' && /^[a-z]/.test(t)) { out.pop(); out[out.length - 1] = `${out[out.length - 1]} ${t}`; continue; }
      out.push(t);
    }
    c.blocks = out.filter((b) => b !== null);
  }
  return book;
}
const normKey = (x) => x.toLowerCase().replace(/[^a-z]+/g, '');
function ursinusFix(book) {
  // the short bridge before the Third Part ("Having now considered the misery of man …") belongs to the next Lord's Day
  for (let i = book.chapters.length - 2; i >= 2; i--) {
    const head = book.chapters[i].blocks.slice(0, 3).map(txt).join(' ');
    if (!/Question/.test(head)) { book.chapters[i + 1].blocks.unshift(...book.chapters[i].blocks); book.chapters.splice(i, 1); }
  }
  // the translator's table of contents follows the Introduction: a run of short lines at its end
  const intro = book.chapters[0].blocks;
  let toc = intro.findIndex((b) => /^Table of contents/i.test(txt(b)));
  if (toc >= 0) { while (toc > 0 && txt(intro[toc - 1]).length < 120) toc--; intro.splice(toc); }
  for (const c of book.chapters) {
    c.blocks = c.blocks.map((b) => {
      if (typeof b !== 'string') return /^Commentary of ursinus/i.test(b.text) ? null : b;
      if (/[-–.•,\s]{4,}\d{1,3}$/.test(b) && b.length < 160) return null; // the table of contents
      // the scan reads many commas as "^" ("Secondly^ that we"); other carets and backslashes are noise
      b = b.replace(/([A-Za-z)])\^+(?=\s+[a-z])/g, '$1,').replace(/\s*\\+\s*/g, ' ').replace(/(\w)\^+(?=\w)/g, '$1').replace(/\s*\^+/g, '').replace(/ {2,}/g, ' ');
      const t = b.replace(/^\^*\s*[A-Z][A-Za-z\s.,'^]{5,}?\s+[0-9GOSlI]{2,3}\s+(?=[a-z(])/, '').replace(/^\^+\s*/, '').replace(/(^|[\s(“"])\/ (?=[a-z])/g, '$1I ')
        .replace(/\b(hich)\b/g, 'which').replace(/\btvhich\b/g, 'which').replace(/\bbj\b/g, 'by').replace(/\btlic\b/g, 'the').replace(/\bwc\b/g, 'we')
        .replace(/\bdeh(ver)/g, 'deli$1').replace(/\bbeheve/g, 'believe').replace(/\bpecuhar/g, 'peculiar').replace(/\bdifierent/g, 'different').replace(/\bhkewise\b/g, 'likewise')
        .replace(/^(Aneiver|Ansicer|Anstver|Ansiver)\./, 'Answer.').replace(/['"*“”]*•['^]*\s*/g, '“').replace(/“{2,}/g, '“').replace(/<i>/g, '')
        .replace(/\bAv(?=[a-z])/g, 'w').replace(/\bAV(?=[a-z])/g, 'W').replace(/\btlie\b/g, 'the').replace(/\bTlie\b/g, 'The').replace(/\bwliich\b/g, 'which').replace(/\bliis\b/g, 'his').replace(/\btliat\b/g, 'that').replace(/\btliis\b/g, 'this').replace(/\bGrod\b/g, 'God').replace(/\bhfe\b/g, 'life').replace(/\bUfe\b/g, 'life');
      if (/^Question\.?\s+\d+\.\s/.test(t) && t.length < 400) return { t: 'h', text: t.replace(/^Question\.?\s+(\d+)\.\s*/, 'Q. $1. ') };
      return t;
    }).filter((b) => b !== null);
  }
  return book;
}
// ── Fisher's Catechism (Edinburgh 1849, checked against the Philadelphia printing) ──
const FISHER_PAGES = {
  // "8  Of Man's Chief End." / "in the First Commandment. 253" / "PREFACE.  V"
  head: (l) => l.length < 60 && !/^(Q|A)\s*[.,]/.test(l) && !/\?/.test(l) && !/\b[ivxlc]+\.\s*\d/.test(l)
    && (/^\S{0,2}\s*\d{1,3}\s+(Of|of|in|to|the|PREFACE|INDEX|ADVERTISEMENT)\b/.test(l) || /^(Of|of|in|to|the|and|as|[A-Z][a-z]+)\b[A-Za-z'’ ,.]*\s+[\dIlO][\d\s/f"'>]{0,4}\.?$/.test(l) || /^(PREFACE|INDEX|CONTENTS)\.?\s+\S{1,4}$/.test(l)),
  // "*  Larger Catechism, quest. 12.  +  Confession, chap. iii. § 1."
  foot: (l) => /^[*†‡§•]\s/.test(l) || (/^[+$tfJX|]{1,2}\s/.test(l) && /(Catechism|Confession|Ibid|quest\.|chap\.|§|\bSee\b|Assembly)/i.test(l)),
};
/**
 * Quotations in single quotes, as the OCR gives them: "'  Do your" / "* But cleave" / "< Holy
 * Father" open one, "children.'" closes one. Made typographic before the scans are compared, so
 * that the quote mark is not taken for part of the word.
 */
function singleQuotes(text) {
  return text.replace(/(^|[\s(\[—-])['*<‘]\s*(?=[A-Za-z])/gm, '$1‘').replace(/(?<=[A-Za-z.,;:?!])\s?'(?=[\s.,;:)\]—-]|$)/gm, '’');
}
/** Headings text-to-library made of lines that are not headings: a title repeated, a signature, a quotation. */
function unheadings(book, names = {}, onlyQ = false) {
  for (const c of book.chapters) {
    const out = [];
    for (const b of c.blocks) {
      if (typeof b !== 'string' && b.t === 'h') {
        if (normKey(b.text) === normKey(c.title)) continue;
        if (names[b.text]) { out.push(names[b.text]); continue; }
        if ((/^[“"‘'—]/.test(b.text) || (onlyQ && !/^Q\. /.test(b.text))) && typeof out[out.length - 1] === 'string') { out[out.length - 1] += ` ${b.text}`; continue; }
      }
      out.push(b);
    }
    c.blocks = out;
  }
  return book;
}
function fisherFix(book) {
  catechismBlocks(book, { titles: ['Preface to the First Edition', 'Advertisement to the Third Edition', 'Preface to the Second Part'] });
  unheadings(book, { 'Ebenezer erskine. James fisher.': 'Ebenezer Erskine. James Fisher.', 'James fisher.': 'James Fisher.' }, true);
  renumberSubQuestions(book);
  // foot-note marks after a quotation ("… for ever,”* 1 Thess.", "argu­ments,” t Rom.")
  const marks = (s) => s.replace(/([”"’,;:.?!])\s*[*†‡§+$]+(?=[\s,;.]|$)/g, '$1').replace(/([”"])\s*[tfJX]\s+(?=[A-Z1-3(])/g, '$1 ').replace(/\s\*\s/g, ' ');
  return tidyBook(book, (s) => ocrTidy(marks(s)));
}
// ── Vincent's Explicatory Catechism (Edinburgh 1837, checked against Philadelphia 1854 and New Haven 1810) ──
function vincentFix(book) {
  catechismBlocks(book, { isRoman: true, titles: ['An Epistle to the Reader', 'To the Masters and Governors of Families Belonging to My Congregation'] });
  unheadings(book, { 'T. Vincent.': 'T. Vincent.' }, true);
  renumberSubQuestions(book);
  return tidyBook(book);
}
// ── Dagg's Elements of Moral Science (New York 1860, checked against two more scans of it) ──
const DAGG_MORAL_TITLES = ['Preface', 'Definition', 'Chapter 1. Moral Quality', 'Chapter 2. Moral Obligation', 'Chapter 3. Moral Faculty', 'Chapter 4. Virtue', 'Chapter 5. Knowledge of Duty',
  'Chapter 6. General Rules of Conduct', 'Chapter 7. Duties to God', 'Chapter 8. Duties of Reciprocity', 'Chapter 9. Duties of Benevolence', 'Chapter 10. Duties of Veracity',
  'Chapter 11. Social Duties in General', 'Chapter 12. Family Duties', 'Chapter 13. Public Duties', 'Chapter 14. Duties to Self', 'Chapter 15. Powers of Civil Government'];
// the topics within sections, as the table of contents names them (printed as small headings)
const DAGG_MORAL_TOPICS = new Set(['Causes', 'Consequences', 'Its Mode of Teaching', 'Extent of its Teaching', 'Its Insufficiency', 'Its Relation to Natural Religion', 'The Two Testaments', 'Its Nature',
  'Its Obligation', 'Its Utility', 'Classification of Rights', 'Proof', 'How acquired', 'How violated', 'Usury', 'Evil Surmising', 'Evil Speaking', 'Confidential Communication', 'Convivial Defamation',
  'Libel', 'Simple Society', 'Chastity', 'Polygamy', 'Divorce', 'Incest', 'Preacher', 'Physician', 'Lawyer', 'Teacher', 'Should be just', 'Religious Liberty', 'Liberty of Speech, and of the Press',
  'Right of Revolution', 'Drunkenness', 'May be necessary', 'Who must judge', 'Relation of Master', 'Duty to Slaves', 'Aim and Tendency', 'Benevolent Aspect', 'Mistake'].map(normKey));
function daggMoralFix(book) {
  const tc = (t) => t.replace(/\.$/, '').toLowerCase().replace(/\b(op|oe)\b/g, 'of').replace(/(^|[\s—:(-])([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/ (Of|The|And|In|On|An|To|With|By|For|A)\b/g, (m) => m.toLowerCase()).replace(/\bgod\b/gi, 'God').replace(/\b(Rule|Section) ([IVXLivxl]+)\b/g, (m, w, r) => `${w} ${r.toUpperCase()}`);
  for (const c of book.chapters) {
    // the first section's heading, read as part of the chapter heading
    const sm = c.title.match(/\bSection\s+([IVXL1]+)\.?\s+(.*)$/i);
    if (sm) c.blocks.unshift({ t: 'h', text: `Section ${sm[1].toUpperCase().replace(/1/g, 'I')}. ${tc(sm[2])}` });
    c.blocks = c.blocks.map((b) => {
      if (typeof b === 'string') {
        // a section heading run into its first paragraph by the OCR
        const m = b.match(/^SECTION\s+([IVXL1]+)\.\s+([A-Z][A-Z ,'-]{2,60}[A-Z])\.?\s*(\S.*)?$/);
        return m ? [{ t: 'h', text: `Section ${m[1].replace(/1/g, 'I')}. ${tc(m[2])}` }, ...(m[3] ? [m[3]] : [])] : b;
      }
      const m = b.text.match(/^Section\s+([ivxl1]+)\.\s+(.*)$/i);
      return m ? { t: 'h', text: `Section ${m[1].toUpperCase().replace(/1/g, 'I')}. ${tc(m[2])}` } : { ...b, text: tc(b.text) };
    }).flat();
    // a heading that runs over several lines ("Rule II. In deliberating on an action, / inquire chiefly …")
    c.blocks = c.blocks.reduce((out, b) => {
      const prev = out[out.length - 1];
      if (typeof b !== 'string' && prev && typeof prev !== 'string' && /^Rule /.test(prev.text) && !/^(Rule|Section) /.test(b.text)) prev.text = `${prev.text.replace(/\.$/, '')} ${b.text.charAt(0).toLowerCase()}${b.text.slice(1)}`;
      else out.push(b);
      return out;
    }, []);
    c.blocks = c.blocks.map((b) => {
      if (typeof b === 'string') return DAGG_MORAL_TOPICS.has(normKey(b)) && b.length < 50 ? { t: 'h', text: b.replace(/[.,]$/, '') } : b;
      const r = b.text.match(/^Rule ([IVX]+)\. (.*)$/);
      return r ? { t: 'h', text: `Rule ${r[1]}. ${capFirst(r[2].toLowerCase()).replace(/\b(god|christ)\b/g, (w) => capFirst(w))}` } : b;
    });
    // the preface's running head, and the chapter's own name repeated as a heading
    c.blocks = c.blocks.filter((b) => typeof b === 'string' || /^Section /.test(b.text) || !(/^(Iv )?Preface$/i.test(b.text) || normKey(c.title).includes(normKey(b.text))));
  }
  return tidyBook(book, (t) => ocrTidy(t.replace(/([a-z.,;:!?"”’')])[1-9*](?=[\s,.;:]|$)/g, '$1')));
}
// ── Gill's Cause of God and Truth (London 1838, checked against two scans of the 1855 Bonmahon printing) ──
const GILL_CHAPTERS = {
  2: ['Of Reprobation', 'Of Election', 'Of Redemption', 'Of Efficacious Grace', 'Of the Corruption of Human Nature, and the Impotence of the Will of Man to That Which Is Spiritually Good', 'Of Perseverance'],
  3: ['Of Reprobation', 'Of Election and Reprobation', 'Of Redemption', 'Of Efficacious Grace', 'Of the Freedom of the Will of Man', 'Of the Perseverance of the Saints', 'Of the Prescience and Providence of God', 'Of the State and Case of the Heathens'],
  4: ['Of Predestination', 'Of Redemption', 'Of Original Sin, the Impotence of Man’s Free Will, and the Necessity of the Grace of God to Every Thing That Is Spiritually Good', 'Of Efficacious Grace', 'Of Perseverance', 'Of the Heathens'],
};
// The texts examined in Parts I and II, as the contents name them (the OCR of the section heads is unreliable)
const GILL_TEXTS = {
  1: ['Gen. iv. 7', 'Gen. vi. 3', 'Deut. v. 29', 'Deut. viii. 2', 'Deut. xxx. 19', 'Deut. xxxii. 29', 'Psalm lxxxi. 13, 14', 'Psalm cxxv. 3', 'Psalm cxlv. 9', 'Prov. i. 22–30',
    'Isa. i. 16, 17', 'Isa. i. 18–20', 'Isa. v. 4', 'Isa. xxx. 15', 'Isa. lv. 1', 'Isa. lv. 6', 'Isa. lv. 7', 'Jer. iv. 4', 'Ezek. xviii. 24', 'Ezek. xviii. 30', 'Ezek. xviii. 31, 32',
    'Ezek. xxiv. 13', 'Matt. v. 13', 'Matt. xi. 21, 23', 'Matt. xxiii. 37', 'Matt. xxv. 14–30', 'Luke xix. 41, 42', 'John i. 7', 'John v. 34', 'John v. 40', 'John xii. 32', 'Acts iii. 19',
    'Acts vii. 51', 'Rom. v. 18', 'Rom. xi. 32', 'Rom. xiv. 15', '1 Cor. viii. 11', '1 Cor. x. 12', '2 Cor. v. 14, 15', '2 Cor. v. 19', '2 Cor. vi. 1', '2 Cor. xi. 2, 3', 'Phil. ii. 12',
    '1 Tim. i. 19, 20', '1 Tim. ii. 4', '1 Tim. iv. 10', 'Tit. ii. 11, 12', 'The Epistle to the Hebrews', 'Heb. ii. 9', 'Heb. vi. 4–6', 'Heb. x. 26–29', 'Heb. x. 38', '2 Pet. i. 10', '2 Pet. ii. 1',
    '2 Pet. ii. 20–22', '2 Pet. iii. 9', '1 John ii. 2', 'Jude 21', 'Rev. ii. and iii.', 'Rev. iii. 20'],
  '2.1': ['Prov. xvi. 4', 'John xii. 39, 40', '1 Pet. ii. 8', 'Jude 4', 'Rev. xiii. 8'],
  '2.2': ['1 Pet. ii. 9', 'Rom. ix. 10–13', 'Col. iii. 12', 'Eph. i. 4', 'Rom. viii. 28, 29', 'John vi. 37', 'Acts xiii. 48', 'Rom. viii. 29, 30', '2 Tim. ii. 19', 'Rom. v. 19'],
  '2.3': ['Matt. xx. 28', 'John x. 15', 'John xvii. 9', 'Rom. viii. 34', 'Rom. viii. 32', 'Rom. v. 10', 'John xv. 13'],
  '2.4': ['Eph. i. 19, 20', '2 Cor. v. 17', 'John iii. 5', 'Eph. ii. 1', '1 Cor. ii. 14', '2 Cor. iii. 5', 'John xv. 5', 'John vi. 44', 'Acts xi. 18', 'Acts xvi. 14', 'Jer. xxxi. 18', 'Jer. xxxi. 33',
    'Ezek. xxxvi. 26', 'Phil. ii. 13', '1 Cor. iv. 7', 'Eph. ii. 8, 9'],
  '2.5': ['Job xiv. 4', 'Psalm li. 5', 'Gen. vi. 5', 'John iii. 6', 'Rom. vii. 18, 19', 'Rom. viii. 7, 8'],
  '2.6': ['John xiii. 1', 'John xvii. 12', 'Rom. xi. 29', 'Matt. xxiv. 24', 'John vi. 39, 40', 'Rom. xi. 2', 'Rom. viii. 38, 39', 'Eph. i. 13, 14', '1 Pet. i. 5', '1 John ii. 19', '1 John iii. 9',
    'Isa. liv. 10', 'Isa. lix. 21', 'Hos. ii. 19, 20', 'Jer. xxxii. 40', 'John xiv. 16', 'John x. 28', '1 Cor. i. 8, 9'],
};
// The early writers of Part IV, for mending their names in the section heads
const GILL_WRITERS = ['Clemens Romanus', 'Barnabas', 'Ignatius', 'Polycarpus', 'Justin', 'Ecclesia Smyrnensis', 'Irenaeus', 'Athenagoras', 'Theophilus Antiochenus', 'Tatianus', 'Clemens Alexandrinus',
  'Tertullian', 'Origenes Alexandrinus', 'Minutius Felix', 'Gregorius Neocaesariensis', 'Cyprian', 'Novatianus', 'Arnobius', 'Lactantius', 'Paulinus Tyrius', 'Eusebius Pamphilius Caesariensis',
  'Eusebius Caesariensis', 'Julius Firmicus', 'Athanasius', 'Macarius Aegyptius', 'Hilarius Pictaviensis', 'Basilius Caesariensis', 'Optatus Milevitanus', 'Victorinus', 'Victorinus Afer', 'Marcus Eremita',
  'Faustinus', 'Cyrillus Hierosolymitanus', 'Gregorius Nazianzenus', 'Didymus Alexandrinus', 'Gregorius Nyssenus', 'Pacianus Barcinonensis', 'Hilarius Diaconus', 'Ambrosius Mediolanensis',
  'Epiphanius', 'Gaudentius Brixiensis', 'Joannes Chrysostomus', 'Ruffinus Aquileiensis', 'Hieronymus', 'Epistola Martyrum Galliae', 'Chromatius', 'Anthony', 'Theophilus Alexandrinus', 'Hippolytus', 'Methodius'];
function gillWriter(t) {
  const m = t.match(/^(.*?)[.,]?\s*((?:A[.,]\s?D[.,]|Anno)\s*[\dIlOq]{2,3})?\.?$/i);
  let name = capFirst((m ? m[1] : t).toLowerCase()).replace(/\s([a-z])/g, (x, c) => ` ${c.toUpperCase()}`);
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  const best = GILL_WRITERS.map((w) => [w, editDistance(w.toLowerCase().replace(/[^a-z]/g, ''), key)]).sort((a, b) => a[1] - b[1])[0];
  if (best && best[1] <= Math.max(2, Math.floor(key.length / 4))) name = best[0];
  // the writers are all before Austin: a date over 400 is a misread 3 ("880" → 380)
  const year = m && m[2] ? m[2].replace(/^\D+/, '').replace(/[Il]/g, '1').replace(/O/g, '0').replace(/^8(?=\d\d$)/, '3') : '';
  const ad = /^\d+$/.test(year) ? `, A.D. ${year}` : '';
  return name + ad;
}
const GILL_PARTS = { I: 1, II: 2, 11: 2, III: 3, 111: 3, IV: 4, '1V': 4 };
/**
 * Mark the chapters of Gill's text: Part I and each chapter of Part II go section by section (each
 * section answers Whitby on one text of Scripture); Part III by chapters; Part IV by chapters, its
 * sections (one for each early writer) becoming headings. A marker paragraph "gill:<title>" opens
 * each chapter; the sections of Part IV are marked "gillsec:<n>".
 */
function gillPrep(text) {
  // the contents, and the table of the editions of the fathers before the Vindication
  text = text.replace(/\nCONTENTS\.[\s\S]*?(?=\nSECTION\s+I\.\s*\n)/, '\n').replace(/\nA\s+TABLE\s*\n[\s\S]*?(?=\nA\s+VINDICATION\s*\n)/, '\n');
  const lines = text.split('\n');
  const out = [];
  let part = 1, chap = 0, sec = 0, started = false;
  const mark = (title) => out.push('', 'CHAPTERSTART', '', `Gill:${title}.`, '');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    let m;
    if (/^PREFACE\.?$/.test(l) && !started) { started = true; mark('Preface'); continue; }
    if ((m = l.match(/^PART\s+([IV1]{1,3})\.?$/)) && GILL_PARTS[m[1]] && started) {
      const p = GILL_PARTS[m[1]];
      if (p === 4 && part === 4) { // the Vindication's title page names Part IV
        continue;
      }
      part = p; chap = 0; sec = 0;
      continue;
    }
    if (/^A\s+VINDICATION$/.test(l) && part === 4 && chap > 0) { mark('A Vindication of Part IV, against Henry Heywood'); part = 5; continue; }
    if (part === 5 && /^(OF\s+A\s+BOOK\s+ENTITLED|THE\s+CAUSE\s+OF\s+GOD\s+AND\s+TRUTH,?|RELATING\s+TO\s+THE\s+SENSE|CALUMNIES,?\s+AND\s+DEFAMATIONS|CAVILS,)/.test(l)) continue;
    if (/^INTRODUCTION\.?$/.test(l) && part === 4 && chap === 0) { mark('Part IV. Introduction'); continue; }
    if (/^CHAPTER\s+\S{1,5}\s*$/.test(l) && part >= 2 && part <= 4) {
      chap++; sec = 0;
      const name = GILL_CHAPTERS[part][chap - 1] || '';
      mark(`Part ${['', 'I', 'II', 'III', 'IV'][part]}, Chapter ${chap}. ${name}`);
      // the chapter's name, in capitals on the following lines
      let j = i + 1;
      while (j < lines.length && j < i + 14 && (!lines[j].trim() || !/[a-z]{2}/.test(lines[j]))) j++;
      i = j - 1;
      continue;
    }
    if ((m = l.match(/^SECTION\s+(\S{1,8}?(?:\s\S{1,4})?)\s*[.,]?$/)) && started) {
      sec++;
      if (part === 1) mark(`Part I, Section ${sec}`);
      else if (part === 2) mark(`Part II, Chapter ${chap}, Section ${sec}`);
      else if (part === 4) {
        // the writer's name and date, in capitals on the next line ("CLEMENS ROMANUS. A. D. 69.")
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        const name = j < lines.length && !/[a-z]{2}/.test(lines[j]) ? lines[j].trim().replace(/\s+/g, ' ') : '';
        if (name) i = j;
        out.push('', `Gillsec:${sec}|${name}|.`, '');
      }
      else out.push(lines[i]);
      continue;
    }
    out.push(lines[i]);
  }
  return out.join('\n');
}
/**
 * Greek (and the odd Hebrew word) in Gill's text, which the OCR read as Latin letters: "eav opOd^
 * -npoaeviyKTi^", "Kai ovbev p; ■napekOi] tcov". A run of such words, bounded by English, becomes
 * "[Greek]". A word counts when it is not English and has the marks of transliterated Greek:
 * capitals inside it ("avTov"), stray signs or figures, k, "rj"/"tj" for eta, endings in -ov,
 * -cov, -ois; short unknown words count only beside such a word. Latin words (unknown, but
 * without those marks) are left alone.
 */
const GREEK_COMMON = new Set(['ov', 'rj', 'oi', 'ets', 'ovk', 'yap', 'kul', 'kai', 'av', 'rov', 'tov', 'rw', 'tm', 'tmv', 'rrjs', 'ttjs', 'tols', 'tjv', 'eav', 'eov', 'eou', 'kara', 'vtto', 'airo', 'virep',
  'vnep', 'tovto', 'toov', 'tcov', 'bta', 'bia', 'hta', 'ata', 'xaptv', 'vovs', 'nv', 'qv', 'km', 'kac', 'kui', 'ck', 'ey', 'xe', 'oj', 'oy', 'qs', 'rl', 'ij', 'rjv', 'trjv', 'rrjv', 'avrov', 'avros',
  'avro', 'avrcov', 'tovtov', 'irpo', 'irapa', 'irpos', 'trept', 'fxev', 'ovs', 'ovbev', 'tyjv', 'rco', 'tco', 'tjs', 'ttjv', 'ol', 'ets', 'qeov', 'kvpiov', 'irpiv', 'trpo', 'trjs', 'rovs']);
function isGreekish(w) {
  const lw = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!lw) return /[^\s\w'’.,;:!?“”"()\-—&]/.test(w) ? 2 : 0;
  const common = GREEK_COMMON.has(lw);
  if (known(lw) && !common) return 0;
  if (/[\^€£«»<>{}\\\/|~\]\[]/.test(w) || (/\d/.test(w) && /[a-z]/i.test(w))) return 2;
  if (/[a-z][A-Z]/.test(w)) return lw.length >= 5 ? 2 : 1;
  if (/(ov|cov|oov|ovs)$|rj|tj/.test(lw) && lw.length >= 3) return 2;
  if (common) return lw.length >= 3 ? 2 : 1;
  if (SCAN_WORDS.has(lw) && lw.length > 3) return 0;
  if (/k|^ir[aeo]|ois$|^(av|ov|tt|tc)/.test(lw) && !/^[A-Z][a-z]+$/.test(w)) return 2;
  return lw.length <= 3 ? 1 : 0;
}
function greekSpans(s) {
  const toks = [...s.matchAll(/[^\s]+/g)];
  const score = toks.map((m) => isGreekish(m[0].replace(/^[“"(‘']+|[”"),;:.!?’']+$/g, '')));
  const out = [];
  let i = 0, last = 0, res = '';
  while (i < toks.length) {
    if (!score[i]) { i++; continue; }
    let j = i;
    while (j + 1 < toks.length && score[j + 1]) j++;
    const strong = score.slice(i, j + 1).filter((x) => x === 2).length;
    const n = j - i + 1;
    if (strong >= 2 || (strong === 1 && n >= 2) || (strong === 1 && toks[i][0].replace(/[^A-Za-z]/g, '').length >= 4)) {
      const end = toks[j].index + toks[j][0].length;
      const trail = toks[j][0].match(/[,;:.]+$/);
      res += s.slice(last, toks[i].index) + '\u0002' + (trail ? trail[0] : '');
      last = end;
      out.push(s.slice(toks[i].index, end));
    }
    i = j + 1;
  }
  GREEK_LOG.push(...out);
  return res + s.slice(last);
}
const GREEK_LOG = [];
const GILL_FOOT = /^(\*{1,3}|\*\s\*|§{1,2}|II|\|\||X{1,2}t?|•{1,2}|\^|\+|J|%|H|1\[|1T|IT|IF|K|tt|ft|t|f|»|¶|‡|†)\s+\S.*(\d|Ibid|lb\.|Id\.|ib\.)/;
function gillFix(book) {
  for (const c of book.chapters) {
    const first = typeof c.blocks[0] === 'string' ? c.blocks[0] : '';
    const m = first.match(/^Gill:(.*)\.$/);
    if (m) { c.title = m[1]; c.blocks.shift(); }
    // Parts I and II: the text examined heads the section ("If thou dost well … — Gen. iv. 7.")
    const sm = c.title.match(/^Part (I|II)(?:, Chapter (\d+))?, Section (\d+)$/);
    const listed = sm && GILL_TEXTS[sm[1] === 'I' ? 1 : `2.${sm[2]}`]?.[Number(sm[3]) - 1];
    if (sm && !listed) console.warn(`  ! no text listed for ${c.title}`);
    if (sm && typeof c.blocks[0] === 'string') {
      const b0 = c.blocks[0].replace(/\bIsA\./g, 'Isa.');
      const at = b0.search(/[—–]\s*(?=[1-3]?\s?[A-Z][A-Za-z]{1,9}\.?,?\s+[ivxlcIVXL1]{1,7}[.,])/);
      if (at > 0) {
        // the reference runs to the end, or to the first words of the section when the OCR ran them on
        const rest = b0.slice(at).replace(/^[—–]\s*/, '');
        const body = rest.search(/\.\s+(?=(?:1|I)\s?\.\s+[A-Z]|[A-Z][a-z]+\s+[a-z])/);
        const ref = (body > 0 ? rest.slice(0, body) : rest).replace(/\.$/, '').trim();
        const short = ref.split(/;\s*(?:together\s+)?with\b|;\s|,\s+with\b/)[0].trim();
        void short;
        c.blocks[0] = { t: 'q', text: `${b0.slice(0, at).trim()} — ${ref}.` };
        if (body > 0) c.blocks.splice(1, 0, rest.slice(body + 1).trim());
      }
    }
    if (listed) c.title += `. ${listed}`;
    // Part IV: a heading for each writer ("Clemens Romanus. A. D. 69.")
    c.blocks = c.blocks.map((b, k) => {
      const s = typeof b === 'string' && b.match(/^Gillsec:(\d+)\|(.*)\|\.$/);
      if (!s) return b;
      return { t: 'h', text: `Section ${s[1]}${s[2] ? `. ${gillWriter(s[2].replace(/\.$/, ''))}` : ''}` };
    });
    c.blocks = c.blocks.reduce((out, b) => {
      const prev = out[out.length - 1];
      if (prev && typeof prev !== 'string' && /^Section \d+$/.test(prev.text) && typeof b !== 'string' && b.t === 'h') { prev.text += `. ${gillWriter(b.text.replace(/\.$/, ''))}`; return out; }
      out.push(b);
      return out;
    }, []);
    // the chapter's name, repeated as a heading; running heads and foot-notes the page clean-up missed
    c.blocks = c.blocks.filter((b) => {
      if (typeof b !== 'string') return !normKey(c.title).endsWith(normKey(b.text));
      if (b.length < 70 && /CAUSE\s+O\S\s+GOD\s+AND\s+TRUTH/i.test(b)) return false;
      const cites = (b.match(/\b(p|pp|lb|ib|Ibid|Id|c|l|s|tom|fol|par|ed|Ep|Comment|Serm|Hom|Epist|Op)\.\s*[\dixvl]/gi) || []).length;
      return !(b.length < 300 && cites >= 2 && cites * 25 > b.length / 4) && !(b.length < 160 && isFootnoteLine(b));
    });
  }
  // foot-note marks: "Cain*." "-f*" "John*," "‖" read as "II", "‡" as "J" or "X", "¶" as "1["
  const marks = (t) => t.replace(/\s?-?f[*|]+(?=[\s,.;:)]|$)/g, '').replace(/\s?%(?=[\s,.;:)]|$)/g, '').replace(/[,.;:]:\]:(?=\s)/g, ':').replace(/\s*[*†‡§¶]+(?=[\s,.;:)]|$)/g, '').replace(/\s1\[(?=[\s,.;:)])/g, '')
    .replace(/(\b\w+)?(?<=[a-z.,;:"”’)])\s(t|J|II|X|f\s?f)(?=[\s,.;:)]|$)/g, (m, w) => (w && /^(part|chapter|chap|book|vol|section|sect|ch)$/i.test(w) ? m : (w || '')));
  // italic letters misread: "icill", "loill", "tvoidd", "shoidd", "ichich" (will, would, should, which)
  const IT = [['ic', 'w'], ['tv', 'w'], ['iv', 'w'], ['lo', 'w'], ['oi', 'ou'], ['id', 'ul'], ['ii', 'u'], ['ii', 'n'], ['h', 'b'], ['b', 'h'], ['f', 's'], ['j', 'f'], ['t', 'f'], ['rn', 'm'], ['li', 'h'], ['n', 'u'], ['u', 'n'], ['c', 'e']];
  const italics = (t) => t.replace(/[A-Za-z]{3,}/g, (w) => {
    if (known(w) || SCAN_WORDS.has(w.toLowerCase())) return w;
    const lw = w.toLowerCase();
    const cands = new Set();
    for (const [a, b2] of IT) for (let k = lw.indexOf(a); k >= 0; k = lw.indexOf(a, k + 1)) cands.add(lw.slice(0, k) + b2 + lw.slice(k + a.length));
    for (const c1 of [...cands]) for (const [a, b2] of IT) for (let k = c1.indexOf(a); k >= 0; k = c1.indexOf(a, k + 1)) cands.add(c1.slice(0, k) + b2 + c1.slice(k + a.length));
    const best = [...cands].filter(known).sort((x, y) => (vocab().get(y) || 0) - (vocab().get(x) || 0))[0];
    if (!best || (vocab().get(best) || 0) < 3) return w;
    return /^[A-Z]/.test(w) ? capFirst(best) : best;
  });
  // letters read as signs inside a word: "gi-aces", "fi-om", "u-hich", "o?ie", "07ie", "t]ie"
  const GL = [['i-', 'r'], ['-', 'r'], ['u-', 'w'], ['?i', 'n'], ['?', 'n'], ['07', 'o'], ['0', 'o'], [']i', 'h'], [']', 'l'], ['/', 'l'], ["'", ''], ['-', '']];
  const glyphs = (t) => t.replace(/(?<![\w-])[A-Za-z]+(?:[-?\]\/'0-9]+[A-Za-z]+)+(?![\w-])/g, (w) => {
    const parts = w.split(/[-?\]\/'0-9]+/);
    if (/-/.test(w) && parts.every((x) => known(x))) return w; // a real compound
    const cands = new Set();
    for (const [a, b2] of GL) for (let k = w.indexOf(a); k >= 0; k = w.indexOf(a, k + 1)) cands.add(w.slice(0, k) + b2 + w.slice(k + a.length));
    for (const c1 of [...cands]) for (const [a, b2] of GL) for (let k = c1.indexOf(a); k >= 0; k = c1.indexOf(a, k + 1)) cands.add(c1.slice(0, k) + b2 + c1.slice(k + a.length));
    const best = [...cands].filter((c) => /^[A-Za-z]+$/.test(c) && known(c)).sort((x, y) => (vocab().get(y.toLowerCase()) || 0) - (vocab().get(x.toLowerCase()) || 0))[0];
    return best && (vocab().get(best.toLowerCase()) || 0) >= 3 ? best : w;
  });
  // small capitals read as mixed case: "EusEBius", "IsA.", "CoR."
  const caps = (t) => t.replace(/\b([A-Z][a-z]+)([A-Z]+[a-z]*)\b/g, (m, a, b) => { const l = m.toLowerCase(); return known(l) || SCAN_WORDS.has(l) || NAMES[l] || /^(cor|isa|eusebius)$/.test(l) ? a + b.toLowerCase() : m; });
  const etc = (t) => t.replace(/\bS\)C\.|&\)-?c\.|&[-:]c\.|\bSfc\.|<5c\./g, '&c.').replace(/,\s+c(?=\s*[—–])/g, ', &c.').replace(/\uFFFD/g, '');
  // letters broken by a stray sign: "I^ord", "translate<l", "th(>se"
  const signs = (t) => t.replace(/(?<=[A-Za-z])[\^\\|•](?=[a-z])/g, '').replace(/(?<=[a-z])<l\b/g, 'd').replace(/(?<=[a-z])\(>(?=[a-z])/g, 'o');
  return tidyBook(book, (t) => (/^Section \d+\. [A-Z]/.test(t) && t.length < 80 ? ocrTidy(t) : ocrTidy(greekSpans(italics(glyphs(caps(etc(signs(marks(t)))))))).replace(/\u0002/g, '[Greek]')), (t) => ocrTidy(caps(t)));
}
const CALVIN_DESC = 'Calvin’s systematic summary of the Christian faith in its final (1559) form, in Henry Beveridge’s translation of 1845.';
const BOOKS = [
  // ───────────── Calvin ─────────────
  { build: buildCalvin, bookNo: 1, part: 'ii.viii,ii.ix,ii.x,ii.xi,ii.xii,iii', id: 'calvin-institutes-1', title: 'Institutes of the Christian Religion, Book I: The Knowledge of God the Creator', author: 'John Calvin', year: 1559, category: 'theology', source: 'https://www.ccel.org/ccel/calvin/institutes.html',
    description: `${CALVIN_DESC} Book I, with Calvin’s dedication to King Francis I and his prefaces: the knowledge of God and of ourselves, Scripture, the Trinity, creation and providence.` },
  { build: buildCalvin, bookNo: 2, part: 'iv', id: 'calvin-institutes-2', title: 'Institutes of the Christian Religion, Book II: The Knowledge of God the Redeemer', author: 'John Calvin', year: 1559, category: 'theology', source: 'https://www.ccel.org/ccel/calvin/institutes.html',
    description: `${CALVIN_DESC} Book II: the fall and the bondage of the will, the law, the covenants, and the person and work of Christ the Mediator.` },
  { build: buildCalvin, bookNo: 3, part: 'v', id: 'calvin-institutes-3', title: 'Institutes of the Christian Religion, Book III: The Way of Receiving the Grace of Christ', author: 'John Calvin', year: 1559, category: 'theology', source: 'https://www.ccel.org/ccel/calvin/institutes.html',
    description: `${CALVIN_DESC} Book III: faith, repentance, the Christian life, justification, Christian liberty, prayer, election and the resurrection.` },
  { build: buildCalvin, bookNo: 4, part: 'vi', id: 'calvin-institutes-4', title: 'Institutes of the Christian Religion, Book IV: The Holy Catholic Church', author: 'John Calvin', year: 1559, category: 'theology', source: 'https://www.ccel.org/ccel/calvin/institutes.html',
    description: `${CALVIN_DESC} Book IV: the true church and its ministry, discipline, the sacraments of baptism and the Lord’s Supper, and civil government.` },
  // ───────────── Baptist theology ─────────────
  { build: (m) => fixBoyceGreek(convertCcel(ccelXml('boyce/theology'), m, ['--level', '1'])), id: 'boyce-abstract', title: 'Abstract of Systematic Theology', author: 'James Petigru Boyce', year: 1887, category: 'theology', source: 'https://www.ccel.org/ccel/boyce/theology.html',
    description: 'The founding president of the Southern Baptist Theological Seminary sets out the doctrines of grace for students and pastors — God and his attributes, the Trinity, the decrees, the fall, the person and atonement of Christ, election, justification, sanctification, perseverance and the last things.' },
  { build: (m) => buildOcr(m, {
      scans: ['manualoftheology00dagg', 'manualoftheology12dagg'], dropFootnotes: true, start: '^BOOK\\s+FIRST', end: '^THE\\s+END', 'min-chars': 200,
      chapter: '^(CHAPTER\\s+[IVXLTY]+\\.?|INTRODUCTION\\.?|APPENDIX\\.?)\\s*$',
      titles: DAGG_TITLES, fix: daggFix }),
    id: 'dagg-manual-of-theology', title: 'Manual of Theology', author: 'John L. Dagg', year: 1857, category: 'theology', source: 'https://archive.org/details/manualoftheology00dagg',
    description: 'The first systematic theology written by a Southern Baptist: Dagg treats each doctrine — God, his will and works, man’s fall, Christ, the Holy Spirit, grace and the world to come — together with the duty it lays on the heart. From a scan of the 1871 printing.' },
  { build: (m) => buildOcr(m, {
      scans: ['expositionofconf00shaw', 'expositionofconf1850shaw'], dropFootnotes: true, start: '^PREFACE\\.?\\s*$', end: '^INDEX', 'min-chars': 200,
      chapter: '^(CHAPTERSTART|PREFACE\\.?|INTRODUCTORY\\s+ESSAY\\.?)\\s*$', markChapters: { line: /^CHAPTER\s+\S{1,7}\s*$/, next: /^(O[FPV])\s/i },
      titles: ['Preface', 'Introductory Essay', ...WCF_TITLES.map((t, i) => `Chapter ${i + 1}. ${t}`)], fix: hodgeFix }),
    id: 'shaw-exposition-of-the-confession', title: 'An Exposition of the Westminster Confession of Faith', author: 'Robert Shaw', year: 1845, category: 'theology', source: 'https://archive.org/details/expositionofconf00shaw',
    description: 'The Scottish minister Robert Shaw’s section-by-section exposition of the Westminster Confession, stating the truths of each section, explaining its terms and confirming its doctrines from Scripture against the errors they oppose. From a scan of the 1846 Philadelphia edition.' },
  { build: (m) => buildOcr(m, {
      scans: ['acommentaryonthe00hodguoft', 'commentaryonconf00hodg'], dropFootnotes: true, start: '^INTRODU[CO]TIO', end: '^INDEX', 'min-chars': 200,
      chapter: '^CHAPTERSTART$', markChapters: { line: /^CHAPTER\s+\S{1,7}\s*$/, next: /^(O[FPV]|A\s+SHORT|SOME\s+ACCOUNT)\s/i },
      titles: ['Introduction, Chapter 1. A Short History of Creeds and Confessions', 'Introduction, Chapter 2. The Origin of the Westminster Confession and Catechisms', ...WCF_TITLES.map((t, i) => `Chapter ${i + 1}. ${t}`)], fix: hodgeFix }),
    id: 'hodge-commentary-on-the-confession', title: 'A Commentary on the Confession of Faith', author: 'A. A. Hodge', year: 1869, category: 'theology', source: 'https://archive.org/details/acommentaryonthe00hodguoft',
    description: 'Archibald Alexander Hodge takes the Westminster Confession section by section — the text, the propositions it teaches, their proof and their errors opposed — with questions for students and Bible classes, after a short history of the creeds. From a scan of the 1869 Philadelphia edition.' },
  { build: (m) => buildOcr(m, {
      scans: ['commdrza00ursi', 'commentaryofdrza00ursi'], start: '^INTRODUCTION\\.?\\s*$', end: '^INDEX', 'min-chars': 200,
      chapter: '^(CHAPTERSTART|INTRODUCTION\\.?|PROLEGOMENA)\\s*$', drop: '^[A-Za-z-]+(\\s+[A-Za-z-]+)?\\s+LORD\\S{1,3}S\\s+DAY[.,]?\\s*$',
      // a Lord's Day starts at its heading ("TENTH LORD'S DAY."), or — where the scan garbled the
      // heading — at the first question of that Lord's Day
      insertChapters: (() => {
        const seen = new Set(); let since = 99, afterHead = false;
        return (l) => {
          if (l) since++;
          if (/^[A-Za-z-]+(\s+[A-Za-z-]+)?\s+LORD\S{1,3}S\s+DAY[.,]?$/.test(l)) { since = 0; afterHead = true; return true; }
          const m = l.match(/^Question\.?\s+(\d+)\.\s/);
          if (!m) return false;
          const n = Number(m[1]);
          if (!LORDS_DAYS.includes(n) || seen.has(n)) return false;
          seen.add(n);
          const fresh = !(afterHead && since <= 8); afterHead = false;
          return fresh;
        };
      })(),
      titles: ['Introduction: Zacharias Ursinus', 'Prolegomena', ...LORDS_DAYS.map((q, i) => `Lord’s Day ${i + 1} (Question${(LORDS_DAYS[i + 1] || 130) - 1 > q ? `s ${q}–${(LORDS_DAYS[i + 1] || 130) - 1}` : ` ${q}`})`)],
      fix: ursinusFix }),
    id: 'ursinus-commentary-heidelberg', title: 'Commentary on the Heidelberg Catechism', author: 'Zacharias Ursinus', year: 1616, category: 'catechism', source: 'https://archive.org/details/commdrza00ursi',
    description: 'The lectures on the Heidelberg Catechism given by its chief author at Heidelberg, Lord’s Day by Lord’s Day — a full body of Reformed divinity in questions, answers and expositions, in G. W. Williard’s translation of 1852. From a scan of the 1852 Columbus edition.' },
  { build: (m) => buildOcr(m, {
      scans: ['elementsofmorals00dagg', 'elementsmoralsc01dagggoog', 'elementsmoralsc00dagggoog'], hyphens: true,
      pages: { head: (l) => l.length < 60 && !/[a-z]{2}/.test(l) && /^\S?\d{1,3}\S?\s+[A-Z]|[A-Z.,]\s+\S?\d{1,3}\S?$/.test(l), notes: true, foot: /^[*†‡]\s+[A-Z]/, footLines: 30 },
      start: '^PREFACE\\.?\\s*$', end: '^THE\\s+END', 'min-chars': 1, chapter: '^(CHAPT\\S{1,3}\\s+[IVXL]+\\.?|DEFINITION\\.?)\\s*$',
      // the table of contents, from its heading to the half-title before the text
      // (and the end of the last foot-note, which ran over onto the last page)
      prep: (t) => t.replace(/^(SECTION\s.*[A-Z.])[1*]\s*$/gm, '$1').replace(/\nCONTENTS\.[\s\S]*?\nMORAL\s+SCIENCE\s*\n/, '\n').replace(/\nmoral\s+obligation\s+would\s+not\s+permit\s+them[\s\S]*?anti-slavery\s+movement\.\s*\n/, '\n'),
      titles: DAGG_MORAL_TITLES, fix: daggMoralFix }),
    // Left out of the library by the church's decision (Dec 2026): its last sections defend slavery.
    skip: true,
    id: 'dagg-elements-of-moral-science', title: 'The Elements of Moral Science', author: 'John L. Dagg', year: 1859, category: 'theology', source: 'https://archive.org/details/elementsofmorals00dagg',
    description: 'The companion to Dagg’s Manual of Theology: Christian ethics for colleges and families — conscience, virtue and the knowledge of duty, then our duties to God, to our neighbour, in the family and the state, and to ourselves, argued from Scripture. From a scan of the 1860 New York printing.' },
  { build: (m) => buildOcr(m, {
      scans: ['causeofgodtruthi00gill', 'causeofgodtruth0000john', 'causegodandtrut00heywgoog'], hyphens: true,
      pages: { head: (l) => /^\S{0,4}\s*T\S{1,2}\s+C\S{3,4}\s+O\S\s+G\S{1,2}\s+A\S{1,2}\s+T\S{3,5}\.?\s*\S{0,5}$/.test(l) || /^\d{1,3}$/.test(l), foot: (l) => GILL_FOOT.test(l), footLines: 30 },
      start: '^CHAPTERSTART$', end: '^TABLE\\s+OF\\s+THE\\s+SCRIPTURES', 'min-chars': 1, chapter: '^CHAPTERSTART$',
      prep: gillPrep, fix: gillFix }),
    id: 'gill-cause-of-god-and-truth', title: 'The Cause of God and Truth', author: 'John Gill', year: 1738, category: 'theology', source: 'https://archive.org/details/causeofgodtruthi00gill',
    description: 'Gill’s answer to Daniel Whitby’s Discourse on the Five Points: the texts of Scripture urged for universal redemption and free will examined (Part I), the texts for the doctrines of grace defended (Part II), the arguments from reason weighed (Part III), and the sense of the early Christian writers before Augustine set out (Part IV), with his Vindication of Part IV. Greek and Hebrew words, which the scan cannot read, are marked [Greek]. From a scan of the 1838 London printing.' },
  // ───────────── Shorter Catechism expositions ─────────────
  { build: (m) => buildOcr(m, {
      scans: ['assesshor00fish', 'westminsterassem00fish_1'], pages: FISHER_PAGES, hyphens: true, start: '^PREFACE\\s+TO\\s+THE\\s+FIRST', end: '^INDEX', 'min-chars': 1,
      prep: (t) => catechismPrep(t, { main: /^([\dIlSGO\]]{1,3})\s*[.,]\s*Q\s*[.,]\s/, chapters: [/^ADVERTISEMENT\s+TO\s+THE/, /^PREFACE\.$/], drop: [/^THE$/, /^SHORTER\s+CATECHISM$/, /^EXPLAINED\.$/, /^END\s+OF\s+PART\s+FIRST\.?$/, /^PART\s+SECOND\.?$/] }),
      chapter: '^CHAPTERSTART$', fix: fisherFix }),
    id: 'fishers-catechism', title: 'Fisher’s Catechism: The Assembly’s Shorter Catechism Explained', author: 'James Fisher and Ebenezer Erskine', year: 1753, category: 'catechism', source: 'https://archive.org/details/assesshor00fish',
    description: 'The Shorter Catechism opened question by question in hundreds of short under-questions and answers, each proved from Scripture — the work of Ebenezer and Ralph Erskine and James Fisher for the families of the Scottish Secession church (Part I 1753, Part II 1760). From a scan of the 1849 Edinburgh printing.' },
  { build: (m) => buildOcr(m, {
      scans: ['explanationofas00vinc', 'explanationofass00vinc', 'explicatorycateceasc00vinc'], pre: singleQuotes, pages: { head: (l) => /^\S{0,4}\s*QUES\S*\s+[IVXLC1lri\s]+\.?\s*\S{0,4}$/.test(l) }, hyphens: true,
      start: '^AN\\s+EPISTLE\\s+TO\\s+THE\\s+READER', end: '^THE\\s+END', 'min-chars': 1,
      prep: (t) => catechismPrep(t, { main: /^([IVXLCl1](?:\s{0,2}[IVXLCl1]){0,7})\s*[.,]?\s*Q[a-z]{1,4}[.,]\s/, answer: /^[[(|]?\s*(A|A\S{0,3}[sS])\s*[.,]\s*/, chapters: [/^To\s+the\s+Masters\s+and\s+Governors/], drop: [/^EXPLANATION:?/i, /^I\S{0,3}HRTY\s+OF/, /^OF\s+THE$/, /^ASSE\S*\s+SHORTER\s+CATECHISM\.?$/] }),
      chapter: '^CHAPTERSTART$', fix: vincentFix }),
    id: 'vincent-explicatory-catechism', title: 'An Explicatory Catechism', author: 'Thomas Vincent', year: 1673, category: 'catechism', source: 'https://archive.org/details/explanationofas00vinc',
    description: 'The London minister Thomas Vincent takes each answer of the Shorter Catechism “abroad” in plain under-questions and answers, proving every point from Scripture, for the families of his congregation — commended by John Owen, Thomas Manton, Thomas Watson and some forty other ministers. From a scan of the 1837 Edinburgh printing.' },
  // ───────────── Three Forms of Unity ─────────────
  // ───────────── Westminster Standards ─────────────
  { build: (m) => wordFixes(applyFixes(dropStrayLetters(buildWcf(m)), WCF_FIXES), WESTMINSTER_WORDS), id: 'westminster-confession', title: 'The Westminster Confession of Faith', author: 'Westminster Assembly', year: 1646, category: 'confession', source: 'https://github.com/textcreationpartnership/A80320',
    description: 'The Westminster Assembly’s confession in 33 chapters, with the Assembly’s marginal Scripture proofs — the confession the 1689 Baptist Confession follows chapter by chapter. From the London printing of 1649, in its original spelling.' },
  { build: (m) => wordFixes(applyFixes(dropStrayLetters(buildWlc(m)), WLC_FIXES), WESTMINSTER_WORDS), id: 'westminster-larger-catechism', title: 'The Westminster Larger Catechism', author: 'Westminster Assembly', year: 1648, category: 'catechism', source: 'https://github.com/textcreationpartnership/A80320',
    description: 'The Westminster Assembly’s 196 questions and answers for the instruction of ministers and mature believers, with the Assembly’s Scripture proofs: what man is to believe concerning God, and what duty God requires of man. From the London printing of 1649, in its original spelling.' },
  { build: (m) => buildTcpBook(m, { tcp: 'A52591', alt: 'A89790', isChapter: (d) => d.attrs.type === 'chapter' || d.attrs.type === 'preface' }), id: 'savoy-declaration', title: 'The Savoy Declaration of Faith and Order', author: 'Congregational Churches in England (John Owen, Thomas Goodwin and others)', year: 1658, category: 'confession', source: 'https://github.com/textcreationpartnership/A52591',
    description: 'The confession of the English Congregationalists, agreed at the Savoy in 1658 — the Westminster Confession revised on the church, the covenant and the gospel, with John Owen’s preface and the Institution of Churches — and the link between Westminster and the Baptists’ 1689 Confession. From the first edition of 1659, in its original spelling.' },
  { build: (m) => buildTcpBook(m, { tcp: 'A80329', alt: 'A34250', isChapter: (d) => d.attrs.type === 'article' || d.attrs.type === 'to_the_reader', title: (h, k) => (k === 0 ? 'To All That Desire the Lifting Up of the Name of the Lord Jesus' : `Article ${k}`) }), id: 'first-london-baptist-confession-1644', title: 'The First London Baptist Confession (1644)', author: 'Seven Particular Baptist Churches of London', year: 1644, category: 'confession', source: 'https://github.com/textcreationpartnership/A80329',
    description: 'The 53 articles in which the seven Particular Baptist congregations of London, among them William Kiffin and Hanserd Knollys, declared their faith in 1644 — the first Calvinistic Baptist confession, with its Scripture proofs. From the first edition, in its original spelling.' },
  { build: (m) => applyFixes(wordFixes(buildTcpBook(m, { tcp: 'A79725', alt: 'B02199', isChapter: (d) => d.attrs.type === 'act', proofs: false, title: (h, k) => ['The Act of the General Assembly, 24 August 1647', 'Directions for Secret and Private Worship, and Mutual Edification', 'Act against Such as Withdraw Themselves from the Public Worship'][k] }), WESTMINSTER_WORDS), DIRECTORY_FIXES), id: 'directory-for-family-worship', title: 'The Directory for Family Worship', author: 'General Assembly of the Church of Scotland', year: 1647, category: 'confession', source: 'https://github.com/textcreationpartnership/A79725',
    description: 'The Church of Scotland’s directions of 1647 “concerning secret and private worship, and mutual edification” — daily prayer, reading and catechising in the family, the Lord’s Day at home and the duties of the head of the household — with the Assembly’s acts enforcing them. From the 1647 printing, in its original spelling.' },
  { build: buildHeidelberg, id: 'heidelberg-catechism', title: 'The Heidelberg Catechism', author: 'Zacharias Ursinus and Caspar Olevianus', year: 1563, category: 'catechism', source: 'https://www.ccel.org/ccel/ursinus/heidelberg1.html',
    description: 'The catechism of the Palatinate in 129 questions and answers for the 52 Lord’s Days — man’s misery, his deliverance and his thankfulness — in the old English translation of the Reformed Dutch churches, with Scripture proofs.' },
  { build: buildBelgic, id: 'belgic-confession', title: 'The Belgic Confession', author: 'Guido de Brès', year: 1561, category: 'confession', source: 'https://www.ccel.org/ccel/schaff/creeds3.iv.viii.html',
    description: 'The 37 articles written by the martyr Guido de Brès for the Reformed churches of the Netherlands and revised by the Synod of Dort (1619), in the English of the Reformed (Dutch) Church in America as printed by Philip Schaff (1877).' },
  // Replaced by Thomas Scott's translation with the Rejection of Errors
  // (scripts/content/build-library-owen-hebrews.mjs, --part c); kept for reference only.
  { skip: true, build: buildDort, id: 'canons-of-dort', title: 'The Canons of Dort', author: 'Synod of Dort', year: 1619, category: 'confession', source: 'https://www.ccel.org/ccel/schaff/creeds3.iv.xvi.html',
    description: 'The Synod of Dort’s answer to the Remonstrants on the five heads of doctrine — election, the death of Christ, man’s corruption and conversion, and the perseverance of the saints — in the English of the Reformed (Dutch) Church in America as printed by Schaff (1877), which gives the positive articles without the rejection of errors.' },
];

// ════════════════════════════════ main ════════════════════════════════
mkdirSync(RAW, { recursive: true });
let failed = 0;
for (const meta of BOOKS) {
  if (only && !only.includes(meta.id)) continue;
  if (meta.skip && !only) continue; // left out of the app; build it only when asked by --only
  console.log(`• ${meta.id}`);
  try {
    const book = meta.build(meta);
    for (const k of ['id', 'title', 'author', 'year', 'category', 'description', 'source']) book[k] = meta[k];
    saveBook(book);
  } catch (e) {
    failed++;
    console.error(`  ✗ ${meta.id}: ${e.stack || e.message}`);
  }
}
if (GREEK_LOG.length) writeFileSync(join(RAW, 'greek-log.txt'), GREEK_LOG.join('\n'));
if (proofLog.length || gapLog.length) {
  const f = join(RAW, 'build-log.txt');
  writeFileSync(f, [`Proof notes no printing gave cleanly (${proofLog.length}):`, ...proofLog, '', `Unrestored gaps (${gapLog.length}):`, ...gapLog].join('\n'));
  console.log(`  (${proofLog.length} doubtful proof notes, ${gapLog.length} unrestored gaps — see ${f})`);
}
if (failed) process.exitCode = 1;
