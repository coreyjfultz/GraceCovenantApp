/**
 * The printed service order: a plain page for the pulpit, the readers and whoever helps run the
 * service. Separate from the bulletin, it lists each part with its time, the hymn, the passage (the
 * reference only, not the text), the confession paragraph, the sermon title, who reads or leads
 * each part, the brothers' prayer burdens and the other burdens. Names go here, never on the
 * bulletin. One portrait letter page, two if the service is long.
 */
import { church } from '@/church.config';

import { formatDate, formatTime24, parseLocalDate } from '../format';
import type { Service, ServicePart } from '../pastoral/types';
import { personWords, takesPerson, totalMinutes } from './plan';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "10:30" from the service's start and the minutes before this part; "0:12" when there's no start time. */
function clock(s: Service, minutes: number) {
  if (!s.time) return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  const [h, m] = s.time.split(':').map(Number);
  const t = h * 60 + m + minutes;
  return formatTime24(`${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
}

/** What the part is: the hymn, the reference, the paragraph, the sermon's title, the burden. */
function details(p: ServicePart): string[] {
  switch (p.kind) {
    case 'hymn':
      return [p.hymn];
    case 'call':
    case 'scripture':
      return [p.passage];
    case 'confession':
      return [p.reading ? `Chapter ${p.reading.chapter}, paragraph ${p.reading.paragraph}: ${p.reading.chapterTitle}` : ''];
    case 'catechism':
      return [p.catechism ? `Question ${p.catechism.n}: ${p.catechism.question}` : ''];
    case 'sermon':
      return [p.subject ? `“${p.subject}”` : '', p.passage];
    case 'assigned':
      return [p.subject ? `Burden: ${p.subject}` : ''];
    default:
      return [];
  }
}

export const orderSheetFileName = (s: Service) => `Service order ${formatDate(parseLocalDate(s.date), { year: true }).replace(',', '')}`;

export function orderSheetHtml(s: Service) {
  const d = parseLocalDate(s.date);
  const when = `${formatDate(d, { weekday: true, year: true })}${s.time ? ` · ${formatTime24(s.time)}` : ''}`;
  let at = 0;
  const rows = s.parts
    .map((p) => {
      const time = clock(s, at);
      at += Number(p.minutes) || 0;
      const what = details(p).filter(Boolean);
      const who = p.leader ? p.leader.name : takesPerson(p.kind) && p.kind === 'assigned' ? '—' : '';
      return `<tr>
        <td class="time">${esc(time)}</td>
        <td class="part"><div class="title">${esc(p.title)}</div>${what.map((x) => `<div class="what">${esc(x)}</div>`).join('')}</td>
        <td class="who">${who ? `<div class="by">${esc(personWords(p.kind).by)}</div><div class="name">${esc(who)}</div>` : ''}</td>
        <td class="min">${Number(p.minutes) || 0} min</td>
      </tr>`;
    })
    .join('');
  const burdens = s.burdens.trim();
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(orderSheetFileName(s))}</title><style>
  @page { size: letter portrait; margin: 0.6in; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #111; font-size: 12pt; }
  header { border-bottom: 2px solid #111; padding-bottom: 8pt; margin-bottom: 12pt; }
  .church { font-family: Arial, Helvetica, sans-serif; font-size: 9pt; letter-spacing: 1.5px; text-transform: uppercase; color: #555; }
  h1 { font-size: 22pt; margin-top: 2pt; }
  .when { font-size: 12pt; margin-top: 2pt; }
  .theme { font-size: 11pt; margin-top: 4pt; font-style: italic; }
  table { width: 100%; border-collapse: collapse; }
  tr { page-break-inside: avoid; }
  td { vertical-align: top; padding: 7pt 6pt 7pt 0; border-bottom: 1px solid #ccc; }
  td.time { width: 0.75in; font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; color: #444; white-space: nowrap; }
  td.part .title { font-weight: bold; font-size: 13pt; }
  td.part .what { font-size: 12pt; margin-top: 2pt; }
  td.who { width: 2in; }
  td.who .by { font-family: Arial, Helvetica, sans-serif; font-size: 8pt; text-transform: uppercase; letter-spacing: 1px; color: #666; }
  td.who .name { font-weight: bold; font-size: 12.5pt; }
  td.min { width: 0.6in; text-align: right; font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #666; white-space: nowrap; padding-right: 0; }
  .end { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; color: #444; margin-top: 6pt; }
  h2 { font-size: 13pt; margin-top: 16pt; margin-bottom: 4pt; }
  .burdens { white-space: pre-wrap; font-size: 12pt; line-height: 1.4; }
  </style></head><body>
  <header>
    <div class="church">${esc(church.name)} · Service order</div>
    <h1>${esc(s.title)}</h1>
    <div class="when">${esc(when)}</div>
    ${s.theme ? `<div class="theme">${esc(s.theme)}</div>` : ''}
  </header>
  <table>${rows}</table>
  <div class="end">${esc(clock(s, totalMinutes(s.parts)))} End · ${totalMinutes(s.parts)} minutes</div>
  ${burdens ? `<h2>Other burdens</h2><div class="burdens">${esc(burdens)}</div>` : ''}
  </body></html>`;
}
