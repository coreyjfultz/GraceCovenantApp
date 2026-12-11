/**
 * Tests the database schema and its security rules (who can see and change what)
 * against a real Postgres running in-process (PGlite), with small stand-ins for
 * the parts of Supabase the schema relies on (auth.users, auth.uid(), storage).
 *
 *   npm run test:db
 */
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const db = new PGlite();
const q = (s, p) => db.query(s, p);
// --- Supabase stand-ins ---
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id serial primary key, bucket_id text, name text);
alter table storage.objects enable row level security;
create publication supabase_realtime;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`);
for (const f of fs.readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
}
console.log('schema applied');

const U = { pastor: '00000000-0000-0000-0000-000000000001', admin: '00000000-0000-0000-0000-000000000002', alice: '00000000-0000-0000-0000-000000000003', bob: '00000000-0000-0000-0000-000000000004', eve: '00000000-0000-0000-0000-000000000005' };
for (const [n, id] of Object.entries(U)) await q(`insert into auth.users values ($1, $2, $3)`, [id, `${n}@x.org`, JSON.stringify({ full_name: n })]);
const as = async (who, sql, params) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who ? U[who] : ''}', false); set role ${who ? 'authenticated' : 'anon'};`);
  try { return await q(sql, params); } finally { await db.exec('reset role'); }
};
const expectFail = async (label, fn) => { try { await fn(); failures++; console.log('✗ SHOULD HAVE FAILED:', label); } catch (e) { console.log('✓ blocked:', label, '—', e.message.split('\n')[0]); } };
let failures = 0;
const ok = (label, cond) => { if (!cond) failures++; console.log(cond ? '✓' : '✗ FAILED:', label); };

const roles = (await q(`select full_name, role, approved from profiles order by full_name`)).rows;
ok('first user is approved pastor', roles.find((r) => r.full_name === 'pastor').role === 'pastor' && roles.find((r) => r.full_name === 'pastor').approved);
ok('later users start unapproved members', !roles.find((r) => r.full_name === 'alice').approved);

await expectFail('member approving themselves', () => as('alice', `update profiles set approved = true where id = $1`, [U.alice]));
await as('pastor', `update profiles set approved = true where id = any($1)`, [[U.admin, U.alice, U.bob]]);
await as('pastor', `update profiles set role = 'admin' where id = $1`, [U.admin]);
await expectFail('admin promoting self to pastor', () => as('admin', `update profiles set role = 'pastor' where id = $1`, [U.admin]));
ok('unapproved eve cannot see directory', (await as('eve', `select * from profiles`)).rows.length === 1);
ok('approved alice sees approved directory (4)', (await as('alice', `select * from profiles`)).rows.length === 4);

// sermons & events
await expectFail('member adding sermon', () => as('alice', `insert into sermons (title, preacher, preached_on) values ('x','y','2026-01-01')`));
await as('admin', `insert into sermons (title, preacher, preached_on) values ('Grace','Pastor','2026-01-04')`);
ok('anon can read sermons', (await as(null, `select * from sermons`)).rows.length === 1);
const ev = (await as('admin', `insert into events (title, starts_at, signup_enabled, capacity) values ('Meal', now() + interval '3 days', true, 3) returning id`)).rows[0].id;
await as('alice', `insert into event_signups (event_id, guests) values ($1, 1)`, [ev]);
ok('signup_count counts guests', (await q(`select signup_count from events where id = $1`, [ev])).rows[0].signup_count === 2);
await expectFail('over capacity', () => as('bob', `insert into event_signups (event_id, guests) values ($1, 1)`, [ev]));
ok('bob cannot see alice signup', (await as('bob', `select * from event_signups`)).rows.length === 0);
ok('admin sees signups', (await as('admin', `select * from event_signups`)).rows.length === 1);
await expectFail('unapproved eve signs up', () => as('eve', `insert into event_signups (event_id) values ($1)`, [ev]));

