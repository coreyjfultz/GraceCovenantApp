#!/usr/bin/env node
/**
 * Minimal reader for CrossWire SWORD commentary modules (no npm dependencies).
 *
 * Supports the drivers used by the public-domain commentary modules we convert:
 *   zCom / zCom4   compressed commentary (ot|nt .bzs block index, .bzv verse index, .bzz zlib blocks;
 *                  the "b" is "c" for BlockType=CHAPTER and "v" for BlockType=VERSE modules)
 *   RawCom / RawCom4  uncompressed commentary (ot|nt .vss verse index, ot|nt data file)
 * with KJV versification only (the verse layout is derived from content/bible/kjv/books/*.json,
 * which has exactly the SWORD KJV chapter/verse counts: 23,145 OT + 7,957 NT verses).
 *
 * SWORD index layout per testament (KJV): slot 0 = module heading, slot 1 = testament heading,
 * then for each book: book-intro slot, then for each chapter: chapter-intro slot (verse 0)
 * followed by one slot per verse.
 *
 *   .bzs  12 bytes per block:  uint32 offset, uint32 compressedSize, uint32 uncompressedSize
 *   .bzv  zCom: 10 bytes (uint32 block, uint32 offsetInBlock, uint16 size)
 *         zCom4: 12 bytes (uint32 block, uint32 offsetInBlock, uint32 size)
 *   .vss  RawCom: 6 bytes (uint32 offset, uint16 size); RawCom4: 8 bytes (uint32, uint32)
 *
 * A "linked" verse (SWORD's verse linking) is an index entry identical to the previous
 * slot's entry; it is reported with `linkedTo` set to the first key of the run.
 *
 * Module files are untrusted data: they are only parsed, never executed.
 *
 * Usage (CLI, for spot checks):
 *   node scripts/content/sword-reader.mjs <moduleRoot> <MODNAME> "JHN 3:16" ["GEN 1:0" ...]
 *     moduleRoot is the directory containing mods.d/ and modules/ (an unzipped rawzip package).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..');

export const BOOK_IDS = (
  'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA ' +
  'JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO ' +
  '2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'
).split(' ');

let kjvCache = null;
/** [{id, testament, verses:[count per chapter]}] from the app's KJV files. */
export function kjvLayout() {
  if (kjvCache) return kjvCache;
  kjvCache = BOOK_IDS.map((id, i) => {
    const j = JSON.parse(fs.readFileSync(path.join(REPO, 'content/bible/kjv/books', `${id}.json`), 'utf8'));
    return { id, testament: i < 39 ? 'ot' : 'nt', verses: j.chapters.map((c) => c.length) };
  });
  return kjvCache;
}

/** Parse a SWORD .conf file into {key: value | [values]}. */
export function parseConf(file) {
  const out = {};
  let last = null;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (last && /\\$/.test(out[last])) { out[last] = out[last].replace(/\\$/, '\n') + raw; continue; }
    const m = /^\[(.+)\]\s*$/.exec(raw);
    if (m) { out.__name = m[1]; continue; }
    const kv = /^([A-Za-z0-9_.]+)\s*=\s*(.*)$/.exec(raw);
    if (!kv) continue;
    const [, k, v] = kv;
    if (k in out) out[k] = [].concat(out[k], v); else out[k] = v;
    last = k;
  }
  return out;
}

function findConf(root, modName) {
  const dir = path.join(root, 'mods.d');
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.conf')) continue;
    const c = parseConf(path.join(dir, f));
    if ((c.__name || '').toLowerCase() === modName.toLowerCase()) return c;
  }
  throw new Error(`No conf for ${modName} in ${dir}`);
}

/** Build the slot table for one testament: [{book, chapter, verse}] (book null for headings). */
function slotTable(testament) {
  const slots = [{ book: null, chapter: 0, verse: 0, kind: 'module' }, { book: null, chapter: 0, verse: 0, kind: 'testament' }];
  for (const b of kjvLayout()) {
    if (b.testament !== testament) continue;
    slots.push({ book: b.id, chapter: 0, verse: 0, kind: 'book' });
    b.verses.forEach((n, ci) => {
      slots.push({ book: b.id, chapter: ci + 1, verse: 0, kind: 'chapter' });
      for (let v = 1; v <= n; v++) slots.push({ book: b.id, chapter: ci + 1, verse: v, kind: 'verse' });
    });
  }
  return slots;
}

