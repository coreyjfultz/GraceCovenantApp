#!/usr/bin/env node
/**
 * Build verse-keyed public-domain Bible commentaries (content/commentaries/<id>/).
 * Format: docs/CONTENT_FORMAT.md → "Commentaries" (<BOOK>.cmt files are minified JSON).
 *
 * Sources
 *   mhc     Matthew Henry, Commentary on the Whole Bible (complete, 1706–1721)
 *           CrossWire SWORD module "MHC" v2.2 (zCom4, OSIS, KJV versification; text from CCEL)
 *             https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/MHC.zip
 *             conf: https://www.crosswire.org/ftpmirror/pub/sword/raw/mods.d.tar.gz
 *   mhcc    Matthew Henry, Concise Commentary (fallback only; same SWORD reader)
 *             https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/MHCC.zip
 *   calvin  John Calvin, Commentaries (Calvin Translation Society, 1843–1855)
 *           CCEL ThML volumes calcom01–calcom45 (keyed by their <scripCom> markers):
 *             https://www.ccel.org/ccel/calvin/calcomNN.xml
 *           (The SWORD "CalvinCommentaries" module was checked first but is incomplete: most Psalm
 *            verses, Zechariah 2–14, Malachi, 1–2 Timothy and Titus are largely missing.)
 *   gill    John Gill, Exposition of the Entire Bible (1746–1763)
 *           SWORD module "Gill" v1.4 from the Xiphos repository (zCom, ThML):
 *             http://ftp.xiphos.org/pub/xiphos/  (mods.d.tar.gz, packages/rawzip/Gill.zip)
 *           NOTE: this electronic edition is Larry Pierce's "modernised" text and its conf says
 *           "All Rights Reserved, Larry Pierce"; it is only built with --allow-pierce-gill.
 *
 * Usage
 *   node scripts/content/build-commentaries.mjs <mhc|mhcc|calvin|gill ...> [--raw DIR] [--out DIR]
 *     --raw DIR   download/cache directory (default $COMMENTARY_RAW_DIR or <tmpdir>/raw-commentaries)
 *     --out DIR   output root (default content/commentaries)
 *   Requires `curl`, `unzip` and `tar`. Downloaded files are untrusted data: they are only parsed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SwordCommentary, kjvLayout, BOOK_IDS } from './sword-reader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

const CROSSWIRE = 'https://www.crosswire.org/ftpmirror/pub/sword';
const XIPHOS = 'http://ftp.xiphos.org/pub/xiphos';
const CCEL_CALVIN = 'https://www.ccel.org/ccel/calvin';

// ---------------------------------------------------------------------------------------------
// shared helpers

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', sect: '§', para: '¶',
  dagger: '†', Dagger: '‡', middot: '·', deg: '°', aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ',
  shy: '', thinsp: ' ', ensp: ' ', emsp: ' ', times: '×', frac12: '½', frac14: '¼', frac34: '¾',
  pound: '£', copy: '©', prime: '′', Prime: '″', szlig: 'ß',
};
const ACC = { acute: '́', grave: '̀', circ: '̂', uml: '̈', tilde: '̃', cedil: '̧', ring: '̊' };

export function decodeEntities(s) {
  for (let i = 0; i < 3 && s.includes('&'); i++) {
    const next = s.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
      }
      if (e in NAMED) return NAMED[e];
      const a = /^([A-Za-z])(acute|grave|circ|uml|tilde|cedil|ring)$/.exec(e);
      if (a) return (a[1] + ACC[a[2]]).normalize('NFC');
      return m;
    });
    if (next === s) break;
    s = next;
  }
  return s;
}

function cleanText(s) {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\par\b/g, ' ')
    .replace(/<\d{2}[A-Z]\d{3,4}>/g, '') // Online Bible reference markers, e.g. <19B601>
    .replace(/<{2,}|>{2,}/g, ' ') // stray "&lt;&lt;&lt;" volume-break artefacts in the MHC module
    .replace(/[ \t\r\n\u00A0\u2028\u2029]+/g, ' ')
    .replace(/ +([,;:.!?)\]])(?=\s|$)/g, '$1') // "John Evans ." → "John Evans."
    .replace(/([(\[]) +/g, '$1')
    .replace(/([^.])\.\.(?!\.)/g, '$1.')
    .trim();
}

/** Push a block (string or {t,text}) into blocks after cleaning; drop empties. */
function pushBlock(blocks, kind, text) {
  const t = cleanText(text);
  if (!t || /^[\s.,;:—–\-*_]+$/.test(t)) return;
  blocks.push(kind === 'p' ? t : { t: kind, text: t });
}

/** Drop a heading that repeats the heading right before it (e.g. div title + printed title). */
function dedupeHeadings(blocks) {
  const norm = (x) => (typeof x === 'object' && x.t === 'h' ? x.text.toLowerCase().replace(/[.:]$/, '').trim() : null);
  return blocks.filter((b, i) => !(i > 0 && norm(b) && norm(b) === norm(blocks[i - 1])));
}

function trimHeadings(blocks) {
  blocks.splice(0, blocks.length, ...dedupeHeadings(blocks));
  while (blocks.length && typeof blocks[blocks.length - 1] === 'object' && blocks[blocks.length - 1].t === 'h') blocks.pop();
  return blocks;
}

const kjv = Object.fromEntries(kjvLayout().map((b) => [b.id, b.verses]));

function sh(cmd, args) {
  execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
}

function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  console.log(`downloading ${url}`);
  sh('curl', ['-sS', '-f', '-L', '--retry', '3', '-m', '1200', '-o', dest + '.part', url]);
  fs.renameSync(dest + '.part', dest);
  return dest;
}

