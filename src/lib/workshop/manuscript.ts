/**
 * The sermon manuscript: what the pastor writes out in full at the writing desk
 * (src/app/workshop/[id]/manuscript.tsx).
 *
 * It is kept as a small, safe subset of HTML (headings, paragraphs, quotations, lists, and bold,
 * italic, underline and highlight), which the editor writes and everything else reads. This file
 * has no DOM: it parses that HTML into blocks for the pulpit view, the Word file and plain text,
 * so it works the same on a phone as on a computer.
 */
import { strToU8, zipSync } from 'fflate';

import type { Prep } from './preps';

export type Run = { text: string; b?: boolean; i?: boolean; u?: boolean; mark?: boolean };
export type BlockKind = 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'ul' | 'ol';
export type Block = { kind: BlockKind; runs: Run[]; items?: Run[][]; align?: 'center' | 'right' };

/** The longest manuscript kept (the server allows a little more). */
export const MAX_MANUSCRIPT = 900_000;

// ─────────────────────────── reading the HTML ───────────────────────────

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

const BLOCK_TAGS: Record<string, BlockKind> = { p: 'p', div: 'p', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3', blockquote: 'quote', ul: 'ul', ol: 'ol' };
type Style = { b: number; i: number; u: number; mark: number };

/** The manuscript's HTML as blocks. Anything outside the subset is reduced to its text. */
export function parseManuscript(html: string | null | undefined): Block[] {
  const blocks: Block[] = [];
  if (!html) return blocks;
  const st: Style = { b: 0, i: 0, u: 0, mark: 0 };
  const inlineStack: { tag: string; keys: (keyof Style)[] }[] = [];
  let cur: Block | null = null;
  let list: Block | null = null;
  let item: Run[] | null = null;
  let quoteDepth = 0;
  let skip = 0; // inside <script>, <style> or <head>

  const target = (): Run[] => {
    if (item) return item;
    if (!cur) {
      cur = { kind: quoteDepth ? 'quote' : 'p', runs: [] };
      blocks.push(cur);
    }
    return cur.runs;
  };
  const addText = (raw: string) => {
    const text = decode(raw).replace(/[ \t\r\n]+/g, ' ');
    if (!text) return;
    // Whitespace between blocks (the HTML's own line breaks) is not a paragraph.
    if (!item && !cur && !text.trim()) return;
    const runs = target();
    if (!runs.length && !text.trim()) return;
    const r: Run = { text };
    if (st.b) r.b = true;
    if (st.i) r.i = true;
    if (st.u) r.u = true;
    if (st.mark) r.mark = true;
    const last = runs[runs.length - 1];
    if (last && !!last.b === !!r.b && !!last.i === !!r.i && !!last.u === !!r.u && !!last.mark === !!r.mark) last.text += r.text;
    else runs.push(r);
  };
  const close = () => {
    if (cur) trim(cur.runs);
    cur = null;
  };

  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!--')) continue;
    if (m[4] != null || m[0] === '<') {
      if (!skip) addText(m[4] ?? '<');
      continue;
    }
    const closing = !!m[1];
    const tag = m[2].toLowerCase();
    const attrs = m[3] ?? '';
    if (tag === 'script' || tag === 'style' || tag === 'head' || tag === 'title') {
      skip += closing ? -1 : attrs.trim().endsWith('/') ? 0 : 1;
      skip = Math.max(0, skip);
      continue;
    }
    if (skip) continue;
    const style = /style\s*=\s*"([^"]*)"|style\s*=\s*'([^']*)'/i.exec(attrs);
    const css = (style?.[1] ?? style?.[2] ?? '').toLowerCase();

    if (tag === 'br') {
      const runs = target();
      const last = runs[runs.length - 1];
      if (last) last.text += '\n';
      else runs.push({ text: '\n' });
      continue;
    }
    if (tag === 'li') {
      if (closing) {
        if (item) trim(item);
        item = null;
        continue;
      }
      if (!list) {
        close();
        list = { kind: 'ul', runs: [], items: [] };
        blocks.push(list);
      }
      item = [];
      list.items!.push(item);
      continue;
    }
    const kind = BLOCK_TAGS[tag];
    if (kind) {
      if (kind === 'ul' || kind === 'ol') {
        if (closing) {
          if (item) trim(item);
          item = null;
          list = null;
        } else if (!list) {
          close();
          list = { kind, runs: [], items: [] };
          blocks.push(list);
        }
        continue;
      }
      if (kind === 'quote') {
        close();
        quoteDepth = Math.max(0, quoteDepth + (closing ? -1 : 1));
        continue;
      }
      if (item) continue; // a paragraph inside a list item stays in the item
      close();
      if (!closing) {
        cur = { kind: kind === 'p' && quoteDepth ? 'quote' : kind, runs: [] };
        const align = /text-align\s*:\s*(center|right)/.exec(css);
        if (align) cur.align = align[1] as 'center' | 'right';
        blocks.push(cur);
      }
      continue;
    }
    // Inline formatting.
    const keys: (keyof Style)[] = [];
    if (tag === 'b' || tag === 'strong') keys.push('b');
    if (tag === 'i' || tag === 'em' || tag === 'cite') keys.push('i');
    if (tag === 'u' || tag === 'ins') keys.push('u');
    if (tag === 'mark') keys.push('mark');
    if (tag === 'span' || tag === 'font') {
      if (/font-weight\s*:\s*(bold|[6-9]00)/.test(css)) keys.push('b');
      if (/font-style\s*:\s*italic/.test(css)) keys.push('i');
      if (/text-decoration[^;]*underline/.test(css)) keys.push('u');
      if (/background(-color)?\s*:\s*(?!transparent|initial|inherit|none|#fff\b|#ffffff|white|rgba\(0, 0, 0, 0\))/.test(css)) keys.push('mark');
    }
    if (closing) {
      for (let k = inlineStack.length - 1; k >= 0; k--) {
        if (inlineStack[k].tag === tag) {
          for (const key of inlineStack[k].keys) st[key] = Math.max(0, st[key] - 1);
          inlineStack.splice(k, 1);
          break;
        }
      }
    } else if (!attrs.trim().endsWith('/')) {
      for (const key of keys) st[key]++;
      inlineStack.push({ tag, keys });
    }
  }
  close();
  if (item) trim(item);
  return blocks.filter((b) => b.kind === 'ul' || b.kind === 'ol' ? b.items!.length > 0 : true);
}

