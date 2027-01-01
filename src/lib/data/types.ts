/** A guest uses the app without being a church member: the free features, nothing personal of others. */
export type Role = 'guest' | 'member' | 'deacon' | 'admin' | 'pastor';
/** An admin job a custom role can allow (docs/ROLES.md; src/lib/permissions.ts). */
export type Permission = 'sermons' | 'events' | 'serving' | 'resources' | 'livestream' | 'directory' | 'attendance' | 'finance' | 'budget';
export type CustomRole = { id: string; name: string; permissions: Permission[] };
export type MemberRole = { user_id: string; role_id: string };
/** Sign-in with another account: 'azure' is Microsoft. */
export type OAuthProvider = 'google' | 'azure' | 'apple';

/** The church directory (docs/DIRECTORY.md): a household and the people in it. */
export type Relation = 'head' | 'wife' | 'husband' | 'son' | 'daughter' | 'child' | 'other';
/** In the church: a member, a regular attender who isn't a member, or a visitor. */
export type ChurchStatus = 'member' | 'attender' | 'visitor';
export type HouseholdMember = {
  id: string;
  household_id: string;
  first_name: string;
  last_name: string;
  relation: Relation;
  status: ChurchStatus;
  birth_date: string | null; // YYYY-MM-DD
  phone: string;
  email: string;
  member_id: string | null;
  /** Moved out, or died: kept, but off the attendance list. */
  archived: boolean;
  sort: number;
};
export type Household = {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  notes: string;
  archived: boolean;
  members: HouseholdMember[];
  updated_at?: string;
};
export type NewHousehold = Omit<Household, 'id' | 'members' | 'updated_at'> & { id?: string };
export type NewHouseholdMember = Omit<HouseholdMember, 'id'> & { id?: string };

/** Attendance at one service: who was there (household member ids), and visitors. */
export type AttendanceKind = 'lords-day-am' | 'lords-day-pm' | 'prayer' | 'other';
export type AttendanceService = {
  id: string;
  date: string; // YYYY-MM-DD
  kind: AttendanceKind;
  title: string;
  visitors: number;
  visitor_names: string;
  headcount: number | null;
  notes: string;
  present: string[];
};
export type NewAttendanceService = Omit<AttendanceService, 'id' | 'present'> & { id?: string };

export type Profile = {
  id: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  role: Role;
  approved: boolean;
  avatar_url?: string | null;
  created_at?: string;
};

export type Sermon = {
  id: string;
  title: string;
  preacher: string;
  preached_on: string; // YYYY-MM-DD
  series?: string | null;
  scripture?: string | null;
  description?: string | null;
  audio_url?: string | null;
  video_url?: string | null;
  notes?: string | null;
  /** The pastor's outline as plain text (see src/lib/outline.ts for the format). */
  outline?: string | null;
  /** For an app record that adds an outline/notes to a sermon on the church website: that sermon's id ("wp-123"). */
  website_id?: string | null;
  /** Set on sermons read from the church website. */
  website?: { url: string; audioBytes?: number | null; seconds?: number | null } | null;
};

export type ChurchEvent = {
  id: string;
  title: string;
  description?: string | null;
  location?: string | null;
  category?: string | null;
  starts_at: string; // ISO
  ends_at?: string | null;
  signup_enabled: boolean;
  capacity?: number | null;
  /** When those signed up are reminded: "7d", "1d", "2h" (src/lib/reminders.ts). */
  reminders?: string[];
  /** The time of day the "days before" reminders go out, "19:00". */
  remind_time?: string;
  signup_count?: number;
  my_signup?: { guests: number; note?: string | null } | null;
};

export type EventSignup = { id: string; event_id: string; user_id: string; guests: number; note?: string | null; profile?: Pick<Profile, 'full_name'> };

/** Whether someone on the serving schedule will be there: signed up or said yes, asked by an admin, or can't make it. */
export type ServeStatus = 'confirmed' | 'asked' | 'declined';
export type ServingPerson = { user_id: string; name: string; status: ServeStatus; assigned: boolean };

