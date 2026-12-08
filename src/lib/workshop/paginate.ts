/**
 * Laying the manuscript out on pages for printing, the way the pastor prints it from Word:
 *
 * - "half": US Letter landscape with two half pages side by side (5½ × 8½ in), to be cut down
 *   the middle; every half page has its number at the bottom right (1 on the left, 2 on the right,
 *   3 on the next sheet's left, …).
 * - "full": a portrait page to a sheet, numbered at the bottom right.
 *
 * Needs a DOM to measure with (the print preview, a DOM component, runs it on every platform).
 * Paragraphs, quotations and lists are broken between lines; a heading is never left at the
 * bottom of a page.
 */
import { MANUSCRIPT_CSS, type PageLayout } from './manuscript';

const IN = 96; // CSS pixels to the inch
export const SHEETS: Record<PageLayout, { page: [number, number]; sheet: [number, number]; margin: number; perSheet: number; points: number }> = {
  half: { page: [5.5, 8.5], sheet: [11, 8.5], margin: 0.5, perSheet: 2, points: 12 },
  full: { page: [8.5, 11], sheet: [8.5, 11], margin: 0.85, perSheet: 1, points: 13 },
};
const FOOTER = 0.4; // inches kept for the page number

export const pageCss = (fontPt: number) => `${MANUSCRIPT_CSS}
.ms{font-family:Georgia,"Times New Roman",serif;font-size:${fontPt}pt;line-height:1.45;color:#111;display:flow-root}
.ms li.cont{list-style:none}`;

type Opts = { layout: PageLayout; fontPt: number; title: string };

/** The manuscript's pages, each as the HTML of its content. */
export function paginate(doc: Document, html: string, { layout, fontPt }: Opts): string[] {
  const L = SHEETS[layout];
  const width = (L.page[0] - 2 * L.margin) * IN;
  const height = (L.page[1] - 2 * L.margin - FOOTER) * IN;

  const host = doc.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, { position: 'absolute', left: '-20000px', top: '0', visibility: 'hidden', pointerEvents: 'none' });
  const style = doc.createElement('style');
  style.textContent = pageCss(fontPt);
  host.appendChild(style);
  doc.body.appendChild(host);

  const src = doc.createElement('div');
  src.innerHTML = html;
  const queue = Array.from(src.childNodes).filter((n) => n.nodeType === 1 || (n.textContent ?? '').trim()) as ChildNode[];

  const pages: string[] = [];
  const newPage = () => {
    const pg = doc.createElement('div');
    pg.className = 'ms';
    pg.style.width = `${width}px`;
    host.appendChild(pg);
    return pg;
  };
  let page = newPage();
  const fits = () => page.getBoundingClientRect().height <= height + 0.5;
  const finish = () => {
    // Don't leave a heading at the foot of a page: it goes over with what follows.
    const carried: ChildNode[] = [];
    while (page.lastChild && /^H[1-3]$/.test((page.lastChild as Element).tagName ?? '') && page.childNodes.length > 1) carried.unshift(page.removeChild(page.lastChild) as ChildNode);
    pages.push(page.innerHTML);
    page.remove();
    page = newPage();
    for (const c of carried) page.appendChild(c);
  };

  let guard = 0;
  while (queue.length && guard++ < 20000) {
    const node = queue.shift()!;
    page.appendChild(node);
    if (fits()) continue;
    const el = node as HTMLElement;
    const splittable = el.nodeType === 1 && /^(P|BLOCKQUOTE|UL|OL|DIV)$/.test(el.tagName);
    const alone = page.childNodes.length === 1;
    if (splittable) {
      const rest = split(doc, el, page.getBoundingClientRect().top + height);
      if (rest) {
        if (!(el.textContent ?? '').trim()) el.remove();
        finish();
        queue.unshift(rest);
        continue;
      }
    }
    if (alone) {
      // Too big for a page and can't be broken: it gets a page to itself.
      finish();
      continue;
    }
    page.removeChild(node);
    finish();
    queue.unshift(node);
  }
  if (page.childNodes.length) pages.push(page.innerHTML);
  host.remove();
  return pages.length ? pages : [''];
}