// volunteering
const op = (await as('admin', `insert into volunteer_opportunities (title, starts_at, slots) values ('Nursery', now() + interval '2 days', 1) returning id`)).rows[0].id;
await as('alice', `select volunteer_for($1)`, [op]);
await expectFail('second volunteer when full', () => as('bob', `select volunteer_for($1)`, [op]));
await expectFail('direct insert bypassing function', () => as('bob', `insert into volunteer_signups (opportunity_id) values ($1)`, [op]));

// prayer
await as('alice', `insert into prayer_requests (body, visibility, is_anonymous) values ('Pray for my mother', 'public', true)`);
await as('bob', `insert into prayer_requests (body, visibility) values ('Private matter', 'pastor')`);
const list = (await as('alice', `select * from prayer_list`)).rows;
ok('prayer list shows only public request', list.length === 1 && list[0].body.includes('mother'));
ok('anonymous author hidden on prayer list', list[0].author_name === null && list[0].user_id === null);
ok('bob cannot read the base table for others', (await as('bob', `select * from prayer_requests`)).rows.length === 1);
ok('admin (not pastor) cannot read private request', (await as('admin', `select * from prayer_requests where visibility='pastor'`)).rows.length === 0);
ok('pastor reads all requests', (await as('pastor', `select * from prayer_requests`)).rows.length === 2);
ok('admin (not pastor) cannot hide or answer a request', (await as('admin', `update prayer_requests set hidden = true, status = 'answered' returning id`)).rows.length === 0);
ok('pastor can hide a request', (await as('pastor', `update prayer_requests set hidden = hidden where body like '%mother%' returning id`)).rows.length === 1);
ok('unapproved eve sees empty prayer list', (await as('eve', `select * from prayer_list`)).rows.length === 0);
ok('anon cannot read prayer list', await as(null, `select * from prayer_list`).then(() => false, () => true));
await as('bob', `select pray_for($1)`, [list[0].id]);
await as('bob', `select pray_for($1)`, [list[0].id]);
ok('pray_for counts once per person', (await q(`select prayed_count from prayer_requests where id = $1`, [list[0].id])).rows[0].prayed_count === 1);
ok('i_prayed for bob', (await as('bob', `select i_prayed from prayer_list`)).rows[0].i_prayed === true);
const priv = (await q(`select id from prayer_requests where visibility='pastor'`)).rows[0].id;
await expectFail('alice praying on private request', () => as('alice', `select pray_for($1)`, [priv]));