export type VolunteerOpportunity = {
  id: string;
  title: string;
  ministry?: string | null;
  description?: string | null;
  location?: string | null;
  starts_at: string;
  ends_at?: string | null;
  slots: number;
  /** When those serving are reminded, and at what time of day (src/lib/reminders.ts). */
  reminders?: string[];
  remind_time?: string;
  /** The same need repeating (every Sunday…): its other dates share this. */
  series_id?: string | null;
  /** People serving who have no app account, written in by an admin. */
  others?: string[];
  /** Spots taken: everyone not "can't make it", and the written-in names. */
  filled?: number;
  i_signed_up?: boolean;
  my_status?: ServeStatus | null;
  /** The names of those serving (not those who can't make it). */
  volunteers?: string[];
  people?: ServingPerson[];
};

/** Something to do: a pastor's or admin's own, or one they gave to a member (docs/TASKS.md). */
export type Task = {
  id: string;
  title: string;
  notes: string;
  /** The list it's in: Church, Sermon, Home, or one of their own. */
  list: string;
  /** "YYYY-MM-DD" */
  due: string | null;
  reminders: string[];
  remind_time: string;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
  created_by: string;
  /** Who it was given to; null: whoever made it. */
  assigned_to: string | null;
  done_at: string | null;
  last_done_at?: string | null;
  created_at: string;
  creator_name?: string;
  assignee_name?: string;
};
export type NewTask = Pick<Task, 'title' | 'notes' | 'list' | 'due' | 'reminders' | 'remind_time' | 'repeat' | 'assigned_to'>;

/** Something the church needs given: paper towels, coffee, communion cups. */
export type SupplyNeed = {
  id: string;
  title: string;
  details?: string | null;
  /** How many are needed; null for any amount. */
  quantity?: number | null;
  unit?: string | null;
  /** YYYY-MM-DD */
  needed_by?: string | null;
  ministry?: string | null;
  closed: boolean;
  created_at: string;
  pledged?: number;
  received?: number;
  pledges?: SupplyPledge[];
  my_pledge?: SupplyPledge | null;
};
export type SupplyPledge = { id: string; need_id: string; user_id: string; name: string; quantity: number; note?: string | null; received_at?: string | null; created_at: string };
export type NewSupplyNeed = Omit<SupplyNeed, 'id' | 'created_at' | 'pledged' | 'received' | 'pledges' | 'my_pledge'>;

export type PrayerVisibility = 'public' | 'pastor';
export type PrayerRequest = {
  id: string;
  user_id: string;
  author_name?: string | null; // null when anonymous
  body: string;
  visibility: PrayerVisibility;
  is_anonymous: boolean;
  status: 'open' | 'answered';
  answer_note?: string | null;
  hidden: boolean;
  prayed_count: number;
  i_prayed?: boolean;
  is_mine?: boolean; // on the church prayer list: the signed-in member posted it
  created_at: string;
  edited_at?: string | null; // when the words were last changed
};
export type PrayerRequestEdit = { body: string; visibility: PrayerVisibility; is_anonymous: boolean; answer_note?: string | null };

export type Conversation = {
  id: string;
  kind: 'direct' | 'group';
  name: string;
  description?: string | null;
  is_public?: boolean; // groups anyone may join
  member_count?: number;
  is_member?: boolean;
  last_message?: { body: string; created_at: string; sender_name?: string } | null;
  unread?: number;
  /** In a private chat, the other person. */
  other_id?: string | null;
};

export type Message = { id: string; conversation_id: string; sender_id: string; sender_name?: string; body: string; created_at: string };

/** A reported message, as the pastor and administrators see it (a copy of what was said). */
export type MessageReport = {
  id: string;
  message_id: string | null; // null once the message is deleted
  conversation_id: string | null;
  conversation_name: string; // the group's name, or "Private chat"
  reported_user_id: string | null;
  reported_name: string;
  reporter_name: string;
  body: string;
  sent_at: string;
  reason?: string | null;
  created_at: string;
};

/** A personal note as stored on the server (only its author can read it). */
export type NoteRecord = {
  id: string;
  title: string;
  body: string;
  sermon_id: string | null;
  refs: unknown[];
  point_notes: Record<string, string>;
  links: unknown[];
  /** Where in a library book or devotional the note was made. */
  location: unknown | null;
  /** Pictures of handwritten notes (src/lib/notePhotos.ts). */
  photos?: { id: string; w?: number; h?: number; added_at: string; read_at?: string }[] | null;
  deleted: boolean;
  created_at: string;
  updated_at: string;
};