/** Breaks `el` at the last whole line above `limit` (a page y). Returns the part for the next page. */
function split(doc: Document, el: HTMLElement, limit: number): HTMLElement | null {
  const chars: [Text, number][] = [];
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    for (let i = 0; i < t.data.length; i++) if (!/\s/.test(t.data[i])) chars.push([t, i]);
  }
  if (!chars.length) return null;
  const bottom = (k: number) => {
    const r = doc.createRange();
    r.setStart(chars[k][0], chars[k][1]);
    r.setEnd(chars[k][0], chars[k][1] + 1);
    const rect = r.getBoundingClientRect();
    return rect.bottom;
  };
  // The first character that falls below the page (bottoms only grow, line by line).
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bottom(mid) > limit) hi = mid;
    else lo = mid + 1;
  }
  if (lo >= chars.length) return null; // it all fits after all
  // Back to the start of that line: the first character on the same line as `lo`.
  const lineTop = (k: number) => {
    const r = doc.createRange();
    r.setStart(chars[k][0], chars[k][1]);
    r.setEnd(chars[k][0], chars[k][1] + 1);
    return r.getBoundingClientRect().top;
  };
  const top = lineTop(lo);
  let k = lo;
  while (k > 0 && Math.abs(lineTop(k - 1) - top) < 2) k--;
  if (k === 0) return null; // not even one line fits: move the whole block
  const [node, offset] = chars[k];
  // In a list: which item the break falls in, and whether it falls partway through it.
  const li = node.parentElement?.closest('li');
  const items = Array.from(el.children).filter((c) => c.tagName === 'LI');
  const index = li ? items.indexOf(li) : -1;
  const broken = !!li && chars.findIndex(([t]) => li.contains(t)) < k;
  const r = doc.createRange();
  r.setStart(node, offset);
  r.setEnd(el, el.childNodes.length);
  const frag = r.extractContents();
  const rest = el.cloneNode(false) as HTMLElement;
  rest.appendChild(frag);
  if (index >= 0) {
    // A numbered list carries on counting; an item broken across pages isn't numbered twice.
    const first = Array.from(rest.children).find((c) => c.tagName === 'LI');
    if (broken && first) first.classList.add('cont');
    if (el.tagName === 'OL') rest.setAttribute('start', String((Number(el.getAttribute('start')) || 1) + index));
  }
  // Empty elements left at the cut (an empty <p> or <li>) are dropped.
  el.querySelectorAll('p:empty, li:empty, b:empty, i:empty, u:empty, mark:empty').forEach((e) => e.remove());
  rest.querySelectorAll('p:empty, li:empty, b:empty, i:empty, u:empty, mark:empty').forEach((e) => e.remove());
  return rest;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A document ready for the printer: the pages on their sheets, numbered at the bottom right. */
export function printDocument(pages: string[], { layout, fontPt, title }: Opts): string {
  const L = SHEETS[layout];
  const half = (content: string, n: number) =>
    `<div class="pg"><div class="ms">${content}</div><div class="num">${n}</div></div>`;
  const sheets: string[] = [];
  for (let i = 0; i < pages.length; i += L.perSheet) {
    const pair = pages.slice(i, i + L.perSheet).map((c, j) => half(c, i + j + 1));
    while (pair.length < L.perSheet) pair.push('<div class="pg"></div>');
    sheets.push(`<section class="sheet">${pair.join('')}</section>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${L.sheet[0]}in ${L.sheet[1]}in;margin:0}
html,body{margin:0;padding:0;background:#fff}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:${L.sheet[0]}in;height:${L.sheet[1]}in;display:flex;overflow:hidden;break-after:page;page-break-after:always}
.sheet:last-child{break-after:auto;page-break-after:auto}
.pg{width:${L.page[0]}in;height:${L.page[1]}in;box-sizing:border-box;padding:${L.margin}in;position:relative;overflow:hidden}
@media screen{html,body{background:transparent}.sheet{margin:0 auto 18px;background:#fff;box-shadow:0 1px 8px rgba(0,0,0,.25)}${L.perSheet > 1 ? '.pg+.pg{border-left:1px dashed #ccc}' : ''}}
.num{position:absolute;right:${L.margin}in;bottom:${Math.max(0.3, L.margin - 0.15)}in;font:${Math.max(9, fontPt - 2)}pt Georgia,serif;color:#333}
${pageCss(fontPt)}
</style></head><body>${sheets.join('')}</body></html>`;
}
