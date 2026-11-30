# Commentaries

The app includes public-domain Bible commentaries keyed to verses, so a reader can tap a verse,
choose **Study**, and see what each commentary says about it, along with any devotional
reading (Jay or Spurgeon) written on that verse.

| Commentary | Covers |
|---|---|
| Matthew Henry, *Commentary on the Whole Bible* (1706–1721) | Whole Bible |
| John Calvin, *Commentaries* (Calvin Translation Society) | Most books (Calvin didn't write on every book) |
| John Gill, *Exposition of the Entire Bible* (1746–1763) | Whole Bible |
| C. H. Spurgeon, *The Treasury of David* (1869–1885) | Psalms |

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

## Adding another commentary

Most public-domain commentaries are available as CrossWire **SWORD** modules
(https://www.crosswire.org/sword/modules/ModDisp.jsp?modType=Commentaries), e.g. Jamieson-
Fausset-Brown (`JFB`), Matthew Poole, Barnes' Notes, Adam Clarke, Wesley's Notes, Keil &
Delitzsch. The converter scripts in `scripts/content/` read SWORD modules (see the header
comments in those files for usage). Check the module's licence (`DistributionLicense` in its
.conf) is public domain. Then:

```bash
npm run content:index
```

To remove one, delete its folder and run `npm run content:index`. Each commentary adds its
size to the phone app's download.
