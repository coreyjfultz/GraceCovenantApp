/**
 * Getting the manuscript out of the app: a Word file, the printer, or a PDF.
 *
 * In a browser and the Windows app the Word file downloads and printing uses the browser's print
 * dialog (which can also save a PDF). On a phone or tablet the files go to the share sheet, and
 * printing goes through the system's print dialog.
 */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { printInBrowser } from '../services/exportBulletin';
import { manuscriptDocx, manuscriptFileName, parseManuscript, type PageLayout } from './manuscript';
import { SHEETS } from './paginate';
import type { Prep } from './preps';

const web = Platform.OS === 'web';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** The manuscript as a Word document: downloaded on a computer, shared from a phone. */
export async function saveWordFile(p: Prep, layout: PageLayout, html: string) {
  const bytes = manuscriptDocx(parseManuscript(html), { title: p.title || p.passage, layout });
  const name = manuscriptFileName(p, 'docx');
  if (web) {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: DOCX }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: DOCX, UTI: 'org.openxmlformats.wordprocessingml.document', dialogTitle: name });
}

async function makePdf(p: Prep, doc: string, layout: PageLayout) {
  const [w, h] = SHEETS[layout].sheet;
  const { uri } = await Print.printToFileAsync({ html: doc, width: w * 72, height: h * 72, margins: { left: 0, top: 0, right: 0, bottom: 0 } });
  const named = new File(Paths.cache, manuscriptFileName(p, 'pdf'));
  try {
    if (named.exists) named.delete();
    new File(uri).move(named);
    return named.uri;
  } catch {
    return uri;
  }
}

/** Print the laid-out pages (from the print preview). */
export async function printManuscript(p: Prep, doc: string, layout: PageLayout) {
  if (web) return printInBrowser(doc);
  const uri = await makePdf(p, doc, layout);
  await Print.printAsync({ uri, orientation: layout === 'half' ? Print.Orientation.landscape : Print.Orientation.portrait });
}

/** Save the laid-out pages as a PDF and share them. In a browser, its print dialog saves PDFs. */
export async function shareManuscriptPdf(p: Prep, doc: string, layout: PageLayout) {
  if (web) return printInBrowser(doc);
  const uri = await makePdf(p, doc, layout);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: manuscriptFileName(p, 'pdf') });
}
