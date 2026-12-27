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

/** Every key saved with this app on the device (without the prefix). */
export async function listStoredKeys(): Promise<string[]> {
  try {
    return (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));
  } catch {
    return [];
  }
}

/** Told about every change made on this device (not changes brought in from the account): see memberSync.ts. */
const writeHooks = new Set<(key: string) => void>();
export function onLocalWrite(fn: (key: string) => void) {
  writeHooks.add(fn);
  return () => writeHooks.delete(fn);
}
const wrote = (key: string) => writeHooks.forEach((f) => f(key));

type Listener = (v: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
const memory = new Map<string, unknown>();

/**
 * Like useState, but saved on the device and shared live between every screen
 * that uses the same key.
 */
export function useStoredState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  // Loaded means this key: when it changes (someone signs in), the old key's value doesn't count.
  const [loadedKey, setLoadedKey] = useState(memory.has(key) ? key : null);
  const loaded = loadedKey === key;
  const initialRef = useRef(initial);

  useEffect(() => {
    let alive = true;
    const set = listeners.get(key) ?? new Set();
    const l: Listener = (v) => alive && setValue(v as T);
    set.add(l);
    listeners.set(key, set);
    if (memory.has(key)) {
      setValue(memory.get(key) as T);
      setLoadedKey(key);
    } else {
      getJSON<T>(key, initialRef.current).then((v) => {
        if (!alive) return;
        if (!memory.has(key)) memory.set(key, v);
        setValue(memory.get(key) as T);
        setLoadedKey(key);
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
      wrote(key);
    },
    [key],
  );

  return [value, update, loaded] as const;
}

/** Read a stored value outside React (loads it from the device the first time). */
export async function readStored<T>(key: string, initial: T): Promise<T> {
  if (memory.has(key)) return memory.get(key) as T;
  const v = await getJSON<T>(key, initial);
  if (v === undefined) return v; // nothing saved: don't remember "nothing" in place of a screen's default
  if (!memory.has(key)) memory.set(key, v);
  return memory.get(key) as T;
}

/**
 * Write a stored value outside React; every screen using the key updates. `fromAccount` marks a
 * value brought in from the member's other devices, so it isn't sent back as a new change.
 */
export function writeStored<T>(key: string, value: T, fromAccount = false) {
  memory.set(key, value);
  listeners.get(key)?.forEach((l) => l(value));
  setJSON(key, value);
  if (!fromAccount) wrote(key);
}