// chat
const dm = (await as('alice', `select start_direct_conversation($1) as id`, [U.bob])).rows[0].id;
ok('start_direct reuses conversation', (await as('bob', `select start_direct_conversation($1) as id`, [U.alice])).rows[0].id === dm);
await as('alice', `insert into messages (conversation_id, body) values ($1, 'Hi Bob')`, [dm]);
ok('bob reads DM', (await as('bob', `select * from messages`)).rows.length === 1);
ok('admin cannot read DM', (await as('admin', `select * from messages`)).rows.length === 0);
await expectFail('admin posting into DM', () => as('admin', `insert into messages (conversation_id, body) values ($1, 'x')`, [dm]));
await expectFail('member creating group', () => as('alice', `select create_group('X', null, true, '{}')`));
const men = (await as('admin', `select create_group('Men', 'Iron', true, $1) as id`, [[U.bob]])).rows[0].id;
const deacons = (await as('admin', `select create_group('Deacons', null, false, '{}') as id`)).rows[0].id;
const join = (await as('alice', `select * from joinable_groups()`)).rows.map((r) => r.name);
ok('alice can join Men, not Deacons', join.includes('Men') && !join.includes('Deacons'));
await expectFail('joining invite-only group', () => as('alice', `select join_group($1)`, [deacons]));
await as('alice', `select join_group($1)`, [men]);
await q(`select pg_sleep(0.02)`); // PGlite's clock is coarse; keep "joined" strictly before the message
await as('bob', `insert into messages (conversation_id, body) values ($1, 'Breakfast Saturday')`, [men]);
const convs = (await as('alice', `select * from my_conversations()`)).rows;
ok('my_conversations lists DM + group with unread', convs.length === 2 && convs.find((c) => c.name === 'Men').unread === 1 && convs.find((c) => c.kind === 'direct').name === 'bob');
await as('alice', `select mark_conversation_read($1)`, [men]);
ok('mark read clears unread', (await as('alice', `select * from my_conversations()`)).rows.find((c) => c.name === 'Men').unread === 0);
await expectFail('member adding others to group', () => as('alice', `insert into conversation_members (conversation_id, user_id) values ($1, $2)`, [men, U.eve]));
ok('eve (unapproved) sees no conversations', (await as('eve', `select * from conversations`)).rows.length === 0);
// report and block
ok('a private chat names the other person', (await as('alice', `select * from my_conversations()`)).rows.find((c) => c.kind === 'direct').other_id === U.bob);
const bobMsg = (await as('bob', `insert into messages (conversation_id, body) values ($1, 'Something unkind') returning id`, [dm])).rows[0].id;
await expectFail('reporting a message in a chat you are not in', () => as('admin', `select report_message($1, 'x')`, [bobMsg]));
await expectFail('reporting your own message', () => as('bob', `select report_message($1, 'x')`, [bobMsg]));
const rep = (await as('alice', `select report_message($1, 'Rude') as id`, [bobMsg])).rows[0].id;
ok('reporting twice keeps one open report', (await as('alice', `select report_message($1, '') as id`, [bobMsg])).rows[0].id === rep);
ok('members cannot read reports', (await as('alice', `select * from message_reports`)).rows.length === 0);
const open = (await as('admin', `select * from open_reports()`)).rows;
ok('admin sees the report, with the message and names', open.length === 1 && open[0].body === 'Something unkind' && open[0].reported_name === 'bob' && open[0].reporter_name === 'alice' && open[0].conversation_name === 'Private chat');
ok('members get no open reports', (await as('alice', `select * from open_reports()`)).rows.length === 0);
await expectFail('member settling a report', () => as('alice', `select settle_report($1, true)`, [rep]));
await as('admin', `select settle_report($1, true)`, [rep]);
ok('settling removes the message from the private chat', (await as('alice', `select * from messages where id = $1`, [bobMsg])).rows.length === 0);
ok('the report keeps what was said and is closed', (await q(`select body, outcome, message_id from message_reports where id = $1`, [rep])).rows[0].outcome === 'removed' && (await as('admin', `select * from open_reports()`)).rows.length === 0);
await as('alice', `insert into user_blocks (blocked_id) values ($1)`, [U.bob]);
await expectFail('blocking someone for another person', () => as('alice', `insert into user_blocks (blocker_id, blocked_id) values ($1, $2)`, [U.eve, U.bob]));
ok('bob cannot see that alice blocked him', (await as('bob', `select * from user_blocks`)).rows.length === 0);
await expectFail('blocked bob writing to alice privately', () => as('bob', `insert into messages (conversation_id, body) values ($1, 'Hello?')`, [dm]));
await expectFail('alice writing privately to someone she blocked', () => as('alice', `insert into messages (conversation_id, body) values ($1, 'x')`, [dm]));
await q(`select pg_sleep(0.02)`);
await as('bob', `insert into messages (conversation_id, body) values ($1, 'Group message from bob')`, [men]);
ok('alice no longer sees bob in the group', !(await as('alice', `select body from messages where conversation_id = $1`, [men])).rows.some((r) => r.body.includes('bob')));
const menRow = (await as('alice', `select * from my_conversations()`)).rows.find((c) => c.name === 'Men');
ok('chat list leaves out the blocked person (unread, last message)', menRow.unread === 0 && !menRow.last_message);
ok('others in the group still see bob', (await as('admin', `select body from messages where conversation_id = $1`, [men])).rows.some((r) => r.body.includes('bob')));
await as('alice', `delete from user_blocks where blocked_id = $1`, [U.bob]);
ok('unblocking shows bob again', (await as('alice', `select body from messages where conversation_id = $1`, [men])).rows.length === 2);
await as('alice', `insert into messages (conversation_id, body) values ($1, 'Sorry, all fine now')`, [dm]);
// notes
const sermonId = (await q(`select id from sermons limit 1`)).rows[0].id;
await as('admin', `update sermons set outline = 'I. Point one — v. 1' where id = $1`, [sermonId]);
ok('sermon outline readable by anyone', (await as(null, `select outline from sermons`)).rows[0].outline.startsWith('I.'));
const noteId = '11111111-1111-4111-8111-111111111111';
await as('alice', `insert into notes (id, title, body, sermon_id, point_notes) values ($1, 'Grace', 'My private thoughts', $2, '{"0":"note on point one"}')`, [noteId, sermonId]);
ok('alice reads her note', (await as('alice', `select * from notes`)).rows.length === 1);
ok('bob cannot read alice note', (await as('bob', `select * from notes`)).rows.length === 0);
ok('pastor cannot read alice note', (await as('pastor', `select * from notes`)).rows.length === 0);
await expectFail('bob writing a note as alice', () => as('bob', `insert into notes (id, user_id, title) values ('22222222-2222-4222-8222-222222222222', $1, 'x')`, [U.alice]));
await expectFail('bob overwriting alice note via upsert', () => as('bob', `insert into notes (id, title) values ($1, 'hijack') on conflict (id) do update set title = excluded.title`, [noteId]));
await as('bob', `update notes set title = 'hijack' where id = $1`, [noteId]);
ok('bob update has no effect', (await q(`select title from notes where id = $1`, [noteId])).rows[0].title === 'Grace');
await as('alice', `update notes set location = $2 where id = $1`, [noteId, JSON.stringify({ type: 'book', bookId: 'pilgrims-progress', chapter: 1, block: 3, quote: 'As I walked…' })]);
ok('note keeps its place in a book', (await as('alice', `select location->>'bookId' as b, (location->>'block')::int as k from notes`)).rows[0].b === 'pilgrims-progress');
await as('alice', `update notes set deleted = true, updated_at = now() where id = $1`, [noteId]);
ok('alice can mark her note deleted', (await as('alice', `select deleted from notes`)).rows[0].deleted === true);
// website sermons: a member's notes can belong to one; an admin adds its outline
await as('alice', `insert into notes (id, title, sermon_id) values ('33333333-3333-4333-8333-333333333333', 'Ephesians', 'wp-3834')`);
ok('note on a website sermon', (await as('alice', `select sermon_id from notes where sermon_id like 'wp-%'`)).rows[0].sermon_id === 'wp-3834');
await as('admin', `insert into sermons (title, preacher, preached_on, website_id, outline) values ('The Seal', 'Pastor', '2026-11-22', 'wp-3834', 'I. The promise — v. 13')`);
ok('outline for a website sermon readable by anyone', (await as(null, `select outline from sermons where website_id = 'wp-3834'`)).rows[0].outline.startsWith('I.'));
await expectFail('member adding outline for a website sermon', () => as('alice', `update sermons set outline = 'x' where website_id = 'wp-3834' returning id`).then((r) => { if (!r.rows.length) throw new Error('no rows'); }));
await expectFail('two records for one website sermon', () => as('admin', `insert into sermons (title, preacher, preached_on, website_id) values ('x', 'y', '2026-11-22', 'wp-3834')`));
await as('admin', `delete from sermons where id = $1`, [sermonId]);
ok('deleting a sermon keeps member notes', (await q(`select sermon_id from notes where id = $1`, [noteId])).rows[0].sermon_id === null);

