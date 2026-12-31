# Grace Covenant — Church App

An iPhone, Android and web app for the congregation of Grace Covenant Church, built with
[Expo](https://expo.dev) (React Native) and [Supabase](https://supabase.com).

## What's inside

**Word & worship**
- **Bible**: the King James Version built in and readable offline, with book/chapter navigation,
  search, highlights, bookmarks, copy/share, and e-reader settings (text size, spacing,
  paper/sepia/night). The **NASB 1995** online, by license (see `docs/NASB.md`), and the **ESV** online, from Crossway (see `docs/ESV.md`).
- **Audio Bible**: the whole KJV read aloud by a natural computer voice, and the NASB 1995 by a person, highlighting each verse as
  it is read, carrying on chapter to chapter, with speed and a sleep timer. See `docs/AUDIO_BIBLE.md`.
- **Devotionals and books read aloud**: all the daily devotionals and 24 of the Library's books, with
  the paragraph being read lit up. See `docs/READ_ALOUD.md`.
- **M'Cheyne reading plan**: all 365 days with Family and Secret readings, check-offs, progress
  and catch-up. Each reading opens straight into the Bible.
- **The same on every device**: reading-plan check marks, highlights, bookmarks, the place in the
  Bible and in library books, and personal settings follow the member from phone to computer.
  See `docs/SYNC.md`.
- **Devotionals**: William Jay's *Morning and Evening Exercises* and Spurgeon's *Morning and
  Evening*, complete (every morning and evening of the year).
- **Library**: 65 public-domain classics in a Kindle-style reader that remembers your place:
  Bunyan, Watson, Owen, Baxter, Perkins, Boston, Brooks, Ryle, Jay, Spurgeon (three volumes of sermons, *All of Grace*),
  the 1689 London Baptist Confession, the Westminster Shorter Catechism, Keach's Catechism and
  more. Add any CCEL book with one command.
- **Commentaries**: Matthew Henry and Matthew Poole (whole Bible), Calvin (48 books), Spurgeon's
  *Treasury of David* (Psalms) and Ryle's *Expository Thoughts* (Matthew), verse by verse. Tap any verse → **Study** to see what each says, compare them side by side, and see
  any Jay or Spurgeon devotional written on that verse. See `docs/COMMENTARIES.md`.
- **Study tools**: tap a verse → **Study** for commentary, cross-references (*Treasury of
  Scripture Knowledge*), Strong's Hebrew/Greek word study with a full concordance, and where the
  1689 Confession and catechisms cite it. Scripture references in every book are tappable.
  See `docs/STUDY.md`.
- **Bible study in depth**: study a passage with the Bible and a commentary side by side, guided
  questions (What does this teach me about God? About man? A sin to forsake? What does God
  require of me here?), and clips from the commentaries and the library. Private, and synced.
  See `docs/STUDY.md`.
- **Hymnal**: the Grace Covenant Church Hymnal, 539 hymns and the Scottish Metrical Psalter, with
  organ or piano accompaniment for every tune, where the current line highlights and scrolls as the music
  plays. Practice speeds, and a tap-to-sync tool. See `docs/HYMNAL.md`.
- **Verse of the day**: on the Home screen, by optional daily reminder, and by server push.
- **Notes tab**: sermon, Bible, book and general notes in one place. The pastor posts the sermon
  outline, and members write under each point. Bible notes show beside their verses ("II. His
  Presence — v. 4" notes appear at Psalm 23:4). Notes on a paragraph of a library book or
  devotional take you back to that exact spot. Notes are private, work offline, and sync across
  devices. See `docs/NOTES.md`.

**Church life**
- **Sermons**: audio player (background and lock-screen), video links, notes, series and search.
- **Live streaming**: OBS streams once to the church's own server, which sends it on to YouTube,
  Facebook, Twitch and others at the same time and plays it in the app (a LIVE NOW card on Home)
  and on the website (the Grace Live WordPress plugin) through Cloudflare R2, plus a feed less
  than a second behind for screens inside the building. Admins run it from the app. See
  `docs/LIVE_STREAMING.md`.
- **Events & calendar**: month calendar with weekly services, event details and RSVP with guests and capacity.
- **Serve**: members sign up for needs (once or repeating), see their own serving schedule,
  answer when an admin puts them on, and promise supplies the church needs. Admins get a
  serving-schedule dashboard, and choose one or several reminders for each date. See
  `docs/SERVING.md`. Also **giving** and **resources**.
- **Tasks** (pastor and admins): to-do lists (Church, Sermon, Home, your own) with dates,
  reminders and repeats, and tasks given to members, who check them off. See `docs/TASKS.md`.
- **Finances** (pastor and treasurer): bank and card transactions sorted into a budget by dragging
  or by rules, invoices matched to their payments, online gifts from Stripe, and alerts each person
  chooses. Read-only: it can't move money. See `docs/FINANCES.md`.
- **Prayer requests**: always sent to the pastor. The member chooses whether the church
  prayer list sees it too, optionally anonymously, or keeps it to themselves in their prayer
  closet. "I prayed" counts and answered-prayer reports. The member can edit a request after
  sending it (its words, who sees it, the praise report) or delete it; edits are marked "edited".
- **Prayer closet** (every member): a private prayer list with days for each name, reminders, a
  daily time to pray, a prayer journal and a record of answered prayer. Only the member can read
  it. See `docs/PRAYER_CLOSET.md`.
- **Messages**: one-to-one chat between members, and groups (Men's, Women's, Choir, Deacons…)
  created by admins, open or invite-only. Live updates and push notifications.
- **Report and block**: press and hold a message to report it to the pastor or block the person
  who sent it. See `docs/REPORT_AND_BLOCK.md`.
- **Roles and guests**: custom roles let members do some admin jobs (post sermons, run the
  livestream…) without being admins; guests use the app without being members, and see nothing
  personal of anyone else. See `docs/ROLES.md`.
- **Admin tools**: approve members, assign roles, manage sermons, events, volunteer slots,
  groups and resources. Prayer requests are the pastor's alone: only the pastor has the prayer inbox,
  and admins can neither read nor change requests.
- **Sermon Workshop** (pastors): step-by-step sermon preparation with the library, doctrines
  and Claude beside your notes, and a writing desk to write the sermon out in full beside your
  notes and the Bible, printed on half sheets or full pages, as a Word file, or read from a
  pulpit view. See `docs/SERMON_WORKSHOP.md`.
- **Pastor's Desk** (pastors): a daily prayer list from the congregation (spread across the
  week), incoming prayer requests, reminders to check on people, and a gentle weekly rhythm
  for the sermon, with one morning note. See `docs/PASTORS_DESK.md`.

**Windows**: the same app as a Windows program (installer or portable .exe). See `docs/DESKTOP.md`.
**Android test build**: an .apk to install directly on a phone or tablet. See `docs/ANDROID_APK.md`.

## Try it

```bash
npm install
npm start          # press w for web, or scan the QR code with Expo Go on your phone
```

It starts in **demo mode** with sample church data, so every screen can be tried right away.
In demo mode you can switch between Member, Admin and Pastor under More → your profile.
To go live, follow **[SETUP.md](SETUP.md)**.

## Project layout

```
src/church.config.ts     Church name, service times, giving link — edit me
src/app/                 Screens (Expo Router: one file per screen)
src/components/          Shared UI, the e-reader, audio player
src/lib/                 Bible, plans, devotionals, hymnal, data layer (demo + Supabase)
content/                 Bible text, reading plan, devotionals, library books, hymnal
scripts/                 Content builders and importers
supabase/                Database schema, security rules + tests, server functions
desktop/                 The Windows app (Electron around the web build)
deploy/                  The church server (Supabase, live streaming) and the website's pages and plugin
docs/                    Guides: study tools, commentaries, notes & sermon outlines, the prayer closet, syncing across devices, the Sermon Workshop, the Pastor's Desk, services and the bulletin, live streaming, roles and guests, the Windows app, report and block, adding books, the hymnal, the audio Bible, the NASB, content format
```

## Useful commands

| Command | What it does |
|---|---|
| `npm start` | Run the app in development |
| `npm run content:index` | Rebuild the content registry after adding books, hymns or verses |
| `npm run typecheck` | Check the code for type errors |
| `npm run test:db` | Test the database security rules |
| `npm run build:web` | Build the website version into `dist/` |
| `npm run web:publish` | Build the website version and put it on the church site at [/webapp](https://gracecovenant-church.com/webapp/) (see the notes at the top of `scripts/publish-web.mjs`) |

The church site's [App page](https://gracecovenant-church.com/app/) links to the web version and the Windows download
(the newest GitHub release). Add the Google Play and App Store links there once the listings are public.

## Content sources & licensing

All bundled texts are public domain: the KJV (eBible.org's 1769 text); the M'Cheyne calendar;
Jay from 1800s editions scanned on archive.org; Spurgeon’s *Morning and Evening* from CCEL; library books from CCEL, archive.org,
reformedreader.org and the1689confession.com; commentaries from CrossWire, CCEL and Blue Letter Bible's
transcription of the *Treasury of David*. Each file records its `source`. The sample
hymn texts are public domain, and their demo accompaniment is generated by
`scripts/content/make-demo-hymn-audio.mjs`. The NASB 1995 is © The Lockman Foundation and
is **not** included; it is fetched under licence once configured.
