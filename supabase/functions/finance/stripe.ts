// Reading gifts from Stripe, where ChurchTrac's online giving arrives. Only ever reads: the key is
// a restricted one ("rk_…") with read access to Charges, Customers and Balance transactions.
// https://docs.stripe.com/api/charges/list
export type Gift = { id: string; date: string; amount: number; fee: number; refunded: number; fund: string; name: string; email: string; note: string };

// deno-lint-ignore no-explicit-any
type Charge = any;

const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
const money = (cents: unknown) => Math.round(Number(cents) || 0) / 100;
/** The day it was given, by the church's calendar. */
const dayIn = (tz: string, seconds: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(seconds * 1000));

export function giftFrom(c: Charge, tz: string): Gift | null {
  if (c.status !== 'succeeded' || !c.paid || c.currency !== 'usd') return null;
  const customer = c.customer && typeof c.customer === 'object' ? c.customer : {};
  const meta = Object.entries((c.metadata ?? {}) as Record<string, string>).filter(([, v]) => clean(v));
  // What it was for, if whoever took the gift said so.
  const fund = meta.find(([k]) => /fund|categor|designat|campaign/i.test(k) && !/_?id$/i.test(k));
  const fee = c.balance_transaction && typeof c.balance_transaction === 'object' ? c.balance_transaction.fee : 0;
  return {
    id: c.id,
    date: dayIn(tz, c.created),
    amount: money(c.amount - (c.amount_refunded ?? 0)),
    fee: money(fee),
    refunded: money(c.amount_refunded),
    fund: clean(fund?.[1]),
    name: clean(c.billing_details?.name || customer.name),
    email: clean(c.billing_details?.email || c.receipt_email || customer.email).toLowerCase(),
    note: [clean(c.description), ...meta.filter((m) => m !== fund).map(([k, v]) => `${clean(k)}: ${clean(v)}`)].filter(Boolean).join(' · ').slice(0, 500),
  };
}

export async function stripeGifts(key: string, since: Date, until: Date | null, tz: string, base = 'https://api.stripe.com'): Promise<Gift[]> {
  const gifts: Gift[] = [];
  let after = '';
  for (let page = 0; page < 200; page++) {
    const q = new URLSearchParams({ limit: '100', 'created[gte]': String(Math.floor(since.getTime() / 1000)) });
    if (until) q.set('created[lt]', String(Math.floor(until.getTime() / 1000)));
    q.append('expand[]', 'data.balance_transaction');
    q.append('expand[]', 'data.customer');
    if (after) q.set('starting_after', after);
    const res = await fetch(`${base}/v1/charges?${q}`, { headers: { Authorization: `Bearer ${key}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) throw new Error('Stripe didn’t accept the key. Make a new restricted key and put it in again.');
      if (res.status === 403) throw new Error('The Stripe key can’t read the gifts: give it Read access to Charges, Customers and Balance transactions.');
      throw new Error(`Stripe answered with an error (${res.status}).`);
    }
    const list = (body.data ?? []) as Charge[];
    for (const c of list) {
      const g = giftFrom(c, tz);
      if (g) gifts.push(g);
    }
    if (!body.has_more || !list.length) break;
    after = list[list.length - 1].id;
  }
  return gifts;
}