/** A pastor's sermon preparation in the Sermon Workshop, as stored on the server (only its author can read it). */
export type PrepRecord = {
  id: string;
  title: string;
  passage: string;
  unit: string;
  preach_on: string | null;
  quick: boolean;
  /** step number → that step's status, fields, clips and photos (src/lib/workshop/preps.ts) */
  steps: Record<string, unknown>;
  insights: unknown | null;
  /** The sermon written out in full (src/lib/workshop/manuscript.ts). */
  manuscript?: string | null;
  /** When the pastor closed it as finished; null while it is still being worked on. */
  completed_at?: string | null;
  sermon_id: string | null;
  deleted: boolean;
  created_at: string;
  updated_at: string;
};

/** A member's own study of a passage (src/lib/studies.ts), as stored on the server (only its author can read it). */
export type StudyRecord = {
  id: string;
  title: string;
  passage: string;
  /** question id → the member's answer */
  answers: Record<string, string>;
  clips: unknown[];
  deleted: boolean;
  created_at: string;
  updated_at: string;
};

/** Something on the Pastor's Desk (a person on the prayer list, a reminder, the pastor's rhythm, or a planned service), as stored on the server (only its author can read it). */
export type PastoralRecord = {
  id: string;
  kind: 'person' | 'reminder' | 'rhythm' | 'service';
  data: Record<string, unknown>;
  deleted: boolean;
  created_at: string;
  updated_at: string;
};

/** Something in a member's prayer closet (an entry on their prayer list, a reminder, a journal entry, or their settings), as stored on the server (only its author can read it). */
export type PrayerItemRecord = {
  id: string;
  kind: 'entry' | 'reminder' | 'journal' | 'settings';
  data: Record<string, unknown>;
  deleted: boolean;
  created_at: string;
  updated_at: string;
};

/** One kind of a member's own reading progress or settings, as stored on the server (src/lib/memberSync.ts). */
export type MemberStateRecord = { key: string; value: unknown; updated_at: string };

/** Live streaming (docs/LIVE_STREAMING.md). */
/**
 * `shown`: watching is turned on for members, guests and the website (the livestream team always sees it).
 * `room_url`: the in-building feed (WebRTC, under a second behind), reachable only on the church's network.
 */
export type LiveNow = { is_live: boolean; started_at: string | null; title: string; playback_url: string; shown: boolean; room_url?: string };
export type LiveSettings = { title: string; ingest_url: string; playback_url: string; room_url: string; stream_key: string; shown: boolean; updated_at: string };
export type LivePlatform = 'youtube' | 'facebook' | 'twitch' | 'vimeo' | 'x' | 'kick' | 'custom';
export type LiveDestination = { id: string; name: string; platform: LivePlatform; url: string; stream_key: string; enabled: boolean; created_at: string };
/** How each thing the relay does is going: by destination id, and "r2" (the app and website) and "room" (the in-building feed). */
export type LiveDestinationState = { name: string; kind?: 'destination' | 'r2' | 'room'; state: 'starting' | 'live' | 'retrying' | 'off'; message: string; since: string };
export type LiveStatus = { is_live: boolean; started_at: string | null; ended_at: string | null; destinations: Record<string, LiveDestinationState>; updated_at: string };

/** A request to the Sermon Workshop's Claude assistant (supabase/functions/sermon-assist). */
export type AssistRequest =
  | { action: 'passage'; ref: string; reference: string; text: string; unit?: string; refresh?: boolean }
  | { action: 'step'; step: number; stepTitle: string; reference: string; text: string; work: Record<string, string>; request?: string }
  | { action: 'transcribe'; image: string; mediaType: string }
  | { action: 'note'; image: string; mediaType: string; about: string }
  | { action: 'devotional'; reference: string; text: string; theme?: string; request?: string };

export type Resource = { id: string; title: string; description?: string | null; url: string; category: string; sort?: number };

