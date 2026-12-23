# The NASB 1995

The KJV is public domain and built into the app, so it works offline. The **NASB 1995 is
copyrighted by The Lockman Foundation**. The app shows it by license, through the
**YouVersion Platform**: Lockman's *Free Distribution Permission Agreement*, accepted on the
church's app at https://platform.youversion.com and active since December 22, 2026.

It can be read and listened to. Members choose it with the **KJV / NASB 1995** button at the top of the Bible, or in Settings. The
same button is in Bible studies and beside the text in the Sermon Workshop and the writing desk; the
choice holds everywhere. Cross references, Strong's words and commentaries stay KJV.

## What the license asks, and how the app keeps it

| The license | The app |
|---|---|
| Text read through YouVersion's Platform SDK | The SDK runs in the server function `supabase/functions/bible` |
| Free of charge, no membership fees, no third-party advertising | Always so. **Don't add ads or charge for the app** |
| Lockman's notice and a link to www.Lockman.org in a conspicuous place | Under every chapter (`BibleNotice`), and the "NASB 1995" tag and address on verses copied or shared |
| Copying out most or all of the Bible must be impractical | Sign-in needed; 150 chapters a person a day, and 150 to listen to |
| Lockman is told the web addresses it appears at | **For you to do**: https://gracecovenant-church.com/webapp/ (use https://www.lockman.org/email-us/) |
| A report, by the end of each February, of how many copies went out the year before | **For you to do**: Administration shows how many people read it |

YouVersion's terms add: keep the App Key secret; keep the text only as long as each answer's
`Cache-Control` says (an hour, when this was written); no open-ended AI chat with the text, and no
training AI on it. The Sermon Workshop gives Claude only the KJV: NASB
verses clipped or dragged into the notes go to it as the reference alone (`withoutNasb`).

**Not offline.** Lockman's agreement allows download to a phone, but YouVersion's guide says not
to download Bibles in bulk or store the text permanently. Ask platform-support@youversion.com, and
keep the answer, before building offline reading. Until then search and offline reading
stay KJV.

Either side can end the license with 30 days' notice. To take the NASB out of the app, set
`nasb1995: false` in `src/church.config.ts`; to stop it at once, empty `YOUVERSION_APP_KEY`.

## Setting it up on the server

The App Key is on the app's page at platform.youversion.com. After updating the server:

```bash
cd /opt/GraceCovenantApp
bash deploy/selfhost/set-secret.sh /opt/supabase-project YOUVERSION_APP_KEY
```

It asks for the key without showing it, saves it in `.env.functions`, and restarts the functions.
Never put the key in the app, the repository or a chat.

## How it works

- The app asks the `bible` function for a chapter. The function checks the person is signed in,
  counts the chapter (`count_nasb_chapter`, which keeps how many, never which), and asks YouVersion
  for Bible 100 with the SDK.
- `verses.ts` makes one line of text per verse: small capitals become capitals ("LORD", and the Old
  Testament quoted in the New), and a space missing from the source after italics is put back.
- YouVersion sees the church's server and the chapter asked for, not who is reading.
- To listen, the app asks the same function with `audio: true` (counted by `count_nasb_audio`) and
  gets a link to the chapter in YouVersion's recording, with the verse times. The device plays that
  link itself, so YouVersion sees its internet address, as any website does. See `AUDIO_BIBLE.md`.
- If a chapter can't be loaded, the reader says why and offers the KJV.
