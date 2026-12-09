# Push notifications

The phone notifications the app sends through the church server:

| When | Who gets it | Tapping it opens |
|---|---|---|
| Someone new makes an account | every pastor and admin | Admin → Members, to approve them |
| A member is approved | that member | Connect |
| A prayer request is shared | pastors | the prayer inbox |
| A message is sent | the others in the conversation (not anyone who has blocked the sender) | the conversation |
| A member reports a message | every pastor and admin (not the person it's about) | Reported Messages |
| An admin puts someone on the serving schedule | that person | My serving |
| Every morning | everyone who allows notifications | the verse of the day |

Without push, the app still shows new members and reported messages: a badge on the **More** tab
and a row at the top of More (**"new member waiting for approval"**, **"reported message"**), for
pastors and admins.

Push goes through Expo's free push service (to Google's on Android and Apple's on iPhone), so it
needs three things set up once.

## 1. An Expo account and project

1. Sign up free at https://expo.dev with a church email.
2. **Projects → Create a project**, name `grace-covenant-app`. Send Claude the **project ID** and
   the account's **username** (not secret). Claude adds them to `app.json`.

(The iPhone app uses the same account and project; see `docs/APP_STORE.md`.)

## 2. Firebase, for Android (free)

Android phones receive notifications through Google's Firebase.

1. Go to https://console.firebase.google.com with the church's Google account → **Create a
   project**, name `Grace Covenant App`. Google Analytics: **off**. **Create project**.
2. On the project's page, click the **Android** icon (**Add app**):
   - Android package name: `com.gracecovenantchurch.app`
   - App nickname: `Grace Covenant`
   - **Register app**, then **Download google-services.json**. Skip the remaining steps
     (**Next**, **Next**, **Continue to console**).
3. Give `google-services.json` to Claude (it identifies the app; it isn't a secret). Claude adds
   it to the project.
4. **The key that lets Expo send:** ⚙ **Project settings → Service accounts → Generate new
   private key → Generate key**. A `.json` file downloads. **This one is secret**: don't send it
   in a chat or put it in the repository. Instead, at expo.dev → the project →
   **Credentials → Android → com.gracecovenantchurch.app → FCM V1 service account key → Add a
   service account key**, upload it. Then delete the downloaded file.

## 3. The server

`cd /opt/GraceCovenantApp && sudo git pull && bash deploy/selfhost/install-app.sh /opt/supabase-project`

That installs the notifications above (they're sent once the app has a project ID).

## Then

Claude builds a new version. After installing it, each person signs in and allows notifications
when asked (or later in the phone's Settings → Apps → Grace Covenant → Notifications).

**Check:** make a test account on another phone (or have someone sign up). Every pastor and admin
should get "New member waiting for approval" within a few seconds.
