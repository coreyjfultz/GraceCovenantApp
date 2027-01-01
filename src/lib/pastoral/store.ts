/**
 * The Pastor's Desk store. Like sermon preparations, everything is saved on the device first and
 * synced in the background to the pastor's account, where only he can read it
 * (supabase/migrations/…_pastors_desk.sql).
 */
import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { api, type PastoralRecord } from '../data';
import { newId } from '../notes';
import { useSession } from '../session';
import { readStored, useStoredState, writeStored } from '../storage';
import { defaultRhythm, leastLoadedDay, nextDue, sortKey, ymd } from './rhythm';
import type { PastoralItem, Person, Reminder, Rhythm, Service } from './types';

type Store = Record<string, PastoralItem>;
const storeKey = (uid: string | null | undefined) => `pastoral:${uid ?? 'guest'}`;
const pulledKey = (uid: string) => `pastoral-pulled:${uid}`;

function toRecord(item: PastoralItem): PastoralRecord {
  const { id, kind, deleted, created_at, updated_at, dirty: _d, ...data } = item;
  return { id, kind, data, deleted, created_at, updated_at };
}
function fromRecord(r: PastoralRecord): PastoralItem {
  return { ...(r.data as object), id: r.id, kind: r.kind, deleted: r.deleted, created_at: r.created_at, updated_at: r.updated_at, dirty: false } as PastoralItem;
}

let syncing: Promise<void> | null = null;
/** Asked for while one was running, perhaps after it had looked for changes: go round once more. */
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function scheduleSync(uid: string | null | undefined, delay = 1500) {
  if (!uid || api.mode !== 'supabase') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => syncPastoral(uid), delay);
}

export function syncPastoral(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    const key = storeKey(uid);
    const local = await readStored<Store>(key, {});
    const outgoing = Object.values(local).filter((i) => i.dirty);
    if (outgoing.length) {
      await api.pushPastoral(outgoing.map(toRecord));
      const now = await readStored<Store>(key, {});
      const next = { ...now };
      for (const i of outgoing) if (next[i.id]?.updated_at === i.updated_at) next[i.id] = { ...next[i.id], dirty: false };
      writeStored(key, next);
    }
    const since = await readStored<string | null>(pulledKey(uid), null);
    const remote = await api.pullPastoral(since);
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
      // Offline: everything stays on the device and syncs next time.
    })
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncPastoral(uid);
      }
    });
  return syncing;
}

/** Keeps the Pastor's Desk in sync while the app is open. */
export function usePastoralSync() {
  const { profile, isPastor, online } = useSession();
  const uid = isPastor ? profile?.id : undefined;
  useEffect(() => {
    if (!uid) return;
    if (online) syncPastoral(uid);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncPastoral(uid));
    return () => sub.remove();
  }, [uid, online]);
}

const byName = (a: Person, b: Person) => sortKey(a.name).localeCompare(sortKey(b.name));
const byDue = (a: Reminder, b: Reminder) => (a.due + (a.time ?? '99')).localeCompare(b.due + (b.time ?? '99'));

export function usePastoral() {
  const { profile } = useSession();
  const uid = profile?.id ?? null;
  const [store, , ready] = useStoredState<Store>(storeKey(uid), {});

  const { people, reminders, rhythm, services } = useMemo(() => {
    const live = Object.values(store).filter((i) => !i.deleted);
    const stored = live.find((i): i is Rhythm => i.kind === 'rhythm');
    return {
      people: live.filter((i): i is Person => i.kind === 'person').sort(byName),
      reminders: live.filter((i): i is Reminder => i.kind === 'reminder').sort(byDue),
      // Planned services, soonest first.
      services: live.filter((i): i is Service => i.kind === 'service').sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))),
      // Settings added in later versions take their defaults.
      rhythm: { ...defaultRhythm(uid ?? 'guest'), ...(stored ?? {}) } as Rhythm,
    };
  }, [store, uid]);

  const save = useCallback(
    async <T extends PastoralItem>(item: T): Promise<T> => {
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
    async <T extends PastoralItem>(id: string, change: (i: T) => T) => {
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
      writeStored(key, { ...cur, [id]: { id, kind: i.kind, deleted: true, created_at: i.created_at, updated_at: new Date().toISOString(), dirty: true } as PastoralItem });
      scheduleSync(uid, 300);
    },
    [uid],
  );

  const setRhythm = useCallback(
    async (change: (r: Rhythm) => Rhythm) => {
      const cur = await readStored<Store>(storeKey(uid), {});
      const base = { ...defaultRhythm(uid ?? 'guest'), ...((cur[uid ?? 'guest'] as Rhythm | undefined) ?? {}) } as Rhythm;
      return save(change(base));
    },
    [uid, save],
  );

  /** Add someone to the prayer list, on the weekday with the fewest people. */
  const addPerson = useCallback(
    async (init: Partial<Person> & { name: string }, current: Person[] = people) => {
      const now = new Date().toISOString();
      const p: Person = {
        id: newId(), kind: 'person', household: '', notes: '', member_id: null, daily_until: null, last_prayed: null, archived: false,
        day: leastLoadedDay(current, rhythm.prayer_days), deleted: false, created_at: now, updated_at: now, ...init,
      };
      return save(p);
    },
    [people, rhythm.prayer_days, save],
  );

  const addReminder = useCallback(
    (init: Partial<Reminder> & { title: string; due: string }) => {
      const now = new Date().toISOString();
      const r: Reminder = { id: newId(), kind: 'reminder', notes: '', time: null, repeat: 'none', person_id: null, request_id: null, done_at: null, deleted: false, created_at: now, updated_at: now, ...init };
      return save(r);
    },
    [save],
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

  /** Mark (or unmark) that you prayed for someone today. */
  const togglePrayed = useCallback(
    (p: Person) => {
      const today = ymd(new Date());
      return update<Person>(p.id, (x) => ({ ...x, last_prayed: x.last_prayed === today ? null : today }));
    },
    [update],
  );

  return { people, reminders, rhythm, services, ready, uid, save, update, remove, setRhythm, addPerson, addReminder, toggleReminder, togglePrayed };
}
