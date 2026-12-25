/** The budget beside what was really spent, as a CSV file for Excel or Google Sheets. */
import type { Plan } from './types';
import { budgetLines, budgetOf, inYear, perOf, used, usedInAll } from './util';

type Cell = string | number | null;
const money = (n: number) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
const cell = (v: Cell) => {
  if (v === null) return '';
  // A name that starts like a formula is kept as words.
  const s = typeof v === 'number' ? money(v) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function budgetCsv(plan: Plan, year: number, over: boolean) {
  const rows: Cell[][] = [['Section', 'Category', 'Subcategory', 'How often', 'Amount each time', `Budget for ${year}`, `Actual so far in ${year}`, over ? `Left at the end of ${year}` : `Left for the rest of ${year}`, 'Percent used']];
  const line = (names: [string, string, string], often: string, each: number | null, budget: number | null, actual: number) =>
    rows.push([...names, often, each, budget, actual, budget === null ? null : budget - actual, budget ? `${Math.round((actual / budget) * 100)}%` : null]);
  const totals = { expense: { budget: 0, actual: 0 }, income: { budget: 0, actual: 0 } };
  for (const kind of ['expense', 'income'] as const) {
    const name = kind === 'expense' ? 'Spending' : 'Income';
    const lines = budgetLines(plan, kind, 1, 12);
    for (const { c, rest } of lines) {
      const up = c.parent_id ? plan.categories.find((x) => x.id === c.parent_id) : undefined;
      const divided = !up && lines.some((l) => l.c.parent_id === c.id);
      const own = rest ? undefined : plan.budgets.find((b) => b.category_id === c.id);
      const b = rest ? undefined : budgetOf(c, plan);
      const actual = rest ? used(c, plan.summary, 1, 12) : usedInAll(c, plan, 1, 12);
      line([name, up?.name ?? c.name, rest ? 'Not in a subcategory' : up ? c.name : divided ? 'All of them' : ''], own ? perOf(own.per).label : b ? 'Added up' : '', own?.amount ?? null, b ? inYear(b) : null, actual);
      if (up || rest) continue;
      totals[kind].budget += inYear(b);
      totals[kind].actual += actual;
    }
    const waiting = plan.summary.filter((s) => !s.category_id && s.money_in === (kind === 'income')).reduce((n, s) => n + s.total, 0) * (kind === 'income' ? 1 : -1);
    if (waiting) line([name, 'Not in a category yet', ''], '', null, null, waiting);
    totals[kind].actual += waiting;
    line([name, `Total ${name.toLowerCase()}`, ''], '', null, totals[kind].budget, totals[kind].actual);
  }
  const { income, expense } = totals;
  rows.push(['Income less spending', '', '', '', null, income.budget - expense.budget, income.actual - expense.actual, null, null]);
  // The mark at the start tells Excel the file's letters are Unicode.
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
