import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import type { PickedFile } from './types';

const MAX = 15_000_000;

async function read(a: { uri: string; name: string; mime: string; file?: File }): Promise<PickedFile> {
  // A phone's file and a browser's both answer fetch(); the browser's own File is surer there.
  const body = a.file ? await a.file.arrayBuffer() : await (await fetch(a.uri)).arrayBuffer();
  if (!body.byteLength) throw new Error('That file is empty.');
  if (body.byteLength > MAX) throw new Error('That file is too large (over 15 MB).');
  return { name: a.name, mime: a.mime, body, uri: a.uri };
}

/** An invoice or receipt: a PDF or a picture. */
export async function pickInvoice(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], base64: false });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const mime = a.mimeType || (/\.pdf$/i.test(a.name) ? 'application/pdf' : /\.(jpe?g|png|webp|heic|gif)$/i.test(a.name) ? 'image/jpeg' : '');
  if (mime !== 'application/pdf' && !mime.startsWith('image/')) throw new Error('Choose a PDF or a picture.');
  return read({ uri: a.uri, name: a.name, mime, file: a.file });
}

/** A photo of a paper receipt. */
export async function photographInvoice(): Promise<PickedFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Allow the app to use the camera in your phone’s settings to photograph a receipt.');
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  return read({ uri: a.uri, name: a.fileName || 'receipt.jpg', mime: a.mimeType || 'image/jpeg' });
}

/** A bank's or card's downloaded file of transactions, as text. */
export async function pickStatement(): Promise<{ name: string; text: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain', '.csv'], base64: false });
  if (r.canceled || !r.assets?.length) return null;
  const f = await read({ uri: r.assets[0].uri, name: r.assets[0].name, mime: 'text/csv', file: r.assets[0].file });
  if (/\.xlsx?$/i.test(f.name) && new Uint8Array(f.body)[0] === 0x50) throw new Error('That is an Excel file. Download it from the bank as CSV instead.');
  return { name: f.name, text: new TextDecoder().decode(f.body) };
}
