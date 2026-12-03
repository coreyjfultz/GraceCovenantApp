# Adding a Book to the Library

The app's Library is a folder of plain files: one file per book, in `content/library/`.
Adding a book means putting one more file there and then running

```bash
npm run content:index
```

so the app knows about it. This guide shows three ways to make that file. The exact file
format is in [CONTENT_FORMAT.md](CONTENT_FORMAT.md) under "Library books".

---

## 1. Is the book really public domain?

Only add books that anyone may freely copy:

- The **author died long ago** (every Puritan, Reformer and Spurgeon qualifies) **and**
- the **text you copy is an old edition**, not a modern one. A 2005 "updated English"
  edition of Watson is a new work owned by its publisher, even though Watson's original
  is free. Introductions, footnotes and study questions written by modern editors are
  not public domain either: leave them out.

Christian Classics Ethereal Library (CCEL), Project Gutenberg and scans of 1600s–1800s
printings on archive.org are safe sources. Ebooks from current publishers' websites
usually are not, even when they are free to download.

---

## 2. The easy way: a book from CCEL (one command)

Most Puritan and Reformed classics are on **https://www.ccel.org**. Every book there has a
"ThML" file we can convert automatically.

1. **Find the book** on CCEL and copy its address, for example
   `https://www.ccel.org/ccel/owen/communion`.
2. **Add `.xml` to the end** of that address: `https://www.ccel.org/ccel/owen/communion.xml`.
3. **(Optional) look at its chapters first:**

   ```bash
   node scripts/content/ccel-to-library.mjs https://www.ccel.org/ccel/owen/communion.xml --outline
   ```

   This prints the book's sections with their size, so you can see how it is divided.
4. **Convert it:**

   ```bash
   node scripts/content/ccel-to-library.mjs https://www.ccel.org/ccel/owen/communion.xml \
     --id communion-with-god \
     --title "Of Communion with God" \
     --author "John Owen" \
     --year 1657 \
     --category puritan \
     --description "Owen on the believer's fellowship with each person of the Trinity." \
     --source https://www.ccel.org/ccel/owen/communion.html
   ```

   - `--id` becomes the file name: lower-case words joined by dashes.
   - `--category` is one of `puritan`, `reformer`, `sermons`, `devotional`, `catechism`,
     `confession`, `hymns`, `biography`, `theology`.
   - `--description` is the one or two sentences shown on the library card.

   It writes `content/library/communion-with-god.book` and lists the chapters it made.
