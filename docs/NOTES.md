# Notes & Sermon Outlines

## For the pastor: sending your outline to members

Send the outline before Sunday and members find it waiting at the top of their **Notes** tab
("Sun, Dec 13 · Sermon outline"), with a notes box under each main point. Any of these opens
the same form, dated for the coming Sunday:

- **Sermon Workshop**: on a preparation, **Send outline to members**. It fills in the title, the
  text, the day it's to be preached, and the outline from Step 10's proposition and Step 13's
  headings. Change anything before sending.
- **Pastor's Desk**: **Send sermon outline** at the top, or **Send outline to members** on
  this week's sermon card (it shows "Outline sent to members" once it's done).
- **Sermons** → **Post a sermon outline**, or **Admin** → **Post a sermon outline**.

Sending again for the same Sunday replaces the outline already sent; members' notes stay with it.
You don't add the recording: when the sermon goes up on the church website, the app joins it to
the outline you sent (preached within three days, with the same title or the same chapter), so
members' notes and the recording end up on one sermon.

Type or paste your outline into the **Outline** box the way you already write it:

```
David, the shepherd king, sings of the Shepherd who keeps him.
I. The Shepherd's Provision — vv. 1-3
   A. He supplies: "I shall not want" — v. 1
   B. He gives rest — v. 2
   C. He restores and leads — v. 3; compare John 10:11
II. The Shepherd's Presence — v. 4
   Not "around" the valley, but through it — Isaiah 43:2
III. The Shepherd's Promise — vv. 5-6
Application: Is the Lord your shepherd? (John 10:14)
```

- **Main points**: start the line with I., II., III. (or 1., 2., 3.). Each main point gets
  a notes box for the congregation.
- **Sub-points**: A., B. (or 1., 2. under Roman numerals, or a dash). Indenting is optional.
- **Other lines** are explanation under the point above. Lines before the first point are an
  introduction.
- **Scripture** becomes a tappable link that opens the Bible: "Romans 5:1", "1 Cor 13:4-7",
  "Ps 23". "v. 4" or "vv. 5-6" means verses of the sermon text, or of the passage named in
  that main point.

A live preview under the box shows exactly what members will see. Put the sermon's text
(e.g. "Psalm 23") in the **Scripture** field; that's what "v. 4" refers to. It also links the
sermon from that chapter in the Bible ("Preached here").

For a sermon that's already on the website, open it and tap **Add outline** (or **Edit outline**).

## For everyone: the Notes tab

All your notes live in the **Notes** tab, in four sections:

| Section | What's there | How to add one |
|---|---|---|
| **Sermons** | Every sermon, with your notes marked | Tap a sermon to write under each point of the pastor's outline |
| **Bible** | Notes on verses | Tap a verse (or several) while reading, then ✎ |
| **Books** | Notes on library books and devotionals, grouped by book | Tap a paragraph while reading, then ✎ |
| **Other** | Everything else | **New note** |

Search finds words in any note, the outline points, and the quoted passages. Notes save as you
type, even without Wi-Fi.

### Notes on books

While reading any book in the Library (or Jay's or Spurgeon's devotional), **tap a paragraph**:
a bar appears with ✎ (write a note), copy and share. Your note keeps the paragraph it's about,
and you'll find it under **Notes → Books**, grouped by book with the quote shown.

**Open in the book** (on the note, or on its card in the Notes tab) takes you straight back to
that chapter and paragraph, highlighted for a moment. Paragraphs you've written on show a small
✎ while you read; tap it to see your notes.

**Choose words** on that bar picks out just part of the paragraph: tap the first word, then the
last (or **The whole paragraph**). Then:

- **Highlight** them in one of four colours, as in the Bible. Tap highlighted words again and
  **Remove highlight** to take it off.
- **Write a note on these words**: the note quotes just those words, and they are underlined
  while you read.
- Copy, share, or (for pastors) clip them into a sermon preparation.

Highlights in books, devotionals and commentaries follow you to your other devices
(docs/SYNC.md).

### Pictures of handwritten notes

If you write on paper during the sermon, open the sermon's notes and tap **Take a picture** (on the
web app, **Add a picture**) under **Pictures of my notes**, above the outline. Add as many pages as
you like. Tap one to see it on the whole screen, with + and − to read small writing, or the bin to
remove it. Bible, book and other notes have the same buttons under the note.

The note shows how many pictures it has in the Notes tab and beside the passage in the Bible.
A picture is kept on your device first, so it isn't lost on weak Wi-Fi, and then copied to your
account so your other devices have it. While an account waits for approval, its pictures stay on
that device.

**Turn into text** (for approved members, when signed in) reads the handwriting and adds the words
to the note: under *Other notes* on a sermon. There they can be corrected and searched, and passages
mentioned in them are linked. `[?]` marks a word that couldn't be read. Always check it against the
picture. The picture is sent to Claude, made by Anthropic, only when the button is tapped; the app
asks the first time.

*For the church:* this uses the same Claude API key as the Sermon Workshop, and its cost goes on the
church's Claude account. Each person can have 40 pages read in 30 days. To change that, set
`NOTE_TEXT_MONTHLY_LIMIT` in `/opt/supabase-project/.env.functions` and run `install-app.sh` again.

### Notes on sermons and the Bible

- **During a sermon**: the top of the **Notes** tab shows this Sunday's outline once the pastor
  has sent it; tap **Take notes with the outline**. (Or open the sermon from Home, Sermons, or
  Notes → Sermons.)
- **While reading the Bible**: tap a verse (or several), then tap the ✎ note button.
- **Any note**: mention a passage like "Romans 8:28" and the note is linked to it automatically.

### Your notes in the Bible

Whenever you read a passage you have notes on, a small ✎ appears after those verses. Tap it
to see what you wrote. Sermon notes are attached point by point: what you wrote under
"II. The Shepherd's Presence — v. 4" shows at Psalm 23:4. At the top of a chapter you'll also
see any sermon preached from it, and notes on the passage as a whole.

### Privacy

Notes and their pictures are private. Only you can read them, not the pastor or church administrators. They're
kept on your phone and backed up to your church account, so they appear on any device you
sign in on. Use the share button on a note to send it to someone.