// sermon workshop: each pastor's preparations are private, and only pastors use it
await db.exec(`grant usage on schema storage to authenticated; grant all on storage.objects to authenticated; grant usage, select on all sequences in schema storage to authenticated;`);
const prepId = '55555555-5555-4555-8555-555555555555';
await as('pastor', `insert into sermon_preps (id, title, passage, steps) values ($1, 'All Things for Good', 'Romans 8:28', '{"7":{"status":"paper"}}')`, [prepId]);
ok('pastor reads own preparation', (await as('pastor', `select * from sermon_preps`)).rows.length === 1);
ok('member cannot read a preparation', (await as('alice', `select * from sermon_preps`)).rows.length === 0);
await expectFail('member starting a preparation', () => as('alice', `insert into sermon_preps (id, title) values ('66666666-6666-4666-8666-666666666666', 'x')`));
await as('pastor', `update profiles set role = 'pastor' where id = $1`, [U.admin]);
ok('another pastor cannot read it', (await as('admin', `select * from sermon_preps`)).rows.length === 0);
await as('admin', `update sermon_preps set title = 'hijack' where id = $1`, [prepId]);
ok("another pastor's update has no effect", (await q(`select title from sermon_preps where id = $1`, [prepId])).rows[0].title === 'All Things for Good');
await expectFail('another pastor taking over a prep via upsert', () => as('admin', `insert into sermon_preps (id, title) values ($1, 'mine') on conflict (id) do update set title = excluded.title`, [prepId]));
await as('admin', `update profiles set role = 'admin' where id = $1`, [U.admin]);
await as('pastor', `update sermon_preps set manuscript = '<h1>All Things for Good</h1><p>Beloved…</p>' where id = $1`, [prepId]);
ok('pastor writes the manuscript', (await as('pastor', `select manuscript from sermon_preps where id = $1`, [prepId])).rows[0].manuscript.startsWith('<h1>'));
await expectFail('a manuscript over a million characters', () => as('pastor', `update sermon_preps set manuscript = repeat('x', 1000001) where id = $1`, [prepId]));
await q(`insert into passage_insights (ref_key, data) values ('ROM.8.28', '{"doctrines":["providence"]}')`);
ok('pastor reads shared passage insights', (await as('pastor', `select * from passage_insights`)).rows.length === 1);
ok('member cannot read passage insights', (await as('alice', `select * from passage_insights`)).rows.length === 0);
await expectFail('pastor writing insights directly (only the function may)', () => as('pastor', `insert into passage_insights (ref_key, data) values ('ROM.8.29', '{}')`));
await as('pastor', `insert into storage.objects (bucket_id, name) values ('sermon-prep', $1)`, [`${U.pastor}/${prepId}/page1.jpg`]);
ok('pastor reads own prep photo', (await as('pastor', `select * from storage.objects where bucket_id = 'sermon-prep'`)).rows.length === 1);
ok("admin cannot see the pastor's photos", (await as('admin', `select * from storage.objects where bucket_id = 'sermon-prep'`)).rows.length === 0);
await expectFail('pastor uploading into another folder', () => as('pastor', `insert into storage.objects (bucket_id, name) values ('sermon-prep', $1)`, [`${U.alice}/x.jpg`]));
await expectFail('member uploading a prep photo', () => as('alice', `insert into storage.objects (bucket_id, name) values ('sermon-prep', $1)`, [`${U.alice}/x.jpg`]));

