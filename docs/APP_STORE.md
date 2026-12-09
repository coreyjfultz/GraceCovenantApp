# The iPhone app: Apple App Store

The iPhone and iPad app is the same app as on Android, built in the cloud by Expo's build service
(EAS), so no Mac is needed. The church publishes it under its own Apple developer account.

| Step | Who | Takes |
|---|---|---|
| 1. Apple Developer Program | the church | a few days to two weeks (Apple verifies the church) |
| 2. Expo account | the church | 10 minutes |
| 3. Connect the project | Claude | minutes |
| 4. First build, from a computer | the church, once | about an hour, mostly waiting |
| 5. App Store listing | together | an afternoon |
| 6. Sign in with Apple on the server | the church | 15 minutes |
| 7. TestFlight, then review | | review is usually 1–2 days |

## 1. Apple Developer Program (organization)

1. **An Apple Account for the church.** Use a church email you control, for example
   `app@gracecovenant-church.com`, with **two-factor authentication** on (it needs a phone number or
   an iPhone to receive codes). Whoever signs up becomes the *Account Holder* and must be able to
   agree to legal terms for the church.
2. **Enroll as an Organization** at https://developer.apple.com/programs/enroll/ (or in the Apple
   Developer app on an iPhone). You'll need:
   - the church's **D-U-N-S number** (the same one used for Google Play);
   - the church's **legal name and address exactly as on the D-U-N-S record**;
   - the church website, `gracecovenant-church.com`, and a work email at that domain.

   Apple may phone to confirm you can act for the church.
3. **The fee.** It's $99 a year. Apple waives it for legal nonprofits that publish only free
   apps: https://developer.apple.com/support/fee-waiver/. The request asks for the church's
   **EIN**, the D-U-N-S number and the Apple Account. Churches are nonprofits, but Apple decides
   case by case and may ask for proof. If it's refused, pay the $99 and carry on.

When Apple approves, you can sign in at **appstoreconnect.apple.com**.

## 2. Expo account

1. Sign up at https://expo.dev with a church email (free plan; it includes enough builds a month).
2. **Projects → Create a project**, name `grace-covenant-app`. Copy its **project ID** (a long code
   like `1a2b3c4d-…`) and the account's **username**, and send both to Claude. They aren't secret.
3. **Account settings → Access tokens → Create token**, name `GitHub`. Copy it, then in GitHub:
   repository **Settings → Secrets and variables → Actions → New repository secret**, name
   `EXPO_TOKEN`, paste, **Add secret**. (This one *is* secret: don't send it in a chat.)

## 3. Connect the project (Claude)

Claude adds the project ID and owner to `app.json`. Push notifications use the same project.

## 4. The first build, from a computer (once)

The first build has to ask Apple, with your sign-in, to make the church's signing certificate.
After that, Expo keeps it and every later build runs from GitHub.

On the Windows computer, in a terminal (PowerShell) in the app's folder:

```powershell
git pull
npm ci
npx eas-cli@latest login                      # the Expo account
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Answer its questions:
- **Log in to your Apple account?** Yes: the church's Apple Account, then the two-factor code.
- **Generate a new Apple Distribution Certificate / Provisioning Profile?** Yes to each.
- **Push notifications key?** Yes.
- When the build is done it submits it. **Generate a new App Store Connect API Key?** Yes. If it
  says the app doesn't exist in App Store Connect yet, let it **create** it (name
  `Grace Covenant Church`, bundle ID `com.gracecovenantchurch.app`, SKU `gracecovenant`).

The build takes about 20 minutes on Expo; Apple then processes it for 10–30 minutes and emails
you when it's in **TestFlight**.

**Every later version:** GitHub → **Actions → iPhone app → Run workflow**. It builds and sends it
to TestFlight the same way.

## 5. The App Store listing

In App Store Connect → **Apps → Grace Covenant Church**:

- **App Information:** name, subtitle (30 characters), category **Lifestyle** (secondary
  **Reference** or **Education**), content rights (no third-party content you don't have rights to).
- **Pricing and Availability:** Free; the countries (United States, or all).
- **App Privacy:** the same answers as Google's Data safety form (`docs/GOOGLE_PLAY.md`): contact
  info (name, email), user content (prayer requests, messages, notes), all **linked to the user**,
  **not used for tracking**, used for *App Functionality*. Privacy policy URL:
  `https://gracecovenant-church.com/privacy/`.
- **Age rating:** answer **None** to everything except *unrestricted web access* (No) and
  *user-generated content*: Yes (members' messages and prayer requests), with moderation (admins approve accounts,
  members can report messages and block people, admins remove reported messages; the pastor moderates prayer
  requests). See `docs/REPORT_AND_BLOCK.md`.
- **The version page:** screenshots (Claude makes them: iPhone 6.9" 1320×2868, and iPad 13"
  2064×2752 because the app runs on iPad), promotional text, description and keywords
  (Claude will put them in `store/app-store/listing.md`), support URL `https://gracecovenant-church.com`, the build from
  TestFlight, and **App Review Information** with the reviewer account (the same one as for
  Google; type its password only into this form) and this note:

  > The Bible, library, hymnal and sermons are open to anyone without an account. Messages, the
  > member directory, prayer requests and sign-ups are for members of Grace Covenant Church, whose
  > accounts are approved by the church; the review account above is already approved.
  > Members' messages (Connect → a chat) can be reported to the pastor and administrators, and
  > the sender blocked, by pressing and holding a message; the "⋯" button in a private chat also
  > blocks. Reports reach the pastor and administrators at once, and the terms of use
  > (https://gracecovenant-church.com/terms/) commit the church to act on them within 24 hours.

## 6. Sign in with Apple, on the server

Apple requires it in an iPhone app that offers Google or Microsoft sign-in. Until it's on, the
iPhone app shows only email and password (the Android app is unaffected).

1. developer.apple.com → **Certificates, Identifiers & Profiles → Identifiers** →
   `com.gracecovenantchurch.app`: check that **Sign in with Apple** is ticked (the first build
   ticks it).
2. On the server, `sudo nano /opt/supabase-project/.env`, and add:

   ```ini
   APPLE_ENABLED=true
   APPLE_CLIENT_ID=com.gracecovenantchurch.app
   ```

3. `cd /opt/GraceCovenantApp && sudo git pull && bash deploy/selfhost/install-app.sh /opt/supabase-project`

**Check:** on an iPhone with the TestFlight app, **Sign in** shows the black **Continue with
Apple** button above Google and Microsoft.

## 7. TestFlight, then review

- **TestFlight:** App Store Connect → **TestFlight → Internal Testing → +** to make a group, add
  people (they must be added under *Users and Access* first), or use **External Testing** with a
  public link for up to 10,000 testers (the first external build gets a short review). Testers
  install Apple's **TestFlight** app and open the invitation.
- **Review:** on the version page, choose the build, **Add for Review → Submit**. Apple usually
  answers in a day or two. If they ask something, answer in App Store Connect (Resolution Center)
  and tell Claude.
