# Paul Washer / HeartCry material

Used under HeartCry's published permission for its website's Resources section
(https://heartcrymissionary.com/copyrights-and-permissions/, checked 1 December 2026): free of
charge, unchanged, credited with the copyright line, the web address cited, and the
"originally appeared here" declaration on every page. See `docs/PERMISSIONS.md`.

Re-check that page before every update — HeartCry may change or revoke it.

1. `hc_convert.py <books.json> <outdir>` converts the *Biblical Foundations* workbook PDFs
   (from the Resources → Books pages; extract with poppler `pdftohtml -xml` first — see the
   script's header). Mechanical conversion only: no wording changes.
2. `sermons_convert.py <sermons-full.json> <out.book>` builds the sermon-transcript collection
   from HeartCry's WordPress REST data (`/wp-json/wp/v2/sermons`).
3. `node scripts/content/heartcry/credits.mjs` then adds HeartCry's credit, with its links, to
   the start of the first chapter and the end of every chapter. Always run it last.

Left out: the HeartCry magazines and the gospel tract (HeartCry asks to be contacted about
magazine reproduction; the tract is co-published), books published by Reformation Heritage
Books, and *Understanding the Discipline of Fasting* (one chapter is another author's text used
under his special permission to HeartCry).
