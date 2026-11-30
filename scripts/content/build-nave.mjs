#!/usr/bin/env node
/**
 * Build content/topical/nave.dat (+ meta.json): Nave's Topical Bible (Orville J. Nave, 1896).
 * Format: { "topics": { "<TOPIC>": { "subs": [ { "label", "refs": ["JHN.15.4-7", "1JN.2.28", "NUM.17"] } ], "see": ["<TOPIC>"] } } }
 * (minified JSON; see src/lib/topical.ts and scripts/build-content-index.mjs, which reads it).
 *
 * Source (public domain):
 *   CrossWire SWORD module "Nave" v3.0 (zLD lexicon/dictionary driver, TEI markup; text from CCEL,
 *   https://ccel.org/ccel/n/nave/bible.xml), DistributionLicense=Public Domain
 *     https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/Nave.zip
 *
 * scripts/content/sword-reader.mjs only reads commentary drivers, so the zLD reader lives here:
 *   dict.idx  8 bytes per key: uint32 offset, uint32 size into dict.dat
 *   dict.dat  "<KEY>\r\n" + uint32 block + uint32 entry-in-block + "\r\n"
 *   dict.zdx  8 bytes per block: uint32 offset, uint32 size into dict.zdt (zlib)
 *   block     uint32 count, count × (uint32 offset, uint32 size), then the entry texts
 *
 * Conversion: every "<lb/>" line of an entry becomes a sub (label = the text before its first
 * Scripture reference); the items of a following <list> become subs labelled "<line> — <item>".
 * "See …" lines and every cross-topic link (<ref target="Nave:…">) go to `see`. Lines with no
 * references are dropped (they are notes such as "Also called …"). OSIS references are converted
 * to the app's key form and checked against content/bible/kjv: ranges across chapters are split per
 * chapter, a range end past the end of a KJV chapter is clamped, anything else invalid (or in the
 * Apocrypha) is dropped and counted.
 *
 * Usage: node scripts/content/build-nave.mjs [RAW_DIR]
 *   RAW_DIR (default <tmpdir>/raw-nave) caches the downloaded module (untrusted data: parsed only).
 *   Requires curl and unzip.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOOK_IDS, kjvLayout, parseConf } from './sword-reader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'content', 'topical');
const URL = 'https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/Nave.zip';
const RAW = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'raw-nave'));

// ---- fetch ----------------------------------------------------------------------------
fs.mkdirSync(RAW, { recursive: true });
const zip = path.join(RAW, 'Nave.zip');
if (!fs.existsSync(zip)) execFileSync('curl', ['-sSfL', '--retry', '3', '-o', zip, URL], { stdio: 'inherit' });
const modRoot = path.join(RAW, 'Nave');
if (!fs.existsSync(path.join(modRoot, 'mods.d'))) {
  fs.mkdirSync(modRoot, { recursive: true });
  execFileSync('unzip', ['-o', '-q', zip, '-d', modRoot]);
}
const conf = parseConf(path.join(modRoot, 'mods.d', 'nave.conf'));
if (conf.ModDrv !== 'zLD') throw new Error(`unexpected driver ${conf.ModDrv}`);
if (!/public domain/i.test(conf.DistributionLicense || '')) throw new Error('Nave module is not marked public domain');

// ---- zLD reader -----------------------------------------------------------------------
function* readZLD(base) {
  const idx = fs.readFileSync(base + '.idx'), dat = fs.readFileSync(base + '.dat');
  const zdx = fs.readFileSync(base + '.zdx'), zdt = fs.readFileSync(base + '.zdt');
  const cache = new Map();
  const block = (b) => {
    if (!cache.has(b)) {
      cache.clear();
      const o = zdx.readUInt32LE(b * 8), s = zdx.readUInt32LE(b * 8 + 4);
      cache.set(b, zlib.inflateSync(zdt.subarray(o, o + s)));
    }
    return cache.get(b);
  };
  for (let i = 0; i < idx.length / 8; i++) {
    const o = idx.readUInt32LE(i * 8), s = idx.readUInt32LE(i * 8 + 4);
    const rec = dat.subarray(o, o + s);
    const k = rec.indexOf(13);
    const key = rec.subarray(0, k).toString('utf8');
    const b = rec.readUInt32LE(k + 2), e = rec.readUInt32LE(k + 6);
    const buf = block(b);
    const eo = buf.readUInt32LE(4 + e * 8), es = buf.readUInt32LE(8 + e * 8);
    yield { key, text: buf.subarray(eo, eo + es).toString('utf8').replace(/\0+$/, '') };
  }
}

// ---- references -----------------------------------------------------------------------
const OSIS = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ');
const OSIS2USFM = Object.fromEntries(OSIS.map((o, i) => [o, BOOK_IDS[i]]));
const VERSES = Object.fromEntries(kjvLayout().map((b) => [b.id, b.verses]));
const stats = { osisRefs: 0, keys: 0, dropped: 0, apocrypha: 0, clamped: 0, split: 0, droppedList: [] };

function parsePoint(s) {
  const m = /^([1-3]?[A-Za-z]+)\.(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  return { osis: m[1], book: OSIS2USFM[m[1]], c: +m[2], v: m[3] ? +m[3] : null };
}

/** OSIS ref ("Exod.6.16-Exod.6.20", "Num.17", "Ps.34.1-Ps.35.3") → app keys, or null if invalid. */
function convertRef(osisRef) {
  const [a, b] = osisRef.split('-');
  const p = parsePoint(a), q = b ? parsePoint(b) : p;
  if (!p || !q) return null;
  if (!p.book || !q.book) { if (p.osis && !p.book) stats.apocrypha++; return null; }
  if (p.book !== q.book) return null;
  const vs = VERSES[p.book];
  if (p.c < 1 || p.c > vs.length || q.c < p.c || q.c > vs.length) return null;
  const n = (c) => vs[c - 1];
  if (p.v == null) {
    // whole chapter(s)
    const out = [];
    for (let c = p.c; c <= q.c; c++) out.push(`${p.book}.${c}`);
    return out;
  }
  if (p.v < 1 || p.v > n(p.c)) return null;
  let qv = q.v == null ? n(q.c) : q.v;
  if (q.c === p.c) {
    if (qv < p.v) return null;
    if (qv > n(p.c)) { stats.clamped++; qv = n(p.c); }
    return [qv === p.v ? `${p.book}.${p.c}.${p.v}` : `${p.book}.${p.c}.${p.v}-${qv}`];
  }
  stats.split++;
  if (qv > n(q.c)) { stats.clamped++; qv = n(q.c); }
  const out = [p.v === 1 ? `${p.book}.${p.c}` : `${p.book}.${p.c}.${p.v}-${n(p.c)}`];
  for (let c = p.c + 1; c < q.c; c++) out.push(`${p.book}.${c}`);
  out.push(qv === n(q.c) ? `${p.book}.${q.c}` : qv === 1 ? `${p.book}.${q.c}.1` : `${p.book}.${q.c}.1-${qv}`);
  return out;
}

