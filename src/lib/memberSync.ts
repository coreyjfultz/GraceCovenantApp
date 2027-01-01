/**
 * Keeps a member's reading progress and settings the same on every device they sign in on: the
 * phone, the Windows app and the web app.
 *
 * Synced: the reading plan's check marks, Bible highlights and bookmarks, words highlighted in
 * books and devotionals, where they were reading in the Bible, how far they are in library
 * books, and the settings that belong to the person rather than the device (translation, the devotional on Home, verse numbers, paragraphs, the
 * hymnal's accompaniment). Text size, colours and the daily reminder stay per device: a phone and
 * a computer screen want different sizes, and a reminder is set on the device that rings.
 *
 * Each thing is saved on the device first, as before (storage.ts), and sent to the member's
 * account in the background (the member_state table, private to them). Changes from their other
 * devices are brought in when the app opens or comes back to the front. When the same thing was
 * changed on two devices before either could sync, the two are combined: each device's own
 * changes are kept (a reading ticked on one and another unticked on the other both stand).
 */
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { api } from './data';
import { getJSON, listStoredKeys, onLocalWrite, readStored, setJSON, writeStored } from './storage';
import { useSession } from './session';

const FIXED = new Set(['bible-highlights', 'reader-highlights', 'bible-bookmarks', 'bible-position', 'library-progress', 'prefs']);
export const isSynced = (key: string) => FIXED.has(key) || /^plan-progress:[A-Za-z0-9._-]+:\d{4}$/.test(key);

/** The settings that follow the person. */
const PERSONAL_PREFS = ['translation', 'esv', 'homeDevotional', 'hymnVoice', 'showVerseNumbers', 'paragraphMode'];
const pick = (v: unknown) => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(PERSONAL_PREFS.filter((k) => k in o).map((k) => [k, o[k]]));
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** What is sent for a key. */
const outgoing = (key: string, local: unknown) => (key === 'prefs' ? pick(local) : local);

/** The account's value, brought onto this device (which has no unsent changes to it). */
function bringIn(key: string, local: unknown, remote: unknown) {
  if (key === 'prefs') return { ...(isObj(local) ? local : {}), ...pick(remote) };
  return remote;
}

type Bookmarkish = { book: string; chapter: number; verse: number };
const markId = (b: Bookmarkish) => `${b.book}.${b.chapter}.${b.verse}`;

/** Each value as a map of its parts (a check mark, a highlighted verse, a bookmark, a book, a setting). */
function parts(key: string, v: unknown): Record<string, unknown> {
  if (key === 'bible-bookmarks') return Array.isArray(v) ? Object.fromEntries(v.map((b: Bookmarkish) => [markId(b), b])) : {};
  if (key === 'prefs') return pick(v);
  return isObj(v) ? v : {};
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const stamp = (v: unknown) => (isObj(v) && typeof v.updatedAt === 'string' ? v.updatedAt : '');

/**
 * This device changed the value since it last synced, and the account may have changes from
 * another device too. Each part takes this device's version where this device changed it (a
 * reading ticked or unticked, a highlight removed), and the account's otherwise; so both
 * devices' changes are kept, removals included. `base` is the value as last synced here.
 */
function merge(key: string, base: unknown, local: unknown, remote: unknown) {
  if (local === undefined) return bringIn(key, local, remote);
  if (key === 'bible-position') return local;
  const b = parts(key, base);
  const l = parts(key, local);
  const r = parts(key, remote);
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(b)])) {
    const mine = !same(l[k], b[k]);
    let v = mine ? l[k] : r[k];
    // The same book read on two devices: the later place wins.
    if (key === 'library-progress' && mine && l[k] && r[k] && !same(r[k], b[k]) && stamp(r[k]) > stamp(l[k])) v = r[k];
    if (v !== undefined) out[k] = v;
  }
  if (key === 'bible-bookmarks') return Object.values(out);
  if (key === 'prefs') return { ...(isObj(local) ? local : {}), ...out };
  return out;
}