/** Download + unpack a SWORD rawzip package (and its repo's mods.d) into raw/<name>/. */
function ensureSwordModule(raw, repoBase, modName) {
  const dir = path.join(raw, 'sword', modName);
  const zip = download(`${repoBase}/packages/rawzip/${modName}.zip`, path.join(raw, 'sword', `${modName}.zip`));
  if (!fs.existsSync(path.join(dir, 'mods.d'))) {
    fs.mkdirSync(dir, { recursive: true });
    sh('unzip', ['-q', '-o', zip, '-d', dir]);
  }
  if (!fs.readdirSync(path.join(dir, 'mods.d')).some((f) => f.endsWith('.conf'))) {
    const tgz = download(`${repoBase}/mods.d.tar.gz`, path.join(raw, 'sword', `mods-${modName}.tar.gz`));
    sh('tar', ['-xzf', tgz, '-C', dir]);
  }
  return dir;
}

/** Compute endVerse for each entry: last verse before the next entry of the same chapter. */
function finalizeBook(bookId, chapters, { capOf } = {}) {
  const counts = kjv[bookId];
  const entries = [];
  for (const [ch, chap] of [...chapters].sort((a, b) => a[0] - b[0])) {
    const verses = [...chap.entries.keys()].sort((a, b) => a - b);
    for (let i = 0; i < verses.length; i++) {
      const v = verses[i];
      const e = chap.entries.get(v);
      const blocks = trimHeadings(e.blocks);
      if (!blocks.length && !e.title) continue;
      if (!blocks.length) { blocks.push(e.title); delete e.title; }
      const out = { chapter: ch, verse: v };
      if (v > 0) {
        let end = i + 1 < verses.length ? verses[i + 1] - 1 : counts[ch - 1];
        if (e.endVerse) end = Math.max(Math.min(e.endVerse, end), v);
        const cap = capOf?.(e);
        if (cap && cap >= v && cap < end) end = cap;
        if (end > v) out.endVerse = end;
      }
      if (e.title) out.title = e.title;
      out.blocks = blocks;
      entries.push(out);
    }
  }
  return entries;
}

function validateAndWrite(outDir, id, meta, books) {
  fs.mkdirSync(outDir, { recursive: true });
  let total = 0, entryCount = 0;
  const problems = [];
  const written = [];
  for (const b of BOOK_IDS) {
    const data = books.get(b);
    if (!data || !data.entries.length) continue;
    const counts = kjv[b];
    let prev = [0, -1];
    for (const e of data.entries) {
      const n = counts[e.chapter - 1];
      if (!n) problems.push(`${b} ${e.chapter}: no such chapter`);
      else if (e.verse > n || (e.endVerse && e.endVerse > n)) problems.push(`${b} ${e.chapter}:${e.verse}-${e.endVerse}: past end (${n})`);
      if (e.chapter < prev[0] || (e.chapter === prev[0] && e.verse <= prev[1])) problems.push(`${b} ${e.chapter}:${e.verse}: not sorted/unique`);
      prev = [e.chapter, e.verse];
      if (!e.blocks.length) problems.push(`${b} ${e.chapter}:${e.verse}: empty`);
      for (const bl of e.blocks) {
        const t = typeof bl === 'string' ? bl : bl.text;
        if (!t || !t.trim()) problems.push(`${b} ${e.chapter}:${e.verse}: empty block`);
      }
    }
    const file = { book: b };
    if (data.intro && data.intro.length) file.intro = data.intro;
    file.entries = data.entries;
    const json = JSON.stringify(file);
    fs.writeFileSync(path.join(outDir, `${b}.cmt`), json);
    total += Buffer.byteLength(json);
    entryCount += data.entries.length;
    written.push(b);
  }
  const m = { ...meta, books: written };
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(m, null, 2) + '\n');
  console.log(`${id}: ${written.length} books, ${entryCount} entries, ${(total / 1e6).toFixed(1)} MB → ${path.relative(ROOT, outDir)}`);
  if (problems.length) {
    console.log(`${id}: ${problems.length} validation problems:\n  ` + problems.slice(0, 40).join('\n  '));
    process.exitCode = 1;
  }
  return { written, entryCount, total, problems };
}

// ---------------------------------------------------------------------------------------------
// SWORD OSIS (MHC / MHCC)

const SMALLCAPS_UPPER = /^(lord|god|lord's|god's|b\.\s*c\.|a\.\s*d\.|jah|jehovah|i am)$/i;

/**
 * Convert an OSIS SWORD commentary to {book → {intro, chapters: Map(ch → {entries: Map(v → entry)})}}.
 * Henry's OSIS: book intros sit in the pre-verse part of chapter 1 verse 1 (before the chapter's
 * <div type="introduction">), chapter intros in that div (verse-0 slot or the pre-verse part of
 * verse 1), section headings are <title type="x-s3">, the quoted KJV passage is a paragraph starting
 * with <hi type="super">verse-number</hi>, poetry is <lg>/<l>, footnotes <note> are dropped.
 */
