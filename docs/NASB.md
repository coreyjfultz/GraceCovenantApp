# Adding the NASB 1995

The KJV is public domain and is built into the app, so it works offline. The **NASB 1995 is
copyrighted by The Lockman Foundation**, so it needs permission before it can appear in an
app, even a free church app.

The app is already wired for it. Once licensed, the NASB appears as a translation choice
in the Bible reader and Settings, with the required copyright notice under each chapter.

## Step 1 — Get permission

There are two routes. Ask Lockman which they prefer for a church app.

1. **API.Bible** (https://api.bible): the American Bible Society's Bible API. Lockman is
   an API.Bible partner (https://api.bible/partners/lockman). Create a free account, add an
   "App", and request the **NASB 1995** for it. API.Bible handles the licence request with
   Lockman. Usage terms (verse limits, attribution and the "FUMS" usage reporting) come with it.
2. **Directly from The Lockman Foundation** (https://www.lockman.org, "Permission to
   Quote" → Permission to Quote Request Form). Explain it is a free, members-only app for your
   congregation. Lockman's standing permission covers at most 1,000 verses, never a complete
   book of the Bible, and no more than 50% of the work; a full in-app Bible goes past all of
   these, so it needs their written permission even though the app doesn't store the text.

## Step 2 — Connect it

You need the **API.Bible key** and the **Bible ID** for NASB 1995 (it looks like
`0123456789abcdef-01`; API.Bible shows it on your app's Bibles page).

1. Store the key as a server secret, so it is never inside the app download:
   ```bash
   supabase secrets set API_BIBLE_KEY=your-key-here
   supabase functions deploy bible
   ```
2. Put the Bible ID in `src/church.config.ts`:
   ```ts
   bible: { defaultTranslation: 'nasb1995', nasb1995BibleId: '0123456789abcdef-01' },
   ```
   Setting `defaultTranslation` to `'nasb1995'` makes it the default for new users.

That's it. The Bible tab's translation button switches between KJV and NASB95.

## How it works

- `supabase/functions/bible` fetches a chapter from API.Bible with the secret key. Only
  signed-in members can call it.
- Under each NASB chapter the app shows Lockman's required notice for the 1995 edition, with
  www.Lockman.org as a tappable link (`src/lib/bible/source.ts`). If Lockman's permission letter
  gives different wording, change it there.
- The app keeps chapters in memory while it runs and does not store copies on the device,
  which is what most licences require. Search and offline reading stay KJV-only.
- If your licence requires FUMS usage reporting, the function already returns the
  `fumsToken` from API.Bible. Add the FUMS call in `src/lib/bible/source.ts` as API.Bible's
  documentation describes.