// ── which keys have changes not yet sent (kept on the device, so none are lost if the app closes) ──

const DIRTY = 'member-sync:dirty';
const dirty = new Set<string>();
let dirtyLoaded: Promise<void> | null = null;
const loadDirty = () => (dirtyLoaded ??= getJSON<string[]>(DIRTY, []).then((keys) => keys.forEach((k) => dirty.add(k))));
const saveDirty = () => setJSON(DIRTY, [...dirty]);

let current: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const schedule = (delay = 2000) => {
  if (!current || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  const uid = current;
  timer = setTimeout(() => syncMemberState(uid), delay);
};

onLocalWrite((key) => {
  if (!isSynced(key)) return;
  loadDirty().then(() => {
    dirty.add(key);
    saveDirty();
    schedule();
  });
});

let syncing: Promise<void> | null = null;
/** Asked for while one was running, perhaps after it had looked for changes: go round once more. */
let again = false;

export function syncMemberState(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    await loadDirty();
    const joinedKey = `member-sync:joined:${uid}`;
    const pulledKey = `member-sync:pulled:${uid}`;
    // The first time this account syncs on this device, what is already here (perhaps read before
    // signing in) is combined with the account's, and sent up.
    const joined = await getJSON<boolean>(joinedKey, false);
    if (!joined) {
      for (const k of await listStoredKeys()) if (isSynced(k)) dirty.add(k);
      saveDirty();
    }

    // The value of each key as last synced on this device, to tell this device's changes from others'.
    const baseKey = (key: string) => `member-sync:base:${uid}:${key}`;

    const since = joined ? await getJSON<string | null>(pulledKey, null) : null;
    const remote = await api.pullMemberState(since);
    for (const r of remote) {
      if (!isSynced(r.key)) continue;
      const local = await readStored<unknown>(r.key, undefined);
      const next = dirty.has(r.key) ? merge(r.key, await getJSON<unknown>(baseKey(r.key), undefined), local, r.value) : bringIn(r.key, local, r.value);
      if (!same(next, local)) writeStored(r.key, next, true);
      await setJSON(baseKey(r.key), r.value);
    }
    if (remote.length) await setJSON(pulledKey, remote[remote.length - 1].updated_at);

    // Send this device's changes.
    const keys = [...dirty];
    if (keys.length) {
      keys.forEach((k) => dirty.delete(k));
      saveDirty();
      try {
        const rows = [];
        for (const key of keys) {
          const v = await readStored<unknown>(key, undefined);
          if (v !== undefined) rows.push({ key, value: outgoing(key, v) });
        }
        await api.pushMemberState(rows);
        for (const row of rows) await setJSON(baseKey(row.key), row.value);
      } catch (e) {
        keys.forEach((k) => dirty.add(k));
        saveDirty();
        throw e;
      }
    }
    if (!joined) await setJSON(joinedKey, true);
  })()
    .catch(() => {
      // Offline, or the server isn't updated yet: everything stays on this device and syncs next time.
    })
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncMemberState(uid);
      }
    });
  return syncing;
}

/** Keeps reading progress and settings in step while the app is open (mounted once at the root). */
export function MemberSync() {
  const { profile, online } = useSession();
  const uid = profile?.id ?? null;
  useEffect(() => {
    current = uid;
    if (!uid) return;
    if (online) syncMemberState(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncMemberState(uid));
    // A computer's browser or the Windows app: when the window comes back to the front.
    const onFocus = () => syncMemberState(uid);
    if (Platform.OS === 'web') window.addEventListener('focus', onFocus);
    // And now and then while it stays open, so a plan ticked on the phone shows on a computer left open.
    const every = setInterval(() => syncMemberState(uid), 5 * 60_000);
    return () => {
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('focus', onFocus);
      clearInterval(every);
    };
  }, [uid, online]);
  return null;
}
