# The Hymnal

The hymnal lives in two places:

```
content/hymnal/hymnal.json     ← the words and details of every hymn
content/hymnal/audio/          ← accompaniment recordings (.mp3 or .m4a)
```

After changing either, run `npm run content:index`.

The app ships with seven public-domain sample hymns. Hymns 1 and 2 have demo organ
accompaniment so you can see the follow-along feature work. Replace them with your hymnal.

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
