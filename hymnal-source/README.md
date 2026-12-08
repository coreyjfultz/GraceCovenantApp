# GCC Hymnal source for the app

Exported 2026-12-06 from the hymnal build (`Build/music/app_export.py` in the hymnal project). The words are the
text edition's (with every editorial fix applied). The music is what the Music Edition prints.

| File | What it is |
|---|---|
| `hymnal.json` | All 539 hymns and 184 psalm entries, in book order, with the words and the details for each. Start here. |
| `midi/H<no>.mid`, `midi/P<key>.mid` | One pass through each tune (699 files). |
| `timing.json` | For each MIDI: its tempo and passes, and the beat where each sung line starts. |
| `hymns_master.json`, `psalter.json` | Copies of the text edition's own data files, for reference. `hymnal.json` already contains everything in them. |

## hymnal.json

This is an array in book order. Hymns come first, then the Psalter.

Every entry has:
- `kind`: `"hymn"` or `"psalm"`.
- `id`: the MIDI and timing key. It is `H<printed number>` for a hymn (`H123`). For a psalm it is `P<psalm>`, then `-<part>` for the parts of Psalm 119, then `-2` for a second version (`P23`, `P119-3`, `P100-2`).
- `number`: the printed hymn number (an int), or the psalm number (a string).
- `title`, `section`, `meter`, `words` (the author line).
- `music`: the composer or source line, or null.
- `tune`: the tune name, or null where it isn't known yet.
- `midi`: the path to the MIDI, or null.
- `music_status`: where the music comes from (see "Hymns without MIDI" below).
- `stanzas`: `[{label, lines}]`, in the printed order.

Hymns also have:
- `subsection`.
- `scripture`: the italic motto line, as printed.
- `scripture_ref`: that reference made plain, for example `"1 Peter 2:7"`.
- `permission_pending`: true or false.
- `notes`.

A refrain is a stanza labelled `"Refrain"`. It is printed once, after stanza 1, but it is sung after every stanza.

The Topical Index in the book is just the hymnal's sections and subsections, so `section` and `subsection` are the topics.

Psalms also have:
- `part` and `version`.
- For each stanza, `verse_numbers` and `italic` (one value per line, as in the text edition). `GOD` and `LORD` in capitals are printed in small capitals.

One psalm, P143-2 (6.6.6.6 D), has `sung_in_halves: true`. Each 8-line stanza is sung as two passes of a 4-line tune. For this psalm, `sung_stanzas` holds those 4-line halves, and the timing refers to `sung_stanzas` instead of `stanzas`.

## MIDI

Each MIDI is LilyPond's `\midi` output, made from the same `.ly` the Music Edition engraves:
- One pass through the tune, with all four voices. Soprano and alto are on the "upper" track, tenor and bass on the "lower" track.
- No instrument is set, so most players use piano. There are no lyric tracks.
- The first note, including any pickup, is at time 0.
- Fermatas are not held.

The tempo is a default chosen from the time signature. The music director hasn't set tempos.

| Time signature | Default tempo |
|---|---|
| 4/4, 2/4 | quarter = 92 |
| 3/4, 8/4 | quarter = 100 |
| 2/2 | half = 66 |
| 3/2, 4/2 | half = 72 |
| 6/4 | dotted half = 46 |
| 6/8, 9/8 | dotted quarter = 60 |

The app can play faster or slower. Every timing is also given in beats, so scale by the playback rate.

## timing.json

This is an object keyed by `id`:

```json
"H31": {
  "midi": "midi/H31.mid", "time_signature": "3/4",
  "tempo": {"beat": "quarter", "beats_per_minute": 100, "quarter_notes_per_minute": 100.0},
  "pass_length_beats": 96.0, "pass_length_seconds": 57.6,
  "passes": [
    {"lines": [
       {"stanza": 0, "line": 0, "beat": 0.0,  "seconds": 0.0,  "repeat": false, "timing": "under the music"},
       ...
       {"stanza": 3, "line": 0, "beat": 48.0, "seconds": 28.8, "repeat": false, "timing": "under the music"}],
     "end_beat": 96.0, "end_seconds": 57.6},
    ...
  ]
}
```

