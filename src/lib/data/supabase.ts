import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { toYMD } from '../format';
import type { AssistRequest, Backend, ChurchEvent, CustomRole, MemberRole, Permission, LiveDestination, LiveNow, LiveSettings, LiveStatus, OAuthProvider, Conversation, Message, MessageReport, PrayerRequest, Profile, SupplyNeed, SupplyPledge, Task, VolunteerOpportunity } from './types';

const PREP_BUCKET = 'sermon-prep';
const NOTE_BUCKET = 'note-photos';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;

/** Who is signed in on this device, from the sign-in saved here: known even while the server can't be reached. */
async function rememberedUser(): Promise<string | null> {
  try {
    const saved = await AsyncStorage.getItem((client!.auth as unknown as { storageKey: string }).storageKey);
    return (saved && JSON.parse(saved)?.user?.id) || null;
  } catch {
    return null;
  }
}

const NO_ANSWER = 'The church’s server isn’t answering right now. Please try again in a moment.';

/**
 * Keeps people signed in while the server is down or starting up:
 *  - Renewing a sign-in: only the sign-in service itself can end one. An error page from something in
 *    front of it, or a "too many requests", counts as no answer, and the sign-in is kept.
 *  - Everything else: when a sign-in can't be renewed, requests would go out as though nobody were signed
 *    in, and get empty answers. They fail instead, so nothing on the device is mistaken for deleted.
 */
const churchFetch: typeof fetch = async (input, init) => {
  const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (address.startsWith(`${url}/auth/v1/token`) && address.includes('grant_type=refresh_token')) {
    const res = await fetch(input, init);
    if (res.ok ? /json/.test(res.headers.get('content-type') ?? '') : await isRefusal(res)) return res;
    throw new TypeError(NO_ANSWER);
  }
  if (/\/(rest|storage|functions)\/v1\//.test(address) && address.startsWith(url!)) {
    const sent = new Headers(init?.headers).get('Authorization');
    if ((!sent || sent === `Bearer ${anonKey}`) && (await rememberedUser())) throw new TypeError(NO_ANSWER);
  }
  return fetch(input, init);
};

/** The sign-in service's own "no", which always names its reason. */
async function isRefusal(res: Response) {
  if (res.status >= 500 || res.status === 429) return false;
  const b = await res.clone().json().catch(() => null);
  return typeof b?.error_code === 'string' || (typeof b?.code === 'string' && !!b.code) || b?.error === 'invalid_grant';
}

