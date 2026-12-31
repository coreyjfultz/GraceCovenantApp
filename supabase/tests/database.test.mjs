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
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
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
// editing a request after it is sent
const mother = list[0].id;
ok('alice can fix the words of her request', (await as('alice', `update prayer_requests set body = 'Pray for my mother, Jane' where id = $1 returning id`, [mother])).rows.length === 1);
const edited = (await as('alice', `select body, edited_at, prayed_count from prayer_list where id = $1`, [mother])).rows[0];
ok('the edited request shows the new words and is marked edited', edited.body.endsWith('Jane') && edited.edited_at !== null && edited.prayed_count === 1);
await as('alice', `update prayer_requests set is_anonymous = false where id = $1`, [mother]);
ok('changing only who sees it does not mark it edited', (await q(`select edited_at from prayer_requests where id = $1`, [mother])).rows[0].edited_at.getTime() === edited.edited_at.getTime());
ok('bob cannot edit alice\'s request', (await as('bob', `update prayer_requests set body = 'x x x' where id = $1 returning id`, [mother])).rows.length === 0);
await expectFail('alice adding to her prayed count', () => as('alice', `update prayer_requests set prayed_count = 99 where id = $1`, [mother]));
await expectFail('alice taking her request out of the pastor\'s hands (hidden)', () => as('alice', `update prayer_requests set hidden = true where id = $1`, [mother]));
await expectFail('alice handing her request to someone else', () => as('alice', `update prayer_requests set user_id = $2 where id = $1`, [mother, U.bob]));
await as('admin', `select pray_for($1)`, [mother]);
ok('praying still counts with the guard in place', (await q(`select prayed_count from prayer_requests where id = $1`, [mother])).rows[0].prayed_count === 2);
ok('the pastor can still hide a request', (await as('pastor', `update prayer_requests set hidden = false where id = $1 returning id`, [mother])).rows.length === 1);
const temp = (await as('bob', `insert into prayer_requests (body) values ('Delete me later') returning id`)).rows[0].id;
ok('an author can delete their request', (await as('bob', `delete from prayer_requests where id = $1 returning id`, [temp])).rows.length === 1);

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
await as('pastor', `update sermon_preps set completed_at = now() where id = $1`, [prepId]);
ok('pastor closes a preparation as completed', (await as('pastor', `select completed_at from sermon_preps where id = $1`, [prepId])).rows[0].completed_at !== null);
await as('pastor', `update sermon_preps set completed_at = null where id = $1`, [prepId]);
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
await as('admin', `update live_settings set title = 'Evening Worship', playback_url = 'https://live.example.org/church/index.m3u8', room_url = 'http://192.168.1.20:8889/room'`);
await expectFail('an in-building address that is not a web address', () => as('admin', `update live_settings set room_url = 'javascript:alert(1)'`));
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
await q(`update live_status set is_live = true, started_at = now(), updated_at = now()`);
let now = (await as('alice', `select * from live_now()`)).rows[0];
ok('watching is hidden from members until it is turned on', now.is_live === false && now.playback_url === '' && now.room_url === '' && now.shown === false);
ok('nor visitors', (await as(null, `select * from live_now()`)).rows[0].is_live === false);
ok('admins see it live while it is hidden', (await as('admin', `select * from live_now()`)).rows[0].is_live === true);
await expectFail('a member turning watching on', async () => { if (!(await as('alice', `update live_settings set shown = true returning id`)).rows.length) throw new Error('no effect'); });
await as('admin', `update live_settings set shown = true`);
await q(`update live_status set is_live = false`);
now = (await as(null, `select * from live_now()`)).rows[0];
ok('visitors can ask whether the church is live: not yet', now.is_live === false && now.title === 'Evening Worship' && now.playback_url.startsWith('https://'));
await q(`update live_status set is_live = true, started_at = now(), updated_at = now()`);
now = (await as('alice', `select * from live_now()`)).rows[0];
ok('live once the relay says so', now.is_live === true);
ok('with the in-building feed', now.room_url === 'http://192.168.1.20:8889/room');
await q(`update live_status set updated_at = now() - interval '5 minutes'`);
ok('not live if the relay stopped reporting', (await as('alice', `select * from live_now()`)).rows[0].is_live === false);


// guests: the free features, nothing personal of other people
U.gina = '00000000-0000-0000-0000-000000000006';
await q(`insert into auth.users values ($1, 'gina@x.org', $2)`, [U.gina, JSON.stringify({ full_name: 'Gina', guest: 'true' })]);
let gina = (await q(`select role, approved from profiles where id = $1`, [U.gina])).rows[0];
ok('signing up as a guest makes a guest, not someone waiting for approval', gina.role === 'guest' && !gina.approved);
ok('a guest sees only their own profile', (await as('gina', `select * from profiles`)).rows.length === 1);
ok('a guest cannot see the prayer list', (await as('gina', `select * from prayer_list`)).rows.length === 0);
ok('a guest cannot read messages', (await as('gina', `select * from messages`)).rows.length === 0);
await expectFail('a guest asking for prayer on the church list', () => as('gina', `insert into prayer_requests (body, visibility) values ('x', 'public')`));
await expectFail('a guest signing up for an event', () => as('gina', `insert into event_signups (event_id) values ($1)`, [ev]));
ok('a guest reads sermons', (await as('gina', `select * from sermons`)).rows.length >= 1);
await expectFail('a guest approving themselves', () => as('gina', `update profiles set role = 'member', approved = true where id = $1`, [U.gina]));
await as('gina', `update profiles set role = 'member' where id = $1`, [U.gina]);
gina = (await q(`select role, approved from profiles where id = $1`, [U.gina])).rows[0];
ok('a guest can ask to become a member, and waits for approval', gina.role === 'member' && !gina.approved);
await as('gina', `update profiles set role = 'guest' where id = $1`, [U.gina]);
ok('someone waiting for approval can choose to be a guest', (await q(`select role from profiles where id = $1`, [U.gina])).rows[0].role === 'guest');
await expectFail('an approved member making themselves a guest', () => as('bob', `update profiles set role = 'guest' where id = $1`, [U.bob]));
await expectFail('a guest making themselves an admin', () => as('gina', `update profiles set role = 'admin' where id = $1`, [U.gina]));
await as('admin', `update profiles set approved = true where id = $1`, [U.gina]);
ok('approving a guest leaves them a guest (an admin makes them a member)', !(await q(`select approved from profiles where id = $1`, [U.gina])).rows[0].approved);
ok("members don't see guests in the directory", !(await as('alice', `select id from profiles`)).rows.some((r) => r.id === U.gina));
ok('admins see guests', (await as('admin', `select id from profiles`)).rows.some((r) => r.id === U.gina));

