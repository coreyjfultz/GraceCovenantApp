#!/usr/bin/env node
/**
 * Scans content/ and regenerates:
 *   content/registry.ts            – lazy loaders for every Bible, plan, devotional, book and hymn audio file
 *   content/library/catalog.json   – lightweight library card data (so the app doesn't load whole books to list them)
 *   content/daily-verses.json      – daily verse list with KJV text (from content/daily-verses.txt)
 *   supabase/functions/_shared/daily-verses.json – same list for the server-side daily verse job
 *   content/study/…  and content/study-sources.ts  – the Sermon Workshop's indexes (scripts/index-study.mjs):
 *                                    every mention of each verse in the library, and doctrines by verse
 *
 * Run with:  npm run content:index
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { buildStudyIndexes } from './index-study.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const C = path.join(root, 'content');
const exists = (p) => fs.existsSync(p);
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const ls = (p) => (exists(p) ? fs.readdirSync(p).sort() : []);
const q = (s) => JSON.stringify(s);
const warn = [];
// Leave out content still being prepared — library books by file name, commentaries and
// devotionals by id, one book of a commentary as "<id>/<BOOK>", the Topical Bible as "topical":
//   CONTENT_INDEX_EXCLUDE='^(perkins|ryle)-|^(gill|hawker|topical)$'
// content/.pending lists the same kind of patterns, one per line, for content still under review.
const pendingFile = path.join(C, '.pending');
const pending = exists(pendingFile)
  ? fs.readFileSync(pendingFile, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)
  : [];
const patterns = [...pending, ...(process.env.CONTENT_INDEX_EXCLUDE ? [process.env.CONTENT_INDEX_EXCLUDE] : [])];
const exclude = patterns.length ? new RegExp(patterns.map((p) => `(?:${p})`).join('|')) : null;
if (pending.length) console.log(`leaving out content under review (content/.pending): ${pending.join(', ')}`);

// ---- Bibles ---------------------------------------------------------------
const bibles = [];
for (const id of ls(path.join(C, 'bible'))) {
  const dir = path.join(C, 'bible', id);
  if (!exists(path.join(dir, 'meta.json'))) continue;
  const books = ls(path.join(dir, 'books')).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
  bibles.push({ id, books });
}

// ---- Plans ----------------------------------------------------------------
const plans = ls(path.join(C, 'plans')).filter((f) => f.endsWith('.json')).map((f) => {
  const p = readJSON(path.join(C, 'plans', f));
  return { id: p.id ?? f.replace('.json', ''), file: f, title: p.title, author: p.author, description: p.description };
});

// ---- Devotionals ----------------------------------------------------------
const devotionals = [];
for (const id of ls(path.join(C, 'devotionals'))) {
  const dir = path.join(C, 'devotionals', id);
  if (!exists(path.join(dir, 'meta.json')) || (exclude && exclude.test(id))) continue;
  const months = ls(dir).filter((f) => /^\d\d\.json$/.test(f)).map((f) => Number(f.slice(0, 2)));
  devotionals.push({ id, months });
}

// ---- Library --------------------------------------------------------------
const catalog = [];
for (const f of ls(path.join(C, 'library')).filter((f) => f.endsWith('.book') && !(exclude && exclude.test(f)))) {
  try {
    const b = readJSON(path.join(C, 'library', f));
    const id = f.replace('.book', '');
    if (b.id && b.id !== id) warn.push(`library/${f}: id "${b.id}" differs from filename; using "${id}"`);
    let words = 0;
    const chapters = (b.chapters ?? []).map((c) => {
      const w = (c.blocks ?? []).reduce((n, bl) => n + String(typeof bl === 'string' ? bl : bl.text).split(/\s+/).length, 0);
      words += w;
      return { title: c.title, words: w };
    });
    catalog.push({
      id, title: b.title, author: b.author, year: b.year ?? null, category: b.category ?? 'theology',
      description: b.description ?? '', source: b.source ?? '', chapters, words,
    });
  } catch (e) {
    warn.push(`library/${f}: ${e.message}`);
  }
}
catalog.sort((a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title));
fs.writeFileSync(path.join(C, 'library', 'catalog.json'), JSON.stringify(catalog));

// ---- Hymnal audio ---------------------------------------------------------
const audio = ls(path.join(C, 'hymnal', 'audio')).filter((f) => /\.(mp3|m4a|aac|wav|ogg)$/i.test(f));
const hasHymnal = exists(path.join(C, 'hymnal', 'hymnal.json'));

// ---- Daily verses ---------------------------------------------------------
const refsFile = path.join(C, 'daily-verses.txt');
if (exists(refsFile) && bibles.find((b) => b.id === 'kjv')) {
  const lines = fs.readFileSync(refsFile, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const cache = new Map();
  const book = (id) => {
    if (!cache.has(id)) cache.set(id, readJSON(path.join(C, 'bible', 'kjv', 'books', `${id}.json`)));
    return cache.get(id);
  };
  const out = [];
  for (const line of lines) {
    const [id, ref, label] = line.split('|').map((s) => s.trim());
    const m = ref.match(/^(\d+):(\d+)(?:-(\d+))?$/);
    if (!m) { warn.push(`daily-verses: bad ref "${line}"`); continue; }
    const [c, v1, v2] = [Number(m[1]), Number(m[2]), Number(m[3] ?? m[2])];
    try {
      const verses = book(id).chapters[c - 1].slice(v1 - 1, v2);
      if (verses.length !== v2 - v1 + 1 || verses.some((v) => !v)) throw new Error('verse out of range');
      out.push({ book: id, chapter: c, verse: v1, endVerse: v2 === v1 ? undefined : v2, reference: label, text: verses.join(' ') });
    } catch (e) {
      warn.push(`daily-verses: ${line}: ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(C, 'daily-verses.json'), JSON.stringify(out));
  const shared = path.join(root, 'supabase', 'functions', '_shared');
  fs.mkdirSync(shared, { recursive: true });
  fs.writeFileSync(path.join(shared, 'daily-verses.json'), JSON.stringify(out));
  console.log(`daily verses: ${out.length}`);
}
const hasDaily = exists(path.join(C, 'daily-verses.json'));

const isProof = (t) => /^\s*(scripture\s+)?proofs?\b|^\s*ref(erence)?s?:/i.test(t);

// ---- Confession & catechism proof texts, indexed by verse ----------------------------
// So the Bible's Study sheet can show "Cited in the 1689 Confession, chapter 1".
// Runs the app's own reference finder (src/lib/bible/refs.ts) — hence `tsx` in package.json.
let citations = 0;
try {
  const { findReferences } = await import('../src/lib/bible/refs.ts');
  const cited = {};
  for (const b of catalog.filter((x) => x.category === 'confession' || x.category === 'catechism')) {
    const book = readJSON(path.join(C, 'library', `${b.id}.book`));
    book.chapters.forEach((ch, ci) => {
      let heading = '';
      let statement = { i: 0, text: '' };
      ch.blocks.forEach((bl, bi) => {
        const text = typeof bl === 'string' ? bl : bl.text;
        if (typeof bl !== 'string' && bl.t === 'h') heading = text;
        const proof = isProof(text);
        if (!proof) statement = { i: bi, text };
        for (const r of findReferences(text)) {
          (cited[r.book] ??= []).push({
            c: r.chapter, v: r.verse ?? 0, e: r.endVerse, ec: r.endChapter,
            bk: b.id, ch: ci, bl: proof ? statement.i : bi,
            label: [b.title, ch.title, heading && heading !== ch.title ? heading : ''].filter(Boolean).join(' · '),
            q: (proof ? statement.text : text).replace(/\s+/g, ' ').slice(0, 220),
          });
          citations++;
        }
      });
    });
  }
  fs.writeFileSync(path.join(C, 'library', 'cited-by-verse.json'), JSON.stringify(cited));
} catch (e) {
  warn.push(`proof-text index skipped (${e.message}) — run with: npm run content:index`);
}
const hasCited = exists(path.join(C, 'library', 'cited-by-verse.json'));

// ---- Commentaries -----------------------------------------------------------
const commentaries = [];
for (const id of ls(path.join(C, 'commentaries'))) {
  const dir = path.join(C, 'commentaries', id);
  if (!exists(path.join(dir, 'meta.json')) || (exclude && exclude.test(id))) continue;
  const meta = readJSON(path.join(dir, 'meta.json'));
  // a single book of a commentary can be held back as "<id>/<BOOK>", e.g. "^ryle/MRK$"
  const books = ls(dir).filter((f) => f.endsWith('.cmt')).map((f) => f.replace('.cmt', '')).filter((b) => !(exclude && exclude.test(`${id}/${b}`)));
  let bytes = 0;
  for (const b of books) bytes += fs.statSync(path.join(dir, `${b}.cmt`)).size;
  commentaries.push({ id, meta: { ...meta, id, books }, books, mb: (bytes / 1e6).toFixed(1) });
}
// meta.json "order" (default 5) sets where a commentary is offered; then by id
commentaries.sort((a, b) => (a.meta.order ?? 5) - (b.meta.order ?? 5) || a.id.localeCompare(b.id));

// ---- Devotionals indexed by their Scripture text ---------------------------------
// So the Bible can offer "Spurgeon wrote on this verse — Morning, Jan 3".
const bookNames = {};
{
  const src = fs.readFileSync(path.join(root, 'src/lib/bible/books.ts'), 'utf8');
  for (const m of src.matchAll(/\['([1-3A-Z]{3})', '([^']+)', '([^']+)', \d+\]/g)) {
    bookNames[m[2].toLowerCase()] = m[1];
    bookNames[m[3].toLowerCase()] = m[1];
  }
  Object.assign(bookNames, { psalm: 'PSA', 'song of songs': 'SNG', canticles: 'SNG', revelations: 'REV' });
}
const byVerse = {};
let unparsed = 0;
for (const d of devotionals) {
  for (const month of d.months) {
    const file = readJSON(path.join(C, 'devotionals', d.id, `${String(month).padStart(2, '0')}.json`));
    for (const e of file.entries ?? []) {
      const m = String(e.reference ?? '').replace(/[–—]/g, '-').match(/^(.+?)\s+(\d+)(?::(\d+)(?:-(\d+))?)?/);
      const book = m && bookNames[m[1].toLowerCase().replace(/\.$/, '')];
      if (!book) {
        if (e.reference) unparsed++;
        continue;
      }
      (byVerse[book] ??= []).push({
        d: d.id, m: e.month, day: e.day, p: e.period, c: Number(m[2]), v: m[3] ? Number(m[3]) : 0, e: m[4] ? Number(m[4]) : undefined,
        s: String(e.scripture ?? '').slice(0, 160),
      });
    }
  }
}
if (devotionals.length) {
  fs.writeFileSync(path.join(C, 'devotionals', 'by-verse.json'), JSON.stringify(byVerse));
  if (unparsed) warn.push(`devotionals: ${unparsed} references could not be read for the verse index`);
}

// ---- Cross-references & Strong's ---------------------------------------------------
const xrefBooks = ls(path.join(C, 'crossrefs')).filter((f) => f.endsWith('.dat')).map((f) => f.replace('.dat', ''));
const strongsBooks = ls(path.join(C, 'strongs', 'kjv')).filter((f) => f.endsWith('.dat')).map((f) => f.replace('.dat', ''));
const strongsFile = (f) => (exists(path.join(C, 'strongs', f)) ? `require(${q(`./strongs/${f}`)})` : 'null');

// ---- Nave's Topical Bible: verse → topics index, one file per Bible book -------------------
let topicCount = 0;
const naveFile = path.join(C, 'topical', 'nave.dat');
const topicalOn = exists(naveFile) && !(exclude && exclude.test('topical'));
if (topicalOn) {
  const nave = readJSON(naveFile);
  const byBook = {};
  for (const [topic, t] of Object.entries(nave.topics ?? {})) {
    topicCount++;
    for (const sub of t.subs ?? []) {
      for (const r of sub.refs ?? []) {
        const m = String(r).match(/^([1-3A-Z]{3})\.(\d+)(?:\.(\d+)(?:-(\d+))?)?$/);
        if (!m) continue;
        const [, b, c, v1, v2] = m;
        const first = Number(v1 ?? 0);
        const last = Number(v2 ?? v1 ?? 0);
        const book = (byBook[b] ??= {});
        for (let v = first; v <= last; v++) {
          const k = `${c}:${v}`;
          const list = (book[k] ??= []);
          if (!list.includes(topic)) list.push(topic);
        }
      }
    }
  }
  const out = path.join(C, 'topical', 'by-book');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const [b, map] of Object.entries(byBook)) fs.writeFileSync(path.join(out, `${b}.dat`), JSON.stringify(map));
}
const topicalBooks = topicalOn ? ls(path.join(C, 'topical', 'by-book')).filter((f) => f.endsWith('.dat')).map((f) => f.replace('.dat', '')) : [];

// ---- Write registry ---------------------------------------------------------
// Large files are loaded on demand with import(), so the web app only downloads
// the book a person opens. Small metadata is embedded directly.
const imp = (p) => `() => import(${q(p)})`;
let ts = `// AUTO-GENERATED by scripts/build-content-index.mjs — do not edit by hand.\n// Run \`npm run content:index\` after adding or removing content files.\n/* eslint-disable */\n\ntype Loader = () => Promise<any>;\n\n`;
ts += `export const bibleSources: Record<string, { meta: any; books: Record<string, Loader> }> = {\n`;
for (const b of bibles) {
  const meta = readJSON(path.join(C, 'bible', b.id, 'meta.json'));
  delete meta.books;
  ts += `  ${q(b.id)}: {\n    meta: ${JSON.stringify(meta)},\n    books: {\n`;
  for (const bk of b.books) ts += `      ${q(bk)}: ${imp(`./bible/${b.id}/books/${bk}.json`)},\n`;
  ts += `    },\n  },\n`;
}
ts += `};\n\nexport const planSources: Record<string, { title: string; author?: string; description?: string; load: Loader }> = {\n`;
for (const p of plans) ts += `  ${q(p.id)}: { title: ${q(p.title)}, author: ${q(p.author ?? '')}, description: ${q(p.description ?? '')}, load: ${imp(`./plans/${p.file}`)} },\n`;
ts += `};\n\nexport const devotionalSources: Record<string, { meta: any; months: Record<number, Loader> }> = {\n`;
for (const d of devotionals) {
  const meta = readJSON(path.join(C, 'devotionals', d.id, 'meta.json'));
  ts += `  ${q(d.id)}: {\n    meta: ${JSON.stringify(meta)},\n    months: {\n`;
  for (const m of d.months) ts += `      ${m}: ${imp(`./devotionals/${d.id}/${String(m).padStart(2, '0')}.json`)},\n`;
  ts += `    },\n  },\n`;
}
// Built-in vs downloaded content: books listed in content/bundled.txt (by id or "category:x")
// are packed into the app; every other book, and every commentary, is published to the church's
// web host (npm run content:publish) and downloaded the first time it is opened. Remote files
// carry a content hash in their name, so an updated book is fetched afresh.
const bundledFile = path.join(C, 'bundled.txt');
// CONTENT_BUNDLE=all builds everything into the app, for a version that works fully offline
// (a much larger app; see docs/ANDROID_APK.md).
const bundleAll = process.env.CONTENT_BUNDLE === 'all';
if (bundleAll) console.log('CONTENT_BUNDLE=all: building every book, commentary and study index into the app');
const bundledRules = !bundleAll && exists(bundledFile) ? fs.readFileSync(bundledFile, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean) : null;
const isBundled = (b) => !bundledRules || bundledRules.some((r) => (r.startsWith('category:') ? b.category === r.slice(9) : b.id === r));
const remoteOf = (rel) => {
  const buf = fs.readFileSync(path.join(C, rel));
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
  return { path: rel.replace(/(\.[a-z]+)$/, `.${hash}$1`), bytes: buf.length };
};
const remoteFiles = [];
const sourceExpr = (rel, bundled) => {
  if (bundled) return `require(${q(`./${rel}`)})`;
  const r = remoteOf(rel);
  remoteFiles.push({ from: rel, to: r.path });
  return JSON.stringify(r);
};
ts += `};\n\nexport const libraryCatalog: any[] = require('./library/catalog.json');\n\n`;
ts += `// A built-in data file (asset module), or one downloaded on first use — see src/lib/remote.ts.\n`;
ts += `export type RemoteFile = { path: string; bytes: number };\nexport type ContentSource = number | RemoteFile;\n\n`;
ts += `export const libraryBooks: Record<string, ContentSource> = {\n`;
for (const b of catalog) ts += `  ${q(b.id)}: ${sourceExpr(`library/${b.id}.book`, isBundled(b))},\n`;
ts += `};\n\nexport const hymnal: any = ${hasHymnal ? `require('./hymnal/hymnal.json')` : 'null'};\n\nexport const hymnAudio: Record<string, any> = {\n`;
for (const a of audio) ts += `  ${q(a)}: require(${q(`./hymnal/audio/${a}`)}),\n`;
ts += `};\n\nexport const dailyVerses: any[] = ${hasDaily ? `require('./daily-verses.json')` : '[]'};\n`;
ts += `\nexport const citedByVerse: Loader | null = ${hasCited ? `() => import('./library/cited-by-verse.json')` : 'null'};\n`;
ts += `\nexport const devotionalsByVerse: Loader | null = ${devotionals.length ? `() => import('./devotionals/by-verse.json')` : 'null'};\n`;
ts += `\n// Cross-references (Treasury of Scripture Knowledge), one data file per Bible book.\n`;
ts += `export const crossrefSources: Record<string, number> = {\n${xrefBooks.map((b) => `  ${q(b)}: require(${q(`./crossrefs/${b}.dat`)}),\n`).join('')}};\n`;
ts += `\n// Strong's: KJV tagged with Strong's numbers, the dictionaries, and the concordance index.\n`;
ts += `export const strongsKJV: Record<string, number> = {\n${strongsBooks.map((b) => `  ${q(b)}: require(${q(`./strongs/kjv/${b}.dat`)}),\n`).join('')}};\n`;
ts += `export const strongsLexicon: { H: number | null; G: number | null } = { H: ${strongsFile('hebrew.dat')}, G: ${strongsFile('greek.dat')} };\n`;
ts += `export const strongsIndex: { H: number | null; G: number | null } = { H: ${strongsFile('index/H.dat')}, G: ${strongsFile('index/G.dat')} };\n`;
ts += `\n// Nave's Topical Bible: the whole index, and verse → topic lookups per Bible book.\n`;
ts += `export const topicalSource: number | null = ${topicalOn ? `require('./topical/nave.dat')` : 'null'};\n`;
ts += `export const topicsByBook: Record<string, number> = {\n${topicalBooks.map((b) => `  ${q(b)}: require(${q(`./topical/by-book/${b}.dat`)}),\n`).join('')}};\n`;
ts += `\n// Commentary books are data files (assets), read on demand — see src/lib/commentaries.ts.\n`;
ts += `export const commentarySources: Record<string, { meta: any; books: Record<string, ContentSource> }> = {\n`;
for (const c of commentaries) {
  ts += `  ${q(c.id)}: {\n    meta: ${JSON.stringify(c.meta)},\n    books: {\n`;
  for (const b of c.books) ts += `      ${q(b)}: ${sourceExpr(`commentaries/${c.id}/${b}.cmt`, !bundledRules)},\n`;
  ts += `    },\n  },\n`;
}
ts += `};\n`;

