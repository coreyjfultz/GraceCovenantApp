# Google Play: building and releasing the Android app

The Play version is built by the same GitHub workflow as the test `.apk`, with **store** ticked.
It makes an `.aab` (the format Google requires) signed with the church's **upload key**. With
*Play App Signing*, Google keeps the key that signs the app on phones; the upload key only proves
an upload comes from the church. If it is ever lost or leaked, the account owner asks Google to
reset it (Play Console → *Test and release → App integrity*), so nothing is lost for good.

The Play version doesn't build the whole library in (Google's limit is 200 MB): books,
commentaries and study indexes are downloaded from `gracecovenant-church.com/app-content` the
first time they're opened (`npm run content:publish` puts them there).

## Once: the upload key in GitHub

The key is a file `upload-key.p12` (alias `upload`) and its password.

1. **Keep a copy** of the file and the password somewhere safe and private (a password manager,
   the church's encrypted backup), never in the repository: it is public.
2. In GitHub: the repository → **Settings → Secrets and variables → Actions → New repository
   secret**, twice:
   - `ANDROID_UPLOAD_KEYSTORE`: the key file as base64 (one long line of text);
   - `ANDROID_UPLOAD_PASSWORD`: its password.

   (To turn the file into base64: `base64 -w0 upload-key.p12` on Linux, or in PowerShell
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload-key.p12"))`.)

## Each release

1. Raise the version in `app.json`: `version` (what people see, e.g. `1.0.1`) and
   `android.versionCode` (a whole number that must go up by at least 1 every upload; Google
   refuses a number it has seen).
2. GitHub → **Actions → Android app → Run workflow**, tick **store** only. In about 20 minutes,
   download **grace-covenant-android-play** under *Artifacts* and unzip it:
   `Grace-Covenant-<version>-play-<versionCode>.aab`.
3. Play Console → the app → **Test and release**, pick the track (*Internal testing* for a first
   try with a few people, *Production* for everyone) → **Create new release** → upload the
   `.aab` → release notes → **Next → Save and publish** (or *Send for review*).

## First release: the Play Console checklist

Play Console → the app → **Dashboard** lists what's needed under *Set up your app*. The answers:

| Item | Answer |
|---|---|
| Privacy policy | `https://gracecovenant-church.com/privacy/` |
| App access | *All or some functionality is restricted*: give a reviewer account (an approved member, e.g. `review@gracecovenant-church.com`, with its password) and say: "The Bible, library and sermons are open to all; prayer requests, chat, events and the directory are for approved church members, so sign in with this account." |
| Ads | No ads |
| Content rating | Questionnaire: category *Reference, News, or Educational* (or *Social* if asked about user content: members can post messages and prayer requests, moderated by church admins); no violence etc. Result: Everyone / all ages. |
| Target audience | 18 and over (the app is for the congregation; not designed for children) |
| News app | No |
| Data safety | Collected: **name, email, phone (optional)**, **photos (optional, profile picture and pictures of handwritten notes)**, **messages and other user content** (prayer requests, chat, notes, studies, the private prayer closet), **app activity** (event and serving sign-ups, supply pledges), **device ID** (for notifications). All *linked to the user*, *not shared* with third parties, *not used for ads or tracking*, encrypted in transit, and **users can request deletion** (in the app and at the privacy page). |
| Account deletion | In the app: Profile → Delete my account. Web link: `https://gracecovenant-church.com/privacy/` (its *Deleting your account* section). |
| Government app / financial features / health | No |
| Store listing | Text and images ready in `store/google-play/` (`listing.md`, the 512×512 icon, the 1024×500 feature graphic and eight phone screenshots). |

A new **personal** developer account has to run a *closed test* with at least 12 testers for 14
days before it can publish to Production; an **organization** account doesn't.
