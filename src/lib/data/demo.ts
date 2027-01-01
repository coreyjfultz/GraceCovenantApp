/**
 * Demo backend — the whole app works with sample data until Supabase is connected.
 * Anything you add while trying the app is saved on this device only.
 */
import { parseLocalDate, toYMD } from '../format';
import { MONEY, showsMoney } from '../permissions';
import { getJSON, setJSON } from '../storage';
import type {
  AttendanceService, Backend, ChurchEvent, Household, HouseholdMember, CustomRole, MemberRole, Permission, Conversation, EventSignup, LiveDestination, LiveSettings, Message, MessageReport, PrayerRequest, Profile, Resource, Role, Sermon, ServeStatus, SupplyNeed, SupplyPledge, Task, VolunteerOpportunity,
} from './types';

const ME = 'demo-me';
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

/** Live streaming settings in the demo (kept in memory). */
const demoLive: { settings: LiveSettings; destinations: LiveDestination[] } = {
  settings: { title: 'Lord’s Day Worship', ingest_url: 'rtmp://192.168.1.50:1935', playback_url: '', room_url: 'http://192.168.1.50:8889/room', stream_key: 'demo0stream0key0not0real0', shown: false, updated_at: new Date().toISOString() },
  destinations: [],
};

/** Custom roles in the demo (kept on this device). */
let demoRoles: { roles: CustomRole[]; given: MemberRole[] } = {
  roles: [{ id: 'role-sound', name: 'Sound & livestream team', permissions: ['livestream', 'sermons'] }, { id: 'role-treasurer', name: 'Treasurer', permissions: ['finance'] }],
  given: [],
};
let rolesLoaded = false;
const loadRoles = async () => {
  if (rolesLoaded) return;
  rolesLoaded = true;
  demoRoles = await getJSON('demo-roles', demoRoles);
};
const saveRoles = () => setJSON('demo-roles', demoRoles);
const ALL_PERMISSIONS: Permission[] = ['sermons', 'events', 'serving', 'resources', 'livestream', 'directory', 'attendance', 'finance', 'budget'];

function at(daysFromToday: number, hh: number, mm = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}
function nextWeekday(day: number, hh: number, mm = 0, weeksAhead = 0) {
  const d = new Date();
  const diff = (day - d.getDay() + 7) % 7 + weeksAhead * 7;
  return at(diff, hh, mm);
}
const ymd = (iso: string) => iso.slice(0, 10);

type DB = {
  role: Role;
  profiles: Profile[];
  sermons: Sermon[];
  events: (ChurchEvent & { signups: EventSignup[] })[];
  opportunities: (VolunteerOpportunity & { signups: DemoSignup[] })[];
  supplies: (Omit<SupplyNeed, 'pledges' | 'pledged' | 'received' | 'my_pledge'> & { pledges: Omit<SupplyPledge, 'name'>[] })[];
  prayers: (PrayerRequest & { prayedBy: string[] })[];
  conversations: (Conversation & { members: string[]; created_by: string })[];
  messages: Message[];
  reads: Record<string, string>;
  resources: Resource[];
  blocks: string[]; // people I've blocked
  reports: (MessageReport & { open: boolean })[];
  households: Household[];
  attendance: AttendanceService[];
  tasks: Task[];
};

type DemoSignup = { user_id: string; status: ServeStatus; assigned: boolean };
const signed = (user_id: string): DemoSignup => ({ user_id, status: 'confirmed', assigned: false });

