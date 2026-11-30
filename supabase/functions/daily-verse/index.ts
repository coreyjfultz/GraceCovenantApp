// Sends the verse of the day to every registered device. Schedule it once a day
// (see SETUP.md → "Daily verse"). Uses the same rotation as the app, unless an
// admin has chosen a verse for today in the daily_verses table.
import { createClient } from 'npm:@supabase/supabase-js@2';

import verses from '../_shared/daily-verses.json' with { type: 'json' };
import { sendPush, truncate } from '../_shared/push.ts';

const TZ = Deno.env.get('CHURCH_TIMEZONE') ?? 'America/New_York';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') !== secret) return new Response('forbidden', { status: 403 });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [y, m, d] = today.split('-').map(Number);
  const dayOfYear = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000);

  const { data: chosen } = await sb.from('daily_verses').select('*').eq('day', today).maybeSingle();
  if (chosen?.sent_at) return Response.json({ skipped: 'already sent', day: today });
  const v = chosen ?? (() => {
    const x = (verses as { reference: string; text: string }[])[(dayOfYear - 1) % verses.length];
    return { reference: x.reference, text: x.text };
  })();

  const { data: tokens } = await sb.from('push_tokens').select('token');
  const results = await sendPush((tokens ?? []).map((t) => ({ to: t.token, title: `Verse of the Day · ${v.reference}`, body: truncate(v.text, 178), data: { url: '/' } })));
  await sb.from('daily_verses').upsert({ day: today, reference: v.reference, text: v.text, sent_at: new Date().toISOString() });
  return Response.json({ day: today, reference: v.reference, devices: tokens?.length ?? 0, results: results.length });
});
