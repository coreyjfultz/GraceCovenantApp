// Charles Hodge, Systematic Theology (1871–73), from CCEL — each volume split at its printed
// parts into two books, Hodge's chapters as chapters.
//   node scripts/content/build-library-hodge.mjs <rawDir>     (downloads theology1–3.xml if missing)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const raw = process.argv[2] || 'raw-hodge';
mkdirSync(raw, { recursive: true });
const ED = 'From the first edition (New York: Scribner, 1871–73), as transcribed by CCEL.';
const BOOKS = [
  { vol: 1, only: 'ii,iii', id: 'hodge-systematic-theology-1', title: 'Systematic Theology, Volume I, Part A: Introduction',
    about: 'Hodge’s method and sources of theology — theology as a science, rationalism, mysticism, the Roman Catholic and Protestant rules of faith, and the inspiration of Scripture.' },
  { vol: 1, only: 'iv', id: 'hodge-systematic-theology-2', title: 'Systematic Theology, Volume I, Part B: Theology Proper',
    about: 'The doctrine of God — the existence of God, the anti-theistic systems, the knowledge of God, his attributes, the Trinity, the divinity of Christ and the Holy Spirit, the decrees, creation, providence and miracles, and angels.' },
  { vol: 2, only: 'ii,iii', id: 'hodge-systematic-theology-3', title: 'Systematic Theology, Volume II, Part A: Anthropology',
    about: 'The doctrine of man — origin, nature and unity of the race, man’s original state, the covenant of works, the fall, sin, original sin and inability.' },
  { vol: 2, only: 'iv', id: 'hodge-systematic-theology-4', title: 'Systematic Theology, Volume II, Part B: Soteriology',
    about: 'The plan and covenant of redemption and grace, the person of Christ, his mediatorial work, prophetic and priestly offices, the satisfaction of Christ, his intercession and kingly office, and his humiliation and exaltation.' },
  { vol: 3, only: 'ii,iii', id: 'hodge-systematic-theology-5', title: 'Systematic Theology, Volume III, Part A: Soteriology (continued)',
    about: 'The application of redemption — vocation, regeneration, faith, justification, sanctification, the law (with an exposition of the Ten Commandments) and the means of grace: the Word, the sacraments and prayer.' },
  { vol: 3, only: 'iv', id: 'hodge-systematic-theology-6', title: 'Systematic Theology, Volume III, Part B: Eschatology',
    about: 'The last things — the state of the soul after death, the resurrection, the second advent, the general judgment and the end of the world, heaven and hell.' },
];
// Hodge's chapters run to 40,000 words, so long chapters are split at his numbered sections
// ("auto"); each section's title then carries its chapter: "Chapter XV. Regeneration — 1. Usage of the Word".
const tidy = (t) => t.replace(/\.\s*$/, '').replace(/\s+/g, ' ').trim();
function renames(xml) {
  const lines = execFileSync('node', ['scripts/content/ccel-to-library.mjs', xml, '--outline'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n');
  const titles = new Map();
  const out = [];
  for (const l of lines) {
    const m = l.match(/^\s*\[([a-z0-9.]+)\]\s+(.*?)\s+\([\d,]+ chars\)/);
    if (!m) continue;
    const [, id, title] = m;
    titles.set(id, tidy(title));
    const parts = id.split('.');
    if (parts.length === 3) out.push(`${id}=${titles.get(parts.slice(0, 2).join('.'))} — ${tidy(title)}`);
    if (parts.length === 1 && /^Prefatory$/i.test(tidy(title))) out.push(`${id}=Preface`);
  }
  return out.join('|');
}
for (const b of BOOKS) {
  const xml = join(raw, `theology${b.vol}.xml`);
  if (!existsSync(xml)) writeFileSync(xml, execFileSync('curl', ['-sSfL', '-A', 'Mozilla/5.0', `https://ccel.org/ccel/hodge/theology${b.vol}.xml`]));
  execFileSync('node', ['scripts/content/ccel-to-library.mjs', xml, '--id', b.id, '--title', b.title, '--author', 'Charles Hodge', '--year', String(1870 + b.vol),
    '--category', 'theology', '--only', b.only, '--level', 'auto', '--split-chars', '40000', '--rename', renames(xml),
    '--description', `${b.about} ${ED}`, '--source', `https://www.ccel.org/ccel/hodge/theology${b.vol}.html`], { stdio: ['ignore', 'inherit', 'inherit'] });
}