function convertOsisModule(mod) {
  const books = new Map();
  const getBook = (b) => {
    if (!books.has(b)) books.set(b, { intro: [], chapters: new Map() });
    return books.get(b);
  };
  const getEntry = (b, ch, v) => {
    const bk = getBook(b);
    if (!bk.chapters.has(ch)) bk.chapters.set(ch, { entries: new Map() });
    const c = bk.chapters.get(ch);
    if (!c.entries.has(v)) c.entries.set(v, { blocks: [], title: null });
    return c.entries.get(v);
  };

  const st = { inIntro: false, inNote: 0, title: null, line: false };
  let slot = null, bookPhase = false;
  let buf = '', bufSuper = null, smallcaps = null;

  const zone = () => {
    if (slot.kind === 'book') return 'book';
    if (st.inIntro) return 'intro';
    if (slot.kind === 'chapter') return 'intro';
    if (bookPhase) return 'book';
    return 'body';
  };
  const emit = (kind, text) => {
    const z = zone();
    if (z === 'book') {
      pushBlock(getBook(slot.book).intro, kind, text);
      return;
    }
    const e = getEntry(slot.book, slot.chapter, z === 'intro' ? 0 : slot.verse);
    if (kind === 'h' && z === 'body' && !e.title && !e.blocks.length) { const t = cleanText(text); if (t) e.title = t; return; }
    pushBlock(e.blocks, kind, text);
  };
  const flush = () => {
    if (buf.trim()) {
      const t = cleanText(buf);
      const kind = st.line ? 'v' : bufSuper && /^\d+\s/.test(t) ? 'q' : 'p';
      emit(kind, t);
    }
    buf = ''; bufSuper = null;
  };

  for (const e of mod.entries()) {
    if (!e.book) continue;
    flush();
    slot = e;
    // the module has a few unbalanced introduction divs: never let one run past its chapter's verse 1
    if (e.kind === 'chapter') st.inIntro = false;
    else if (st.inIntro && e.kind === 'verse' && !/type="introduction"/.test(e.text)) st.inIntro = false;
    bookPhase = e.kind === 'verse' && e.chapter === 1 && e.verse === 1 &&
      (/<div [^>]*sID="[^"]*"[^>]*type="introduction"|type="introduction"[^>]*sID=/.test(e.text) || /x-preverse/.test(e.text));
    const hasIntroDiv = /type="introduction"[^>]*\/>/.test(e.text) && /<div [^>]*sID=[^>]*type="introduction"/.test(e.text);
    const toks = e.text.match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g) || [];
    for (const tok of toks) {
      if (tok[0] !== '<') {
        if (st.inNote) continue;
        let t = decodeEntities(tok);
        if (smallcaps !== null) { smallcaps += t; continue; }
        if (st.title !== null) st.title += t; else buf += t;
        continue;
      }
      if (tok.startsWith('<!--')) continue;
      const m = /^<(\/?)([A-Za-z]+)\b([^>]*?)(\/?)>$/.exec(tok);
      if (!m) continue;
      const [, close, name, attrs, selfClose] = m;
      const attr = (k) => (new RegExp(`\\b${k}="([^"]*)"`).exec(attrs) || [])[1];
      if (name === 'note') { if (selfClose) continue; st.inNote += close ? -1 : 1; if (st.inNote < 0) st.inNote = 0; continue; }
      if (st.inNote) continue;
      switch (name) {
        case 'title':
          if (close) {
            const t = st.title; st.title = null;
            if (st.titleType !== 'x-ms' && st.titleType !== 'main' && t && !/^\s*unabridged\s*$/i.test(t)) emit('h', t);
          } else if (!selfClose) { flush(); st.title = ''; st.titleType = attr('type') || ''; }
          break;
        case 'div': {
          const type = attr('type'), sub = attr('subType');
          flush();
          if (type === 'introduction') {
            if (attr('sID') !== undefined) { st.inIntro = true; bookPhase = false; }
            else if (attr('eID') !== undefined) st.inIntro = false;
          } else if (sub === 'x-preverse' && attr('eID') !== undefined && bookPhase && !hasIntroDiv) {
            bookPhase = false;
          }
          break;
        }
        case 'chapter': case 'lg': flush(); break;
        case 'l':
          if (attr('eID') !== undefined || close) { flush(); st.line = false; }
          else { flush(); st.line = true; }
          break;
        case 'lb': buf += ' '; break;
        case 'hi': {
          const type = attr('type');
          if (!close && type === 'super' && !buf.trim() && st.title === null) bufSuper = true;
          if (!close && type === 'small-caps' && !selfClose) smallcaps = '';
          else if (close && smallcaps !== null) {
            const t = SMALLCAPS_UPPER.test(smallcaps.trim()) ? smallcaps.toUpperCase() : smallcaps;
            smallcaps = null;
            if (st.title !== null) st.title += t; else buf += t;
          }
          break;
        }
        default: break; // reference, milestone, w, seg … keep inner text only
      }
    }
  }
  flush();
  return books;
}

function buildSwordOsis(id, modName, meta, raw, outRoot) {
  const dir = ensureSwordModule(raw, CROSSWIRE, modName);
  const mod = new SwordCommentary(dir, modName);
  console.log(`${id}: ${modName} ${mod.conf.Version} ${mod.driver} ${mod.sourceType} ${mod.conf.Versification || 'KJV'}`);
  const books = convertOsisModule(mod);
  // A few sections are keyed one verse late (e.g. 1 Sam 25:2 holds the section quoting "1 And Samuel
  // died…"): re-key an entry to the verse its quoted passage starts with when that slot is free.
  let rekeyed = 0;
  for (const bk of books.values()) for (const chap of bk.chapters.values()) {
    for (const v of [...chap.entries.keys()].sort((a, b) => a - b)) {
      const e = chap.entries.get(v);
      const q = e.blocks.find((x) => typeof x === 'object' && x.t === 'q');
      const n = q && e.blocks[0] === q ? +(/^(\d+) /.exec(q.text) || [])[1] : 0;
      if (!n || n >= v || n < 1) continue;
      if ([...chap.entries.keys()].some((k) => k >= n && k < v)) continue;
      chap.entries.delete(v); chap.entries.set(n, e); rekeyed++;
    }
  }
  if (rekeyed) console.log(`${id}: re-keyed ${rekeyed} entries to the first verse of their quoted passage`);
  const out = new Map();
  for (const [b, bk] of books) {
    const intro = trimHeadings(bk.intro);
    out.set(b, { intro: intro.some((x) => typeof x === 'string') ? intro : [], entries: finalizeBook(b, bk.chapters) });
  }
  return validateAndWrite(path.join(outRoot, id), id, meta, out);
}

// ---------------------------------------------------------------------------------------------
// CCEL ThML (Calvin)

