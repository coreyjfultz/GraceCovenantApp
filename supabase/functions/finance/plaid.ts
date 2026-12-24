// The church's bank and cards, through Plaid. The person signs in to the bank on Plaid's own page
// ("Hosted Link"), so neither the app nor this server sees the password, and only the
// "transactions" product is asked for, which can look but not move money.
// https://plaid.com/docs/link/hosted-link/ and https://plaid.com/docs/api/products/transactions/
export type Tx = { account: string; id: string; was: string | null; date: string; amount: number; payee: string; pending: boolean; card_payment: boolean };
export type Account = { external_id: string; name: string; kind: 'bank' | 'card'; last4: string; balance: number | null };

export class PlaidError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

export function plaid(id: string, secret: string, env: string) {
  const base = Deno.env.get('PLAID_URL') || (env === 'sandbox' ? 'https://sandbox.plaid.com' : 'https://production.plaid.com');
  // deno-lint-ignore no-explicit-any
  const call = async (path: string, body: Record<string, unknown>): Promise<any> => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'PLAID-CLIENT-ID': id, 'PLAID-SECRET': secret },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new PlaidError(out.display_message || out.error_message || `Plaid answered with an error (${res.status}).`, out.error_code ?? String(res.status));
    return out;
  };

  return {
    /** A page of Plaid's to link a bank or card, or (with access) to sign in again to one already linked. */
    async start(user: string, church: string, access?: string): Promise<{ token: string; url: string }> {
      const r = await call('/link/token/create', {
        client_name: church.slice(0, 30),
        language: 'en',
        country_codes: ['US'],
        user: { client_user_id: user },
        hosted_link: { url_lifetime_seconds: 3600 },
        ...(access ? { access_token: access } : { products: ['transactions'], transactions: { days_requested: 400 } }),
      });
      if (!r.hosted_link_url) throw new PlaidError('Plaid didn’t give a page to open: ask Plaid to turn on Hosted Link for the church’s account.', 'NO_HOSTED_LINK');
      return { token: r.link_token, url: r.hosted_link_url };
    },
    /** What came of a page opened with start(). */
    async result(token: string): Promise<{ done: boolean; added: { public_token: string; institution: string }[] }> {
      const r = await call('/link/token/get', { link_token: token });
      // deno-lint-ignore no-explicit-any
      const sessions = (r.link_sessions ?? []) as any[];
      return {
        done: sessions.some((s) => s.finished_at && !s.exit),
        added: sessions.flatMap((s) => s.results?.item_add_results ?? []).map((a) => ({ public_token: a.public_token, institution: a.institution?.name ?? '' })),
      };
    },
    async exchange(public_token: string): Promise<{ access: string; item: string }> {
      const r = await call('/item/public_token/exchange', { public_token });
      return { access: r.access_token, item: r.item_id };
    },
    async accounts(access: string): Promise<Account[]> {
      return accountsFrom((await call('/accounts/get', { access_token: access })).accounts);
    },
    async remove(access: string) {
      await call('/item/remove', { access_token: access });
    },
    /** Everything new since the cursor. All its pages, or an error and nothing (so the next try starts again from the same place). */
    async sync(access: string, cursor: string | null) {
      const rows: Tx[] = [];
      const gone: string[] = [];
      let accounts: Account[] = [];
      let next = cursor ?? '';
      let ready = false;
      for (let page = 0; page < 200; page++) {
        const r = await call('/transactions/sync', { access_token: access, count: 500, ...(next ? { cursor: next } : {}) });
        rows.push(...[...r.added, ...r.modified].map(txFrom).filter((t): t is Tx => !!t));
        gone.push(...r.removed.map((x: { transaction_id: string }) => x.transaction_id));
        accounts = accountsFrom(r.accounts ?? []);
        ready = r.transactions_update_status === 'HISTORICAL_UPDATE_COMPLETE';
        next = r.next_cursor;
        if (!r.has_more) break;
      }
      return { rows, gone, accounts, cursor: next || null, ready };
    },
  };
}

// deno-lint-ignore no-explicit-any
const accountsFrom = (list: any[]): Account[] =>
  list
    .filter((a) => a.type === 'depository' || a.type === 'credit')
    .map((a) => ({ external_id: a.account_id, name: String(a.name || a.official_name || 'Account').slice(0, 80), kind: a.type === 'credit' ? 'card' : 'bank', last4: String(a.mask ?? '').slice(-4), balance: a.balances?.current ?? null }));

/** Plaid counts money out as above zero; the app, as below. */
// deno-lint-ignore no-explicit-any
export const txFrom = (t: any): Tx | null =>
  t.iso_currency_code && t.iso_currency_code !== 'USD'
    ? null
    : {
        account: t.account_id, id: t.transaction_id, was: t.pending_transaction_id ?? null, date: t.date,
        amount: -Math.round(t.amount * 100) / 100 || 0, payee: String(t.merchant_name || t.name || '').replace(/\s+/g, ' ').trim(), pending: !!t.pending,
        card_payment: t.personal_finance_category?.detailed === 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
      };

// ── The access tokens are kept encrypted, with a key that isn't in the database (FINANCE_KEY) ──
const keyFrom = async (secret: string) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function seal(text: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(secret), new TextEncoder().encode(text));
  return `${b64(iv)}.${b64(new Uint8Array(out))}`;
}
export async function unseal(sealed: string, secret: string) {
  const [iv, data] = sealed.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await keyFrom(secret), unb64(data)));
}