export type NewEvent = Omit<ChurchEvent, 'id' | 'signup_count' | 'my_signup'>;
export type NewSermon = Omit<Sermon, 'id'>;
export type NewOpportunity = Omit<VolunteerOpportunity, 'id' | 'filled' | 'i_signed_up' | 'my_status' | 'volunteers' | 'people'>;

export interface Backend {
  readonly mode: 'demo' | 'supabase';

  // auth
  /** Null when nobody is signed in; throws when the server doesn't answer. */
  currentProfile(): Promise<Profile | null>;
  /** The id of whoever is signed in on this device, without asking the server. */
  rememberedUser(): Promise<string | null>;
  signIn(email: string, password: string): Promise<void>;
  /** `guest`: signs up as a guest rather than a member waiting for approval. */
  signUp(email: string, password: string, fullName: string, guest?: boolean): Promise<{ needsConfirmation: boolean }>;
  signOut(): Promise<void>;
  /** Forgotten password, step 1: email a 6-digit code to this address (if it has an account). */
  sendPasswordCode(email: string): Promise<void>;
  /** Step 2: check the code and set the new password. Signs the member in. */
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;
  /** The other sign-in accounts turned on on the server (Google, Microsoft, Apple), if any. */
  oauthProviders(): Promise<OAuthProvider[]>;
  /** Sign in with Google, Microsoft or Apple in a browser window. False if cancelled. (On the web, the page goes there and comes back to /auth-callback.) */
  signInWithProvider(provider: OAuthProvider): Promise<boolean>;
  /** Finish a sign-in from the link it came back with. False if the link holds no sign-in. */
  completeOAuth(link: string): Promise<boolean>;
  /** Permanently delete the signed-in member's account and everything stored with it, then sign out. */
  deleteMyAccount(): Promise<void>;
  onAuthChange(cb: () => void): () => void;
  updateMyProfile(patch: Partial<Pick<Profile, 'full_name' | 'phone'>>): Promise<void>;

  // directory / admin
  listMembers(): Promise<Profile[]>;
  /** How many people read the NASB 1995 in a year, and how many chapters: Lockman asks each February (docs/NASB.md). */
  nasbReport(year: number): Promise<{ readers: number; chapters: number }>;
  setMemberRole(userId: string, role: Role): Promise<void>;
  setMemberApproved(userId: string, approved: boolean): Promise<void>;
  /** Delete an account that is waiting for approval (a duplicate, or a stranger). */
  deleteWaitingAccount(userId: string): Promise<void>;
  /** Someone waiting for approval uses the app as a guest instead (true), or a guest asks to become a member (false). */
  setMyGuest(guest: boolean): Promise<void>;
  // Custom roles (docs/ROLES.md): what the signed-in person may do, and the roles admins give out
  myPermissions(): Promise<Permission[]>;
  listCustomRoles(): Promise<CustomRole[]>;
  saveCustomRole(r: Omit<CustomRole, 'id'> & { id?: string }): Promise<void>;
  deleteCustomRole(id: string): Promise<void>;
  listMemberRoles(): Promise<MemberRole[]>;
  setMemberCustomRole(userId: string, roleId: string, on: boolean): Promise<void>;

  // The church directory of families (pastor, admins, and roles allowing 'directory'; 'attendance' reads it)
  listHouseholds(): Promise<Household[]>;
  /** Returns the household's id. */
  saveHousehold(h: NewHousehold): Promise<string>;
  deleteHousehold(id: string): Promise<void>;
  /** Returns the person's id. */
  saveHouseholdMember(m: NewHouseholdMember): Promise<string>;
  deleteHouseholdMember(id: string): Promise<void>;

  // Attendance (pastor, admins, and roles allowing 'attendance')
  /** Services from this day to that (YYYY-MM-DD, both included), newest first. */
  listAttendance(fromYMD: string, toYMD: string): Promise<AttendanceService[]>;
  getAttendance(id: string): Promise<AttendanceService | null>;
  /** Returns the service's id. */
  saveAttendanceService(s: NewAttendanceService): Promise<string>;
  deleteAttendanceService(id: string): Promise<void>;
  /** Mark these people present (or not) at a service. */
  setPresent(serviceId: string, personIds: string[], present: boolean): Promise<void>;

