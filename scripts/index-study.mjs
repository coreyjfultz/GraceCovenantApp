/**
 * Study indexes for the Sermon Workshop, built by scripts/build-content-index.mjs:
 *
 *   content/study/mentions/<BOOK>/<ch>.dat      every paragraph in the library, the commentaries and the
 *                                               devotionals that cites a verse of that Bible book
 *   content/study/doctrines-by-verse/<BOOK>.dat the doctrines tied to each verse
 *   content/study/doctrines/<id>.dat            for each doctrine: chapters that treat it, chapters that
 *                                               discuss it, and the verses most cited with it
 *
 * A chapter's mentions: [[verse, endVerse, kind, source, location, snippet], …] (verse 0: the whole chapter).
 *   kind     s = a sermon or exposition on this text · p = a confession or catechism proof text
 *            c = a commentary (on another verse) · d = a devotional reading · m = a mention in a book
 *   source   "b:<library id>" · "c:<commentary id>" · "d:<devotional id>"
 *   location book [chapter, block] · commentary [BOOK, chapter, verse, block key] · devotional [month, day, period, block]
 *
 * A doctrine is tied to a verse when (a) a confession or catechism paragraph on that doctrine cites
 * the verse as a proof text, or (b) the writers in the library, citing the verse, keep talking about
 * that doctrine more than they usually do (the paragraph uses its terms), or a commentary on the
 * verse does.
 *
 *   content/study/doctrine-places/<BOOK>/<ch>.dat  for each verse and doctrine, the places behind the tie:
 *                                               { verse: { doctrine: [[source, location, snippet?], …] } }
 *                                               (a snippet only for a commentary's note on the verse, which
 *                                               isn't among the verse's mentions), so a doctrine opened from
 *                                               a passage can show just the paragraphs where the two meet
 */
import fs from 'node:fs';
import path from 'node:path';

// Whole-library paragraph counts per verse are large; keep the snippet short.
const SNIP_BEFORE = 90;
const SNIP_AFTER = 150;
const MAX_RANGE = 12; // a reference to more verses than this counts toward doctrine for none of them
const KEEP_DOCTRINES = 10;
const KEEP_PLACES = 25; // places kept for each verse and doctrine

const textOf = (bl) => (typeof bl === 'string' ? bl : bl.text ?? '');
const clean = (s) => s.replace(/\s+/g, ' ').trim();

function snippet(text, index, length) {
  let a = Math.max(0, index - SNIP_BEFORE);
  let b = Math.min(text.length, index + length + SNIP_AFTER);
  if (a > 0) {
    const sp = text.indexOf(' ', a);
    if (sp > 0 && sp < index) a = sp + 1;
  }
  if (b < text.length) {
    const sp = text.lastIndexOf(' ', b);
    if (sp > index + length) b = sp;
  }
  return (a > 0 ? '…' : '') + clean(text.slice(a, b)) + (b < text.length ? '…' : '');
}

