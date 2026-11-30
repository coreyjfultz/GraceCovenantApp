import { useEffect, useState } from 'react';

const cache = new Map<string, unknown>();
const pending = new Map<string, Promise<unknown>>();

/** Load a content file once (books, Bible chapters, devotional months) and keep it in memory. */
export function loadOnce<T>(key: string, loader: () => Promise<any>, transform: (raw: any) => T = (x) => x): Promise<T> {
  if (cache.has(key)) return Promise.resolve(cache.get(key) as T);
  if (!pending.has(key)) {
    pending.set(
      key,
      loader().then((m) => {
        const v = transform(m && typeof m === 'object' && 'default' in m ? m.default : m);
        cache.set(key, v);
        pending.delete(key);
        return v;
      }, (e) => {
        pending.delete(key);
        throw e;
      }),
    );
  }
  return pending.get(key) as Promise<T>;
}

export const peek = <T,>(key: string) => cache.get(key) as T | undefined;

/** React hook around loadOnce; returns the value immediately if it is already loaded. */
export function useContent<T>(key: string | null, load: () => Promise<T>): { value: T | undefined; error: string | null } {
  const [state, setState] = useState<{ key: string | null; value: T | undefined; error: string | null }>(() => ({ key, value: key ? peek<T>(key) : undefined, error: null }));
  useEffect(() => {
    let alive = true;
    if (!key) return;
    const hit = peek<T>(key);
    if (hit !== undefined) {
      setState({ key, value: hit, error: null });
      return;
    }
    setState({ key, value: undefined, error: null });
    load().then(
      (v) => alive && setState({ key, value: v, error: null }),
      (e) => alive && setState({ key, value: undefined, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state.key === key ? state.value : key ? peek<T>(key) : undefined;
  return { value, error: state.key === key ? state.error : null };
}
