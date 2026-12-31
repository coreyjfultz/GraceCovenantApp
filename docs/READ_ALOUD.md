# Devotionals and books read aloud

Every daily devotional (Spurgeon's *Morning and Evening*, Hawker and Jay) and 24 of the Library's
books, read by "Lewis", the computer voice that reads the KJV (`AUDIO_BIBLE.md`).

## Listening

- **A devotional**: tap the **headphones** at the top of the day's reading. It reads the date, the
  verse and the reading, then stops.
- **A book**: tap **Listen** on the book's page, or the headphones in a chapter. It goes on from
  chapter to chapter, and the book's page offers **Continue listening** from where you stopped (kept on
  that device). Under **Library → Books**, **With audio** shows the ones that can be heard.
- The paragraph being read is lit up and kept in view; scroll away and the **follow** button brings
  it back. To start partway, tap a paragraph and then the headphones.
- The bar has 15 seconds back, 30 seconds on, the speed (0.8× to 1.5×) and a sleep timer. It keeps
  playing with the screen off, with controls on the lock screen.
- The recordings stream from the church website, so listening needs a connection. Starting the audio
  Bible stops a book, and the other way.

## What is read, and what isn't

`scripts/readaloud/books.txt` lists the books: the confessions and catechisms and the shorter
classics. The whole Library would be about 3,700 hours, far more than the website can hold, so books
are added as people ask. Not every book suits it: some are full of Greek and Latin or badly
scanned, and **books used by permission are left out**, because the permission is for their text (the
script refuses them).

`scripts/readaloud/spoken.ts` turns the page into what a reader would say: "Rom. viii. 28" as "Romans
eight, verse twenty-eight", "&c." as "et cetera", "2dly." as "Secondly", and, for the books kept in
17th-century spelling, "himselfe" as "himself". Left out: footnote marks, words in Greek and Hebrew
letters, "Scripture proofs" lists, and brackets holding three or more references. The page itself
doesn't change.

## Adding a book

1. Add its id (its file name in `content/library/`) to `scripts/readaloud/books.txt`. If it keeps old
   spelling, add it to `OLD_SPELLING` in `prepare.ts` as well. Run `npm run readaloud:text` and look
   through its lines in `.content-publish/readaloud/say.jsonl`. Commit and push to `main`.
2. Run the **Read aloud** workflow (GitHub → Actions → Read aloud → Run workflow) with the book in the
   *only* box, e.g. `b/ryle-holiness`; blank reads everything, in 40 shares, about an hour and a half.
3. `node scripts/readaloud/collect.mjs <run id>` downloads the recordings to
   `.content-publish/readaloud/` and writes `content/readaloud/lewis.json`: each reading's recording,
   its length, and when each paragraph starts. What was recorded before stays in the list.
   Commit it.
4. `npm run content:publish -- --only readaloud/` (with the Hostinger upload link) uploads what is new.
5. Publish the web app and build the apps, so they carry the new list.

A recording's name carries a hash of its words and of the settings in `render.py`, so only what
changed is uploaded again. When a devotional's or a recorded book's text is corrected, record it again:
the old recording keeps working, but if paragraphs were added or taken out the highlighting is out of
step until then.