export function buildStudyIndexes({ C, catalog, commentaries, devotionals, findReferences, isProof }) {
  const out = path.join(C, 'study');
  fs.rmSync(out, { recursive: true, force: true });
  const doctrineFile = path.join(C, 'doctrines.json');
  if (!fs.existsSync(doctrineFile)) return null;
  const { doctrines } = JSON.parse(fs.readFileSync(doctrineFile, 'utf8'));
  const D = doctrines.map((d) => ({
    id: d.id,
    terms: new RegExp(d.terms.join('|'), 'i'),
    termsG: new RegExp(d.terms.join('|'), 'gi'),
    heads: new RegExp((d.heads ?? d.terms).join('|'), 'i'),
  }));

  const mentions = {}; // BOOK → chapter → entries
  const seen = new Set();
  const cooc = {}; // BOOK → "c:v" → { n, d: { id: count }, p: { id: places } }  paragraphs citing the verse, and those also on a doctrine
  const proof = {}; // BOOK → "c:v" → Map(doctrine → places)
  const docFreq = Object.fromEntries(D.map((d) => [d.id, 0])); // paragraphs with a reference that use the doctrine
  let refParagraphs = 0;
  const treat = Object.fromEntries(D.map((d) => [d.id, []])); // [src, loc, title]
  const discuss = Object.fromEntries(D.map((d) => [d.id, new Map()])); // "src|ch" → { src, loc, n, s }
  const docVerses = Object.fromEntries(D.map((d) => [d.id, new Map()])); // "BOOK.c.v" → n
  let total = 0;

  // Verse counts from the KJV, to drop misread references ("Exod. xxix. 86").
  const verseCount = {};
  const kjv = path.join(C, 'bible', 'kjv', 'books');
  if (fs.existsSync(kjv)) {
    for (const f of fs.readdirSync(kjv).filter((f) => f.endsWith('.json'))) {
      verseCount[f.replace('.json', '')] = JSON.parse(fs.readFileSync(path.join(kjv, f), 'utf8')).chapters.map((c) => c.length);
    }
  }
  let dropped = 0;
  const valid = (r) => {
    const counts = verseCount[r.book];
    if (!counts) return true;
    const n = counts[r.chapter - 1];
    if (!n || (r.verse && r.verse > n)) return false;
    if (r.endVerse && !r.endChapter && r.endVerse > n) r.endVerse = n;
    return true;
  };
  const addMention = (r, kind, src, loc, snip) => {
    if (!valid(r)) {
      dropped++;
      return;
    }
    const key = `${r.book}|${r.chapter}|${r.verse ?? 0}|${src}|${loc.join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    ((mentions[r.book] ??= {})[r.chapter] ??= []).push([r.verse ?? 0, r.endChapter ? 0 : r.endVerse ?? 0, kind, src, loc, snip]);
    total++;
  };
  const versesOf = (r) => {
    if (!r.verse || r.endChapter) return [];
    const last = r.endVerse ?? r.verse;
    if (last - r.verse + 1 > MAX_RANGE) return [];
    return Array.from({ length: last - r.verse + 1 }, (_, i) => `${r.chapter}:${r.verse + i}`);
  };
  const doctrinesIn = (text) => D.filter((d) => d.terms.test(text));
  const addPlace = (list, place) => {
    if (list.length < KEEP_PLACES && !list.some((x) => x[0] === place[0] && x[1].join() === place[1].join())) list.push(place);
  };
  /** A paragraph's references and its doctrines, for the verse ↔ doctrine counts. placeFor(d): where it is. */
  const tally = (found, docs, placeFor) => {
    let refs = found;
    if (!refs.length) return;
    refParagraphs++;
    for (const d of docs) docFreq[d.id]++;
    refs = refs.filter(valid);
    const keys = new Set();
    for (const r of refs) for (const k of versesOf(r)) keys.add(`${r.book}|${k}`);
    for (const bk of keys) {
      const [book, k] = bk.split('|');
      const cell = ((cooc[book] ??= {})[k] ??= { n: 0, d: {}, p: {} });
      cell.n++;
      for (const d of docs) {
        cell.d[d.id] = (cell.d[d.id] ?? 0) + 1;
        addPlace((cell.p[d.id] ??= []), placeFor(d));
      }
    }
    for (const d of docs) {
      for (const r of refs) {
        if (!r.verse) continue;
        const k = `${r.book}.${r.chapter}.${r.verse}`;
        docVerses[d.id].set(k, (docVerses[d.id].get(k) ?? 0) + 1);
      }
    }
  };
  const noteDiscussion = (docs, text, src, loc) => {
    for (const d of docs) {
      const key = `${src}|${loc.slice(0, -1).join(',')}`;
      const cur = discuss[d.id].get(key);
      if (cur) cur.n++;
      else {
        d.termsG.lastIndex = 0;
        const m = d.termsG.exec(text);
        discuss[d.id].set(key, { src, loc, n: 1, s: snippet(text, m?.index ?? 0, m?.[0].length ?? 0) });
      }
    }
  };

  // ── library books ──
  const libDir = path.join(C, 'library');
  for (const b of catalog) {
    let book;
    try {
      book = JSON.parse(fs.readFileSync(path.join(libDir, `${b.id}.book`), 'utf8'));
    } catch {
      continue;
    }
    const src = `b:${b.id}`;
    const confessional = b.category === 'confession' || b.category === 'catechism';
    book.chapters.forEach((ch, ci) => {
      const blocks = ch.blocks ?? [];
      // A sermon's text: the "sig" line at its head, or a reference in the chapter title ("Romans 8:28").
      const sigAt = blocks.slice(0, 4).findIndex((bl) => typeof bl !== 'string' && bl.t === 'sig');
      const textRefs = [
        ...findReferences(ch.title ?? ''),
        ...(sigAt >= 0 ? findReferences(textOf(blocks[sigAt])) : []),
      ];
      const context = textRefs[0] ?? null;
      for (const r of textRefs) addMention(r, 's', src, [ci, Math.max(sigAt, 0)], clean(ch.title ?? ''));
      if (b.category !== 'hymns') {
        for (const d of D) if (d.heads.test(ch.title ?? '')) treat[d.id].push([src, [ci, 0], clean(ch.title)]);
      }
      let heading = '';
      let statement = '';
      blocks.forEach((bl, bi) => {
        const text = textOf(bl);
        if (!text) return;
        const isHead = typeof bl !== 'string' && bl.t === 'h';
        if (isHead) {
          heading = text;
          if (b.category !== 'hymns' && text.length < 160) {
            for (const d of D) if (d.heads.test(text)) treat[d.id].push([src, [ci, bi], clean(text)]);
          }
        }
        if (bi === sigAt) return;
        const refs = findReferences(text, context);
        const proofLine = confessional && isProof(text);
        if (confessional && !proofLine) statement = text;
        const docs = isHead ? [] : doctrinesIn(text);
        for (const r of refs) addMention(r, confessional ? 'p' : 'm', src, [ci, bi], snippet(text, r.index, r.text.length));
        if (confessional && refs.length) {
          // The doctrine a proof text proves: the statement it is under, its heading and chapter.
          const about = doctrinesIn([ch.title, heading, proofLine ? statement : text].join(' \n '));
          for (const r of refs.filter(valid)) {
            for (const k of versesOf(r)) {
              const m = ((proof[r.book] ??= {})[k] ??= new Map());
              for (const d of about) {
                if (!m.has(d.id)) m.set(d.id, []);
                addPlace(m.get(d.id), [src, [ci, bi]]);
              }
            }
          }
        }
        if (!confessional) tally(refs, docs, () => [src, [ci, bi]]);
        if (docs.length && b.category !== 'hymns') noteDiscussion(docs, text, src, [ci, bi]);
      });
    });
  }

  // ── commentaries ──
  for (const c of commentaries) {
    for (const bookCode of c.books) {
      let cb;
      try {
        cb = JSON.parse(fs.readFileSync(path.join(C, 'commentaries', c.id, `${bookCode}.cmt`), 'utf8'));
      } catch {
        continue;
      }
      const src = `c:${c.id}`;
      const byChapter = new Map();
      for (const e of cb.entries ?? []) {
        // Block keys as the commentary screen counts them: entry's place in its chapter × 10000 + block.
        const list = byChapter.get(e.chapter) ?? cb.entries.filter((x) => x.chapter === e.chapter || (x.chapter < e.chapter && (x.endChapter ?? x.chapter) >= e.chapter));
        byChapter.set(e.chapter, list);
        const place = list.indexOf(e);
        const self = e.verse > 0 ? { book: bookCode, chapter: e.chapter, verse: e.verse, endVerse: e.endChapter ? undefined : e.endVerse } : null;
        const entryDocs = new Map(); // doctrine → [block, text] where the note first speaks of it
        (e.blocks ?? []).forEach((bl, bi) => {
          const text = textOf(bl);
          if (!text) return;
          const docs = doctrinesIn(text);
          docs.forEach((d) => entryDocs.has(d.id) || entryDocs.set(d.id, [bi, text]));
          const refs = findReferences(text, self ?? { book: bookCode, chapter: e.chapter });
          const loc = [bookCode, e.chapter, e.verse, place * 10000 + bi];
          for (const r of refs) {
            // A commentary citing the very verse it is commenting on isn't news.
            if (self && r.book === self.book && r.chapter === self.chapter && r.verse >= self.verse && r.verse <= (self.endVerse ?? self.verse)) continue;
            addMention(r, 'c', src, loc, snippet(text, r.index, r.text.length));
          }
        });
        // What a commentary on this verse talks about counts toward the verse's doctrines.
        if (self && entryDocs.size) {
          const docs = D.filter((d) => entryDocs.has(d.id));
          tally([{ ...self, index: 0, text: '' }], docs, (d) => {
            const [bi, text] = entryDocs.get(d.id);
            d.termsG.lastIndex = 0;
            const m = d.termsG.exec(text);
            return [src, [bookCode, e.chapter, e.verse, place * 10000 + bi], snippet(text, m?.index ?? 0, m?.[0].length ?? 0)];
          });
        }
      }
    }
  }

  // ── devotionals ──
  const periods = ['morning', 'evening'];
  for (const d of devotionals) {
    for (const month of d.months) {
      const file = JSON.parse(fs.readFileSync(path.join(C, 'devotionals', d.id, `${String(month).padStart(2, '0')}.json`), 'utf8'));
      for (const e of file.entries ?? []) {
        const textRef = findReferences(String(e.reference ?? ''))[0] ?? null;
        (e.blocks ?? []).forEach((bl, bi) => {
          const text = textOf(bl);
          const refs = findReferences(text, textRef);
          const docs = doctrinesIn(text);
          for (const r of refs) addMention(r, 'd', `d:${d.id}`, [e.month, e.day, Math.max(0, periods.indexOf(e.period)), bi], snippet(text, r.index, r.text.length));
          tally(refs, docs, () => [`d:${d.id}`, [e.month, e.day, Math.max(0, periods.indexOf(e.period)), bi]]);
        });
      }
    }
  }

  // ── write: mentions ──
  const write = (dir, name, data) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  };
  const rank = { s: 0, p: 1, c: 2, d: 3, m: 4 };
  // One file per chapter: a sermon on Psalm 23 downloads Psalm 23's mentions, not all 150 psalms'.
  const files = { mentions: [], byVerse: [], places: [], doctrines: [] };
  for (const [book, chapters] of Object.entries(mentions)) {
    for (const [c, list] of Object.entries(chapters)) {
      list.sort((a, b) => a[0] - b[0] || rank[a[2]] - rank[b[2]]);
      write(path.join(out, 'mentions', book), `${c}.dat`, list);
      files.mentions.push(`${book}.${c}`);
    }
  }

  // ── write: doctrines by verse ──
  // Score: how much more often the doctrine comes up beside this verse than in cited paragraphs at large.
  const prior = Object.fromEntries(D.map((d) => [d.id, Math.max(docFreq[d.id], 1) / Math.max(refParagraphs, 1)]));
  let tied = 0;
  const books = new Set([...Object.keys(cooc), ...Object.keys(proof)]);
  for (const book of books) {
    const map = {};
    const placeMap = {}; // chapter → verse → doctrine → places
    const keys = new Set([...Object.keys(cooc[book] ?? {}), ...Object.keys(proof[book] ?? {})]);
    for (const k of keys) {
      const cell = cooc[book]?.[k] ?? { n: 0, d: {}, p: {} };
      const conf = proof[book]?.[k] ?? new Map();
      const scored = [];
      for (const d of D) {
        const n = cell.d[d.id] ?? 0;
        const inConf = conf.has(d.id);
        const lift = cell.n ? n / (cell.n * prior[d.id]) : 0;
        if (!inConf && (n < 2 || lift < 1.6)) continue;
        const score = (inConf ? 6 : 0) + (n ? n * Math.log2(Math.max(lift, 1)) : 0);
        const places = [...(conf.get(d.id) ?? [])];
        for (const x of cell.p[d.id] ?? []) addPlace(places, x);
        scored.push([d.id, Math.round(score * 10) / 10, n, inConf ? 1 : 0]);
        if (places.length) {
          const [c, v] = k.split(':');
          (((placeMap[c] ??= {})[v] ??= {})[d.id] = places);
        }
      }
      scored.sort((a, b) => b[1] - a[1]);
      if (scored.length) {
        map[k] = [cell.n, ...scored.slice(0, KEEP_DOCTRINES)];
        tied++;
      }
    }
    write(path.join(out, 'doctrines-by-verse'), `${book}.dat`, map);
    files.byVerse.push(book);
    for (const [c, verses] of Object.entries(placeMap)) {
      write(path.join(out, 'doctrine-places', book), `${c}.dat`, verses);
      files.places.push(`${book}.${c}`);
    }
  }

  // ── write: each doctrine ──
  for (const d of D) {
    const chapters = [...discuss[d.id].values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 400).map((x) => [x.src, x.loc, x.n, x.s]);
    const verses = [...docVerses[d.id].entries()].sort((a, b) => b[1] - a[1]).slice(0, 120);
    write(path.join(out, 'doctrines'), `${d.id}.dat`, { treat: treat[d.id].slice(0, 400), chapters, verses });
    files.doctrines.push(d.id);
  }

  return { mentions: total, dropped, verseDoctrines: tied, files };
}