function seed(): DB {
  const profiles: Profile[] = [
    { id: ME, full_name: 'You (demo)', role: 'pastor', approved: true, email: 'you@example.org' },
    { id: 'p-pastor', full_name: 'Pastor Daniel Hughes', role: 'pastor', approved: true },
    { id: 'p-admin', full_name: 'Sarah Whitfield', role: 'admin', approved: true },
    { id: 'p-1', full_name: 'Thomas Reed', role: 'member', approved: true },
    { id: 'p-2', full_name: 'Margaret Ellis', role: 'member', approved: true },
    { id: 'p-3', full_name: 'James Carter', role: 'member', approved: true },
    { id: 'p-4', full_name: 'Ruth Bennett', role: 'member', approved: true },
    { id: 'p-5', full_name: 'Samuel Price', role: 'member', approved: false },
  ];
  const lastSunday = (weeksBack: number) => {
    const d = new Date();
    d.setDate(d.getDate() - d.getDay() - weeksBack * 7);
    return ymd(d.toISOString());
  };
  const sermons: Sermon[] = [
    { id: 's1', title: 'The Lord Is My Shepherd', preacher: 'Pastor Daniel Hughes', preached_on: lastSunday(0), series: 'Psalms of Comfort', scripture: 'Psalm 23', description: 'The tender care of the Good Shepherd for His flock.', outline: 'David, the shepherd king, sings of the Shepherd who keeps him.\nI. The Shepherd’s Provision — vv. 1–3\n   A. He supplies: “I shall not want” — v. 1\n   B. He gives rest — v. 2\n   C. He restores and leads — v. 3; compare John 10:11\nII. The Shepherd’s Presence — v. 4\n   Not “around” the valley, but through it — Isaiah 43:2\nIII. The Shepherd’s Promise — vv. 5–6\n   A. A table prepared — v. 5\n   B. Goodness and mercy, all my days — v. 6\nApplication: Is the Lord your shepherd? (John 10:14)' },
    { id: 's0', title: 'Spurgeon Sermon No. 192 (sample recording)', preacher: 'C. H. Spurgeon', preached_on: '1858-05-09', series: 'Classic Sermons', description: 'A public-domain LibriVox recording of one of Spurgeon’s May 1858 sermons, included so you can try the sermon player. Your own sermons will appear here once uploaded.', audio_url: 'https://archive.org/download/spurgeons_sermons_librivox/sermon_0192_spurgeon_64kb.mp3' },
    { id: 's2', title: 'Justified by Faith', preacher: 'Pastor Daniel Hughes', preached_on: lastSunday(1), series: 'Romans', scripture: 'Romans 5:1–11', description: 'Peace with God through our Lord Jesus Christ.', outline: 'I. Peace with God — v. 1\nII. Access into grace — v. 2\nIII. Joy in tribulation — vv. 3–5\nIV. Love proved at the cross — vv. 6–8\nV. Saved from wrath — vv. 9–11' },
    { id: 's3', title: 'A Mighty Fortress', preacher: 'Elder Thomas Reed', preached_on: lastSunday(2), series: 'Psalms of Comfort', scripture: 'Psalm 46', description: 'God our refuge and strength.' },
    { id: 's4', title: 'No Condemnation', preacher: 'Pastor Daniel Hughes', preached_on: lastSunday(3), series: 'Romans', scripture: 'Romans 8:1–4' },
  ];
  const events: DB['events'] = [
    { id: 'e1', title: 'Church Fellowship Meal', description: 'Bring a dish to share after morning worship. All are welcome!', location: 'Fellowship Hall', category: 'Fellowship', starts_at: nextWeekday(0, 12, 30, 1), ends_at: nextWeekday(0, 14, 0, 1), signup_enabled: true, capacity: 120, signups: [] },
    { id: 'e2', title: "Men's Breakfast", description: 'Breakfast and a study in Proverbs.', location: 'Fellowship Hall', category: "Men's Ministry", starts_at: nextWeekday(6, 8, 0), ends_at: nextWeekday(6, 9, 30), signup_enabled: true, capacity: 40, signups: [] },
    { id: 'e3', title: "Ladies' Bible Study", description: 'Studying the book of Ruth.', location: 'Room 4', category: "Women's Ministry", starts_at: nextWeekday(2, 10, 0), signup_enabled: false, signups: [] },
    { id: 'e4', title: 'Hymn Sing', description: 'An evening of congregational singing from the church hymnal.', location: 'Sanctuary', category: 'Worship', starts_at: nextWeekday(5, 18, 30, 1), signup_enabled: false, signups: [] },
    { id: 'e5', title: "Members' Meeting", location: 'Sanctuary', category: 'Church Business', starts_at: nextWeekday(0, 18, 0, 2), signup_enabled: false, signups: [] },
  ];
  const opportunities: DB['opportunities'] = [
    { id: 'v1', title: 'Nursery (Morning Worship)', ministry: 'Children', description: 'Care for infants and toddlers during the service.', starts_at: nextWeekday(0, 10, 30), slots: 2, signups: [signed('p-4')], series_id: 's-nursery', others: [] },
    { id: 'v1b', title: 'Nursery (Morning Worship)', ministry: 'Children', description: 'Care for infants and toddlers during the service.', starts_at: nextWeekday(0, 10, 30, 1), slots: 2, signups: [], series_id: 's-nursery', others: [] },
    { id: 'v2', title: 'Greeter', ministry: 'Hospitality', starts_at: nextWeekday(0, 10, 15), slots: 3, signups: [], others: [] },
    { id: 'v3', title: 'Fellowship Meal Setup', ministry: 'Hospitality', starts_at: nextWeekday(0, 12, 0, 1), slots: 6, signups: [signed('p-1'), signed('p-2')], others: [] },
    { id: 'v4', title: 'Building Clean-up Day', ministry: 'Facilities', description: 'Bring gloves! Lunch provided.', starts_at: nextWeekday(6, 9, 0, 1), slots: 12, signups: [signed('p-3')], others: [] },
  ];
  const supplies: DB['supplies'] = [
    { id: 'n1', title: 'Paper towels', unit: 'rolls', quantity: 12, ministry: 'Facilities', closed: false, created_at: at(-3, 9), pledges: [{ id: 'sp1', need_id: 'n1', user_id: 'p-2', quantity: 6, created_at: at(-2, 10) }] },
    { id: 'n2', title: 'Coffee for the fellowship hour', details: 'Ground, regular or decaf.', unit: 'cans', quantity: 4, ministry: 'Hospitality', closed: false, created_at: at(-2, 9), pledges: [] },
    { id: 'n3', title: 'Communion cups', details: 'Boxes of 1,000, the plastic kind that fits our trays.', unit: 'boxes', quantity: 2, closed: false, created_at: at(-1, 9), pledges: [] },
  ];
  const prayers: DB['prayers'] = [
    { id: 'pr1', user_id: 'p-2', author_name: 'Margaret Ellis', body: 'Please pray for my mother who is recovering from surgery.', visibility: 'public', is_anonymous: false, status: 'open', hidden: false, prayed_count: 7, prayedBy: [], created_at: at(-1, 9) },
    { id: 'pr2', user_id: 'p-1', author_name: null, body: 'Pray for wisdom in a difficult decision at work.', visibility: 'public', is_anonymous: true, status: 'open', hidden: false, prayed_count: 3, prayedBy: [], created_at: at(-2, 15) },
    { id: 'pr3', user_id: 'p-3', author_name: 'James Carter', body: 'Praise God — my brother came to faith this week!', visibility: 'public', is_anonymous: false, status: 'answered', answer_note: 'He will be baptized next month.', hidden: false, prayed_count: 12, prayedBy: [], created_at: at(-6, 11) },
    { id: 'pr4', user_id: 'p-4', author_name: 'Ruth Bennett', body: 'A private family matter — would appreciate a call from the pastor.', visibility: 'pastor', is_anonymous: false, status: 'open', hidden: false, prayed_count: 0, prayedBy: [], created_at: at(0, 8) },
  ];
  const conversations: DB['conversations'] = [
    { id: 'g-men', kind: 'group', name: "Men's Group", description: 'Iron sharpens iron (Proverbs 27:17).', is_public: true, members: [ME, 'p-pastor', 'p-1', 'p-3'], created_by: 'p-admin' },
    { id: 'g-women', kind: 'group', name: "Women's Group", description: 'Titus 2 fellowship and study.', is_public: true, members: ['p-admin', 'p-2', 'p-4'], created_by: 'p-admin' },
    { id: 'g-choir', kind: 'group', name: 'Choir & Music', description: 'Rehearsal times and music for Sunday.', is_public: true, members: [ME, 'p-2'], created_by: 'p-admin' },
    { id: 'g-deacons', kind: 'group', name: 'Deacons', description: 'Private group for the diaconate.', is_public: false, members: ['p-pastor', 'p-1'], created_by: 'p-pastor' },
    { id: 'd-1', kind: 'direct', name: '', members: [ME, 'p-pastor'], created_by: 'p-pastor' },
  ];
  const messages: Message[] = [
    { id: uid(), conversation_id: 'g-men', sender_id: 'p-pastor', body: 'Brothers — breakfast is Saturday at 8. We will be in Proverbs 3.', created_at: at(-1, 19) },
    { id: uid(), conversation_id: 'g-men', sender_id: 'p-1', body: "I'll bring the coffee.", created_at: at(-1, 19, 20) },
    { id: uid(), conversation_id: 'g-choir', sender_id: 'p-2', body: 'We are singing hymn 1 (Old Hundredth) on Sunday. Practice with the app accompaniment!', created_at: at(-2, 12) },
    { id: uid(), conversation_id: 'd-1', sender_id: 'p-pastor', body: 'Welcome to the new church app! Let me know if you need anything.', created_at: at(-3, 10) },
  ];
  const resources: Resource[] = [
    { id: 'r1', title: 'Statement of Faith', category: 'About Our Church', url: 'https://example.org/beliefs', description: 'What we believe and teach.' },
    { id: 'r2', title: 'New Members Class', category: 'About Our Church', url: 'https://example.org/membership' },
    { id: 'r3', title: 'Blue Letter Bible', category: 'Bible Study Tools', url: 'https://www.blueletterbible.org', description: 'Concordance, lexicons and commentaries.' },
    { id: 'r4', title: 'Christian Classics Ethereal Library', category: 'Bible Study Tools', url: 'https://www.ccel.org', description: 'Thousands of public-domain Christian books.' },
    { id: 'r5', title: 'The Spurgeon Center', category: 'Sermons & Teaching', url: 'https://www.spurgeon.org', description: "Spurgeon's sermons, with search." },
    { id: 'r6', title: 'Monergism', category: 'Sermons & Teaching', url: 'https://www.monergism.com', description: 'Reformed books, articles and Puritan works.' },
    { id: 'r7', title: 'Family Worship Guide', category: 'Family Worship', url: 'https://example.org/family-worship' },
  ];
  return { role: 'pastor', profiles, sermons, events, opportunities, supplies, prayers, conversations, messages, reads: {}, resources, blocks: [], reports: [], tasks: seedTasks(), ...seedDirectory() };
}

