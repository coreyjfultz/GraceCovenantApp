# Bible Study Tools

Tap any verse in the Bible (or several), then **Study**. The Study sheet has four tabs:

| Tab | What it shows | Source |
|---|---|---|
| **Commentary** | What Matthew Henry, Calvin and Spurgeon (Psalms) say about this verse; tap to read the full comment and compare commentaries | see `COMMENTARIES.md` |
| **Cross-refs** | Related passages, in order, with each verse's text; tap to go there | *Treasury of Scripture Knowledge* (R. A. Torrey, c. 1880) |
| **Words** | The verse with each word linked to its Hebrew or Greek original; tap a word for its meaning and every other place it's used | James Strong, *Exhaustive Concordance* (1890) |
| **More** | Where the 1689 Confession and the catechisms cite the verse as a proof text; Jay and Spurgeon devotional readings on it; your own notes | the Library's confessions & catechisms, the devotionals |

## Bible study in depth

Anyone can study a passage in depth, the way the pastor prepares in the Sermon Workshop. In the
Bible, tap a verse (or several), then **Study → Study in depth**. Or **More → Bible study** (also
**Notes → Bible study**), type a passage and **Begin**. Studying the same passage again opens the
study you already have.

A study has four panes:

| Pane | What it shows |
|---|---|
| **My study** | The questions, with a box to write in under each, and what you clipped |
| **Bible** | The whole chapter in your translation, the passage highlighted; the verses before it fold away until you want them. Step to the chapters around it for context |
| **Commentary** | Calvin, Matthew Henry, Poole, Gill, Spurgeon (Psalms), Ryle (Gospels): just the passage, or the whole chapter |
| **More tools** | Words (Strong's), cross-references, doctrines, the confessions, sermons and the library on the passage, devotionals |

On a computer or a tablet held sideways, up to three panes sit side by side (two on a tablet held
upright): tap the pane names at the top to choose. At first it shows My study, the Bible and a
commentary; on a narrower screen, the Bible and a commentary. On a phone, one at a time.

The questions (all optional, in any order):

1. What does it say?
2. What does this teach me about God?
3. What does it teach me about man?
4. Where is Christ and the gospel here?
5. Is there a sin to confess and forsake?
6. Is there a promise to believe?
7. What does God require of me here?
8. What will I do?
9. Pray it back to God
10. Questions I still have
11. Other notes

**Show help / Hide help** shows a line of guidance under each question.

### Clipping into a study

Clips go under the question you were last writing in (it shows **Clips go here**); the clip sheet
lets you choose another question, and keep just the words you want.

- **Commentary**: the clip button on each comment.
- **Bible**: tap verses (click on a computer), then **Clip into my study**.
- **Anywhere else** (a library book, a doctrine, a Strong's word, the Bible tab): while a study is
  open, those pages have **Clip into my study** buttons. On a computer, highlight words and click
  the Clip button that appears. On a phone or tablet, highlight, **Copy**, then tap the Clip button.

Follow a link out of the study (a doctrine, a word, a book) and your study stays beside the page on
a computer or tablet held sideways, so you can keep writing; **‹** folds it to a strip, **×** puts
it away until you open a study again. On a phone, a ✎ button opens it over the page. If the button
covers something, drag it anywhere on the screen; it stays where you leave it.

### Keeping and sharing

Studies save as you type, on the device first, then to your church account (synced to your other
devices, like notes). Only you can read them. **Share** (top right of a study) sends it as text, or
on a computer copies it to paste into an email or a document. Reading a chapter you have studied,
the Bible shows **My study: …** at the top of the chapter.

For the pastor: whichever was opened last, a Workshop step or a Bible study, is where clips go.

Stored in the `bible_studies` table (`supabase/migrations/20261207000000_bible_studies.sql`),
applied by `deploy/selfhost/install-app.sh` like the other migrations.

## Word study

A word study page shows the original word (Hebrew or Greek), its transliteration and
pronunciation, Strong's definition, every way the KJV translates it, and every verse where it
appears, with the word highlighted. Strong's numbers mentioned in a definition (e.g. H433) are
links to their own entries.

## Scripture links everywhere

In library books, devotionals and commentaries, Scripture references in the text ("Isa 64:6",
"2 Timothy 3:15-17", Henry's "ver. 4") are tappable and open the Bible there. Proof texts in the
1689 Confession and the catechisms work the same way, and in the other direction **Study → More**
shows where a verse is cited.

## Notes while studying

Tap a paragraph in any library book, devotional or commentary to write a note on it. It's kept
under **Notes → Books**, and **Open in the book / commentary** brings you back to that paragraph.

## Updating the data

The study data is generated by scripts in `scripts/content/` (`build-crossrefs.mjs`,
`build-strongs.mjs`) and stored in `content/crossrefs/` and `content/strongs/` (format in
`CONTENT_FORMAT.md`). After any change to `content/`, run `npm run content:index`.
