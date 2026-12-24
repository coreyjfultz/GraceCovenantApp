// The church's finances (docs/FINANCES.md): brings in gifts from Stripe and bank and card
// transactions from Plaid, and sends the alerts people have chosen. Nothing here can move money.
//
// Every ten minutes, by deploy/selfhost/install-app.sh with header x-cron-secret:
//   gifts, each linked bank or card (hourly), then alerts.
// From the app (POST, JSON, signed in, and allowed to see the finances):
//   { action: 'status' }              what is connected, and when it last came in
//   { action: 'link', id? }           → { url }: Plaid's page to link a bank or card (id: sign in again)
//   { action: 'finish' }              → { linked, waiting, problem? }: after that page
//   { action: 'unlink', id }          stop; what came in stays
//   { action: 'sync' }                bring everything in now
//
// Secrets, in .env.functions (deploy/selfhost/set-secret.sh); without them that part is off:
//   STRIPE_RESTRICTED_KEY  PLAID_CLIENT_ID  PLAID_SECRET  PLAID_ENV (sandbox to try it)  FINANCE_KEY
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { sendPush, truncate } from '../_shared/push.ts';
import { plaid, PlaidError, seal, unseal } from './plaid.ts';
import { stripeGifts } from './stripe.ts';
import { alertMessage, type FinanceAlert } from './text.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const TZ = env('CHURCH_TIMEZONE') || 'America/Indiana/Indianapolis';
const CHURCH = env('CHURCH_NAME') || 'Grace Covenant Church';
const STRIPE = env('STRIPE_RESTRICTED_KEY');
const KEY = env('FINANCE_KEY');
const bank = env('PLAID_CLIENT_ID') && env('PLAID_SECRET') && KEY ? plaid(env('PLAID_CLIENT_ID'), env('PLAID_SECRET'), env('PLAID_ENV')) : null;

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
const DAY = 86400_000;

type Link = { id: string; item_id: string; institution: string; token_enc: string; cursor: string | null; ready: boolean; synced_at: string | null; error: string | null };

// deno-lint-ignore no-explicit-any
const must = (r: { data: any; error: { message: string } | null }): any => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

// ── Gifts ──
async function syncGifts(sb: SupabaseClient, force = false) {
  if (!STRIPE) return 0;
  const st = must(await sb.from('finance_state').select('*').eq('id', 1).single());
  const now = Date.now();
  try {
    if (!/^rk_/.test(STRIPE)) throw new Error('Use a restricted Stripe key (it starts with rk_), which can only read.');
    let n = 0;
    const take = async (since: Date, until: Date | null, quiet: boolean) => {
      const gifts = await stripeGifts(STRIPE, since, until, TZ, env('STRIPE_URL') || undefined);
      for (let i = 0; i < gifts.length; i += 500) n += must(await sb.rpc('finance_take_gifts', { rows: gifts.slice(i, i + 500), quiet }));
    };
    const save = async (patch: Record<string, unknown>) => must(await sb.from('finance_state').update({ stripe_synced_at: new Date().toISOString(), stripe_error: null, ...patch }).eq('id', 1));

    // The first time: this year and last, a month at a time, carrying on at the next run if it
    // takes long (a function may only run for about a minute). No alerts for these.
    if (!st.stripe_full_at) {
      let from = st.stripe_through ? new Date(st.stripe_through) : new Date(Date.UTC(new Date().getUTCFullYear() - 1, 0, 1));
      while (from.getTime() < now) {
        if (Date.now() - now > 25_000) return n;
        const to = new Date(Math.min(from.getTime() + 31 * DAY, now));
        await take(from, to, true);
        await save({ stripe_through: to.toISOString() });
        from = to;
      }
      await save({ stripe_full_at: new Date().toISOString() });
      return n;
    }
    // Then the last two weeks each time (a bank transfer takes days to go through), and once a day
    // the last four months, for refunds.
    const full = force || now - Date.parse(st.stripe_full_at) > DAY;
    await take(new Date(now - (full ? 120 : 14) * DAY), null, false);
    await save(full ? { stripe_full_at: new Date().toISOString() } : {});
    return n;
  } catch (e) {
    await sb.from('finance_state').update({ stripe_error: message(e) }).eq('id', 1);
    return 0;
  }
}