  // sermons
  listSermons(): Promise<Sermon[]>;
  getSermon(id: string): Promise<Sermon | null>;
  saveSermon(s: NewSermon & { id?: string }): Promise<void>;
  deleteSermon(id: string): Promise<void>;

  // events & calendar
  listEvents(fromISO: string, toISO: string): Promise<ChurchEvent[]>;
  getEvent(id: string): Promise<ChurchEvent | null>;
  saveEvent(e: NewEvent & { id?: string }): Promise<void>;
  deleteEvent(id: string): Promise<void>;
  signUpForEvent(eventId: string, guests: number, note?: string): Promise<void>;
  cancelEventSignup(eventId: string): Promise<void>;
  listEventSignups(eventId: string): Promise<EventSignup[]>;

  // volunteering
  listOpportunities(): Promise<VolunteerOpportunity[]>;
  saveOpportunity(o: NewOpportunity & { id?: string }): Promise<void>;
  deleteOpportunity(id: string): Promise<void>;
  volunteer(opportunityId: string): Promise<void>;
  unvolunteer(opportunityId: string): Promise<void>;
  /** Several at once: a repeating need. */
  addOpportunities(list: NewOpportunity[]): Promise<void>;
  /** Change this date and the later ones of a repeating need (not their dates). */
  updateSeries(seriesId: string, fromISO: string, patch: Partial<Pick<NewOpportunity, 'title' | 'ministry' | 'description' | 'location' | 'slots' | 'reminders' | 'remind_time'>>): Promise<void>;
  deleteSeries(seriesId: string, fromISO: string): Promise<void>;
  /** Admins: put someone on the schedule (they are asked), or take them off. */
  assignVolunteer(opportunityId: string, userId: string): Promise<void>;
  removeVolunteer(opportunityId: string, userId: string): Promise<void>;
  /** Someone put on the schedule says yes, or that they can't make it. */
  answerServing(opportunityId: string, yes: boolean): Promise<void>;

  // tasks: mine, and those I gave to others (done ones for two months)
  listTasks(): Promise<Task[]>;
  saveTask(t: NewTask & { id?: string }): Promise<void>;
  setTaskDone(id: string, done: boolean): Promise<void>;
  deleteTask(id: string): Promise<void>;

  // supplies the church needs given
  listSupplyNeeds(includeClosed?: boolean): Promise<SupplyNeed[]>;
  saveSupplyNeed(n: NewSupplyNeed & { id?: string }): Promise<void>;
  deleteSupplyNeed(id: string): Promise<void>;
  /** Say what you'll bring (or change it). */
  pledgeSupply(needId: string, quantity: number, note: string | null): Promise<void>;
  withdrawPledge(needId: string): Promise<void>;
  /** Admins: it came in (or not), or take a pledge off. */
  markPledgeReceived(pledgeId: string, received: boolean): Promise<void>;
  removePledge(pledgeId: string): Promise<void>;

  // prayer
  listPrayerRequests(scope: 'public' | 'mine' | 'pastor'): Promise<PrayerRequest[]>;
  submitPrayerRequest(r: { body: string; visibility: PrayerVisibility; is_anonymous: boolean }): Promise<void>;
  markPrayed(id: string): Promise<void>;
  markAnswered(id: string, note?: string): Promise<void>;
  /** The author changes their request after sending it. */
  updatePrayerRequest(id: string, r: PrayerRequestEdit): Promise<void>;
  deletePrayerRequest(id: string): Promise<void>;
  setPrayerHidden(id: string, hidden: boolean): Promise<void>;

  // chat
  listConversations(): Promise<Conversation[]>;
  listJoinableGroups(): Promise<Conversation[]>;
  getConversation(id: string): Promise<Conversation | null>;
  listMessages(conversationId: string): Promise<Message[]>;
  sendMessage(conversationId: string, body: string): Promise<void>;
  subscribeMessages(conversationId: string, cb: (m: Message) => void): () => void;
  startDirectConversation(userId: string): Promise<string>;
  createGroup(g: { name: string; description?: string; is_public: boolean; memberIds: string[] }): Promise<string>;
  joinGroup(id: string): Promise<void>;
  leaveGroup(id: string): Promise<void>;
  listGroupMembers(id: string): Promise<Profile[]>;
  addGroupMembers(id: string, userIds: string[]): Promise<void>;
  markRead(conversationId: string): Promise<void>;