const OSIS2USFM = {
  Gen: 'GEN', Exod: 'EXO', Lev: 'LEV', Num: 'NUM', Deut: 'DEU', Josh: 'JOS', Judg: 'JDG', Ruth: 'RUT',
  '1Sam': '1SA', '2Sam': '2SA', '1Kgs': '1KI', '2Kgs': '2KI', '1Chr': '1CH', '2Chr': '2CH', Ezra: 'EZR',
  Neh: 'NEH', Esth: 'EST', Job: 'JOB', Ps: 'PSA', Prov: 'PRO', Eccl: 'ECC', Song: 'SNG', Isa: 'ISA',
  Jer: 'JER', Lam: 'LAM', Ezek: 'EZK', Dan: 'DAN', Hos: 'HOS', Joel: 'JOL', Amos: 'AMO', Obad: 'OBA',
  Jonah: 'JON', Mic: 'MIC', Nah: 'NAM', Hab: 'HAB', Zeph: 'ZEP', Hag: 'HAG', Zech: 'ZEC', Mal: 'MAL',
  Matt: 'MAT', Mark: 'MRK', Luke: 'LUK', John: 'JHN', Acts: 'ACT', Rom: 'ROM', '1Cor': '1CO',
  '2Cor': '2CO', Gal: 'GAL', Eph: 'EPH', Phil: 'PHP', Col: 'COL', '1Thess': '1TH', '2Thess': '2TH',
  '1Tim': '1TI', '2Tim': '2TI', Titus: 'TIT', Phlm: 'PHM', Heb: 'HEB', Jas: 'JAS', '1Pet': '1PE',
  '2Pet': '2PE', '1John': '1JN', '2John': '2JN', '3John': '3JN', Jude: 'JUD', Rev: 'REV',
};
const BOOK_NAME = {
  MAT: 'Matthew', MRK: 'Mark', LUK: 'Luke', JHN: 'John', EXO: 'Exodus', LEV: 'Leviticus', NUM: 'Numbers', DEU: 'Deuteronomy',
};

/** parsed="|John|3|13|0|0" → {book, ch, v, endCh, endV} */
function parseParsed(p) {
  const m = /^\|([^|]+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)/.exec(p || '');
  if (!m || !OSIS2USFM[m[1]]) return null;
  return { book: OSIS2USFM[m[1]], ch: +m[2], v: +m[3], endCh: +m[4], endV: +m[5] };
}

