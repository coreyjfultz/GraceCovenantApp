/**
 * The weekly bulletin, laid out like the church's own: a letter sheet printed on both sides and
 * folded in half.
 *
 *   Outside: announcements | connect and online giving, with QR codes | the cover
 *   Inside:  the service order | the confession reading (or room for sermon notes)
 *
 * The bulletin is made as an HTML page of two landscape letter pages, then printed or saved as a
 * PDF (lib/services/exportBulletin).
 */
import makeQr from 'qrcode-generator';

import { church } from '@/church.config';

import { parseReference } from '../bible/books';
import { formatDate, MONTHS, parseLocalDate } from '../format';
import { loadBook } from '../library';
import type { Bulletin, CatechismAnswer, ConfessionReading, Service, ServicePart } from '../pastoral/types';
import { carryCover } from './cover';
import { LOGO_JPEG } from './logo';

export const CONFESSION_BOOK = 'london-baptist-confession-1689';
export const CATECHISM_BOOK = 'keachs-catechism';

const site = church.website.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** What the first bulletin starts with: the church's own wording. Later bulletins start from the last one. */
export const DEFAULT_BULLETIN: Bulletin = {
  memory_label: 'Monthly Memory Verse',
  memory_verse: 'Proverbs 23:17-18',
  memory_text: '',
  memory_print: false,
  study_label: 'Wednesday Study',
  study: 'Essentials of Reformed Theology',
  study_note: '',
  announcements: '',
  welcome:
    'Thank you so much for joining us this Sunday at Grace Covenant Church! Our mission is to make disciples of Christ, equip them to grow in their faith, and support them toward Christian maturity. Together, we strive to follow Christ and fulfill His Great Commission.',
  connect_text: `New to Grace Covenant Church? We would love to connect with you. Please scan the QR code or fill out our connect card found on our website: www.${site}`,
  connect_url: 'https://gracecovenantchurch.churchtrac.com/connect',
  giving_text: `To give your tithes and offerings online, scan this QR code or go to our website: www.${site}`,
  giving_url: church.giving.url || 'https://gracecovenantchurch.churchtrac.com/give',
  order_text: null,
};

/** A new bulletin: the last one's announcements and wording, with the service order following the plan. */
export function newBulletin(last: Bulletin | null | undefined): Bulletin {
  // What is left off, what goes beside the order and the cover's heading belong to that service, not this one.
  const { hidden: _h, beside: _b, heading_top: _t, heading: _g, ...rest } = withSpotlight(last ?? DEFAULT_BULLETIN);
  return { ...rest, ...carryCover(rest), order_text: null };
}

/**
 * Bulletins made before the memory verse and book study had their own fields wrote them as the
 * first announcements ("Monthly Memory Verse:\nProverbs 23:17-18", "Wednesday Study: …"). Lift
 * them out into the fields, leaving the other announcements as they are.
 */
export function withSpotlight(b: Bulletin): Bulletin {
  if (b.memory_verse !== undefined || b.study !== undefined) return b;
  const out: Bulletin = { ...b, memory_label: 'Monthly Memory Verse', memory_verse: '', memory_text: '', memory_print: false, study_label: 'Wednesday Study', study: '', study_note: '' };
  const rest: string[] = [];
  for (const para of b.announcements.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    const verse = !out.memory_verse && para.match(/^([^:\n]*memory verse[^:\n]*):\s*([\s\S]+)$/i);
    const study = !out.study && para.match(/^([^:\n]*study[^:\n]*):\s*([\s\S]+)$/i);
    if (verse) Object.assign(out, { memory_label: verse[1].trim(), memory_verse: verse[2].trim() });
    else if (study) Object.assign(out, { study_label: study[1].trim(), study: study[2].trim() });
    else rest.push(para);
  }
  out.announcements = rest.join('\n\n');
  return out;
}

/** The memory verse as typed, if it is a Bible reference the app knows ("Prov 23:17-18" → Proverbs 23:17–18). */
export function memoryRef(text: string | undefined) {
  const ref = text?.trim() ? parseReference(text.replace(/[–—]/g, '-')) : null;
  return ref?.verse ? ref : null;
}

