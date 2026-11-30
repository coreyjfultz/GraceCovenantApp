#!/usr/bin/env node
/**
 * Build C. H. Spurgeon's "The Treasury of David" (1869–1885, public domain) as a
 * verse-keyed commentary on the Psalms. Output follows docs/CONTENT_FORMAT.md → "Commentaries":
 *
 *   content/commentaries/spurgeon-treasury/meta.json
 *   content/commentaries/spurgeon-treasury/PSA.cmt      (JSON, minified)
 *
 * ── Sources ────────────────────────────────────────────────────────────────
 * Primary (clean, structured HTML of the whole Treasury, proofread edition of the
 * Spurgeon Archive / Pilgrim Publications text):
 *   https://www.blueletterbible.org/Comm/spurgeon_charles/tod/ps001.cfm … ps150.cfm
 *   Psalm 119 is split into an introduction page and 22 stanza pages:
 *   https://www.blueletterbible.org/Comm/spurgeon_charles/tod/ps119_00.cfm
 *   https://www.blueletterbible.org/Comm/spurgeon_charles/tod/ps119_001-008.cfm … ps119_169-176.cfm
 * Fallback (Blue Letter Bible has no Psalm 82 page — it redirects — so it comes from here):
 *   https://archive.spurgeon.org/treasury/ps082.php   (The Spurgeon Archive)
 * Cross-check: the Spurgeon Archive pages ps001.php … ps150.php (no Psalm 119 there) are used
 * with --crosscheck to compare the amount of text per psalm.
 *
 * ── What is kept ───────────────────────────────────────────────────────────
 * Per psalm:
 *   verse 0  "Introduction": Spurgeon's TITLE / SUBJECT / DIVISION material, followed by the
 *            Explanatory Notes and Hints on the whole psalm / its title ({t:"h"}-headed).
 *   verse N  one entry per stretch of Spurgeon's EXPOSITION ("Verse 3", "Verses 4–6", …; a
 *            stretch runs up to the next verse he expounds, so every verse is covered). After
 *            the exposition come {t:"h"} sections "Explanatory Notes and Quaint Sayings" and
 *            "Hints to the Village Preacher" holding the notes/hints that begin in that stretch.
 *   Psalm 119 additionally has one entry per stanza (e.g. "Aleph — Verses 1–8") for
 *   Spurgeon's introduction to each group of eight verses.
 * Dropped: "Other Works" bibliographies, navigation, page chrome. Footnotes are kept as
 * "[n] …" paragraphs at the end of the entry that cites them.
 *
 * ── Usage ──────────────────────────────────────────────────────────────────
 *   node scripts/content/build-treasury.mjs [--raw <dir>] [--refresh] [--crosscheck] [--pretty]
 *     --raw   directory for downloaded pages (default $TREASURY_RAW_DIR or <os tmpdir>/raw-treasury)
 *             Missing pages are downloaded with curl (≈0.7 s apart); present ones are reused.
 * Raw files are untrusted data: they are only read as text and parsed; nothing in them is executed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = path.join(ROOT, 'content', 'commentaries', 'spurgeon-treasury');
const KJV_PSA = path.join(ROOT, 'content', 'bible', 'kjv', 'books', 'PSA.json');
const BLB = 'https://www.blueletterbible.org/Comm/spurgeon_charles/tod/';
const ARCHIVE = 'https://archive.spurgeon.org/treasury/';
const NO_BLB = new Set([82]); // BLB redirects these to its index page
const STANZAS = ['Aleph', 'Beth', 'Gimel', 'Daleth', 'He', 'Vau', 'Zain', 'Cheth', 'Teth', 'Jod', 'Caph',
  'Lamed', 'Mem', 'Nun', 'Samech', 'Ain', 'Pe', 'Tzaddi', 'Koph', 'Resh', 'Schin', 'Tau'];

// ─────────────── args ───────────────
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const RAW = path.resolve(opt('--raw', process.env.TREASURY_RAW_DIR || path.join(os.tmpdir(), 'raw-treasury')));
const REFRESH = flag('--refresh');
const PRETTY = flag('--pretty');

const kjv = JSON.parse(fs.readFileSync(KJV_PSA, 'utf8'));
const verseCount = (c) => kjv.chapters[c - 1].length;
const pad3 = (n) => String(n).padStart(3, '0');
const warnings = [];
const warn = (m) => warnings.push(m);

// ─────────────── download ───────────────
function fetchTo(url, file) {
  if (!REFRESH && fs.existsSync(file) && fs.statSync(file).size > 1000) return true;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    execFileSync('curl', ['-sS', '-f', '-A', 'Mozilla/5.0 (content build script)', '-o', file, url], { stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync('sleep', ['0.7']);
    return true;
  } catch (e) {
    warn(`download failed: ${url}`);
    return false;
  }
}
const blbPages = (c) => c === 119
  ? ['ps119_00.cfm', ...STANZAS.map((_, i) => `ps119_${pad3(i * 8 + 1)}-${pad3(i * 8 + 8)}.cfm`)]
  : [`ps${pad3(c)}.cfm`];
const blbFile = (p) => path.join(RAW, 'blb', `${p}.html`);
const archFile = (c) => path.join(RAW, 'archive', `ps${pad3(c)}.php.html`);

// ─────────────── text helpers ───────────────
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', para: '¶', sect: '§',
  dagger: '†', Dagger: '‡', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', times: '×', shy: '', copy: '©',
  aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', szlig: 'ß', ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', pound: '£' };
const ACC = { grave: '̀', acute: '́', circ: '̂', tilde: '̃', uml: '̈', ring: '̊' };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') {
      let n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (n >= 128 && n < 160) n = { 133: 0x2026, 145: 0x2018, 146: 0x2019, 147: 0x201c, 148: 0x201d, 150: 0x2013, 151: 0x2014 }[n] ?? n; // cp1252
      return n ? String.fromCodePoint(n) : '';
    }
    if (e in NAMED) return NAMED[e];
    const a = /^([a-zA-Z])(grave|acute|circ|tilde|uml|ring)$/.exec(e);
    if (a) return (a[1] + ACC[a[2]]).normalize('NFC');
    return m;
  });
}
/** A few pages (e.g. Psalm 84) hold UTF-8 that was decoded as Latin-1 and re-encoded: undo that per run. */
function fixMojibake(s) {
  return s.replace(/[\u0080-\u00ff]{2,}/g, (run) => {
    const t = Buffer.from(run, 'latin1').toString('utf8');
    return t.includes('\uFFFD') ? run : t;
  }).replace(/([Qq]u)\uFFFD/g, '$1æ')
    // Leftover C1 controls are Hebrew letters whose lead byte (0xD7) was lost: D7 xx → U+05C0 + (xx − 0x80).
    .replace(/[\u0080-\u009f]/g, (c) => String.fromCharCode(0x05c0 + c.charCodeAt(0) - 0x80));
}
function clean(html) {
  let s = html
    .replace(/<a\b[^>]*\bhref="#footnotes"[^>]*>\s*<sup>\s*([^<]*?)\s*<\/sup>\s*<\/a>/gi, '[$1]')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{(\d+)\}/g, '[$1]')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  s = fixMojibake(decode(s));
  if (/&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(s)) s = decode(s);     // a few entities are double-encoded in the source
  // Broken tags in the source ("…brother./p>", "thdiv>Hebrews", "Verse 9.<—"): drop the debris.
  s = s.replace(/\bthdiv>/g, 'the ').replace(/<?\.?\/?\b(?:p|i|b|div)>|\/>/g, '').replace(/[<>]/g, '');
  s = s.replace(/[­​]/g, '').replace(/[\s ]+/g, ' ').trim();
  return s;
}
const lines = (html) => html.split(/<br\s*\/?>/i).map(clean).filter(Boolean);

