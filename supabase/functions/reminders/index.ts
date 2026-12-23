// Sends the reminders that are due: serving dates, events people signed up for, and tasks. The
// database works out which (take_due_reminders, migration 20261225000000) and gives each out once.
// Scheduled every ten minutes by deploy/selfhost/install-app.sh with header x-cron-secret.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { sendPush, truncate } from '../_shared/push.ts';
import { reminderMessage, type DueReminder } from './text.ts';

const TZ = Deno.env.get('CHURCH_TIMEZONE') || 'America/Indiana/Indianapolis';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('forbidden', { status: 403 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data, error } = await sb.rpc('take_due_reminders', { tz: TZ });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const due = (data ?? []) as DueReminder[];
  if (!due.length) return Response.json({ due: 0 });

  const { data: tokens } = await sb.from('push_tokens').select('token, user_id').in('user_id', [...new Set(due.map((d) => d.user_id))]);
  const messages = due.flatMap((d) => {
    const m = reminderMessage(d, TZ);
    return (tokens ?? []).filter((t) => t.user_id === d.user_id).map((t) => ({ to: t.token as string, title: truncate(m.title, 100), body: truncate(m.body), data: { url: m.url } }));
  });
  await sendPush(messages);
  return Response.json({ due: due.length, sent: messages.length });
});
