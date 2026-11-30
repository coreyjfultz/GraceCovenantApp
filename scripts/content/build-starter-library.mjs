#!/usr/bin/env node
/**
 * build-starter-library.mjs — rebuild the starter Library books that come from CCEL.
 *
 *   node scripts/content/build-starter-library.mjs [rawDir] [--only <id,id>]
 *
 * For each book below, the CCEL ThML file is read from <rawDir>/<author>_<work>.xml
 * (downloaded there first if it is missing), converted with ccel-to-library.mjs, and
 * then given any small per-book fix-ups. The list doubles as a set of worked examples
 * of converter options. Output: content/library/<id>.json
 *
 * The confession and Keach's Catechism (not on CCEL) are built by build-confessions.mjs.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CONVERTER = join(HERE, 'ccel-to-library.mjs');
const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args.splice(onlyIdx, 2)[1].split(',') : null;
const RAW = resolve(args[0] || join(ROOT, '.cache', 'ccel'));

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

const BOOKS = [
  {
    work: 'bunyan/pilgrim', id: 'pilgrims-progress', title: "The Pilgrim's Progress", author: 'John Bunyan', year: 1678, category: 'puritan',
    description: "Bunyan's beloved allegory of the Christian life: Christian's journey from the City of Destruction to the Celestial City (Part I, 1678), followed by Christiana's pilgrimage with her children (Part II, 1684).",
  },
  {
    work: 'bunyan/grace', id: 'grace-abounding', title: 'Grace Abounding to the Chief of Sinners', author: 'John Bunyan', year: 1666, category: 'biography',
    description: "Bunyan's spiritual autobiography, written in Bedford jail: his long agony under conviction of sin, his finding of peace in Christ's righteousness, his call to preach, and his imprisonment.",
    flags: ['--skip', 'publisher', '--rename', "iv=Grace Abounding|v=The Author's Call to the Ministry|vi=The Author's Imprisonment", '--chunk', '28000'],
  },
  {
    work: 'watson/divinity', id: 'body-of-divinity', title: 'A Body of Divinity', author: 'Thomas Watson', year: 1692, category: 'theology',
    description: "Watson's much-loved sermons on the Westminster Shorter Catechism (questions 1–38): God and his attributes, creation and providence, the fall, the covenant of grace, the offices of Christ, and the benefits of redemption.",
    flags: ['--level', '2', '--strip-numbers'],
    fix: (b) => {
      // "Q-ii: What rule…" / "Q-6. How many…" → "Q. 2. What rule…"
      eachBlock(b, (x) => {
        if (typeof x === 'object' && x.t === 'h') x.text = x.text.replace(/^Q-([ivx]+|\d+)[:.]\s*/i, (m, n) => `Q. ${ROMAN[n.toLowerCase()] || n}. `);
        return x;
      });
      // first block of the memoir carries the book's title-page headings
      b.chapters[0].blocks = b.chapters[0].blocks.filter((x) => !(x.t === 'h' && /^(A Body of Divinity|Contained in Sermons|By Thomas Watson)/.test(x.text)));
    },
  },
  {
    work: 'watson/commandments', id: 'ten-commandments', title: 'The Ten Commandments', author: 'Thomas Watson', year: 1692, category: 'puritan',
    description: "Watson's practical exposition of the moral law (from his Body of Practical Divinity), followed by sermons on sin, the wrath of God, faith, repentance, the Word, the sacraments and prayer.",
    flags: ['--level', '2', '--strip-numbers'],
  },
  {
    work: 'watson/cordial', id: 'all-things-for-good', title: 'All Things for Good', author: 'Thomas Watson', year: 1663, category: 'puritan',
    description: 'First published as "A Divine Cordial": Watson’s comforting exposition of Romans 8:28, showing how both the best and the worst things work together for good to those who love God.',
    fix: (b) => { b.chapters.forEach((c) => { c.title = c.title.replace(/^./, (ch) => ch.toUpperCase()); }); },
  },
  {
    work: 'watson/contentment', id: 'art-of-divine-contentment', title: 'The Art of Divine Contentment', author: 'Thomas Watson', year: 1653, category: 'puritan',
    description: 'Watson on Philippians 4:11, "I have learned, in whatsoever state I am, therewith to be content" — what Christian contentment is, why it matters, and practical rules for attaining it.',
    flags: ['--skip', '^(forward|foreword)$'],
    // CCEL's XML file is missing chapters VI and VII; splice them in from the HTML pages.
    insertHtml: [
      { id: 'ix', title: 'Chapter VI. Shewing the Nature of Contentment.', before: 'xi' },
      { id: 'x', title: 'Chapter VII. Reasons pressing to Holy Contentment.', before: 'xi' },
    ],
  },
  {
    work: 'owen/mort', id: 'mortification-of-sin', title: 'Of the Mortification of Sin in Believers', author: 'John Owen', year: 1656, category: 'puritan',
    description: 'Owen\'s classic on Romans 8:13 — "if ye through the Spirit do mortify the deeds of the body, ye shall live" — on the necessity, nature and means of putting sin to death by the Spirit.',
    flags: ['--level', '2'],
  },
  {
    work: 'baxter/pastor', id: 'reformed-pastor', title: 'The Reformed Pastor', author: 'Richard Baxter', year: 1656, category: 'puritan',
    description: "Baxter's searching charge to ministers from Acts 20:28 on taking heed to themselves and to all the flock, with his case for personal catechizing and instruction of every family (abridged edition).",
    flags: ['--rename', [
      'i=Preface and Dedication',
      'ii.i=Taking Heed to Ourselves: The Nature of This Oversight',
      'ii.ii=Taking Heed to Ourselves: The Motives to This Oversight',
      'iii.i=Taking Heed to All the Flock: The Nature of This Oversight',
      'iii.ii=Taking Heed to All the Flock: The Manner of This Oversight',
      'iii.iii=Taking Heed to All the Flock: Motives to This Oversight',
      'iv.i=Application: The Use of Humiliation',
      'iv.ii=Application: The Duty of Personal Catechizing',
      'iv.iii.i=Motives to Catechizing (1): The Benefits of the Work',
      'iv.iii.ii=Motives to Catechizing (2): The Difficulties of the Work',
      'iv.iii.iii=Motives to Catechizing (3): The Necessity of the Work',
      'iv.iii.iv=Motives to Catechizing (4): Application of These Motives',
      'iv.iv=Objections to Personal Catechizing',
      'iv.v=Directions for Personal Catechizing',
    ].join('|')],
    fix: (b) => {
      // the short introduction to "personal catechizing" belongs with the first motives chapter
      const i = b.chapters.findIndex((c) => c.title === 'Application: The Duty of Personal Catechizing');
      if (i >= 0 && b.chapters[i + 1]) {
        b.chapters[i + 1].blocks = [{ t: 'h', text: 'The Duty of Personal Catechizing' }, ...b.chapters[i].blocks, ...b.chapters[i + 1].blocks];
        b.chapters.splice(i, 1);
      }
    },
  },
  {
    work: 'baxter/saints_rest', id: 'saints-everlasting-rest', title: "The Saints' Everlasting Rest", author: 'Richard Baxter', year: 1650, category: 'puritan',
    description: "Baxter's treatise on heaven as the believer's rest, and on cultivating a heavenly mind through meditation (the standard abridged edition).",
    flags: ['--sig-first'],
    fix: (b) => { b.chapters.forEach((c) => { c.title = c.title.replace('concoluded', 'concluded'); }); },
  },
  {
    work: 'baxter/unconverted', id: 'call-to-the-unconverted', title: 'A Call to the Unconverted', author: 'Richard Baxter', year: 1658, category: 'puritan',
    description: 'Baxter\'s earnest evangelistic appeal from Ezekiel 33:11, "Turn ye, turn ye, why will ye die?" — one of the most widely read and fruitful books of the Puritan era.',
    flags: ['--rename', 'ii=Preface'],
    fix: (b) => {
      const pre = b.chapters[0];
      // title-page style headings of the "Short Account" → one heading
      const k = pre.blocks.findIndex((x) => typeof x === 'string' && /^The great Success/i.test(x));
      if (k >= 0 && k < 4) pre.blocks.splice(0, k + 1, { t: 'h', text: 'A Short Account of the Author, and the Great Success Which Attended the Call When First Published' });
      // Each sermon opens with its reference ("Ezek. xxxiii. 11.") and then the text → one sig block
      for (const c of b.chapters.slice(1)) {
        const [ref, text] = c.blocks;
        if (typeof ref === 'string' && ref.length < 30 && /^Ezek/.test(ref) && typeof text === 'string') {
          c.blocks.splice(0, 2, { t: 'sig', text: `${text.replace(/\.$/, '')} — ${ref.replace(/\.$/, '')}` });
        }
      }
    },
  },
  {
    work: 'spurgeon/grace', id: 'all-of-grace', title: 'All of Grace', author: 'C. H. Spurgeon', year: 1886, category: 'devotional',
    description: "Spurgeon's warm, plain-spoken little book for seekers, \"an earnest word with those who are seeking salvation by the Lord Jesus Christ,\" on justification, faith, repentance and perseverance.",
  },
  {
    work: 'spurgeon/catechism', id: 'spurgeon-puritan-catechism', title: 'A Puritan Catechism', author: 'C. H. Spurgeon', year: 1855, category: 'catechism',
    description: "Spurgeon's catechism for the children of his congregation, compiled from the Westminster Shorter Catechism and the Baptist (Keach's) Catechism, with Scripture proofs.",
    flags: ['--qa'],
    fix: (b) => {
      // Preface: keep Spurgeon's note; drop CCEL's editorial note and the question index.
      const pre = b.chapters[0];
      pre.blocks = pre.blocks.slice(0, pre.blocks.findIndex((x) => typeof x === 'string' && /^Published about/.test(x)));
      // CCEL splits each answer into fragments, each followed by "# <proof texts>".
      // Rebuild as: question (h), answer (one paragraph), proofs (one paragraph).
      const out = [];
      let answer = [], proofs = [];
      const flush = () => {
        if (answer.length) out.push(answer.join(' ').replace(/\s+([,.;])/g, '$1'));
        if (proofs.length) out.push(`Scripture proofs: ${proofs.join('; ')}`);
        answer = []; proofs = [];
      };
      for (const x of b.chapters[1].blocks) {
        if (typeof x === 'object' && x.t === 'h') { flush(); out.push(x); continue; }
        if (/^Topic No\./.test(x)) continue;
        if (/^#\s*/.test(x)) { proofs.push(x.replace(/^#\s*/, '').replace(/\s+(?=\d?[A-Z][a-z]{0,3} \d)/g, '; ')); continue; }
        answer.push(x.replace(/^A\s{1,2}/, ''));
      }
      flush();
      b.chapters[1].blocks = out;
      // Questions 1–82 in one long chapter → three chapters
      const qs = b.chapters[1].blocks;
      const cut = (n) => qs.findIndex((x) => typeof x === 'object' && x.t === 'h' && x.text.startsWith(`Q. ${n}.`));
      const a = cut(28), c = cut(56);
      b.chapters.splice(1, 1,
        { title: 'Questions 1–27', blocks: qs.slice(0, a) },
        { title: 'Questions 28–55', blocks: qs.slice(a, c) },
        { title: 'Questions 56–82', blocks: qs.slice(c) });
    },
  },
  {
    work: 'anonymous/westminster1', id: 'westminster-shorter-catechism', title: 'The Westminster Shorter Catechism', author: 'Westminster Assembly', year: 1647, category: 'catechism',
    description: "The Westminster Assembly's 107 questions and answers on what man is to believe concerning God and what duty God requires of man — the model for the Baptist (Keach's) Catechism.",
    flags: ['--level', '2', '--qa'],
    fix: (b) => { b.chapters.forEach((c) => { c.title = c.title.replace(/(\d)-(\d)/, '$1–$2'); }); },
  },
  {
    work: 'spurgeon/sermons01', id: 'spurgeon-sermons-vol-1', title: 'The New Park Street Pulpit, Volume 1 (1855)', author: 'C. H. Spurgeon', year: 1855, category: 'sermons',
    description: 'Spurgeon\'s sermons from 1855, his first full year in London at age twenty, including "The Immutability of God," "Christ Crucified," "Election" and "Free Will—A Slave."',
    flags: ['--sermons'],
  },
  {
    work: 'spurgeon/sermons02', id: 'spurgeon-sermons-vol-2', title: 'The New Park Street Pulpit, Volume 2 (1856)', author: 'C. H. Spurgeon', year: 1856, category: 'sermons',
    description: 'Spurgeon\'s sermons from 1856, including "Heaven," "Sovereignty and Salvation," "Effectual Calling," "Final Perseverance" and "Divine Sovereignty."',
    flags: ['--sermons'],
  },
  {
    work: 'spurgeon/sermons03', id: 'spurgeon-sermons-vol-3', title: 'The New Park Street Pulpit, Volume 3 (1857)', author: 'C. H. Spurgeon', year: 1857, category: 'sermons',
    description: 'Spurgeon\'s sermons from 1857, including "Secret Sins," "Particular Election," "Justification by Grace," "Regeneration" and "The Uses of the Law."',
    flags: ['--sermons'],
    fix: (b) => {
      // the Fast-Day service has a printed title page instead of the usual sermon header
      const c = b.chapters.find((x) => /Fast-Day Service/.test(x.title));
      if (c && c.blocks[0] === 'Held at the') c.blocks.splice(0, 3, 'Held at the Crystal Palace, Sydenham, on Wednesday, October 7th, 1857.');
    },
  },
];

