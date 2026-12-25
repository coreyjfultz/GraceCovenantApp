import type { SupabaseClient } from '@supabase/supabase-js';

import type { Account, AlertPrefs, Budget, Category, FinanceApi, Gift, Invoice, Rule, SummaryRow, Tx } from './types';
import { fileKeys, perOf, tidyName } from './util';

const BUCKET = 'finance';
const TX = 'id, account_id, source, date, amount, payee, note, category_id, transfer, sorted_by, pending, invoices:finance_receipts(count)';
const INVOICE = 'id, transaction_id, path, name, mime, payee, amount, date, category_id, note, created_at';
const GIFT = 'id, source, date, amount, fee, refunded, method, fund, giver_name, giver_email, note';

type Res = { data: any; error: { message: string; code?: string } | null };

/** On a church server that hasn't been updated, say that rather than a database error. */
function check(res: Res): any {
  if (!res.error) return res.data;
  if (['PGRST205', 'PGRST202', 'PGRST204', '42P01'].includes(res.error.code ?? '')) throw new Error('The church server needs its update for this: run install-app.sh again (docs/FINANCES.md).');
  if (res.error.code === '23505') throw new Error('There is already one like that.');
  throw new Error(res.error.message);
}

/** The server gives at most a thousand rows at a time. */
async function every(get: (from: number, to: number) => PromiseLike<Res>, max = 20000): Promise<any[]> {
  const all: any[] = [];
  for (let at = 0; at < max; at += 1000) {
    const page = check(await get(at, at + 999)) as any[];
    all.push(...page);
    if (page.length < 1000) break;
  }
  return all;
}

const tx = (r: any): Tx => ({ ...r, amount: Number(r.amount), invoices: r.invoices?.[0]?.count ?? 0 });
const invoice = (r: any): Invoice => ({ ...r, amount: r.amount === null ? null : Number(r.amount) });
const gift = (r: any): Gift => ({ ...r, amount: Number(r.amount), fee: Number(r.fee), refunded: Number(r.refunded) });

