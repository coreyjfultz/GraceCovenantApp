// HeartCry's permission (https://heartcrymissionary.com/copyrights-and-permissions/, checked
// 1 Dec 2026) requires, for Resources-section content: free of charge, unchanged, credited to
// Paul Washer / HeartCry with the copyright line, the web address cited, and on every page the
// declaration "This article originally appeared here at www.heartcrymissionary.com." with
// "here" linked to the content's page and "HeartCry" or "Paul Washer" linked to the homepage.
// This adds that credit (as a `credit` block with links) to the start of the first chapter and
// the end of every chapter of each washer-*.book. Safe to re-run.
//   node scripts/content/heartcry/credits.mjs
import fs from 'node:fs';
import path from 'node:path';

const HOME = 'https://heartcrymissionary.com/';
const DIR = 'content/library';
const declaration = (line) => `${line} This article originally appeared here at www.heartcrymissionary.com.`;
const credit = (line, url) => ({ t: 'credit', text: declaration(line), links: { here: url, 'Paul Washer': HOME } });
const OLD = /^(Copyright \d{4}, Paul Washer of HeartCry Missionary Society\. All rights reserved\. Used by permission\.)(?: This article originally appeared here at www\.heartcrymissionary\.com: (\S+))?$/;

for (const f of fs.readdirSync(DIR).filter((f) => /^washer-.*\.book$/.test(f))) {
  const file = path.join(DIR, f);
  const book = JSON.parse(fs.readFileSync(file, 'utf8'));
  let line = book.copyright, url = book.source;
  book.chapters.forEach((c, ci) => {
    // the converter's plain-text credit lines (and earlier runs of this script) come out first
    const kept = [];
    for (const b of c.blocks) {
      if (typeof b !== 'string') {
        if (b.t !== 'credit') { kept.push(b); continue; }
        const m = b.text.match(/^(Copyright .*? Used by permission\.)/);
        if (m) line = m[1];
        if (b.links?.here) url = b.links.here;
        continue;
      }
      const m = b.match(OLD);
      if (m) { line = m[1]; if (m[2]) url = m[2]; continue; }
      if (/^This article originally appeared here at www\.heartcrymissionary\.com: (\S+)$/.test(b)) { url = b.split(': ')[1]; continue; }
      kept.push(b);
    }
    c.blocks = [...(ci === 0 ? [credit(line, url)] : []), ...kept, credit(line, url)];
  });
  fs.writeFileSync(file, JSON.stringify(book));
  console.log(`${f}: credited ${book.chapters.length} chapters`);
}
