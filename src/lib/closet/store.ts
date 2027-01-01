/**
 * The prayer closet store. Saved on the device first and synced in the background to the member's
 * account, where only they can read it. Without an account it all stays on the device, and joins
 * the account when they sign in.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { api, type PrayerItemRecord } from '../data';
import { newId } from '../notes';
import { useSession } from '../session';
import { readStored, useStoredState, writeStored } from '../storage';
import { defaultSettings, nextDue, ymd } from './today';
import type { ClosetItem, ClosetSettings, Entry, JournalEntry, Reminder } from './types';
import { EVERY_DAY, SUGGESTED_WEEK } from './types';

type Store = Record<string, ClosetItem>;
const storeKey = (uid: string | null | undefined) => `closet:${uid ?? 'guest'}`;
const pulledKey = (uid: string) => `closet-pulled:${uid}`;

function toRecord(item: ClosetItem): PrayerItemRecord {
  const { id, kind, deleted, created_at, updated_at, dirty: _d, ...data } = item;
  return { id, kind, data, deleted, created_at, updated_at };
}
function fromRecord(r: PrayerItemRecord): ClosetItem {
  return { ...(r.data as object), id: r.id, kind: r.kind, deleted: r.deleted, created_at: r.created_at, updated_at: r.updated_at, dirty: false } as ClosetItem;
}

let syncing: Promise<void> | null = null;
/** Asked for while one was running, perhaps after it had looked for changes: go round once more. */
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function scheduleSync(uid: string | null | undefined, delay = 1500) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncCloset(uid), delay);
}

export function syncCloset(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    const key = storeKey(uid);
    // What was written before signing in joins this account. The settings take the account's id.
    const guest = await readStored<Store>(storeKey(null), {});
    if (Object.keys(guest).length) {
      const mine = await readStored<Store>(key, {});
      const merged = { ...mine };
      for (const i of Object.values(guest)) {
        if (i.kind === 'settings') {
          if (!merged[uid]) merged[uid] = { ...i, id: uid, dirty: true };
        } else merged[i.id] = { ...i, dirty: true };
      }
      writeStored(key, merged);
      writeStored(storeKey(null), {});
    }

    const local = await readStored<Store>(key, {});
    const outgoing = Object.values(local).filter((i) => i.dirty);
    if (outgoing.length) {
      await api.pushPrayerItems(outgoing.map(toRecord));
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const i of outgoing) if (next[i.id]?.updated_at === i.updated_at) next[i.id] = { ...next[i.id], dirty: false };
      writeStored(key, next);
    }
    const since = await readStored<string | null>(pulledKey(uid), null);
    const remote = await api.pullPrayerItems(since);
    if (remote.length) {
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const r of remote) {
        const mine = next[r.id];
        // Newest edit wins, whichever device it came from.
        if (!mine || r.updated_at > mine.updated_at) next[r.id] = fromRecord(r);
      }
      writeStored(key, next);
      writeStored(pulledKey(uid), remote[remote.length - 1].updated_at);
    }
  })()
    .catch(() => {
      // Offline (or the server isn't updated yet): everything stays on the device and syncs next time.
    })
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncCloset(uid);
      }
    });
  return syncing;
}

/** Remove a deleted account's prayer closet from this device. */
export function forgetClosetOnDevice(uid: string) {
  writeStored(storeKey(uid), {});
  writeStored(pulledKey(uid), null);
}

/** Keeps the prayer closet in sync while the app is open (mounted once at the root). */
export function useClosetSync() {
  const { profile, online } = useSession();
  const uid = profile?.id;
  useEffect(() => {
    if (!uid) return;
    if (online) syncCloset(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncCloset(uid));
    return () => sub.remove();
  }, [uid, online]);
}

