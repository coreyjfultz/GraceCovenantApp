import { useCallback, useEffect, useRef, useState } from 'react';

type Topic = 'live' | 'sermons' | 'events' | 'volunteer' | 'tasks' | 'supplies' | 'prayer' | 'chat' | 'members' | 'resources' | 'profile' | 'blocks' | 'reports' | 'directory' | 'attendance' | 'finance';
const subs = new Map<Topic, Set<() => void>>();

/** Tell every screen showing this kind of data to reload (e.g. after saving). */
export function invalidate(...topics: Topic[]) {
  topics.forEach((t) => subs.get(t)?.forEach((f) => f()));
}

/** Tell every screen to reload: the server is answering again after a while without it. */
export function invalidateAll() {
  new Set([...subs.values()].flatMap((s) => [...s])).forEach((f) => f());
}

/** Load data with loading/error state; reloads when `deps` change or a topic is invalidated. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], topics: Topic[] = []) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  const seq = useRef(0);
  useEffect(() => {
    fnRef.current = fn;
  });

  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    try {
      const v = await fnRef.current();
      if (n === seq.current) {
        setData(v);
        setError(null);
      }
    } catch (e) {
      if (n === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    topics.forEach((t) => {
      if (!subs.has(t)) subs.set(t, new Set());
      subs.get(t)!.add(reload);
    });
    return () => topics.forEach((t) => subs.get(t)?.delete(reload));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topics.join(',')]);

  return { data, error, loading, reload, setData };
}
