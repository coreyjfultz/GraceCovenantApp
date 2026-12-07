# Publishing the app: Apple App Store and Google Play

The app is free and the church publishes it under **its own** developer accounts, so the church
owns the listings, the reviews and the signing keys, and no outside company is needed to keep it
running. Plan on a few weeks for first-time account verification; the app itself is ready.

| | Apple App Store | Google Play |
|---|---|---|
| Account | Apple Developer Program, **organization** enrollment | Google Play Console, **organization** account |
| Cost | $99 a year, or **free** with Apple's nonprofit fee waiver | $25 once |
| Needs | D-U-N-S number, the church's legal name, a church website and email, an Apple Account with two-factor sign-in | D-U-N-S number, a Google account, ID verification of the person setting it up |
| Review | Every version is reviewed (usually 1–2 days) | First release reviewed (a few days); updates usually within a day |

## Step 0 — Find out what the church already has

Because the church had an app through another company before, check three things with that
company (or your old invoices and emails) **before creating anything new**:

1. **Whose accounts were the old app published under?** Many church-app companies publish
   every church's app under *their own* developer accounts. If so, the church doesn't actually
   have accounts yet; it has a listing on someone else's account.
2. **If the church does own accounts,** get the sign-in for them (the Apple Account email for
   developer.apple.com, and the Google account for play.google.com/console). Make sure the
   church — not a former staff member or the vendor — is the **Account Holder** / owner, and
   that the sign-in uses a church email address you control.
3. **The old app listing.** The church's Play Console already holds the earlier app,
   *Grace Covenant Church - IN* (`com.subsplashconsulting.s_79PZ3Q`, from the developer the church
   bought it from). A store listing's package name can never change, so this app is published as
   a **new listing** under its own ID, `com.gracecovenantchurch.app` (Android and iPhone), in the
   same account. **Done for Google Play:** the old app was deleted from the Play Console in
   December 2026 (its ID stays retired; nothing else is affected). The steps below are kept for
   the iPhone app and for reference.

## Step 1 — D-U-N-S number (both stores need it)

A D-U-N-S number is a free business ID from Dun & Bradstreet that both Apple and Google use to
confirm the church is a real organization.

1. Check whether the church already has one (the old app company may have used it): Apple's
   lookup at https://developer.apple.com/enroll/duns-lookup/ finds existing numbers.
2. If not, request one free through that same Apple page (or dnb.com). **Never pay** a third-party
   site for this; it's free. It can take up to about 30 days.
3. The church's **legal name and address** must match exactly what's on the D-U-N-S record, or
   both stores will reject the enrollment. Fix the record with Dun & Bradstreet first if needed.

## Step 2 — Apple Developer Program

1. Create (or use) an **Apple Account** with a church email, e.g. `app@gracecovenant-church.com`,
   with two-factor authentication turned on. This person becomes the Account Holder; others can
   be added later.
2. Enroll at https://developer.apple.com/programs/enroll/ as an **Organization**, with the D-U-N-S
   number, the legal entity name and the church website. Apple may phone to verify.
