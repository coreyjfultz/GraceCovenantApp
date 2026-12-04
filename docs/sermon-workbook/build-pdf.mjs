// Builds workbook.pdf from workbook.html. Needs Playwright with Chromium:
//   node docs/sermon-workbook/build-pdf.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
// Resolves a local or globally installed Playwright (NODE_PATH=$(npm root -g)).
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(dir, 'workbook.html')).href, { waitUntil: 'load' });
await page.pdf({
  path: path.join(dir, 'workbook.pdf'),
  format: 'Letter',
  preferCSSPageSize: true,
  displayHeaderFooter: true,
  headerTemplate:
    '<div style="width:100%;font:7pt Helvetica,Arial,sans-serif;letter-spacing:.12em;color:#8a919c;text-align:right;padding:0 0.8in">REFORMED SERMON PREPARATION WORKBOOK · REVISED ANNOTATED EDITION</div>',
  footerTemplate:
    '<div style="width:100%;font:7.5pt Helvetica,Arial,sans-serif;color:#8a919c;text-align:center">Romans 8:28 worked example · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
  margin: { top: '0.75in', bottom: '0.8in', left: '0.8in', right: '0.8in' },
});
await browser.close();
console.log('Wrote workbook.pdf');
