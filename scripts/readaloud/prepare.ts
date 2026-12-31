// @ts-nocheck: run with Node through esbuild, outside the app
/**
 * Writes what the voice is to say, one reading a line, for render.py: each devotional's readings and
 * each chapter of the books in books.txt.
 *
 *   npx esbuild scripts/readaloud/prepare.ts --bundle --platform=node --outfile=.content-publish/readaloud/prepare.cjs
 *   node .content-publish/readaloud/prepare.cjs          # → .content-publish/readaloud/say.jsonl
 *
 * Each line: { key, words, parts: [kind, text][] }. The first part is the title; then a devotional's
 * verse; then the paragraphs, one part for each on the page ('' for one that isn't read), so the app
 * can light up the one being read.
 */
import fs from 'node:fs';
import path from 'node:path';

import { ordinal, spoken } from './spoken';

const ROOT = process.cwd();
const C = path.join(ROOT, 'content');
const OUT = path.join(ROOT, '.content-publish', 'readaloud', 'say.jsonl');
const json = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const MONTHS = 'January February March April May June July August September October November December'.split(' ');

type Block = string | { t: string; text: string };
type Part = [kind: string, text: string];
const block = (known?: Set<string>) => (b: Block): Part => (typeof b === 'string' ? ['p', spoken(b, known)] : [b.t, b.t === 'credit' ? '' : spoken(b.text, known)]);
const stop = (s: string) => (/[.!?”’]$/.test(s) ? s : `${s}.`);

/** Books kept in their 17th-century spelling, and the words of modern printings to read them by. */
const OLD_SPELLING = ['sibbes-bruised-reed', 'first-london-baptist-confession-1644', 'westminster-confession', 'watson-heaven-taken-by-storm'];
let words: Set<string> | null = null;
function modern() {
  if (words) return words;
  const n = new Map<string, number>();
  const count = (f: string) => { for (const w of fs.readFileSync(f, 'utf8').toLowerCase().match(/[a-z]+/g) ?? []) n.set(w, (n.get(w) ?? 0) + 1); };
  for (const f of fs.readdirSync(path.join(C, 'bible/kjv/books'))) count(path.join(C, 'bible/kjv/books', f));
  for (const b of ['ryle-holiness', 'all-of-grace', 'spurgeon-around-the-wicket-gate', 'bounds-power-through-prayer', 'all-things-for-good', 'body-of-divinity', 'bunyan-come-and-welcome']) count(path.join(C, 'library', `${b}.book`));
  for (const d of ['hawker', 'jay', 'spurgeon-morning-evening']) for (const f of fs.readdirSync(path.join(C, 'devotionals', d))) count(path.join(C, 'devotionals', d, f));
  return (words = new Set([...n].filter(([, k]) => k > 1).map(([w]) => w)));
}

const lines: { key: string; words: number; parts: Part[] }[] = [];
const add = (key: string, parts: Part[]) => lines.push({ key, words: parts.reduce((n, p) => n + p[1].split(' ').length, 0), parts });

for (const id of fs.readdirSync(path.join(C, 'devotionals')).sort()) {
  const dir = path.join(C, 'devotionals', id);
  if (!fs.statSync(dir).isDirectory() || json(path.join(dir, 'meta.json')).license !== 'public-domain') continue;
  for (let m = 1; m <= 12; m++) {
    for (const e of json(path.join(dir, `${String(m).padStart(2, '0')}.json`)).entries) {
      const title = `${MONTHS[e.month - 1]} the ${ordinal(e.day)}${e.period === 'daily' ? '' : `, ${e.period}`}.${e.title ? ` ${stop(spoken(e.title))}` : ''}`;
      const verse = e.scripture ? `${stop(spoken(e.scripture))}${e.reference ? ` ${stop(spoken(e.reference))}` : ''}` : '';
      add(`d/${id}/${e.month}-${e.day}-${e.period}`, [['title', title], ['sig', verse], ...e.blocks.map(block())]);
    }
  }
}
for (const id of fs.readFileSync(path.join(ROOT, 'scripts/readaloud/books.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
  const b = json(path.join(C, 'library', `${id}.book`));
  if (b.license !== 'public-domain') throw new Error(`${id} is used by permission: that covers its text, not a recording.`);
  b.chapters.forEach((c: { title: string; blocks: Block[] }, i: number) => {
    const title = stop(spoken(c.title));
    add(`b/${id}/${i}`, [['title', i ? title : `${stop(spoken(b.title.replace(/\s*\(.*\)$/, '')))} By ${stop(spoken(b.author))} ${title}`], ['sig', ''], ...c.blocks.map(block(OLD_SPELLING.includes(id) ? modern() : undefined))]);
  });
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
console.log(`${lines.length} readings, ${lines.reduce((n, l) => n + l.words, 0).toLocaleString()} words, in ${path.relative(ROOT, OUT)}`);