// Front/back matter: keep Calvin's own book introductions, skip translators' and editors' material.
const KEEP_FRONT = /^(the )?argument\.?$|^calvin['’]s preface|^the author['’]s preface|^the preface of john calvin|^introduction( to \w+)?$|^preface$/i;
const SKIP_TITLE = /translation of|translations|^indexes$|index of|words and phrases|facsimile|title page|addenda|dissertations|notes and comments|list of|ancient (versions|codexes)|analysis of|appendix|sun-dial|translator|dedicat|to the reader|epigram|editor|printer|^calvin['’]s prayer$|^commentary on [^"]*\d+-\d+/i;

function* thmlTokens(xml) {
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g;
  let m;
  while ((m = re.exec(xml))) yield m[0];
}

function convertCalvinVolume(xml, vol, state) {
  const bodyStart = xml.indexOf('<ThML.body>');
  const body = bodyStart >= 0 ? xml.slice(bodyStart) : xml;
  const divStack = []; // {level, skip, keepIntro, kind}
  let skipDepth = 0; // >0 while inside skipped div (count of skipped divs open)
  let introTarget = false; // collecting a kept front-matter div into pendingIntro
  let pendingIntro = []; // blocks for the next book's intro
  let pending = []; // blocks to prepend to the next entry (translation tables, section headings)
  let cur = null; // current entry {book, ch, v, blocks, unit}
  let unit = null; // current Scripture division {refs:[{book,ch,v,endCh,endV}], books:Set}
  let inNote = 0, inTable = 0, cellIndex = 0, inCaption = false;
  let para = null; // {kind, text}
  let pClass = '';
  let greekDepth = 0; const spanStack = [];

  const target = () => (introTarget ? pendingIntro : cur ? cur.blocks : pending);
  const flushPara = () => {
    if (!para) return;
    const txt = para.text;
    if (para.kind === 'drop') { para = null; return; }
    if (para.kind === 'v') { for (const line of txt.split('\n')) pushBlock(target(), 'v', line); }
    else pushBlock(target(), para.kind, txt.replace(/\n/g, ' '));
    para = null;
  };
  const startPara = (cls) => {
    flushPara();
    let kind = 'p';
    if (/^TableCaption/.test(cls)) kind = 'h';
    else if (/^(BOOK-CHAP|bref|bbook)/.test(cls)) kind = 'drop';
    else if (/^(HDG|3rdLevel|heading)/.test(cls)) kind = introTarget ? 'h' : 'drop';
    else if (/^(SCRIPTURE|Center|QUOTE)/.test(cls)) kind = 'q';
    else if (/^Poetry/.test(cls)) kind = 'v';
    else if (inTable) kind = 'q';
    para = { kind, text: '' };
  };
  const addText = (t) => {
    if (inNote || skipDepth) return;
    if (greekDepth && /[A-Za-z]/.test(t)) t = betaToGreek(t);
    if (inTable && cellIndex > 1) return; // Latin column of translation tables
    if (!para) { if (!t.trim()) return; para = { kind: inTable ? 'q' : 'p', text: '' }; }
    para.text += t;
  };
  const startEntry = (ref) => {
    flushPara();
    const book = ref.book;
    if (pendingIntro.length) {
      const ib = INTRO_BOOK[vol] || book;
      const bi = state.intro.get(ib) || [];
      bi.push(...pendingIntro);
      state.intro.set(ib, bi);
      pendingIntro = [];
    }
    const key = `${book} ${ref.ch}:${ref.v}`;
    let e = state.entries.get(key);
    if (!e) { e = { book, ch: ref.ch, v: ref.v, blocks: [], units: [] }; state.entries.set(key, e); }
    if (ref.endCh === ref.ch && ref.endV > ref.v) e.endVerse = Math.max(e.endVerse || 0, ref.endV);
    if (unit) { e.units.push(unit); unit.covered.add(book); (unit.starts ||= []).push([book, ref.ch, ref.v]); }
    e.blocks.push(...pending);
    pending = [];
    cur = e;
  };

  for (const tok of thmlTokens(body)) {
    if (tok[0] !== '<') { addText(decodeEntities(tok)); continue; }
    if (tok.startsWith('<!')) continue;
    const m = /^<(\/?)([A-Za-z][A-Za-z0-9.]*)\b([^>]*?)(\/?)>$/s.exec(tok);
    if (!m) continue;
    const [, close, name, attrs, selfClose] = m;
    const attr = (k) => { const r = new RegExp(`\\b${k}="([^"]*)"`).exec(attrs); return r ? decodeEntities(r[1]) : undefined; };

    const dm = /^div(\d)$/.exec(name);
    if (dm) {
      if (close) {
        const d = divStack.pop();
        flushPara();
        if (d?.skip) skipDepth--;
        if (d?.keepIntro) introTarget = false;
        continue;
      }
      flushPara();
      const title = (attr('title') || '').trim();
      const type = (attr('type') || '').toLowerCase();
      const d = { level: +dm[1], skip: false, keepIntro: false };
      if (skipDepth) d.skip = true;
      else if (KEEP_FRONT.test(title)) { d.keepIntro = true; introTarget = true; cur = null; pushBlock(pendingIntro, 'h', title.replace(/\.$/, '')); }
      else if (SKIP_TITLE.test(title) || type === 'back' || (type === 'front')) d.skip = true;
      else if (type === 'scripture') {
        cur = null; pending = [];
        const refs = title.split(/;\s*/).map((r) => parseHumanRef(r.trim())).filter(Boolean);
        unit = { title, refs, covered: new Set() };
        state.units.push(unit);
      } else if (type === 'section' && title && !/^commentary$/i.test(title)) {
        cur = null; pushBlock(pending, 'h', title);
      } else if (type === 'prayer') {
        flushPara(); if (cur) pushBlock(cur.blocks, 'h', 'Prayer');
      } else if (type === 'chapter' || type === 'psalm' || type === 'book' || type === 'lecture') {
        if (type !== 'lecture') { cur = null; pending = []; }
      }
      if (d.skip) skipDepth++;
      divStack.push(d);
      continue;
    }
    if (skipDepth) continue;
    switch (name) {
      case 'note': if (!selfClose) inNote += close ? -1 : 1; if (inNote < 0) inNote = 0; break;
      case 'scripCom': {
        if (inNote) break;
        const ref = parseParsed(attr('parsed'));
        if (!ref) { state.badRefs.push(`${vol}: ${attr('parsed')} ${attr('passage')}`); break; }
        startEntry(ref);
        break;
      }
      case 'p': case 'h1': case 'h2': case 'h3': case 'h4': case 'li':
        if (inNote) break;
        if (close) { flushPara(); break; }
        pClass = attr('class') || '';
        if (name !== 'p' && name !== 'li') pClass = 'HDG';
        startPara(pClass);
        if (selfClose) flushPara();
        break;
      case 'br': if (!inNote) addText('\n'); break;
      case 'span':
        if (selfClose) break;
        if (close) { if (spanStack.pop()) greekDepth--; }
        else { const el = attr('lang') === 'el' || attr('class') === 'Greek'; spanStack.push(el); if (el) greekDepth++; }
        break;
      case 'table': if (close) { inTable--; flushPara(); } else inTable++; break;
      case 'tr': if (!close) cellIndex = 0; flushPara(); break;
      case 'td': if (!close) cellIndex++; flushPara(); break;
      case 'div': flushPara(); break; // <div class="Commentary"> wrappers
      default: break; // i, b, span, scripRef, a, sup, name, cite … → inner text only
    }
  }
  flushPara();
  if (pendingIntro.length) state.orphanIntro.push(...pendingIntro);
}

// Harmony volumes: the Argument/Preface belongs to the first book of the harmony.
const INTRO_BOOK = { calcom03: 'EXO', calcom31: 'MAT' };

/** Convert the ASCII "beta code" Greek found in a few CCEL spans (ejmporeu>etai → ἐμπορεύεται). */
const BETA_LET = { a: 'α', b: 'β', g: 'γ', d: 'δ', e: 'ε', z: 'ζ', h: 'η', q: 'θ', i: 'ι', k: 'κ', l: 'λ', m: 'μ', n: 'ν', x: 'ξ', o: 'ο', p: 'π', r: 'ρ', s: 'σ', v: 'ς', t: 'τ', u: 'υ', f: 'φ', c: 'χ', y: 'ψ', w: 'ω' };
const BETA_MARK = { j: '\u0313', J: '\u0314', '>': '\u0301', '<': '\u0300', '~': '\u0342', '=': '\u0342', '|': '\u0345', ']': '\u0313\u0301', '[': '\u0313\u0300', '{': '\u0314\u0301', '}': '\u0313\u0300', '%': '\u0314\u0300', '$': '\u0314\u0342' };
function betaToGreek(t) {
  let out = '', pre = '';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i], lo = ch.toLowerCase();
    if (BETA_LET[lo]) {
      let g = ch === lo ? BETA_LET[lo] : BETA_LET[lo].toUpperCase();
      if (g === 'ς' && /[A-Za-z]/.test(t[i + 1] || '')) g = 'σ';
      out += g + pre; pre = '';
    } else if (BETA_MARK[ch] && /[A-Za-z]/.test(t[i - 1] || '') ) out += BETA_MARK[ch];
    else if (BETA_MARK[ch] && /[A-Za-z]/.test(t[i + 1] || '')) pre += BETA_MARK[ch];
    else out += ch;
  }
  return out.normalize('NFC');
}

