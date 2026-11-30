import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

const PREFIX = 'gc:';

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function setJSON(key: string, value: unknown) {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private browsing); the app keeps working in memory.
  }
}

type Listener = (v: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
const memory = new Map<string, unknown>();

/**
 * Like useState, but saved on the device and shared live between every screen
 * that uses the same key.
 */
export function useStoredState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  const [loaded, setLoaded] = useState(memory.has(key));
  const initialRef = useRef(initial);

  useEffect(() => {
    let alive = true;
    const set = listeners.get(key) ?? new Set();
    const l: Listener = (v) => alive && setValue(v as T);
    set.add(l);
    listeners.set(key, set);
    if (memory.has(key)) {
      setValue(memory.get(key) as T);
      setLoaded(true);
    } else {
      setLoaded(false);
      getJSON<T>(key, initialRef.current).then((v) => {
        if (!alive) return;
        if (!memory.has(key)) memory.set(key, v);
        setValue(memory.get(key) as T);
        setLoaded(true);
      });
    }
    return () => {
      alive = false;
      set.delete(l);
    };
  }, [key]);

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = (memory.has(key) ? memory.get(key) : initialRef.current) as T;
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      memory.set(key, v);
      listeners.get(key)?.forEach((l) => l(v));
      setJSON(key, v);
    },
    [key],
  );

  return [value, update, loaded] as const;
}

/** Read a stored value outside React (loads it from the device the first time). */
export async function readStored<T>(key: string, initial: T): Promise<T> {
  if (memory.has(key)) return memory.get(key) as T;
  const v = await getJSON<T>(key, initial);
  if (!memory.has(key)) memory.set(key, v);
  return memory.get(key) as T;
}

/** Write a stored value outside React; every screen using the key updates. */
export function writeStored<T>(key: string, value: T) {
  memory.set(key, value);
  listeners.get(key)?.forEach((l) => l(value));
  setJSON(key, value);
}