export function createSupabaseFinance(sb: SupabaseClient): FinanceApi {
  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await sb.functions.invoke('finance', { body });
    if (!error) return data;
    const ctx = (error as { context?: Response }).context;
    const said = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null;
    throw new Error(said?.error ?? (ctx?.status === 404 ? 'The church server needs its update for this: run install-app.sh again (docs/FINANCES.md).' : 'The church server didn’t answer. Try again in a moment.'));
  };
  const one = (res: Res, what: string) => {
    if (!(check(res) as unknown[])?.length) throw new Error(`${what} isn’t here any more, or can’t be changed.`);
    return res.data[0];
  };

  return {
    async plan(year) {
      const [c, b, s] = await Promise.all([
        sb.from('finance_categories').select('*') // (parent_id isn't there on a server not updated since 0.6.41)
          .order('sort').order('name'),
        sb.from('finance_budgets').select('category_id, year, amount, per').eq('year', year),
        sb.rpc('finance_summary', { for_year: year }),
      ]);
      return {
        categories: (check(c) as Category[]).map((x) => ({ ...x, parent_id: x.parent_id ?? null })),
        budgets: (check(b) as Budget[]).map((x) => ({ ...x, amount: Number(x.amount) })),
        summary: (check(s) as SummaryRow[]).map((x) => ({ ...x, total: Number(x.total), n: Number(x.n) })),
      };
    },
    async saveCategory(c) {
      const up = c.parent_id === undefined ? {} : { parent_id: c.parent_id };
      if (c.id) one(await sb.from('finance_categories').update({ name: c.name.trim(), archived: c.archived ?? false, ...up }).eq('id', c.id).select('id'), 'That category');
      else check(await sb.from('finance_categories').insert({ name: c.name.trim(), kind: c.kind, sort: c.sort ?? 100, ...up }));
    },
    async setBudget(category_id, year, amount, per) {
      if (amount === null) check(await sb.from('finance_budgets').delete().eq('category_id', category_id).eq('year', year));
      else {
        const res = await sb.from('finance_budgets').upsert({ category_id, year, amount, per });
        // A server from before there was more than a month and a year.
        if (res.error?.code === '23514') throw new Error(`The church server needs its update for “${perOf(per).label}”: run install-app.sh again (docs/FINANCES.md).`);
        check(res);
      }
    },
    async copyBudget(from, to) {
      const rows = check(await sb.from('finance_budgets').select('category_id, amount, per').eq('year', from)) as Budget[];
      if (rows.length) check(await sb.from('finance_budgets').upsert(rows.map((r) => ({ ...r, year: to })), { ignoreDuplicates: true }));
    },

    async accounts() {
      const rows = check(await sb.from('finance_accounts').select('id, name, kind, institution, last4, link_id, balance, balance_at').order('kind').order('created_at')) as Account[];
      return rows.map((a) => ({ ...a, balance: a.balance === null ? null : Number(a.balance) }));
    },
    async saveAccount(a) {
      const row = { name: a.name.trim(), kind: a.kind, last4: a.last4.trim() };
      if (a.id) one(await sb.from('finance_accounts').update(row).eq('id', a.id).select('id'), 'That account');
      else check(await sb.from('finance_accounts').insert(row));
    },
    async deleteAccount(id) {
      one(await sb.from('finance_accounts').delete().eq('id', id).select('id'), 'That account');
    },
    async importRows(account_id, rows) {
      const keys = await fileKeys(rows);
      let added = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500).map((r, j) => ({ account_id, external_id: keys[i + j], source: 'file', date: r.date, amount: r.amount, payee: r.payee.slice(0, 300) }));
        added += (check(await sb.from('finance_transactions').upsert(part, { onConflict: 'account_id,external_id', ignoreDuplicates: true }).select('id')) as unknown[]).length;
      }
      return { added, skipped: rows.length - added };
    },

    async transactions(f) {
      const rows = await every((from, to) => {
        let q = sb.from('finance_transactions').select(TX).order('date', { ascending: false }).order('created_at', { ascending: false }).order('id');
        if (f.from) q = q.gte('date', f.from);
        if (f.to) q = q.lte('date', f.to);
        if (f.unsorted) q = q.is('category_id', null).eq('transfer', false);
        if (f.account) q = q.eq('account_id', f.account);
        if (f.categories) q = q.in('category_id', f.categories);
        if (f.search?.trim()) q = q.ilike('payee', `%${f.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
        return q.range(from, to);
      }, 5000);
      return rows.map(tx);
    },
    async transaction(id) {
      const r = check(await sb.from('finance_transactions').select(TX).eq('id', id).maybeSingle());
      return r ? tx(r) : null;
    },
    async place(ids, where) {
      const row = where && 'transfer' in where ? { transfer: true, category_id: null } : { transfer: false, category_id: where?.category_id ?? null };
      one(await sb.from('finance_transactions').update({ ...row, sorted_by: where ? 'person' : null }).in('id', ids).select('id'), 'That transaction');
    },
    async saveTransaction(t) {
      const row = { account_id: t.account_id, date: t.date, amount: t.amount, payee: t.payee.trim(), note: t.note.trim() };
      if (t.id) return one(await sb.from('finance_transactions').update(row).eq('id', t.id).select('id'), 'That transaction').id;
      return one(await sb.from('finance_transactions').insert({ ...row, category_id: t.category_id, sorted_by: t.category_id ? 'person' : null }).select('id'), 'That transaction').id;
    },
    async saveNote(id, note) {
      one(await sb.from('finance_transactions').update({ note: note.trim() }).eq('id', id).select('id'), 'That transaction');
    },
    async deleteTransaction(id) {
      one(await sb.from('finance_transactions').delete().eq('id', id).select('id'), 'That transaction');
    },

    async rules() {
      return check(await sb.from('finance_rules').select('id, match, category_id, transfer').order('match')) as Rule[];
    },
    async saveRule(match, where) {
      const row = 'transfer' in where ? { transfer: true, category_id: null } : { transfer: false, category_id: where.category_id };
      const text = match.trim();
      const old = ((check(await sb.from('finance_rules').select('id, match')) as Rule[]).find((r) => r.match.trim().toLowerCase() === text.toLowerCase()));
      if (old) check(await sb.from('finance_rules').update(row).eq('id', old.id));
      else check(await sb.from('finance_rules').insert({ match: text, ...row }));
    },
    async deleteRule(id) {
      check(await sb.from('finance_rules').delete().eq('id', id));
    },

    async invoices(f) {
      return (
        await every((from, to) => {
          let q = sb.from('finance_receipts').select(INVOICE).order('created_at', { ascending: false }).order('id');
          if (f?.transaction_id) q = q.eq('transaction_id', f.transaction_id);
          return q.range(from, to);
        }, 5000)
      ).map(invoice);
    },
    async invoice(id) {
      const r = check(await sb.from('finance_receipts').select(INVOICE).eq('id', id).maybeSingle());
      return r ? invoice(r) : null;
    },
    async saveInvoice(i, file) {
      const row: Record<string, unknown> = {};
      for (const k of ['transaction_id', 'payee', 'amount', 'date', 'category_id', 'note'] as const) if (i[k] !== undefined) row[k] = i[k];
      let uploaded = '';
      if (file) {
        uploaded = `${new Date().getFullYear()}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${tidyName(file.name)}`;
        const up = await sb.storage.from(BUCKET).upload(uploaded, file.body, { contentType: file.mime });
        if (up.error) throw new Error(up.error.message);
        Object.assign(row, { path: uploaded, name: file.name.slice(0, 200), mime: file.mime });
      }
      try {
        const res = i.id ? await sb.from('finance_receipts').update(row).eq('id', i.id).select('id') : await sb.from('finance_receipts').insert(row).select('id');
        const { id } = one(res, 'That invoice');
        if (uploaded && i.path) await sb.storage.from(BUCKET).remove([i.path]);
        return id;
      } catch (e) {
        if (uploaded) await sb.storage.from(BUCKET).remove([uploaded]).catch(() => {});
        throw e;
      }
    },
    async attach(id, transaction_id) {
      one(await sb.from('finance_receipts').update({ transaction_id, auto: false }).eq('id', id).select('id'), 'That invoice');
    },
    async deleteInvoice(i) {
      one(await sb.from('finance_receipts').delete().eq('id', i.id).select('id'), 'That invoice');
      if (i.path) await sb.storage.from(BUCKET).remove([i.path]);
    },
    async fileUrl(path) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
      if (error) throw new Error(error.message);
      return data.signedUrl;
    },

    async gifts(year) {
      return (
        await every((from, to) =>
          sb.from('finance_gifts').select(GIFT).gte('date', `${year}-01-01`).lte('date', `${year}-12-31`).order('date', { ascending: false }).order('id').range(from, to),
        )
      ).map(gift);
    },
    async saveGift(g) {
      const { id, source, fee: _fee, refunded: _refunded, ...row } = g;
      // What came from Stripe stays as it is; only what it was for, and a note, are the treasurer's.
      if (id) one(await sb.from('finance_gifts').update(source === 'stripe' ? { fund: row.fund, note: row.note } : row).eq('id', id).select('id'), 'That gift');
      else check(await sb.from('finance_gifts').insert(row));
    },
    async deleteGift(id) {
      one(await sb.from('finance_gifts').delete().eq('id', id).select('id'), 'That gift');
    },

    async prefs() {
      const r = check(await sb.from('finance_alert_prefs').select('gift, expense, deposit, over_budget, min_amount').maybeSingle()) as AlertPrefs | null;
      return r ? { ...r, min_amount: Number(r.min_amount) } : { gift: true, expense: true, deposit: true, over_budget: true, min_amount: 0 };
    },
    async savePrefs(p) {
      const { data } = await sb.auth.getSession();
      check(await sb.from('finance_alert_prefs').upsert({ ...p, user_id: data.session?.user.id, updated_at: new Date().toISOString() }));
    },

    connections: () => call({ action: 'status' }),
    startLink: async (id) => (await call({ action: 'link', id })).url,
    finishLink: () => call({ action: 'finish' }),
    unlink: async (id) => {
      await call({ action: 'unlink', id });
    },
    syncNow: () => call({ action: 'sync' }),
  };
}
