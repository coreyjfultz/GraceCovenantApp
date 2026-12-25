/** Pretend finances kept on this device, for the demo. */
import { toYMD } from '../format';
import { getJSON, setJSON } from '../storage';
import type { Account, AlertPrefs, Budget, Category, FinanceApi, Gift, Invoice, Rule, SummaryRow, Tx } from './types';
import { fileKeys } from './util';

type DemoTx = Omit<Tx, 'invoices'> & { key?: string };
type DB = { categories: Category[]; budgets: Budget[]; accounts: Account[]; txs: DemoTx[]; rules: Rule[]; invoices: Invoice[]; gifts: Gift[]; prefs: AlertPrefs };
const KEY = 'demo-finance-1';
let n = 0;
const id = () => `f${Date.now().toString(36)}${(n++).toString(36)}`;
const day = (back: number) => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return toYMD(d);
};

function seed(): DB {
  const cat = (cid: string, name: string, kind: Category['kind'], sort: number, parent_id: string | null = null): Category => ({ id: cid, name, kind, sort, archived: false, parent_id });
  const categories = [
    cat('tithes', 'Tithes & offerings', 'income', 1), cat('designated', 'Designated gifts', 'income', 2), cat('other-in', 'Other income', 'income', 3),
    cat('staff', 'Pastor & staff', 'expense', 1), cat('building', 'Building & property', 'expense', 2), cat('utilities', 'Utilities', 'expense', 3), cat('office', 'Office & supplies', 'expense', 4),
    cat('ministry', 'Ministry & events', 'expense', 5), cat('missions', 'Missions & benevolence', 'expense', 6), cat('tech', 'Technology & streaming', 'expense', 7), cat('insurance', 'Insurance', 'expense', 8),
    cat('electric', 'Electric', 'expense', 1, 'utilities'), cat('gas', 'Gas', 'expense', 2, 'utilities'), cat('water', 'Water', 'expense', 3, 'utilities'),
  ];
  const year = new Date().getFullYear();
  const b = (category_id: string, amount: number, per: Budget['per']): Budget => ({ category_id, year, amount, per });
  const t = (account_id: string, back: number, amount: number, payee: string, category_id: string | null, more: Partial<DemoTx> = {}): DemoTx => ({
    id: id(), account_id, source: 'bank', date: day(back), amount, payee, note: '', category_id, transfer: false, sorted_by: category_id ? 'rule' : null, pending: false, ...more,
  });
  const gift = (back: number, amount: number, giver_name: string, fund: string, more: Partial<Gift> = {}): Gift => ({
    id: id(), source: 'stripe', date: day(back), amount, fee: Math.round((amount * 0.022 + 0.3) * 100) / 100, refunded: 0, method: 'online', fund, giver_name, giver_email: '', note: '', ...more,
  });
  const camera = t('card', 6, -312.4, 'B&H PHOTO 800-606-6969', 'tech', { sorted_by: 'person' });
  return {
    categories,
    budgets: [b('tithes', 9000, 'month'), b('designated', 6000, 'year'), b('staff', 5200, 'month'), b('building', 900, 'month'), b('electric', 260, 'month'), b('gas', 60, 'month'), b('water', 300, 'quarter'), b('office', 150, 'month'), b('ministry', 3600, 'year'), b('missions', 700, 'month'), b('insurance', 2900, 'year'), b('tech', 250, 'month')],
    accounts: [
      { id: 'bank', name: 'Church checking', kind: 'bank', institution: 'First Bank (sample)', last4: '4411', link_id: 'l1', balance: 18240.55, balance_at: new Date().toISOString() },
      { id: 'card', name: 'American Express', kind: 'card', institution: 'American Express (sample)', last4: '1005', link_id: 'l2', balance: 486.12, balance_at: new Date().toISOString() },
    ],
    txs: [
      t('bank', 1, 2140, 'STRIPE TRANSFER', 'tithes'), t('bank', 3, 1875, 'COUNTER DEPOSIT', 'tithes', { sorted_by: 'person' }), t('bank', 8, 2315.5, 'STRIPE TRANSFER', 'tithes'), t('bank', 10, 1690, 'COUNTER DEPOSIT', 'tithes', { sorted_by: 'person' }),
      t('bank', 4, -2600, 'PAYROLL', 'staff'), t('bank', 18, -2600, 'PAYROLL', 'staff'), t('bank', 5, -211.87, 'DUKE ENERGY 0093', 'electric'), t('bank', 12, -96.4, 'CITY UTILITIES', 'water'), t('bank', 7, -500, 'MISSION SUPPORT', 'missions'),
      t('bank', 9, -540.1, 'AMEX EPAYMENT ACH PMT', null, { transfer: true, sorted_by: 'auto' }), t('card', 10, 540.1, 'AUTOPAY PAYMENT - THANK YOU', null, { transfer: true, sorted_by: 'auto' }),
      camera, t('card', 2, -86.4, 'COSTCO WHSE #1201', null), t('card', 1, -61.2, 'STAPLES #0412', null), t('card', 0, -43.75, 'SAMS CLUB #6318', null, { pending: true }), t('card', 13, -29.99, 'ZOOM.US 888-799-9666', 'tech'),
      t('card', 34, -148.2, 'STAPLES #0412', 'office', { sorted_by: 'person' }), t('bank', 36, 8420, 'STRIPE TRANSFER', 'tithes'), t('bank', 40, -5200, 'PAYROLL', 'staff'), t('bank', 41, -388.1, 'DUKE ENERGY 0093', 'electric'), t('bank', 63, 8900, 'STRIPE TRANSFER', 'tithes'), t('bank', 66, -5200, 'PAYROLL', 'staff'),
    ],
    rules: [
      { id: 'r1', match: 'Duke Energy', category_id: 'electric', transfer: false }, { id: 'r2', match: 'Payroll', category_id: 'staff', transfer: false }, { id: 'r3', match: 'Stripe transfer', category_id: 'tithes', transfer: false },
    ],
    invoices: [
      { id: 'i1', transaction_id: camera.id, path: '', name: 'camera-cable.pdf', mime: '', payee: 'B&H Photo', amount: 312.4, date: day(7), category_id: 'tech', note: 'Cable for the back camera', created_at: new Date().toISOString() },
      { id: 'i2', transaction_id: null, path: '', name: 'roof-repair.pdf', mime: '', payee: 'Miller Roofing', amount: 1250, date: day(3), category_id: 'building', note: '', created_at: new Date().toISOString() },
    ],
    gifts: [
      gift(1, 200, 'Thomas Reed', 'General'), gift(1, 150, 'Margaret Ellis', 'General'), gift(2, 50, 'Margaret Ellis', 'Missions'), gift(4, 425, 'James Carter', 'General'), gift(8, 200, 'Thomas Reed', 'General'), gift(9, 100, 'Ruth Bennett', 'Building'),
      gift(3, 640, '', 'General', { source: 'hand', method: 'cash', fee: 0, note: 'Sunday offering' }), gift(3, 300, 'Ruth Bennett', 'General', { source: 'hand', method: 'check', fee: 0 }), gift(36, 200, 'Thomas Reed', 'General'), gift(38, 425, 'James Carter', 'General'),
    ],
    prefs: { gift: true, expense: true, deposit: true, over_budget: true, min_amount: 0 },
  };
}

