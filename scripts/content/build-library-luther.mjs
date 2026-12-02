#!/usr/bin/env node
/**
 * build-library-luther.mjs — Martin Luther's works from CCEL, in public-domain translations only.
 *
 *   node scripts/content/build-library-luther.mjs <rawDir> [--only id,id] [--out-dir dir]
 *
 *   <rawDir>    where the downloads are kept (<work>.xml from ccel.org/ccel/luther/<work>.xml,
 *               schaff-creeds3.xml). Missing files are downloaded there first. Everything in it is
 *               treated as data only. Intermediate files go to <rawDir>/work.
 *   --only      build only these book ids (comma list)
 *   --out-dir   write the .book files here instead of content/library
 *
 * Books and translations (every one first printed before 1929):
 *   luther-bondage-of-the-will          bondage.xml — Henry Cole's translation (London, 1823), as
 *                                       reprinted by the Sovereign Grace Union; Henry Atherton's
 *                                       preface to that 1931 reprint is left out.
 *   luther-ninety-five-theses           first_prin.xml — Wace & Buchheim, First Principles of the
 *   luther-address-to-the-christian-nobility   Reformation (London, 1883): the Theses (with the
 *   luther-christian-liberty            letter to Archbishop Albert and the Protestation) and the
 *   luther-babylonian-captivity         three primary works of 1520, translated by R. S. Grignon
 *                                       and C. A. Buchheim. The editors' long introductory essays
 *                                       and footnotes are left out. (CCEL's christianliberty.xml
 *                                       is the same translation; theses.xml is the Philadelphia
 *                                       edition's 1915 translation of the same text — not repeated.)
 *   luther-good-works                   good_works.xml — W. A. Lambert's translation, Works of
 *                                       Martin Luther vol. 1 (Philadelphia: Holman, 1915); M. Reu's
 *                                       introduction is left out.
 *   luther-large-catechism              largecatechism.xml — F. Bente and W. H. T. Dau, Triglot
 *   luther-smalcald-articles            Concordia (St. Louis, 1921); smalcald.xml — the same.
 *   luther-small-catechism              CCEL's smallcat.xml is Robert E. Smith's 1994 translation, so
 *                                       the Small Catechism is taken instead from Philip Schaff's
 *                                       Creeds of Christendom vol. 3 (1877; ccel.org/ccel/schaff/
 *                                       creeds3): the English column of his German–English text.
 *   luther-sermons                      sermons.xml — eight sermons from John Nicholas Lenker's
 *                                       edition (Minneapolis, 1906–1909); the e-text's notes about
 *                                       its Baker reprint source and web credits are left out.
 *   luther-epistles-of-peter-and-jude   stpeter_stjude.xml — E. H. Gillett's translation (New York,
 *                                       1859), with his preface; his footnotes are left out.
 *   luther-table-talk                   tabletalk.xml — William Hazlitt's translation (1848), with
 *                                       his introduction and Aurifaber's preface.
 *   luther-commentary-on-galatians      galatians.xml — Theodore Graebner's abridged translation
 *                                       (Zondervan, 1939). Its US copyright was not renewed (no
 *                                       renewal in the 1966–67 Catalog of Copyright Entries; CCEL
 *                                       records a letter from Zondervan saying so). Graebner's
 *                                       preface is kept; it is short.
 *
 * Not built (copyrighted translations): prefacetoromans (Andrew Thornton, 1983), translating
 * (Gary Mann, 1990s), smallcat (Robert E. Smith, 1994); romans_pt is Portuguese.
 *
 * Output: content/library/<id>.book. Run `npm run content:index` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CCEL = join(HERE, 'ccel-to-library.mjs');
const LIB = join(ROOT, 'content', 'library');

// ───────────────────────────── arguments ─────────────────────────────
const argv = process.argv.slice(2);
function takeOpt(name) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
}
const ONLY = takeOpt('--only')?.split(',').map((s) => s.trim()) || null;
const OUT_DIR = resolve(takeOpt('--out-dir') || LIB);
const RAW = resolve(argv[0] || join(ROOT, '.cache', 'raw-books-14'));
const WORK = join(RAW, 'work');
mkdirSync(WORK, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

// ───────────────────────────── downloads ─────────────────────────────
function rawPath(name, url) {
  const p = join(RAW, name);
  if (!existsSync(p)) {
    console.log(`  downloading ${url}`);
    execFileSync('curl', ['-sS', '-L', '--fail', '--retry', '3', '-m', '900', '-o', p, url], { stdio: 'inherit' });
  }
  return p;
}
const lutherSrc = (work) => rawPath(`${work}.xml`, `https://ccel.org/ccel/luther/${work}.xml`);
const page = (work) => `https://ccel.org/ccel/luther/${work}.html`;

// ───────────────────────────── helpers ─────────────────────────────
const tx = (x) => (typeof x === 'string' ? x : x.text);
const isH = (x) => typeof x !== 'string' && x.t === 'h';
const blockChars = (bs) => bs.reduce((n, x) => n + tx(x).length, 0);
const ROMAN_N = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
function fromRoman(r) { r = r.toUpperCase(); let n = 0; for (let i = 0; i < r.length; i++) { const v = ROMAN_N[r[i]], w = ROMAN_N[r[i + 1]] || 0; n += v < w ? -v : v; } return n; }
function readJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
function mapText(chapters, fn) {
  for (const c of chapters) {
    c.blocks = c.blocks.map((x) => {
      const t = fn(tx(x), x, c);
      if (t === null || t === undefined || t === '') return null;
      return typeof x === 'string' ? t : { ...x, text: t };
    }).filter((x) => x !== null);
  }
}

/** Run ccel-to-library on a CCEL file (optionally pre-processed) and return its chapters. */
function convertCcel(id, file, flags = [], prep = null) {
  if (prep) {
    const prepped = join(WORK, `${id}.xml`);
    writeFileSync(prepped, prep(readFileSync(file, 'utf8')));
    file = prepped;
  }
  const out = join(WORK, `${id}.book`);
  execFileSync(process.execPath, [CCEL, file, '--id', id, '--out', out, ...flags], { stdio: ['ignore', 'ignore', 'inherit'] });
  return readJson(out).chapters;
}