function seedTasks(): Task[] {
  const task = (id: string, title: string, list: string, day: number | null, more: Partial<Task> = {}): Task => ({
    id, title, list, notes: '', due: day == null ? null : toYMD(new Date(at(day, 12))), reminders: ['0d'], remind_time: '08:00', repeat: 'none', created_by: ME, assigned_to: null, done_at: null, created_at: at(-2, 9), ...more,
  });
  return [
    task('t1', 'Send the bulletin to the printer', 'Church', 0, { repeat: 'weekly' }),
    task('t2', 'Outline Romans 6:1–11', 'Sermon', 1),
    task('t3', 'Order communion cups', 'Church', 5, { assigned_to: 'p-1', reminders: ['3d', '1d'], notes: 'Two boxes, the plastic kind that fits our trays.' }),
    task('t4', 'Fix the back gate', 'Home', null),
    task('t5', 'Look over the missions budget', 'Church', 3, { created_by: 'p-pastor', assigned_to: ME }),
  ];
}


/** Sample families for the church directory, and some weeks of attendance (docs/DIRECTORY.md). */
function seedDirectory(): Pick<DB, 'households' | 'attendance'> {
  const now = new Date().toISOString();
  const person = (household_id: string, id: string, first_name: string, last_name: string, relation: HouseholdMember['relation'], sort: number, more: Partial<HouseholdMember> = {}): HouseholdMember => ({
    id, household_id, first_name, last_name, relation, status: 'member', birth_date: null, phone: '', email: '', member_id: null, archived: false, sort, ...more,
  });
  const family = (id: string, name: string, address: string, phone: string, members: HouseholdMember[]): Household => ({ id, name, address, phone, email: '', notes: '', archived: false, members, updated_at: now });
  const month = String(new Date().getMonth() + 1).padStart(2, '0');
  const households: Household[] = [
    family('h-reed', 'The Reed family', '14 Oak Lane', '555-0142', [
      person('h-reed', 'm-tom', 'Thomas', 'Reed', 'head', 0, { member_id: 'p-1', birth_date: '1981-02-14' }),
      person('h-reed', 'm-anne', 'Anne', 'Reed', 'wife', 1, { birth_date: '1984-06-11' }),
      person('h-reed', 'm-ben', 'Benjamin', 'Reed', 'son', 2, { birth_date: '2016-03-02' }),
      person('h-reed', 'm-lucy', 'Lucy', 'Reed', 'daughter', 3, { birth_date: `2019-${month}-21` }),
    ]),
    family('h-ellis', 'Margaret Ellis', '3 Church Street', '555-0117', [person('h-ellis', 'm-margaret', 'Margaret', 'Ellis', 'head', 0, { member_id: 'p-2', birth_date: '1950-11-28' })]),
    family('h-carter', 'The Carter family', '220 Mill Road', '555-0190', [
      person('h-carter', 'm-james', 'James', 'Carter', 'head', 0, { member_id: 'p-3' }),
      person('h-carter', 'm-elizabeth', 'Elizabeth', 'Carter', 'wife', 1),
      person('h-carter', 'm-caleb', 'Caleb', 'Carter', 'son', 2, { birth_date: '2012-01-15' }),
    ]),
    family('h-bennett', 'Ruth Bennett', '8 Elm Court', '555-0123', [person('h-bennett', 'm-ruth', 'Ruth', 'Bennett', 'head', 0, { member_id: 'p-4' })]),
    family('h-price', 'The Price family', '41 Hill Street', '', [
      person('h-price', 'm-samuel', 'Samuel', 'Price', 'head', 0, { status: 'attender', member_id: 'p-5' }),
      person('h-price', 'm-hannah', 'Hannah', 'Price', 'wife', 1, { status: 'attender' }),
    ]),
    family('h-okafor', 'The Okafor family', '', '', [
      person('h-okafor', 'm-david', 'David', 'Okafor', 'head', 0, { status: 'visitor' }),
      person('h-okafor', 'm-grace', 'Grace', 'Okafor', 'wife', 1, { status: 'visitor' }),
    ]),
  ];
  const day = (back: number, weekday: number) => {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() - weekday + 7) % 7) - back * 7);
    return ymd(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString());
  };
  const everyone = households.flatMap((h) => h.members.map((m) => m.id));
  const attendance: AttendanceService[] = [];
  // Last Lord's Day is week 1 (this week's may not have happened yet).
  for (let w = 1; w <= 8; w++) {
    const present = everyone.filter((id) => {
      if (id.startsWith('m-') && ['m-james', 'm-elizabeth', 'm-caleb'].includes(id)) return w > 3; // not seen the last three weeks
      if (['m-david', 'm-grace'].includes(id)) return w === 1; // visited once
      if (['m-samuel', 'm-hannah'].includes(id)) return w % 2 === 1;
      return true;
    });
    attendance.push({ id: `a-am-${w}`, date: day(w, 0), kind: 'lords-day-am', title: '', visitors: w === 2 ? 3 : w === 5 ? 1 : 0, visitor_names: w === 2 ? 'The Morgans (from Ohio)' : '', headcount: null, notes: '', present });
    if (w <= 4) attendance.push({ id: `a-pr-${w}`, date: day(w, 3), kind: 'prayer', title: '', visitors: 0, visitor_names: '', headcount: null, notes: '', present: ['m-tom', 'm-margaret', 'm-ruth', ...(w % 2 ? ['m-anne'] : [])] });
  }
  return { households, attendance };
}