// custom roles: a member allowed one admin job, and nothing else
await expectFail('a member making a role', () => as('alice', `insert into custom_roles (name, permissions) values ('Me', '{sermons}')`));
await expectFail('a role with a permission that does not exist', () => as('admin', `insert into custom_roles (name, permissions) values ('Bad', '{prayer}')`));
const tech = (await as('admin', `insert into custom_roles (name, permissions) values ('Sermons and livestream', '{sermons,livestream}') returning id`)).rows[0].id;
await expectFail('a member giving themselves a role', () => as('bob', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.bob, tech]));
ok('before the role: bob cannot post a sermon', (await as('bob', `select can('sermons') c`)).rows[0].c === false);
await as('admin', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.bob, tech]);
ok('bob may now post sermons and run the livestream', (await as('bob', `select my_permissions() p`)).rows[0].p.join() === 'livestream,sermons');
await as('bob', `insert into sermons (title, preacher, preached_on) values ('By Bob','Pastor','2026-02-01')`);
ok('bob posted a sermon', (await q(`select 1 from sermons where title = 'By Bob'`)).rows.length === 1);
ok('bob reads the live settings', (await as('bob', `select stream_key from live_settings`)).rows.length === 1);
ok('bob reads the platforms', (await as('bob', `select * from live_destinations`)).rows.length === 1);
await expectFail('bob adding an event (not in his role)', () => as('bob', `insert into events (title, starts_at) values ('x', now())`));
ok('bob still cannot read private prayer requests', (await as('bob', `select * from prayer_requests where user_id <> $1`, [U.bob])).rows.length === 0);
ok('bob cannot see other people’s roles', (await as('bob', `select * from member_roles where user_id <> $1`, [U.bob])).rows.length === 0);
ok("bob's approving someone has no effect", (await as('bob', `update profiles set approved = true where id = $1 returning id`, [U.eve])).rows.length === 0 && !(await q(`select approved from profiles where id = $1`, [U.eve])).rows[0].approved);
await as('admin', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.gina, tech]);
ok('a role does nothing for a guest', (await as('gina', `select my_permissions() p`)).rows[0].p.length === 0 && (await as('gina', `select * from live_settings`)).rows.length === 0);
await as('admin', `delete from custom_roles where id = $1`, [tech]);
ok('deleting the role takes it away', (await as('bob', `select can('livestream') c`)).rows[0].c === false && (await q(`select count(*)::int n from member_roles`)).rows[0].n === 0);
ok('admins may do everything', (await as('admin', `select my_permissions() p`)).rows[0].p.length === 7);

// the church directory of families, and attendance
const fam = (await as('pastor', `insert into households (name, phone) values ('The Reed family', '555-0101') returning id`)).rows[0].id;
const tom = (await as('pastor', `insert into household_members (household_id, first_name, last_name, relation) values ($1, 'Tom', 'Reed', 'head') returning id`, [fam])).rows[0].id;
const anne = (await as('admin', `insert into household_members (household_id, first_name, last_name, relation, birth_date) values ($1, 'Anne', 'Reed', 'wife', '1988-04-02') returning id`, [fam])).rows[0].id;
ok('the pastor and admins keep the families', (await as('admin', `select * from household_members where household_id = $1`, [fam])).rows.length === 2);
await expectFail('a place in the household that does not exist', () => as('pastor', `insert into household_members (household_id, first_name, relation) values ($1, 'X', 'cousin')`, [fam]));
ok('members do not see the directory', (await as('alice', `select * from households`)).rows.length === 0 && (await as('alice', `select * from household_members`)).rows.length === 0);
await expectFail('a member adding a family', () => as('alice', `insert into households (name) values ('Mine')`));
const svc = (await as('admin', `insert into attendance_services (date, kind) values ('2026-12-20', 'lords-day-am') returning id`)).rows[0].id;
await as('admin', `insert into attendance_marks (service_id, person_id) values ($1, $2), ($1, $3)`, [svc, tom, anne]);
ok('two marked present', (await as('pastor', `select count(*)::int n from attendance_marks where service_id = $1`, [svc])).rows[0].n === 2);
await expectFail('the same service twice', () => as('admin', `insert into attendance_services (date, kind) values ('2026-12-20', 'lords-day-am')`));
ok('members do not see attendance', (await as('alice', `select * from attendance_services`)).rows.length === 0 && (await as('alice', `select * from attendance_marks`)).rows.length === 0);
await expectFail('a member taking attendance', () => as('alice', `insert into attendance_marks (service_id, person_id) values ($1, $2)`, [svc, tom]));
const door = (await as('admin', `insert into custom_roles (name, permissions) values ('Door', '{attendance}') returning id`)).rows[0].id;
await as('admin', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.alice, door]);
ok('with the attendance role: the names show', (await as('alice', `select * from household_members`)).rows.length === 2);
await as('alice', `delete from attendance_marks where service_id = $1 and person_id = $2`, [svc, anne]);
ok('the door team takes attendance', (await q(`select count(*)::int n from attendance_marks where service_id = $1`, [svc])).rows[0].n === 1);
ok('the door team cannot change a family', (await as('alice', `update households set name = 'Changed' where id = $1 returning id`, [fam])).rows.length === 0);
const vis = (await as('alice', `insert into households (name) values ('The Visiting family') returning id`)).rows[0].id;
await as('alice', `insert into household_members (household_id, first_name, status) values ($1, 'Val', 'visitor')`, [vis]);
await expectFail('the door team adding someone as a member', () => as('alice', `insert into household_members (household_id, first_name, status) values ($1, 'Mo', 'member')`, [vis]));
await as('admin', `delete from custom_roles where id = $1`, [door]);
ok('without the role the directory is gone again', (await as('alice', `select * from households`)).rows.length === 0);
await as('pastor', `delete from household_members where id = $1`, [tom]);
ok('removing someone removes their attendance', (await q(`select count(*)::int n from attendance_marks where service_id = $1`, [svc])).rows[0].n === 0);