/** Split a chapter into parts at blocks where `isStart(block)` holds, each part up to `max` chars. */
function chunkAt(c, isStart, max, titleFor) {
  const starts = [];
  c.blocks.forEach((x, i) => { if (i === 0 || isStart(x)) starts.push(i); });
  const parts = [];
  let cur = null;
  for (let k = 0; k < starts.length; k++) {
    const seg = c.blocks.slice(starts[k], starts[k + 1] ?? c.blocks.length);
    if (cur && blockChars(cur.blocks) + blockChars(seg) > max) { parts.push(cur); cur = null; }
    if (!cur) cur = { first: seg[0], blocks: [] };
    cur.blocks.push(...seg);
    cur.last = seg[0];
  }
  if (cur) parts.push(cur);
  if (parts.length === 1) return [c];
  return parts.map((p, i) => ({ title: titleFor(p, i, parts.length), blocks: p.blocks }));
}

/** Common last-pass clean-up of every block. */
function tidyText(t) {
  return t
    .replace(/`(?=(?:tis|twas|twere|twill|twould)\b)/gi, '’')
    .replace(/`/g, '‘')
    .replace(/­/g, '')
    .replace(/\b_([A-Za-z][A-Za-z ]*)_\b/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/ ([,;:.!?])(?=\s|$)/g, '$1')
    .replace(/\.\.(?=\s|$)/g, '.')
    .trim();
}

const written = [];
function writeBook(book) {
  mapText(book.chapters, (t) => tidyText(t));
  for (const c of book.chapters) {
    // no trailing headings or "THE END"
    while (c.blocks.length && (isH(c.blocks[c.blocks.length - 1]) || /^(the )?end\.?$/i.test(tx(c.blocks[c.blocks.length - 1])))) c.blocks.pop();
  }
  book.chapters = book.chapters.filter((c) => c.blocks.some((x) => !isH(x)));
  const ordered = {
    id: book.id, title: book.title, author: 'Martin Luther', year: book.year, category: book.category,
    description: book.description, source: book.source, license: 'public-domain',
    chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
  };
  const json = JSON.stringify(ordered);
  writeFileSync(join(OUT_DIR, `${book.id}.book`), json + '\n');
  const kb = Buffer.byteLength(json) / 1024;
  console.log(`  → ${book.id}: ${ordered.chapters.length} chapters, ${kb.toFixed(0)} KB`);
  if (kb > 6 * 1024) console.warn('  ! larger than 6 MB');
  written.push({ id: book.id, chapters: ordered.chapters.length, kb });
}

// ════════════════════════════════ the books ════════════════════════════════
const BOOKS = [];

