# The Windows app

The app also runs as a Windows program. It is the same app as the web version, in its own
window with a Start-menu and desktop shortcut. It suits the Sermon Workshop best: on a wide
window your notes and the study tools sit side by side.

There are two files:

- **`Grace-Covenant-Setup-x.y.z.exe`**, an installer. It asks where to install, adds
  shortcuts and can be uninstalled from Windows Settings. It installs for the current
  user, so it doesn't need administrator rights.
- **`Grace-Covenant-x.y.z-portable.exe`**, which runs without installing (from a USB
  stick, for example).

## Before you build: the server

Like the phone apps, the Windows app has the server's address built in. It comes from
`.env.production` in the repository, which holds the server's address and its publishable
key. Both are public by design. If the server moves, change that file and build again.

To build a demo version with no server, add `--demo`.

## Building it on GitHub (easiest)

GitHub builds it on a Windows computer of its own:

1. Open **Actions → Windows app → Run workflow** on `main`. Leave "Build a demo version"
   unticked.
2. After about 10 minutes, open the finished run and download **grace-covenant-windows**
   under Artifacts. It is a zip containing the two `.exe` files.

To publish a version, push a tag:

```sh
git tag v0.5.0 && git push origin v0.5.0
```

GitHub builds the app and attaches the files to a release on the repository's Releases page.

## Building it on a Windows PC

You need Node.js 22 or later.

```sh
npm install
npm run build:desktop
```

The files are written to `desktop/release/`.

On Linux or macOS the installer step needs Wine. Without Wine, the build makes a zip of the
app folder instead; unzip it and run `Grace Covenant.exe`.

To try the app without packaging it, run `npm run build:desktop -- --demo` once, then
`npm start --prefix desktop`.

## Before you hand it out

- **Version.** The version comes from `app.json` (`expo.version`). Raise it for each release.
- **Library books.** Books are downloaded from the church website, as in the phone apps,
  so publish them first (`npm run content:publish`).
- **Windows warning.** The `.exe` isn't code-signed, so the first time someone runs it,
  Windows SmartScreen may say "Windows protected your PC". They can choose **More info → Run
  anyway**. Signing it needs a code-signing certificate (about $100–300 a year); electron-builder
  uses one if `CSC_LINK` and `CSC_KEY_PASSWORD` are set.
- **Updates.** The app doesn't update itself. Send people the new installer; installing it
  over the old version keeps their data.

## How it works

`desktop/main.cjs` opens the web build (`npm run build:web`) in an Electron window:

- The pages are served from `app://grace/`, so the app's screens, saved data and sign-in work
  as they do on the web.
- Links to other sites open in the default browser.
- **Print** in the Workshop opens Windows' print dialog.
- Right-clicking text offers spelling suggestions and copy and paste.
- **Notifications** (the Pastor's Desk) are Windows notifications. With **Keep running in the
  background** on, closing the window leaves the app in the tray and it starts hidden when
  the user signs in to Windows (`desktop/preload.cjs` is the only bridge between the pages and
  Windows). Windows shows notifications only for installed apps, so use the installer for this.
- **Sign in with Google or Microsoft** opens the default browser. When it's done, the browser
  asks to open Grace Covenant (tick "Always allow" to skip that next time), and the app finishes
  signing in. The app registers the `gracecovenant://` link with Windows each time it starts.
- Saved data (notes, preparations, downloaded books) is kept in the user's
  `%APPDATA%\Grace Covenant` folder.