// the NASB's daily limit and yearly report
await expectFail('a visitor counting NASB chapters', () => as(null, `select count_nasb_chapter()`));
ok('a chapter within the day’s limit', (await as('alice', `select count_nasb_chapter() ok`)).rows[0].ok === true);
await q(`update nasb_use set chapters = 149 where user_id = $1`, [U.alice]);
ok('the 150th chapter is allowed', (await as('alice', `select count_nasb_chapter() ok`)).rows[0].ok === true);
ok('the 151st is not', (await as('alice', `select count_nasb_chapter() ok`)).rows[0].ok === false);
await as('bob', `select count_nasb_chapter()`);
ok('members cannot see or reset the counts', (await as('alice', `select * from nasb_use`)).rows.length === 0 && (await as('alice', `update nasb_use set chapters = 0 returning day`)).rows.length === 0);
await expectFail('a member seeing the NASB report', () => as('alice', `select * from nasb_report(extract(year from current_date)::int)`));
const nasbRep = (await as('admin', `select * from nasb_report(extract(year from current_date)::int)`)).rows[0];
ok('the report counts people and chapters', Number(nasbRep.readers) === 2 && Number(nasbRep.chapters) === 152);
ok('another year is empty', Number((await as('pastor', `select * from nasb_report(2020)`)).rows[0].readers) === 0);

await expectFail('a visitor counting NASB listening', () => as(null, `select count_nasb_audio()`));
await q(`update nasb_use set listened = 149 where user_id = $1`, [U.alice]);
ok('listening has a limit of its own', (await as('alice', `select count_nasb_audio() ok`)).rows[0].ok === true && (await as('alice', `select count_nasb_audio() ok`)).rows[0].ok === false);
ok('listening isn’t counted as chapters read', Number((await as('admin', `select * from nasb_report(extract(year from current_date)::int)`)).rows[0].chapters) === 152);

// the ESV's daily limits: 150 chapters a person, 4,500 for the whole church
await expectFail('a visitor counting ESV chapters', () => as(null, `select count_esv_chapter()`));
ok('an ESV chapter within the day’s limit', (await as('alice', `select count_esv_chapter() ok`)).rows[0].ok === true);
await q(`update esv_use set chapters = 149 where user_id = $1`, [U.alice]);
ok('the 150th ESV chapter is allowed', (await as('alice', `select count_esv_chapter() ok`)).rows[0].ok === true);
ok('the 151st ESV chapter is not', (await as('alice', `select count_esv_chapter() ok`)).rows[0].ok === false);
ok('others still read when one has reached the ESV limit', (await as('bob', `select count_esv_chapter() ok`)).rows[0].ok === true);
ok('members cannot see or reset the ESV counts', (await as('alice', `select * from esv_use`)).rows.length === 0 && (await as('alice', `update esv_use set chapters = 0 returning day`)).rows.length === 0);