// ── The Bondage of the Will (Cole, 1823) ──
BOOKS.push({
  id: 'luther-bondage-of-the-will', title: 'The Bondage of the Will', year: 1525, category: 'reformer',
  description: 'Luther’s reply to Erasmus’s Diatribe on free will — which he counted among the best of his books — defending the sovereignty of God’s grace and the helplessness of the fallen will, with two of his letters about Erasmus. In Henry Cole’s translation of 1823.',
  source: page('bondage'),
  build(spec) {
    const file = lutherSrc('bondage');
    // the groups ("The Sovereignty of God") and the sections in each, from the outline
    const outline = execFileSync(process.execPath, [CCEL, file, '--outline'], { encoding: 'utf8' });
    const groupOf = new Map();
    let group = null;
    for (const line of outline.split('\n')) {
      let m = line.match(/^\[([^\]]+)\] (.+?)\s+\(/);
      if (m) { group = m[2].trim(); continue; }
      m = line.match(/^ {2}\[[^\]]+\] Section ([IVXLC]+)\./);
      if (m && group) groupOf.set(m[1], group);
    }
    const chs = convertCcel(spec.id, file, ['--level', '2', '--exclude', 'iii', '--min-chars', '0']);
    // merge the sections of each group, then cut long groups into parts of about 40,000 characters
    const merged = [];
    for (const c of chs) {
      // "Section XLI", or "Discussion: Third Part: Section CXI" where CCEL repeats a number
      const m = c.title.match(/^(?:(.+): )?Section ([IVXLC]+)\.?$/);
      const g = m ? (m[1] || groupOf.get(m[2])) : null;
      const blocks = c.blocks.filter((x) => !(isH(x) && /^Section [IVXLC]+\.?$/.test(x.text)));
      if (g && merged.length && merged[merged.length - 1].title === g) {
        merged[merged.length - 1].blocks.push(...blocks);
        merged[merged.length - 1].last = m[2];
      } else merged.push({ title: g || c.title, blocks, first: m?.[2], last: m?.[2] });
    }
    const out = [];
    for (const c of merged) {
      c.title = c.title.replace(/’ /, '’s ').replace(/^Discussion: (\w+) Part$/, 'Discussion, $1 Part')
        .replace(/^Martin Luther’s Judgment of Erasmus of Rotterdam\. To A Certain Friend$/, 'Luther’s Judgment of Erasmus: To a Certain Friend')
        .replace(/^Martin Luther to Nicolas Armsdoff Concerning Erasmus of Rotterdam$/, 'Luther to Nicolas Amsdorf, Concerning Erasmus');
      const sect = (x) => typeof x === 'string' && /^Sect\. [IVXLC]+\./.test(x);
      const numOf = (x) => x && tx(x).match(/^Sect\. ([IVXLC]+)\./)?.[1];
      const parts = chunkAt(c, sect, 42000, (p) => {
        const a = numOf(p.first) || numOf(p.blocks.find(sect)), b = numOf(p.last) || a;
        return `${c.title}: Sections ${a}${b && b !== a ? `–${b}` : ''}`;
      });
      out.push(...parts);
    }
    // stray display headings ("Of", "Concerning", the date "1525")
    for (const c of out) {
      c.blocks = c.blocks.filter((x) => !(isH(x) && /^(of|concerning|erasmus of rotterdam)$/i.test(x.text)))
        .map((x) => (isH(x) && /^\d{4}\.?$/.test(x.text) ? `${x.text.replace(/\.$/, '')}.` : x));
    }
    return out;
  },
});