function trim(runs: Run[]) {
  while (runs.length && !runs[0].text.replace(/^[  ]+/, '')) runs.shift();
  if (runs.length) runs[0].text = runs[0].text.replace(/^ +/, '');
  while (runs.length && !runs[runs.length - 1].text.replace(/[  \n]+$/, '')) runs.pop();
  if (runs.length) runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/[ \n]+$/, '');
}

// ─────────────────────────── writing it back ───────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const runHtml = (r: Run) => {
  let h = esc(r.text).replace(/\n/g, '<br>');
  if (r.mark) h = `<mark>${h}</mark>`;
  if (r.u) h = `<u>${h}</u>`;
  if (r.i) h = `<i>${h}</i>`;
  if (r.b) h = `<b>${h}</b>`;
  return h;
};
const runsHtml = (runs: Run[]) => runs.map(runHtml).join('') || '<br>';

/** Blocks as the clean HTML the editor and printing use. */
export function blocksToHtml(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.kind === 'ul' || b.kind === 'ol') return `<${b.kind}>${b.items!.map((it) => `<li>${runsHtml(it)}</li>`).join('')}</${b.kind}>`;
      const align = b.align ? ` style="text-align:${b.align}"` : '';
      if (b.kind === 'quote') return `<blockquote><p${align}>${runsHtml(b.runs)}</p></blockquote>`;
      return `<${b.kind}${align}>${runsHtml(b.runs)}</${b.kind}>`;
    })
    .join('');
}

/** Any HTML (pasted from Word or a web page) reduced to the manuscript's subset. */
export const cleanHtml = (html: string) => blocksToHtml(parseManuscript(html));

const runsText = (runs: Run[]) => runs.map((r) => r.text).join('');
export function manuscriptText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.items ? b.items.map((it, i) => `${b.kind === 'ol' ? `${i + 1}.` : '•'} ${runsText(it)}`).join('\n') : runsText(b.runs)))
    .join('\n\n');
}
export function wordCount(blocks: Block[]) {
  return manuscriptText(blocks).split(/\s+/).filter((w) => /\w/.test(w)).length;
}
/** About how long it takes to preach, at a steady 130 words a minute. */
export const minutesToPreach = (words: number) => Math.round(words / 130);

/** A passage or a clip, as a quotation to put into the manuscript. */
export function quoteHtml(text: string, source?: string) {
  const body = esc(text.trim()).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
  return `<blockquote><p>${body}${source ? ` <i>(${esc(source)})</i>` : ''}</p></blockquote><p><br></p>`;
}

// ─────────────────────────── the Word file ───────────────────────────

