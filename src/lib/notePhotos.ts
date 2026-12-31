/**
 * Pictures of handwritten notes (docs/NOTES.md).
 *
 * Like the notes themselves, a picture is kept on the device first, so one taken on weak church
 * Wi-Fi isn't lost, and copied to the person's account when it can be. What still has to be sent
 * (or taken off the server) waits in a list on the device. Only the author can see them.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { withoutLicensed } from './bible/source';
import { api } from './data';
import { shrink } from './shrink';
import { readStored, writeStored } from './storage';

/** `read_at`: when its words were put in the note. */
export type NotePhoto = { id: string; w?: number; h?: number; added_at: string; read_at?: string };

const web = Platform.OS === 'web';
const MAX_SIDE = 2200; // small handwriting still reads clearly
const MAX_BYTES = 12_000_000;

// ─────────────────────────── on this device ───────────────────────────

const folder = () => {
  const d = new Directory(Paths.document, 'note-photos');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};
const fileOf = (id: string) => new File(folder(), `${id}.jpg`);
/** In a browser the pictures are in its cache storage; `held` serves where that isn't allowed. */
const held = new Map<string, Blob>();
const shown = new Map<string, string>();
const cache = () => (typeof caches === 'undefined' ? Promise.resolve(null) : caches.open('gc-note-photos').catch(() => null));
const keyOf = (id: string) => `/note-photo/${id}`;

async function keepLocal(id: string, body: Uint8Array | Blob) {
  if (!web) {
    const f = fileOf(id);
    if (f.exists) f.delete();
    f.create();
    f.write(body as Uint8Array);
    return;
  }
  held.set(id, body as Blob);
  await (await cache())?.put(keyOf(id), new Response(body as Blob, { headers: { 'content-type': (body as Blob).type || 'image/jpeg' } })).catch(() => {});
}

async function readLocal(id: string): Promise<Blob | null> {
  return held.get(id) ?? (await (await (await cache())?.match(keyOf(id)))?.blob()) ?? null;
}

export async function dropLocal(ids: string[]) {
  for (const id of ids) {
    if (web) {
      held.delete(id);
      await (await cache())?.delete(keyOf(id));
      const url = shown.get(id);
      if (url) URL.revokeObjectURL(url);
      shown.delete(id);
    } else if (fileOf(id).exists) fileOf(id).delete();
  }
}

/** What to show the picture from. One added on another device is fetched, and then kept here too. */
export async function photoUri(id: string): Promise<string> {
  if (web) {
    const have = shown.get(id);
    if (have) return have;
    let blob = await readLocal(id);
    if (!blob) {
      blob = await (await download(id)).blob();
      await keepLocal(id, blob);
    }
    const url = shown.get(id) ?? URL.createObjectURL(blob);
    shown.set(id, url);
    return url;
  }
  const f = fileOf(id);
  if (!f.exists) await keepLocal(id, new Uint8Array(await (await download(id)).arrayBuffer()));
  return f.uri;
}

async function download(id: string) {
  const res = await fetch(await api.notePhotoUrl(id));
  if (!res.ok) throw new Error('Not here yet');
  return res;
}

// ─────────────────────────── adding ───────────────────────────

/** Photograph pages, or choose pictures of them. They're kept on the device; `queuePhotos` sends them. */
export async function pickPhotos(camera: boolean, newId: () => string): Promise<NotePhoto[]> {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    throw new Error('Allow the app to use the camera in your phone’s settings to photograph your notes.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: web ? 1 : 0.5 };
  const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: true, orderedSelection: true });
  if (r.canceled || !r.assets?.length) return [];
  const out: NotePhoto[] = [];
  for (const a of r.assets) {
    const id = newId();
    let { width, height } = a;
    if (web) {
      const s = await shrink(a.uri, MAX_SIDE, 0.85);
      ({ width, height } = s);
      await keepLocal(id, await (await fetch(s.uri)).blob());
    } else {
      const bytes = await new File(a.uri).bytes();
      if (bytes.length > MAX_BYTES) throw new Error('That picture is too large (over 12 MB).');
      await keepLocal(id, bytes);
    }
    out.push({ id, w: width || undefined, h: height || undefined, added_at: new Date().toISOString() });
  }
  return out;
}

/** The words in a picture, read by Claude on the church's server. */
export async function readPhoto(id: string, about: string): Promise<string> {
  await photoUri(id); // here, if it was added on another device
  const blob = web ? await readLocal(id) : null;
  const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : await fileOf(id).bytes();
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return (await api.readNotePhoto(btoa(s), typeOf(bytes), withoutLicensed(about))).trim();
}

// ─────────────────────────── to the account ───────────────────────────

export type Queue = Record<string, 'up' | 'del'>;
export const queueKey = (uid: string | null | undefined) => `note-photos-queue:${uid ?? 'guest'}`;

export async function queuePhotos(uid: string | null | undefined, ids: string[], what: 'up' | 'del') {
  if (!ids.length) return;
  const cur = await readStored<Queue>(queueKey(uid), {});
  writeStored(queueKey(uid), { ...cur, ...Object.fromEntries(ids.map((id) => [id, what])) });
  if (what === 'del') await dropLocal(ids);
  if (uid) void syncPhotos(uid);
}

/** A phone's picture by its first bytes: most are JPEGs, but one chosen from the library may not be. */
function typeOf(b: Uint8Array) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0x52 && b[8] === 0x57) return 'image/webp';
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'image/heic';
  return 'image/jpeg';
}

let sending: Promise<void> | null = null;

export function syncPhotos(uid: string): Promise<void> {
  if (api.mode !== 'supabase') return Promise.resolve();
  if (sending) return sending;
  sending = (async () => {
    const key = queueKey(uid);
    // Pictures added before signing in go with the notes into this account.
    const guest = await readStored<Queue>(queueKey(null), {});
    if (Object.keys(guest).length) {
      writeStored(key, { ...(await readStored<Queue>(key, {})), ...guest });
      writeStored(queueKey(null), {});
    }
    // One that can't go now (no Wi-Fi, or an account still waiting for approval) is tried next time.
    const tried = new Set<string>();
    for (;;) {
      const next = Object.entries(await readStored<Queue>(key, {})).find(([id, what]) => !tried.has(id + what));
      if (!next) return;
      const [id, what] = next;
      tried.add(id + what);
      try {
        if (what === 'del') await api.removeNotePhotos([id]);
        else if (web) {
          const blob = await readLocal(id);
          if (blob) await api.uploadNotePhoto(id, await blob.arrayBuffer(), blob.type || 'image/jpeg');
        } else if (fileOf(id).exists) {
          const bytes = await fileOf(id).bytes();
          await api.uploadNotePhoto(id, bytes, typeOf(bytes));
        }
        const { [id]: now, ...rest } = await readStored<Queue>(key, {});
        if (now === what) writeStored(key, rest);
      } catch {
        // Still in the list.
      }
    }
  })().finally(() => {
    sending = null;
  });
  return sending;
}