// ── First Principles of the Reformation (Wace & Buchheim, 1883) ──
const FP = 'From Wace and Buchheim’s First Principles of the Reformation (London, 1883)';
function fpFix(chs) {
  for (const c of chs) {
    // the title page of each treatise ("I.", "To", "The Christian Nobility", "Of the" …) and "Jesus"
    c.blocks = c.blocks.filter((x) => !(isH(x) && (/^(jesus\.?|on|i\.? to|the christian nobility|of the|german nation|respecting the reformation|dedicatory|introductory letter|protestation\.?|concerning christian liberty)$/i.test(x.text)
      || /^Of the Christian Estate/i.test(x.text) || normTitle(x.text) === normTitle(c.title))));
  }
  return chs;
}
const normTitle = (s) => s.toLowerCase().replace(/^(i{1,3}|iv)\.\s*/, '').replace(/[^a-z]+/g, '');
BOOKS.push({
  id: 'luther-ninety-five-theses', title: 'The Ninety-Five Theses', year: 1517, category: 'reformer',
  description: 'The disputation on the power of indulgences that Luther posted at Wittenberg on 31 October 1517, with the letter he sent with it to Archbishop Albert of Mainz and his later Protestation. ' + FP.replace('From', 'In') + ', translated by R. S. Grignon.',
  source: page('first_prin'),
  build(spec) {
    const chs = fpFix(convertCcel(spec.id, lutherSrc('first_prin'), ['--only', 'iv', '--level', '3', '--min-chars', '0']));
    const t = ['Letter to Archbishop Albert of Mainz', 'The Ninety-Five Theses: A Disputation Concerning Penitence and Indulgences', 'Protestation'];
    chs.forEach((c, i) => { c.title = t[i] || c.title; });
    return chs;
  },
});
BOOKS.push({
  id: 'luther-address-to-the-christian-nobility', title: 'To the Christian Nobility of the German Nation', year: 1520, category: 'reformer',
  description: 'Luther’s 1520 appeal to the emperor and the German princes to reform the church themselves: he throws down the “three walls” behind which Rome sheltered — teaching the priesthood of all believers — and sets out twenty-seven proposals for reform. ' + FP.replace('From', 'In') + ', translated by C. A. Buchheim.',
  source: page('first_prin'),
  build(spec) {
    const chs = fpFix(convertCcel(spec.id, lutherSrc('first_prin'), ['--only', 'v.i', '--level', '3', '--min-chars', '0']));
    const out = [];
    for (const c of chs) {
      c.title = c.title.replace('Refofrmation', 'Reformation').replace(/\.$/, '')
        .replace(/^To his most Serene and Mighty Imperial Majesty.*$/, 'To the Emperor and the Christian Nobility');
      if (/^III\. Twenty-seven/.test(c.title)) {
        c.title = 'III. Twenty-Seven Articles Respecting the Reformation of the Christian Estate';
        const art = (x) => typeof x === 'string' && /^\d{1,2}\. /.test(x);
        const num = (x) => tx(x).match(/^(\d{1,2})\. /)?.[1];
        out.push(...chunkAt(c, art, 32000, (p, i, n) => {
          const a = num(p.first) || '1', b = num(p.last) || a;
          return `III. Twenty-Seven Articles: ${a === '1' && !num(p.first) ? 'Introduction and ' : ''}Articles ${num(p.first) || '1'}–${b}`;
        }));
      } else out.push(c);
    }
    for (const c of out) c.blocks = c.blocks.filter((x) => !(isH(x) && /^III\. Twenty-seven/i.test(x.text)));
    return out;
  },
});
BOOKS.push({
  id: 'luther-christian-liberty', title: 'Concerning Christian Liberty', year: 1520, category: 'reformer',
  description: 'Luther’s little treatise on faith and works, built on two propositions: a Christian is the most free lord of all, subject to none, and the most dutiful servant of all, subject to everyone — with his open letter to Pope Leo X. ' + FP.replace('From', 'In') + ', translated by R. S. Grignon.',
  source: page('first_prin'),
  build(spec) {
    const chs = fpFix(convertCcel(spec.id, lutherSrc('first_prin'), ['--only', 'v.ii', '--level', '3', '--min-chars', '0']));
    chs.forEach((c) => { c.title = c.title.replace(/^Dedicatory\. /, '').replace(/\.$/, ''); });
    return chs;
  },
});
BOOKS.push({
  id: 'luther-babylonian-captivity', title: 'On the Babylonish Captivity of the Church', year: 1520, category: 'reformer',
  description: 'Luther’s 1520 treatise testing the seven sacraments of the Roman church by Scripture: the Lord’s Supper, baptism and penance, and the rites of confirmation, matrimony, orders and extreme unction. ' + FP.replace('From', 'In') + ', translated by R. S. Grignon.',
  source: page('first_prin'),
  build(spec) {
    const chs = fpFix(convertCcel(spec.id, lutherSrc('first_prin'), ['--only', 'v.iii', '--level', '3', '--min-chars', '0']));
    chs.forEach((c) => { c.title = c.title.replace(/\.$/, ''); });
    return chs;
  },
});