- **`beat`** is counted in quarter notes from the start of the MIDI. This holds whatever the time signature is.
- **`seconds`** is `beat × 60 / quarter_notes_per_minute`, at the default tempo.
- **`stanza` and `line`** are 0-based indexes into that entry's `stanzas` in `hymnal.json`. For P143-2 they index `sung_stanzas`.
- **Playing a hymn:** play the MIDI once for each pass, in order, and highlight each line from its beat.
  - Stop each pass at `end_beat`. This is usually the whole MIDI. When the last stanza is sung alone to a tune that takes two stanzas, it is the first half of the MIDI.
- **What a pass is:**
  - Usually one pass is one stanza, followed by the refrain if the hymn has one. In each pass the refrain lines point to the Refrain stanza.
  - For 10 hymns (H50, for example), a long tune takes two stanzas per pass.
  - H519 has stanzas twice the tune's length, so each stanza takes two passes.
- **`repeat: true`** marks a line that is sung again, when a tune repeats its last line or lines. There are 8 such hymns, for example H354. That line then shows twice in a pass, at two beats.
- **`timing`** says how the beat is known:
  - `"under the music"`: from the syllables as engraved.
  - `"as stanza 1"`: the line isn't under the music itself, so it is timed the same as stanza 1's line in that place. This covers psalm verses printed below the music, and a refrain printed once.
  - `"notes left without words"` and `"... (approximate)"`: the music has no words for these notes, so the line was placed on those notes by its syllable count. "Approximate" means the count didn't match exactly.

## Hymns without MIDI (24)

These hymns have `midi: null` and no timing. All their words are still in `hymnal.json`.

- **No tune yet (9):** 49, 117, 301, 317, 325, 344, 347, 374, 535.
- **Printed from a Hymns of Grace page whose tune hasn't been read off the page yet (15):** 44, 141, 149, 161, 168, 179, 233, 267, 364, 391, 419, 424, 443, 462, 484.
  - These will get MIDI once those pages are read. An older engraving exists for some of them, but it may be a different tune, so it isn't used here.

## Other things to know

- **Permission pending (10):** 39, 40, 117, 157, 301, 303, 347, 356, 371, 500. These have `permission_pending: true`, and permission from the copyright holders is still needed. Corey decided to include them in the app.
- **Provisional tunes:** many tunes are picked by metre and are waiting for the music director's review. This includes every Psalter tune. A tune or MIDI may change after that review.
- **Refrains:** every refrain is now timed from its words under the music. These were fixed on 2026-12-07: #104, #121, #143, #159, #164, #171, #214, #313, #318, #366, #372, #417, #482 and #498.
- **#482 refrain** (2026-12-07): it now has its usual six lines in both printed editions and in `hymnal.json` (four lines were added).
- **#164, #214, #366, #372** (2026-12-07): no longer printed from Hymns of Grace pages; they are engraved, so they now have MIDI. #164's stanzas 2–4 are hand-set to ADESTE FIDELES and wait for the music director's check.
- **#155 O Little Town of Bethlehem** (2026-12-07): stanza 2 is now in its right order ("For Christ is born of Mary" first, "O morning stars, together" second). The draft had its two halves swapped.
- **#498 tune changed** (2026-12-07): it is now GO YE, James McGranahan's own tune for this text (1886). It replaces Pilgrims.
- **#313 tune changed** (2026-12-07): it is now St. Catherine. The old tune, He Leadeth Me, has a four-line refrain, and the text's refrain has two lines.
- **Hymns of Grace settings:** 95 hymns are printed from Hymns of Grace pages with our words put in. Their MIDI is that page's tune, read from the page and set with our words. HoG copyright notices have been kept on the pages, and only pages without a © notice are used.
- **Regenerating:** run `python -X utf8 Build/music/app_export.py` in the hymnal project. Add `--reuse` to rebuild only the JSON from the MIDI already made.