const KEY = 'demo-db-v3';

export function createDemoBackend(): Backend {
  let db: DB | null = null;
  const msgListeners = new Map<string, Set<(m: Message) => void>>();
  const authListeners = new Set<() => void>();
  let signedIn = true;

  const load = async () => {
    if (!db) {
      const saved = await getJSON<DB | null>(KEY, null);
      db = saved ?? seed();
      // Demo data saved by an earlier version of the app.
      for (const o of db.opportunities) {
        o.signups = (o.signups as (DemoSignup | string)[]).map((x) => (typeof x === 'string' ? signed(x) : x));
        o.others ??= [];
      }
      db.supplies ??= seed().supplies;
      db.blocks ??= [];
      db.reports ??= [];
      db.tasks ??= seedTasks();
      if (!db.households || !db.attendance) Object.assign(db, seedDirectory());
      signedIn = await getJSON('demo-signed-in', true);
    }
    return db;
  };
  const save = () => db && setJSON(KEY, db);
  const name = (id: string) => db?.profiles.find((p) => p.id === id)?.full_name ?? 'Member';
  const me = () => db!.profiles.find((p) => p.id === ME)!;
  const isAdmin = () => ['admin', 'deacon', 'pastor'].includes(me().role);
  const requireAdmin = () => {
    if (!isAdmin()) throw new Error('Only church admins can do that.');
  };
  const requirePastor = () => {
    if (me().role !== 'pastor') throw new Error('Only the pastor can do that.');
  };

  const shown = (m: Message) => !db!.blocks.includes(m.sender_id);
  const convView = (c: DB['conversations'][number]): Conversation => {
    const msgs = db!.messages.filter((m) => m.conversation_id === c.id && shown(m));
    const last = msgs[msgs.length - 1];
    const read = db!.reads[c.id] ?? '';
    const other = c.kind === 'direct' ? c.members.find((m) => m !== ME) : undefined;
    return {
      id: c.id, kind: c.kind, description: c.description, is_public: c.is_public,
      name: c.kind === 'direct' ? name(other ?? ME) : c.name,
      member_count: c.members.length, is_member: c.members.includes(ME),
      last_message: last ? { body: last.body, created_at: last.created_at, sender_name: name(last.sender_id) } : null,
      unread: msgs.filter((m) => m.created_at > read && m.sender_id !== ME).length,
      other_id: other ?? null,
    };
  };

  return {
    mode: 'demo',

    async currentProfile() {
      await load();
      return signedIn ? { ...me() } : null;
    },
    rememberedUser: async () => null,
    async signIn() {
      await load();
      signedIn = true;
      setJSON('demo-signed-in', true);
      authListeners.forEach((l) => l());
    },
    async signUp(_e, _p, fullName, guest) {
      await load();
      me().full_name = fullName || me().full_name;
      if (guest) Object.assign(me(), { role: 'guest', approved: false });
      signedIn = true;
      save();
      setJSON('demo-signed-in', true);
      authListeners.forEach((l) => l());
      return { needsConfirmation: false };
    },
    async sendPasswordCode() {},
    async oauthProviders() {
      return [];
    },
    async signInWithProvider() {
      return false;
    },
    async completeOAuth() {
      return false;
    },
    async resetPassword() {
      await load();
      signedIn = true;
      setJSON('demo-signed-in', true);
      authListeners.forEach((l) => l());
    },
    async signOut() {
      signedIn = false;
      setJSON('demo-signed-in', false);
      authListeners.forEach((l) => l());
    },
    async deleteMyAccount() {
      // The demo has no real accounts: start the sample church over and sign out.
      db = seed();
      save();
      signedIn = false;
      setJSON('demo-signed-in', false);
      authListeners.forEach((l) => l());
    },
    onAuthChange(cb) {
      authListeners.add(cb);
      return () => authListeners.delete(cb);
    },
    async updateMyProfile(patch) {
      await load();
      Object.assign(me(), patch);
      save();
      authListeners.forEach((l) => l());
    },

    async nasbReport() {
      return { readers: 0, chapters: 0 };
    },
    async listMembers() {
      await load();
      return [...db!.profiles].sort((a, b) => a.full_name.localeCompare(b.full_name));
    },
    async setMemberRole(id, role) {
      await load();
      if (id !== ME) requireAdmin(); // the demo lets you switch your own role to try each view
      const p = db!.profiles.find((x) => x.id === id);
      if (p) Object.assign(p, role === 'guest' ? { role, approved: false } : { role });
      save();
      if (id === ME) authListeners.forEach((l) => l());
    },
    async setMemberApproved(id, approved) {
      await load();
      if (id !== ME) requireAdmin(); // as with roles, the demo lets you switch your own view
      const p = db!.profiles.find((x) => x.id === id);
      if (p) p.approved = approved && p.role !== 'guest';
      save();
    },
    async deleteWaitingAccount(id) {
      await load();
      requireAdmin();
      db!.profiles = db!.profiles.filter((x) => x.id === ME || x.id !== id || x.approved || x.role !== 'member');
      save();
    },
    async setMyGuest(guest) {
      await load();
      Object.assign(me(), { role: guest ? 'guest' : 'member', approved: false });
      save();
      authListeners.forEach((l) => l());
    },
    async myPermissions() {
      await load();
      if (!signedIn) return [];
      if (me().role === 'pastor') return [...ALL_PERMISSIONS];
      if (!me().approved || me().role === 'guest') return [];
      await loadRoles();
      const mine = new Set(demoRoles.given.filter((g) => g.user_id === ME).map((g) => g.role_id));
      const has = (p: Permission) => demoRoles.roles.some((r) => mine.has(r.id) && r.permissions.includes(p));
      return ALL_PERMISSIONS.filter((p) => has(p) || (p === 'budget' && has('finance')) || (isAdmin() && !MONEY.includes(p)));
    },
    async listCustomRoles() {
      await loadRoles();
      return demoRoles.roles.map((r) => ({ ...r, permissions: [...r.permissions] })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveCustomRole(r) {
      requireAdmin();
      if (showsMoney(r) || demoRoles.roles.some((x) => x.id === r.id && showsMoney(x))) requirePastor();
      if (r.id) Object.assign(demoRoles.roles.find((x) => x.id === r.id) ?? {}, { name: r.name, permissions: r.permissions });
      else demoRoles.roles.push({ id: `role-${Date.now()}`, name: r.name, permissions: r.permissions });
      saveRoles();
    },
    async deleteCustomRole(id) {
      requireAdmin();
      demoRoles.roles = demoRoles.roles.filter((r) => r.id !== id);
      demoRoles.given = demoRoles.given.filter((g) => g.role_id !== id);
      saveRoles();
    },
    async listMemberRoles() {
      await loadRoles();
      return demoRoles.given.map((g) => ({ ...g }));
    },
    async setMemberCustomRole(userId, roleId, on) {
      requireAdmin();
      if (on && demoRoles.roles.some((x) => x.id === roleId && showsMoney(x))) requirePastor();
      demoRoles.given = demoRoles.given.filter((g) => !(g.user_id === userId && g.role_id === roleId));
      if (on) demoRoles.given.push({ user_id: userId, role_id: roleId });
      saveRoles();
      if (userId === ME) authListeners.forEach((l) => l());
    },

    async listSermons() {
      await load();
      return [...db!.sermons].sort((a, b) => b.preached_on.localeCompare(a.preached_on));
    },
    async getSermon(id) {
      await load();
      return db!.sermons.find((s) => s.id === id) ?? null;
    },
    async saveSermon(s) {
      await load();
      requireAdmin();
      if (s.id) Object.assign(db!.sermons.find((x) => x.id === s.id) ?? {}, s);
      else db!.sermons.push({ ...s, id: uid() });
      save();
    },
    async deleteSermon(id) {
      await load();
      requireAdmin();
      db!.sermons = db!.sermons.filter((s) => s.id !== id);
      save();
    },

    async listEvents(from, to) {
      await load();
      return db!.events
        .filter((e) => e.starts_at >= from && e.starts_at <= to)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map(({ signups, ...e }) => ({
          ...e,
          signup_count: signups.reduce((n, s) => n + 1 + s.guests, 0),
          my_signup: signups.find((s) => s.user_id === ME) ?? null,
        }));
    },
    async getEvent(id) {
      await load();
      const e = db!.events.find((x) => x.id === id);
      if (!e) return null;
      const { signups, ...rest } = e;
      return { ...rest, signup_count: signups.reduce((n, s) => n + 1 + s.guests, 0), my_signup: signups.find((s) => s.user_id === ME) ?? null };
    },
    async saveEvent(e) {
      await load();
      requireAdmin();
      if (e.id) Object.assign(db!.events.find((x) => x.id === e.id) ?? {}, e);
      else db!.events.push({ ...e, id: uid(), signups: [] });
      save();
    },
    async deleteEvent(id) {
      await load();
      requireAdmin();
      db!.events = db!.events.filter((e) => e.id !== id);
      save();
    },
    async signUpForEvent(eventId, guests, note) {
      await load();
      const e = db!.events.find((x) => x.id === eventId);
      if (!e) return;
      e.signups = e.signups.filter((s) => s.user_id !== ME);
      e.signups.push({ id: uid(), event_id: eventId, user_id: ME, guests, note });
      save();
    },
    async cancelEventSignup(eventId) {
      await load();
      const e = db!.events.find((x) => x.id === eventId);
      if (e) e.signups = e.signups.filter((s) => s.user_id !== ME);
      save();
    },
    async listEventSignups(eventId) {
      await load();
      return (db!.events.find((x) => x.id === eventId)?.signups ?? []).map((s) => ({ ...s, profile: { full_name: name(s.user_id) } }));
    },

    async listOpportunities() {
      await load();
      return db!.opportunities
        .filter((o) => o.starts_at >= at(-1, 0))
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map(({ signups, ...o }) => {
          const people = signups.map((x) => ({ ...x, name: name(x.user_id) }));
          const serving = people.filter((p) => p.status !== 'declined');
          const mine = people.find((p) => p.user_id === ME);
          const others = o.others ?? [];
          return { ...o, others, people, filled: serving.length + others.length, i_signed_up: !!mine && mine.status !== 'declined', my_status: mine?.status ?? null, volunteers: [...serving.map((p) => p.name), ...others] };
        });
    },
    async saveOpportunity(o) {
      await load();
      requireAdmin();
      if (o.id) Object.assign(db!.opportunities.find((x) => x.id === o.id) ?? {}, o);
      else db!.opportunities.push({ others: [], ...o, id: uid(), signups: [] });
      save();
    },
    async addOpportunities(list) {
      await load();
      requireAdmin();
      for (const o of list) db!.opportunities.push({ others: [], ...o, id: uid(), signups: [] });
      save();
    },
    async updateSeries(seriesId, fromISO, patch) {
      await load();
      requireAdmin();
      for (const o of db!.opportunities) if (o.series_id === seriesId && o.starts_at >= fromISO) Object.assign(o, patch);
      save();
    },
    async deleteSeries(seriesId, fromISO) {
      await load();
      requireAdmin();
      db!.opportunities = db!.opportunities.filter((o) => !(o.series_id === seriesId && o.starts_at >= fromISO));
      save();
    },
    async deleteOpportunity(id) {
      await load();
      requireAdmin();
      db!.opportunities = db!.opportunities.filter((o) => o.id !== id);
      save();
    },
    async volunteer(id) {
      await load();
      const o = db!.opportunities.find((x) => x.id === id);
      if (!o) return;
      const taken = o.signups.filter((x) => x.status !== 'declined' && x.user_id !== ME).length + (o.others?.length ?? 0);
      if (taken >= o.slots) throw new Error('This spot is already full.');
      const mine = o.signups.find((x) => x.user_id === ME);
      if (mine) mine.status = 'confirmed';
      else o.signups.push(signed(ME));
      save();
    },
    async unvolunteer(id) {
      await load();
      const o = db!.opportunities.find((x) => x.id === id);
      if (o) o.signups = o.signups.filter((s) => s.user_id !== ME);
      save();
    },
    async assignVolunteer(opportunityId, userId) {
      await load();
      requireAdmin();
      const o = db!.opportunities.find((x) => x.id === opportunityId);
      if (!o) return;
      o.signups = [...o.signups.filter((x) => x.user_id !== userId), { user_id: userId, status: 'asked', assigned: true }];
      save();
    },
    async removeVolunteer(opportunityId, userId) {
      await load();
      requireAdmin();
      const o = db!.opportunities.find((x) => x.id === opportunityId);
      if (o) o.signups = o.signups.filter((x) => x.user_id !== userId);
      save();
    },
    async answerServing(opportunityId, yes) {
      await load();
      const mine = db!.opportunities.find((x) => x.id === opportunityId)?.signups.find((x) => x.user_id === ME);
      if (!mine) throw new Error('You aren’t on the schedule for this.');
      mine.status = yes ? 'confirmed' : 'declined';
      save();
    },

    async listTasks() {
      await load();
      return structuredClone(db!.tasks)
        .filter((t) => t.created_by === ME || t.assigned_to === ME)
        .sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.created_at.localeCompare(b.created_at))
        .map((t) => ({ ...t, creator_name: name(t.created_by), assignee_name: t.assigned_to ? name(t.assigned_to) : undefined }));
    },
    async saveTask({ id, ...t }) {
      await load();
      requireAdmin();
      const row = { ...t, assigned_to: t.assigned_to === ME ? null : t.assigned_to, repeat: t.due ? t.repeat : ('none' as const) };
      if (id) Object.assign(db!.tasks.find((x) => x.id === id && x.created_by === ME) ?? {}, row);
      else db!.tasks.push({ ...row, id: uid(), created_by: ME, done_at: null, created_at: now() });
      save();
    },
    async setTaskDone(id, done) {
      await load();
      const t = db!.tasks.find((x) => x.id === id);
      if (!t) return;
      if (done && t.repeat !== 'none' && t.due) {
        const d = parseLocalDate(t.due);
        do {
          if (t.repeat === 'monthly') d.setMonth(d.getMonth() + 1);
          else d.setDate(d.getDate() + (t.repeat === 'daily' ? 1 : 7));
        } while (toYMD(d) <= toYMD(new Date()));
        t.due = toYMD(d);
        t.last_done_at = now();
      } else t.done_at = done ? now() : null;
      save();
    },
    async deleteTask(id) {
      await load();
      db!.tasks = db!.tasks.filter((t) => !(t.id === id && t.created_by === ME));
      save();
    },

    async listHouseholds() {
      await load();
      requireAdmin();
      return structuredClone(db!.households).sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveHousehold({ id, ...h }) {
      await load();
      requireAdmin();
      const now = new Date().toISOString();
      const cur = id ? db!.households.find((x) => x.id === id) : null;
      if (cur) Object.assign(cur, h, { updated_at: now });
      else db!.households.push({ ...h, id: id ?? uid(), members: [], updated_at: now });
      save();
      return cur?.id ?? db!.households[db!.households.length - 1].id;
    },
    async deleteHousehold(id) {
      await load();
      requireAdmin();
      const gone = new Set(db!.households.find((h) => h.id === id)?.members.map((m) => m.id));
      db!.households = db!.households.filter((h) => h.id !== id);
      for (const a of db!.attendance) a.present = a.present.filter((p) => !gone.has(p));
      save();
    },
    async saveHouseholdMember({ id, ...m }) {
      await load();
      requireAdmin();
      const h = db!.households.find((x) => x.id === m.household_id);
      if (!h) throw new Error('That family is no longer in the directory.');
      const cur = id ? h.members.find((x) => x.id === id) : null;
      if (cur) {
        Object.assign(cur, m);
        h.members.sort((a, b) => a.sort - b.sort);
        save();
        return cur.id;
      }
      const p = { ...m, id: id ?? uid() };
      h.members.push(p);
      h.members.sort((a, b) => a.sort - b.sort);
      save();
      return p.id;
    },
    async deleteHouseholdMember(id) {
      await load();
      requireAdmin();
      for (const h of db!.households) h.members = h.members.filter((m) => m.id !== id);
      for (const a of db!.attendance) a.present = a.present.filter((p) => p !== id);
      save();
    },

    async listAttendance(from, to) {
      await load();
      requireAdmin();
      return structuredClone(db!.attendance.filter((a) => a.date >= from && a.date <= to)).sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
    },
    async getAttendance(id) {
      await load();
      requireAdmin();
      const a = db!.attendance.find((x) => x.id === id);
      return a ? structuredClone(a) : null;
    },
    async saveAttendanceService({ id, ...s }) {
      await load();
      requireAdmin();
      const cur = id ? db!.attendance.find((x) => x.id === id) : null;
      if (cur) {
        Object.assign(cur, s);
        save();
        return cur.id;
      }
      if (db!.attendance.some((x) => x.date === s.date && x.kind === s.kind && x.title === s.title)) throw new Error('That service already has an attendance record.');
      const a = { ...s, id: uid(), present: [] };
      db!.attendance.push(a);
      save();
      return a.id;
    },
    async deleteAttendanceService(id) {
      await load();
      requireAdmin();
      db!.attendance = db!.attendance.filter((x) => x.id !== id);
      save();
    },
    async setPresent(serviceId, personIds, present) {
      await load();
      requireAdmin();
      const a = db!.attendance.find((x) => x.id === serviceId);
      if (!a) throw new Error('That attendance record was deleted.');
      const set = new Set(a.present);
      for (const p of personIds) if (present) set.add(p); else set.delete(p);
      a.present = [...set];
      save();
    },

    async listSupplyNeeds(includeClosed) {
      await load();
      return db!.supplies
        .filter((n) => includeClosed || !n.closed)
        .map((n) => {
          const pledges = n.pledges.map((p) => ({ ...p, name: name(p.user_id) }));
          return {
            ...n,
            pledges,
            pledged: pledges.reduce((t, p) => t + p.quantity, 0),
            received: pledges.filter((p) => p.received_at).reduce((t, p) => t + p.quantity, 0),
            my_pledge: pledges.find((p) => p.user_id === ME) ?? null,
          };
        });
    },
    async saveSupplyNeed(n) {
      await load();
      requireAdmin();
      const { id, ...fields } = n;
      if (id) Object.assign(db!.supplies.find((x) => x.id === id) ?? {}, fields);
      else db!.supplies.unshift({ ...fields, id: uid(), created_at: new Date().toISOString(), pledges: [] });
      save();
    },
    async deleteSupplyNeed(id) {
      await load();
      requireAdmin();
      db!.supplies = db!.supplies.filter((x) => x.id !== id);
      save();
    },
    async pledgeSupply(needId, quantity, note) {
      await load();
      const n = db!.supplies.find((x) => x.id === needId);
      if (!n) return;
      const mine = n.pledges.find((p) => p.user_id === ME);
      if (mine) Object.assign(mine, { quantity, note });
      else n.pledges.push({ id: uid(), need_id: needId, user_id: ME, quantity, note, created_at: new Date().toISOString() });
      save();
    },
    async withdrawPledge(needId) {
      await load();
      const n = db!.supplies.find((x) => x.id === needId);
      if (n) n.pledges = n.pledges.filter((p) => p.user_id !== ME);
      save();
    },
    async markPledgeReceived(pledgeId, received) {
      await load();
      requireAdmin();
      for (const n of db!.supplies) for (const p of n.pledges) if (p.id === pledgeId) p.received_at = received ? new Date().toISOString() : null;
      save();
    },
    async removePledge(pledgeId) {
      await load();
      requireAdmin();
      for (const n of db!.supplies) n.pledges = n.pledges.filter((p) => p.id !== pledgeId);
      save();
    },

    async listPrayerRequests(scope) {
      await load();
      const list = db!.prayers.filter((p) => {
        if (scope === 'mine') return p.user_id === ME;
        if (scope === 'pastor') return true;
        return p.visibility === 'public' && !p.hidden;
      });
      if (scope === 'pastor' && me().role !== 'pastor') throw new Error('Only the pastor can see all prayer requests.');
      return list
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(({ prayedBy, ...p }) => ({ ...p, author_name: p.is_anonymous && scope !== 'pastor' ? null : name(p.user_id), i_prayed: prayedBy.includes(ME), is_mine: p.user_id === ME }));
    },
    async submitPrayerRequest(r) {
      await load();
      db!.prayers.push({ ...r, id: uid(), user_id: ME, author_name: name(ME), status: 'open', hidden: false, prayed_count: 0, prayedBy: [], created_at: now() });
      save();
    },
    async markPrayed(id) {
      await load();
      const p = db!.prayers.find((x) => x.id === id);
      if (p && !p.prayedBy.includes(ME)) {
        p.prayedBy.push(ME);
        p.prayed_count++;
      }
      save();
    },
    async markAnswered(id, note) {
      await load();
      const p = db!.prayers.find((x) => x.id === id);
      if (p) Object.assign(p, { status: 'answered', answer_note: note ?? null });
      save();
    },
    async setPrayerHidden(id, hidden) {
      await load();
      requirePastor();
      const p = db!.prayers.find((x) => x.id === id);
      if (p) p.hidden = hidden;
      save();
    },
    async updatePrayerRequest(id, r) {
      await load();
      const p = db!.prayers.find((x) => x.id === id);
      if (!p || p.user_id !== ME) throw new Error('Only the person who sent a request can change it.');
      if (r.body !== p.body) p.edited_at = now();
      Object.assign(p, r);
      save();
    },
    async deletePrayerRequest(id) {
      await load();
      const p = db!.prayers.find((x) => x.id === id);
      if (p && p.user_id !== ME && me().role !== 'pastor') throw new Error('Only the person who sent a request can delete it.');
      db!.prayers = db!.prayers.filter((x) => x.id !== id);
      save();
    },

    async listConversations() {
      await load();
      return db!.conversations
        .filter((c) => c.members.includes(ME))
        .map(convView)
        .sort((a, b) => (b.last_message?.created_at ?? '').localeCompare(a.last_message?.created_at ?? ''));
    },
    async listJoinableGroups() {
      await load();
      return db!.conversations.filter((c) => c.kind === 'group' && (c.is_public || isAdmin()) && !c.members.includes(ME)).map(convView);
    },
    async getConversation(id) {
      await load();
      const c = db!.conversations.find((x) => x.id === id);
      return c ? convView(c) : null;
    },
    async listMessages(id) {
      await load();
      return db!.messages.filter((m) => m.conversation_id === id && shown(m)).map((m) => ({ ...m, sender_name: name(m.sender_id) }));
    },
    async sendMessage(id, body) {
      await load();
      const c = db!.conversations.find((x) => x.id === id);
      const other = c?.kind === 'direct' ? c.members.find((m) => m !== ME) : undefined;
      if (other && db!.blocks.includes(other)) throw new Error('You’ve blocked this member. Unblock them to send a message.');
      const m: Message = { id: uid(), conversation_id: id, sender_id: ME, body, created_at: now() };
      db!.messages.push(m);
      db!.reads[id] = m.created_at;
      save();
      msgListeners.get(id)?.forEach((l) => l({ ...m, sender_name: name(ME) }));
    },
    subscribeMessages(id, cb) {
      const set = msgListeners.get(id) ?? new Set();
      set.add(cb);
      msgListeners.set(id, set);
      return () => set.delete(cb);
    },
    async startDirectConversation(userId) {
      await load();
      const existing = db!.conversations.find((c) => c.kind === 'direct' && c.members.includes(ME) && c.members.includes(userId) && c.members.length === 2);
      if (existing) return existing.id;
      const c = { id: uid(), kind: 'direct' as const, name: '', members: [ME, userId], created_by: ME };
      db!.conversations.push(c);
      save();
      return c.id;
    },
    async createGroup(g) {
      await load();
      requireAdmin();
      const c = { id: uid(), kind: 'group' as const, name: g.name, description: g.description, is_public: g.is_public, members: Array.from(new Set([ME, ...g.memberIds])), created_by: ME };
      db!.conversations.push(c);
      save();
      return c.id;
    },
    async joinGroup(id) {
      await load();
      const c = db!.conversations.find((x) => x.id === id);
      if (!c) return;
      if (!c.is_public && !isAdmin()) throw new Error('This group is invite-only.');
      if (!c.members.includes(ME)) c.members.push(ME);
      save();
    },
    async leaveGroup(id) {
      await load();
      const c = db!.conversations.find((x) => x.id === id);
      if (c) c.members = c.members.filter((m) => m !== ME);
      save();
    },
    async listGroupMembers(id) {
      await load();
      const c = db!.conversations.find((x) => x.id === id);
      return (c?.members ?? []).map((m) => db!.profiles.find((p) => p.id === m)!).filter(Boolean);
    },
    async addGroupMembers(id, userIds) {
      await load();
      requireAdmin();
      const c = db!.conversations.find((x) => x.id === id);
      if (c) c.members = Array.from(new Set([...c.members, ...userIds]));
      save();
    },
    async markRead(id) {
      await load();
      db!.reads[id] = now();
      save();
    },

    async reportMessage(messageId, reason) {
      await load();
      const m = db!.messages.find((x) => x.id === messageId);
      if (!m) throw new Error('Message not found');
      if (m.sender_id === ME) throw new Error('That’s your own message.');
      if (db!.reports.some((r) => r.open && r.message_id === messageId)) return;
      const c = db!.conversations.find((x) => x.id === m.conversation_id);
      db!.reports.push({
        id: uid(), open: true, message_id: m.id, conversation_id: m.conversation_id,
        conversation_name: c?.kind === 'group' ? c.name : 'Private chat',
        reported_user_id: m.sender_id, reported_name: name(m.sender_id), reporter_name: name(ME),
        body: m.body, sent_at: m.created_at, reason: reason?.trim() || null, created_at: now(),
      });
      save();
    },
    async listBlocked() {
      await load();
      return db!.blocks.map((id) => ({ id, full_name: name(id) }));
    },
    async blockMember(userId) {
      await load();
      if (!db!.blocks.includes(userId)) db!.blocks.push(userId);
      save();
    },
    async unblockMember(userId) {
      await load();
      db!.blocks = db!.blocks.filter((b) => b !== userId);
      save();
    },
    async listOpenReports() {
      await load();
      requireAdmin();
      return db!.reports.filter((r) => r.open).map(({ open: _open, ...r }) => r);
    },
    async settleReport(reportId, removeMessage) {
      await load();
      requireAdmin();
      const r = db!.reports.find((x) => x.id === reportId);
      if (!r) return;
      for (const x of db!.reports) if (x.open && (x.id === r.id || (r.message_id && x.message_id === r.message_id))) x.open = false;
      if (removeMessage && r.message_id) {
        db!.messages = db!.messages.filter((m) => m.id !== r.message_id);
        for (const x of db!.reports) if (x.message_id === r.message_id) x.message_id = null;
      }
      save();
    },

    async listResources() {
      await load();
      return db!.resources;
    },
    async saveResource(r) {
      await load();
      requireAdmin();
      if (r.id) Object.assign(db!.resources.find((x) => x.id === r.id) ?? {}, r);
      else db!.resources.push({ ...r, id: uid() });
      save();
    },
    async deleteResource(id) {
      await load();
      requireAdmin();
      db!.resources = db!.resources.filter((r) => r.id !== id);
      save();
    },

    // In the demo, notes live only on this device (src/lib/notes.ts), so there is nothing to sync.
    async pullNotes() {
      return [];
    },
    async pushNotes() {
      return true;
    },
    async uploadNotePhoto() {},
    async notePhotoUrl() {
      throw new Error('Not here');
    },
    async removeNotePhotos() {},
    async readNotePhoto() {
      throw new Error('This works in the live app.');
    },

    // Bible studies stay on this device in the demo.
    async pullStudies() {
      return [];
    },
    async pushStudies() {},

    // Sermon Workshop: in the demo, preparations and photos stay on this device.
    async pullPreps() {
      return [];
    },
    async pushPreps() {},
    // Pastor's Desk: in the demo, the prayer list, reminders and rhythm stay on this device.
    async pullPastoral() {
      return [];
    },
    async pushPastoral() {},
    // Prayer closet: in the demo, it stays on this device.
    async pullPrayerItems() {
      return [];
    },
    async pushPrayerItems() {},
    // Reading progress and settings: in the demo, they stay on this device.
    async pullMemberState() {
      return [];
    },
    async pushMemberState() {},
    // Live streaming: the demo has the settings screens but no server to stream through.
    async liveNow() {
      return { is_live: false, started_at: null, title: demoLive.settings.title, playback_url: demoLive.settings.playback_url, shown: demoLive.settings.shown, room_url: demoLive.settings.room_url };
    },
    async liveSettings() {
      return { ...demoLive.settings };
    },
    async updateLiveSettings(patch) {
      Object.assign(demoLive.settings, patch, { updated_at: new Date().toISOString() });
    },
    async newStreamKey() {
      demoLive.settings.stream_key = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
      return demoLive.settings.stream_key;
    },
    async liveStatus() {
      return { is_live: false, started_at: null, ended_at: null, destinations: {}, updated_at: new Date().toISOString() };
    },
    async liveDestinations() {
      return demoLive.destinations.map((d) => ({ ...d }));
    },
    async saveLiveDestination(d) {
      if (d.id) Object.assign(demoLive.destinations.find((x) => x.id === d.id) ?? {}, d);
      else demoLive.destinations.push({ ...d, id: `dest-${Date.now()}`, created_at: new Date().toISOString() });
    },
    async deleteLiveDestination(id) {
      demoLive.destinations = demoLive.destinations.filter((d) => d.id !== id);
    },
    async uploadPrepPhoto(_prepId, file) {
      return file.uri;
    },
    async prepPhotoUrl(path) {
      return path;
    },
    async removePrepPhotos() {},
    async assist() {
      throw new Error('Claude works in the live app, once Supabase and the sermon-assist function are set up (see docs/SERMON_WORKSHOP.md).');
    },

    async registerPushToken() {},
  };
}