// ── Treatise on Good Works (Lambert, 1915) ──
BOOKS.push({
  id: 'luther-good-works', title: 'A Treatise on Good Works', year: 1520, category: 'reformer',
  description: 'Luther’s 1520 treatise, written first for his Wittenberg congregation, teaching that faith is the first and highest good work and walking through the Ten Commandments to show the works God commands. In W. A. Lambert’s translation in the Philadelphia edition of Luther’s Works (1915).',
  source: page('good_works'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('good_works'), ['--level', '1', '--exclude', 'ii', '--min-chars', '0']);
    const out = [];
    for (const c of chs) {
      if (c.title === 'Dedication') {
        c.title = 'Dedication to Duke John of Saxony';
        c.blocks = c.blocks.filter((x, i) => !(i < 3 && /^(dedication|jesus)$/i.test(tx(x).trim())) && !(isH(x) && /^Dr\. Martin luther\.?$/i.test(x.text)));
        c.blocks = c.blocks.map((x) => (isH(x) && /^Dr\. Martin/i.test(x.text) ? 'Dr. Martin Luther.' : x));
      }
      if (c.title === 'The Treatise') {
        const k = c.blocks.findIndex((x) => typeof x === 'string' && /^XIX\. The First Commandment forbids/.test(x));
        if (k > 0) {
          out.push({ title: 'Faith and the First Commandment', blocks: c.blocks.slice(0, k) });
          out.push({ title: 'The Second Commandment', blocks: c.blocks.slice(k) });
          continue;
        }
      }
      c.blocks = c.blocks.filter((x) => !(isH(x) && normTitle(x.text) === normTitle(c.title)));
      out.push(c);
    }
    for (const c of out) {
      c.title = c.title.replace(/\.$/, '');
      // the Commandment printed at the head of a chapter becomes a quotation
      if (isH(c.blocks[0]) && /^["“]?Thou shalt/.test(c.blocks[0].text)) c.blocks[0] = { t: 'q', text: c.blocks[0].text.replace(/^["“]|["”]$/g, '').replace(/[.]?$/, '.') };
    }
    return out.filter((c) => c.title !== 'Treatise on Good Works');
  },
});

// ── Large Catechism and Smalcald Articles (Triglot Concordia, 1921) ──
const TRIGLOT = 'From the Concordia Triglotta (1921) translation by F. Bente and W. H. T. Dau.';
BOOKS.push({
  id: 'luther-large-catechism', title: 'The Large Catechism', year: 1529, category: 'catechism',
  description: 'Luther’s fuller instruction in the chief parts of Christian doctrine for pastors and heads of households — the Ten Commandments, the Creed, the Lord’s Prayer, Baptism and the Lord’s Supper. ' + TRIGLOT,
  source: page('largecatechism'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('largecatechism'), ['--min-chars', '0']);
    const PARTS = { 'OF THE CREED': 'The Creed', 'OF PRAYER': 'Prayer', 'OF BAPTISM': 'Baptism', 'OF THE SACRAMENT OF THE ALTAR': 'The Sacrament of the Altar' };
    for (const c of chs) {
      c.title = c.title.replace(/\.$/, '').replace(/^Part (\w+)\. (.+)$/, (m, n, t) => `Part ${n}: ${PARTS[t.toUpperCase()] || t}`);
      // the text of each commandment, printed at its head, is a quotation
      if (/Commandments?$/.test(c.title)) {
        c.blocks = c.blocks.map((x, i) => (i < 3 && typeof x === 'string' && /^Thou shalt/.test(x) && x.length < 300 ? { t: 'q', text: x } : x));
      }
    }
    // "First." (part number above a heading) → part of the heading
    for (const c of chs) {
      for (let i = 0; i < c.blocks.length - 1; i++) {
        if (typeof c.blocks[i] === 'string' && /^(First|Second|Third|Fourth|Fifth)\.$/.test(c.blocks[i].trim()) && isH(c.blocks[i + 1])) {
          c.blocks[i + 1] = { t: 'h', text: `${c.blocks[i].trim().replace('.', ':')} ${c.blocks[i + 1].text}` };
          c.blocks.splice(i, 1);
        }
      }
    }
    // the first ten commandments of Part First carry the part's name
    const first = chs.findIndex((c) => c.title === 'The First Commandment');
    if (first >= 0) chs[first].title = 'Part First: The Ten Commandments — The First Commandment';
    return chs;
  },
});
BOOKS.push({
  id: 'luther-smalcald-articles', title: 'The Smalcald Articles', year: 1537, category: 'confession',
  description: 'The articles of faith Luther drew up in 1537 for a church council called by Pope Paul III, marking what could never be yielded — Christ and faith, the Mass, the papacy — and what might be discussed, with the signatures of the evangelical theologians. ' + TRIGLOT,
  source: page('smalcald'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('smalcald'), ['--level', '2', '--min-chars', '0']);
    for (const c of chs) {
      c.title = c.title.replace(/\.$/, '').replace(/^THE (\w+) PART( OF THE ARTICLES)?$/i, (m, n) => `Part ${n[0].toUpperCase()}${n.slice(1).toLowerCase()}`)
        .replace(/^The (\w+) Part( of the Articles)?$/, 'Part $1').replace(/^Article (\w+): /, 'Article $1. ');
      // "I. Of Sin." / "Article I." lines become headings
      c.blocks = c.blocks.map((x) => (typeof x === 'string' && x.length < 90 && /^((?:[IVX]+|Article [IVX]+)\.\s+[A-Z][^.]*\.?|(?:[IVX]+|Article [IVX]+)\.)$/.test(x.trim()) ? { t: 'h', text: x.trim().replace(/\.$/, '') } : x));
    }
    // CCEL keeps the second part's first article under the part's own title
    for (const c of chs) {
      if (c.title === 'Part Second') c.title = 'Part Second, Article I. Of Christ and Faith';
      else if (/^Article (II|III|IV)\. /.test(c.title)) c.title = `Part Second, ${c.title}`;
    }
    return chs;
  },
});