function eachBlock(book, fn) {
  for (const c of book.chapters) c.blocks = c.blocks.map(fn).filter((x) => x !== null && x !== undefined);
}

mkdirSync(RAW, { recursive: true });
for (const bk of BOOKS) {
  if (only && !only.includes(bk.id)) continue;
  const file = join(RAW, bk.work.replace('/', '_') + '.xml');
  const xmlUrl = `https://www.ccel.org/ccel/${bk.work}.xml`;
  if (!existsSync(file)) {
    console.log(`Downloading ${xmlUrl}`);
    execFileSync('curl', ['-sSfL', '-o', file, xmlUrl], { stdio: 'inherit' });
  }
  let input = file;
  if (bk.insertHtml) {
    let xml = readFileSync(file, 'utf8');
    for (const ins of bk.insertHtml) {
      const page = join(RAW, `${bk.work.replace('/', '_')}.${ins.id}.html`);
      const url = `https://www.ccel.org/ccel/${bk.work}.${ins.id}.html`;
      if (!existsSync(page)) execFileSync('curl', ['-sSfL', '-o', page, url], { stdio: 'inherit' });
      const html = readFileSync(page, 'utf8');
      const a = html.indexOf('class="book-content">');
      const b = html.indexOf('id="book_navbar_bottom"', a);
      if (a < 0 || b < 0) throw new Error(`Could not find the text in ${url}`);
      const inner = html.slice(a + 'class="book-content">'.length, html.lastIndexOf('</div>', b));
      const at = xml.search(new RegExp(`<div1[^>]*\\sid="${ins.before}"`));
      if (at < 0) throw new Error(`No division ${ins.before} in ${file}`);
      const esc = ins.title.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      xml = `${xml.slice(0, at)}<div1 title="${esc}" id="${ins.id}">${inner}</div1>\n${xml.slice(at)}`;
    }
    input = file.replace(/\.xml$/, '.patched.xml');
    writeFileSync(input, xml);
  }
  const argv = [CONVERTER, input, '--id', bk.id, '--title', bk.title, '--author', bk.author, '--year', String(bk.year),
    '--category', bk.category, '--description', bk.description, '--source', `https://www.ccel.org/ccel/${bk.work}.html`, ...(bk.flags || [])];
  const out = execFileSync(process.execPath, argv, { encoding: 'utf8' });
  console.log(out.split('\n')[0]);
  if (bk.fix) {
    const path = join(ROOT, 'content', 'library', `${bk.id}.json`);
    const book = JSON.parse(readFileSync(path, 'utf8'));
    bk.fix(book);
    writeFileSync(path, JSON.stringify(book) + '\n');
  }
}