// tasks: the pastor's and admins' own, and ones given to someone
{
await expectFail('a member making a task', () => as('alice', `insert into tasks (title) values ('Mine')`));
await expectFail('a visitor making a task', () => as(null, `insert into tasks (title) values ('Mine')`));
const own = (await as('pastor', `insert into tasks (title, list) values ('Study Romans 6', 'Sermon') returning id`)).rows[0].id;
const given = (await as('pastor', `insert into tasks (title, due, assigned_to) values ('Order communion cups', current_date + 7, $1) returning id`, [U.alice])).rows[0].id;
await expectFail('a task given to someone not approved', () => as('pastor', `insert into tasks (title, assigned_to) values ('x', $1)`, [U.eve]));
await expectFail('making a task in someone else’s name', () => as('admin', `insert into tasks (title, created_by) values ('x', $1)`, [U.pastor]));
ok('the pastor sees both tasks', (await as('pastor', `select id from tasks`)).rows.length === 2);
ok('another admin sees neither', (await as('admin', `select id from tasks`)).rows.length === 0);
ok('alice sees only the one given to her account', (await as('alice', `select id from tasks`)).rows.map((r) => r.id).join() === given);
ok('bob sees none', (await as('bob', `select id from tasks`)).rows.length === 0);
ok('alice cannot change or delete it', (await as('alice', `update tasks set title = 'x' returning id`)).rows.length === 0 && (await as('alice', `delete from tasks returning id`)).rows.length === 0);
await expectFail('bob checking off alice’s task', () => as('bob', `select task_done($1, true)`, [given]));
await expectFail('alice checking off the pastor’s own task', () => as('alice', `select task_done($1, true)`, [own]));
await as('alice', `select task_done($1, true)`, [given]);
ok('alice checks it off, and the pastor sees it', (await as('pastor', `select done_at from tasks where id = $1`, [given])).rows[0].done_at !== null);
await as('alice', `select task_done($1, false)`, [given]);
ok('and puts it back', (await q(`select done_at from tasks where id = $1`, [given])).rows[0].done_at === null);
const rep = (await as('pastor', `insert into tasks (title, due, repeat) values ('Bulletin', current_date - 10, 'weekly') returning id`)).rows[0].id;
await as('pastor', `select task_done($1, true)`, [rep]);
const repAfter = (await q(`select due - current_date as days, done_at, last_done_at from tasks where id = $1`, [rep])).rows[0];
ok('a repeating task moves to its next day', repAfter.days === 4 && repAfter.done_at === null && repAfter.last_done_at !== null);
ok('a task for oneself isn’t "given"', (await as('admin', `insert into tasks (title, assigned_to) values ('Mine', $1) returning assigned_to`, [U.admin])).rows[0].assigned_to === null);
ok('repeating needs a date', (await as('admin', `insert into tasks (title, repeat) values ('No date', 'weekly') returning repeat`)).rows[0].repeat === 'none');
ok('the names the app asks for (creator, assignee) exist', (await q(`select 1 from pg_constraint where conname in ('tasks_created_by_fkey', 'tasks_assigned_to_fkey')`)).rows.length === 2);
await q(`delete from tasks`);

// reminders: several for one date, each sent once, at the church's time
await expectFail('a reminder that isn’t one', () => as('admin', `insert into volunteer_opportunities (title, starts_at, reminders) values ('x', now(), '{soon}')`));
await expectFail('a member taking the due reminders', () => as('alice', `select * from take_due_reminders('America/New_York')`));
const TZ = 'America/Indiana/Indianapolis';
// Sunday, March 21 2027, 10:30 AM in Indiana (daylight time since the 14th).
const serve = (await as('admin', `insert into volunteer_opportunities (title, starts_at, slots, reminders, location) values ('Greeter', '2027-03-21 10:30-04', 3, '{14d,7d,3d,1d,2h}', 'Front door') returning id`)).rows[0].id;
await q(`insert into volunteer_signups (opportunity_id, user_id, status, created_at) values ($1, $2, 'confirmed', '2027-03-09'), ($1, $3, 'asked', '2027-03-01'), ($1, $4, 'declined', '2027-03-01')`, [serve, U.alice, U.bob, U.admin]);
const due = async (t) => (await q(`select * from take_due_reminders($1, $2)`, [TZ, t])).rows;
const who = (rows) => rows.map((r) => ['alice', 'bob', 'admin'].find((n) => U[n] === r.user_id) + ':' + r.days + ':' + r.status).sort().join(' ');
ok('nothing before the first reminder', (await due('2027-03-07 18:59-05')).length === 0 && (await due('2027-03-07 18:50-05')).length === 0);
ok('two weeks before, at 7 PM: only who was on it then', who(await due('2027-03-07 19:01-05')) === 'bob:14:asked');
ok('a week before (after the clocks change), both', who(await due('2027-03-14 19:05-04')) === 'alice:7:confirmed bob:7:asked');
ok('not sent twice', (await due('2027-03-14 19:15-04')).length === 0);
ok('three days before', who(await due('2027-03-18 19:00-04')) === 'alice:3:confirmed bob:3:asked');
ok('one missed by more than three hours is left out', (await due('2027-03-20 22:30-04')).length === 0);
ok('two hours before', who(await due('2027-03-21 08:35-04')) === 'alice:0:confirmed bob:0:asked');
ok('nothing once it has begun', (await due('2027-03-21 10:31-04')).length === 0);
const meal = (await as('admin', `insert into events (title, starts_at, signup_enabled, reminders, remind_time) values ('Meal', '2027-05-02 12:30-04', true, '{3d,1d}', '09:00') returning id`)).rows[0].id;
await q(`insert into event_signups (event_id, user_id, created_at) values ($1, $2, '2027-04-20')`, [meal, U.alice]);
const mealDue = await due('2027-04-29 09:00-04');
ok('an event reminds who signed up, at the time chosen', mealDue.length === 1 && mealDue[0].kind === 'event' && mealDue[0].days === 3);
await q(`update events set starts_at = '2027-05-09 12:30-04' where id = $1`, [meal]);
ok('an event that moves is reminded about again', (await due('2027-05-06 09:10-04')).length === 1);
await q(`insert into tasks (title, due, reminders, created_by, assigned_to) values ('Cups', '2027-06-10', '{2d,0d}', $1, $2), ('Own', '2027-06-10', '{0d}', $1, null)`, [U.pastor, U.alice]);
ok('a task reminds who it was given to', (await due('2027-06-08 08:00-04')).map((r) => r.kind + (r.user_id === U.alice) + r.days).join() === 'tasktrue2');
await q(`update tasks set done_at = now() where title = 'Cups'`);
const onDay = await due('2027-06-10 08:02-04');
ok('on the day: the pastor’s own, not the one that is done', onDay.length === 1 && onDay[0].title === 'Own' && onDay[0].user_id === U.pastor && onDay[0].days === 0);
await q(`delete from tasks`);
await q(`delete from events where id = $1`, [meal]);
await q(`delete from volunteer_opportunities where id = $1`, [serve]);

// a phone that changes hands
await as('alice', `select register_push_token('ExponentPushToken[x]', 'android')`);
await as('bob', `select register_push_token('ExponentPushToken[x]', 'android')`);
ok('a phone belongs to who signed in last', (await q(`select user_id from push_tokens where token = 'ExponentPushToken[x]'`)).rows[0].user_id === U.bob);
await expectFail('a visitor registering a phone', () => as(null, `select register_push_token('y', 'ios')`));
}