3. **Fee waiver:** as a nonprofit, the church can request a fee waiver during enrollment
   (https://developer.apple.com/support/fee-waiver/). Apple reviews it and may ask for
   documents (e.g. the church's nonprofit status). It applies while all the church's apps are
   free.
4. In **App Store Connect** (appstoreconnect.apple.com) → *Users and Access*, you can add
   whoever builds the app (or me, via an Expo account — see Step 4) with the *App Manager* role.

## Step 3 — Google Play Console

1. Sign in at https://play.google.com/console with a church Google account and choose an
   **Organization** account. Enter the D-U-N-S number and the church's details, and pay $25.
2. Complete identity verification for the person setting it up, and verify the church's
   website and contact email/phone as asked.
3. Organization accounts can publish straight away once verified. (Google requires new
   *personal* accounts to run a closed test with testers for two weeks first; that's one reason
   to use an organization account.)

## Step 4 — Building and submitting the app

**The iPhone app's full steps are in `docs/APP_STORE.md`.** What follows is the general outline.

**Android is built without Expo:** the GitHub workflow makes the Google Play `.aab` with its own
upload key; see `docs/GOOGLE_PLAY.md`. The rest of this step is for the iPhone app (and an
alternative for Android).

The project builds with **Expo Application Services (EAS)**, which builds the iPhone app in the
cloud (no Mac needed) and the Android app, and keeps the signing keys safe.

1. Create a free Expo account at https://expo.dev (church email). The free plan includes a
   limited number of builds a month, which is plenty for occasional releases.
2. In the project: `npx eas-cli@latest login`, then `npx eas-cli@latest init` (adds the project
   ID to `app.json`).
3. Before the first real release, make sure:
   - `app.json` → `version` (e.g. `1.0.0`) and the store build numbers
     (`ios.buildNumber`, `android.versionCode`) are set;
   - `ios.bundleIdentifier` and `android.package` are what you want forever (currently
     `com.gracecovenantchurch.app`, from the church's web address; it can never change after the
     first upload);
   - `.env` has the church server's address and key (`docs/SELF_HOSTING.md` step 9), so the app
     isn't in demo mode;
   - the library files are published (`npm run content:publish`).
4. Build: `npx eas-cli@latest build --platform all`. EAS asks for the Apple sign-in once and
   creates the iOS certificates; for Android it creates an upload key and keeps it.
5. Submit: `npx eas-cli@latest submit --platform ios` and `--platform android` (or upload the
   files by hand in App Store Connect / Play Console).

The Android test builds sent so far are signed with a temporary key. The store version is signed
differently, so anyone with a test build must **uninstall it** and install from Google Play.

## Step 5 — Store listings and reviews

Both stores need, for each app:
- **Name, subtitle/short description, full description**, a support URL (the church website)
  and a **privacy policy URL** (a page on the church website: what the app stores — name, email,
  prayer requests, messages, notes — that it's only for the congregation, and how to ask for
  an account to be deleted).
- **Screenshots** (iPhone 6.7" and 6.5", Android phone; I can make these).
- **Questionnaires:** Apple's *App Privacy* labels and Google's *Data safety* form (contact
  info, user content — messages, prayer requests, notes — linked to the user, not used for
  tracking or ads), content rating (all ages), target audience (adults; not designed for
  children).
- **Account deletion:** both stores require that members can delete their account. The app has
  it: **Profile → Delete my account** (two confirmations). It permanently removes the member's
  sign-in, profile, notes, prayer requests, chat messages and event/volunteer sign-ups; events and
  sermons they posted as an admin stay, without their name. The church's only pastor can't delete
  their account until another member has been made pastor.

  Google Play also asks for a **web link** where people can request deletion without the app. Add
  a short page to the church website (or link to the *Deleting your account* part of the privacy
  page, `docs/PRIVACY_POLICY.md`), e.g. `gracecovenant-church.com/delete-account`, saying:
  *"To delete your Grace Covenant app account, open the app, tap Profile, then Delete my account.
  If you can't use the app, email office@… from the address you signed up with and we'll delete
  it within 7 days."* For such an email request, an admin deletes the account in Supabase Studio
  (*Authentication → Users →* the member *→ Delete user*), which removes the same data.
- **A demo login for the reviewers.** The church features need an approved account, so give
  Apple and Google a test account (e.g. `review@gracecovenant-church.com`) in the review notes,
  already approved in the app. Without it, Apple in particular will reject the app.
- Apple may ask why a church app is "members only": the review notes can explain that the
  Bible, library and sermons are open to anyone, and the community features are for the
  congregation, like a church directory.

## Retiring the old app

Do this **after** the new app is live in the store, so there's never a gap:

1. **Tell current users.** In the old app's *Main store listing*, change the short description
   to something like *"This app has moved. Search for Grace Covenant Church to install the new
   app."* and say the same at the top of the full description. Editing the listing text needs no
   new build. Announce it in church and in the bulletin too.
2. **A few weeks later, unpublish it:** old app → *Test and release → Setup → Advanced settings →
   App availability → Unpublish*. People who already have it keep it on their phone, but it
   disappears from the store. Google doesn't let a published app be deleted; it stays in the
   console as unpublished, which is harmless.
3. **iPhone:** if the old app is also in the church's Apple account, open it in App Store Connect →
   *Pricing and Availability* → *Remove from sale* once the new one is live. Apple reserves app
   names, so if the new app's name is refused as taken, choose the name before removing the old
   app, or use a slightly different one.
4. In *Users and permissions* (Play Console) and *Users and Access* (App Store Connect), remove
   the old developer's access.

## Costs, all in

| | Yearly |
|---|---|
| Apple Developer Program | $0 with the nonprofit waiver, otherwise $99 |
| Google Play | $0 (the $25 is once) |
| Expo (EAS) builds | $0 on the free plan |
| App server | $0 on the church computer (`docs/SELF_HOSTING.md`) |
| Book downloads | included in the church's existing Hostinger plan |
