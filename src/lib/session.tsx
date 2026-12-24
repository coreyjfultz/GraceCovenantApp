import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { api, type Permission, type Profile } from './data';
import { registerForPush } from './notifications';
import { MONEY } from './permissions';
import { readStored, writeStored } from './storage';

/** Set while someone creates an account as a guest with Google, Microsoft or Apple (sign-in screen). */
export const GUEST_SIGNUP = 'signup-as-guest';

type SessionValue = {
  profile: Profile | null;
  loading: boolean;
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
  profile: null, loading: true, isAdmin: false, isPastor: false, isApproved: false, isGuest: false, permissions: [], can: () => false, refresh: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [permissions, setPermissions] = useState<Permission[]>([]);

  const refresh = useCallback(async () => {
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
      setProfile(p);
      setPermissions(p ? await api.myPermissions().catch(() => []) : []);
    } catch {
      setProfile(null);
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    return api.onAuthChange(refresh);
  }, [refresh]);

  // Members waiting for approval register too, so they hear when they're approved.
  useEffect(() => {
    if (profile && api.mode === 'supabase') registerForPush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const role = profile?.role ?? 'member';
  const isAdmin = !!profile && (role === 'admin' || role === 'deacon' || role === 'pastor');
  const isApproved = !!profile?.approved && role !== 'guest';
  const allowed: Permission[] = isApproved ? permissions : [];
  return (
    <SessionContext.Provider
      value={{
        profile, loading, refresh,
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
