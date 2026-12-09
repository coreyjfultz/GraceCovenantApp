# Sign in with Google, Microsoft (and Apple)

Members can sign in with their Google or Microsoft account instead of a password: **Sign in →
Continue with Google / Continue with Microsoft**. A browser window opens, they confirm, and the app
signs them in. New accounts made this way wait for approval like any other, with their name and
email taken from that account. Someone who already has an account with the same email address
signs in to that same account.

The buttons appear on their own for each provider the server has turned on. The app asks the
server (`/auth/v1/settings`) which ones are on, so nothing needs rebuilding after this. In the
Windows app (0.6.14 and later) the sign-in happens in the default browser, which then asks to open
Grace Covenant and hands the sign-in back through the same `gracecovenant://auth-callback` address
as the phone apps. Google refuses sign-in inside an app's own window, so it has to be the browser.

Each provider needs the app registered with it once. You get two values: an ID and a secret. They
go in the server's `/opt/supabase-project/.env`, **never in the app, the repository or a chat**.

Everywhere below, the server's address is `https://app.gracecovenant-church.com`, so the
**redirect URI** is:

```
https://app.gracecovenant-church.com/auth/v1/callback
```

## Google (free)

1. Go to **console.cloud.google.com** and sign in with the Google account that should own this
   (the church's, ideally). At the top, **Select a project → New project**, name it
   `Grace Covenant App`, **Create**, and select it.
2. **Menu → APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform**).
   **Get started**:
   - App name: `Grace Covenant Church`. User support email: the church's.
   - Audience: **External**.
   - Contact information: the church's email. Agree, **Create**.
3. **Branding**: under *Authorized domains* add `gracecovenant-church.com`; home page
   `https://gracecovenant-church.com`. Don't upload a logo; that makes Google review the app,
   which takes weeks. Save.
4. **Audience → Publish app → Confirm**, so anyone can sign in, not only test users. (The app
   asks only for name and email, which needs no review.)
5. **Clients → Create client**:
   - Application type: **Web application**. Name: `Church server`.
   - *Authorized redirect URIs* → **Add URI**: the redirect URI above.
   - **Create**. Copy the **Client ID** and the **Client secret**.

## Microsoft (free)

This lets Outlook.com, Hotmail and Live accounts, and work or school accounts, sign in.

1. Go to **portal.azure.com** (or **entra.microsoft.com**) and sign in. If the church has
   Microsoft 365, use its administrator account. With a personal Microsoft account, Microsoft
   may ask you to create a free Azure account first; it asks for a card to confirm who you are,
   but registering an app costs nothing.
2. **Microsoft Entra ID → App registrations → New registration**:
   - Name: `Grace Covenant Church app`.
   - Supported account types: **Accounts in any organizational directory and personal Microsoft
     accounts**.
   - Redirect URI: **Web**, and the redirect URI above.
   - **Register**. Copy the **Application (client) ID** from the overview page.
3. **Certificates & secrets → Client secrets → New client secret**: description `Church server`,
   expires **24 months**. **Add**, then copy the **Value** right away (not the Secret ID; the value
   is shown only once). Put a reminder in the calendar to make a new one before it expires.
4. **Token configuration → Add optional claim → ID** and tick **email** and **xms_edov**
   (Microsoft's "email is verified"). **Add**; if it asks, tick *Turn on the Microsoft Graph
   email permission*. Without these, Microsoft accounts can't be matched to an existing account
   with the same email.

## Turn them on, on the server

```bash
sudo nano /opt/supabase-project/.env
```

Add at the end (only the providers you set up), with your values:

```ini
GOOGLE_ENABLED=true
GOOGLE_CLIENT_ID=…the Client ID…
GOOGLE_SECRET=…the Client secret…
AZURE_ENABLED=true
AZURE_CLIENT_ID=…the Application (client) ID…
AZURE_SECRET=…the secret's Value…
```

and find `ADDITIONAL_REDIRECT_URLS=` and make it:

```ini
ADDITIONAL_REDIRECT_URLS=gracecovenant://auth-callback,https://gracecovenant-church.com/webapp/auth-callback
```

(If it already has something, add these to the end, separated by commas. The second one is the
browser version of the app on the church website.) That's where a sign-in is allowed to come back
to: the app.

Then bring the server's settings up to date and restart sign-in:

```bash
cd /opt/GraceCovenantApp && sudo git pull && bash deploy/selfhost/install-app.sh /opt/supabase-project
```

**Check:** in the app (0.5.8 or later), **Sign in** shows **Continue with Google** and **Continue
with Microsoft**. Try each with your own account; it should come back to the app signed in (a new
account shows "awaiting approval" until approved under **Admin → Members**).

If the browser shows an error instead:

| Message | Fix |
|---|---|
| `redirect_uri_mismatch` (Google) or `AADSTS50011` (Microsoft) | The redirect URI in Google/Microsoft must be exactly the one above |
| Lands on the church website instead of the app | `ADDITIONAL_REDIRECT_URLS` is missing `gracecovenant://auth-callback`, or the server wasn't restarted |
| "Error getting user email from external provider" (Microsoft) | Step 4 of Microsoft: the **email** optional claim |
| "Unsupported provider: provider is not enabled" | `GOOGLE_ENABLED` / `AZURE_ENABLED` not `true`, or `install-app.sh` not run since |

## Apple (iPhone and iPad)

Apple requires Sign in with Apple in an iPhone app that offers Google or Microsoft (App Store
guideline 4.8), so on iPhones and iPads the Google and Microsoft buttons appear only once Apple is
turned on too. It uses the sign-in built into iOS, so it needs no secret: set it up with the App
Store, `docs/APP_STORE.md` step 6. Android and Windows don't show it.