// ─────────────── tiny HTML block scanner ───────────────
/** Find the end index of the element whose opening tag starts at `i` (same-name nesting aware). */
function elementEnd(s, i, tag) {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = i;
  let depth = 0, m;
  while ((m = re.exec(s))) {
    if (m[0].endsWith('/>')) { if (depth === 0) return re.lastIndex; continue; }
    depth += m[1] ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return s.length;
}
/** Split HTML into top-level elements of interest: {tag, attrs, inner, outer}. */
function topElements(s) {
  const out = [];
  const re = /<(p|div|blockquote|h[1-6]|table|hr|pre)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(s))) {
    const tag = m[1].toLowerCase();
    if (tag === 'hr') { out.push({ tag, attrs: m[2], inner: '' }); continue; }
    const end = elementEnd(s, m.index, tag);
    const outer = s.slice(m.index, end);
    const inner = outer.slice(m[0].length).replace(new RegExp(`</${tag}>\\s*$`, 'i'), '');
    out.push({ tag, attrs: m[2], inner });
    re.lastIndex = end;
  }
  return out;
}

// ─────────────── front-ends → uniform block stream ───────────────
// Stream items: {k:'sec', name:'intro'|'expo'|'notes'|'hints'|'skip'|'fn', range?:[s,e], label?}
//               {k:'p', text, lead} (lead = text of a leading <b>/<i>, for marker detection)
//               {k:'v'|'q'|'attr', text}   {k:'fndef', n, text}
function leadText(html) {
  const m = /^\s*<(b|i|strong|em)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(html);
  return m ? clean(m[2]) : '';
}
function pushPara(out, html) {
  if (/<br\s*\/?>/i.test(html)) {
    const ls = lines(html);
    if (ls.length > 1 && ls.every((l) => l.length <= 100)) { ls.forEach((t) => out.push({ k: 'v', text: t })); return; }
    if (ls.length > 1) {
      ls.forEach((t, i) => out.push({ k: 'p', text: t, lead: i === 0 ? leadText(html) : '' }));
      return;
    }
  }
  const text = clean(html);
  if (/^(Psalm|Psa) \d+:\d+(\s*[-–]\s*\d+)?$/.test(text)) return;   // bare reference line under a heading
  if (text) out.push({ k: 'p', text, lead: leadText(html) });
}
function sectionFromId(id, heading) {
  let m;
  if ((m = /^(exposition|explanatory|hints|notes|works)(?:_(\d+)(?:_(\d+)(?:-(\d+))?)?)?[a-z]*$/.exec(id))) {
    const name = { exposition: 'expo', explanatory: 'notes', notes: 'notes', hints: 'hints', works: 'skip' }[m[1]];
    if (m[1] === 'notes') return { k: 'sec', name, range: [0, 0], label: 'Whole Psalm' };
    let range = m[3] ? [+m[3], +(m[4] ?? m[3])] : null;
    const h = /VERSES (\d+) (?:TO|-) (\d+)/i.exec(heading ?? '');   // "SPECIAL NOTES ON VERSES 33 to 40."
    if (range && h && name !== 'expo') range = [+h[1], +h[2]];
    return { k: 'sec', name, range };
  }
  if (id === 'footnotes') return { k: 'sec', name: 'fn' };
  return heading ? null : { k: 'sec', name: 'skip' };
}
function blbStream(html, page) {
  const a = html.indexOf('<h1>C. H. Spurgeon');
  let b = html.indexOf('<div class="row contextNav', a);
  if (a < 0 || b < 0) throw new Error(`unexpected page layout: ${page}`);
  const body = html.slice(html.indexOf('</h1>', a) + 5, b);
  const out = [{ k: 'sec', name: 'intro' }];
  let inFn = false;
  const walk = (els) => { for (const el of els) {
    const id = /\bid="([^"]*)"/.exec(el.attrs)?.[1] ?? '';
    const cls = /\bclass="([^"]*)"/.exec(el.attrs)?.[1] ?? '';
    if (/^h[2-6]$/.test(el.tag)) {
      if (cls.includes('title') && !id) continue;            // "Psalm 23" page title
      const sec = id ? sectionFromId(id, clean(el.inner)) : null;
      if (sec) { out.push(sec); inFn = sec.name === 'fn'; continue; }
      const t = clean(el.inner);
      if (t) out.push({ k: 'h', text: t });
      continue;
    }
    if (el.tag === 'hr') continue;
    if (el.tag === 'div' && (id === 'tod_nav' || /href="#(exposition|explanatory)/.test(el.inner))) continue;
    if (el.tag === 'div' && cls === 'title') continue;
    if (el.tag === 'div' && cls.includes('tod_authorRepos')) { const t = clean(el.inner); if (t) out.push({ k: 'attr', text: t }); continue; }
    if (el.tag === 'div' && cls.includes('tod_str1') || el.tag === 'table') {
      for (const row of el.inner.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? []) {
        const cells = (row.match(/<td\b[\s\S]*?<\/td>/gi) ?? []).map(clean).filter(Boolean);
        if (cells.length) out.push({ k: 'v', text: cells.join(' ') });
      }
      continue;
    }
    if (el.tag === 'blockquote') {
      const parts = topElements(el.inner).filter((e) => e.tag === 'p');
      const chunks = parts.length ? parts.map((p) => p.inner) : [el.inner];
      const poetry = cls.includes('poetry') || cls.includes('verse') || /<br\s*\/?>/i.test(el.inner);
      for (const c of chunks) {
        if (poetry) lines(c).forEach((t) => out.push({ k: 'v', text: t }));
        else { const t = clean(c); if (t) out.push({ k: 'q', text: t }); }
      }
      continue;
    }
    if (el.tag === 'div' || el.tag === 'pre') {             // hint-list etc.: recurse into its paragraphs
      const inner = topElements(el.inner);
      if (!inner.length) pushPara(out, el.inner); else walk(inner);
      continue;
    }
    if (el.tag === 'p') {
      if (inFn) {
        const m = /^\s*<a\b[^>]*href="#fn([^"]*)"[^>]*>\s*([^<]*?)\.?\s*<\/a>([\s\S]*)$/i.exec(el.inner);
        if (m) { out.push({ k: 'fndef', n: m[1] || m[2], text: clean(m[3]) }); continue; }
      }
      pushPara(out, el.inner);
    }
  } };
  walk(topElements(body));
  if (process.env.TREASURY_DEBUG === page) for (const x of out) console.log(x.k, x.name ?? '', x.range ?? '', (x.text ?? '').slice(0, 70));
  return out;
}
/** The Spurgeon Archive's older HTML (used for Psalm 82 only). */
function archiveStream(html) {
  const a = html.search(/<\/H1>/i);
  const end = html.search(/<A NAME="othe">/i);
  const body = html.slice(a, end > 0 ? end : undefined);
  const parts = body.split(/<A NAME="(expo|expl|hint)">[^<]*<\/A>/i);
  const out = [];
  const names = { expo: 'expo', expl: 'notes', hint: 'hints' };
  const para = (chunk) => {
    chunk = chunk.replace(/<IMG\b[^>]*>/gi, '').replace(/<\/?(CENTER|FONT)\b[^>]*>/gi, '').replace(/<HR\b[^>]*>/gi, '\n\n');
    for (const p of chunk.split(/<P\b[^>]*>|\n\s*\n/i)) {
      if (/HREF="\/treasury\/ps\d+\.php#/i.test(p)) continue;  // section links
      pushPara(out, p.replace(/<\/P>/gi, ''));
    }
  };
  out.push({ k: 'sec', name: 'intro' });
  para(parts[0]);
  for (let i = 1; i < parts.length; i += 2) { out.push({ k: 'sec', name: names[parts[i].toLowerCase()] }); para(parts[i + 1]); }
  return out;
}

// ─────────────── markers ("Verse 3.—", "Verses 4-6.", "Whole Psalm.", "Title.") ───────────────
const VERSE_RE = /^(?:Verses?|Ver\.)\s*(\d+(?:\s*(?:,|-|–|—|and|to|&)\s*\d+)*)/i;
function parseMarker(item, section, chapter) {
  if (item.k !== 'p' || !item.lead) return null;
  const lead = item.lead.replace(/^[“"]/, '');
  let m;
  if ((m = VERSE_RE.exec(lead)) && VERSE_RE.test(item.text)) {
    const nums = m[1].match(/\d+/g).map(Number);
    let s = Math.min(...nums), e = Math.max(...nums);
    const n = verseCount(chapter);
    if (s < 1 || s > n) { warn(`Ps ${chapter} ${section}: marker "${item.text.slice(0, 30)}" outside 1–${n}; kept as text`); return null; }
    if (e > n) { warn(`Ps ${chapter} ${section}: marker "${item.text.slice(0, 30)}" end clamped to ${n}`); e = n; }
    return { s, e };
  }
  if (section === 'expo') return null;
  if ((m = /^(?:The )?whole eight verses,?\s*(\d+)\s*[-–]\s*(\d+)/i.exec(item.text)) && /^(The )?whole eight/i.test(lead)) return { s: +m[1], e: +m[2] };
  if (/^(The )?Whole Psalm\b/i.test(lead) || /^Whole eight verses/i.test(lead)) return { s: 0, e: 0, label: 'Whole Psalm' };
  if (/^Title\b/i.test(lead) && lead.length < 40) return { s: 0, e: 0, label: 'Title' };
  return null;
}

// ─────────────── back-end: stream → entries for one psalm ───────────────
const range = (s, e) => (e > s ? `Verses ${s}–${e}` : `Verse ${s}`);
const NOTES_H = 'Explanatory Notes and Quaint Sayings';
const HINTS_H = 'Hints to the Village Preacher';

function buildPsalm(chapter, stream) {
  const n = verseCount(chapter);
  const intro = [];
  const segs = [];            // exposition stretches {s, e, fixed, title, blocks}
  const groups = [];          // notes/hints groups {kind, s, e, label, blocks}
  const fndefs = new Map();
  let sec = 'intro', secRange = null, cur = null, secSeg = null, preExpo = [];
  const groupFor = (kind, s, e, label) => {
    let g = groups.find((x) => x.kind === kind && x.s === s && x.e === e && x.label === label);
    if (!g) groups.push((g = { kind, s, e, label, blocks: [] }));
    return g;
  };
  for (const it of stream) {
    if (it.k === 'sec') {
      sec = it.name; secRange = it.range ?? null; cur = null; secSeg = null;
      if (sec === 'expo' && secRange) {
        const isStanza = chapter === 119 && secRange[1] > secRange[0];
        const title = isStanza ? `${STANZAS[(secRange[0] - 1) / 8] ?? ''} — ${range(...secRange)}`.replace(/^ — /, '') : range(...secRange);
        cur = secSeg = { s: secRange[0], e: secRange[1], fixed: true, title, blocks: [] };
        segs.push(cur);
      } else if ((sec === 'notes' || sec === 'hints') && secRange) {
        cur = groupFor(sec, secRange[0], secRange[1], it.label ?? null);
      }
      continue;
    }
    if (sec === 'skip') continue;
    if (it.k === 'fndef') { fndefs.set(String(it.n), it.text); continue; }
    if (sec === 'fn') { if (it.k === 'p') warn(`Ps ${chapter}: unparsed footnote "${it.text.slice(0, 40)}"`); continue; }
    const block = it.k === 'p' ? it.text : { t: it.k === 'attr' ? 'attr' : it.k, text: it.text };
    if (sec === 'intro') { intro.push(block); continue; }
    const mk = parseMarker(it, sec, chapter);
    if (sec === 'expo') {
      if (chapter === 119 && secSeg && cur && (secSeg.s - 1) % 8 === 0 && secSeg.e === secSeg.s) {
        // Spurgeon introduces each stanza before (or with a "Verses 9-16.—" lead-in at the top of) the
        // first verse's exposition: give that introduction its own entry spanning the eight verses.
        const s0 = secSeg.s, e0 = s0 + 7;
        const opensStanza = mk ? mk.s === s0 && mk.e === e0 : cur === secSeg && !secSeg.blocks.length;
        if (opensStanza && !segs.some((x) => x.s === s0 && x.e === e0)) {
          cur = { s: s0, e: e0, fixed: true, title: `${STANZAS[(s0 - 1) / 8]} — ${range(s0, e0)}`, blocks: [] };
          segs.splice(segs.indexOf(secSeg), 0, cur);
        } else if (mk && mk.s === s0 && mk.e === s0) cur = secSeg;
      }
      if (mk && !cur?.fixed) {                     // Psalm 119: sections are keyed by their anchors
        const last = segs[segs.length - 1];
        if (last && !last.fixed && last.s === mk.s) { last.e = Math.max(last.e, mk.e); cur = last; }
        else { cur = { s: mk.s, e: mk.e, fixed: false, blocks: [] }; segs.push(cur); }
      }
      if (!cur) { preExpo.push(block); continue; }
      cur.blocks.push(block);
      continue;
    }
    // notes / hints
    if (mk && !(secRange && secRange[0] > 0 && mk.s === 0)) cur = groupFor(sec, mk.s, mk.e, mk.label ?? null);
    if (!cur) cur = groupFor(sec, 0, 0, 'Whole Psalm');
    cur.blocks.push(block);
  }

  // Exposition stretches: fill gaps so every verse is covered by Spurgeon's exposition.
  const flow = segs.filter((x) => !x.fixed);
  if (!segs.length) segs.push({ s: 1, e: n, fixed: false, blocks: [] }), flow.push(segs[0]);
  if (preExpo.length) (flow[0] ?? segs[0]).blocks.unshift(...preExpo);
  for (let i = 0; i < flow.length; i++) {
    const next = flow.slice(i + 1).find((x) => x.s > flow[i].s);
    flow[i].e = Math.max(flow[i].e, next ? next.s - 1 : n);
    if (i === 0 && flow[i].s > 1) { warn(`Ps ${chapter}: exposition starts at verse ${flow[i].s}; stretched back to 1`); flow[i].s = 1; }
  }

  // Attach notes/hints to the exposition stretch where they begin (exact range first, then most specific).
  const home = (g) => {
    const c = segs.filter((x) => x.s <= g.s && g.s <= x.e);
    return c.find((x) => x.s === g.s && x.e === g.e) ?? c.sort((x, y) => y.s - x.s || (x.e - x.s) - (y.e - y.s))[0] ?? null;
  };
  const zero = { notes: [], hints: [] };
  for (const g of groups) {
    if (!g.blocks.length) continue;
    const target = g.s === 0 ? null : home(g);
    if (!target) zero[g.kind].push(g);
    else (target[g.kind] ??= []).push(g);
  }
  const flat = (gs) => gs.flatMap((g) => g.blocks);   // each note keeps its own "Verse 3.—" / "Title.—" lead-in

  const entries = [];
  const introBlocks = [...intro];
  if (zero.notes.length) introBlocks.push({ t: 'h', text: NOTES_H }, ...flat(zero.notes));
  if (zero.hints.length) introBlocks.push({ t: 'h', text: HINTS_H }, ...flat(zero.hints));
  if (introBlocks.length) entries.push({ chapter, verse: 0, title: 'Introduction', blocks: introBlocks });
  segs.forEach((x, i) => {
    const blocks = [...x.blocks];
    if (x.notes) blocks.push({ t: 'h', text: NOTES_H }, ...flat(x.notes));
    if (x.hints) blocks.push({ t: 'h', text: HINTS_H }, ...flat(x.hints));
    if (!blocks.length) return;
    const e = { chapter, verse: x.s };
    if (x.e > x.s) e.endVerse = x.e;
    e.title = x.title ?? range(x.s, x.e);
    e.blocks = blocks;
    e._i = i;
    entries.push(e);
  });

  // Footnotes: "[n] …" at the end of the entry that cites "[n]".
  for (const [k, text] of fndefs) {
    if (/Merriam.Webster/i.test(text)) continue;   // a modern web editor's gloss, not Spurgeon's
    const tag = `[${k}]`;
    const host = entries.find((e) => e.blocks.some((b) => (typeof b === 'string' ? b : b.text).includes(tag))) ?? entries[0];
    host.blocks.push(`${tag} ${text}`);
  }
  return entries;
}

/** Final block cleanup: merge attributions into the paragraph they sign, drop empties. */
function finishBlocks(blocks) {
  const out = [];
  for (const b of blocks) {
    if (typeof b === 'string') { if (b.trim()) out.push(b.trim()); continue; }
    const text = b.text.trim();
    if (!text) continue;
    if (b.t === 'attr') {
      const sig = /^[—–-]/.test(text) ? text.replace(/^[—–-]\s*/, '—') : `—${text}`;
      const prev = out[out.length - 1];
      if (typeof prev === 'string') out[out.length - 1] = `${prev} ${sig}`;
      else out.push(sig);
      continue;
    }
    out.push({ t: b.t, text });
  }
  // A bare lead-in ("Verse 19.—", "Verses 3-5.") followed by its outline: join it to the next paragraph.
  for (let i = out.length - 2; i >= 0; i--) {
    if (typeof out[i] === 'string' && typeof out[i + 1] === 'string' && /^(Verses?\s[\d\s,\-–and]+(\(.*\))?|Whole Psalm|Title)\.?\s*[—:]?$/i.test(out[i]))
      out.splice(i, 2, `${out[i]} ${out[i + 1]}`);
  }
  return out;
}

// ─────────────── main ───────────────
function main() {
  const entries = [];
  const sourceOf = {};
  for (let c = 1; c <= 150; c++) {
    let stream = [];
    if (!NO_BLB.has(c)) {
      for (const p of blbPages(c)) {
        if (!fetchTo(BLB + p, blbFile(p))) throw new Error(`missing ${p}`);
        const html = fs.readFileSync(blbFile(p), 'utf8');
        if (!html.includes('<h1>C. H. Spurgeon')) throw new Error(`${p}: not a Treasury page (redirected?)`);
        const s = blbStream(html, p);
        // Later Psalm 119 stanza pages: what precedes their first section is only the page title.
        if (stream.length) s[0] = { k: 'sec', name: 'skip' };
        stream.push(...s);
      }
      sourceOf[c] = 'blb';
    } else {
      if (!fetchTo(`${ARCHIVE}ps${pad3(c)}.php`, archFile(c))) throw new Error(`missing archive ps${c}`);
      stream = archiveStream(fs.readFileSync(archFile(c), 'latin1'));
      sourceOf[c] = 'archive';
    }
    entries.push(...buildPsalm(c, stream));
  }
  for (const e of entries) e.blocks = finishBlocks(e.blocks);
  const kept = entries.filter((e) => e.blocks.length);
  kept.sort((a, b) => a.chapter - b.chapter || a.verse - b.verse || (a._i ?? -1) - (b._i ?? -1));
  kept.forEach((e) => delete e._i);

  validate(kept);
  if (flag('--crosscheck')) crosscheck(kept);

  const cmt = { book: 'PSA', source: 'https://www.blueletterbible.org/Comm/spurgeon_charles/tod/ps001.cfm', license: 'public-domain', entries: kept };
  const meta = {
    id: 'spurgeon-treasury',
    title: 'The Treasury of David',
    shortTitle: 'Spurgeon',
    author: 'C. H. Spurgeon',
    year: 1869,
    description: 'Spurgeon’s verse-by-verse exposition of all 150 Psalms (1869–1885), with his “Explanatory Notes and Quaint Sayings” gathered from other writers and his “Hints to the Village Preacher”.',
    source: 'https://www.blueletterbible.org/commentaries/spurgeon_charles/',
    license: 'public-domain',
    books: ['PSA'],
  };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  const json = PRETTY ? JSON.stringify(cmt, null, 1) : JSON.stringify(cmt);
  fs.writeFileSync(path.join(OUT_DIR, 'PSA.cmt'), json);

  const psalms = new Set(kept.map((e) => e.chapter)).size;
  console.log(`PSA.cmt: ${(Buffer.byteLength(json) / 1048576).toFixed(2)} MB, ${psalms} psalms, ${kept.length} entries`);
  console.log(`sources: ${Object.values(sourceOf).filter((s) => s === 'blb').length} psalms from Blue Letter Bible, archive: ${Object.keys(sourceOf).filter((k) => sourceOf[k] === 'archive').join(', ')}`);
  if (warnings.length) console.log(`${warnings.length} warnings:\n  ` + warnings.join('\n  '));
}

function validate(entries) {
  const problems = [];
  let prev = [0, -1];
  const covered = new Map();
  for (const e of entries) {
    const n = e.chapter >= 1 && e.chapter <= 150 ? verseCount(e.chapter) : 0;
    if (!n) problems.push(`bad chapter ${e.chapter}`);
    if (e.verse < 0 || e.verse > n) problems.push(`Ps ${e.chapter}:${e.verse} out of range`);
    if (e.endVerse != null && (e.endVerse <= e.verse || e.endVerse > n)) problems.push(`Ps ${e.chapter}:${e.verse}-${e.endVerse} bad end`);
    if (e.chapter < prev[0] || (e.chapter === prev[0] && e.verse < prev[1])) problems.push(`unsorted at ${e.chapter}:${e.verse}`);
    prev = [e.chapter, e.verse];
    if (!e.blocks.length) problems.push(`empty entry ${e.chapter}:${e.verse}`);
    for (const b of e.blocks) {
      const t = typeof b === 'string' ? b : b.text;
      if (!t || !t.trim()) problems.push(`empty block ${e.chapter}:${e.verse}`);
      if (/<\/?[a-z][a-z0-9]*\b[^>]*>|&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(t)) problems.push(`markup left ${e.chapter}:${e.verse}: ${t.match(/<[^>]*>|&[#a-z0-9]+;/i)[0]}`);
    }
    if (e.verse > 0) {
      const set = covered.get(e.chapter) ?? new Set();
      for (let v = e.verse; v <= (e.endVerse ?? e.verse); v++) set.add(v);
      covered.set(e.chapter, set);
    }
  }
  for (let c = 1; c <= 150; c++) {
    const set = covered.get(c) ?? new Set();
    const miss = [];
    for (let v = 1; v <= verseCount(c); v++) if (!set.has(v)) miss.push(v);
    if (miss.length) problems.push(`Ps ${c}: verses without comment: ${miss.join(',')}`);
    if (!entries.some((e) => e.chapter === c && e.verse === 0)) problems.push(`Ps ${c}: no introduction`);
  }
  if (problems.length) { console.log(`VALIDATION: ${problems.length} problems\n  ` + problems.slice(0, 80).join('\n  ')); process.exitCode = 1; }
  else console.log('validation: ok (all 150 psalms, every verse covered, sorted, no empty blocks, no markup)');
}

/** Compare the amount of text per psalm with the Spurgeon Archive's copy. */
function crosscheck(entries) {
  const len = new Map();
  for (const e of entries) len.set(e.chapter, (len.get(e.chapter) ?? 0) + e.blocks.reduce((a, b) => a + (typeof b === 'string' ? b : b.text).length, 0));
  const rows = [];
  for (let c = 1; c <= 150; c++) {
    if (c === 119 || NO_BLB.has(c)) continue;
    if (!fetchTo(`${ARCHIVE}ps${pad3(c)}.php`, archFile(c))) continue;
    const h = fs.readFileSync(archFile(c), 'latin1');
    const a = h.search(/<\/H1>/i), b = h.search(/<A NAME="othe">/i);
    const al = clean(h.slice(a, b > 0 ? b : undefined)).length;
    const r = (len.get(c) ?? 0) / al;
    if (r < 0.93 || r > 1.08) rows.push(`Ps ${c}: built ${len.get(c)} chars vs archive ${al} (${(r * 100).toFixed(0)}%)`);
  }
  console.log(rows.length ? `crosscheck: ${rows.length} psalms differ >7% in length:\n  ${rows.join('\n  ')}` : 'crosscheck: all psalms within 7% of the Spurgeon Archive text length');
}

main();