// ── Banks and cards ──
async function syncLink(sb: SupabaseClient, link: Link) {
  try {
    const access = await unseal(link.token_enc, KEY);
    const r = await bank!.sync(access, link.cursor);
    for (const a of r.accounts) {
      if (a.balance !== null) must(await sb.from('finance_accounts').update({ balance: a.balance, balance_at: new Date().toISOString() }).eq('external_id', a.external_id));
    }
    let n = 0;
    // The rows first, all of them, then what went away: a pending purchase that went through is
    // both, and must keep its category.
    for (let i = 0; i < r.rows.length; i += 500) n += must(await sb.rpc('finance_take_transactions', { rows: r.rows.slice(i, i + 500), gone: [], quiet: !link.ready }));
    if (r.gone.length) must(await sb.rpc('finance_take_transactions', { rows: [], gone: r.gone, quiet: true }));
    must(await sb.from('finance_links').update({ cursor: r.cursor, ready: link.ready || r.ready, synced_at: new Date().toISOString(), error: null }).eq('id', link.id));
    return n;
  } catch (e) {
    const again = e instanceof PlaidError && e.code === 'ITEM_LOGIN_REQUIRED';
    await sb.from('finance_links').update({ error: again ? 'signin' : message(e) }).eq('id', link.id);
    return 0;
  }
}

async function syncBanks(sb: SupabaseClient, force = false) {
  if (!bank) return 0;
  const links = must(await sb.from('finance_links').select('*')) as Link[];
  let n = 0;
  for (const l of links) {
    // Hourly; more often while its past transactions are still arriving.
    const age = l.synced_at ? Date.now() - Date.parse(l.synced_at) : Infinity;
    if (force || !l.ready || age > 55 * 60_000) n += await syncLink(sb, l);
  }
  return n;
}

/** Finish linking for the pages people have been through. */
async function finishLinks(sb: SupabaseClient, user?: string) {
  const out = { linked: [] as string[], waiting: false, problem: undefined as string | undefined };
  if (!bank) return out;
  await sb.from('finance_link_sessions').delete().lt('created_at', new Date(Date.now() - 5 * 3600_000).toISOString());
  let q = sb.from('finance_link_sessions').select('*');
  if (user) q = q.eq('created_by', user);
  for (const s of must(await q)) {
    const r = await bank.result(s.link_token);
    if (!r.done && !r.added.length) {
      out.waiting = true;
      continue;
    }
    // Take it, so the schedule and the person don't both finish it.
    const mine = must(await sb.from('finance_link_sessions').delete().eq('link_token', s.link_token).select()) as unknown[];
    if (!mine.length) continue;
    if (s.link_id) {
      const l = must(await sb.from('finance_links').update({ error: null }).eq('id', s.link_id).select().maybeSingle()) as Link | null;
      if (l) {
        await syncLink(sb, l);
        out.linked.push(l.institution);
      }
      continue;
    }
    for (const a of r.added) {
      const { access, item } = await bank.exchange(a.public_token);
      const accounts = await bank.accounts(access);
      const have = must(await sb.from('finance_accounts').select('id, kind, last4, link_id, institution')) as { id: string; kind: string; last4: string; link_id: string | null; institution: string }[];
      // Linked already: a second time would count everything twice.
      const twice = accounts.filter((x) => x.last4 && have.some((h) => h.link_id && h.kind === x.kind && h.last4 === x.last4 && h.institution === a.institution));
      if (twice.length || !accounts.length) {
        await bank.remove(access).catch(() => {});
        out.problem = accounts.length ? `${a.institution || 'That bank'} is already linked (${twice.map((x) => `${x.name} …${x.last4}`).join(', ')}). To add another of its accounts, unlink it first, then link it with every account you want.` : `${a.institution || 'That bank'} has no checking, savings or card accounts to link.`;
        continue;
      }
      const link = must(await sb.from('finance_links').insert({ item_id: item, institution: a.institution, token_enc: await seal(access, KEY), created_by: s.created_by }).select().single()) as Link;
      for (const x of accounts) {
        // One kept by hand or from files, or linked before: carry on with it from the day after its last transaction.
        const same = have.filter((h) => !h.link_id && x.last4 && h.kind === x.kind && h.last4 === x.last4);
        const now = { external_id: x.external_id, link_id: link.id, institution: a.institution, balance: x.balance, balance_at: new Date().toISOString() };
        if (same.length === 1) {
          const last = must(await sb.from('finance_transactions').select('date').eq('account_id', same[0].id).order('date', { ascending: false }).limit(1).maybeSingle());
          const from = last ? new Date(Date.parse(`${last.date}T00:00:00Z`) + DAY).toISOString().slice(0, 10) : null;
          must(await sb.from('finance_accounts').update({ ...now, from_date: from }).eq('id', same[0].id));
        } else must(await sb.from('finance_accounts').insert({ ...now, name: x.name, kind: x.kind, last4: x.last4 }));
      }
      await syncLink(sb, link);
      out.linked.push(a.institution || 'the bank');
    }
  }
  return out;
}