export function createDemoFinance(): FinanceApi {
  let db: DB | null = null;
  const urls = new Map<string, string>();
  const load = async () => (db ??= (await getJSON<DB | null>(KEY, null)) ?? seed());
  const save = () => setJSON(KEY, db);
  const has = (hay: string, needle: string) => hay.toLowerCase().includes(needle.trim().toLowerCase());
  const auto = (d: DB) => {
    for (const t of d.txs) {
      if (t.category_id || t.transfer) continue;
      const r = d.rules.filter((x) => has(t.payee, x.match)).sort((a, b) => b.match.length - a.match.length)[0];
      if (r) Object.assign(t, { category_id: r.category_id, transfer: r.transfer, sorted_by: 'rule' });
    }
    for (const i of d.invoices) {
      if (i.transaction_id || !i.amount || (i as { off?: boolean }).off) continue;
      const fit = d.txs.filter((t) => t.amount === -i.amount! && !d.invoices.some((o) => o.transaction_id === t.id));
      if (fit.length !== 1) continue;
      i.transaction_id = fit[0].id;
      if (!fit[0].category_id && i.category_id) Object.assign(fit[0], { category_id: i.category_id, sorted_by: 'auto' });
    }
  };
  const view = (t: DemoTx): Tx => ({ ...t, invoices: db!.invoices.filter((i) => i.transaction_id === t.id).length });
  const newest = <T extends { date: string }>(l: T[]) => [...l].sort((a, b) => b.date.localeCompare(a.date));

  return {
    async plan(year) {
      const d = await load();
      const sum = new Map<string, SummaryRow>();
      for (const t of d.txs) {
        if (t.transfer || !t.date.startsWith(String(year))) continue;
        const row = { category_id: t.category_id, month: Number(t.date.slice(5, 7)), money_in: t.amount > 0 };
        const k = JSON.stringify(row);
        const s = sum.get(k) ?? { ...row, total: 0, n: 0 };
        sum.set(k, { ...s, total: s.total + t.amount, n: s.n + 1 });
      }
      return { categories: [...d.categories].sort((a, b) => a.sort - b.sort).map((c) => ({ ...c, parent_id: c.parent_id ?? null })), budgets: d.budgets.filter((b) => b.year === year), summary: [...sum.values()] };
    },
    async saveCategory(c) {
      const d = await load();
      const old = d.categories.find((x) => x.id === c.id);
      if (old) Object.assign(old, { name: c.name, archived: c.archived ?? false, ...(c.parent_id === undefined ? {} : { parent_id: c.parent_id }) });
      else d.categories.push({ id: id(), name: c.name, kind: c.kind, sort: c.sort ?? 100, archived: false, parent_id: c.parent_id ?? null });
      save();
    },
    async setBudget(category_id, year, amount, per) {
      const d = await load();
      d.budgets = d.budgets.filter((b) => !(b.category_id === category_id && b.year === year));
      if (amount !== null) d.budgets.push({ category_id, year, amount, per });
      save();
    },
    async copyBudget(from, to) {
      const d = await load();
      const have = new Set(d.budgets.filter((b) => b.year === to).map((b) => b.category_id));
      d.budgets.push(...d.budgets.filter((b) => b.year === from && !have.has(b.category_id)).map((b) => ({ ...b, year: to })));
      save();
    },
    accounts: async () => (await load()).accounts.map((a) => ({ ...a })),
    async saveAccount(a) {
      const d = await load();
      const old = d.accounts.find((x) => x.id === a.id);
      if (old) Object.assign(old, { name: a.name, kind: a.kind, last4: a.last4 });
      else d.accounts.push({ id: id(), name: a.name, kind: a.kind, last4: a.last4, institution: '', link_id: null, balance: null, balance_at: null });
      save();
    },
    async deleteAccount(aid) {
      const d = await load();
      d.accounts = d.accounts.filter((a) => a.id !== aid);
      d.txs = d.txs.filter((t) => t.account_id !== aid);
      save();
    },
    async importRows(account_id, rows) {
      const d = await load();
      const keys = await fileKeys(rows);
      const have = new Set(d.txs.filter((t) => t.account_id === account_id).map((t) => t.key));
      const fresh = rows.map((r, i) => ({ ...r, key: keys[i] })).filter((r) => !have.has(r.key));
      d.txs.push(...fresh.map((r) => ({ id: id(), account_id, source: 'file' as const, note: '', category_id: null, transfer: false, sorted_by: null, pending: false, ...r })));
      auto(d);
      save();
      return { added: fresh.length, skipped: rows.length - fresh.length };
    },
    async transactions(f) {
      const d = await load();
      return newest(d.txs)
        .filter((t) => (!f.from || t.date >= f.from) && (!f.to || t.date <= f.to) && (!f.unsorted || (!t.category_id && !t.transfer)) && (!f.account || t.account_id === f.account) && (!f.categories || (!!t.category_id && f.categories.includes(t.category_id))) && (!f.search || has(t.payee, f.search)))
        .map(view);
    },
    async transaction(tid) {
      const t = (await load()).txs.find((x) => x.id === tid);
      return t ? view(t) : null;
    },
    async place(ids, where) {
      const d = await load();
      for (const t of d.txs) if (ids.includes(t.id)) Object.assign(t, { transfer: !!where && 'transfer' in where, category_id: where && 'category_id' in where ? where.category_id : null, sorted_by: where ? 'person' : null });
      save();
    },
    async saveTransaction(t) {
      const d = await load();
      const old = d.txs.find((x) => x.id === t.id);
      const row = { account_id: t.account_id, date: t.date, amount: t.amount, payee: t.payee, note: t.note };
      const nid = old?.id ?? id();
      if (old) Object.assign(old, row);
      else d.txs.push({ id: nid, source: 'hand', pending: false, transfer: false, category_id: t.category_id, sorted_by: t.category_id ? 'person' : null, ...row });
      auto(d);
      save();
      return nid;
    },
    async saveNote(tid, note) {
      Object.assign((await load()).txs.find((x) => x.id === tid) ?? {}, { note });
      save();
    },
    async deleteTransaction(tid) {
      const d = await load();
      d.txs = d.txs.filter((t) => t.id !== tid);
      d.invoices.forEach((i) => i.transaction_id === tid && (i.transaction_id = null));
      save();
    },
    rules: async () => (await load()).rules.map((r) => ({ ...r })),
    async saveRule(match, where) {
      const d = await load();
      d.rules = d.rules.filter((r) => r.match.toLowerCase() !== match.trim().toLowerCase());
      d.rules.push({ id: id(), match: match.trim(), transfer: 'transfer' in where, category_id: 'category_id' in where ? where.category_id : null });
      auto(d);
      save();
    },
    async deleteRule(rid) {
      const d = await load();
      d.rules = d.rules.filter((r) => r.id !== rid);
      save();
    },
    invoices: async (f) => (await load()).invoices.filter((i) => !f?.transaction_id || i.transaction_id === f.transaction_id).map((i) => ({ ...i })),
    invoice: async (iid) => (await load()).invoices.find((i) => i.id === iid) ?? null,
    async saveInvoice(i, file) {
      const d = await load();
      const nid = i.id ?? id();
      const { ...row } = i;
      if (file) {
        Object.assign(row, { path: `demo/${nid}`, name: file.name, mime: file.mime });
        urls.set(`demo/${nid}`, file.uri);
      }
      const old = d.invoices.find((x) => x.id === i.id);
      if (old) Object.assign(old, row);
      else d.invoices.unshift({ transaction_id: null, path: '', name: '', mime: '', payee: '', amount: null, date: null, category_id: null, note: '', created_at: new Date().toISOString(), ...row, id: nid });
      auto(d);
      save();
      return nid;
    },
    async attach(iid, transaction_id) {
      Object.assign((await load()).invoices.find((i) => i.id === iid) ?? {}, { transaction_id, off: true });
      save();
    },
    async deleteInvoice(i) {
      const d = await load();
      d.invoices = d.invoices.filter((x) => x.id !== i.id);
      save();
    },
    async fileUrl(path) {
      const u = urls.get(path);
      if (!u) throw new Error('The demo keeps a file only until the app is closed.');
      return u;
    },
    gifts: async (year) => newest((await load()).gifts.filter((g) => g.date.startsWith(String(year)))),
    async saveGift(g) {
      const d = await load();
      const old = d.gifts.find((x) => x.id === g.id);
      if (old) Object.assign(old, g);
      else d.gifts.push({ source: 'hand', fee: 0, refunded: 0, method: 'cash', fund: '', giver_name: '', giver_email: '', note: '', ...g, id: id() });
      save();
    },
    async deleteGift(gid) {
      const d = await load();
      d.gifts = d.gifts.filter((g) => g.id !== gid);
      save();
    },
    prefs: async () => ({ ...(await load()).prefs }),
    async savePrefs(p) {
      (await load()).prefs = p;
      save();
    },
    connections: async () => ({
      stripe: { on: true, test: true, synced_at: new Date().toISOString(), error: null },
      bank: { on: true, test: true, links: [{ id: 'l1', institution: 'First Bank (sample)', synced_at: new Date().toISOString(), error: null }, { id: 'l2', institution: 'American Express (sample)', synced_at: new Date().toISOString(), error: null }] },
    }),
    startLink: async () => {
      throw new Error('This is the demo: banks are linked in the church’s real app.');
    },
    finishLink: async () => ({ linked: [], waiting: false }),
    unlink: async () => {
      throw new Error('This is the demo: the banks here are pretend.');
    },
    syncNow: async () => ({ gifts: 0, transactions: 0 }),
  };
}
