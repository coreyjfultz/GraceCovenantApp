# Content Format

Everything a reader sees in the app's Bible, Library, Devotionals and Reading Plans
lives in `content/` as plain JSON. To add a new public-domain book, drop a file in the
right folder and run:

```bash
npm run content:index
```

That regenerates `content/registry.ts`, which lazily loads each file so the app only
parses the books a person actually opens.

## Shared conventions

- **Book IDs** use the 3-letter USFM codes (the same codes YouVersion uses):
  `GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV`
- **Text blocks** (`blocks` arrays) are an array where each item is either:
  - a plain string → a normal paragraph, or
  - an object `{ "t": "h" | "q" | "v" | "sig" | "credit", "text": "...", "links": { ... } }`
    - `h`   sub-heading inside a chapter
    - `q`   block quote / indented quotation
    - `v`   verse/poetry line (kept on its own line, not reflowed)
    - `sig` scripture text shown as an epigraph (e.g. a sermon's text)
    - `credit` a small attribution line, e.g. a "used by permission" notice
    - `links` (optional, any object block): words in `text` that open a web page when tapped,
      e.g. `{ "here": "https://…", "Paul Washer": "https://heartcrymissionary.com/" }`
- Text is UTF-8, typographic quotes are fine, no HTML. Italics/bold are not supported
  (plain text only). Collapse OCR line breaks so a paragraph is one string.
- Every content file carries a `source` (URL) and `license` (`"public-domain"`) field.

## Bible translations — `content/bible/<translationId>/`

```
content/bible/kjv/meta.json
content/bible/kjv/books/GEN.json … REV.json
```

`meta.json`
```json
{
  "id": "kjv",
  "name": "King James Version",
  "abbreviation": "KJV",
  "license": "public-domain",
  "source": "https://…",
  "books": [
    { "id": "GEN", "name": "Genesis", "testament": "OT", "chapters": 50 }
  ]
}
```

`books/GEN.json`
```json
{ "id": "GEN", "name": "Genesis", "chapters": [ ["In the beginning…", "And the earth…"], [ … ] ] }
```
`chapters[c][v]` is chapter `c+1`, verse `v+1`. Verse text only — no numbers.

## Reading plans — `content/plans/<planId>.json`

```json
{
  "id": "mcheyne",
  "title": "M'Cheyne Bible Reading Calendar",
  "author": "Robert Murray M'Cheyne",
  "description": "…",
  "source": "…", "license": "public-domain",
  "tracks": [
    { "id": "family1", "label": "Family" },
    { "id": "family2", "label": "Family" },
    { "id": "secret1", "label": "Secret" },
    { "id": "secret2", "label": "Secret" }
  ],
  "days": [
    {
      "day": 1, "month": 1, "date": 1,
      "readings": [
        { "track": "family1", "label": "Genesis 1", "book": "GEN", "chapter": 1 },
        { "track": "secret2", "label": "Psalm 119:1-24", "book": "PSA", "chapter": 119, "startVerse": 1, "endVerse": 24 }
      ]
    }
  ]
}
```
A reading may span chapters: add `"endChapter"` (e.g. `"Ezra 9-10"` → chapter 9, endChapter 10).
When both `endChapter` and `endVerse` are present, `endVerse` belongs to `endChapter`
(`"Deuteronomy 27:1-28:19"`). Non-adjacent passages in one reading (`"Jeremiah 36, 45"`)
list the additional passages in `"extra": [{ "book": "JER", "chapter": 45 }]`.
365 days (Feb 29 is not in the plan; the app repeats Feb 28).

## Devotionals — `content/devotionals/<devotionalId>/`

```
content/devotionals/jay/meta.json
content/devotionals/jay/01.json … 12.json      (one file per month)
```

`meta.json`
```json
{
  "id": "jay",
  "title": "Morning and Evening Exercises",
  "author": "William Jay",
  "year": 1828,
  "periods": ["morning", "evening"],
  "description": "…", "source": "…", "license": "public-domain"
}
```

`01.json` (January)
```json
{
  "month": 1,
  "entries": [
    {
      "month": 1, "day": 1, "period": "morning",
      "scripture": "Thou crownest the year with thy goodness.",
      "reference": "Psalm 65:11",
      "blocks": ["First paragraph…", "Second paragraph…"]
    }
  ]
}
```
`period` is `"morning"`, `"evening"`, or `"daily"` for single-reading devotionals.

## Library books — `content/library/<bookId>.book`

One file per book (or per sermon collection). The file is JSON, with the `.book` extension so
the app ships it as a data file read when the book is opened (not compiled into the app code).

```json
{
  "id": "pilgrims-progress",
  "title": "The Pilgrim's Progress",
  "author": "John Bunyan",
  "year": 1678,
  "category": "puritan",
  "description": "One or two sentences for the library card.",
  "source": "https://…", "license": "public-domain",
  "chapters": [
    { "title": "The First Stage", "blocks": ["…", { "t": "h", "text": "…" }] }
  ]
}
```

`category` is one of: `puritan`, `reformer`, `sermons`, `devotional`, `catechism`,
`confession`, `hymns`, `biography`, `theology`.

For sermon collections, each sermon is a chapter; put the sermon's text in the
first block as `{ "t": "sig", "text": "“For God so loved…” — John 3:16" }`.

## Hymnal — `content/hymnal/`

See `docs/HYMNAL.md`.

## Commentaries — `content/commentaries/<commentaryId>/`

Verse-keyed Bible commentaries. One folder per commentary; one file per Bible book.

```
content/commentaries/mhc/meta.json
content/commentaries/mhc/GEN.cmt … REV.cmt     (JSON, but with the .cmt extension)
```

The `.cmt` extension matters: these are large, so the app ships them as separate data files
loaded one book at a time, not inside the app's code (see `metro.config.js`). Only include
books the commentary actually covers.

`meta.json`
```json
{
  "id": "mhc",
  "title": "Commentary on the Whole Bible",
  "shortTitle": "Matthew Henry",
  "author": "Matthew Henry",
  "year": 1706,
  "description": "One or two sentences for the commentary card.",
  "source": "https://…", "license": "public-domain",
  "books": ["GEN", "EXO", "…"]
}
```

`JHN.cmt`
```json
{
  "book": "JHN",
  "intro": [ "Optional introduction to the whole book…" ],
  "entries": [
    { "chapter": 3, "verse": 0, "title": "Chapter introduction", "blocks": ["…"] },
    { "chapter": 3, "verse": 1, "endVerse": 8, "title": "Verses 1–8", "blocks": ["…", { "t": "q", "text": "…" }] },
    { "chapter": 3, "verse": 16, "blocks": ["…"] }
  ]
}
```

- `chapter` + `verse` is where the comment begins; `endVerse` (and `endChapter` if it runs
  past the chapter) is where it ends. Omit both for a comment on a single verse.
- `verse: 0` is a chapter introduction/summary (shown before the verse comments).
- `blocks` uses the shared block format (paragraph strings, `{t:"h"|"q"|"v"|"sig"}`).
- Entries are sorted by chapter, then verse. KJV versification (chapter/verse numbers as in
  `content/bible/kjv`). Psalm titles (verse "0" in some sources) go in the chapter introduction.

## Cross-references — `content/crossrefs/`

```
content/crossrefs/meta.json          { "id": "tsk", "title": "Treasury of Scripture Knowledge", "source": "…", "license": "public-domain" }
content/crossrefs/GEN.dat … REV.dat  (JSON)
```

`JHN.dat` maps "chapter:verse" to a list of references, most relevant first, each written
`BOOK.chapter.verse` or `BOOK.chapter.verse-endVerse` (or `BOOK.chapter` for a whole chapter):

```json
{ "3:16": ["ROM.5.8", "1JN.4.9-10", "JHN.1.14"], "3:17": ["…"] }
```

## Strong's word study — `content/strongs/`

```
content/strongs/meta.json                   sources, licence notes
content/strongs/kjv/GEN.dat … REV.dat       KJV text tagged with Strong's numbers (JSON)
content/strongs/hebrew.dat, greek.dat       Strong's dictionaries (JSON)
content/strongs/index/H.dat, G.dat          concordance: where each number occurs (JSON)
```

`kjv/JHN.dat`: `{ "book": "JHN", "chapters": [ [ verse, verse, … ], … ] }` where each verse is
an array of segments. A segment is a plain string (text with no Strong's number, including
spaces and punctuation) or `[text, "G2316"]` (or several numbers: `"H853 H8064"`). Joining the
segments' text must reproduce the verse exactly as it reads in `content/bible/kjv`.

```json
[["In", "H7225"], " ", ["the beginning", "H7225"], " ", ["God", "H430"], " ", ["created", "H1254 H853"], …]
```

`hebrew.dat` / `greek.dat`: `{ "H430": { "lemma": "אֱלֹהִים", "translit": "ʼĕlôhîym", "pron": "el-o-heem'",
"def": "…", "kjv": "angels, ×exceeding, God (gods)…", "derivation": "…" } }`.

`index/G.dat`: `{ "G26": { "n": 116, "refs": ["MAT.24.12", "LUK.11.42", …] } }`. Every occurrence
in the KJV, in Bible order (a verse appears once even if the word occurs twice).