// finances: who sees money, sorting, matching, and alerts
{
const cat = async (n) => (await q(`select id from finance_categories where name = $1`, [n])).rows[0].id;
ok('an admin isn’t shown the finances', !(await as('admin', `select my_permissions() p`)).rows[0].p.includes('finance') && (await as('admin', `select * from finance_categories`)).rows.length === 0);
ok('the pastor is', (await as('pastor', `select my_permissions() p`)).rows[0].p.length === 9 && (await as('pastor', `select * from finance_categories`)).rows.length === 12);
await as('admin', `update profiles set role = 'deacon' where id = $1`, [U.bob]);
ok('a deacon has an admin’s jobs, but no money', (await as('bob', `select my_permissions() p`)).rows[0].p.length === 7 && (await as('bob', `select is_admin() a`)).rows[0].a === true);
const treas = (await q(`select id from custom_roles where name = 'Treasurer'`)).rows[0].id;
await expectFail('a deacon making themselves treasurer', () => as('bob', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.bob, treas]));
await expectFail('an admin making a role that shows money', () => as('admin', `insert into custom_roles (name, permissions) values ('Sneaky', '{sermons,finance}')`));
const plain = (await as('admin', `insert into custom_roles (name, permissions) values ('Plain', '{sermons}') returning id`)).rows[0].id;
await as('admin', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.admin, plain]);
await expectFail('an admin adding money to a role they have', () => as('admin', `update custom_roles set permissions = '{sermons,budget}' where id = $1`, [plain]));
await expectFail('an admin swapping their role for the treasurer’s', () => as('admin', `update member_roles set role_id = $1 where user_id = $2`, [treas, U.admin]));
await expectFail('an admin deleting the treasurer role', () => as('admin', `delete from custom_roles where id = $1`, [treas]));
await as('admin', `delete from custom_roles where id = $1`, [plain]);
await as('pastor', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.bob, treas]);
ok('a deacon the pastor makes treasurer sees both', (await as('bob', `select my_permissions() p`)).rows[0].p.length === 9);
const viewer = (await as('pastor', `insert into custom_roles (name, permissions) values ('Budget', '{budget}') returning id`)).rows[0].id;
await as('pastor', `insert into member_roles (user_id, role_id) values ($1, $2)`, [U.alice, viewer]);

const bank = (await as('bob', `insert into finance_accounts (name, kind) values ('Checking', 'bank') returning id`)).rows[0].id;
const [util, office, tithes, tech] = await Promise.all(['Utilities', 'Office & supplies', 'Tithes & offerings', 'Technology & streaming'].map(cat));
await expectFail('a whole account number kept', () => as('bob', `insert into finance_accounts (name, last4) values ('x', '123456789')`));
const add = async (who, acct, date, amount, payee, extra = {}) => (await as(who, `insert into finance_transactions (account_id, date, amount, payee, category_id, external_id) values ($1, $2, $3, $4, $5, $6) returning *`, [acct, date, amount, payee, extra.cat ?? null, extra.ext ?? null])).rows[0];
const one = async (id) => (await q(`select * from finance_transactions where id = $1`, [id])).rows[0];
const duke1 = await add('bob', bank, '2026-11-05', -210.55, 'DUKE ENERGY 0093 WEB PMT');
ok('nothing fits yet: waiting to be sorted', duke1.category_id === null && !duke1.transfer && duke1.sorted_by === null);
await as('bob', `insert into finance_rules (match, category_id) values ('duke energy', $1)`, [util]);
ok('a new rule sorts what was waiting', (await one(duke1.id)).category_id === util && (await one(duke1.id)).sorted_by === 'rule');
ok('and what comes in later', (await add('bob', bank, '2026-12-05', -198.2, 'Duke Energy autopay')).category_id === util);
await as('bob', `insert into finance_rules (match, category_id) values ('duke energy church camp', $1)`, [office]);
ok('the longer rule wins', (await add('bob', bank, '2026-12-06', -20, 'DUKE ENERGY CHURCH CAMP')).category_id === office);
await expectFail('a rule to two places', () => as('bob', `insert into finance_rules (match, category_id, transfer) values ('zzz', $1, true)`, [office]));
const early = await add('bob', bank, '2026-12-12', -540.1, 'AMEX EPAYMENT ACH PMT');
ok('with no card here, paying it is an expense to sort', !early.transfer);
const card = (await as('bob', `insert into finance_accounts (name, kind, last4) values ('American Express', 'card', '1005') returning id`)).rows[0].id;
const paid = await add('bob', card, '2026-12-13', 540.1, 'AUTOPAY PAYMENT - THANK YOU');
ok('a payment arriving on the card isn’t income', (await one(paid.id)).transfer === true);
ok('and is matched with the bank’s side, so it isn’t an expense', (await one(early.id)).transfer === true && (await one(early.id)).pair_id === paid.id && (await one(paid.id)).pair_id === early.id);
const refund = await add('bob', card, '2026-12-14', 25, 'STAPLES REFUND');
ok('a refund on the card isn’t a payment', refund.transfer === false);
ok('the next payment to the card is known at the bank', (await add('bob', bank, '2027-01-12', -88, 'AMERICAN EXPRESS ACH PMT')).transfer === true);

// invoices
const inv = async (amount, date, category, extra = '') => (await as('bob', `insert into finance_receipts (payee, amount, date, category_id${extra ? ', transaction_id' : ''}) values ('Vendor', $1, $2, $3${extra ? `, '${extra}'` : ''}) returning id`, [amount, date, category])).rows[0].id;
const rec = async (id) => (await q(`select * from finance_receipts where id = $1`, [id])).rows[0];
const wait = await inv(312.4, '2026-12-01', tech);
ok('an invoice not paid yet waits', (await rec(wait)).transaction_id === null);
const cam = await add('bob', card, '2026-12-20', -312.4, 'B&H PHOTO');
ok('the payment finds its invoice, and takes its category', (await rec(wait)).transaction_id === cam.id && (await one(cam.id)).category_id === tech);
await add('bob', card, '2026-12-20', -50, 'A STORE'); await add('bob', card, '2026-12-21', -50, 'B STORE');
const two = await inv(50, '2026-12-20', null);
ok('two it could be: left for a person', (await rec(two)).transaction_id === null);
await as('bob', `update finance_receipts set transaction_id = null, auto = false where id = $1`, [wait]);
ok('taken off by hand stays off', (await rec(wait)).transaction_id === null);