5. **Read it.** Open the book in the app (after `npm run content:index`) and look at the
   first chapter, a middle one and the last one. Check that the chapter names make sense,
   that there are no stray page numbers, and that nothing modern crept in (a "Publisher's
   Foreword", for example).

If your computer cannot download from inside the command, download the `.xml` file in your
browser and give the converter the file instead of the web address.

### Useful extra options

| Problem | Add this |
| --- | --- |
| Chapters are too big (a whole "Part" in one chapter) | `--level 2` (or `3`) to split one level deeper |
| One very long chapter with no divisions inside | `--chunk 30000` splits it into parts of roughly 30,000 letters |
| A modern foreword or other section you don't want | `--skip "foreword"` (matches the section title) |
| The book is huge; you only want some of it | `--outline` to see the section ids, then `--only "iv,v"` |
| A chapter has a poor name | `--rename "iv.ii=The Better Name"` (ids from `--outline`) |
| Chapter names start with "2.10 " numbering | `--strip-numbers` |
| A volume of sermons | `--category sermons --sermons` (titles like "No. 12 — Title", the text verse shown at the top) |
| A catechism ("Q. 1 … A. …") | `--qa` |

All options are listed at the top of `scripts/content/ccel-to-library.mjs`.

---

## 3. A plain-text book (Project Gutenberg, archive.org)

For a `.txt` file, use the text converter. Tell it where the book starts and what a
chapter heading looks like:

```bash
node scripts/content/text-to-library.mjs alarm.txt --id alarm-to-the-unconverted \
  --title "An Alarm to the Unconverted" --author "Joseph Alleine" --year 1671 \
  --category puritan --description "…" --source https://archive.org/details/… \
  --start "^INTRODUCTION" --chapter "^CHAPTER [IVX]+"
```

Add `--ocr` for archive.org "FULL TEXT" files (these come from scanned pages): it removes
page numbers and running heads and repairs common scanning mistakes. Scanned text always
keeps a few errors, so read it carefully, and say in the description that it comes from a
scan. See the top of `scripts/content/text-to-library.mjs` for all options.

---

## 4. Writing the file by hand

For something short (a confession, a catechism, a single sermon) you can simply type or
paste it into a new file, `content/library/<id>.book`:

```json
{
  "id": "heidelberg-catechism",
  "title": "The Heidelberg Catechism",
  "author": "Zacharias Ursinus and Caspar Olevianus",
  "year": 1563,
  "category": "catechism",
  "description": "One or two sentences for the library card.",
  "source": "https://www.ccel.org/ccel/anonymous/heidelberg.html",
  "license": "public-domain",
  "chapters": [
    {
      "title": "Lord's Day 1",
      "blocks": [
        { "t": "h", "text": "Q. 1. What is thy only comfort in life and death?" },
        "That I with body and soul, both in life and death, am not my own, …",
        "Scripture proofs: 1 Cor. 6:19-20; Rom. 14:7-9"
      ]
    }
  ]
}
```

- Each paragraph is one string in `blocks`, all on one line.
- `{ "t": "h", "text": "…" }` is a heading, `"q"` an indented quotation, `"v"` one line of a
  poem or hymn, and `"sig"` the Bible text shown at the top of a sermon.
- No HTML, no italics, no footnote numbers or page numbers.
- Watch the punctuation: every string in quotes, commas between items, no comma after the
  last item. If `npm run content:index` complains, paste the file into
  https://jsonlint.com to find the mistake.

---

## 5. Rebuilding the starter library

The books that came with the app were made by these scripts, which also serve as examples:

- `scripts/content/build-starter-library.mjs` — the CCEL books (Bunyan, Watson, Owen,
  Baxter, Spurgeon's sermons, the Westminster Shorter Catechism, …)
- `scripts/content/build-confessions.mjs` — the 1689 Confession and Keach's Catechism
- `scripts/content/build-scanned-books.mjs` — Brooks's *Precious Remedies* (from a scan)

---

## 6. Recommended books to add next

All public domain. "CCEL" entries convert with the one command above (add `.xml` to the
address).

### Puritans

| Book | Author | Year | Where |
| --- | --- | --- | --- |
| Of Communion with God | John Owen | 1657 | CCEL https://www.ccel.org/ccel/owen/communion |
| Meditations on the Glory of Christ | John Owen | 1684 | CCEL https://www.ccel.org/ccel/owen/glory |
| Indwelling Sin in Believers | John Owen | 1667 | CCEL https://www.ccel.org/ccel/owen/indwellingsin |
| Of Temptation | John Owen | 1658 | CCEL https://www.ccel.org/ccel/owen/temptation |
| The Grace and Duty of Being Spiritually Minded | John Owen | 1681 | CCEL https://www.ccel.org/ccel/owen/spirituallyminded |
| An Exposition of Psalm 130 | John Owen | 1668 | CCEL https://www.ccel.org/ccel/owen/psalm130 |
| The Death of Death in the Death of Christ | John Owen | 1647 | CCEL https://www.ccel.org/ccel/owen/deathofdeath |
| The Fountain of Life Opened Up | John Flavel | 1671 | CCEL https://www.ccel.org/ccel/flavel/fountain |
| A Saint Indeed (Keeping the Heart) | John Flavel | 1668 | CCEL https://www.ccel.org/ccel/flavel/saintindeed |
| Christ Altogether Lovely | John Flavel | 1671 | CCEL https://www.ccel.org/ccel/flavel/lovely |
| The Mystery of Providence | John Flavel | 1678 | scan: https://archive.org/details/divineconductorm00flavuoft |
| The Holy War | John Bunyan | 1682 | CCEL https://www.ccel.org/ccel/bunyan/holy_war |
| Miscellaneous Pieces (incl. shorter works) | John Bunyan | — | CCEL https://www.ccel.org/ccel/bunyan/miscellaneous |
| The Beatitudes | Thomas Watson | 1660 | CCEL https://www.ccel.org/ccel/watson/beatitudes |
| The Lord's Prayer | Thomas Watson | 1692 | CCEL https://www.ccel.org/ccel/watson/prayer (use `--chunk 30000`) |
| The Doctrine of Repentance | Thomas Watson | 1668 | no clean old edition found online yet |
| The Christian in Complete Armour | William Gurnall | 1655 | CCEL https://www.ccel.org/ccel/gurnall/armour (very large: use `--only`) |
| Letters | Samuel Rutherford | 1664 | CCEL https://www.ccel.org/ccel/rutherford/letters |
| The Life of God in the Soul of Man | Henry Scougal | 1677 | CCEL https://www.ccel.org/ccel/scougal/life |
| The Bruised Reed | Richard Sibbes | 1630 | scan of Nichol's edition: https://archive.org/details/completeworksofr01sibbuoft |
| An Alarm to the Unconverted | Joseph Alleine | 1671 | scan: https://archive.org/details/alarmtounconver00alle |
| The Rare Jewel of Christian Contentment | Jeremiah Burroughs | 1648 | only 1600s scans found so far (archive.org, "rare jewel of christian contentment") |

### Spurgeon

| Book | Year | Where |
| --- | --- | --- |
| More sermon volumes (New Park Street / Metropolitan Tabernacle Pulpit) | 1858–1917 | CCEL https://www.ccel.org/ccel/spurgeon/sermons04 … sermons63 (use `--category sermons --sermons`) |
| Till He Come (Lord's Supper addresses) | 1896 | CCEL https://www.ccel.org/ccel/spurgeon/till_he_come |
| Faith's Checkbook | 1888 | CCEL https://www.ccel.org/ccel/spurgeon/checkbook (daily readings: better as a devotional) |
| Morning and Evening | 1869 | CCEL https://www.ccel.org/ccel/spurgeon/morneve (belongs in `content/devotionals/`) |
| The Treasury of David, vol. 1 | 1869 | CCEL https://www.ccel.org/ccel/spurgeon/treasury1 |
| Lectures to My Students | 1875 | scan: https://archive.org/details/lecturestomystud00spurrich |

### Reformers, later Reformed writers and confessions

| Book | Author | Year | Where |
| --- | --- | --- | --- |
| Institutes of the Christian Religion | John Calvin | 1559 | CCEL https://www.ccel.org/ccel/calvin/institutes (category `reformer`; large) |
| Religious Affections | Jonathan Edwards | 1746 | CCEL https://www.ccel.org/ccel/edwards/affections |
| Holiness | J. C. Ryle | 1879 | CCEL https://www.ccel.org/ccel/ryle/holiness |
| Westminster Confession of Faith | Westminster Assembly | 1646 | CCEL https://www.ccel.org/ccel/anonymous/westminster3 |
| Westminster Larger Catechism | Westminster Assembly | 1647 | CCEL https://www.ccel.org/ccel/anonymous/westminster2 (`--qa`) |
| Heidelberg Catechism | Ursinus & Olevianus | 1563 | CCEL https://www.ccel.org/ccel/anonymous/heidelberg |
| Canons of Dort | Synod of Dort | 1619 | CCEL https://www.ccel.org/ccel/anonymous/canonsofdort |
| Belgic Confession | Guido de Brès | 1561 | CCEL https://www.ccel.org/ccel/anonymous/bcf |

## Built-in and downloaded books

To keep the app small, only the books listed in `content/bundled.txt` (by id, or
`category:confession` style) are built into the app. Every other library book, and every
commentary, is downloaded the first time a member opens it, then kept on the phone for
offline reading (Settings → Offline library can fetch everything at once or free the space).

After adding or changing books:

1. `npm run content:index` — rebuilds the catalog and lists the files to publish
   (`content/remote-files.json`); each file's name carries a hash of its contents.
2. `npm run content:publish` — copies them to `.content-publish/app-content/` and, if a
   Hostinger upload link is set (see the script's header), uploads only the new ones to
   `public_html/app-content/` on the church website (`church.config.ts → content.baseUrl`).
3. Build the app as usual. **Publish before releasing a build**, or new books won't open.

Published files never change (an updated book gets a new name), so old app versions keep working.
