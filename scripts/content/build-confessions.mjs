#!/usr/bin/env node
/**
 * build-confessions.mjs — build the two Baptist standards that are not on CCEL:
 *
 *   • content/library/london-baptist-confession-1689.book
 *       from https://www.the1689confession.com (one page per chapter, proofs per paragraph)
 *   • content/library/keachs-catechism.book
 *       from https://www.reformedreader.org/ccc/keachcat.htm
 *
 *   node scripts/content/build-confessions.mjs [rawDir]
 *
 * Pages are cached in rawDir (downloaded with curl when missing). Shows how to hand-build
 * a library file from a web page when a source has no ThML download.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXml, textOf, clean, decodeEntities } from './ccel-to-library.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const RAW = resolve(process.argv[2] || join(ROOT, '.cache', 'web'));
mkdirSync(RAW, { recursive: true });

function fetchCached(url, name) {
  const file = join(RAW, name);
  if (!existsSync(file)) {
    console.log(`Downloading ${url}`);
    execFileSync('curl', ['-sSfL', '-o', file, url], { stdio: 'inherit' });
  }
  return readFileSync(file, 'utf8');
}
function write(book) {
  const path = join(ROOT, 'content', 'library', `${book.id}.book`);
  writeFileSync(path, JSON.stringify(book) + '\n');
  console.log(`Wrote ${path} — ${book.chapters.length} chapters, ${(Buffer.byteLength(JSON.stringify(book)) / 1024).toFixed(0)} KB`);
}

// ─────────────── 1689 London Baptist Confession ───────────────
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).split('').map((d) => SUP[d] || d).join('');

/** Elements in document order (h2, h3, p), with nested ones flattened. */
function flatten(node, acc = []) {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (['h1', 'h2', 'h3', 'p'].includes(c.name)) acc.push(c);
    else if (!['script', 'style', 'noscript', 'svg', 'nav', 'header', 'footer'].includes(c.name)) flatten(c, acc);
  }
  return acc;
}
/** Text with <sup>n</sup> turned into superscript digits, <br> into "\n". */
function richText(node) {
  if (typeof node === 'string') return node;
  if (node.name === 'sup') return sup(textOf(node).trim());
  if (node.name === 'br') return '\n';
  if (['script', 'style'].includes(node.name)) return '';
  return node.children.map(richText).join('');
}
const tidy = (s) => clean(s.replace(/\n/g, ' ')).replace(/\s+([¹²³⁴⁵⁶⁷⁸⁹⁰])/g, '$1');

function lbcfChapter(html, n) {
  const title = clean(decodeEntities(html.match(/<title>([^<]*)<\/title>/)[1].split(/&mdash;|—/)[0]));
  const a = html.indexOf('<article');
  const b = html.indexOf('Back to Chapter Index', a);
  const doc = parseXml(html.slice(a, b));
  const blocks = [];
  let para = null; // current paragraph number
  for (const el of flatten(doc)) {
    const raw = richText(el);
    const t = tidy(raw);
    if (!t || t === '—') continue;
    if (el.name === 'h1') continue; // "Chapter N"
    if (el.name === 'h2') { const m = t.match(/^Paragraph (\d+)/i); if (m) para = Number(m[1]); continue; }
    if (el.name === 'h3') { blocks.push({ t: 'h', text: t.replace(/^—\s*/, '').replace(/^(.)(.*)$/, (m, f, r) => f + r.toLowerCase()).replace(/\b(old|new) testament\b/i, (m) => m.replace(/\b\w/g, (c) => c.toUpperCase())) }); continue; }
    // proof-text paragraph: starts with a superscript marker
    if (/^[¹²³⁴⁵⁶⁷⁸⁹⁰]/.test(t)) {
      const items = clean(raw.replace(/\n/g, ' ')).split(/\s+(?=[¹²³⁴⁵⁶⁷⁸⁹⁰]+\s)/).map((x) => x.trim()).filter(Boolean);
      blocks.push(`Scripture proofs: ${items.join(' · ')}`);
      continue;
    }
    // list of Bible books (lines separated by <br>)
    if ((raw.match(/\n/g) || []).length >= 4 && !/[¹²³⁴⁵⁶⁷⁸⁹⁰]/.test(t)) {
      blocks.push(raw.split('\n').map(tidy).filter(Boolean).join(', '));
      continue;
    }
    if (para !== null) { blocks.push(`${para}. ${t}`); para = null; } else blocks.push(t);
  }
  return { title: `Chapter ${n}: ${title}`, blocks };
}

