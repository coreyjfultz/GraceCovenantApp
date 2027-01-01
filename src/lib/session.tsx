import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { api, type Permission, type Profile } from './data';
import { registerForPush } from './notifications';
import { MONEY } from './permissions';
import { getJSON, readStored, setJSON, writeStored } from './storage';
import { invalidateAll } from './useAsync';

/** Set while someone creates an account as a guest with Google, Microsoft or Apple (sign-in screen). */
export const GUEST_SIGNUP = 'signup-as-guest';

/**
 * Who was signed in last, as the server last described them. Shown while the server can't be reached, so a
 * short outage doesn't look like being signed out. What anyone may see or do is always decided by the server.
 */
const LAST = 'last-profile';
type Last = { profile: Profile; permissions: Permission[] };
async function lastKnown(): Promise<Last | null> {
  const [id, last] = await Promise.all([api.rememberedUser(), getJSON<Last | null>(LAST, null)]);
  return id && last?.profile?.id === id ? last : null;
}

type SessionValue = {
  profile: Profile | null;
  loading: boolean;
  /** False while the server isn't answering. */
  online: boolean;
  isAdmin: boolean;
  isPastor: boolean;
  isApproved: boolean;
  /** Uses the app without being a church member (docs/ROLES.md). */
  isGuest: boolean;
  /** The admin jobs this person may do: all of them for pastors, all but the finances for admins and deacons, and whatever their custom roles add. */
  permissions: Permission[];
  can: (p: Permission) => boolean;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionValue>({
  profile: null, loading: true, online: true, isAdmin: false, isPastor: false, isApproved: false, isGuest: false, permissions: [], can: () => false, refresh: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [online, setOnline] = useState(true);
  const asked = useRef({ n: 0, answered: 0, failures: 0 });
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async function ask(): Promise<void> {
    const a = asked.current;
    const n = ++a.n;
    if (retry.current) clearTimeout(retry.current);
    try {
      let p = await api.currentProfile();
      // A new account made as a guest through Google, Microsoft or Apple starts as a member
      // waiting for approval; make it the guest's it was meant to be.
      if (p && (await readStored(GUEST_SIGNUP, false))) {
        writeStored(GUEST_SIGNUP, false);
        if (p.role === 'member' && !p.approved && p.created_at && Date.now() - new Date(p.created_at).getTime() < 60 * 60_000) {
          await api.setMyGuest(true).catch(() => {});
          p = await api.currentProfile();
        }
      }
      // The jobs they may do, or the ones they had when last asked if this one question fails.
      const jobs = p ? await api.myPermissions().catch(async () => (await lastKnown())?.permissions ?? []) : [];
      setProfile(p);
      setPermissions(jobs);
      setOnline(true);
      setJSON(LAST, p && api.mode === 'supabase' ? { profile: p, permissions: jobs } : null);
      a.answered = n;
      if (a.failures) invalidateAll();
      a.failures = 0;
    } catch {
      // No answer. Keep showing who is signed in on this device, and ask again soon.
      const last = await lastKnown();
      if (a.answered > n) return; // a later question has been answered meanwhile
      setProfile(last?.profile ?? null);
      setPermissions(last?.permissions ?? []);
      setOnline(false);
      if (retry.current) clearTimeout(retry.current);
      retry.current = setTimeout(ask, Math.min(60, 5 * 2 ** a.failures++) * 1000);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Start with who it was last time, rather than waiting for a server that may be slow or down.
    lastKnown().then((last) => {
      if (!last || asked.current.answered) return;
      setProfile(last.profile);
      setPermissions(last.permissions);
      setLoading(false);
    });
    refresh();
    const stop = api.onAuthChange(refresh);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && asked.current.failures && refresh());
    return () => {
      stop();
      sub.remove();
      if (retry.current) clearTimeout(retry.current);
    };
  }, [refresh]);

  // Members waiting for approval register too, so they hear when they're approved.
  useEffect(() => {
    if (profile && online && api.mode === 'supabase') registerForPush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, online]);

  const role = profile?.role ?? 'member';
  const isAdmin = !!profile && (role === 'admin' || role === 'deacon' || role === 'pastor');
  const isApproved = !!profile?.approved && role !== 'guest';
  const allowed: Permission[] = isApproved ? permissions : [];
  return (
    <SessionContext.Provider
      value={{
        profile, loading, online, refresh,
        isAdmin,
        isPastor: role === 'pastor',
        isApproved,
        isGuest: role === 'guest',
        permissions: allowed,
        can: (p) => allowed.includes(p) || (isAdmin && !MONEY.includes(p)),
      }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