// a member's own reading progress and settings, synced between their devices
await as('alice', `insert into member_state (key, value) values ('plan-progress:mcheyne:2026', '{"1:family":true}')`);
const st1 = (await as('alice', `select updated_at from member_state where key = 'plan-progress:mcheyne:2026'`)).rows[0];
ok('member saves their reading plan progress', !!st1);
await as('alice', `insert into member_state (key, value) values ('plan-progress:mcheyne:2026', '{"1:family":true,"1:secret":true}') on conflict (user_id, key) do update set value = excluded.value`);
const st2 = (await as('alice', `select value, updated_at from member_state where key = 'plan-progress:mcheyne:2026'`)).rows[0];
ok('saving again replaces it, and the server moves its time on', Object.keys(st2.value).length === 2 && st2.updated_at > st1.updated_at);
ok("another member can't read it", (await as('admin', `select * from member_state`)).rows.length === 0);
ok("not even the pastor can read it", (await as('pastor', `select * from member_state`)).rows.length === 0);
ok("another member's update has no effect", (await as('admin', `update member_state set value = '{}' returning key`)).rows.length === 0);
await expectFail("writing into another member's state", () => as('admin', `insert into member_state (user_id, key, value) values ($1, 'bible-highlights', '{}')`, [U.alice]));
await expectFail('a key with odd characters', () => as('alice', `insert into member_state (key, value) values ('bad key!', '{}')`));
await expectFail('visitor without an account saving state', () => as(null, `insert into member_state (key, value) values ('prefs', '{}')`));
await as('bob', `insert into member_state (key, value) values ('bible-bookmarks', '[]')`);

