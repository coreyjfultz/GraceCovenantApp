# Setting up the Grace Covenant app

The app runs in **demo mode** out of the box: the Bible, library, devotionals, reading plan,
hymnal and daily verse are fully working, and the community features (messages, prayer
requests, events…) use sample data saved on the device. This guide takes it live.

You will need a computer with [Node.js 20+](https://nodejs.org) installed.

```bash
npm install
npm start            # then press w for the web, or scan the QR code with the Expo Go app
```

---

## 1. Church details (5 minutes)

Edit **`src/church.config.ts`**: name, address, service times, giving link and Bible settings.
Change the colours in `src/lib/theme.ts` if you like. App name and store IDs are in `app.json`
(`name`, `ios.bundleIdentifier`, `android.package`).

## 2. Supabase: accounts, chat, prayer, events (20 minutes)

[Supabase](https://supabase.com) is the backend: sign-in, database, live chat, file storage
and scheduled jobs. The free plan is enough for most churches.

**Hosting it at the church instead:** Supabase is open source, so it can also run on a
virtual machine at the church. See `docs/SELF_HOSTING.md`, which replaces steps 1–2 below and
the server half of step 4.

1. Create a project at https://supabase.com/dashboard.
2. Install the CLI and link it:
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT-REF
   npx supabase db push          # creates all tables and security rules (runs every file in supabase/migrations)
   ```
   (Or paste `supabase/migrations/20261130000000_init.sql` into the Dashboard's SQL Editor.)
3. Put the **Project URL** and the **publishable (anon) key** from Dashboard → Project
   Settings → API into `.env.production`. Every production build (phone apps, website,
   Windows app) uses it.
4. To try it while developing, put the same values in `.env` and restart `npm start`. The
   demo banner disappears.
5. **Create the pastor's account first.** The very first account to sign up becomes the
   pastor, approved automatically. Everyone after that signs up as a member and waits for
   an admin to approve them (More → Admin dashboard → Members). This keeps the directory,
   chat and prayer list private to your congregation.

**Email confirmation:** Supabase sends a confirmation email on sign-up. Customize it under
Authentication → Email Templates, or turn it off under Authentication → Providers → Email.

**Roles**

| Role | Can do |
|---|---|
| Member | Read everything, message, join open groups, sign up, volunteer, share prayer requests |
| Admin | Plus: add sermons/events/volunteer slots/resources, create groups, approve members |
| Pastor | Plus: receives and reads **every** prayer request, including private ones |

The security rules are tested: `npm run test:db`.

## 3. Sermons

**From the church website (how Grace Covenant is set up).** `church.config.ts →
sermonsWebsite.url` points at the church's WordPress site. The app reads its **Sermons**
section live: the title and passage (from a title like "The Seal – Ephesians 1:13-14"), the
speaker, the series, the MP3 attached to the sermon in the media library, and the YouTube video
embedded on the sermon's page. Post a sermon on the website and it appears in the app; members
can stream it, or download it to the phone to listen offline (Sermons → Downloaded lists them).
The pastor adds the outline, summary and notes in the app: open the sermon → **Add outline**.

**Sermons kept only in the app.** Leave `sermonsWebsite.url` empty, and admins add sermons in
the app (Sermons → Add sermon), including the **outline** members take
notes on (format in `docs/NOTES.md`). For audio, upload the MP3 to the
**sermons** storage bucket (Dashboard → Storage → sermons → Upload), click the file →
"Get URL", and paste it into the sermon's audio link. YouTube links work for video.

## 4. Push notifications (prayer requests → pastor, new messages, daily verse)

1. Create an Expo account and run `npx eas-cli@latest init` (adds your project ID to app.json). For the church's self-hosted server and Android, follow `docs/PUSH_NOTIFICATIONS.md` instead.
2. Deploy the functions and set their secrets:
   ```bash
   npx supabase functions deploy notify
   npx supabase functions deploy daily-verse
   npx supabase secrets set WEBHOOK_SECRET=pick-a-long-random-string CRON_SECRET=another-random-string CHURCH_TIMEZONE=America/New_York
   ```
3. **Prayer and message alerts.** In Dashboard → Database → Webhooks, create two webhooks,
   both "Supabase Edge Function → notify", on **INSERT**: one on `prayer_requests`, one on
   `messages`. Add the HTTP header `x-webhook-secret` with your WEBHOOK_SECRET.
4. **Daily verse at 6:30 AM.** In the SQL Editor (enable the `pg_cron` and `pg_net`
   extensions first under Database → Extensions):
   ```sql
   select cron.schedule('daily-verse', '30 10 * * *',  -- 10:30 UTC = 6:30 AM Eastern (adjust)
     $$ select net.http_post(
          url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/daily-verse',
          headers := '{"x-cron-secret": "YOUR-CRON-SECRET"}'::jsonb) $$);
   ```
   Members can also turn on a reminder at a time they choose (More → Settings). That one
   is scheduled on the phone itself and needs no server.

Everyone sees the same verse each day. The list of 366 verses is in
`content/daily-verses.txt`; edit it and run `npm run content:index`. To pick a special verse
for a particular day, add a row to the `daily_verses` table.

## 5. Giving

Set up online giving with a provider (Tithe.ly, Planning Center Giving, Pushpay, Stripe…)
and put its link in `church.config.ts → giving.url`. App Store rules require donations to be
completed in the web browser, which is what the app does.

## 6. Content: books, hymns, the NASB

- **Library books:** `docs/ADDING_BOOKS.md`, one command per CCEL book.
- **Hymnal and accompaniment:** `docs/HYMNAL.md`.
- **NASB 1995:** `docs/NASB.md`, licensed from The Lockman Foundation through YouVersion.
- **Format reference:** `docs/CONTENT_FORMAT.md`.

Always run `npm run content:index` after changing anything in `content/`.

## 7. Publishing

**iPhone & Android** (needs an Apple Developer account, $99/yr, and a Google Play account, $25 once):
```bash
npx eas-cli@latest build --platform all
npx eas-cli@latest submit --platform ios      # and android
```
Later text/content updates can be pushed instantly with `npx eas-cli@latest update`.

**Website version** (the same app in a browser):
```bash
npm run build:web       # outputs the dist/ folder
```
Upload `dist/` to any static host (Netlify, Vercel, Cloudflare Pages, or your web host),
configured to serve `index.html` for unknown paths.
