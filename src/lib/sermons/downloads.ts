/**
 * Sermons downloaded to the phone for listening offline.
 *
 * Files are saved in the app's own documents folder (no permissions needed) and listed in
 * device storage, so the app knows what is on the phone. Downloads only exist on phones —
 * the website version streams.
 */
import { Directory, File, Paths, type DownloadTask } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { Sermon } from '@/lib/data/types';
import { readStored, useStoredState, writeStored } from '@/lib/storage';

export const downloadsSupported = Platform.OS !== 'web';

export type SavedSermon = { uri: string; bytes: number; title: string; preacher: string; savedAt: string };
type Saved = Record<string, SavedSermon>;
const KEY = 'sermon-downloads';

export function useSermonDownloads() {
  const [saved, , loaded] = useStoredState<Saved>(KEY, {});
  return { saved, loaded };
}

// ── downloads in progress, shared by every screen that shows them ──
type Active = { progress: number; task: DownloadTask };
const active = new Map<string, Active>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Progress (0–1) of a download in progress, or null. */
export function useDownloadProgress(id: string) {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return active.get(id)?.progress ?? null;
}

const folder = () => {
  const dir = new Directory(Paths.document, 'sermons');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

export async function downloadSermon(s: Sermon) {
  if (!downloadsSupported || !s.audio_url || active.has(s.id)) return;
  const ext = s.audio_url.match(/\.(mp3|m4a|aac|wav|ogg)(?:\?|$)/i)?.[1]?.toLowerCase() ?? 'mp3';
  const file = new File(folder(), `${s.id}.${ext}`);
  if (file.exists) file.delete();
  const task = File.createDownloadTask(s.audio_url, file, {
    onProgress: ({ bytesWritten, totalBytes }) => {
      const a = active.get(s.id);
      if (a && totalBytes > 0) {
        a.progress = bytesWritten / totalBytes;
        changed();
      }
    },
  });
  active.set(s.id, { progress: 0, task });
  changed();
  try {
    const done = await task.downloadAsync();
    if (!done) return; // cancelled
    const saved = await readStored<Saved>(KEY, {});
    writeStored<Saved>(KEY, { ...saved, [s.id]: { uri: done.uri, bytes: done.size ?? 0, title: s.title, preacher: s.preacher, savedAt: new Date().toISOString() } });
  } catch (e) {
    if (file.exists) file.delete();
    throw e;
  } finally {
    active.delete(s.id);
    changed();
  }
}

export function cancelDownload(id: string) {
  active.get(id)?.task.cancel();
}

export async function removeDownload(id: string) {
  const saved = await readStored<Saved>(KEY, {});
  const item = saved[id];
  if (!item) return;
  try {
    const f = new File(item.uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
  const { [id]: _gone, ...rest } = saved;
  writeStored<Saved>(KEY, rest);
}

export async function removeAllDownloads() {
  const saved = await readStored<Saved>(KEY, {});
  await Promise.all(Object.keys(saved).map(removeDownload));
}

/** The downloaded file for a sermon, if it is still on the phone. */
export function localAudio(saved: Saved, id: string) {
  const item = saved[id];
  if (!item || !downloadsSupported) return null;
  try {
    return new File(item.uri).exists ? item.uri : null;
  } catch {
    return null;
  }
}

export const formatMB = (bytes?: number | null) => (bytes ? `${bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(bytes / 1e6)) + ' MB'}` : '');