// live streaming
ok('members cannot read the stream key', (await as('alice', `select * from live_settings`)).rows.length === 0);
ok('nor visitors', (await as(null, `select * from live_settings`)).rows.length === 0);
const key1 = (await as('admin', `select stream_key from live_settings`)).rows[0]?.stream_key;
ok('admins can read the stream key', typeof key1 === 'string' && key1.length >= 16);
ok("a member's change to the settings has no effect", (await as('alice', `update live_settings set title = 'x' returning id`)).rows.length === 0);
await as('admin', `update live_settings set title = 'Evening Worship', playback_url = 'https://live.example.org/church/index.m3u8'`);
await expectFail('a playback address that is not https', () => as('admin', `update live_settings set playback_url = 'http://x/y.m3u8'`));
const key2 = (await as('admin', `select live_new_key() k`)).rows[0].k;
ok('admins can make a new stream key', key2 !== key1 && (await q(`select stream_key from live_settings`)).rows[0].stream_key === key2);
await expectFail('a member making a new stream key', () => as('alice', `select live_new_key()`));
await expectFail('a visitor making a new stream key', () => as(null, `select live_new_key()`));
await as('admin', `insert into live_destinations (name, platform, url, stream_key) values ('YouTube', 'youtube', 'rtmp://a.rtmp.youtube.com/live2', 'abcd-1234')`);
ok('members cannot see the destinations or their keys', (await as('alice', `select * from live_destinations`)).rows.length === 0);
await expectFail('a member adding a destination', () => as('alice', `insert into live_destinations (name, url) values ('Mine', 'rtmp://evil.example/live')`));
await expectFail('a destination that is not an RTMP address', () => as('admin', `insert into live_destinations (name, url) values ('Bad', 'https://example.org')`));
ok('members cannot read the relay status', (await as('alice', `select * from live_status`)).rows.length === 0);
ok("members can't change the status", (await as('admin', `update live_status set is_live = true returning id`)).rows.length === 0);
let now = (await as(null, `select * from live_now()`)).rows[0];
ok('visitors can ask whether the church is live: not yet', now.is_live === false && now.title === 'Evening Worship' && now.playback_url.startsWith('https://'));
await q(`update live_status set is_live = true, started_at = now(), updated_at = now()`);
now = (await as('alice', `select * from live_now()`)).rows[0];
ok('live once the relay says so', now.is_live === true);
await q(`update live_status set updated_at = now() - interval '5 minutes'`);
ok('not live if the relay stopped reporting', (await as('alice', `select * from live_now()`)).rows[0].is_live === false);

// deleting an account
await expectFail('anonymous visitor deleting an account', () => as(null, `select delete_my_account()`));
await expectFail('the only pastor deleting their account', () => as('pastor', `select delete_my_account()`));
await as('bob', `insert into prayer_requests (body) values ('Pray for my exam next week')`);
await as('bob', `insert into notes (id, title) values ('44444444-4444-4444-8444-444444444444', 'Bob note')`);
await as('bob', `select delete_my_account()`);
ok('deleted account removes the sign-in and profile', (await q(`select count(*)::int n from auth.users where id = $1`, [U.bob])).rows[0].n === 0 && (await q(`select count(*)::int n from profiles where id = $1`, [U.bob])).rows[0].n === 0);
ok('deleted account removes their notes and prayer requests', (await q(`select count(*)::int n from notes where user_id = $1`, [U.bob])).rows[0].n === 0 && (await q(`select count(*)::int n from prayer_requests where user_id = $1`, [U.bob])).rows[0].n === 0);
ok('deleted account removes their synced reading progress', (await q(`select count(*)::int n from member_state where user_id = $1`, [U.bob])).rows[0].n === 0);
ok('other members are untouched', (await q(`select count(*)::int n from profiles`)).rows[0].n === 4);

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