// ── the confession ──

export type ConfessionChapter = { n: number; title: string; paragraphs: { n: number; text: string; proofs: string }[] };

/** The 1689 Confession's chapters and paragraphs, from the library. */
export async function loadConfession(): Promise<ConfessionChapter[]> {
  const book = await loadBook(CONFESSION_BOOK);
  if (!book) throw new Error('The 1689 Confession isn’t in the library on this device.');
  const out: ConfessionChapter[] = [];
  for (const ch of book.chapters) {
    const m = ch.title.match(/^Chapter (\d+): (.+)$/);
    if (!m) continue;
    const paragraphs: ConfessionChapter['paragraphs'] = [];
    for (const b of ch.blocks) {
      const text = typeof b === 'string' ? b : '';
      const para = text.match(/^(\d+)\.\s+([\s\S]+)$/);
      if (para) paragraphs.push({ n: Number(para[1]), text: para[2], proofs: '' });
      else if (text.startsWith('Scripture proofs:') && paragraphs.length && !paragraphs[paragraphs.length - 1].proofs) {
        paragraphs[paragraphs.length - 1].proofs = text.replace(/^Scripture proofs:\s*/, '');
      }
    }
    out.push({ n: Number(m[1]), title: m[2], paragraphs });
  }
  return out;
}

export const readingFrom = (ch: ConfessionChapter, p: ConfessionChapter['paragraphs'][number]): ConfessionReading => ({
  chapter: ch.n, chapterTitle: ch.title, paragraph: p.n, text: p.text, proofs: p.proofs,
});

/** The last confession paragraph read before this date, in any plan. */
export function lastReading(services: Service[], before: string): ConfessionReading | null {
  let best: { date: string; r: ConfessionReading } | null = null;
  for (const s of services) {
    if (s.date >= before) continue;
    for (const p of s.parts) if (p.kind === 'confession' && p.reading && (!best || s.date > best.date)) best = { date: s.date, r: p.reading };
  }
  return best?.r ?? null;
}

/** The paragraph after this one, going on to the next chapter (and back to the start after the last). */
export function followingParagraph(chapters: ConfessionChapter[], r: ConfessionReading | null) {
  const flat = chapters.flatMap((ch) => ch.paragraphs.map((p) => ({ ch, p })));
  if (!flat.length) return null;
  if (!r) return flat[0];
  const i = flat.findIndex((x) => x.ch.n === r.chapter && x.p.n === r.paragraph);
  return flat[(i + 1) % flat.length];
}

// ── the catechism ──

/** Keach's Catechism, question by question, from the library. */
export async function loadCatechism(): Promise<CatechismAnswer[]> {
  const book = await loadBook(CATECHISM_BOOK);
  if (!book) throw new Error('Keach’s Catechism isn’t in the library on this device.');
  const out: CatechismAnswer[] = [];
  for (const ch of book.chapters) {
    for (const b of ch.blocks) {
      if (typeof b !== 'string') {
        const m = 'text' in b && typeof b.text === 'string' ? b.text.match(/^Q\.\s*(\d+)\.\s*([\s\S]+)$/) : null;
        if (m) out.push({ n: Number(m[1]), question: m[2].trim(), answer: '', proofs: '' });
        continue;
      }
      const q = out[out.length - 1];
      if (!q) continue;
      if (b.startsWith('Scripture proofs:')) q.proofs = b.replace(/^Scripture proofs:\s*/, '');
      else q.answer = q.answer ? `${q.answer}\n${b}` : b;
    }
  }
  return out;
}

/** The last catechism question asked before this date, in any plan. */
export function lastCatechism(services: Service[], before: string): CatechismAnswer | null {
  let best: { date: string; q: CatechismAnswer } | null = null;
  for (const s of services) {
    if (s.date >= before) continue;
    for (const p of s.parts) if (p.kind === 'catechism' && p.catechism && (!best || s.date > best.date)) best = { date: s.date, q: p.catechism };
  }
  return best?.q ?? null;
}

/** The question after this one (back to the first after the last). */
export function followingQuestion(all: CatechismAnswer[], q: CatechismAnswer | null) {
  if (!all.length) return null;
  if (!q) return all[0];
  const i = all.findIndex((x) => x.n === q.n);
  return all[(i + 1) % all.length];
}