  // reporting and blocking (App Store guideline 1.2)
  /** Send a message to the pastor and administrators to look at. */
  reportMessage(messageId: string, reason?: string): Promise<void>;
  /** The people I've blocked: I don't see what they write, and we can't write to each other privately. */
  listBlocked(): Promise<{ id: string; full_name: string }[]>;
  blockMember(userId: string): Promise<void>;
  unblockMember(userId: string): Promise<void>;
  /** Pastor and administrators: reports not yet settled, oldest first. */
  listOpenReports(): Promise<MessageReport[]>;
  /** Pastor and administrators: remove the reported message, or leave it, and close the report. */
  settleReport(reportId: string, removeMessage: boolean): Promise<void>;

  // resources
  listResources(): Promise<Resource[]>;
  saveResource(r: Omit<Resource, 'id'> & { id?: string }): Promise<void>;
  deleteResource(id: string): Promise<void>;

  // personal notes (synced; the app keeps its own copy on the device)
  pullNotes(sinceISO: string | null): Promise<NoteRecord[]>;
  /** False when the church server isn't updated yet to keep notes' pictures (the rest was saved). */
  pushNotes(notes: NoteRecord[]): Promise<boolean>;
  uploadNotePhoto(id: string, body: ArrayBuffer | Uint8Array, mime: string): Promise<void>;
  notePhotoUrl(id: string): Promise<string>;
  removeNotePhotos(ids: string[]): Promise<void>;
  /** The words in a picture of the member's handwritten notes, read by Claude. `about`: the sermon or passage, to make out names. */
  readNotePhoto(image: string, mime: string, about: string): Promise<string>;

  // Bible studies (anyone's own; synced like notes, private to their author)
  pullStudies(sinceISO: string | null): Promise<StudyRecord[]>;
  pushStudies(studies: StudyRecord[]): Promise<void>;

  // Sermon Workshop (pastors only; synced like notes, private to their author)
  pullPreps(sinceISO: string | null): Promise<PrepRecord[]>;
  pushPreps(preps: PrepRecord[]): Promise<void>;
  /** Save a photo of a handwritten page; returns where it is kept. */
  uploadPrepPhoto(prepId: string, file: { uri: string; base64?: string | null; mimeType?: string | null }): Promise<string>;
  /** A link to show a saved photo (short-lived for private files). */
  prepPhotoUrl(path: string): Promise<string>;
  removePrepPhotos(paths: string[]): Promise<void>;
  /** Ask Claude (the sermon-assist function). */
  assist<T = any>(req: AssistRequest): Promise<T>;

  // Pastor's Desk (pastors only; synced like notes, private to their author)
  pullPastoral(sinceISO: string | null): Promise<PastoralRecord[]>;
  pushPastoral(items: PastoralRecord[]): Promise<void>;

  // Prayer closet (anyone's own; synced like notes, private to their author)
  pullPrayerItems(sinceISO: string | null): Promise<PrayerItemRecord[]>;
  pushPrayerItems(items: PrayerItemRecord[]): Promise<void>;

  // A member's reading progress and settings (anyone's own, kept in step between their devices)
  pullMemberState(sinceISO: string | null): Promise<MemberStateRecord[]>;
  pushMemberState(rows: { key: string; value: unknown }[]): Promise<void>;

  // Live streaming: whether the church is live (anyone), and its settings (admins)
  liveNow(): Promise<LiveNow | null>;
  liveSettings(): Promise<LiveSettings | null>;
  updateLiveSettings(patch: Partial<Pick<LiveSettings, 'title' | 'ingest_url' | 'playback_url' | 'room_url' | 'shown'>>): Promise<void>;
  newStreamKey(): Promise<string>;
  liveStatus(): Promise<LiveStatus | null>;
  liveDestinations(): Promise<LiveDestination[]>;
  saveLiveDestination(d: Omit<LiveDestination, 'id' | 'created_at'> & { id?: string }): Promise<void>;
  deleteLiveDestination(id: string): Promise<void>;

  // push notifications
  registerPushToken(token: string, platform: string): Promise<void>;
}
