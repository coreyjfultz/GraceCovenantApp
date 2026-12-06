// The church's wording for the sign-in emails (self-hosted server). The sign-in service fetches
// each template from here when it sends an email (docker-compose.church.yml →
// GOTRUE_MAILER_TEMPLATES_*, with the subjects beside them) and fills in the code, link and name.
//
// The app resets passwords with a 6-digit code typed into the app (Sign in → Forgot your
// password?), so the reset and invitation emails carry the code rather than a link. Links
// would open a browser, not the app. The templates are not secret: anyone may read them.
import { emailTemplates } from './templates.ts';

const TEMPLATES = emailTemplates({
  name: Deno.env.get('CHURCH_NAME') ?? 'Grace Covenant Church',
  tagline: Deno.env.get('CHURCH_TAGLINE') ?? 'To the praise of His glorious grace',
  website: Deno.env.get('CHURCH_WEBSITE') ?? 'https://gracecovenant-church.com',
  address: Deno.env.get('CHURCH_ADDRESS') ?? '520 King St, Pershing, IN 47370',
  phone: Deno.env.get('CHURCH_PHONE') ?? '(765) 334-4407',
});

Deno.serve((req) => {
  const name = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';
  const html = TEMPLATES[name];
  if (!html) return new Response(`Email templates: ${Object.keys(TEMPLATES).join(', ')}`, { status: 404 });
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
});
