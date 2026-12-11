/**
 * Is the church live? (docs/LIVE_STREAMING.md) Asked of the server now and then while a screen
 * that shows it is open, and when the app comes back to the front.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { api, type LiveNow } from './data';

/** The red of the LIVE badge: the same in light and dark, so white text on it always reads. */
export const LIVE_RED = '#C62828';

export function useLiveNow(everyMs = 60_000) {
  const [now, setNow] = useState<LiveNow | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (api.mode !== 'supabase') {
      setChecked(true);
      return;
    }
    let alive = true;
    const check = () =>
      api
        .liveNow()
        .then((n) => alive && setNow(n))
        .catch(() => {})
        .finally(() => alive && setChecked(true));
    check();
    const t = setInterval(check, everyMs);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      alive = false;
      clearInterval(t);
      sub.remove();
    };
  }, [everyMs]);
  return { now, checked, live: !!now?.is_live && !!now.playback_url };
}
