# Android .apk (for testing on a phone or tablet)

An `.apk` installs the Android app straight from a file, without the Play Store or an Expo
account. Use it to try the app on your own devices before it is in the store.

## Get it

1. On GitHub: **Actions → Android app → Run workflow**.
   - **demo**: no server and no sign-in. Everything you write stays on that device. It
     installs as a separate app, "Grace Covenant (Demo)", beside the real one.
   - **full_library**: every library book, commentary and Sermon Workshop index is built in,
     so nothing has to be downloaded (about 250 MB instead of 85 MB). Normally they come from
     the church website the first time they're opened.
   - Tick both for a version that works completely offline.
2. When the run finishes (about 15–20 minutes), download **grace-covenant-android** under
   **Artifacts**, and unzip it to get `Grace-Covenant-x.y.z.apk`.

The server address and key come from `.env.production`, as for the other apps. The build log
prints the server it was built with.

## Install it

1. Copy the `.apk` to the tablet, or download it there, and open it from **Files** or
   **Downloads**.
2. Android asks to allow installing apps from that source (the browser or Files). Allow it
   once.
3. To update, install a newer `.apk` over it. Your data is kept.

The `.apk` is signed with a test key. When the app goes to the Play Store, uninstall this
version first, because Android won't update an app signed with a different key. The Play
version is built by the same workflow with **store** ticked: see `docs/GOOGLE_PLAY.md`.

## What works without the rest of the setup

- **Library books, commentaries and the study indexes** (Sermons on it, In the library,
  Doctrines) are downloaded from the church website. They appear once the library is published
  (`npm run content:publish`). Built in: the Bible, confessions, catechisms, devotionals and a
  few books.
- **Claude** works once the API key is on the server.
- **Push notifications** (new members, prayer requests, messages) need setting up once: `docs/PUSH_NOTIFICATIONS.md`.
  The Pastor's Desk morning note and reminders work without it, because they're scheduled
  on the device.