// ── The Small Catechism (Schaff, The Creeds of Christendom, 1877) ──
BOOKS.push({
  id: 'luther-small-catechism', title: 'The Small Catechism', year: 1529, category: 'catechism',
  description: 'Luther’s Enchiridion for the head of every household: the Ten Commandments, the Creed, the Lord’s Prayer, Baptism with confession, and the Sacrament of the Altar, each explained in short questions and answers. In Philip Schaff’s literal translation in The Creeds of Christendom (1877).',
  source: 'https://ccel.org/ccel/schaff/creeds3.html',
  build() {
    const s = readFileSync(rawPath('schaff-creeds3.xml', 'https://ccel.org/ccel/schaff/creeds3.xml'), 'utf8');
    const seg = s.slice(s.indexOf('id="iii.iii"'), s.indexOf('id="iii.iv"'));
    const plain = (x) => x.replace(/<note\b.*?<\/note>/gs, '').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;|&#160;/g, ' ')
      .replace(/\s+/g, ' ').trim();
    // English column of each two-column row; a cell carried over a page is joined to the last one
    const cells = [];
    for (const row of seg.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)) {
      const cs = [...row[1].matchAll(/<(td|th)\b([^>]*)>(.*?)<\/\1>/gs)];
      if (cs.length !== 2) continue;
      const [, tag, attrs, html] = cs[1];
      const text = plain(html);
      if (!text) continue;
      cells.push({ head: tag === 'th', small: /smaller/.test(attrs), text });
    }
    const chapters = [];
    let ch = null;
    const partTitles = { I: 'The Ten Commandments', II: 'The Creed', III: 'The Lord’s Prayer', IV: 'The Sacrament of Holy Baptism', V: 'The Sacrament of the Altar' };
    let prev = null;
    for (const c of cells) {
      const m = c.text.match(/^Part\.? ([IV]+)\.$/);
      if (m) { ch = { title: `Part ${m[1]}. ${partTitles[m[1]]}`, blocks: [] }; chapters.push(ch); prev = null; continue; }
      if (!ch) continue; // "Dr. Martin Luther's Enchiridion, or Small Catechism."
      if (/^(THE TEN COMMANDMENTS|THE CREED|THE LORD'S PRAYER|THE SACRAMENT OF HOLY BAPTISM|THE SACRAMENT OF THE ALTAR),$/.test(c.text)) continue;
      if (/^As (it|they) should be clearly and simply explained/.test(c.text)) { ch.blocks.push({ t: 'q', text: c.text }); prev = null; continue; }
      if (c.head || /^HOW THE UNLEARNED/.test(c.text) || /^Of (Creation|Redemption|Sanctification)\.$/.test(c.text)) {
        let t = c.text.replace(/\.$/, '');
        if (/^HOW THE UNLEARNED/.test(t)) { t = 'How the Unlearned Should Be Taught to Confess'; chapters.push(ch = { title: 'Confession', blocks: [] }); }
        if (/^Of (Creation|Redemption|Sanctification)$/.test(t) && isH(ch.blocks[ch.blocks.length - 1])) { ch.blocks[ch.blocks.length - 1].text += `: ${t}`; prev = null; continue; }
        if (/^[IV]+$/.test(t)) t = `${t}.`;
        ch.blocks.push({ t: 'h', text: t });
        prev = null;
        continue;
      }
      let t = c.text.replace(/\s*Answer:$/, '').replace(/^Answer:$/, '');
      if (!t) continue;
      t = t.replace(/(^|[\s(\[—])'/g, '$1‘').replace(/'(?=[\s.,;:)\]]|$)/g, '’').replace(/'/g, '’').replace(/‘([^‘’]*)’/g, '“$1”')
        .replace(/\bshoes, house\. home\b/, 'shoes, house, home').replace(/\bshed on\. us\b/, 'shed on us').replace(/betrayed, took bread\//, 'betrayed, took bread;');
      // a cell continued over a page break: no sentence end, or the next starts in lower case
      if (prev && !c.small && !prev.small && (/^[a-z]/.test(t) || !/[.!?:;”’\]]$/.test(tx(ch.blocks[ch.blocks.length - 1])))) {
        const last = ch.blocks.length - 1;
        const joined = `${tx(ch.blocks[last])} ${t}`;
        ch.blocks[last] = typeof ch.blocks[last] === 'string' ? joined : { ...ch.blocks[last], text: joined };
        prev = c;
        continue;
      }
      ch.blocks.push(t);
      prev = c;
    }
    // a commandment, article or petition is a quotation; the commandments under their heading
    for (const c of chapters) {
      // a Bible text in single quotes (one or two cells long) → double quotes, closed where the page left it open
      c.blocks = c.blocks.map((x) => (typeof x === 'string' ? x.replace(/^‘([^‘’]*(?:’[a-z][^‘’]*)*)’?$/s, '“$1”') : x));
      for (let i = 1; i < c.blocks.length; i++) {
        if (isH(c.blocks[i - 1]) && typeof c.blocks[i] === 'string' && !/\?$/.test(c.blocks[i]) && /^(The (First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth) (Commandment|Article|Petition))/.test(c.blocks[i - 1].text)) {
          c.blocks[i] = { t: 'q', text: c.blocks[i] };
        }
      }
      if (c.title.startsWith('Part III')) {
        const k = c.blocks.findIndex((x) => tx(x) === 'Our Father, who art in heaven.');
        if (k >= 0) c.blocks.splice(k, 1, { t: 'h', text: 'The Introduction' }, { t: 'q', text: 'Our Father, who art in heaven.' });
        const a = c.blocks.findIndex((x) => tx(x) === 'Amen.');
        if (a >= 0) c.blocks.splice(a, 1, { t: 'h', text: 'The Conclusion' }, { t: 'q', text: 'Amen.' });
      }
    }
    return chapters;
  },
});

// ── Sermons (Lenker, 1906–1909) ──
const BOOK_NAMES = { MATT: 'Matthew', MARK: 'Mark', LUKE: 'Luke', JOHN: 'John', HEB: 'Hebrews', HEBREWS: 'Hebrews', PHIL: 'Philippians', PHILIPPIANS: 'Philippians' };
BOOKS.push({
  id: 'luther-sermons', title: 'Selected Sermons', year: 1522, category: 'sermons',
  description: 'Eight of Luther’s sermons from his postils — on the wheat and the tares, the sower, Christ our high priest, Christ’s sufferings, the law and the gospel, the enemies of the cross, coming to Christ, and the office of preaching. In the translation edited by John Nicholas Lenker (1906–1909).',
  source: page('sermons'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('sermons'), ['--level', '1', '--min-chars', '0']);
    for (const c of chs) {
      c.title = c.title.replace(/ & /g, ' and ').replace(/'/g, '’');
      c.blocks = c.blocks.filter((x) => !(isH(x) && /^by Martin Luther/i.test(x.text))
        && !/^The following (short )?sermon is taken from/.test(tx(x))
        && !/^This article was made available on the Internet/.test(tx(x)));
      // the sermon's original title (a heading before the text) is dropped; the chapter title stands
      while (isH(c.blocks[0]) && !/^Section/i.test(c.blocks[0].text)) c.blocks.shift();
      // "MATT. 13:24-30: Another parable…" → sig
      const k = c.blocks.findIndex((x) => typeof x === 'string' && /^(\d )?[A-Za-z]+\.? ?[0-9xivl]+[.:]\s?[0-9][0-9\-–,]*[.:]\s/.test(x));
      if (k >= 0 && k < 3) {
        const m = c.blocks[k].match(/^((?:\d )?[A-Za-z]+)\.? ?([0-9xivl]+)[.:]\s?([0-9][0-9\-–,]*)[.:]\s+(.*)$/s);
        const bk = BOOK_NAMES[m[1].toUpperCase()] || m[1].toLowerCase().replace(/(^|\s)([a-z])/g, (q, sp, ch) => sp + ch.toUpperCase());
        const chap = /^\d+$/.test(m[2]) ? m[2] : fromRoman(m[2]);
        c.blocks.splice(k, 1);
        c.blocks.unshift({ t: 'sig', text: `“${m[4].trim().replace(/[.\s]+$/, '')}.” — ${bk} ${chap}:${m[3].replace(/-/g, '–')}` });
      }
      c.blocks = c.blocks.map((x) => (isH(x) ? { t: 'h', text: x.text.replace(/:$/, '').replace(/ & /g, ' and ').replace(/^SECTION/, 'Section') } : x));
    }
    return chs;
  },
});

// ── The Epistles of St. Peter and St. Jude (Gillett, 1859) ──
BOOKS.push({
  id: 'luther-epistles-of-peter-and-jude', title: 'The Epistles of St. Peter and St. Jude Preached and Explained', year: 1523, category: 'reformer',
  description: 'Luther’s exposition of First and Second Peter and Jude, preached at Wittenberg in 1522–1524, which he held up as true gospel: faith in Christ and the fruits of a Christian life. In E. H. Gillett’s translation of 1859.',
  source: page('stpeter_stjude'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('stpeter_stjude'), ['--level', '2', '--min-chars', '0']);
    for (const c of chs) {
      c.title = c.title.replace(/^The First General Epistle of St\. Peter: /, '1 Peter: ').replace(/^The Second Epistle General: /, '2 Peter: ')
        .replace(/^The Epistle of Saint Jude$/, 'The Epistle of St. Jude').replace(/: Chapter ([IVX]+)\.?$/, ', Chapter $1');
      // Gillett's footnotes (a quote block beginning "*") and their markers
      c.blocks = c.blocks.filter((x) => !(typeof x !== 'string' && x.t === 'q' && /^\*/.test(x.text)))
        .filter((x) => !(isH(x) && /^(The (First|Second) Epistle General|St\. Peter|Saint Jude|Of)$/i.test(x.text)) && !/^OF$/.test(tx(x)))
        .map((x) => (typeof x === 'string' && /^PRINTED AT WITTEMBERG BY HANS LUFFT/.test(x) ? 'Printed at Wittemberg by Hans Lufft, 1524.' : x));
      mapText([c], (t) => t.replace(/(\S)\*+(?=[\s,.;:)]|$)/g, '$1'));
    }
    return chs;
  },
});

