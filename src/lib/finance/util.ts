import type { Budget, Category, ImportRow, Kind, Plan, SummaryRow } from './types';

export const usd = (n: number, cents = true) => {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  return `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', cents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
};
/** With a + for money in, for lists of transactions. */
export const signedUsd = (n: number) => (n > 0 ? `+${usd(n)}` : usd(n));

/** "$1,234.50", "(12.00)", "-5" → a number, or null. */
export function parseAmount(s: string): number | null {
  const t = s.replace(/[$,\s]/g, '').replace(/−/g, '-');
  const m = /^(\()?([-+]?)(\d*\.?\d+|\d+\.)(-|\))?$/.exec(t);
  if (!m) return null;
  const n = Number(m[3]);
  if (!isFinite(n)) return null;
  const cents = Math.round(n * 100) / 100;
  return m[1] || m[2] === '-' || m[4] === '-' ? -cents || 0 : cents;
}

export const isDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return +m[1] >= 2000 && +m[1] <= 2100 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/** What to look for to know this payee again: the name without a store or reference number. '' if nothing would do. */
export function payeeKey(payee: string): string {
  const words = payee.trim().split(/\s+/);
  const cut = words.findIndex((w, i) => i > 0 && /\d|^#/.test(w));
  let key = (cut > 0 ? words.slice(0, cut) : words).join(' ').replace(/[\s*#:,.\-–—/]+$/, '');
  if (key.length > 40) key = key.slice(0, 40).replace(/\s+\S*$/, '');
  // Too plain to mean one payee ("CHECK 1024").
  if (key.length < 3 || /^(check|cheque|deposit|payment|transfer|withdrawal|purchase|debit|credit|ach|pos|atm|online|mobile|card|the|refund)( (check|deposit|payment|transfer|withdrawal|purchase|debit|credit|card))*$/i.test(key)) return '';
  return key;
}

/** A short code for each row of a bank's file, so the same row isn't added twice. Two alike on one day are two. */
export async function fileKeys(rows: ImportRow[]): Promise<string[]> {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${r.date}|${r.amount.toFixed(2)}|${r.payee.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `file:${hash(`${base}|${n}`)}`;
  });
}
function hash(s: string) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const tidyName = (n: string) => n.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(-60) || 'file';

export const subsOf = (c: Category, all: Category[]) => all.filter((x) => x.parent_id === c.id);

/** "Utilities: Gas" */
export function fullName(c: Category | undefined, all: Category[]) {
  const up = c?.parent_id ? all.find((x) => x.id === c.parent_id) : undefined;
  return up ? `${up.name}: ${c!.name}` : c?.name;
}

/** The categories a transaction can be put in, each followed by its subcategories. */
export function offered(all: Category[], kind: Kind) {
  const live = all.filter((c) => c.kind === kind && !c.archived);
  return live.filter((c) => !c.parent_id).flatMap((c) => [c, ...subsOf(c, live)]);
}

/** What a category has had in (income) or out (expense) over some months, not counting its subcategories. Refunds lower it. */
export function used(c: Category, summary: SummaryRow[], from: number, to: number) {
  const net = summary.filter((s) => s.category_id === c.id && s.month >= from && s.month <= to).reduce((n, s) => n + s.total, 0);
  return c.kind === 'income' ? net : -net || 0;
}

/** The same, with its subcategories. */
export const usedInAll = (c: Category, plan: Plan, from: number, to: number) => [c, ...subsOf(c, plan.categories)].reduce((n, x) => n + used(x, plan.summary, from, to), 0);

/** Several budgets as one: a month's if they all are, otherwise a year's. */
export function addUp(bs: { amount: number; per: Budget['per'] }[]): { amount: number; per: Budget['per'] } | undefined {
  if (!bs.length) return undefined;
  const per = bs.every((b) => b.per === 'month') ? 'month' : 'year';
  return { per, amount: Math.round(bs.reduce((n, b) => n + (b.per === 'month' && per === 'year' ? b.amount * 12 : b.amount), 0) * 100) / 100 };
}

/** A category's budget: its own amount, or what its subcategories add up to. */
export function budgetOf(c: Category, plan: Plan) {
  const own = (x: Category) => plan.budgets.find((b) => b.category_id === x.id);
  return own(c) ?? addUp(subsOf(c, plan.categories).flatMap((x) => (x.archived ? [] : own(x) ?? [])));
}

/** Its budget over the same months. A yearly amount is shown whole for the year, and a twelfth for a month. */
export function planned(b: Pick<Budget, 'amount' | 'per'> | undefined, months: number) {
  if (!b) return null;
  return Math.round((b.per === 'month' ? b.amount * months : (b.amount * months) / 12) * 100) / 100;
}
