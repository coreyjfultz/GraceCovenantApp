import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { api, type Profile } from './data';
import { registerForPush } from './notifications';

type SessionValue = {
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  isPastor: boolean;
  isApproved: boolean;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionValue>({
  profile: null, loading: true, isAdmin: false, isPastor: false, isApproved: false, refresh: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setProfile(await api.currentProfile());
    } catch {
      setProfile(null);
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
  return (
    <SessionContext.Provider
      value={{
        profile, loading, refresh,
        isAdmin: !!profile && (role === 'admin' || role === 'pastor'),
        isPastor: role === 'pastor',
        isApproved: !!profile?.approved,
      }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
