# The audio Bible

The whole King James Bible, read aloud by "Lewis", a natural-sounding computer voice; and the whole
NASB 1995, read by a person, from YouVersion. The headphones read the version on the screen. Every
chapter is its own recording, and the app knows when each verse starts.

## Listening

- In the Bible, tap the **headphones** at the top to hear the chapter. The verse being read is
  highlighted and kept in view; scroll away and the **follow** button brings it back.
- To start partway through, tap a verse and choose **Listen from here** (the headphones in the bar
  that appears).
- The bar at the bottom has previous and next verse, play and pause, the speed (0.8× to 1.5×) and a
  sleep timer (15, 30 or 60 minutes, or the end of the chapter).
- At the end of a chapter it carries on into the next, and the page turns with it. It keeps playing
  with the screen off or in another part of the app, with controls on the lock screen.
- The recordings stream (the KJV from the church website, the NASB from YouVersion), so listening
  needs a connection. The NASB also needs you to be signed in, up to 150 chapters a day.

## The NASB 1995

YouVersion's own recording (NASB Audio Recording © 2007 by Dale McConachie), which its Audio Bibles
API lets the church's app play: all 66 books, with the time of every verse. The credit shows in the
player. The `bible` server function asks for a chapter's link with the church's App Key; the
person's device then plays it straight from YouVersion (`cdn.youversion.com`). The link is good for
about an hour, so nothing is saved: the app asks for the next chapter's link in the last minute of
this one, and for a new link when you come back to a chapter after a long pause. Lockman's license
covers the text, so **don't make a computer-voice recording of the NASB**. See `NASB.md`.

## How the KJV is made

1. `scripts/audiobible/render.py` reads each chapter with the [Kokoro](https://github.com/thewh1teagle/kokoro-onnx)
   voice model (Apache 2.0, free to use and publish), voice `bm_lewis`, British English, at 0.92
   speed. It says the chapter's title ("John, chapter three." or "Psalm twenty-three."), then each
   verse with a short pause between, and records when each verse starts. "LORD", "GOD" and other
   words in capitals are read as words, and old spellings the voice would say wrongly ("shew") are
   given their sound ("show").
2. The whole Bible is about 75 hours of audio, around 17 hours of work for one computer, so the
   **Audio Bible** GitHub workflow (Actions → Audio Bible → Run workflow) reads it in 24 shares at
   once, in about an hour. To try a change on a few chapters first, put them in the workflow's
   *chapters* box, e.g. `PSA.23 JHN.1`.
3. `node scripts/audiobible/collect.mjs <run id>` downloads the run's recordings into
   `.content-publish/audiobible/` and writes `content/bible/audio/kjv-lewis.json`: each chapter's
   recording, its length, and when each verse starts. Commit that file.
4. `npm run content:publish` (with the Hostinger upload link, as for the hymnal) uploads the
   recordings to `app-content/audiobible/` on the church website, about 1.6 GB the first time.
5. Build the apps, so they carry the new list.

Each recording's name carries a hash of its words and the reading settings, so changing a
pronunciation or a setting in `render.py` gives the chapters affected new names: render again, and
only those upload.

## Changing a pronunciation

Add the word to `SAY` in `scripts/audiobible/render.py` (spelled as it should sound), raise `RENDER`
so every chapter is read again, and repeat steps 2 to 5. To redo only some chapters, leave `RENDER`
alone and run the workflow with just those chapters; their words changed, so they get new names.

## Using a recording by a person instead

If the church gets permission for a recorded Bible (Scourby, McLean or another), the app can use it
the same way: one file per chapter and the time each verse starts. The verse times can be found
automatically with a speech recogniser. Ask for that to be set up when a licence comes through.
