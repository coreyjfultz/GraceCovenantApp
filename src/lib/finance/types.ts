/** The church's finances (docs/FINANCES.md). Amounts are dollars; on transactions, money out is below zero. */
export type Kind = 'income' | 'expense';
/** parent_id: the category this one is a subcategory of. One level only. */
export type Category = { id: string; name: string; kind: Kind; sort: number; archived: boolean; parent_id: string | null };
/** How often a budgeted amount comes. */
export type Per = 'week' | '2weeks' | 'month' | 'quarter' | 'half' | 'year' | 'once';
export type Budget = { category_id: string; year: number; amount: number; per: Per };
/** One category's money in or out in one month. category_id null: not sorted yet. */
export type SummaryRow = { category_id: string | null; month: number; money_in: boolean; total: number; n: number };
export type Plan = { categories: Category[]; budgets: Budget[]; summary: SummaryRow[] };

export type Account = {
  id: string;
  name: string;
  kind: 'bank' | 'card';
  institution: string;
  last4: string;
  /** Linked through Plaid: its transactions come in by themselves. */
  link_id: string | null;
  /** A card's: what is owed. */
  balance: number | null;
  balance_at: string | null;
};

export type Tx = {
  id: string;
  account_id: string;
  source: 'hand' | 'file' | 'bank';
  date: string;
  amount: number;
  payee: string;
  note: string;
  category_id: string | null;
  /** Between the church's own accounts (paying the card): not counted. */
  transfer: boolean;
  sorted_by: 'auto' | 'rule' | 'person' | null;
  pending: boolean;
  /** How many invoices are on it. */
  invoices: number;
};
export type TxFilter = { from?: string; to?: string; unsorted?: boolean; account?: string; categories?: string[]; search?: string };
/** Where a transaction is put: a category, a transfer, or back to be sorted (null). */
export type Place = { category_id: string } | { transfer: true } | null;

export type Rule = { id: string; match: string; category_id: string | null; transfer: boolean };

export type Invoice = {
  id: string;
  transaction_id: string | null;
  path: string;
  name: string;
  mime: string;
  payee: string;
  amount: number | null;
  date: string | null;
  category_id: string | null;
  note: string;
  created_at: string;
};

export type Method = 'online' | 'cash' | 'check' | 'other';
export type Gift = {
  id: string;
  source: 'hand' | 'stripe';
  date: string;
  amount: number;
  fee: number;
  refunded: number;
  method: Method;
  fund: string;
  giver_name: string;
  giver_email: string;
  note: string;
};

export type AlertPrefs = { gift: boolean; expense: boolean; deposit: boolean; over_budget: boolean; min_amount: number };

export type BankLink = { id: string; institution: string; synced_at: string | null; error: string | null };
export type Connections = {
  stripe: { on: boolean; test: boolean; synced_at: string | null; error: string | null };
  bank: { on: boolean; test: boolean; links: BankLink[] };
};

export type PickedFile = { name: string; mime: string; body: ArrayBuffer; uri: string };
export type ImportRow = { date: string; amount: number; payee: string };

export interface FinanceApi {
  plan(year: number): Promise<Plan>;
  /** parent_id left out: unchanged. */
  saveCategory(c: { id?: string; name: string; kind: Kind; archived?: boolean; sort?: number; parent_id?: string | null }): Promise<void>;
  /** amount null: no budget for it. */
  setBudget(category_id: string, year: number, amount: number | null, per: Per): Promise<void>;
  copyBudget(from: number, to: number): Promise<void>;

  accounts(): Promise<Account[]>;
  saveAccount(a: { id?: string; name: string; kind: Account['kind']; last4: string }): Promise<void>;
  deleteAccount(id: string): Promise<void>;
  importRows(account_id: string, rows: ImportRow[]): Promise<{ added: number; skipped: number }>;

  transactions(f: TxFilter): Promise<Tx[]>;
  transaction(id: string): Promise<Tx | null>;
  place(ids: string[], where: Place): Promise<void>;
  saveTransaction(t: { id?: string; account_id: string; date: string; amount: number; payee: string; note: string; category_id: string | null }): Promise<string>;
  saveNote(id: string, note: string): Promise<void>;
  deleteTransaction(id: string): Promise<void>;

  rules(): Promise<Rule[]>;
  saveRule(match: string, where: Exclude<Place, null>): Promise<void>;
  deleteRule(id: string): Promise<void>;

  invoices(f?: { transaction_id?: string }): Promise<Invoice[]>;
  invoice(id: string): Promise<Invoice | null>;
  saveInvoice(i: Partial<Invoice>, file?: PickedFile | null): Promise<string>;
  /** Put an invoice with a payment, or take it off one (null). */
  attach(id: string, transaction_id: string | null): Promise<void>;
  deleteInvoice(i: Invoice): Promise<void>;
  fileUrl(path: string): Promise<string>;

  gifts(year: number): Promise<Gift[]>;
  saveGift(g: Partial<Gift> & { date: string; amount: number }): Promise<void>;
  deleteGift(id: string): Promise<void>;

  prefs(): Promise<AlertPrefs>;
  savePrefs(p: AlertPrefs): Promise<void>;

  connections(): Promise<Connections>;
  /** Plaid's page to sign in to the bank (id: sign in again to one already linked). */
  startLink(id?: string): Promise<string>;
  finishLink(): Promise<{ linked: string[]; waiting: boolean; problem?: string }>;
  unlink(id: string): Promise<void>;
  syncNow(): Promise<{ gifts: number; transactions: number }>;
}