// the budget
await as('bob', `insert into finance_transactions (account_id, date, amount, payee, category_id) values ($1, '2026-12-07', 4200, 'DEPOSIT', $2)`, [bank, tithes]);
const sum = (await as('alice', `select * from finance_summary(2026)`)).rows;
const tot = (c) => sum.filter((r) => r.category_id === c).reduce((n, r) => n + Number(r.total), 0);
ok('a budget viewer sees totals, without the card payments', Math.abs(tot(util) + 408.75) < 0.001 && tot(tithes) === 4200 && !sum.some((r) => Math.abs(Number(r.total)) === 540.1));
ok('but no transactions, gifts, invoices or accounts', (await Promise.all(['transactions', 'gifts', 'receipts', 'accounts', 'rules'].map((t) => as('alice', `select * from finance_${t}`)))).every((r) => r.rows.length === 0));
ok('and can’t change the plan', (await as('alice', `update finance_categories set name = 'x' returning id`)).rows.length === 0);
await expectFail('a budget viewer setting an amount', () => as('alice', `insert into finance_budgets (category_id, year, amount) values ($1, 2026, 1)`, [util]));
await expectFail('an admin reading the budget', () => as('admin', `select * from finance_summary(2026)`));
await expectFail('a visitor reading the budget', () => as(null, `select * from finance_summary(2026)`));

// what the server brings in
await expectFail('a treasurer writing the bank’s side', () => as('bob', `select finance_take_transactions('[]', '{}', false)`));
ok('nor can anyone read the bank links', (await as('pastor', `select * from finance_links`)).rows.length === 0 && (await as('pastor', `select * from finance_link_sessions`)).rows.length === 0);
await as('bob', `insert into finance_accounts (name, kind, external_id) values ('Linked card', 'card', 'plaid-1')`);
const take = async (rows, gone = [], quiet = false) => { await db.exec(`select set_config('request.jwt.claim.sub', '', false)`); return (await q(`select finance_take_transactions($1, $2, $3) n`, [JSON.stringify(rows), gone, quiet])).rows[0].n; };
const today = (await q(`select (now() at time zone 'America/Indiana/Indianapolis')::date::text d`)).rows[0].d;
ok('a pending purchase comes in', (await take([{ account: 'plaid-1', id: 'p1', date: today, amount: -12.5, payee: 'KROGER', pending: true }])) === 1);
const kid = (await q(`select id from finance_transactions where external_id = 'p1'`)).rows[0].id;
await as('bob', `update finance_transactions set category_id = $1, sorted_by = 'person', amount = -1 where id = $2`, [office, kid]);
ok('the bank’s amount can’t be changed by hand', Number((await one(kid)).amount) === -12.5 && (await one(kid)).category_id === office);
ok('when it goes through it is the same one, still sorted', (await take([{ account: 'plaid-1', id: 'p2', was: 'p1', date: today, amount: -13.1, payee: 'Kroger', pending: false }], ['p1'])) === 0 && (await one(kid)).external_id === 'p2' && (await one(kid)).category_id === office && Number((await one(kid)).amount) === -13.1);
ok('coming in twice changes nothing', (await take([{ account: 'plaid-1', id: 'p2', date: today, amount: -13.1, payee: 'Kroger', pending: false }])) === 0);
await take([{ account: 'plaid-1', id: 'cp', date: '2026-10-01', amount: 77, payee: 'American Express', card_payment: true }]);
ok('a card payment the bank names is one', (await q(`select transfer from finance_transactions where external_id = 'cp'`)).rows[0].transfer === true);
await q(`update finance_accounts set from_date = '2026-09-01' where external_id = 'plaid-1'`);
ok('nothing comes in from before a linked account’s start', (await take([{ account: 'plaid-1', id: 'early', date: '2026-08-31', amount: -5, payee: 'X' }])) === 0);
await q(`update finance_accounts set from_date = null`);
ok('the bank’s transactions can’t be deleted', (await as('bob', `delete from finance_transactions where id = $1 returning id`, [kid])).rows.length === 0);
const gifts = async (rows, quiet = false) => (await q(`select finance_take_gifts($1, $2) n`, [JSON.stringify(rows), quiet])).rows[0].n;
const g = (id, amount, x = {}) => ({ id, date: today, amount, fee: 1, refunded: 0, fund: '', name: 'Anne Reed', email: 'a@x.org', note: '', ...x });
ok('gifts come in', (await gifts([g('ch_1', 100, { fund: 'Missions' }), g('ch_2', 50)])) === 2);
await as('bob', `update finance_gifts set fund = 'Building' where external_id = 'ch_2'`);
ok('a refund changes the gift and keeps the fund typed in', (await gifts([g('ch_2', 20, { refunded: 30, fund: 'General' })])) === 0 && (await q(`select fund, amount from finance_gifts where external_id = 'ch_2'`)).rows.every((r) => r.fund === 'Building' && Number(r.amount) === 20));