export class SwordCommentary {
  constructor(root, modName) {
    this.root = root;
    this.conf = findConf(root, modName);
    const c = this.conf;
    this.driver = c.ModDrv;
    const vsys = c.Versification || 'KJV';
    if (vsys !== 'KJV') throw new Error(`${modName}: versification ${vsys} not supported (KJV only)`);
    this.dir = path.join(root, c.DataPath.replace(/^\.\//, ''));
    this.encoding = (c.Encoding || 'Latin-1').toUpperCase() === 'UTF-8' ? 'utf8' : 'latin1';
    this.sourceType = c.SourceType || 'Plaintext';
    this.blockCache = new Map();
    this.bt = { BOOK: 'b', CHAPTER: 'c', VERSE: 'v' }[(c.BlockType || 'CHAPTER').toUpperCase()] || 'b';
  }

  /** Iterate every slot of the module: yields {testament, book, chapter, verse, kind, text, linkedTo}. */
  *entries() {
    for (const t of ['ot', 'nt']) yield* this.#testament(t);
  }

  *#testament(t) {
    const slots = slotTable(t);
    const d = this.driver;
    let idx, rec;
    if (d === 'zCom' || d === 'zCom4') {
      const vf = path.join(this.dir, `${t}.${this.bt}zv`);
      if (!fs.existsSync(vf)) return;
      idx = fs.readFileSync(vf);
      rec = d === 'zCom' ? 10 : 12;
    } else if (d === 'RawCom' || d === 'RawCom4') {
      const vf = path.join(this.dir, `${t}.vss`);
      if (!fs.existsSync(vf)) return;
      idx = fs.readFileSync(vf);
      rec = d === 'RawCom' ? 6 : 8;
    } else throw new Error(`Unsupported driver ${d}`);
    const n = idx.length / rec;
    if (n !== slots.length) throw new Error(`${t}: index has ${n} entries, KJV layout expects ${slots.length}`);
    let prevKey = null, prevSig = null, runStart = null;
    for (let i = 0; i < n; i++) {
      const o = i * rec;
      let sig, text = '';
      if (d.startsWith('zCom')) {
        const block = idx.readUInt32LE(o), off = idx.readUInt32LE(o + 4);
        const size = d === 'zCom' ? idx.readUInt16LE(o + 8) : idx.readUInt32LE(o + 8);
        sig = size ? `${block}:${off}:${size}` : null;
        if (size) text = this.#block(t, block).subarray(off, off + size).toString(this.encoding);
      } else {
        const off = idx.readUInt32LE(o);
        const size = d === 'RawCom' ? idx.readUInt16LE(o + 4) : idx.readUInt32LE(o + 4);
        sig = size ? `${off}:${size}` : null;
        if (size) text = this.#raw(t).subarray(off, off + size).toString(this.encoding);
      }
      const s = slots[i];
      let linkedTo = null;
      if (sig && sig === prevSig) linkedTo = runStart;
      else runStart = { book: s.book, chapter: s.chapter, verse: s.verse };
      prevSig = sig;
      prevKey = s;
      yield { testament: t, ...s, text: linkedTo ? '' : text.replace(/\0+$/, ''), linkedTo };
    }
  }

  #block(t, b) {
    const key = `${t}${b}`;
    if (this.blockCache.has(key)) return this.blockCache.get(key);
    if (!this.blockCache.has(`${t}bzs`)) {
      this.blockCache.set(`${t}bzs`, fs.readFileSync(path.join(this.dir, `${t}.${this.bt}zs`)));
      this.blockCache.set(`${t}bzz`, fs.readFileSync(path.join(this.dir, `${t}.${this.bt}zz`)));
    }
    const bzs = this.blockCache.get(`${t}bzs`), bzz = this.blockCache.get(`${t}bzz`);
    const off = bzs.readUInt32LE(b * 12), size = bzs.readUInt32LE(b * 12 + 4), ucsize = bzs.readUInt32LE(b * 12 + 8);
    const ct = (this.conf.CompressType || 'ZIP').toUpperCase();
    if (ct !== 'ZIP') throw new Error(`CompressType ${ct} not supported`);
    const buf = zlib.inflateSync(bzz.subarray(off, off + size));
    if (buf.length < ucsize) throw new Error(`block ${t}${b}: got ${buf.length} bytes, expected ${ucsize}`);
    // keep only the current block per testament to bound memory (blocks are read in order)
    for (const k of [...this.blockCache.keys()]) if (k.startsWith(t) && !k.endsWith('bzs') && !k.endsWith('bzz')) this.blockCache.delete(k);
    this.blockCache.set(key, buf);
    return buf;
  }

  #raw(t) {
    const key = `${t}raw`;
    if (!this.blockCache.has(key)) this.blockCache.set(key, fs.readFileSync(path.join(this.dir, t)));
    return this.blockCache.get(key);
  }
}

// CLI spot check
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root, mod, ...refs] = process.argv.slice(2);
  if (!root || !mod) { console.error('usage: sword-reader.mjs <moduleRoot> <MOD> "JHN 3:16" ...'); process.exit(1); }
  const m = new SwordCommentary(root, mod);
  const want = new Set(refs);
  let nonEmpty = 0, linked = 0;
  for (const e of m.entries()) {
    if (e.text) nonEmpty++;
    if (e.linkedTo) linked++;
    const k = e.book ? `${e.book} ${e.chapter}:${e.verse}` : e.kind;
    if (want.has(k) || (e.kind === 'book' && want.has(`${e.book} intro`))) {
      console.log(`=== ${k}${e.linkedTo ? ` (linked to ${e.linkedTo.book} ${e.linkedTo.chapter}:${e.linkedTo.verse})` : ''}`);
      console.log(e.text.slice(0, 1500));
    }
  }
  console.log(`non-empty: ${nonEmpty}, linked: ${linked}`);
}
