// The church's sign-in emails. The sign-in service fills in the {{ … }} parts when it sends one:
// {{ .Token }} the 6-digit code, {{ .ConfirmationURL }} the confirmation link, {{ .Email }} the
// address, and {{ .Data.full_name }} the name given at sign-up (missing for invitations).
//
// Written for email programs, not browsers: tables and inline styles only, no images (many
// programs hide them), and nothing that needs scripts.

export type Church = { name: string; tagline: string; website: string; address?: string; phone?: string };

const BLUE = '#0071BC';
const INK = '#1f2328';
const MUTED = '#5f6570';
const PAPER = '#f6f3ee';
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

const p = (html: string, extra = '') => `<p style="margin: 0 0 16px; font-family: ${FONT}; font-size: 16px; line-height: 1.6; color: ${INK};${extra}">${html}</p>`;
const small = (html: string) => `<p style="margin: 24px 0 0; font-family: ${FONT}; font-size: 14px; line-height: 1.55; color: ${MUTED};">${html}</p>`;
const greeting = (fallback: string) => p(`{{ with .Data.full_name }}Dear {{ . }},{{ else }}${fallback}{{ end }}`);

function button(label: string, href: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 8px 0 24px;"><tr>
<td style="border-radius: 8px; background: ${BLUE};"><a href="${href}" style="display: inline-block; padding: 14px 28px; font-family: ${FONT}; font-size: 16px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 8px;">${label}</a></td>
</tr></table>`;
}

const codeBox = `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 8px 0 24px;"><tr>
<td style="background: ${PAPER}; border: 1px solid #e4ddd0; border-radius: 10px; padding: 16px 28px; font-family: ${FONT}; font-size: 34px; font-weight: 700; letter-spacing: 8px; color: ${INK};">{{ .Token }}</td>
</tr></table>`;

function steps(items: string[]) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 4px 0 20px; background: ${PAPER}; border-radius: 10px;">
${items
  .map(
    (t, i) => `<tr>
<td valign="top" style="padding: ${i ? 4 : 16}px 0 ${i === items.length - 1 ? 16 : 4}px 18px; width: 28px; font-family: ${FONT}; font-size: 16px; font-weight: 700; color: ${BLUE};">${i + 1}.</td>
<td valign="top" style="padding: ${i ? 4 : 16}px 18px ${i === items.length - 1 ? 16 : 4}px 0; font-family: ${FONT}; font-size: 16px; line-height: 1.55; color: ${INK};">${t}</td>
</tr>`,
  )
  .join('\n')}
</table>`;
}

const signOff = (line: string, church: Church) =>
  `<p style="margin: 28px 0 0; font-family: ${FONT}; font-size: 16px; line-height: 1.6; color: ${INK};">${line}<br><span style="font-family: ${SERIF}; font-size: 17px;">${church.name}</span></p>`;

/** The frame every email shares: a quiet page, the church's name in blue, a white card, a footer. */
function frame(church: Church, preview: string, body: string, why: string) {
  const site = church.website.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${church.name}</title></head>
<body style="margin: 0; padding: 0; background: ${PAPER};">
<div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${preview}</div>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: ${PAPER};"><tr><td align="center" style="padding: 32px 16px;">
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 560px;">
<tr><td style="background: ${BLUE}; border-radius: 12px 12px 0 0; padding: 26px 32px; text-align: center;">
<div style="font-family: ${SERIF}; font-size: 24px; color: #ffffff; letter-spacing: 0.3px;">${church.name}</div>
<div style="margin-top: 6px; font-family: ${SERIF}; font-size: 14px; font-style: italic; color: #d6e8f5;">${church.tagline}</div>
</td></tr>
<tr><td style="background: #ffffff; border-radius: 0 0 12px 12px; padding: 36px 32px 32px; border: 1px solid #e9e3d8; border-top: none;">
${body}
</td></tr>
<tr><td style="padding: 22px 24px; text-align: center; font-family: ${FONT}; font-size: 13px; line-height: 1.6; color: ${MUTED};">
${why}<br>
${[church.name, church.address, church.phone].filter(Boolean).join(' · ')}<br>
<a href="${church.website}" style="color: ${MUTED};">${site}</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

const h1 = (text: string) => `<h1 style="margin: 0 0 20px; font-family: ${SERIF}; font-size: 26px; font-weight: normal; line-height: 1.3; color: ${INK};">${text}</h1>`;

export function emailTemplates(church: Church): Record<string, string> {
  return {
    confirmation: frame(
      church,
      'One quick step to finish setting up your account.',
      [
        h1(`Welcome to ${church.name}`),
        greeting('Hello,'),
        p(`Thank you for joining the ${church.name} app. We're so glad to have you with us.`),
        p('Please confirm your email address so we know this account is yours:'),
        button('Confirm my email', '{{ .ConfirmationURL }}'),
        p('Then return to the app and sign in. One of our church administrators will approve your account shortly, and the member areas, including the church directory and messages, will open to you.'),
        signOff('Grace and peace,', church),
        small("If you didn't create an account, there's nothing you need to do. You can simply ignore this email."),
      ].join('\n'),
      `You're receiving this because this address was used to create an account in the ${church.name} app.`,
    ),

    recovery: frame(
      church,
      'Your code to choose a new password.',
      [
        h1('Choose a new password'),
        greeting('Hello,'),
        p(`We received a request to reset the password for your ${church.name} app account. Here is your code:`),
        codeBox,
        p("Enter it in the app, together with your new password. For your security, the code works only once and expires shortly."),
        signOff('With warm regards,', church),
        small("Didn't ask for this? Your password has not changed, and you can safely ignore this email. If these keep arriving unexpectedly, please let the church office know."),
      ].join('\n'),
      `You're receiving this because a password reset was requested for {{ .Email }}.`,
    ),

    invite: frame(
      church,
      `An account is waiting for you in the ${church.name} app.`,
      [
        h1("You're invited"),
        p('Hello,'),
        p(`You've been invited to join the ${church.name} app: a place to read the Scriptures, listen to sermons, share prayer requests and stay connected with the life of our church family.`),
        p('An account is ready for you. To begin, choose your own password:'),
        steps([
          `Open the ${church.name} app on your phone, tablet or computer.`,
          'Tap <b>Sign in</b>, then <b>Forgot your password?</b>',
          'Enter <b>{{ .Email }}</b>. We’ll email you a code to set your password.',
        ]),
        p("Don't have the app yet? The church office will gladly help you get started."),
        p('We look forward to seeing you there.', ' margin-bottom: 0;'),
        signOff('Grace and peace,', church),
      ].join('\n'),
      `You're receiving this because the church invited {{ .Email }} to the ${church.name} app.`,
    ),
  };
}
