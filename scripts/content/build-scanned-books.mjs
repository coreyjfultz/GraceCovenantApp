#!/usr/bin/env node
/**
 * build-scanned-books.mjs — build Library books from archive.org OCR text ("_djvu.txt"),
 * for classics with no clean transcription available (see text-to-library.mjs).
 *
 *   node scripts/content/build-scanned-books.mjs [rawDir]
 *
 * OCR text always contains some scanning errors; prefer a CCEL or Gutenberg transcription
 * when one becomes available, and replace the file.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const RAW = resolve(process.argv[2] || join(ROOT, '.cache', 'archive'));
mkdirSync(RAW, { recursive: true });

const BOOKS = [
  {
    archive: 'preciousremedies00broo',
    id: 'precious-remedies', title: "Precious Remedies Against Satan's Devices", author: 'Thomas Brooks', year: 1652, category: 'puritan',
    description: "Brooks's searching exposure of Satan's schemes to draw the soul into sin, keep it from holy duties and hold it in doubt, each answered with biblical remedies. From the abridged 1832 New Haven edition; the text comes from a scan, so expect occasional misprints.",
    args: [
      '--start', '^PREFACE$', '--end', '^DIRECTIONS\\.?$',
      '--chapter', '^(CHAP\\.?\\s+[IVXLCTivxlcn]+\\.?|INTRODUCTION\\.?|TO\\s+THE\\s+READER,?|PREFACE|CONCLUSION)$',
      '--drop', "^(\\S{0,3}\\s*\\d*\\s*(precious\\s+remedies|frecious\\s+remedies|against\\s+satan.{0,4}devic\\w*|satan.?s\\s+devices).{0,8}|\\d+\\s+conclusion\\.?|conclusion\\.?\\s+\\d+|ft|i|1)$",
      '--titles', [
        'Preface to the First American Edition', 'Preface to the English Edition', 'To the Reader', 'Introduction',
        'Device 1: Presenting the Bait and Hiding the Hook',
        "Device 2: Painting Sin with Virtue's Colours",
        'Device 3: Representing God as All Mercy',
        'Device 4: Representing Sin as a Little Thing',
        'Device 5: Showing the Sins of the Saints but Hiding Their Repentance',
        'Device 6: Persuading the Soul That Repentance Is Easy',
        'Device 7: Making the Soul Bold to Venture on the Occasions of Sin',
        'Device 8: Representing the Prosperity of the Wicked',
        'Device 9: Representing the Crosses and Reproaches of the Godly',
        "Device 10: Defiling Men's Judgments with Dangerous Errors",
        'Device 11: Comparing Ourselves with Those Who Are Worse',
        'Device 12: Representing the Glory of the World',
        'Keeping from Holy Duties: The Difficulty of Performing Them',
        'Keeping from Holy Duties: False Inferences from What Christ Has Done',
        'Keeping from Holy Duties: The Poverty of Those Who Walk in Them',
        'Keeping from Holy Duties: Casting Vain Thoughts into the Mind',
        'Keeping from Holy Duties: Resting in the Performance',
        'A Sad and Doubting State: Poring on Sin More Than on the Saviour',
        'A Sad and Doubting State: A False Definition of Grace',
        'A Sad and Doubting State: Suggesting That Our Graces Are Counterfeit',
        'A Sad and Doubting State: The Loss of First Love',
        'A Sad and Doubting State: Relapses into the Same Sin',
        'A Sad and Doubting State: Being Vexed with Many Temptations',
        'Snaring the Great: Seeking Themselves in Their Greatness',
        'Snaring the Great: Setting Them Against the People of God',
        'Dividing the Saints: Making Them Strange, Jealous and Divided',
        'Keeping Sinners from Christ: The Greatness and Vileness of Sin',
        'Keeping Sinners from Christ: Their Unworthiness',
        'Satan and False Teachers',
        'Conclusion: Helps Against the Devices of Satan',
      ].join('|'),
    ],
  },
];

for (const bk of BOOKS) {
  const file = join(RAW, `${bk.archive}.txt`);
  if (!existsSync(file)) {
    const url = `https://archive.org/download/${bk.archive}/${bk.archive}_djvu.txt`;
    console.log(`Downloading ${url}`);
    execFileSync('curl', ['-sSfL', '-o', file, url], { stdio: 'inherit' });
  }
  const out = execFileSync(process.execPath, [join(HERE, 'text-to-library.mjs'), file, '--ocr', '--id', bk.id, '--title', bk.title,
    '--author', bk.author, '--year', String(bk.year), '--category', bk.category, '--description', bk.description,
    '--source', `https://archive.org/details/${bk.archive}`, ...bk.args], { encoding: 'utf8' });
  console.log(out.split('\n')[0]);
  // the abridger's preface to an American edition is not Brooks's; keep the English preface onwards
  const path = join(ROOT, 'content', 'library', `${bk.id}.json`);
  const book = JSON.parse(readFileSync(path, 'utf8'));
  if (bk.id === 'precious-remedies') {
    book.chapters = book.chapters.filter((c) => c.title !== 'Preface to the First American Edition');
    for (const c of book.chapters) c.blocks = c.blocks.filter((b) => !(typeof b === 'object' && b.t === 'h' && /^(Precious remedies|Satan's devices|Against)$/i.test(b.text)));
    const ft = book.chapters.find((c) => c.title === 'Satan and False Teachers');
    if (ft && /^Various/.test(ft.blocks[0])) ft.blocks.shift(); // garbled remains of the chapter heading
    for (const c of book.chapters) c.blocks = c.blocks.map((b) => (typeof b === 'string' ? b.replace(/^Fahe apostles/, 'False apostles').replace(/&c\. §c\./g, '&c. &c.') : b));
  }
  writeFileSync(path, JSON.stringify(book) + '\n');
}