// ---- text -----------------------------------------------------------------------------
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': '’' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENT[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'from', 'into', 'upon']);
function titleCase(s) {
  return s.toLowerCase().split(/(\s+|-)/).map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join('');
}
function cleanLabel(s) {
  let t = decode(s.replace(/<[^>]+>/g, ''))
    .replace(/→/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s,;:(–—-]+$/, '')
    .replace(/^[\s,;:]+/, '')
    .trim();
  // ALL-CAPS headings (Nave's main divisions) → title case, keeping a "1. " number
  const m = /^(\d+\.\s*)?(.*)$/.exec(t);
  if (m[2] && /[A-Z]{2}/.test(m[2]) && !/[a-z]/.test(m[2])) t = (m[1] ? m[1].trim() + ' ' : '') + titleCase(m[2]);
  return t.replace(/\(\s*$/, '').trim();
}

function parseLine(raw) {
  const see = [...raw.matchAll(/<ref target="Nave:([^"]+)"/g)].map((m) => decode(m[1]).trim());
  const refs = [];
  for (const m of raw.matchAll(/<ref osisRef="([^"]+)"/g)) {
    stats.osisRefs++;
    const k = convertRef(m[1]);
    if (!k) { stats.dropped++; if (stats.droppedList.length < 60) stats.droppedList.push(m[1]); continue; }
    refs.push(...k);
  }
  const first = raw.indexOf('<ref osisRef');
  const head = first >= 0 ? raw.slice(0, first) : raw;
  const label = cleanLabel(head.replace(/<ref target="[^"]*">([^<]*)<\/ref>/g, '$1'));
  return { label, refs: [...new Set(refs)], see };
}

const isSeeLine = (label) => /^(\d+\.\s*)?((also )?see( also)?|compare)\b[\s,:]*/i.test(label);

// ---- convert --------------------------------------------------------------------------
const topics = {};
let notesDropped = 0, entries = 0;
for (const { key, text } of readZLD(path.join(modRoot, conf.DataPath.replace(/^\.\//, '')))) {
  entries++;
  const name = decode(key).trim();
  const def = text.replace(/^[\s\S]*?<def>/, '').replace(/<\/def>[\s\S]*$/, '');
  const subs = [], see = [];
  // tokens: lines (<lb/>) and list items
  let parent = '';
  const parts = def.split(/(<lb\/>|<list>|<\/list>|<item>|<\/item>)/);
  let inList = false, cur = null;
  const flush = () => {
    if (cur == null) return;
    const s = parseLine(cur.raw);
    see.push(...s.see);
    if (!cur.item) parent = isSeeLine(s.label) ? '' : s.label;
    if (s.refs.length) {
      let label = s.label;
      if (cur.item && cur.parent) label = label ? `${cur.parent} — ${label}` : cur.parent;
      if (!(isSeeLine(label) && !s.refs.length)) subs.push({ label, refs: s.refs });
    } else if (!isSeeLine(s.label) && s.label && !s.see.length && !(cur.hasList)) notesDropped++;
    cur = null;
  };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === '<lb/>') { flush(); cur = { raw: '', item: false }; }
    else if (p === '<list>') { if (cur) cur.hasList = true; flush(); inList = true; }
    else if (p === '</list>') { flush(); inList = false; }
    else if (p === '<item>') { flush(); cur = { raw: '', item: true, parent }; }
    else if (p === '</item>') flush();
    else if (cur) cur.raw += p;
    else if (p.trim()) cur = { raw: p, item: inList, parent };
  }
  flush();
  const t = { subs };
  const seeU = [...new Set(see)].filter((s) => s !== name);
  if (seeU.length) t.see = seeU;
  if (!subs.length && !seeU.length) continue;
  topics[name] = t;
}

// resolve "see" targets against topic keys
const keys = new Set(Object.keys(topics));
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const byNorm = new Map([...keys].map((k) => [norm(k), k]));
// "WICKED (PEOPLE)" is linked as "WICKED"; keep the first (alphabetical) key for each bare form
const byBare = new Map();
for (const k of [...keys].sort()) { const b = norm(k.replace(/\s*\(.*\)\s*$/, '')); if (!byBare.has(b)) byBare.set(b, k); }
const byHead = new Map(); // "ABSTINENCE" → "ABSTINENCE, TOTAL" when unique
for (const k of keys) { const h = norm(k.split(/[,(]| AT | OF /)[0]); byHead.set(h, byHead.has(h) ? null : k); }
function resolveSee(s) {
  if (keys.has(s)) return s;
  const n = norm(s);
  const forms = [n, n.replace(/ES$/, ''), n.replace(/S$/, ''), n + 'S', n + 'ES', n.replace(/GEMENT/, 'GMENT'),
    norm(s.split(',')[0])];
  for (const f of forms) if (f && byNorm.has(f)) return byNorm.get(f);
  for (const f of forms) if (f && byBare.has(f)) return byBare.get(f);
  for (const f of forms.slice(0, 3)) if (f && byHead.get(f)) return byHead.get(f);
  // "AFFLICTION" → "AFFLICTIONS AND ADVERSITIES": a unique key whose leading words match
  for (const f of [n, n + 'S']) {
    const c = [...keys].filter((k) => { const w = k.split(/[ ,]+/); return w.some((_, i) => i > 0 && norm(w.slice(0, i).join(' ')) === f); });
    if (c.length === 1) return c[0];
  }
  return null;
}
let seeDropped = 0;
const seeMissing = [];
for (const [name, t] of Object.entries(topics)) {
  if (!t.see) continue;
  t.see = [...new Set(t.see.map((s) => resolveSee(s) ?? (seeDropped++, seeMissing.push(s), null)).filter((s) => s && s !== name))];
  if (!t.see.length) delete t.see;
}
// topics left with neither refs nor links
for (const [k, t] of Object.entries(topics)) if (!t.subs.length && !t.see) delete topics[k];

let refCount = 0, subCount = 0;
for (const t of Object.values(topics)) for (const s of t.subs) { subCount++; refCount += s.refs.length; }

fs.mkdirSync(OUT, { recursive: true });
const json = JSON.stringify({ topics });
fs.writeFileSync(path.join(OUT, 'nave.dat'), json);
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({
  id: 'nave',
  title: "Nave's Topical Bible",
  author: 'Orville J. Nave',
  year: 1896,
  description: "Orville J. Nave's arrangement of the Scriptures by subject, \"the result of fourteen years of delightful and untiring study of the Word of God\": some 5,300 topics, 22,000 subtopics and 78,000 references (KJV).",
  source: 'https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=Nave',
  sources: [URL, 'https://ccel.org/ccel/n/nave/bible.xml'],
  license: 'public-domain',
}, null, 2) + '\n');

console.log(`entries read: ${entries}; topics: ${Object.keys(topics).length}; subs: ${subCount}; refs: ${refCount}`);
console.log(`OSIS refs: ${stats.osisRefs}; dropped invalid: ${stats.dropped} (apocrypha ${stats.apocrypha}); clamped: ${stats.clamped}; cross-chapter split: ${stats.split}`);
console.log(`notes without refs dropped: ${notesDropped}; see-links unresolved: ${seeDropped} ${seeMissing.slice(0, 20).join(' | ')}`);
console.log(`dropped sample: ${stats.droppedList.join(' ')}`);
console.log(`nave.dat: ${(json.length / 1024 / 1024).toFixed(2)} MB`);