function buildLbcf() {
  const base = 'https://www.the1689confession.com';
  const intro = fetchCached(`${base}/introduction`, 'lbcf-introduction.html');
  const ia = intro.indexOf('<article');
  const introDoc = parseXml(intro.slice(ia, intro.indexOf('Back to Chapter Index', ia)));
  const introBlocks = flatten(introDoc).map((e) => tidy(richText(e))).filter((t) => t && t !== '—' && !/^(Introduction|Brian Malcolm)$/i.test(t))
    .map((t) => t.replace(/^To the Judicial and Impartial Reader/, 'To the Judicious and Impartial Reader'));
  if (introBlocks[0] && /^To the Judicious/.test(introBlocks[0])) introBlocks[0] = { t: 'h', text: introBlocks[0].replace(/[,.]$/, '') };
  const chapters = [{ title: 'To the Judicious and Impartial Reader', blocks: introBlocks }];
  for (let n = 1; n <= 32; n++) chapters.push(lbcfChapter(fetchCached(`${base}/chapter-${n}`, `lbcf-chapter-${n}.html`), n));
  write({
    id: 'london-baptist-confession-1689',
    title: 'The Second London Baptist Confession of Faith (1689)',
    author: 'Particular Baptist Churches of England and Wales',
    year: 1689,
    category: 'confession',
    description: 'The confession of the Particular Baptists, first issued in 1677 and adopted by their general assembly in 1689 — the Westminster Confession revised on the church, the covenants and baptism. In modern spelling, with the original preface and Scripture proofs.',
    source: `${base}/`,
    license: 'public-domain',
    chapters,
  });
}

// ─────────────── Keach's Catechism ───────────────
function buildKeach() {
  const url = 'https://www.reformedreader.org/ccc/keachcat.htm';
  const html = fetchCached(url, 'keachcat.htm');
  const body = html.slice(html.indexOf('Q. 1.'), html.indexOf('<!--webbot', html.indexOf('Q. 118')));
  const text = clean(textOf(parseXml(body)));
  const qs = [...text.matchAll(/Q\.\s*(\d+)\.\s*(.*?\?)\s*A\.\s*(.*?)(?=\s*Q\.\s*\d+\.|$)/g)];
  const items = qs.map(([, n, q, a]) => {
    const m = a.match(/^(.*?)\s*\(([^()]*\d[^()]*)\)\s*$/); // trailing "(Rom. 1:18-20; …)"
    const blocks = [{ t: 'h', text: `Q. ${n}. ${q}` }, (m ? m[1] : a).trim()];
    if (m) blocks.push(`Scripture proofs: ${m[2].trim()}`);
    return { n: Number(n), blocks };
  });
  if (items.length !== 118) throw new Error(`Expected 118 questions in Keach's Catechism, found ${items.length}`);
  const groups = [[1, 30], [31, 60], [61, 90], [91, 118]];
  write({
    id: 'keachs-catechism',
    title: "Keach's Catechism (The Baptist Catechism)",
    author: 'Benjamin Keach',
    year: 1693,
    category: 'catechism',
    description: 'The Baptist Catechism of 1693, commonly called Keach\'s Catechism: 118 questions and answers, with Scripture proofs, adapted from the Westminster Shorter Catechism for Particular Baptist churches.',
    source: url,
    license: 'public-domain',
    chapters: groups.map(([a, b]) => ({ title: `Questions ${a}–${b}`, blocks: items.filter((x) => x.n >= a && x.n <= b).flatMap((x) => x.blocks) })),
  });
}

buildLbcf();
buildKeach();
