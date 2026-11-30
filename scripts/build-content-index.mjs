#!/usr/bin/env node
/**
 * Scans content/ and regenerates:
 *   content/registry.ts            – lazy loaders for every Bible, plan, devotional, book and hymn audio file
 *   content/library/catalog.json   – lightweight library card data (so the app doesn't load whole books to list them)
 *   content/daily-verses.json      – daily verse list with KJV text (from content/daily-verses.txt)
 *   supabase/functions/_shared/daily-verses.json – same list for the server-side daily verse job
 *
 * Run with:  npm run content:index
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const C = path.join(root, 'content');
const exists = (p) => fs.existsSync(p);
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const ls = (p) => (exists(p) ? fs.readdirSync(p).sort() : []);
const q = (s) => JSON.stringify(s);
const warn = [];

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
  if (!exists(path.join(dir, 'meta.json'))) continue;
  const months = ls(dir).filter((f) => /^\d\d\.json$/.test(f)).map((f) => Number(f.slice(0, 2)));
  devotionals.push({ id, months });
}

// ---- Library --------------------------------------------------------------
const catalog = [];
for (const f of ls(path.join(C, 'library')).filter((f) => f.endsWith('.json') && f !== 'catalog.json')) {
  try {
    const b = readJSON(path.join(C, 'library', f));
    const id = f.replace('.json', '');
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

// ---- Commentaries -----------------------------------------------------------
const commentaries = [];
for (const id of ls(path.join(C, 'commentaries'))) {
  const dir = path.join(C, 'commentaries', id);
  if (!exists(path.join(dir, 'meta.json'))) continue;
  const meta = readJSON(path.join(dir, 'meta.json'));
  const books = ls(dir).filter((f) => f.endsWith('.cmt')).map((f) => f.replace('.cmt', ''));
  let bytes = 0;
  for (const b of books) bytes += fs.statSync(path.join(dir, `${b}.cmt`)).size;
  commentaries.push({ id, meta: { ...meta, id, books }, books, mb: (bytes / 1e6).toFixed(1) });
}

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
ts += `};\n\nexport const libraryCatalog: any[] = require('./library/catalog.json');\n\nexport const libraryBooks: Record<string, Loader> = {\n`;
for (const b of catalog) ts += `  ${q(b.id)}: ${imp(`./library/${b.id}.json`)},\n`;
ts += `};\n\nexport const hymnal: any = ${hasHymnal ? `require('./hymnal/hymnal.json')` : 'null'};\n\nexport const hymnAudio: Record<string, any> = {\n`;
for (const a of audio) ts += `  ${q(a)}: require(${q(`./hymnal/audio/${a}`)}),\n`;
ts += `};\n\nexport const dailyVerses: any[] = ${hasDaily ? `require('./daily-verses.json')` : '[]'};\n`;
ts += `\nexport const devotionalsByVerse: Loader | null = ${devotionals.length ? `() => import('./devotionals/by-verse.json')` : 'null'};\n`;
ts += `\n// Commentary books are data files (assets), read on demand — see src/lib/commentaries.ts.\n`;
ts += `export const commentarySources: Record<string, { meta: any; books: Record<string, number> }> = {\n`;
for (const c of commentaries) {
  ts += `  ${q(c.id)}: {\n    meta: ${JSON.stringify(c.meta)},\n    books: {\n`;
  for (const b of c.books) ts += `      ${q(b)}: require(${q(`./commentaries/${c.id}/${b}.cmt`)}),\n`;
  ts += `    },\n  },\n`;
}
ts += `};\n`;
fs.writeFileSync(path.join(C, 'registry.ts'), ts);

console.log(`bibles: ${bibles.map((b) => `${b.id}(${b.books.length} books)`).join(', ') || 'none'}`);
console.log(`plans: ${plans.map((p) => p.id).join(', ') || 'none'}`);
console.log(`devotionals: ${devotionals.map((d) => `${d.id}(${d.months.length} months)`).join(', ') || 'none'}`);
console.log(`library: ${catalog.length} books`);
console.log(`hymnal: ${hasHymnal ? 'yes' : 'no'}, audio files: ${audio.length}`);
console.log(`commentaries: ${commentaries.map((c) => `${c.id}(${c.books.length} books, ${c.mb} MB)`).join(', ') || 'none'}`);
console.log(`devotional verse index: ${Object.values(byVerse).reduce((n, l) => n + l.length, 0)} readings`);
if (warn.length) console.warn('\nWarnings:\n  ' + warn.join('\n  '));
