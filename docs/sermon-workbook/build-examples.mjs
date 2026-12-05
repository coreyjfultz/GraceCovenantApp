// Takes the Romans 8:28 worked example out of each step of workbook.html, for the Sermon
// Workshop's "Worked example" panel (src/lib/workshop/examples.ts). Run it after editing the
// workbook. Needs Playwright with Chromium, like build-pdf.mjs:
//   node docs/sermon-workbook/build-examples.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, '..', '..', 'src', 'lib', 'workshop', 'examples.ts');

// Which parts of each step are the example. h: an <h3> and what follows it (to the next heading,
// box or worksheet); box: a box by its label; points: every developed point; table: the step's
// nth table, under a heading of our own. Labels and headings match from their start.
const SPEC = {
  1: [{ box: 'Romans 8:28: self-application' }],
  2: [{ box: 'Romans 8:28: worked example' }],
  3: [{ h: 'Romans 8:28: context sweep' }, { box: 'Contextual control' }],
  4: [{ h: 'Romans 8:28: observations' }],
  5: [{ box: 'Original meaning statement' }, { h: 'What this rules out' }],
  6: [{ h: 'Romans 8:28: candidate thrusts' }],
  7: [{ h: 'Romans 8:28: doctrine collection' }, { box: 'Doctrine' }],
  8: [{ h: 'Romans 8:28: Scripture reinforcement' }, { box: 'Guardrail' }],
  9: [{ h: 'Romans 8:28: worked meditation' }],
  10: [{ box: 'Pastoral burden' }, { box: 'Proposition' }, { box: 'Aim' }],
  11: [{ h: 'Romans 8:28: interrogation' }],
  12: [{ h: 'Romans 8:28: deriving the outline' }, { box: 'Outline (revised)' }, { h: 'Why this is not copied' }],
  13: [{ points: true }],
  14: [{ h: 'Romans 8:28: application after each point' }],
  15: [
    { table: 0, title: 'First layer: spiritual condition' },
    { table: 1, title: 'Second layer: circumstance' },
  ],
  16: [{ h: 'Romans 8:28: Christ is already in the context' }, { box: 'Gospel turn' }],
  17: [{ box: 'Worked illustration' }, { box: 'A Scripture illustration' }, { box: "Flavel's caution" }],
  18: [{ h: 'Introduction: enter the actual problem' }, { box: 'Possible landing' }],
  19: [{ box: 'Romans 8:28: one-page skeleton' }],
};

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(dir, 'workbook.html')).href, { waitUntil: 'load' });

