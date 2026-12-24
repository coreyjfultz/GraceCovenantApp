/**
 * Reading the file a bank or card company lets you download ("Export to CSV"), whatever its
 * columns are called. American Express shows purchases as positive numbers, most banks as
 * negative; some have separate columns for money out and in.
 */
import type { ImportRow } from './types';
import { parseAmount } from './util';

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/).slice(0, 20).join('\n');
  const count = (ch: string) => first.split(ch).length;
  const sep = count('\t') > count(',') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const pad = (n: number) => String(n).padStart(2, '0');
export function parseDay(s: string): string | null {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
    if (m) [mo, d, y] = [+m[1], +m[2], +m[3] + (m[3].length === 2 ? 2000 : 0)];
    else {
      const t = Date.parse(`${s} 12:00`);
      if (!/[A-Za-z]{3}/.test(s) || isNaN(t)) return null;
      const x = new Date(t);
      [y, mo, d] = [x.getFullYear(), x.getMonth() + 1, x.getDate()];
    }
  }
  const real = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && y <= 2100 && real.getUTCMonth() === mo - 1 && real.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}

export type Statement = { rows: ImportRow[]; unread: number };

/** Its transactions, with money out below zero. Throws in plain words if it isn't such a file. */
export function readStatement(text: string, kind: 'bank' | 'card'): Statement {
  const lines = parseCsv(text);
  const is = (cell: string, re: RegExp) => re.test(cell.toLowerCase());
  const DATE = /^(transaction |trans\.? |posted |posting |post |effective )?date( posted)?$/;
  const OUT = /^(debit|debits|withdrawal|withdrawals|money out|paid out|amount debit|debit amount|charges?)( \(.*\)| amount)?$/;
  const IN = /^(credit|credits|deposit|deposits|money in|paid in|amount credit|credit amount|payments?)( \(.*\)| amount)?$/;
  const AMOUNT = /^(transaction |trans\.? )?amount( \(.*\)| usd)?$/;
  const head = lines.slice(0, 30).findIndex((l) => l.some((c) => is(c, DATE)) && l.some((c) => is(c, AMOUNT) || is(c, OUT)));
  if (head < 0) throw new Error('This doesn’t look like a file of transactions: it needs a row of headings with a date and an amount. In the bank’s website, choose to export or download as CSV.');
  const h = lines[head];
  const find = (...res: RegExp[]) => {
    for (const re of res) {
      const i = h.findIndex((c) => is(c, re));
      if (i >= 0) return i;
    }
    return -1;
  };
  const date = find(/^trans.*date$/, /^date$/, DATE);
  const amount = find(AMOUNT);
  const out = amount >= 0 ? -1 : find(OUT);
  const into = amount >= 0 ? -1 : find(IN);
  const payee = find(/^(description|payee|merchant|name|merchant name|transaction description|original description)$/, /descr|payee|merchant|details|memo|narrative/);
  const type = find(/^(debit\/credit|credit\/debit|dr\/cr|cr\/dr|credit debit indicator|transaction type|type)$/);

  const rows: ImportRow[] = [];
  let unread = 0;
  let marked = false;
  for (const l of lines.slice(head + 1)) {
    const day = parseDay(l[date] ?? '');
    let n: number | null = null;
    if (amount >= 0) n = parseAmount(l[amount] ?? '');
    else {
      const o = parseAmount(l[out] ?? '');
      const c = parseAmount(l[into] ?? '');
      if (o) n = -Math.abs(o);
      else if (c) n = Math.abs(c);
    }
    if (!day || n === null) {
      // Totals and blank lines at the end aren't transactions.
      if (day || (l[date] ?? '').match(/\d/)) unread++;
      continue;
    }
    // "Debit" or "Credit" beside an amount with no sign.
    if (amount >= 0 && type >= 0 && /^(debit|dr|credit|cr)$/i.test(l[type] ?? '')) {
      marked = true;
      n = /^(debit|dr)$/i.test(l[type]) ? -Math.abs(n) : Math.abs(n);
    }
    if (n !== 0) rows.push({ date: day, amount: n, payee: (l[payee] ?? '').replace(/\s+/g, ' ').trim() });
  }
  if (!rows.length) throw new Error('No transactions were found in that file.');
  // A card's file with purchases above zero (American Express): most of a card's lines are purchases.
  if (kind === 'card' && amount >= 0 && !marked && rows.filter((r) => r.amount > 0).length * 2 > rows.length) rows.forEach((r) => (r.amount = -r.amount));
  return { rows, unread };
}
