/**
 * Printing the bulletin, or saving it as a PDF to send to whoever prints it.
 *
 * On a phone or tablet the page is turned into a PDF (expo-print) and handed to the share sheet,
 * or to the system's print dialog, which also previews it. In a browser the page is printed from
 * a hidden frame; the browser's print dialog can also save it as a PDF.
 */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { Bulletin, Service } from '../pastoral/types';
import { bulletinFileName, bulletinHtml } from './bulletin';
import { coverData } from './cover';
import { orderSheetFileName, orderSheetHtml } from './orderSheet';

const web = Platform.OS === 'web';

/** Landscape US Letter, in points. */
const PAGE = { width: 792, height: 612, margins: { left: 0, top: 0, right: 0, bottom: 0 } };

/** Portrait US Letter, for the service order. */
const PORTRAIT = { width: 612, height: 792 };

/** The page with its front picture in it. */
const pageOf = async (s: Service, b: Bulletin) => bulletinHtml(s, b, b.cover?.path ? await coverData(b.cover.path) : null);

async function makePdf(s: Service, b: Bulletin) {
  return pdfOf(await pageOf(s, b), PAGE, bulletinFileName(s));
}

async function pdfOf(html: string, page: object, name: string) {
  const { uri } = await Print.printToFileAsync({ html, ...page });
  // Give the file its name, so it arrives as "Bulletin Dec 6 2026.pdf", not a random one.
  const named = new File(Paths.cache, `${name}.pdf`);
  try {
    if (named.exists) named.delete();
    new File(uri).move(named);
    return named.uri;
  } catch {
    return uri;
  }
}

export function printInBrowser(html: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) throw new Error('This browser can’t print from the app.');
  doc.open();
  doc.write(html);
  doc.close();
  // Wait for the logo and QR codes to be ready before printing.
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  if (doc.readyState === 'complete') setTimeout(go, 300);
  else frame.addEventListener('load', () => setTimeout(go, 300), { once: true });
}

/** The printer: on a phone, the system print dialog (with a preview); in a browser, its print dialog. */
export async function printBulletin(s: Service, b: Bulletin) {
  if (web) return printInBrowser(await pageOf(s, b));
  await Print.printAsync({ uri: await makePdf(s, b), orientation: Print.Orientation.landscape });
}

/** Save as a PDF and share it: by email, by text, to Files or Drive, to the printer at the office. */
export async function shareBulletinPdf(s: Service, b: Bulletin) {
  if (web) return printInBrowser(await pageOf(s, b)); // the browser's dialog has "Save as PDF"
  const uri = await makePdf(s, b);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: bulletinFileName(s) });
}

/** The printed service order (orderSheet.ts): printed, or saved as a PDF to share. */
export async function printOrderSheet(s: Service) {
  if (web) return printInBrowser(orderSheetHtml(s));
  await Print.printAsync({ html: orderSheetHtml(s) });
}

export async function shareOrderSheetPdf(s: Service) {
  if (web) return printInBrowser(orderSheetHtml(s));
  const uri = await pdfOf(orderSheetHtml(s), PORTRAIT, orderSheetFileName(s));
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: orderSheetFileName(s) });
}
