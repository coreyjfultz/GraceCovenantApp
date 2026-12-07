/**
 * Library books and commentaries that aren't built into the app are downloaded from the church's
 * web host the first time they are opened (church.config.ts → content.baseUrl), then kept on the
 * phone so they work offline. Built-in files (asset modules) are read as before.
 *
 * Each remote file's name carries a hash of its contents ("library/owen-hebrews-1-1.3fa9c2e1d0.book"),
 * so an updated book has a new name: the app fetches it afresh and removes the old copy.
 */
import { Directory, File, Paths, type DownloadTask } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { church } from '@/church.config';
import type { ContentSource, RemoteFile } from '../../content/registry';
import { readAssetText } from './assets';

// EXPO_PUBLIC_CONTENT_BASE_URL overrides the address (for testing against a local copy).
const BASE = (process.env.EXPO_PUBLIC_CONTENT_BASE_URL || church.content?.baseUrl || '').replace(/\/+$/, '');
const isWeb = Platform.OS === 'web';

export const isRemote = (src: ContentSource | null | undefined): src is RemoteFile => typeof src === 'object' && src != null;
export const remoteUrl = (f: RemoteFile) => `${BASE}/${f.path}`;
/** A file on the church's content host, streamed rather than kept (hymn recordings). */
export const contentUrl = (path: string) => (BASE ? `${BASE}/${path}` : null);

// ── where downloaded files live ──
const root = () => new Directory(Paths.document, 'content');
const localFile = (f: RemoteFile) => new File(root(), ...f.path.split('/'));
/** "library/owen-hebrews-1-1.3fa9c2e1d0.book" → the folder and the name without its hash. */
const stem = (p: string) => p.replace(/\.[0-9a-f]{10}(\.[a-z]+)$/, '$1');

/** Is this file on the phone (always true for built-in files and on the web, which uses the browser's cache)? */
export function isOnDevice(src: ContentSource | null | undefined) {
  if (!isRemote(src) || isWeb) return true;
  try {
    return localFile(src).exists;
  } catch {
    return false;
  }
}

// ── downloads in progress, shared by every screen that shows them ──
type Active = { progress: number; task?: DownloadTask; promise: Promise<string> };
const active = new Map<string, Active>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Re-render when downloads start, progress or finish. */
export function useDownloads() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}
export const downloadProgress = (f: RemoteFile | null | undefined) => (f ? (active.get(f.path)?.progress ?? null) : null);

export class OfflineError extends Error {
  constructor(public bytes: number) {
    super('This needs the internet the first time it is opened. Once downloaded it stays on your phone.');
  }
}

async function download(f: RemoteFile): Promise<string> {
  if (!BASE) throw new Error('No download address is set for library books (church.config.ts → content.baseUrl).');
  if (isWeb) {
    let res: Response;
    try {
      res = await fetch(remoteUrl(f));
    } catch {
      throw new OfflineError(f.bytes);
    }
    if (!res.ok) throw new Error(`The download isn’t available right now (${res.status}). Please try again later.`);
    return res.text();
  }
  const file = localFile(f);
  const dir = new Directory(file.parentDirectory.uri);
  if (!dir.exists) dir.create({ intermediates: true });
  const part = new File(dir, `${file.name}.part`);
  if (part.exists) part.delete();
  const a = active.get(f.path)!;
  const task = File.createDownloadTask(remoteUrl(f), part, {
    onProgress: ({ bytesWritten, totalBytes }) => {
      a.progress = bytesWritten / (totalBytes > 0 ? totalBytes : f.bytes);
      changed();
    },
  });
  a.task = task;
  let done: File | null;
  try {
    done = await task.downloadAsync();
  } catch {
    if (part.exists) part.delete();
    throw new OfflineError(f.bytes);
  }
  if (!done) throw new Error('Download cancelled.');
  done.move(file);
  // remove older versions of the same file
  const same = stem(f.path).split('/').pop()!.replace(/(\.[a-z]+)$/, '');
  for (const item of dir.list()) if (item instanceof File && item.name !== file.name && item.name.startsWith(`${same}.`) && /\.[0-9a-f]{10}\.[a-z]+$/.test(item.name)) item.delete();
  return file.text();
}

/** Fetch a remote file once (shared by everyone asking for it at the same time). */
export function fetchRemote(f: RemoteFile): Promise<string> {
  if (!isWeb) {
    const file = localFile(f);
    if (file.exists) return file.text();
  }
  const existing = active.get(f.path);
  if (existing) return existing.promise;
  const a: Active = { progress: 0, promise: Promise.resolve('') };
  active.set(f.path, a);
  changed();
  a.promise = download(f).finally(() => {
    active.delete(f.path);
    changed();
  });
  return a.promise;
}

/** Read a built-in or downloaded data file as JSON. */
export async function readContentJSON<T>(src: ContentSource): Promise<T> {
  return JSON.parse(isRemote(src) ? await fetchRemote(src) : await readAssetText(src)) as T;
}

/** Download a file for offline use without opening it. */
export const saveForOffline = (f: RemoteFile) => fetchRemote(f).then(() => undefined);

export function removeDownload(f: RemoteFile) {
  if (isWeb) return;
  const file = localFile(f);
  if (file.exists) file.delete();
  changed();
}

/** What has been downloaded: count and bytes, for Settings. */
export function downloadedSummary(files: RemoteFile[]) {
  let count = 0;
  let bytes = 0;
  for (const f of files) {
    if (!isOnDevice(f)) continue;
    count++;
    bytes += f.bytes;
  }
  return { count, bytes };
}

export function removeAllDownloads() {
  if (isWeb) return;
  const dir = root();
  if (dir.exists) dir.delete();
  changed();
}

/** Download many files one after another (e.g. the whole library); stops at the first failure. */
export async function saveAllForOffline(files: RemoteFile[], onEach?: (done: number) => void) {
  let n = 0;
  for (const f of files) {
    if (!isOnDevice(f)) await saveForOffline(f);
    onEach?.(++n);
  }
}
