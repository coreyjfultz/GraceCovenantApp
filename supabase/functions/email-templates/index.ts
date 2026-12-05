// The church's wording for the sign-in emails (self-hosted server). The sign-in service fetches
// each template from here when it sends an email (docker-compose.church.yml →
// GOTRUE_MAILER_TEMPLATES_*), and fills in {{ .Token }}, {{ .ConfirmationURL }} and so on.
//
// The app resets passwords with a 6-digit code typed into the app (Sign in → Forgot your
// password?), so the reset and invitation emails carry the code rather than a link. Links
// would open a browser, not the app. The templates are not secret: anyone may read them.
const CHURCH = Deno.env.get('CHURCH_NAME') ?? 'Grace Covenant Church';

const page = (body: string) => `<div style="font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 16px; line-height: 1.5; color: #1f2328; max-width: 520px">
${body}
<p style="color: #686c76; font-size: 14px; margin-top: 32px">${CHURCH}</p>
</div>`;

const code = `<p style="font-size: 32px; font-weight: 700; letter-spacing: 6px; margin: 24px 0">{{ .Token }}</p>`;

const TEMPLATES: Record<string, string> = {
  confirmation: page(`<h2>Confirm your email address</h2>
<p>Thank you for creating an account in the ${CHURCH} app. Tap the button to confirm that this is your email address:</p>
<p><a href="{{ .ConfirmationURL }}" style="display: inline-block; background: #0071BC; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600">Confirm my email</a></p>
<p>Then go back to the app and sign in. A church administrator will approve your account.</p>
<p style="color: #686c76; font-size: 14px">If you didn't create an account, you can ignore this email.</p>`),

  recovery: page(`<h2>Your code to reset your password</h2>
<p>Enter this code in the ${CHURCH} app, where you asked to reset your password:</p>
${code}
<p>Then choose a new password. The code works once, and only for a short while.</p>
<p style="color: #686c76; font-size: 14px">If you didn't ask to reset your password, you can ignore this email; your password stays as it is.</p>`),

  invite: page(`<h2>You're invited to the ${CHURCH} app</h2>
<p>An account has been made for you with this email address. To choose your password:</p>
<ol>
  <li>Open the ${CHURCH} app (or ask the church office how to get it).</li>
  <li>Tap <b>Sign in</b>, then <b>Forgot your password?</b></li>
  <li>Enter this email address. We'll email you a code to set your password.</li>
</ol>`),
};

const SUBJECTS_NOTE = 'Subjects are set in docker-compose.church.yml (GOTRUE_MAILER_SUBJECTS_*).';

Deno.serve((req) => {
  const name = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';
  const html = TEMPLATES[name];
  if (!html) return new Response(`Templates: ${Object.keys(TEMPLATES).join(', ')}. ${SUBJECTS_NOTE}`, { status: 404 });
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
});
