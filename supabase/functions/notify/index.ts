// Push notifications: new prayer requests (to pastors), new chat messages (to the other people
// in the conversation, except those who blocked the sender), a reported message (to pastors and
// admins), being put on the serving schedule, being given a task (and,
// to whoever gave it, when it's done), someone new waiting for approval (to pastors and admins),
// and being approved (to the member).
// The database calls it (deploy/selfhost/install-app.sh, step 4) with header x-webhook-secret.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { sendPush, truncate } from '../_shared/push.ts';

const CHURCH = Deno.env.get('CHURCH_NAME') ?? 'Grace Covenant Church';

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
    const [{ data: members }, { data: conv }, { data: sender }, { data: blockers }] = await Promise.all([
      sb.from('conversation_members').select('user_id').eq('conversation_id', record.conversation_id),
      sb.from('conversations').select('kind, name').eq('id', record.conversation_id).maybeSingle(),
      sb.from('profiles').select('full_name').eq('id', record.sender_id).maybeSingle(),
      sb.from('user_blocks').select('blocker_id').eq('blocked_id', record.sender_id),
    ]);
    const blocked = new Set((blockers ?? []).map((b) => b.blocker_id));
    const tokens = await tokensFor((members ?? []).map((m) => m.user_id).filter((id) => id !== record.sender_id && !blocked.has(id)));
    const who = sender?.full_name ?? 'Someone';
    await sendPush(tokens.map((to) => ({
      to,
      title: conv?.kind === 'group' ? conv.name : who,
      body: truncate(conv?.kind === 'group' ? `${who}: ${record.body}` : record.body),
      data: { url: `/chat/${record.conversation_id}` },
    })));
    return Response.json({ sent: tokens.length });
  }
  // A member reported a message: tell the pastor and administrators (except whoever it's about).
  if (table === 'message_reports') {
    const [{ data: admins }, { data: who }] = await Promise.all([
      sb.from('profiles').select('id').in('role', ['pastor', 'admin', 'deacon']).eq('approved', true),
      sb.from('profiles').select('full_name').eq('id', record.reported_user_id).maybeSingle(),
    ]);
    const tokens = await tokensFor((admins ?? []).map((a) => a.id).filter((id) => id !== record.reported_user_id));
    await sendPush(tokens.map((to) => ({ to, title: 'A message was reported', body: `A message from ${who?.full_name ?? 'a member'}. Tap to review it.`, data: { url: '/admin/reports' } })));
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
  // A pastor or admin gave someone a task: tell them. When they check it off, tell whoever gave it.
  if (table === 'task_assigned' || table === 'task_done') {
    const { data: t } = await sb.from('tasks').select('title, due, created_by, assigned_to').eq('id', record.id).maybeSingle();
    if (!t?.assigned_to) return Response.json({ ignored: 'no one it was given to' });
    const given = table === 'task_assigned';
    const { data: who } = await sb.from('profiles').select('full_name').eq('id', given ? t.created_by : t.assigned_to).maybeSingle();
    const due = t.due ? new Date(`${t.due}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }) : null;
    const tokens = await tokensFor([given ? t.assigned_to : t.created_by]);
    await sendPush(tokens.map((to) => ({
      to,
      title: given ? `A task from ${who?.full_name || 'the church'}` : `${who?.full_name || 'Someone'} finished a task`,
      body: truncate(given && due ? `${t.title} (due ${due})` : t.title),
      data: { url: `/tasks/${record.id}` },
    })));
    return Response.json({ sent: tokens.length });
  }
  // Someone new is waiting for approval: sent once, when their profile is made (signed in with
  // Google, Microsoft or Apple) or when they confirm their email address (signed up with a password).
  if (table === 'new_member') {
    const [{ data: m }, { data: auth }] = await Promise.all([
      sb.from('profiles').select('full_name, email, approved, role').eq('id', record.id).maybeSingle(),
      sb.auth.admin.getUserById(record.id),
    ]);
    if (!m || m.approved || m.role === 'guest') return Response.json({ ignored: 'no one waiting' });
    if (!auth?.user?.email_confirmed_at) return Response.json({ ignored: 'email not confirmed yet' });
    const { data: approvers } = await sb.from('profiles').select('id').in('role', ['pastor', 'admin', 'deacon']).eq('approved', true);
    const who = (m.full_name ?? '').trim() || m.email || auth.user.email || 'Someone';
    const tokens = await tokensFor((approvers ?? []).map((a) => a.id));
    await sendPush(tokens.map((to) => ({ to, title: 'New member waiting for approval', body: `${who} made an account. Tap to approve.`, data: { url: '/admin/members' } })));
    return Response.json({ sent: tokens.length });
  }
  // A pastor or admin approved someone: tell them.
  if (table === 'member_approved') {
    const { data: m } = await sb.from('profiles').select('approved').eq('id', record.id).maybeSingle();
    if (!m?.approved) return Response.json({ ignored: 'not approved' });
    const tokens = await tokensFor([record.id]);
    await sendPush(tokens.map((to) => ({ to, title: 'You’re approved', body: `Welcome to the ${CHURCH} app. The directory, messages and prayer requests are open to you now.`, data: { url: '/connect' } })));
    return Response.json({ sent: tokens.length });
  }
  return Response.json({ ignored: table });
});