async function sendAlerts(sb: SupabaseClient) {
  const alerts = must(await sb.rpc('take_finance_alerts', { tz: TZ })) as FinanceAlert[];
  if (!alerts.length) return 0;
  const tokens = must(await sb.from('push_tokens').select('token, user_id').in('user_id', [...new Set(alerts.map((a) => a.user_id))])) as { token: string; user_id: string }[];
  const messages = alerts.flatMap((a) => {
    const m = alertMessage(a);
    return tokens.filter((t) => t.user_id === a.user_id).map((t) => ({ to: t.token, title: truncate(m.title, 100), body: truncate(m.body), data: { url: m.url } }));
  });
  if (messages.length) await sendPush(messages);
  return messages.length;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = env('SUPABASE_URL');
  const sb = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'));
  try {
    const cron = req.headers.get('x-cron-secret');
    if (cron !== null) {
      if (!env('CRON_SECRET') || cron !== env('CRON_SECRET')) return new Response('forbidden', { status: 403 });
      await finishLinks(sb).catch((e) => console.error('finish', message(e)));
      const gifts = await syncGifts(sb).catch((e) => (console.error('gifts', message(e)), 0));
      const moves = await syncBanks(sb).catch((e) => (console.error('banks', message(e)), 0));
      return json({ gifts, transactions: moves, alerts: await sendAlerts(sb) });
    }

    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    const user = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: who } = await user.auth.getUser();
    if (!who?.user) return json({ error: 'Please sign in.' }, 401);
    const { data: allowed } = await user.rpc('can', { permission: 'finance' });
    if (allowed !== true) return json({ error: 'You don’t have access to the church’s finances.' }, 403);
    const body = await req.json().catch(() => ({}));

    if (body.action === 'link') {
      if (!bank) return json({ error: 'Linking a bank isn’t set up on the church server yet (docs/FINANCES.md).' }, 503);
      let link: Link | null = null;
      if (body.id) {
        link = must(await sb.from('finance_links').select('*').eq('id', String(body.id)).maybeSingle());
        if (!link) return json({ error: 'That isn’t linked any more.' }, 404);
      }
      const page = await bank.start(who.user.id, CHURCH, link ? await unseal(link.token_enc, KEY) : undefined);
      must(await sb.from('finance_link_sessions').insert({ link_token: page.token, link_id: link?.id ?? null, created_by: who.user.id }));
      return json({ url: page.url });
    }
    if (body.action === 'finish') return json(await finishLinks(sb, who.user.id));
    if (body.action === 'unlink') {
      const link = must(await sb.from('finance_links').select('*').eq('id', String(body.id)).maybeSingle()) as Link | null;
      if (link) {
        // Tell Plaid to stop (and stop charging for it). Kept if Plaid can't be reached, to try again.
        if (!bank) return json({ error: 'Plaid isn’t set up on the church server, so it can’t be told to stop.' }, 503);
        await bank.remove(await unseal(link.token_enc, KEY)).catch((e) => {
          if (!(e instanceof PlaidError && ['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN'].includes(e.code))) throw e;
        });
        must(await sb.from('finance_accounts').update({ external_id: null }).eq('link_id', link.id));
        must(await sb.from('finance_links').delete().eq('id', link.id));
      }
      return json({ ok: true });
    }
    if (body.action === 'sync') {
      const gifts = await syncGifts(sb, true);
      return json({ gifts, transactions: await syncBanks(sb, true) });
    }
    if (body.action === 'status') {
      const st = must(await sb.from('finance_state').select('*').eq('id', 1).single());
      const links = must(await sb.from('finance_links').select('id, institution, synced_at, error').order('created_at'));
      return json({
        stripe: { on: !!STRIPE, test: /_test_/.test(STRIPE), synced_at: st.stripe_synced_at, error: st.stripe_error },
        bank: { on: !!bank, test: env('PLAID_ENV') === 'sandbox', links },
      });
    }
    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: message(e) }, e instanceof PlaidError ? 502 : 500);
  }
});