// ── Table Talk (Hazlitt, 1848) ──
BOOKS.push({
  id: 'luther-table-talk', title: 'Table Talk', year: 1566, category: 'reformer',
  description: 'Luther’s sayings at his table, gathered by his friends and students — on God’s Word, Christ, prayer, the law and the gospel, preaching, temptation, the devil, death and much besides — with Captain Henry Bell’s story of the book’s survival. In William Hazlitt’s translation of 1848.',
  source: page('tabletalk'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('tabletalk'), ['--level', '2', '--min-chars', '0']);
    const out = [];
    for (const c of chs) {
      if (c.title === 'A Copy of the Order from the House of Commons' && out.length && out[out.length - 1].title === 'Introduction') {
        out[out.length - 1].blocks.push({ t: 'h', text: c.title }, ...c.blocks);
        continue;
      }
      c.title = c.title.replace(/God’ Word/, 'God’s Word').replace(/Lord’ Supper/, 'Lord’s Supper').replace(/\.$/, '');
      // a numeral printed as its own heading ("CXXXVII") goes in front of its paragraph
      const blocks = [];
      for (let i = 0; i < c.blocks.length; i++) {
        const x = c.blocks[i];
        if (isH(x) && /^[CDLXVI]+\.?$/i.test(x.text.trim()) && typeof c.blocks[i + 1] === 'string') {
          let n = x.text.trim().replace(/\.$/, '').toUpperCase();
          n = { CXLL: 'CXLI', CXLC: 'CXLV' }[n] || n; // misprints in the e-text
          blocks.push(`${n}. ${c.blocks[i + 1]}`);
          i++;
          continue;
        }
        if (isH(x) && normTitle(x.text) === normTitle(c.title)) continue;
        blocks.push(x);
      }
      c.blocks = blocks;
      out.push(c);
    }
    for (const c of out) {
      c.blocks = c.blocks.map((x) => (isH(x) && /^“Captain henry bell’s narrative:?$/i.test(x.text) ? { t: 'h', text: 'Captain Henry Bell’s Narrative' }
        : isH(x) && /^Grace and peace from God/.test(x.text) ? x.text : x))
        .filter((x) => !(isH(x) && /^On Sicknesses, and of the Causes/.test(x.text)));
    }
    return out;
  },
});