// ---- Sermon Workshop: mentions of every verse, and doctrines ------------------------------
// The files are large (one per Bible chapter), so they are downloaded when a pastor opens a
// passage, and their list lives in its own module, loaded only by the Workshop.
let study = null;
const studyRel = (p) => path.relative(C, p).split(path.sep).join('/');
if (exists(path.join(C, 'doctrines.json'))) {
  try {
    const { findReferences } = await import('../src/lib/bible/refs.ts');
    console.log('indexing every Scripture mention for the Sermon Workshop (a minute or two)…');
    study = buildStudyIndexes({ C, catalog, commentaries, devotionals, findReferences, isProof });
    const dir = path.join(C, 'study');
    const entries = (keys, file) => keys.map((k) => `  ${q(k)}: ${sourceExpr(studyRel(path.join(dir, file(k))), !bundledRules)},\n`).join('');
    let st = `// AUTO-GENERATED by scripts/build-content-index.mjs — do not edit by hand.\n/* eslint-disable */\nimport type { ContentSource } from './registry';\n\n`;
    st += `export const doctrineData: any = require('./doctrines.json');\n\n`;
    st += `// Every paragraph that cites a verse, one file per Bible chapter ("ROM.8").\n`;
    st += `export const mentionSources: Record<string, ContentSource> = {\n${entries(study.files.mentions, (k) => `mentions/${k.replace('.', '/')}.dat`)}};\n\n`;
    st += `// Doctrines tied to each verse, one file per Bible book.\n`;
    st += `export const verseDoctrineSources: Record<string, ContentSource> = {\n${entries(study.files.byVerse, (k) => `doctrines-by-verse/${k}.dat`)}};\n\n`;
    st += `// For each verse and doctrine tied to it, the paragraphs behind the tie, one file per Bible chapter ("ROM.8").\n`;
    st += `export const doctrinePlaceSources: Record<string, ContentSource> = {\n${entries(study.files.places, (k) => `doctrine-places/${k.replace('.', '/')}.dat`)}};\n\n`;
    st += `// For each doctrine: where the library treats and discusses it.\n`;
    st += `export const doctrineSources: Record<string, ContentSource> = {\n${entries(study.files.doctrines, (k) => `doctrines/${k}.dat`)}};\n`;
    fs.writeFileSync(path.join(C, 'study-sources.ts'), st);
    // The sermon-assist function asks Claude to name doctrines from this same list.
    const { doctrines } = readJSON(path.join(C, 'doctrines.json'));
    fs.writeFileSync(
      path.join(root, 'supabase', 'functions', '_shared', 'doctrines.json'),
      JSON.stringify(doctrines.map((d) => ({ id: d.id, name: d.name })), null, 1) + '\n',
    );
  } catch (e) {
    warn.push(`Sermon Workshop indexes skipped (${e.message}) — run with: npm run content:index`);
  }
}
ts += `\n// The Sermon Workshop's indexes (content/study-sources.ts), loaded only when it is opened.\n`;
ts += `export const studySources: Loader | null = ${exists(path.join(C, 'study-sources.ts')) ? `() => import('./study-sources')` : 'null'};\n`;
fs.writeFileSync(path.join(C, 'registry.ts'), ts);
// The list of files to publish to the web host (npm run content:publish).
fs.writeFileSync(path.join(C, 'remote-files.json'), JSON.stringify(remoteFiles, null, 1) + '\n');

