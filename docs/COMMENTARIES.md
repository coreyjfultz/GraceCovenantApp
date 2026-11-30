# Commentaries

The app includes public-domain Bible commentaries keyed to verses, so a reader can tap a verse,
choose **Study**, and see what each commentary says about it, along with any devotional
reading (Jay or Spurgeon) written on that verse.

| Commentary | Covers |
|---|---|
| Matthew Henry, *Commentary on the Whole Bible* (1706–1721) | Whole Bible |
| John Calvin, *Commentaries* (Calvin Translation Society) | The 48 books Calvin wrote on (none on Judges–Job, Proverbs–Song of Songs, 2–3 John, Revelation; Ezekiel ends at 20:44) |
| C. H. Spurgeon, *The Treasury of David* (1869–1885) | Psalms |
| Matthew Poole, *Annotations upon the Holy Bible* (1683–1685) | Whole Bible (Poole wrote Genesis–Isaiah 58; his colleagues completed it). Leviticus 10:12–11:24 is lost from the source copy |
| J. C. Ryle, *Expository Thoughts on the Gospels* (1856–1873) | Matthew (Mark, Luke and John to follow; the only scans of those volumes read too poorly to convert yet) |

## Where to find them in the app

- **Bible**: tap a verse → **Study**. The row at the top of each chapter also links each
  commentary on that chapter.
- **Library → Commentaries**: browse any commentary by book and chapter.
- In a commentary, **Compare** switches to another commentary on the same passage.

## How they're stored

Each commentary is a folder in `content/commentaries/<id>/` with `meta.json` and one file per
Bible book (`JHN.cmt`, which is JSON). The format is in `CONTENT_FORMAT.md` → "Commentaries".

Because commentaries are large (tens of megabytes), the book files are shipped as data files the
app reads one Bible book at a time, not compiled into the app's code. On the website, a book's
commentary downloads only when someone opens it.

## Sources

- **Matthew Henry**: CrossWire SWORD module `MHC` (prepared from CCEL's text), with a few of the
  module's errors corrected. Romans–Revelation were completed from Henry's notes by other
  ministers after his death, as in every edition.
- **Calvin**: CCEL's 45 volumes of the Calvin Translation Society edition. Calvin's own
  prefaces, arguments and prayers are kept; the translators' footnotes and dissertations are
  not. Gospel passages Calvin expounds in his *Harmony* under another Gospel point you there.
- **Treasury of David**: transcribed from Blue Letter Bible's online copy (Psalm 82 from the
  Spurgeon Archive): Spurgeon's exposition, the "Explanatory Notes and Quaint Sayings" and the
  "Hints to the Village Preacher".

- **Poole**: the Text Creation Partnership's transcriptions of the 1683 and 1685 first-edition
  folios (public domain), original spelling apart from u/v and i/j. Greek and Hebrew words the
  transcription doesn't reproduce show as "[Greek]" / "[Hebrew]"; unreadable words as "[…]".
- **Ryle (Matthew)**: CCEL's transcription of the 1860 edition, corrected against a scan of the
  1857 printing. CCEL's text lacks Ryle's comments on Matthew 14:1–21.

**John Gill** isn't included yet. His 1746–63 text is public domain, but the only verse-keyed
digital copy is a modernized edition marked "All Rights Reserved" with a modern editor's notes
added. Adding Gill properly means converting scans of the original edition.

## Adding another commentary

Most public-domain commentaries are available as CrossWire **SWORD** modules
(https://www.crosswire.org/sword/modules/ModDisp.jsp?modType=Commentaries), e.g. Jamieson-
Fausset-Brown (`JFB`), Matthew Poole, Barnes' Notes, Adam Clarke, Wesley's Notes, Keil &
Delitzsch. `scripts/content/build-commentaries.mjs` (with `sword-reader.mjs`) converts SWORD
modules; see its header comment for usage. Check the module's licence (`DistributionLicense` in its
.conf) is public domain. Then:

```bash
npm run content:index
```

To remove one, delete its folder and run `npm run content:index`. Each commentary adds its
size to the phone app's download.