// alerts
const alerts = async (t) => (await db.exec(`select set_config('request.jwt.claim.sub', '', false)`), await q(`select * from take_finance_alerts('America/Indiana/Indianapolis', $1)`, [t ?? new Date()])).rows;
const text = (rows, who) => rows.filter((r) => r.user_id === U[who]).map((r) => `${r.kind} ${r.n} ${Number(r.total)}`).sort().join(', ');
await expectFail('a treasurer taking the alerts', () => as('bob', `select * from take_finance_alerts('UTC')`));
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
await q(`update finance_transactions set alerted_at = now() where external_id is distinct from 'p2'`);
await as('bob', `insert into finance_alert_prefs (gift) values (false)`);
await as('bob', `insert into finance_gifts (date, amount, method) values ($1, 40, 'cash')`, [today]);
await take([{ account: 'plaid-1', id: 'old', date: '2020-01-01', amount: -9, payee: 'OLD', pending: false }]);
await take([{ account: 'plaid-1', id: 'q', date: today, amount: -7, payee: 'QUIET', pending: false }], [], true);
const first = await alerts();
ok('the pastor hears of the gifts (as one message) and the purchase', text(first, 'pastor') === 'expense 1 13.1, gift 3 160');
ok('someone who turned gifts off hears only the purchase', text(first, 'bob') === 'expense 1 13.1');
ok('no one else hears anything', first.every((r) => r.user_id === U.pastor || r.user_id === U.bob));
ok('no giver’s name goes out', !JSON.stringify(first).includes('Anne'));
ok('each goes out once', (await alerts()).length === 0);
await as('bob', `update finance_alert_prefs set min_amount = 100`);
await as('pastor', `insert into finance_gifts (date, amount) values ($1, 5)`, [today]);
await take([{ account: 'plaid-1', id: 'r', date: today, amount: -99, payee: 'SMALL', pending: false }, { account: 'plaid-1', id: 's', date: today, amount: -300, payee: 'BIG', pending: false }]);
const next = await alerts();
ok('only purchases over the amount chosen', text(next, 'bob') === 'expense 1 300' && text(next, 'pastor') === 'expense 2 399');
const y = Number(today.slice(0, 4));
await as('bob', `insert into finance_budgets (category_id, year, amount, per) values ($1, $2, 10, 'month')`, [office, y]);
ok('over the month’s budget: told once', text(await alerts(), 'bob') === 'over 1 10' && (await alerts()).length === 0);
// subcategories
const part = async (name, parent, kind = 'expense') => (await as('bob', `insert into finance_categories (name, kind, parent_id) values ($1, $2, $3) returning id`, [name, kind, parent])).rows[0].id;
const gas = await part('Gas', util);
const otherA = await part('Other', util), otherB = await part('Other', tech);
ok('two categories may each have an “Other”', otherA !== otherB);
await expectFail('the same subcategory twice', () => part('Gas', util));
await expectFail('a subcategory in a subcategory', () => part('Pilot light', gas));
await expectFail('an income subcategory of spending', () => part('Rebates', util, 'income'));
await expectFail('a category with parts put into another', () => as('bob', `update finance_categories set parent_id = $1 where id = $2`, [office, util]));
await expectFail('a category inside itself', () => as('bob', `update finance_categories set parent_id = id where id = $1`, [office]));
ok('a budget viewer can’t move one', (await as('alice', `update finance_categories set parent_id = null where id = $1 returning id`, [gas])).rows.length === 0);
await expectFail('or add one', () => as('alice', `insert into finance_categories (name, kind, parent_id) values ('x', 'expense', $1)`, [util]));
await as('bob', `insert into finance_budgets (category_id, year, amount, per) values ($1, $2, 100, 'year'), ($3, $2, 1000, 'year')`, [util, y, gas]);
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
await q(`delete from finance_transactions where category_id = $1`, [util]);
await as('bob', `insert into finance_transactions (account_id, date, amount, payee, category_id) values ($1, $2, -60, 'CITY GAS', $3)`, [bank, today, gas]);
ok('a subcategory within its category’s budget: no alert', !text(await alerts(), 'bob').includes('over'));
await as('bob', `insert into finance_transactions (account_id, date, amount, payee, category_id) values ($1, $2, -55, 'WATER WORKS', $3)`, [bank, today, util]);
ok('over a category’s budget, counting its subcategories', text(await alerts(), 'bob').includes('over 1 100'));
await as('bob', `update finance_budgets set amount = 10 where category_id = $1`, [gas]);
ok('over a subcategory’s own, said with its category', (await alerts()).some((r) => r.kind === 'over' && r.label === 'Utilities: Gas'));
// how often
await as('bob', `update finance_budgets set per = 'once'`);
await expectFail('an amount every so often', () => as('bob', `update finance_budgets set per = 'sometimes'`));
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
const spent = async (per, amount, days) => {
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
  await q(`delete from finance_over_sends`); await q(`delete from finance_budgets`); await q(`delete from finance_transactions where category_id = $1 or category_id = $2`, [util, gas]);
  for (const [d, a] of days) await q(`insert into finance_transactions (account_id, date, amount, payee, category_id, alerted_at) values ($1, $2, $3, 'X', $4, now())`, [bank, d, a, gas]);
  await q(`insert into finance_budgets (category_id, year, amount, per) values ($1, 2031, $2, $3)`, [util, amount, per]);
  return (await alerts(new Date('2031-08-20T12:00:00Z'))).filter((r) => r.kind === 'over' && r.user_id === U.bob).map((r) => `${Number(r.total)} ${r.account}`).join();
};
ok('weekly: a month’s worth of it', (await spent('week', 12, [['2031-08-02', -53]])) === '52 month' && (await spent('2weeks', 24, [['2031-08-02', -51]])) === '');
ok('quarterly: over the quarter, not before it', (await spent('quarter', 100, [['2031-07-02', -60], ['2031-08-02', -60]])) === '100 quarter' && (await spent('quarter', 100, [['2031-06-30', -60], ['2031-08-02', -60]])) === '');
ok('twice a year: over the half', (await spent('half', 100, [['2031-07-02', -60], ['2031-08-02', -60]])) === '100 half of the year' && (await spent('half', 100, [['2031-06-30', -60], ['2031-08-02', -60]])) === '');
ok('one time: over the year', (await spent('once', 100, [['2031-01-02', -60], ['2031-08-02', -60]])) === '100 year');
await expectFail('someone choosing alerts for another person', () => as('bob', `insert into finance_alert_prefs (user_id) values ($1)`, [U.alice]));

ok('files: treasurers only', (await as('bob', `insert into storage.objects (bucket_id, name) values ('finance', 'x/inv.pdf') returning id`)).rows.length === 1 && (await as('admin', `select * from storage.objects where bucket_id = 'finance'`)).rows.length === 0 && (await as('alice', `select * from storage.objects where bucket_id = 'finance'`)).rows.length === 0);
await expectFail('an admin putting a file there', () => as('admin', `insert into storage.objects (bucket_id, name) values ('finance', 'y')`));
await as('admin', `delete from member_roles where user_id = $1 and role_id = $2`, [U.bob, treas]);
ok('without the role it is all gone again', (await as('bob', `select * from finance_transactions`)).rows.length === 0 && (await as('bob', `select * from finance_alert_prefs`)).rows.length === 1);
ok('and no more alerts', (await gifts([g('ch_9', 10)])) === 1 && (await alerts()).every((r) => r.user_id === U.pastor));
await as('admin', `update profiles set role = 'member' where id = $1`, [U.bob]);
}