export function useCloset() {
  const { profile } = useSession();
  const uid = profile?.id ?? null;
  const sid = uid ?? 'guest';
  const [store, , ready] = useStoredState<Store>(storeKey(uid), {});

  const { entries, reminders, journal, settings } = useMemo(() => {
    const live = Object.values(store).filter((i) => !i.deleted);
    const stored = live.find((i): i is ClosetSettings => i.kind === 'settings');
    return {
      entries: live.filter((i): i is Entry => i.kind === 'entry').sort((a, b) => a.title.localeCompare(b.title)),
      reminders: live.filter((i): i is Reminder => i.kind === 'reminder').sort((a, b) => (a.due + (a.time ?? '99')).localeCompare(b.due + (b.time ?? '99'))),
      // Newest first.
      journal: live.filter((i): i is JournalEntry => i.kind === 'journal').sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at)),
      settings: { ...defaultSettings(sid), ...(stored ?? {}) } as ClosetSettings,
    };
  }, [store, sid]);

  const save = useCallback(
    async <T extends ClosetItem>(item: T): Promise<T> => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      const saved = { ...item, updated_at: new Date().toISOString(), dirty: true };
      writeStored(key, { ...cur, [item.id]: saved });
      scheduleSync(uid);
      return saved;
    },
    [uid],
  );

  /** Change one item from its latest saved state (safe against two edits in a row). */
  const update = useCallback(
    async <T extends ClosetItem>(id: string, change: (i: T) => T) => {
      const cur = await readStored<Store>(storeKey(uid), {});
      if (!cur[id] || cur[id].deleted) return null;
      return save(change(cur[id] as T));
    },
    [uid, save],
  );

  const remove = useCallback(
    async (id: string) => {
      const key = storeKey(uid);
      const cur = await readStored<Store>(key, {});
      const i = cur[id];
      if (!i) return;
      writeStored(key, { ...cur, [id]: { id, kind: i.kind, deleted: true, created_at: i.created_at, updated_at: new Date().toISOString(), dirty: true } as ClosetItem });
      scheduleSync(uid, 300);
    },
    [uid],
  );

  const setSettings = useCallback(
    async (change: (s: ClosetSettings) => ClosetSettings) => {
      const cur = await readStored<Store>(storeKey(uid), {});
      const base = { ...defaultSettings(sid), ...((cur[sid] as ClosetSettings | undefined) ?? {}) } as ClosetSettings;
      return save(change(base));
    },
    [uid, sid, save],
  );

  const addEntry = useCallback(
    (init: Partial<Entry> & { title: string }) => {
      const now = new Date().toISOString();
      const e: Entry = {
        id: newId(), kind: 'entry', category: '', notes: '', days: [...EVERY_DAY], request_id: null, request_text: '', request_from: '',
        last_prayed: null, prayed_count: 0, answered_at: null, answer: '', deleted: false, created_at: now, updated_at: now, ...init,
      };
      return save(e);
    },
    [save],
  );

  /** Add the suggested week's subjects (types.ts) that aren't on the list already. Returns how many were added. */
  const addSuggestedWeek = useCallback(async () => {
    const have = new Set(entries.filter((e) => !e.answered_at).map((e) => e.title.trim().toLowerCase()));
    let added = 0;
    for (const s of SUGGESTED_WEEK) {
      if (have.has(s.title.toLowerCase())) continue;
      await addEntry({ ...s, days: [...s.days] });
      added++;
    }
    return added;
  }, [entries, addEntry]);

  const addReminder = useCallback(
    (init: Partial<Reminder> & { title: string; due: string }) => {
      const now = new Date().toISOString();
      const r: Reminder = { id: newId(), kind: 'reminder', notes: '', time: null, repeat: 'none', entry_id: null, done_at: null, deleted: false, created_at: now, updated_at: now, ...init };
      return save(r);
    },
    [save],
  );

  const addJournal = useCallback(
    (init: Partial<JournalEntry> = {}) => {
      const now = new Date().toISOString();
      const j: JournalEntry = { id: newId(), kind: 'journal', date: ymd(new Date()), title: '', body: '', passage: '', entry_id: null, deleted: false, created_at: now, updated_at: now, ...init };
      return save(j);
    },
    [save],
  );

  /** Mark (or unmark) that you prayed for it today. */
  const togglePrayed = useCallback(
    (e: Entry) => {
      const today = ymd(new Date());
      return update<Entry>(e.id, (x) =>
        x.last_prayed === today
          ? { ...x, last_prayed: null, prayed_count: Math.max(0, x.prayed_count - 1) }
          : { ...x, last_prayed: today, prayed_count: x.prayed_count + 1 },
      );
    },
    [update],
  );

  /** Tick a reminder off (a repeating one moves to its next day), or untick it. */
  const toggleReminder = useCallback(
    (r: Reminder) =>
      update<Reminder>(r.id, (x) => {
        if (x.done_at) return { ...x, done_at: null };
        const due = nextDue(x);
        return due ? { ...x, due } : { ...x, done_at: new Date().toISOString() };
      }),
    [update],
  );

  return { entries, reminders, journal, settings, ready, uid, save, update, remove, setSettings, addEntry, addSuggestedWeek, addReminder, addJournal, togglePrayed, toggleReminder };
}
