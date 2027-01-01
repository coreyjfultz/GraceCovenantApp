# The Hymnal

The app's hymnal is the **Grace Covenant Church Hymnal**:
- 539 hymns, in number order under the book's 14 sections;
- the Scottish Metrical Psalter of 1650 (184 entries, including the parts of Psalm 119 and
  second versions).

The words and numbers match the printed text edition.

## Where it comes from

The hymnal is built in its own project (OneDrive: *Grace Covenant Church › Music › Hymnal
Creation*), which exports what the app needs to `hymnal-source/` in this repository:
- the words and details of every hymn and psalm;
- one MIDI file per tune, from the same engraving as the Music Edition;
- where each sung line starts in its tune.

See `hymnal-source/README.md`.

To bring a new export into the app:

```sh
python3 scripts/hymnal/import_gcc.py --audio   # words → content/hymnal/hymnal.json, and the recordings
npm run content:index
npm run content:publish                        # puts new recordings on the church website
```

- **Words:** `import_gcc.py` writes `content/hymnal/hymnal.json`, which is built into the app.
- **Recordings:** with `--audio`, it makes a recording of each tune on organ and again on piano:
  the last line as an introduction, then the tune once for each stanza, with a breath between. The
  words follow the music automatically, because the import knows when each line starts. Both
  instruments use the same timing, so members can switch between **Organ** and **Piano** on the
  hymn page, even partway through, and the app remembers their choice. The recordings are about
  1.6 GB (800 MB per instrument), so they aren't built into the app.
- **Another instrument:** add it to `VOICES` in `import_gcc.py` with its General MIDI program
  number, and to `voices` in `src/lib/hymnal.ts` and the switch in `src/app/hymnal/[id].tsx`.
- **Publishing:** `content:publish` uploads the recordings to the church website
  (`app-content/hymnal/`), and the app streams them from there.
- **Unchanged tunes:** each recording's name carries a hash of its tune and timing, so only changed
  tunes are made and uploaded again.

The recordings need `fluidsynth`, the `fluid-soundfont-gm` SoundFont, `ffmpeg` and the Python
package `mido`.

15 hymns have no music yet: 2 still need a tune, and 13 are printed in the Music Edition but have no
MIDI yet. They show their words with a note saying the music is being prepared. Five texts are marked
as awaiting the copyright holders' permission. They are included by the church's decision.

## Your own recordings

To use a real recording for a hymn instead of the generated one:
1. Put the file in `content/hymnal/audio/`, or host it and use its full `https://` link.
2. Set that hymn's `audio` in `hymnal.json` to the file name or link.
3. Record its line timings with the sync tool (below).
4. Remove that hymn's `voices`, or it will still offer the generated piano.

`import_gcc.py` rewrites `hymnal.json`, so keep a note of such changes or add them to the
importer.

## Adding a hymn

Each hymn in `hymnal.json` looks like this:

```json
{
  "id": "12",
  "number": 12,
  "title": "Great Is Thy Faithfulness",
  "author": "Words: …",
  "composer": "Music: …",
  "tune": "FAITHFULNESS",
  "meter": "11.10.11.10 with refrain",
  "scripture": "Lamentations 3:22-23",
  "topics": ["Faithfulness of God"],
  "copyright": "Public domain",
  "audio": "012-faithfulness.mp3",
  "stanzas": [
    { "label": "1", "lines": ["First line…", "Second line…"] },
    { "label": "2", "lines": ["…"] },
    { "label": "Refrain", "refrain": true, "lines": ["…"] }
  ],
  "sync": null
}
```

- **`id`** must be unique (using the hymn number is easiest).
- **`audio`** is a file name in `content/hymnal/audio/`, or a full `https://` link if you
  host the recordings online (for example in Supabase Storage). That keeps the app download small.
- **Refrains**: mark the refrain stanza with `"refrain": true`. The app sings it after every
  verse. If your arrangement differs, give the exact order:
  `"order": ["1", "Refrain", "2", "Refrain", "3", "3", "Refrain"]`.
- **`scripture`** becomes a tappable link that opens the Bible.

## Making the words follow the music

The `sync` value says when each line begins in the recording:

```json
"sync": { "intro": 7.4, "lines": [7.4, 11.2, 15.0, 18.9, …] }
```

`lines` has one start time (in seconds) for **every sung line, in the order sung**, with
refrains repeated. You don't need to type these by hand:

1. Sign in as an admin or pastor, open the hymn, and tap the **timer icon** (top right).
2. Press play. Each time a new line begins, tap the big button. Use 0.8× speed if it helps.
3. Use **–/+** next to any line to nudge it by a tenth of a second, and ▶ to check it.
4. Tap **Save on this device** to try it immediately, then **Copy timings** and paste the
   result as that hymn's `"sync"` value in `hymnal.json` so everyone gets it.

## Recording tips

- MP3 at 96–128 kbps mono is plenty for piano or organ, about 1 MB per minute.
- Start the recording with a short introduction. The app shows "Introduction…" until the
  first line.
- Keep one recording per hymn, playing every stanza in order.

## Sheet music

Words-only follow-along works on every phone size. If you would also like scanned music
pages, put images in `content/hymnal/` and they can be added as a "Music" tab. Ask your
developer to extend `src/app/hymnal/[id].tsx`.