console.log(`bibles: ${bibles.map((b) => `${b.id}(${b.books.length} books)`).join(', ') || 'none'}`);
console.log(`plans: ${plans.map((p) => p.id).join(', ') || 'none'}`);
console.log(`devotionals: ${devotionals.map((d) => `${d.id}(${d.months.length} months)`).join(', ') || 'none'}`);
console.log(`library: ${catalog.length} books (${catalog.filter(isBundled).length} built in, ${catalog.length - catalog.filter(isBundled).length} downloaded on demand)`);
console.log(`files to publish for download: ${remoteFiles.length} (${(remoteFiles.reduce((n, f) => n + fs.statSync(path.join(C, f.from)).size, 0) / 1e6).toFixed(0)} MB) — npm run content:publish`);
console.log(`hymnal: ${hasHymnal ? 'yes' : 'no'}, audio files: ${audio.length}`);
console.log(`commentaries: ${commentaries.map((c) => `${c.id}(${c.books.length} books, ${c.mb} MB)`).join(', ') || 'none'}`);
console.log(`cross-references: ${xrefBooks.length} books; Strong's tagged KJV: ${strongsBooks.length} books, lexicons: ${['hebrew.dat', 'greek.dat'].filter((f) => exists(path.join(C, 'strongs', f))).length}/2`);
console.log(`topical bible: ${topicCount} topics`);
console.log(`confession & catechism proof texts: ${citations}`);
console.log(`devotional verse index: ${Object.values(byVerse).reduce((n, l) => n + l.length, 0)} readings`);
if (study) console.log(`sermon workshop: ${study.mentions} Scripture mentions in ${study.files.mentions.length} chapters (${study.dropped} misread references left out); doctrines tied to ${study.verseDoctrines} verses`);
if (warn.length) console.warn('\nWarnings:\n  ' + warn.join('\n  '));