// ── Commentary on Galatians (Graebner, 1939; copyright not renewed) ──
BOOKS.push({
  id: 'luther-commentary-on-galatians', title: 'A Commentary on St. Paul’s Epistle to the Galatians', year: 1535, category: 'reformer',
  description: 'Luther’s lectures on Galatians, the epistle he called his own — on justification by faith alone, the law and the gospel, and Christian liberty — the book John Bunyan prized above all others except the Bible. In Theodore Graebner’s abridged translation of 1939.',
  source: page('galatians'),
  build(spec) {
    const chs = convertCcel(spec.id, lutherSrc('galatians'), ['--level', '1', '--min-chars', '0']);
    for (const c of chs) {
      c.title = c.title.replace(/^Preface$/, 'Translator’s Preface').replace(/^From Luther’s Introduction, 1538$/, 'From Luther’s Introduction (1538)');
      c.title = c.title.replace(/^Chapter [IVX]+\. Galatians (\d)$/, 'Galatians $1');
      c.blocks = c.blocks.filter((x) => !(isH(x) && (/^chapter [ivx]+$/i.test(x.text) || normTitle(x.text) === normTitle(c.title))));
    }
    // Luther's one-sentence introduction stands at the head of chapter 1
    const k = chs.findIndex((c) => c.title.startsWith('From Luther’s Introduction'));
    if (k >= 0 && chs[k + 1]) {
      chs[k + 1].blocks.unshift({ t: 'h', text: 'From Luther’s Introduction, 1538' }, { t: 'q', text: tx(chs[k].blocks[0]) }, ...chs[k].blocks.slice(1));
      chs.splice(k, 1);
    }
    return chs;
  },
});

// ═════════════════════════════════ run ═════════════════════════════════
for (const spec of BOOKS) {
  if (ONLY && !ONLY.includes(spec.id)) continue;
  console.log(`• ${spec.id}`);
  const chapters = spec.build(spec);
  writeBook({ ...spec, chapters });
}
console.log(`\n${written.length} book(s) written to ${OUT_DIR}`);
