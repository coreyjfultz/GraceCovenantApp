// Push notifications for new prayer requests (to pastors), new chat messages
// (to the other people in the conversation), and being put on the serving schedule. Connect it with two Database Webhooks
// (Supabase Dashboard → Database → Webhooks), on INSERT into public.prayer_requests
// and public.messages, pointing at this function with header x-webhook-secret.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { sendPush, truncate } from '../_shared/push.ts';

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) return new Response('forbidden', { status: 403 });
  const { table, type, record } = await req.json();
  if (type !== 'INSERT') return Response.json({ ignored: true });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const tokensFor = async (userIds: string[]) => {
    if (!userIds.length) return [];
    const { data } = await sb.from('push_tokens').select('token').in('user_id', userIds);
    return (data ?? []).map((t) => t.token as string);
  };

  if (table === 'prayer_requests') {
    const { data: pastors } = await sb.from('profiles').select('id').eq('role', 'pastor').eq('approved', true);
    const { data: author } = await sb.from('profiles').select('full_name').eq('id', record.user_id).maybeSingle();
    const tokens = await tokensFor((pastors ?? []).map((p) => p.id).filter((id) => id !== record.user_id));
    await sendPush(tokens.map((to) => ({
      to,
      title: `${record.visibility === 'pastor' ? 'Private prayer request' : 'Prayer request'} from ${author?.full_name ?? 'a member'}`,
      body: truncate(record.body),
      data: { url: '/admin/prayer' },
    })));
    return Response.json({ sent: tokens.length });
  }

  if (table === 'messages') {
    const [{ data: members }, { data: conv }, { data: sender }] = await Promise.all([
      sb.from('conversation_members').select('user_id').eq('conversation_id', record.conversation_id),
      sb.from('conversations').select('kind, name').eq('id', record.conversation_id).maybeSingle(),
      sb.from('profiles').select('full_name').eq('id', record.sender_id).maybeSingle(),
    ]);
    const tokens = await tokensFor((members ?? []).map((m) => m.user_id).filter((id) => id !== record.sender_id));
    const who = sender?.full_name ?? 'Someone';
    await sendPush(tokens.map((to) => ({
      to,
      title: conv?.kind === 'group' ? conv.name : who,
      body: truncate(conv?.kind === 'group' ? `${who}: ${record.body}` : record.body),
      data: { url: `/chat/${record.conversation_id}` },
    })));
    return Response.json({ sent: tokens.length });
  }
  // An admin put someone on the serving schedule: ask them.
  if (table === 'volunteer_signups' && record.status === 'asked') {
    const { data: o } = await sb.from('volunteer_opportunities').select('title, starts_at').eq('id', record.opportunity_id).maybeSingle();
    if (!o) return Response.json({ ignored: 'no opportunity' });
    const when = new Date(o.starts_at).toLocaleString('en-US', {
      timeZone: Deno.env.get('CHURCH_TIMEZONE') || 'America/Indiana/Indianapolis',
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    const tokens = await tokensFor([record.user_id]);
    await sendPush(tokens.map((to) => ({ to, title: 'You’re on the serving schedule', body: `${o.title}, ${when}. Can you make it?`, data: { url: '/volunteer?tab=mine' } })));
    return Response.json({ sent: tokens.length });
  }
  return Response.json({ ignored: table });
});