/** Hymns written into earlier plans, most recent first, so "Holy, Holy, Holy - Hymn 48" is typed once. */
export function hymnsSung(services: Service[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of [...services].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    for (const p of s.parts) {
      const h = p.kind === 'hymn' ? p.hymn.trim() : '';
      if (h && !seen.has(h.toLowerCase())) {
        seen.add(h.toLowerCase());
        out.push(h);
      }
    }
  }
  return out;
}

// ── the service order as printed ──

/**
 * The service order in the bulletin's words: one item per paragraph, a second line for its passage.
 * Who reads or leads is left off the bulletin: that is on the printed service order (orderSheet.ts).
 */
export function orderFromPlan(s: Service, hidden: string[] = []): string {
  return s.parts
    .filter((p) => !hidden.includes(p.id))
    .map((p) => {
      switch (p.kind) {
        case 'hymn':
          return p.hymn || p.title;
        case 'scripture':
          return [p.title, p.passage].filter(Boolean).join('\n');
        case 'confession':
          return p.reading ? `${p.title}\nChapter ${p.reading.chapter}: ${p.reading.chapterTitle}` : p.title;
        case 'catechism':
          return p.catechism ? `${p.title}\nQuestion ${p.catechism.n}` : p.title;
        case 'sermon':
          return [p.subject ? `${p.title}: ${p.subject}` : p.title, p.passage].filter(Boolean).join('\n');
        default:
          return p.title;
      }
    })
    .join('\n\n');
}

export const orderText = (s: Service, b: Bulletin) => b.order_text ?? orderFromPlan(s, b.hidden);

/** A part printed in full beside the order: a confession paragraph or a catechism question. */
export type BesideReading = { kind: 'confession'; reading: ConfessionReading } | { kind: 'catechism'; question: CatechismAnswer };
const besideOf = (p: ServicePart): BesideReading | null =>
  p.kind === 'confession' && p.reading ? { kind: 'confession', reading: p.reading } : p.kind === 'catechism' && p.catechism ? { kind: 'catechism', question: p.catechism } : null;

/** The confession paragraph read in the service, if there is one. */
export const readingOf = (s: Service) => s.parts.find((p) => p.kind === 'confession' && p.reading)?.reading ?? null;

/**
 * What the bulletin prints beside the order, in service order: each confession paragraph and
 * catechism question on the bulletin. None (or the pastor's choice): lines for sermon notes.
 */
export function readingsOf(s: Service, b: Pick<Bulletin, 'hidden' | 'beside'>): BesideReading[] {
  if (b.beside === 'notes') return [];
  return s.parts.filter((p) => !b.hidden?.includes(p.id)).map(besideOf).filter((x): x is BesideReading => !!x);
}

// ── the page ──

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SUPERS: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const plainDigits = (t: string) => t.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUPERS[c]);