const examples = await page.evaluate((SPEC) => {
  const clean = (s) =>
    s
      .replace(/✎\s*REVISED\s*[—-]\s*R\d+\s*·?/g, '')
      .replace(/✎\s*R\d+/g, '')
      .replace(/\s*✎/g, '')
      .replace(/[ \t\r\f\v ]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/ +([,.;:)])/g, '$1')
      .trim();
  // Text with **bold** kept; revision marks dropped.
  const inline = (el) => {
    let s = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3) s += n.textContent;
      else if (n.nodeType === 1) {
        if (n.tagName === 'BR') s += '\n';
        else if (/✎/.test(n.textContent) && n.tagName === 'SPAN') continue;
        else if (n.tagName === 'B' || n.tagName === 'STRONG') {
          const t = inline(n).trim();
          if (t) s += `**${t}**`;
        } else s += inline(n);
      }
    }
    return s;
  };
  const text = (el) => clean(inline(el));
  const blocks = (el) => {
    const t = el.tagName;
    if (t === 'P') return text(el) ? [{ t: 'p', text: text(el) }] : [];
    if (t === 'H4' || t === 'H3') return [{ t: 'h', text: text(el) }];
    if (t === 'OL' || t === 'UL') return [...el.children].map((li, i) => ({ t: 'li', n: t === 'OL' ? i + 1 : undefined, text: text(li) }));
    if (t === 'TABLE') {
      const rows = [...el.querySelectorAll('tr')];
      const head = rows[0] && rows[0].querySelector('th') ? [...rows[0].children].map(text) : null;
      return [{ t: 'table', head: head ?? [], rows: rows.slice(head ? 1 : 0).map((r) => [...r.children].map(text)) }];
    }
    if (t === 'DIV' && (el.classList.contains('box') || el.classList.contains('point'))) {
      const label = el.querySelector(':scope > .label, :scope > h4');
      // Text straight in the box (the skeleton): one paragraph per blank line.
      const loose = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      let inner;
      if (loose) {
        const copy = el.cloneNode(true);
        copy.querySelector(':scope > .label, :scope > h4')?.remove();
        inner = clean(inline(copy))
          .split(/\n\s*\n/)
          .map((x) => clean(x))
          .filter(Boolean)
          .map((x) => ({ t: 'p', text: x }));
      } else inner = [...el.children].filter((c) => c !== label).flatMap(blocks);
      return [{ t: 'box', label: label ? text(label) : '', kind: [...el.classList].find((c) => c !== 'box' && c !== 'point') ?? '', blocks: inner }];
    }
    if (t === 'DIV' || t === 'SECTION') return [...el.children].flatMap(blocks);
    if (t === 'SPAN' && el.classList.contains('label')) return [];
    return text(el) ? [{ t: 'p', text: text(el) }] : [];
  };

  // A step can run over more than one page ("Step 13 continued").
  const pages = {};
  for (const head of document.querySelectorAll('.step-no')) {
    const n = Number(head.textContent.replace(/\D/g, ''));
    const section = head.closest('section');
    if (pages[n]) pages[n].append(...[...section.children].filter((c) => !c.classList.contains('step-head')).map((c) => c.cloneNode(true)));
    else pages[n] = section.cloneNode(true);
  }
  const result = {};
  for (const [key, section] of Object.entries(pages)) {
    const n = Number(key);
    const spec = SPEC[n];
    if (!spec) continue;
    const out = [];
    for (const part of spec) {
      if (part.box) {
        const box = [...section.querySelectorAll('div.box')].find((b) => b.querySelector('.label')?.textContent.trim().startsWith(part.box));
        if (!box) throw new Error(`Step ${n}: no box "${part.box}"`);
        out.push(...blocks(box));
      } else if (part.h) {
        const h3 = [...section.querySelectorAll('h3')].find((h) => h.textContent.trim().startsWith(part.h));
        if (!h3) throw new Error(`Step ${n}: no heading "${part.h}"`);
        const inner = [];
        for (let el = h3.nextElementSibling; el && el.tagName !== 'H3' && !el.classList.contains('work') && !el.classList.contains('box'); el = el.nextElementSibling) inner.push(...blocks(el));
        out.push({ t: 'box', label: text(h3), kind: '', blocks: inner });
      } else if (part.points) {
        for (const p of section.querySelectorAll('div.point')) out.push(...blocks(p));
      } else if (part.table != null) {
        const table = section.querySelectorAll('table')[part.table];
        if (!table) throw new Error(`Step ${n}: no table ${part.table}`);
        out.push({ t: 'box', label: part.title, kind: '', blocks: blocks(table) });
      }
    }
    result[n] = out;
  }
  return result;
}, SPEC);
await browser.close();

const ts = `// AUTO-GENERATED by docs/sermon-workbook/build-examples.mjs from workbook.html — do not edit by hand.
/* eslint-disable */
/** A piece of a step's worked example. Text marks bold with **…**. */
export type ExampleBlock =
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'li'; n?: number; text: string }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'box'; label: string; kind: string; blocks: ExampleBlock[] };

/** The workbook's Romans 8:28 worked example for each step (none for Step 20). */
export const EXAMPLES: Record<number, ExampleBlock[]> = ${JSON.stringify(examples, null, 1)};
`;
fs.writeFileSync(out, ts);
console.log(`Wrote ${path.relative(process.cwd(), out)}: steps ${Object.keys(examples).join(', ')}`);