// pictures of handwritten notes
{
const eve = (await q(`select role, approved from profiles where id = $1`, [U.eve])).rows[0];
const put = (who, folder, f) => as(who, `insert into storage.objects (bucket_id, name) values ('note-photos', $1) returning id`, [`${U[folder]}/${f}`]);
const see = async (who) => (await as(who, `select * from storage.objects where bucket_id = 'note-photos'`)).rows.length;
await put('alice', 'alice', 'p1');
ok('a member keeps a picture of their notes', (await see('alice')) === 1);
ok('nobody else sees it, not even the pastor', (await see('pastor')) === 0 && (await see('admin')) === 0 && (await see('bob')) === 0);
await expectFail('putting a picture in someone else’s folder', () => put('bob', 'alice', 'p2'));
await as('bob', `delete from storage.objects where bucket_id = 'note-photos'`);
await expectFail('moving a picture into someone else’s folder', () => as('alice', `update storage.objects set name = $1 where bucket_id = 'note-photos'`, [`${U.bob}/p1`]));
ok('or deletes it', (await see('alice')) === 1);
await expectFail('a visitor adding one', () => put(null, 'alice', 'p3'));
await as('pastor', `update profiles set role = 'member', approved = false where id = $1`, [U.eve]);
await expectFail('someone waiting for approval adding one', () => put('eve', 'eve', 'p1'));
await as('pastor', `update profiles set role = 'guest' where id = $1`, [U.eve]);
await put('eve', 'eve', 'p1');
await q(`insert into storage.objects (bucket_id, name) select 'note-photos', $1 || '/x' || g from generate_series(1, 199) g`, [U.eve]);
await expectFail('a guest going past 200', () => put('eve', 'eve', 'p2'));
await as('alice', `delete from storage.objects where bucket_id = 'note-photos'`);
await q(`delete from storage.objects where bucket_id = 'note-photos'`);
await as('pastor', `update profiles set role = $2, approved = $3 where id = $1`, [U.eve, eve.role, eve.approved]);
const id = '55555555-5555-4555-8555-555555555555';
const save = (photos) => as('alice', `insert into notes (id, title${photos === undefined ? '' : ', photos'}) values ($1, 'Sunday'${photos === undefined ? '' : ', $2'}) on conflict (id) do update set title = excluded.title${photos === undefined ? '' : ', photos = excluded.photos'}`, photos === undefined ? [id] : [id, photos]);
const has = async () => (await q(`select photos from notes where id = $1`, [id])).rows[0].photos?.length ?? null;
await save('[{"id":"p1"}]');
await save();
await save(null);
ok('an older app saving the note keeps its pictures', (await has()) === 1);
await save('[]');
ok('and taking the last one off works', (await has()) === 0);
await q(`delete from notes where id = $1`, [id]);
}

// deleting an account that is waiting for approval
{
const id = '00000000-0000-0000-0000-0000000000d1';
await q(`insert into auth.users values ($1, 'twice@x.org', '{"full_name":"Twice"}')`, [id]);
const there = async (x) => (await q(`select (select count(*) from auth.users where id = $1)::int + (select count(*) from profiles where id = $1)::int n`, [x])).rows[0].n;
await expectFail('a visitor deleting a waiting account', () => as(null, `select delete_waiting_account($1)`, [id]));
await expectFail('a member deleting a waiting account', () => as('alice', `select delete_waiting_account($1)`, [id]));
await expectFail('an admin deleting a member', () => as('admin', `select delete_waiting_account($1)`, [U.alice]));
await expectFail('an admin deleting the pastor', () => as('admin', `select delete_waiting_account($1)`, [U.pastor]));
await expectFail('an admin deleting themselves here', () => as('admin', `select delete_waiting_account($1)`, [U.admin]));
await q(`update profiles set role = 'guest' where id = $1`, [id]);
await expectFail('an admin deleting a guest', () => as('admin', `select delete_waiting_account($1)`, [id]));
await q(`update profiles set role = 'member' where id = $1`, [id]);
ok('until then it is all there', (await there(id)) === 2 && (await there(U.alice)) === 2);
await as('admin', `select delete_waiting_account($1)`, [id]);
ok('an admin deletes a waiting account, sign-in and all', (await there(id)) === 0);
await expectFail('deleting it twice', () => as('admin', `select delete_waiting_account($1)`, [id]));
}

// deleting an account
await expectFail('anonymous visitor deleting an account', () => as(null, `select delete_my_account()`));
await expectFail('the only pastor deleting their account', () => as('pastor', `select delete_my_account()`));
await as('bob', `insert into prayer_requests (body) values ('Pray for my exam next week')`);
await as('bob', `insert into notes (id, title) values ('44444444-4444-4444-8444-444444444444', 'Bob note')`);
await as('bob', `select delete_my_account()`);
ok('deleted account removes the sign-in and profile', (await q(`select count(*)::int n from auth.users where id = $1`, [U.bob])).rows[0].n === 0 && (await q(`select count(*)::int n from profiles where id = $1`, [U.bob])).rows[0].n === 0);
ok('deleted account removes their notes and prayer requests', (await q(`select count(*)::int n from notes where user_id = $1`, [U.bob])).rows[0].n === 0 && (await q(`select count(*)::int n from prayer_requests where user_id = $1`, [U.bob])).rows[0].n === 0);
ok('deleted account removes their synced reading progress', (await q(`select count(*)::int n from member_state where user_id = $1`, [U.bob])).rows[0].n === 0);
ok('other members are untouched', (await q(`select count(*)::int n from profiles`)).rows[0].n === 5);

ok('what a treasurer entered stays, without their name', (await q(`select count(*)::int n from finance_accounts`)).rows[0].n === 3 && (await q(`select count(*)::int n from finance_transactions where created_by is not null`)).rows[0].n === 0);

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