export function getSupabase() {
  if (!url || !anonKey) return null;
  if (!client) {
    client = createClient(url, anonKey, {
      global: { fetch: churchFetch },
      auth: {
        storage: Platform.OS === 'web' && typeof window === 'undefined' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

/** The Windows app (desktop/), which runs the web version in its own window. */
const inWindowsApp = () => Platform.OS === 'web' && typeof navigator !== 'undefined' && /Electron/.test(navigator.userAgent);
let stopWaiting: (() => void) | null = null;

function check(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** Save with the reminders; without them on a church server that isn't updated yet. */
async function withReminders(rows: any, save: (rows: any) => PromiseLike<{ data: any; error: { message: string; code?: string } | null }>) {
  const res = await save(rows);
  if (res.error?.code !== 'PGRST204' || !/remind/.test(res.error.message)) return check(res);
  const strip = ({ reminders: _r, remind_time: _t, ...rest }: any) => rest;
  return check(await save(Array.isArray(rows) ? rows.map(strip) : strip(rows)));
}

export function createSupabaseBackend(sb: SupabaseClient): Backend {
  /** This device's push token, once registered. */
  let device: string | null = null;
  const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? (await rememberedUser());
  const requireUid = async () => {
    const id = await uid();
    if (!id) throw new Error('Please sign in first.');
    return id;
  };

  /** Finish a Google/Microsoft/Apple sign-in from the link it came back with. */
  /** Ask Claude, through the church's server. */
  async function ask<T = any>(req: AssistRequest): Promise<T> {
    const { data, error } = await sb.functions.invoke('sermon-assist', { body: req });
    if (error) {
      // The function's own message ("daily limit", "not set up") is in the response body.
      const ctx = (error as { context?: Response }).context;
      const msg = ctx && typeof ctx.json === 'function' ? await ctx.json().then((b: { error?: string }) => b?.error, () => null) : null;
      throw new Error(msg || error.message);
    }
    return data;
  }

  async function completeOAuth(link: string) {
    // The tokens come back after "#" (or "?"), e.g. gracecovenant://auth-callback#access_token=…&refresh_token=…
    const params: Record<string, string> = {};
    for (const part of link.split(/[?#]/).slice(1)) {
      for (const pair of part.split('&')) {
        const [k, v = ''] = pair.split('=');
        if (k) params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
      }
    }
    if (params.error_description || params.error) throw new Error(params.error_description || params.error);
    if (params.access_token && params.refresh_token) {
      check(await sb.auth.setSession({ access_token: params.access_token, refresh_token: params.refresh_token }));
      return true;
    }
    return false;
  }

  /**
   * The Windows app: sign in in the default browser (Google won't sign in inside an app's own
   * window), which comes back to the app as a gracecovenant://auth-callback link
   * (desktop/main.cjs). Starting again, e.g. after closing the browser, drops the earlier wait.
   */
  async function signInFromWindows(provider: OAuthProvider) {
    const redirectTo = 'gracecovenant://auth-callback';
    const data = check(
      await sb.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true, scopes: provider === 'azure' ? 'email' : undefined } }),
    );
    stopWaiting?.();
    const link = await new Promise<string | null>((resolve) => {
      const stopListening = window.desktop!.onSignInLink!((l) => l.startsWith(redirectTo) && finish(l));
      const timer = setTimeout(() => finish(null), 15 * 60_000);
      function finish(l: string | null) {
        stopListening();
        clearTimeout(timer);
        stopWaiting = null;
        resolve(l);
      }
      stopWaiting = () => finish(null);
      window.open(data.url, '_blank'); // desktop/main.cjs opens web addresses in the default browser
    });
    return link ? completeOAuth(link) : false;
  }

  /** Sign in with Apple, built into iOS: Apple vouches for the person with a signed token the server checks. */
  async function signInWithApple() {
    const Apple = await import('expo-apple-authentication');
    let cred: Awaited<ReturnType<typeof Apple.signInAsync>>;
    try {
      cred = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL] });
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
      throw e;
    }
    if (!cred.identityToken) throw new Error('Apple didn’t confirm the sign-in. Please try again.');
    const data = check(await sb.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken }));
    // Apple gives the person's name only the first time they sign in to the app; keep it.
    const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ').trim();
    if (name && data.user) {
      await sb.auth.updateUser({ data: { full_name: name } });
      await sb.from('profiles').update({ full_name: name }).eq('id', data.user.id).eq('full_name', '');
    }
    return true;
  }

  return {
    mode: 'supabase',

    async currentProfile() {
      const id = await uid();
      if (!id) return null;
      // Without an answer this throws: not hearing from the server isn't the same as being signed out.
      return (check(await sb.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile) ?? null;
    },
    rememberedUser,
    async signIn(email, password) {
      check(await sb.auth.signInWithPassword({ email, password }));
    },
    async signUp(email, password, fullName, guest) {
      const data = check(await sb.auth.signUp({ email, password, options: { data: guest ? { full_name: fullName, guest: 'true' } : { full_name: fullName } } }));
      return { needsConfirmation: !data.session };
    },
    async signOut() {
      // This phone's notifications were theirs (tasks, private messages): stop them.
      if (device) await sb.from('push_tokens').delete().eq('token', device).then(() => {}, () => {});
      device = null;
      // With the server down, this device is still signed out.
      if ((await sb.auth.signOut()).error) await sb.auth.signOut({ scope: 'local' });
    },
    async sendPasswordCode(email) {
      check(await sb.auth.resetPasswordForEmail(email));
    },
    async resetPassword(email, code, newPassword) {
      check(await sb.auth.verifyOtp({ email, token: code, type: 'recovery' }));
      check(await sb.auth.updateUser({ password: newPassword }));
    },
    async oauthProviders() {
      // Windows apps before 0.6.14 can't hear back from a sign-in finished in the browser.
      if (inWindowsApp() && !window.desktop?.onSignInLink) return [];
      // Ask the server which are turned on. A moment without the server (just installed, the computer
      // just woke, a blip in the connection) mustn't hide the buttons: try a few times, then fall back
      // on the last answer the server gave.
      const KEY = 'oauth-providers';
      let on: OAuthProvider[] | null = null;
      for (let i = 0; i < 4 && !on; i++) {
        if (i) await new Promise((r) => setTimeout(r, 1500 * i));
        try {
          const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey! } });
          if (!res.ok) continue;
          const s = (await res.json()) as { external?: Record<string, boolean> };
          on = (['google', 'azure', 'apple'] as OAuthProvider[]).filter((p) => s.external?.[p]);
        } catch {
          // try again
        }
      }
      if (on) AsyncStorage.setItem(KEY, JSON.stringify(on)).catch(() => {});
      else on = await AsyncStorage.getItem(KEY).then((v) => (v ? (JSON.parse(v) as OAuthProvider[]) : []), () => []);
      // Apple is offered on iPhones and iPads only, where it's built in; elsewhere Google and Microsoft are enough.
      if (Platform.OS !== 'ios') return on.filter((p) => p !== 'apple');
      // Apple's rule (App Store guideline 4.8): an iPhone app offering Google or Microsoft must offer Apple too.
      return on.includes('apple') ? ['apple', ...on.filter((p) => p !== 'apple')] : [];
    },
    async signInWithProvider(provider) {
      if (provider === 'apple' && Platform.OS === 'ios') return signInWithApple();
      if (inWindowsApp()) return signInFromWindows(provider);
      // The provider sends the person back here (the server must list it in ADDITIONAL_REDIRECT_URLS).
      // On the web the app may live in a folder of the church site (/webapp), so keep its base path.
      const redirectTo = Platform.OS === 'web' ? `${window.location.origin}${process.env.EXPO_BASE_URL ?? ''}/auth-callback` : Linking.createURL('auth-callback');
      const data = check(
        await sb.auth.signInWithOAuth({
          provider,
          // Microsoft gives the email address only when asked for it.
          options: { redirectTo, skipBrowserRedirect: Platform.OS !== 'web', scopes: provider === 'azure' ? 'email' : undefined },
        }),
      );
      if (Platform.OS === 'web') return false; // the page is on its way to the provider
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') return false;
      return completeOAuth(result.url);
    },
    completeOAuth,
    async deleteMyAccount() {
      const me = await requireUid();
      check(await sb.rpc('delete_my_account'));
      // The pictures of their notes are files, which the server doesn't delete with the account.
      const files = sb.storage.from(NOTE_BUCKET);
      for (let i = 0; i < 60; i++) {
        const { data } = await files.list(me, { limit: 100 });
        if (!data?.length || (await files.remove(data.map((f) => `${me}/${f.name}`))).error) break;
      }
      // The account no longer exists on the server, so only the copy on this device is cleared.
      await sb.auth.signOut({ scope: 'local' });
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(() => cb());
      return () => data.subscription.unsubscribe();
    },
    async updateMyProfile(patch) {
      const id = await requireUid();
      check(await sb.from('profiles').update(patch).eq('id', id));
    },

    async nasbReport(year) {
      const rows = check(await sb.rpc('nasb_report', { for_year: year })) as { readers: number; chapters: number }[] | null;
      return rows?.[0] ?? { readers: 0, chapters: 0 };
    },
    async listMembers() {
      return check(await sb.from('profiles').select('*').order('full_name')) as Profile[];
    },
    async setMemberRole(userId, role) {
      check(await sb.from('profiles').update({ role }).eq('id', userId));
    },
    async setMemberApproved(userId, approved) {
      check(await sb.from('profiles').update({ approved }).eq('id', userId));
    },
    async deleteWaitingAccount(userId) {
      const res = await sb.rpc('delete_waiting_account', { account: userId });
      if (res.error?.code === 'PGRST202') throw new Error('The church server needs its update for this: run install-app.sh again (docs/SELF_HOSTING.md).');
      check(res);
    },
    async setMyGuest(guest) {
      const id = await requireUid();
      check(await sb.from('profiles').update({ role: guest ? 'guest' : 'member' }).eq('id', id));
    },
    async myPermissions() {
      if (!(await uid())) return [];
      return (check(await sb.rpc('my_permissions')) as Permission[] | null) ?? [];
    },
    async listCustomRoles() {
      return check(await sb.from('custom_roles').select('id, name, permissions').order('name')) as CustomRole[];
    },
    async saveCustomRole(r) {
      const row = { name: r.name, permissions: r.permissions };
      if (r.id) check(await sb.from('custom_roles').update(row).eq('id', r.id));
      else check(await sb.from('custom_roles').insert(row));
    },
    async deleteCustomRole(id) {
      check(await sb.from('custom_roles').delete().eq('id', id));
    },
    async listMemberRoles() {
      return check(await sb.from('member_roles').select('user_id, role_id')) as MemberRole[];
    },
    async setMemberCustomRole(userId, roleId, on) {
      if (on) check(await sb.from('member_roles').upsert({ user_id: userId, role_id: roleId }, { onConflict: 'user_id,role_id', ignoreDuplicates: true }));
      else check(await sb.from('member_roles').delete().eq('user_id', userId).eq('role_id', roleId));
    },

    async listSermons() {
      return check(await sb.from('sermons').select('*').order('preached_on', { ascending: false }).limit(500));
    },
    async getSermon(id) {
      return check(await sb.from('sermons').select('*').eq('id', id).maybeSingle());
    },
    async saveSermon({ id, ...s }) {
      check(id ? await sb.from('sermons').update(s).eq('id', id) : await sb.from('sermons').insert(s));
    },
    async deleteSermon(id) {
      check(await sb.from('sermons').delete().eq('id', id));
    },

    async listEvents(from, to) {
      const me = await uid();
      const events = check(await sb.from('events').select('*').gte('starts_at', from).lte('starts_at', to).order('starts_at')) as ChurchEvent[];
      if (!me || !events.length) return events;
      const mine = check(await sb.from('event_signups').select('event_id, guests, note').eq('user_id', me).in('event_id', events.map((e) => e.id))) as { event_id: string; guests: number; note: string | null }[];
      return events.map((e) => ({ ...e, my_signup: mine.find((m) => m.event_id === e.id) ?? null }));
    },
    async getEvent(id) {
      const me = await uid();
      const e = check(await sb.from('events').select('*').eq('id', id).maybeSingle()) as ChurchEvent | null;
      if (!e || !me) return e;
      const { data } = await sb.from('event_signups').select('guests, note').eq('event_id', id).eq('user_id', me).maybeSingle();
      return { ...e, my_signup: data ?? null };
    },
    async saveEvent({ id, signup_count: _c, my_signup: _m, ...e }: any) {
      await withReminders(e, (row) => (id ? sb.from('events').update(row).eq('id', id) : sb.from('events').insert(row)));
    },
    async deleteEvent(id) {
      check(await sb.from('events').delete().eq('id', id));
    },
    async signUpForEvent(eventId, guests, note) {
      const me = await requireUid();
      check(await sb.from('event_signups').upsert({ event_id: eventId, user_id: me, guests, note: note ?? null }, { onConflict: 'event_id,user_id' }));
    },
    async cancelEventSignup(eventId) {
      const me = await requireUid();
      check(await sb.from('event_signups').delete().eq('event_id', eventId).eq('user_id', me));
    },
    async listEventSignups(eventId) {
      return check(await sb.from('event_signups').select('*, profile:profiles(full_name)').eq('event_id', eventId).order('created_at'));
    },

    async listOpportunities() {
      const me = await uid();
      const since = new Date(Date.now() - 86400000).toISOString();
      const rows = check(
        await sb
          .from('volunteer_opportunities')
          .select('*, volunteer_signups(user_id, status, assigned_by, profile:profiles!volunteer_signups_user_id_fkey(full_name))')
          .gte('starts_at', since)
          .order('starts_at'),
      ) as any[];
      return rows.map(({ volunteer_signups: s = [], ...o }) => {
        const people = (s as any[]).map((x) => ({ user_id: x.user_id, name: x.profile?.full_name ?? 'Member', status: x.status ?? 'confirmed', assigned: !!x.assigned_by }));
        const serving = people.filter((p) => p.status !== 'declined');
        const mine = people.find((p) => p.user_id === me);
        const others: string[] = o.others ?? [];
        return {
          ...o,
          others,
          people,
          filled: serving.length + others.length,
          i_signed_up: !!mine && mine.status !== 'declined',
          my_status: mine?.status ?? null,
          volunteers: [...serving.map((p) => p.name), ...others],
        };
      }) as VolunteerOpportunity[];
    },
    async saveOpportunity({ id, filled: _f, i_signed_up: _i, my_status: _m, volunteers: _v, people: _p, ...o }: any) {
      await withReminders(o, (row) => (id ? sb.from('volunteer_opportunities').update(row).eq('id', id) : sb.from('volunteer_opportunities').insert(row)));
    },
    async addOpportunities(list) {
      if (list.length) await withReminders(list, (rows) => sb.from('volunteer_opportunities').insert(rows));
    },
    async updateSeries(seriesId, fromISO, patch) {
      await withReminders(patch, (p) => sb.from('volunteer_opportunities').update(p).eq('series_id', seriesId).gte('starts_at', fromISO));
    },
    async deleteSeries(seriesId, fromISO) {
      check(await sb.from('volunteer_opportunities').delete().eq('series_id', seriesId).gte('starts_at', fromISO));
    },
    async deleteOpportunity(id) {
      check(await sb.from('volunteer_opportunities').delete().eq('id', id));
    },
    async volunteer(id) {
      check(await sb.rpc('volunteer_for', { opportunity: id }));
    },
    async unvolunteer(id) {
      const me = await requireUid();
      check(await sb.from('volunteer_signups').delete().eq('opportunity_id', id).eq('user_id', me));
    },
    async assignVolunteer(opportunityId, userId) {
      const me = await requireUid();
      check(await sb.from('volunteer_signups').upsert({ opportunity_id: opportunityId, user_id: userId, status: 'asked', assigned_by: me, answered_at: null }, { onConflict: 'opportunity_id,user_id' }));
    },
    async removeVolunteer(opportunityId, userId) {
      check(await sb.from('volunteer_signups').delete().eq('opportunity_id', opportunityId).eq('user_id', userId));
    },
    async answerServing(opportunityId, yes) {
      check(await sb.rpc('answer_serving', { opportunity: opportunityId, yes }));
    },

    async listTasks() {
      if (!(await uid())) return [];
      const since = new Date(Date.now() - 60 * 86400000).toISOString();
      const res = await sb
        .from('tasks')
        .select('*, creator:profiles!tasks_created_by_fkey(full_name), assignee:profiles!tasks_assigned_to_fkey(full_name)')
        .or(`done_at.is.null,done_at.gte.${since}`)
        .order('due', { nullsFirst: false })
        .order('created_at');
      if (res.error?.code === 'PGRST205') throw new Error('Tasks need the church server’s next update.');
      return (check(res) as any[]).map(({ creator, assignee, ...t }) => ({ ...t, creator_name: creator?.full_name, assignee_name: assignee?.full_name })) as Task[];
    },
    async saveTask({ id, ...t }) {
      const row = { title: t.title, notes: t.notes, list: t.list, due: t.due, reminders: t.reminders, remind_time: t.remind_time, repeat: t.repeat, assigned_to: t.assigned_to };
      check(id ? await sb.from('tasks').update(row).eq('id', id) : await sb.from('tasks').insert(row));
    },
    async setTaskDone(id, done) {
      check(await sb.rpc('task_done', { task: id, done, today: toYMD(new Date()) }));
    },
    async deleteTask(id) {
      check(await sb.from('tasks').delete().eq('id', id));
    },

    async listSupplyNeeds(includeClosed) {
      const me = await uid();
      let q = sb.from('supply_needs').select('*, supply_pledges(*, profile:profiles(full_name))').order('closed').order('needed_by', { nullsFirst: false }).order('created_at', { ascending: false });
      if (!includeClosed) q = q.eq('closed', false);
      const rows = check(await q) as any[];
      return rows.map(({ supply_pledges: ps = [], ...n }) => {
        const pledges = (ps as any[])
          .map(({ profile, ...p }) => ({ ...p, name: profile?.full_name ?? 'Member' }))
          .sort((a, b) => a.created_at.localeCompare(b.created_at)) as SupplyPledge[];
        return {
          ...n,
          pledges,
          pledged: pledges.reduce((t, p) => t + p.quantity, 0),
          received: pledges.filter((p) => p.received_at).reduce((t, p) => t + p.quantity, 0),
          my_pledge: pledges.find((p) => p.user_id === me) ?? null,
        };
      }) as SupplyNeed[];
    },
    async saveSupplyNeed({ id, pledged: _a, received: _b, pledges: _c, my_pledge: _d, created_at: _e, ...n }: any) {
      check(id ? await sb.from('supply_needs').update(n).eq('id', id) : await sb.from('supply_needs').insert(n));
    },
    async deleteSupplyNeed(id) {
      check(await sb.from('supply_needs').delete().eq('id', id));
    },
    async pledgeSupply(needId, quantity, note) {
      const me = await requireUid();
      check(await sb.from('supply_pledges').upsert({ need_id: needId, user_id: me, quantity, note }, { onConflict: 'need_id,user_id' }));
    },
    async withdrawPledge(needId) {
      const me = await requireUid();
      check(await sb.from('supply_pledges').delete().eq('need_id', needId).eq('user_id', me));
    },
    async markPledgeReceived(pledgeId, received) {
      check(await sb.from('supply_pledges').update({ received_at: received ? new Date().toISOString() : null }).eq('id', pledgeId));
    },
    async removePledge(pledgeId) {
      check(await sb.from('supply_pledges').delete().eq('id', pledgeId));
    },

    async listPrayerRequests(scope) {
      if (scope === 'public') return check(await sb.from('prayer_list').select('*').order('created_at', { ascending: false }).limit(300)) as PrayerRequest[];
      const me = await requireUid();
      // Name the author link: requests also reach profiles through prayer_prayed, which the server can't choose between.
      let q = sb.from('prayer_requests').select('*, author:profiles!prayer_requests_user_id_fkey(full_name)').order('created_at', { ascending: false }).limit(500);
      if (scope === 'mine') q = q.eq('user_id', me);
      const rows = check(await q) as any[];
      return rows.map(({ author, ...r }) => ({ ...r, author_name: author?.full_name ?? null }));
    },
    async submitPrayerRequest(r) {
      check(await sb.from('prayer_requests').insert(r));
    },
    async markPrayed(id) {
      check(await sb.rpc('pray_for', { request: id }));
    },
    async markAnswered(id, note) {
      check(await sb.from('prayer_requests').update({ status: 'answered', answer_note: note ?? null }).eq('id', id));
    },
    async setPrayerHidden(id, hidden) {
      check(await sb.from('prayer_requests').update({ hidden }).eq('id', id));
    },
    async updatePrayerRequest(id, r) {
      const rows = check(await sb.from('prayer_requests').update(r).eq('id', id).select('id')) as unknown[];
      if (!rows.length) throw new Error('Only the person who sent a request can change it.');
    },
    async deletePrayerRequest(id) {
      check(await sb.from('prayer_requests').delete().eq('id', id));
    },

    async listConversations() {
      return check(await sb.rpc('my_conversations')) as Conversation[];
    },
    async listJoinableGroups() {
      return check(await sb.rpc('joinable_groups')) as Conversation[];
    },
    async getConversation(id) {
      const rows = check(await sb.rpc('my_conversations')) as Conversation[];
      const found = rows.find((c) => c.id === id);
      if (found) return found;
      const g = check(await sb.from('conversations').select('*').eq('id', id).maybeSingle()) as any;
      return g ? { ...g, is_member: false } : null;
    },
    async listMessages(id) {
      const rows = check(await sb.from('messages').select('*, sender:profiles(full_name)').eq('conversation_id', id).order('created_at', { ascending: false }).limit(200)) as any[];
      return rows.reverse().map(({ sender, ...m }) => ({ ...m, sender_name: sender?.full_name ?? 'Member' }));
    },
    async sendMessage(id, body) {
      check(await sb.from('messages').insert({ conversation_id: id, body }));
    },
    subscribeMessages(id, cb) {
      const names = new Map<string, string>();
      const channel = sb
        .channel(`messages:${id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, async (payload) => {
          const m = payload.new as Message;
          if (!names.has(m.sender_id)) {
            const { data } = await sb.from('profiles').select('full_name').eq('id', m.sender_id).maybeSingle();
            names.set(m.sender_id, data?.full_name ?? 'Member');
          }
          cb({ ...m, sender_name: names.get(m.sender_id) });
        })
        .subscribe();
      return () => {
        sb.removeChannel(channel);
      };
    },
    async reportMessage(messageId, reason) {
      check(await sb.rpc('report_message', { message: messageId, why: reason ?? '' }));
    },
    async listBlocked() {
      const rows = check(await sb.from('user_blocks').select('blocked_id, person:profiles!user_blocks_blocked_id_fkey(full_name)').order('created_at')) as any[];
      return rows.map((r) => ({ id: r.blocked_id, full_name: r.person?.full_name ?? 'Member' }));
    },
    async blockMember(userId) {
      const { error } = await sb.from('user_blocks').insert({ blocked_id: userId });
      // Already blocked is fine.
      if (error && (error as { code?: string }).code !== '23505') throw new Error(error.message);
    },
    async unblockMember(userId) {
      const me = await requireUid();
      check(await sb.from('user_blocks').delete().eq('blocker_id', me).eq('blocked_id', userId));
    },
    async listOpenReports() {
      return check(await sb.rpc('open_reports')) as MessageReport[];
    },
    async settleReport(reportId, removeMessage) {
      check(await sb.rpc('settle_report', { report: reportId, remove: removeMessage }));
    },
    async startDirectConversation(userId) {
      return check(await sb.rpc('start_direct_conversation', { other: userId })) as string;
    },
    async createGroup(g) {
      return check(await sb.rpc('create_group', { group_name: g.name, group_description: g.description ?? null, public_group: g.is_public, member_ids: g.memberIds })) as string;
    },
    async joinGroup(id) {
      check(await sb.rpc('join_group', { conversation: id }));
    },
    async leaveGroup(id) {
      const me = await requireUid();
      check(await sb.from('conversation_members').delete().eq('conversation_id', id).eq('user_id', me));
    },
    async listGroupMembers(id) {
      const rows = check(await sb.from('conversation_members').select('profile:profiles(*)').eq('conversation_id', id)) as any[];
      return rows.map((r) => r.profile).filter(Boolean);
    },
    async addGroupMembers(id, userIds) {
      check(await sb.from('conversation_members').upsert(userIds.map((u) => ({ conversation_id: id, user_id: u })), { onConflict: 'conversation_id,user_id' }));
    },
    async markRead(id) {
      check(await sb.rpc('mark_conversation_read', { conversation: id }));
    },

    async listHouseholds() {
      const rows = check(await sb.from('households').select('*, members:household_members(*)').order('name')) as any[];
      return rows.map((h) => ({ ...h, members: [...(h.members ?? [])].sort((a: any, b: any) => a.sort - b.sort) }));
    },
    async saveHousehold({ id, ...h }) {
      if (id) {
        check(await sb.from('households').update(h).eq('id', id));
        return id;
      }
      return (check(await sb.from('households').insert(h).select('id').single()) as { id: string }).id;
    },
    async deleteHousehold(id) {
      check(await sb.from('households').delete().eq('id', id));
    },
    async saveHouseholdMember({ id, ...m }) {
      if (id) {
        check(await sb.from('household_members').update(m).eq('id', id));
        return id;
      }
      return (check(await sb.from('household_members').insert(m).select('id').single()) as { id: string }).id;
    },
    async deleteHouseholdMember(id) {
      check(await sb.from('household_members').delete().eq('id', id));
    },

    async listAttendance(from, to) {
      const rows = check(
        await sb.from('attendance_services').select('*, marks:attendance_marks(person_id)').gte('date', from).lte('date', to).order('date', { ascending: false }).order('kind'),
      ) as any[];
      return rows.map(({ marks, created_by: _c, created_at: _a, updated_at: _u, ...s }) => ({ ...s, present: (marks ?? []).map((m: any) => m.person_id) }));
    },
    async getAttendance(id) {
      const row = check(await sb.from('attendance_services').select('*, marks:attendance_marks(person_id)').eq('id', id).maybeSingle()) as any;
      if (!row) return null;
      const { marks, created_by: _c, created_at: _a, updated_at: _u, ...s } = row;
      return { ...s, present: (marks ?? []).map((m: any) => m.person_id) };
    },
    async saveAttendanceService({ id, ...s }) {
      if (id) {
        check(await sb.from('attendance_services').update(s).eq('id', id));
        return id;
      }
      return (check(await sb.from('attendance_services').insert(s).select('id').single()) as { id: string }).id;
    },
    async deleteAttendanceService(id) {
      check(await sb.from('attendance_services').delete().eq('id', id));
    },
    async setPresent(serviceId, personIds, present) {
      if (!personIds.length) return;
      if (present) check(await sb.from('attendance_marks').upsert(personIds.map((p) => ({ service_id: serviceId, person_id: p })), { onConflict: 'service_id,person_id', ignoreDuplicates: true }));
      else check(await sb.from('attendance_marks').delete().eq('service_id', serviceId).in('person_id', personIds));
    },

    async listResources() {
      return check(await sb.from('resources').select('*').order('category').order('sort').order('title'));
    },
    async saveResource({ id, ...r }) {
      check(id ? await sb.from('resources').update(r).eq('id', id) : await sb.from('resources').insert(r));
    },
    async deleteResource(id) {
      check(await sb.from('resources').delete().eq('id', id));
    },

    async pullNotes(since) {
      const me = await uid();
      if (!me) return [];
      let q = sb.from('notes').select('*').order('updated_at').limit(1000);
      if (since) q = q.gt('updated_at', since);
      return check(await q);
    },
    async pushNotes(notes) {
      if (!notes.length) return true;
      const res = await sb.from('notes').upsert(notes, { onConflict: 'id' });
      if (res.error?.code !== 'PGRST204') {
        check(res);
        return true;
      }
      check(await sb.from('notes').upsert(notes.map(({ photos: _p, ...n }) => n), { onConflict: 'id' }));
      return false;
    },
    async uploadNotePhoto(id, body, mime) {
      check(await sb.storage.from(NOTE_BUCKET).upload(`${await requireUid()}/${id}`, body as ArrayBuffer, { contentType: mime, upsert: true }));
    },
    async notePhotoUrl(id) {
      return check(await sb.storage.from(NOTE_BUCKET).createSignedUrl(`${await requireUid()}/${id}`, 3600)).signedUrl;
    },
    async removeNotePhotos(ids) {
      const me = await requireUid();
      if (ids.length) check(await sb.storage.from(NOTE_BUCKET).remove(ids.map((id) => `${me}/${id}`)));
    },
    async readNotePhoto(image, mime, about) {
      try {
        return (await ask<{ text: string }>({ action: 'note', image, mediaType: mime, about })).text;
      } catch (e) {
        // What a church server answers from before members could do this.
        if (e instanceof Error && /Workshop is for pastors|Unknown action/.test(e.message)) throw new Error('The church server needs its update for this: run install-app.sh again (docs/SELF_HOSTING.md).');
        throw e;
      }
    },

    async pullStudies(since) {
      const me = await uid();
      if (!me) return [];
      let q = sb.from('bible_studies').select('id, title, passage, answers, clips, deleted, created_at, updated_at').order('updated_at').limit(1000);
      if (since) q = q.gt('updated_at', since);
      return check(await q);
    },
    async pushStudies(studies) {
      if (!studies.length) return;
      check(await sb.from('bible_studies').upsert(studies, { onConflict: 'id' }));
    },

    async pullPreps(since) {
      const me = await uid();
      if (!me) return [];
      let q = sb.from('sermon_preps').select('*').order('updated_at').limit(500);
      if (since) q = q.gt('updated_at', since);
      return check(await q);
    },
    async pushPreps(preps) {
      if (!preps.length) return;
      // A server not yet updated lacks the newer columns: leave out each one it names and keep
      // syncing everything else.
      let rows: Record<string, unknown>[] = preps;
      const newer = ['manuscript', 'completed_at'];
      for (;;) {
        const r = await sb.from('sermon_preps').upsert(rows, { onConflict: 'id' });
        const missing = r.error && newer.find((c) => r.error!.message.includes(c) && c in (rows[0] ?? {}));
        if (!missing) return void check(r);
        rows = rows.map(({ [missing]: _x, ...p }) => p);
      }
    },
    async pullPastoral(since) {
      const me = await uid();
      if (!me) return [];
      let q = sb.from('pastoral_items').select('id, kind, data, deleted, created_at, updated_at').order('updated_at').limit(2000);
      if (since) q = q.gt('updated_at', since);
      return check(await q);
    },
    async pushPastoral(items) {
      if (!items.length) return;
      check(await sb.from('pastoral_items').upsert(items, { onConflict: 'id' }));
    },
    async pullPrayerItems(since) {
      const me = await uid();
      if (!me) return [];
      let q = sb.from('prayer_items').select('id, kind, data, deleted, created_at, updated_at').order('updated_at').limit(2000);
      if (since) q = q.gt('updated_at', since);
      return check(await q);
    },
    async pushPrayerItems(items) {
      if (!items.length) return;
      check(await sb.from('prayer_items').upsert(items, { onConflict: 'id' }));
    },
    async pullMemberState(since) {
      const me = await uid();
      if (!me) return [];
      let q = sb.from('member_state').select('key, value, updated_at').order('updated_at').limit(1000);
      if (since) q = q.gt('updated_at', since);
      return check(await q);
    },
    async pushMemberState(rows) {
      const me = await uid();
      if (!me || !rows.length) return;
      check(await sb.from('member_state').upsert(rows.map((r) => ({ user_id: me, key: r.key, value: r.value })), { onConflict: 'user_id,key' }));
    },
    async liveNow() {
      const rows = check(await sb.rpc('live_now')) as LiveNow[] | null;
      return rows?.[0] ?? null;
    },
    async liveSettings() {
      return check(await sb.from('live_settings').select('title, ingest_url, playback_url, room_url, stream_key, shown, updated_at').eq('id', 1).maybeSingle()) as LiveSettings | null;
    },
    async updateLiveSettings(patch) {
      check(await sb.from('live_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1));
    },
    async newStreamKey() {
      return check(await sb.rpc('live_new_key')) as string;
    },
    async liveStatus() {
      return check(await sb.from('live_status').select('is_live, started_at, ended_at, destinations, updated_at').eq('id', 1).maybeSingle()) as LiveStatus | null;
    },
    async liveDestinations() {
      return check(await sb.from('live_destinations').select('id, name, platform, url, stream_key, enabled, created_at').order('created_at')) as LiveDestination[];
    },
    async saveLiveDestination(d) {
      const { id, ...rest } = d;
      if (id) check(await sb.from('live_destinations').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id));
      else check(await sb.from('live_destinations').insert(rest));
    },
    async deleteLiveDestination(id) {
      check(await sb.from('live_destinations').delete().eq('id', id));
    },
    async uploadPrepPhoto(prepId, file) {
      const me = await requireUid();
      const type = file.mimeType || 'image/jpeg';
      const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      const path = `${me}/${prepId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      // Phones give a file path; read it as bytes. (A fetch of a file:// path works on iOS, Android and web.)
      const body = file.base64 ? Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0)) : await (await fetch(file.uri)).arrayBuffer();
      check(await sb.storage.from(PREP_BUCKET).upload(path, body, { contentType: type, upsert: false }));
      return path;
    },
    async prepPhotoUrl(path) {
      const data = check(await sb.storage.from(PREP_BUCKET).createSignedUrl(path, 3600));
      return data.signedUrl;
    },
    async removePrepPhotos(paths) {
      if (paths.length) check(await sb.storage.from(PREP_BUCKET).remove(paths));
    },
    assist: ask,

    async registerPushToken(token, platform) {
      const me = await uid();
      if (!me) return;
      const res = await sb.rpc('register_push_token', { device_token: token, device_platform: platform });
      // A church server that isn't updated yet.
      if (res.error?.code === 'PGRST202') check(await sb.from('push_tokens').upsert({ token, user_id: me, platform, updated_at: new Date().toISOString() }, { onConflict: 'token' }));
      else check(res);
      device = token;
    },
  };
}
