# The ESV

The **ESV is copyrighted by Crossway**. The app shows it through Crossway's own service, the
**ESV API** (https://api.esv.org), with the church's key. YouVersion doesn't offer the ESV to apps
like ours, so it doesn't come the way the NASB 1995 does (`NASB.md`).

Members choose it with the button at the top of the Bible (KJV, NASB 1995, ESV), in a Bible study or
the Sermon Workshop, or in Settings. It is read online, when signed in. There is no ESV recording to
listen to, and search, cross references, Strong's words and commentaries stay KJV.

## What Crossway asks, and how the app keeps it

From https://api.esv.org, read December 31, 2026. Their page says use "in mobile apps or other digital
media is permitted without formal permission, provided all general conditions stated above are met".

| Crossway | The app |
|---|---|
| Non-commercial: no charge for any part, no advertising or sponsorships | Always so. **Don't add ads or charge for the app** |
| No more than 500 verses, or half a book, in one question or on one page | One chapter at a time |
| No more than 500 verses, or half a book, stored | The server keeps the last few chapters for an hour, 500 verses at most and one chapter to a book, so a whole church can open one passage at once; the app keeps the last chapter in memory, never on the device |
| 5,000 questions a day, 1,000 an hour, 60 a minute | 150 chapters a person and 4,500 for the church a day (`count_esv_chapter`) |
| The copyright notice, "ESV" with each quotation, and a link to www.esv.org | Under every chapter and passage (`BibleNotice`), and on verses copied or shared |
| Not used, accessed or processed by any AI | Claude is given only the KJV. ESV verses clipped or dragged into sermon notes go to it as the reference alone (`withoutLicensed`) |
| The words aren't changed | Headings and footnotes are left out, which they allow |
| The key isn't shared or published | Only on the church's server |

**Something only you can prevent:** verses you type or paste into a request to Claude yourself, without
the "(ESV)" the app puts after them, can't be recognised. Don't paste ESV text there.

They define a commercial website partly as one "primarily designed to motivate visitors to … give a
donation". The app's Give page isn't what the app is primarily for, and they name church use as what
the service is intended for; if in doubt, ask licensing@crossway.org. Crossway can end access at any
time. To take the ESV out of the app, set `esv: false` in `src/church.config.ts`; to stop it at once,
empty `ESV_API_KEY`.

## Setting it up on the server

After updating the server:

```bash
cd /opt/GraceCovenantApp
bash deploy/selfhost/set-secret.sh /opt/supabase-project ESV_API_KEY
```

It asks for the key without showing it, saves it in `.env.functions`, and restarts the functions.
Never put the key in the app, the repository or a chat.

## How it works

- The app asks the `bible` function with `translation: 'esv'`. It checks the person is signed in, counts
  the chapter (how many, never which), and asks Crossway (`supabase/functions/bible/esv.ts`).
- The answer is checked to be the chapter asked for, then made into one line of text per verse. A verse
  the ESV leaves to a footnote (Matthew 17:21) is an empty line, so the numbers stay right.
- Crossway sees the church's server and the chapter asked for, not who is reading.
- The choice syncs between a person's devices as `esv` beside `translation`: app versions from before the
  ESV don't know it, and go on showing the KJV.