/** Footnote markers in the text, shown as in the church's bulletin: a blue number. */
const withMarks = (text: string) => esc(text).replace(/\s*([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, d: string) => ` <span class="mark">${plainDigits(d)}</span>`);

/** "⁶ Matt. 26:26–28 · ⁷ 1 Cor. 11:27" → one line per footnote: "6. Matt. 26:26–28". */
const proofLines = (proofs: string) =>
  proofs
    .split('·')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = x.match(/^([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*(.*)$/);
      return m ? `<div class="proof">${plainDigits(m[1])}. <span>${esc(m[2])}</span></div>` : `<div class="proof"><span>${esc(x)}</span></div>`;
    })
    .join('');

const qr = (url: string) => {
  const q = makeQr(0, 'M');
  q.addData(url);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
};

/** Bigger type for short readings, smaller for long ones, so the paragraph fills its half of the page. */
function readingSize(chars: number) {
  if (chars < 380) return 25;
  if (chars < 560) return 21;
  if (chars < 800) return 18;
  if (chars < 1100) return 15.5;
  return 13;
}

function orderSize(items: string[]) {
  const lines = items.reduce((n, i) => n + i.split('\n').length, 0) + items.length * 0.6;
  if (lines <= 20) return 17;
  if (lines <= 25) return 15;
  if (lines <= 31) return 13;
  return 11.5;
}

const longDate = (ymd: string) => {
  const d = parseLocalDate(ymd);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};

/** Roughly how wide a line of capitals is, in ems (Arial). */
const capsWidth = (t: string) => [...t].reduce((n, c) => n + (c === 'I' || /[ .,:'’!-]/.test(c) ? 0.3 : /[MW]/.test(c) ? 0.9 : /[0-9]/.test(c) ? 0.56 : 0.71), 0);

/**
 * The cover's heading with the date beside it: "WEEKLY / BULLETIN", or this service's own. A long
 * one is made smaller to fit; if that would be too small, the date goes underneath instead.
 */
function headingHtml(b: Bulletin, date: string) {
  const own = [b.heading_top, b.heading].map((x) => (x ?? '').trim().toUpperCase());
  const [top, big] = own[0] || own[1] ? own : ['WEEKLY', 'BULLETIN'];
  // The largest type (in points) that fits the line in so many inches, with 3pt between letters.
  const fit = (t: string, inches: number, most: number) => (t ? Math.min(most, Math.floor((inches * 72 - t.length * 3) / capsWidth(t))) : most);
  const stack = fit(big, 3.15, 38) < 28 || fit(top, 3.15, 27) < 19;
  const line = (cls: string, t: string, most: number) => (t ? `<div class="${cls}" style="white-space:nowrap;font-size:${Math.max(12, fit(t, stack ? 5.3 : 3.15, most))}pt">${esc(t)}</div>` : '');
  return `<div class="titles${stack ? ' stack' : ''}">
      <div class="weekly">${line('w', top, 27)}${line('b', big, 38)}</div>
      <div class="date">${esc(date)}</div>
    </div>`;
}

/** The memory verse and the book study, at the top of the announcements, worded as on the church's bulletin. */
function spotlight(b: Bulletin) {
  const label = (t: string | undefined) => (t?.trim() ? `${esc(t.trim().replace(/:$/, ''))}:` : '');
  let out = '';
  if (b.memory_verse?.trim()) {
    const words = b.memory_print && b.memory_text?.trim() ? `<span class="words">“${esc(b.memory_text.trim())}”</span>` : '';
    out += `<div class="ann">${label(b.memory_label)}${b.memory_label?.trim() ? '\n' : ''}${esc(b.memory_verse.trim())}${words}</div>\n    `;
  }
  if (b.study?.trim()) {
    const note = b.study_note?.trim() ? `<span class="note">${esc(b.study_note.trim())}</span>` : '';
    out += `<div class="ann">${label(b.study_label)}${b.study_label?.trim() ? ' ' : ''}${esc(b.study.trim())}${note}</div>\n    `;
  }
  return out;
}

const besideChars = (r: BesideReading) => (r.kind === 'confession' ? r.reading.text.length : r.question.question.length + r.question.answer.length + 20);

const allChars = (rs: BesideReading[]) => rs.reduce((n, r) => n + besideChars(r), 0) + (rs.length - 1) * 120;
/** Whether what is read leaves room under it for sermon notes. */
export const roomForNotes = (rs: BesideReading[]) => rs.length > 0 && allChars(rs) < 300;

/** A confession paragraph ("Paragraph 4", as on the church's bulletin) or a catechism question, with its proofs. */
function besideHtml(r: BesideReading, size: number, several: boolean) {
  const proofSize = Math.max(12, size * 0.82);
  if (r.kind === 'confession') {
    const x = r.reading;
    return `<div class="beside">${several ? `<div class="label">London Baptist Confession</div>` : ''}<h1>Paragraph ${x.paragraph}</h1>
    <div class="reading" style="font-size:${size}pt">${withMarks(x.text)}</div>
    <div class="proofs" style="font-size:${proofSize}pt">${proofLines(x.proofs)}</div></div>`;
  }
  const q = r.question;
  return `<div class="beside"><div class="label">Keach’s Catechism</div><h1>Question ${q.n}</h1>
    <div class="reading qa" style="font-size:${size}pt"><div class="q">Q. ${esc(q.question)}</div><div class="a">A. ${esc(q.answer).replace(/\n/g, '<br>')}</div></div>
    ${q.proofs ? `<div class="proofs" style="font-size:${proofSize}pt"><div class="proof"><span>${esc(q.proofs)}</span></div></div>` : ''}</div>`;
}

/** The bulletin as a printable page: two landscape letter pages. */
/** `picture` is the front picture as a data URL ('' while it loads), or null for the church logo. */
export function bulletinHtml(s: Service, bulletin: Bulletin, picture: string | null = null) {
  const b = withSpotlight(bulletin);
  const front =
    picture === null
      ? `<img class="logo" src="${LOGO_JPEG}" alt="${esc(church.name)}">`
      : `<div class="pic">${picture ? `<img src="${picture}" alt="" style="display:block;width:100%;height:100%;object-fit:${b.cover?.fit === 'fill' ? 'cover' : 'contain'}">` : ''}</div>`;
  const items = orderText(s, b).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const readings = readingsOf(s, b);
  const announcements = b.announcements.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const phone = church.phone.replace(/\) ?(\d{3})-(\d{4})$/, ') $1 - $2');
  const size = readingSize(allChars(readings));

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Bulletin ${esc(s.date)}</title>
<style>
  @page { size: 11in 8.5in; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; }
  .page { width: 11in; height: 8.5in; position: relative; overflow: hidden; page-break-after: always; break-after: page; background: #fff; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .screen .page { margin: 0 auto 24px; box-shadow: 0 2px 12px rgba(0,0,0,.18); }
  .left { position: absolute; left: 0; top: 0; bottom: 0.5in; width: 3.25in; padding: 0.22in 0.08in 0 0.08in; }
  .left .logo { display: block; width: 3.05in; margin: 0 auto 0.04in; }
  .left h2 { font-family: 'Arial Narrow', Arial, sans-serif; font-stretch: condensed; font-weight: 300; color: #0a70b7; font-size: 27pt; letter-spacing: -0.5px; margin-bottom: 0.12in; }
  .ann { font-size: 15pt; line-height: 1.3; margin-bottom: 0.1in; white-space: pre-line; }
  .ann .words { display: block; font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-size: 12.5pt; line-height: 1.3; color: #333; margin-top: 0.05in; }
  .ann .note { display: block; font-size: 13pt; color: #333; }
  .mid { position: absolute; left: 3.25in; top: 0; bottom: 0.5in; width: 2.25in; background: #2d7c92; color: #fff; }
  .mid .band { background: #047d90; margin-top: 0.28in; padding: 0.04in 0.05in; font-size: 15pt; text-align: center; }
  .mid .body { background: #047d90; padding: 0.06in 0.03in; font-size: 11.5pt; letter-spacing: 0.6px; line-height: 1.2; }
  .mid .code { width: 1.58in; height: 1.41in; background: #fff; margin: 0.1in auto 0; padding: 0.12in 0.2in; }
  .mid .code svg { width: 100%; height: 100%; display: block; }
  .mid .gap { height: 0.14in; }
  .cover { position: absolute; left: 5.5in; top: 0; bottom: 0.5in; right: 0; padding: 0 0.03in 0 0.03in; }
  /* Drawn taller than the logo's own shape (5.47 × 3.89 in), as on the church's own bulletin cover. */
  .cover .logo { display: block; width: 5.47in; height: 3.89in; object-fit: fill; margin: 0 auto; }
  .cover .pic { display: block; width: 5.47in; height: 3.89in; margin: 0 auto; }
  .titles { display: flex; align-items: center; margin-top: 0.18in; }
  .weekly { color: #0a70b7; font-weight: 300; letter-spacing: 4px; line-height: 1; }
  .weekly .w { font-size: 27pt; }
  .weekly .b { font-size: 38pt; }
  .titles.stack { display: block; }
  .titles.stack .date { margin: 0.05in 0 0; }
  .date { color: #0a70b7; font-size: 16pt; margin-left: 0.3in; white-space: nowrap; }
  .church { color: #5d5026; font-size: 25pt; font-weight: 300; letter-spacing: 1px; margin-top: 0.06in; }
  .welcome { font-size: 17pt; line-height: 1.22; margin-top: 0.26in; }
  .foot { position: absolute; left: 0; right: 0; bottom: 0; height: 0.5in; display: flex; color: #fff; font-size: 14pt; }
  .foot .a { width: 5.5in; background: #583d2c; display: flex; align-items: center; justify-content: space-between; padding: 0 0.15in; }
  .foot .b { flex: 1; background: #583d2c; display: flex; align-items: center; padding-left: 0.15in; letter-spacing: 0.6px; }
  .foot .b span { background: #523528; padding: 0.06in 0.1in; flex: 1; }
  .half { position: absolute; top: 0; bottom: 0; width: 5.5in; padding: 0.15in 0.25in; }
  .half.l { left: 0; padding-left: 0.08in; }
  .half.r { left: 5.5in; padding-left: 0.15in; }
  .half h1 { font-family: 'Arial Black', Arial, sans-serif; font-weight: 900; font-size: 25pt; letter-spacing: 1px; text-align: center; margin-bottom: 0.1in; }
  .half.r h1 { font-size: 21pt; color: #2a2a2a; letter-spacing: 0; margin-bottom: 0.04in; }
  .item { white-space: pre-line; line-height: 1.32; }
  .reading { color: #2a2a2a; line-height: 1.22; }
  .mark { color: #2c729e; }
  .proofs { margin-top: 0.14in; color: #2a2a2a; }
  .proof span { color: #2c729e; }
  .beside + .beside { margin-top: 0.22in; }
  .half h1.more { margin-top: 0.35in; }
  .half.r .label { font-size: 11pt; letter-spacing: 1.5px; text-transform: uppercase; color: #2c729e; text-align: center; margin-bottom: 0.02in; }
  .qa .q { font-weight: bold; }
  .qa .a { margin-top: 0.1in; }
  .notes .line { border-bottom: 1px solid #bbb; height: 0.38in; }
</style></head>
<body>
<section class="page">
  <div class="left">
    <img class="logo" src="${LOGO_JPEG}" alt="">
    <h2>Announcements</h2>
    ${spotlight(b)}${announcements.map((a) => `<div class="ann">${esc(a)}</div>`).join('\n    ')}
  </div>
  <div class="mid">
    <div class="band">CONNECT WITH US!</div>
    <div class="body">${esc(b.connect_text)}</div>
    <div class="code">${b.connect_url ? qr(b.connect_url) : ''}</div>
    <div class="gap"></div>
    <div class="band">ONLINE GIVING</div>
    <div class="body">${esc(b.giving_text)}</div>
    <div class="code">${b.giving_url ? qr(b.giving_url) : ''}</div>
  </div>
  <div class="cover">
    ${front}
    ${headingHtml(b, longDate(s.date))}
    <div class="church">${esc(church.name.toUpperCase())}</div>
    <div class="welcome">${esc(b.welcome)}</div>
  </div>
  <div class="foot">
    <div class="a"><span>${esc(phone)}</span><span>${esc(church.address.replace(/^([^,]+),\s*/, '$1. '))}</span></div>
    <div class="b"><span>www.${esc(site)}</span></div>
  </div>
</section>
<section class="page">
  <div class="half l">
    <h1>Service Order</h1>
    <div style="font-size:${orderSize(items)}pt">
      ${items.map((i) => `<div class="item" style="margin-bottom:0.6em">${esc(i)}</div>`).join('\n      ')}
    </div>
  </div>
  <div class="half r">
    ${
      readings.length
        ? readings.map((r) => besideHtml(r, size, readings.length > 1)).join('\n    ') +
          (b.notes_under && roomForNotes(readings) ? `\n    <h1 class="more">Sermon Notes</h1>\n    <div class="notes">${'<div class="line"></div>'.repeat(8)}</div>` : '')
        : `<h1>Sermon Notes</h1>
    <div class="notes">${'<div class="line"></div>'.repeat(18)}</div>`
    }
  </div>
</section>
</body></html>`;
}

export const bulletinFileName = (s: Service) => `Bulletin ${formatDate(parseLocalDate(s.date), { year: true }).replace(',', '')}`;