function parseHumanRef(s) {
  // "Matthew 3:13-17", "Luke 3:23-38", "1 Timothy 1:1-4", "Psalm 23:1-4", "Genesis 1:1"
  const m = /^((?:[123]\s*)?[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\.?\s+(\d+)(?::(\d+))?(?:\s*[-–]\s*(?:(\d+):)?(\d+))?$/.exec(s);
  if (!m) return null;
  const names = {
    genesis: 'GEN', exodus: 'EXO', leviticus: 'LEV', numbers: 'NUM', deuteronomy: 'DEU', joshua: 'JOS',
    psalm: 'PSA', psalms: 'PSA', isaiah: 'ISA', jeremiah: 'JER', lamentations: 'LAM', ezekiel: 'EZK',
    daniel: 'DAN', hosea: 'HOS', joel: 'JOL', amos: 'AMO', obadiah: 'OBA', jonah: 'JON', micah: 'MIC',
    nahum: 'NAM', habakkuk: 'HAB', zephaniah: 'ZEP', haggai: 'HAG', zechariah: 'ZEC', malachi: 'MAL',
    matthew: 'MAT', mark: 'MRK', luke: 'LUK', john: 'JHN', acts: 'ACT', romans: 'ROM',
    '1corinthians': '1CO', '2corinthians': '2CO', galatians: 'GAL', ephesians: 'EPH', philippians: 'PHP',
    colossians: 'COL', '1thessalonians': '1TH', '2thessalonians': '2TH', '1timothy': '1TI', '2timothy': '2TI',
    titus: 'TIT', philemon: 'PHM', hebrews: 'HEB', james: 'JAS', '1peter': '1PE', '2peter': '2PE',
    '1john': '1JN', jude: 'JUD',
  };
  const book = names[m[1].toLowerCase().replace(/\s+/g, '')];
  if (!book) return null;
  const ch = +m[2], v = m[3] ? +m[3] : 0;
  const endCh = m[4] ? +m[4] : ch, endV = m[5] ? +m[5] : v;
  return { book, ch, v, endCh, endV };
}

function buildCalvin(raw, outRoot) {
  const dir = path.join(raw, 'ccel');
  const state = { entries: new Map(), intro: new Map(), units: [], badRefs: [], orphanIntro: [] };
  for (let i = 1; i <= 45; i++) {
    const nn = String(i).padStart(2, '0');
    const f = download(`${CCEL_CALVIN}/calcom${nn}.xml`, path.join(dir, `calcom${nn}.xml`));
    convertCalvinVolume(fs.readFileSync(f, 'utf8'), `calcom${nn}`, state);
  }
  // Harmony cross-references: a passage unit titled "Matthew 3:13-17;Mark 1:9-11;Luke 3:21-23" is
  // expounded once (keyed to one Gospel); add a short pointer entry in the other Gospels.
  const stubs = [];
  for (const u of state.units) {
    if (u.refs.length < 2 || !u.covered.size) continue;
    const main = u.refs.find((r) => u.covered.has(r.book));
    if (!main) continue;
    for (const r of u.refs) {
      if (!r.v) continue;
      if (u.covered.has(r.book)) {
        // the passage is covered, but its first verses may only be expounded under another Gospel
        const inRange = u.starts.filter(([b, c, v]) => b === r.book && c === r.ch && v >= r.v && v <= r.endV).map((x) => x[2]);
        const other = u.refs.find((x) => x.book !== r.book && u.covered.has(x.book));
        if (!other || !inRange.length || Math.min(...inRange) === r.v) continue;
        stubs.push({ r: { ...r, endCh: r.ch, endV: Math.min(...inRange) - 1 }, main: other, title: u.title });
        continue;
      }
      stubs.push({ r, main, title: u.title });
    }
  }
  const byBook = new Map();
  for (const e of state.entries.values()) {
    if (!kjv[e.book]) continue;
    if (!byBook.has(e.book)) byBook.set(e.book, new Map());
    const chs = byBook.get(e.book);
    if (!chs.has(e.ch)) chs.set(e.ch, { entries: new Map() });
    chs.get(e.ch).entries.set(e.v, e);
  }
  let stubCount = 0;
  for (const { r, main } of stubs) {
    const chs = byBook.get(r.book) || new Map();
    byBook.set(r.book, chs);
    if (!chs.has(r.ch)) chs.set(r.ch, { entries: new Map() });
    const c = chs.get(r.ch);
    if (c.entries.has(r.v)) continue;
    const name = BOOK_NAME[main.book] || main.book;
    const range = main.endV && (main.endCh !== main.ch || main.endV !== main.v) ? `${main.ch}:${main.v}–${main.endCh !== main.ch ? main.endCh + ':' : ''}${main.endV}` : `${main.ch}:${main.v}`;
    c.entries.set(r.v, {
      stub: true, endVerse: r.endCh === r.ch ? r.endV : kjv[r.book][r.ch - 1],
      blocks: [`Calvin expounds this passage together with ${name} ${range} in his Harmony of the Evangelists; see his comments there.`],
    });
    stubCount++;
  }
  // cap an entry's range at the end of the passage unit it was found in
  const capOf = (e) => {
    for (const u of e.units || []) for (const r of u.refs) if (r.book === e.book && r.ch === e.ch && r.endCh === r.ch && r.v <= e.v && r.endV >= e.v) return r.endV;
    return null;
  };
  const out = new Map();
  for (const [b, chs] of byBook) {
    for (const c of chs.values()) for (const e of c.entries.values()) e.title = e.title || null;
    const intro = trimHeadings(state.intro.get(b) || []);
    out.set(b, { intro: intro.some((x) => typeof x === 'string') ? intro : [], entries: finalizeBook(b, chs, { capOf }) });
  }
  if (state.badRefs.length) console.log(`calvin: ${state.badRefs.length} unparsed scripCom refs, e.g. ${state.badRefs.slice(0, 5).join('; ')}`);
  const outside = [...state.entries.values()].filter((e) => !kjv[e.book] || !kjv[e.book][e.ch - 1] || e.v > kjv[e.book][e.ch - 1]);
  if (outside.length) console.log(`calvin: ${outside.length} entries outside KJV versification: ${outside.slice(0, 10).map((e) => `${e.book} ${e.ch}:${e.v}`).join(', ')}`);
  console.log(`calvin: ${stubCount} Harmony cross-reference entries added; orphan intro blocks: ${state.orphanIntro.length}`);
  // drop entries outside KJV before writing (reported above)
  for (const [b, d] of out) d.entries = d.entries.filter((e) => kjv[b][e.chapter - 1] && e.verse <= kjv[b][e.chapter - 1]);
  return validateAndWrite(path.join(outRoot, 'calvin'), 'calvin', CALVIN_META, out);
}

// ---------------------------------------------------------------------------------------------
// metadata

const MHC_META = {
  id: 'mhc',
  title: 'Commentary on the Whole Bible',
  shortTitle: 'Matthew Henry',
  author: 'Matthew Henry',
  year: 1706,
  description:
    'Matthew Henry’s complete devotional and practical exposition of the whole Bible (1706–1721), passage by passage; Romans to Revelation were completed from his notes by fellow ministers after his death.',
  source: 'https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=MHC',
  license: 'public-domain',
};
const MHCC_META = {
  id: 'mhcc',
  title: 'Concise Commentary on the Whole Bible',
  shortTitle: 'Henry (Concise)',
  author: 'Matthew Henry',
  year: 1706,
  description: 'An abridgement of Matthew Henry’s Commentary on the Whole Bible.',
  source: 'https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=MHCC',
  license: 'public-domain',
};
const CALVIN_META = {
  id: 'calvin',
  title: 'Commentaries',
  shortTitle: 'Calvin',
  author: 'John Calvin',
  year: 1540,
  description:
    'John Calvin’s commentaries (1540–1565) in the 19th-century Calvin Translation Society English edition, including his Harmony of the Law (Exodus–Deuteronomy) and Harmony of the Evangelists.',
  source: 'https://www.ccel.org/ccel/calvin/commentaries.i.html',
  license: 'public-domain',
};

// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// SWORD ThML (Gill, Larry Pierce edition)

const OLB_HEB = { a: 'א', b: 'ב', g: 'ג', d: 'ד', h: 'ה', w: 'ו', z: 'ז', x: 'ח', j: 'ט', y: 'י', k: 'כ', K: 'ך', l: 'ל', m: 'מ', M: 'ם', n: 'נ', N: 'ן', o: 'ס', s: 'ס', e: 'ע', p: 'פ', P: 'ף', u: 'צ', U: 'ץ', q: 'ק', r: 'ר', v: 'ש', t: 'ת', '-': '־' };
/** Online Bible Hebrew font text is stored in visual (left-to-right) order: reverse, then map. */
function olbHebrew(t) {
  return [...t].reverse().map((c) => OLB_HEB[c] ?? c).join('');
}

const GILL_META = {
  id: 'gill',
  title: 'Exposition of the Entire Bible',
  shortTitle: 'John Gill',
  author: 'John Gill',
  year: 1746,
  description:
    'The Baptist pastor John Gill’s verse-by-verse exposition of the Old and New Testaments (1746–1763), rich in Hebrew and rabbinic learning.',
  source: 'http://ftp.xiphos.org/pub/xiphos/ (SWORD module "Gill", ed. Larry Pierce)',
  license: 'public-domain',
};

const CP437_HI = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒ';
function removeEditorNotes(t) {
  let removed = 0;
  for (let guard = 0; guard < 50; guard++) {
    const m = /Editor(?:'s note)?\.?\s*\)/.exec(t);
    if (!m) break;
    let depth = 0, i = m.index + m[0].length - 1;
    for (; i >= 0; i--) {
      if (t[i] === ')') depth++;
      else if (t[i] === '(' && --depth === 0) break;
    }
    if (i < 0) { t = t.slice(0, m.index) + t.slice(m.index + m[0].length); continue; }
    t = t.slice(0, i) + t.slice(m.index + m[0].length);
    removed++;
  }
  removeEditorNotes.count = (removeEditorNotes.count || 0) + removed;
  return t;
}

function buildGill(raw, outRoot) {
  const dir = ensureSwordModule(raw, XIPHOS, 'Gill');
  const mod = new SwordCommentary(dir, 'Gill');
  console.log(`gill: Gill ${mod.conf.Version} ${mod.driver} ${mod.sourceType}`);
  const books = new Map();
  const getBook = (b) => { if (!books.has(b)) books.set(b, { intro: [], chapters: new Map() }); return books.get(b); };
  const getEntry = (b, ch, v) => {
    const bk = getBook(b);
    if (!bk.chapters.has(ch)) bk.chapters.set(ch, { entries: new Map() });
    const c = bk.chapters.get(ch);
    if (!c.entries.has(v)) c.entries.set(v, { blocks: [], title: null });
    return c.entries.get(v);
  };
  let skipped = 0, misKeyed = 0;
  for (const e of mod.entries()) {
    if (!e.book || !e.text) continue;
    const pm = /^(\d+):(\d+)\s*/.exec(e.text);
    // chapter/book slots of this module repeat other verses' text ("1:1 …"): keep only slots whose
    // own reference prefix matches
    if (e.kind !== 'verse' || (pm && (+pm[1] !== e.chapter || +pm[2] !== e.verse))) { skipped++; continue; }
    // every entry of this module carries one stray trailing byte; editor (Pierce) notes are modern
    // additions "( … Editor.)" and are removed
    const text = removeEditorNotes((pm ? e.text.slice(pm[0].length) : e.text).slice(0, -1))
      .replace(/[\x80-\x9f]/g, (c) => CP437_HI[c.charCodeAt(0) - 0x80] || '')
      .replace(/&e\./g, '&c.');
    const nVerses = kjv[e.book][e.chapter - 1];
    let target = { zone: 'body', v: e.verse };
    let entry = null;
    const seenNotes = new Set();
    let buf = '', bold = null, font = null, fontBuf = '', inNote = false;
    const dest = () => {
      if (target.zone === 'book') return getBook(e.book).intro;
      entry = getEntry(e.book, e.chapter, target.zone === 'intro' ? 0 : target.v);
      if (target.endVerse) entry.endVerse = target.endVerse;
      return entry.blocks;
    };
    const flush = () => {
      if (buf.trim()) {
        if (target.zone !== 'body' && /^\s*Ver(?:se)?s?\.\s*\d/.test(buf)) target = { zone: 'body', v: e.verse };
        pushBlock(dest(), 'p', buf);
      }
      buf = '';
    };
    const addText = (t) => {
      // footnotes: "{a}" inline marker (dropped); a second "{a}" starts the note text itself (dropped
      // up to the next marker or paragraph end)
      const parts = t.split(/(\{[a-z]\d?\})/);
      for (const part of parts) {
        const m = /^\{([a-z]\d?)\}$/.exec(part);
        if (m) {
          if (seenNotes.has(m[1])) inNote = true; else { seenNotes.add(m[1]); inNote = false; }
          continue;
        }
        if (!inNote) buf += part;
      }
    };
    const toks = text.match(/<[^>]*>|[^<]+/g) || [];
    for (const tok of toks) {
      if (tok[0] !== '<') {
        const t = decodeEntities(tok.replace(/&c;/g, '&c.')).replace(/``/g, '“').replace(/''/g, '”');
        if (font !== null) fontBuf += t;
        else if (bold !== null) bold += t;
        else addText(t);
        continue;
      }
      const m = /^<(\/?)([A-Za-z]+)\b([^>]*?)(\/?)>$/.exec(tok);
      if (!m) continue;
      const [, close, name, attrs] = m;
      if (name === 'p') { flush(); inNote = false; continue; }
      if (name === 'font') {
        if (!close) { font = (/name="([^"]*)"/.exec(attrs) || [])[1] || ''; fontBuf = ''; }
        else {
          const conv = font === 'hebrew' ? olbHebrew(fontBuf) : font === 'greek' ? betaToGreek(fontBuf) : fontBuf;
          font = null;
          if (bold !== null) bold += conv; else addText(conv);
        }
        continue;
      }
      if (name === 'b') {
        if (!close) { if (bold === null) bold = ''; continue; }
        if (bold === null) continue;
        const b = bold; bold = null;
        const intro = /^\s*INTRODUCTION TO\s+(.*?)\s*$/.exec(b);
        if (intro && !inNote) {
          flush();
          const rest = intro[1];
          const cm = /^(.*?\D)\s*(\d+)\s*(.*)$/.exec(rest);
          if (cm && !/^\d?;?\s*$/.test(cm[1]) || (cm && /\d/.test(rest.replace(/^\d;?\s*/, '')))) {
            target = { zone: 'intro' };
            const sup = cm[3].replace(/^[\s"“]+|[\s"”.]+$/g, '');
            if (sup) pushBlock(dest(), 'q', sup.endsWith('.') ? sup : sup + '.');
          } else target = { zone: 'book' };
          continue;
        }
        const lemma = cleanText(b);
        if (lemma.endsWith(']') && !inNote) {
          if (target.zone !== 'body' && /^\s*Ver(?:se)?s?\.\s*\d/.test(buf)) target = { zone: 'body', v: e.verse };
          flush(); pushBlock(dest(), 'h', lemma.replace(/\]$/, '').replace(/\[|\]/g, '')); continue; }
        addText(b);
        continue;
      }
      // scripRef, i, … keep inner text
    }
    // "Ver. 5." / "Ver. 5-7." markers begin a verse comment
    flush();
    void nVerses;
  }
  // second pass: split blocks on "Ver. N." paragraph markers
  for (const [b, bk] of books) {
    for (const [ch, chap] of bk.chapters) {
      for (const [v, ent] of [...chap.entries]) {
        if (v === 0) continue;
        const out = new Map();
        let key = v, cur = { blocks: [], title: null };
        out.set(key, cur);
        for (const blk of ent.blocks) {
          const vm = typeof blk === 'string' && /^Ver(?:se)?s?\.\s*(\d+)(?:\s*(?:-|–|,|&|and)\s*(\d+))*\.?\s*(.*)$/.exec(blk);
          if (vm) {
            const n = +vm[1];
            const last = [...blk.matchAll(/(\d+)/g)].map((x) => +x[1]).filter((x) => x <= kjv[b][ch - 1]);
            if (n >= 1 && n <= kjv[b][ch - 1]) {
              if (n !== key || cur.blocks.length) {
                if (n !== key) misKeyed += n !== v ? 1 : 0;
                key = n; cur = out.get(n) || { blocks: [], title: null }; out.set(n, cur);
              }
              const end = Math.max(...last.filter((x) => x <= n + 40));
              if (end > n && /^Ver(?:se)?s?\.\s*\d+\s*-/.test(blk)) cur.endVerse = end;
            }
            if (vm[3]) cur.blocks.push(vm[3]);
            continue;
          }
          cur.blocks.push(blk);
        }
        chap.entries.delete(v);
        for (const [k, c] of out) {
          if (!c.blocks.length) continue;
          const prev = chap.entries.get(k);
          if (prev) prev.blocks.push(...c.blocks); else chap.entries.set(k, c);
        }
      }
    }
  }
  console.log(`gill: skipped ${skipped} duplicate/heading slots; ${misKeyed} comments re-keyed by their "Ver." marker; removed ${removeEditorNotes.count || 0} editor notes`);
  const missing = BOOK_IDS.filter((b) => !books.has(b));
  if (missing.length) console.log(`gill: module has no text for ${missing.join(', ')}`);
  const out = new Map();
  for (const [b, bk] of books) {
    const intro = trimHeadings(bk.intro);
    out.set(b, { intro, entries: finalizeBook(b, bk.chapters) });
  }
  return validateAndWrite(path.join(outRoot, 'gill'), 'gill', GILL_META, out);
}

// ---------------------------------------------------------------------------------------------

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
  const raw = path.resolve(opt('--raw', process.env.COMMENTARY_RAW_DIR || path.join(os.tmpdir(), 'raw-commentaries')));
  const outRoot = path.resolve(opt('--out', path.join(ROOT, 'content', 'commentaries')));
  const allowGill = args.includes('--allow-pierce-gill');
  const which = args.filter((a) => !a.startsWith('--'));
  if (!which.length) { console.error('usage: build-commentaries.mjs <mhc|mhcc|calvin|gill ...> [--raw DIR] [--out DIR]'); process.exit(1); }
  for (const w of which) {
    if (w === 'mhc') buildSwordOsis('mhc', 'MHC', MHC_META, raw, outRoot);
    else if (w === 'mhcc') buildSwordOsis('mhcc', 'MHCC', MHCC_META, raw, outRoot);
    else if (w === 'calvin') buildCalvin(raw, outRoot);
    else if (w === 'gill') {
      if (!allowGill) { console.error('gill: refusing without --allow-pierce-gill (see header note on the Pierce edition)'); process.exitCode = 1; continue; }
      buildGill(raw, outRoot);
    } else console.error(`unknown commentary ${w}`);
  }
}