/** "half": landscape letter, printed two pages to a sheet, to be cut in half. "full": a page to a sheet. */
export type PageLayout = 'half' | 'full';

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function wRuns(runs: Run[]) {
  return runs
    .map((r) => {
      const pr = [r.b ? '<w:b/>' : '', r.i ? '<w:i/>' : '', r.u ? '<w:u w:val="single"/>' : '', r.mark ? '<w:highlight w:val="yellow"/>' : ''].join('');
      const parts = r.text.split('\n');
      const inner = parts.map((t, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(t)}</w:t>`).join('');
      return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${inner}</w:r>`;
    })
    .join('');
}
const STYLE_ID: Record<string, string> = { p: 'Normal', h1: 'Title', h2: 'Heading1', h3: 'Heading2', quote: 'Quote' };

/** The manuscript as a Word document (.docx), with the page number at the bottom right of every page. */
export function manuscriptDocx(blocks: Block[], opts: { title: string; layout: PageLayout; fontSize?: number }): Uint8Array {
  const size = opts.fontSize ?? (opts.layout === 'half' ? 12 : 13);
  let nums = 0;
  const numInstances: string[] = [];
  const body = blocks
    .map((b) => {
      if (b.items) {
        const id = ++nums;
        numInstances.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${b.kind === 'ol' ? 1 : 0}"/>${b.kind === 'ol' ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`);
        return b.items.map((it) => `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr></w:pPr>${wRuns(it)}</w:p>`).join('');
      }
      const jc = b.align ? `<w:jc w:val="${b.align}"/>` : '';
      return `<w:p><w:pPr><w:pStyle w:val="${STYLE_ID[b.kind]}"/>${jc}</w:pPr>${wRuns(b.runs)}</w:p>`;
    })
    .join('');
  const half = opts.layout === 'half';
  // Twentieths of a point: letter is 12240 × 15840.
  const sect = half
    ? '<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="576" w:right="576" w:bottom="576" w:left="576" w:header="288" w:footer="288" w:gutter="0"/>'
    : '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="576" w:footer="576" w:gutter="0"/>';
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W}><w:body>${body || '<w:p/>'}<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/>${sect}<w:cols w:space="720"/></w:sectPr></w:body></w:document>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr ${W}><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="right"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  const hp = size * 2;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia" w:eastAsia="Georgia"/><w:sz w:val="${hp}"/><w:szCs w:val="${hp}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="${hp + 12}"/><w:szCs w:val="${hp + 12}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="${hp + 4}"/><w:szCs w:val="${hp + 4}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="432" w:right="288"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:sz w:val="${Math.max(16, hp - 4)}"/></w:rPr></w:style>
</w:styles>`;
  const lvl = (fmt: string, text: string, font?: string) =>
    `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>${font ? `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`;
  const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${lvl('bullet', '•', 'Georgia')}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${lvl('decimal', '%1.')}</w:abstractNum>${numInstances.join('')}</w:numbering>`;
  // Word's "2 pages per sheet" (Layout → Margins → Multiple pages), as the church prints by hand.
  const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings ${W}><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>${half ? '<w:printTwoOnOne/>' : ''}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`,
    'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(opts.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
    'word/document.xml': document,
    'word/styles.xml': styles,
    'word/settings.xml': settings,
    'word/numbering.xml': numbering,
    'word/footer1.xml': footer,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}

/** A file name for the sermon: "2026-12-13 Romans 8.28.docx". */
export function manuscriptFileName(p: Pick<Prep, 'title' | 'passage' | 'preach_on'>, ext: string) {
  const name = `${p.preach_on ? `${p.preach_on} ` : ''}${p.title || p.passage || 'Sermon'}`.replace(/[\\/:*?"<>|]+/g, '.').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${name}.${ext}`;
}

// ─────────────────────────── printing ───────────────────────────

/** The CSS the editor, the print pages and the pulpit share, so the manuscript looks the same everywhere. */
export const MANUSCRIPT_CSS = `
.ms h1{font-size:1.5em;margin:0 0 .35em;line-height:1.25}
.ms h2{font-size:1.18em;margin:1.1em 0 .35em;line-height:1.3}
.ms h3{font-size:1em;font-style:italic;margin:.9em 0 .3em}
.ms p{margin:0 0 .6em}
.ms blockquote{margin:.4em 0 .8em;padding-left:.9em;border-left:3px solid #b08d57;font-style:italic}
.ms blockquote p{margin:0 0 .4em}
.ms ul,.ms ol{margin:0 0 .6em;padding-left:1.6em}
.ms li{margin:0 0 .25em}
.ms mark{background:#fff1a8;color:inherit;padding:0 .1em}
`;
