/**
 * The picture on the front of the bulletin: the church logo, or one of the pastor's own for a
 * Christmas Eve service, a sermon series and so on. The pictures are kept in his private storage
 * (the same place as his Workshop photos) and offered again from a list in his settings.
 *
 * A picture is for one service, after which the bulletin goes back to what it had before, or it
 * stays until it is changed.
 */
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { api } from '../data';
import type { Bulletin, Cover } from '../pastoral/types';

/** The space on the cover, in inches: the logo's own place. */
export const COVER_SHAPE = 5.47 / 3.89;

export const LOGO: Cover = { path: null, name: 'Church logo', fit: 'whole' };
type HasCover = Pick<Bulletin, 'cover' | 'cover_back'>;

export const coverOf = (b: HasCover): Cover => b.cover ?? LOGO;
/** What the bulletins after this one have. */
export const nextCover = (b: HasCover): Cover => (b.cover?.once ? b.cover_back ?? LOGO : coverOf(b));
/** Whether "just this service" and "until I change it" would differ. */
export const coverIsNew = (b: HasCover) => coverOf(b).path !== (b.cover_back?.path ?? null);

/** Choose a picture (or the logo). It is for this service only until the pastor says to keep it. */
export function chooseCover(b: HasCover, c: Cover): HasCover {
  const now = nextCover(b);
  // Back to what the bulletin already had: nothing special about this service any more.
  if (c.path === now.path) return { cover: { ...now, once: false }, cover_back: b.cover?.once ? null : (b.cover_back ?? null) };
  return { cover: { ...c, once: true }, cover_back: now };
}

/** The cover a new bulletin starts with, from the one before it. */
export const carryCover = (last: HasCover): HasCover =>
  last.cover?.once ? { cover: last.cover_back ?? null, cover_back: null } : { cover: last.cover ?? null, cover_back: last.cover_back ?? null };

const MAX_SIDE = 2000; // over 300 dots to the inch at the size it prints

/** In a browser: made small enough to print from, as a JPEG on white. */
async function shrink(uri: string) {
  const img = document.createElement('img');
  await new Promise<void>((done, fail) => {
    img.onload = () => done();
    img.onerror = () => fail(new Error('That picture can’t be read. Use a JPG or PNG.'));
    img.src = uri;
  });
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * k);
  canvas.height = Math.round(img.naturalHeight * k);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { uri: canvas.toDataURL('image/jpeg', 0.9), width: canvas.width, height: canvas.height };
}

/** Pick a picture from the device and save it. Null when nothing was chosen. */
export async function addCover(): Promise<Cover | null> {
  const web = Platform.OS === 'web';
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: web ? 1 : 0.7, base64: !web });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const p = web ? await shrink(a.uri) : a;
  const base64 = web ? p.uri.split(',')[1] : a.base64;
  if (base64 && base64.length > 16_000_000) throw new Error('That picture is too large. Choose one under 12 MB.');
  const path = await api.uploadPrepPhoto('bulletin-covers', { uri: p.uri, base64, mimeType: web ? 'image/jpeg' : a.mimeType });
  const shape = p.width && p.height ? p.width / p.height : 0;
  return {
    path,
    name: (a.fileName ?? '').replace(/\.[a-z0-9]+$/i, '') || 'Picture',
    // A picture close to the space's own shape fills it. A wide or tall one is shown whole, so no words are cut off.
    fit: shape > COVER_SHAPE * 0.88 && shape < COVER_SHAPE * 1.12 ? 'fill' : 'whole',
  };
}

const loaded = new Map<string, Promise<string>>();

/** The picture as a data URL, to print from: a PDF can't fetch it. Kept while the app is open. */
export function coverData(path: string): Promise<string> {
  const have = loaded.get(path);
  if (have) return have;
  const get = (async () => {
    const res = await fetch(await api.prepPhotoUrl(path));
    if (!res.ok) throw new Error('missing');
    const bytes = new Uint8Array(await res.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${res.headers.get('content-type')?.split(';')[0] || 'image/jpeg'};base64,${btoa(s)}`;
  })().catch(() => {
    loaded.delete(path);
    throw new Error('The cover picture couldn’t be loaded. Check the connection and try again, or choose the church logo.');
  });
  loaded.set(path, get);
  return get;
}
