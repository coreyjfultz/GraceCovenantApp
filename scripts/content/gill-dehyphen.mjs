// Rejoin words that the scans of Gill broke at a line end ("im- mediately" → "immediately"),
// when the joined word occurs in the app's other (clean) commentaries and library books.
//   node scripts/content/gill-dehyphen.mjs
import fs from 'node:fs';
import path from 'node:path';

const C = 'content/commentaries';
const vocab = new Set();
const learn = (t) => { for (const w of t.toLowerCase().match(/[a-z]+/g) || []) vocab.add(w); };
for (const id of ['mhc', 'poole', 'calvin']) for (const f of fs.readdirSync(path.join(C, id)).filter((f) => f.endsWith('.cmt'))) learn(fs.readFileSync(path.join(C, id, f), 'utf8'));
for (const f of fs.readdirSync('content/library').filter((f) => f.endsWith('.book'))) learn(fs.readFileSync(path.join('content/library', f), 'utf8'));

let total = 0;
const fix = (t) => t.replace(/\b([A-Za-z]+)[-—–] ([a-z]+)\b/g, (m, a, b) => {
  const joined = a + b;
  if (!vocab.has(joined.toLowerCase())) return m;
  total++;
  return joined;
});
for (const f of fs.readdirSync(path.join(C, 'gill')).filter((f) => f.endsWith('.cmt'))) {
  const file = path.join(C, 'gill', f);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (d.intro) d.intro = d.intro.map(fix);
  for (const e of d.entries) e.blocks = e.blocks.map(fix);
  fs.writeFileSync(file, JSON.stringify(d));
}
console.log(`rejoined ${total} broken words`);
