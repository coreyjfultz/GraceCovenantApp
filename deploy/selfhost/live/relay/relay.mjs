/**
 * The church's live-stream relay (docs/LIVE_STREAMING.md).
 *
 * - Checks OBS's stream key for MediaMTX (POST /auth), against the key admins see in the app.
 * - Watches MediaMTX: when OBS starts, sends the stream on to every destination switched on in the
 *   app (YouTube, Facebook, Twitch, any RTMP address), one ffmpeg each, copying the video as it is
 *   (no re-encoding, so it needs little of the computer). A destination that drops is tried again.
 * - Reports to the app (live_status): live or not, since when, and how each destination is doing.
 *
 * Settings (environment, .env.live): SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the same the
 * server functions use), MEDIAMTX_API, MEDIAMTX_RTMP. No packages: Node and ffmpeg only.
 */
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import http from 'node:http';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const MTX_API = (process.env.MEDIAMTX_API || 'http://mediamtx:9997').replace(/\/+$/, '');
const MTX_RTMP = (process.env.MEDIAMTX_RTMP || 'rtmp://mediamtx:1935').replace(/\/+$/, '');
const STREAM = process.env.STREAM_PATH || 'church';
const PORT = Number(process.env.PORT || 9990);
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const POLL_MS = Number(process.env.POLL_MS || 3000);
const RECONCILE_MS = Number(process.env.RECONCILE_MS || 15000);
const REPORT_MS = Number(process.env.REPORT_MS || 20000);

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('relay: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (.env.live)');
  process.exit(1);
}

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ── the app's database, through its REST API with the service key ──

async function rest(path, init = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${path.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
}

let settings = null;
let settingsAt = 0;
async function getSettings(fresh = false) {
  if (!fresh && settings && Date.now() - settingsAt < 15000) return settings;
  const rows = await rest('live_settings?id=eq.1&select=stream_key,title');
  settings = rows[0] || null;
  settingsAt = Date.now();
  return settings;
}

const report = (patch) =>
  rest('live_status?id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) }).catch((e) =>
    log('report failed:', e.message),
  );

// ── OBS's stream key (MediaMTX asks before letting anyone publish) ──

const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

async function allowed(req) {
  const { action, path, query, password } = req;
  if ((action === 'read' || action === 'playback') && path === STREAM) return true;
  if (action !== 'publish' || path !== STREAM) return false;
  // OBS: stream key "church?key=…" (RTMP), or the password in an SRT stream id.
  const key = new URLSearchParams(query || '').get('key') || password || '';
  if (!key) return false;
  let s = await getSettings();
  if (s && same(key, s.stream_key)) return true;
  // The key may just have been changed in the app.
  s = await getSettings(true);
  return !!s && same(key, s.stream_key);
}

http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200).end('ok');
      return;
    }
    if (req.method !== 'POST' || req.url !== '/auth') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 65536) req.destroy();
    });
    req.on('end', async () => {
      let ok = false;
      try {
        const r = JSON.parse(body || '{}');
        ok = await allowed(r);
        if (r.action === 'publish') log(ok ? 'OBS connected' : 'refused a stream with a wrong key', 'from', r.ip);
      } catch (e) {
        log('auth check failed:', e.message);
      }
      res.writeHead(ok ? 200 : 401).end();
    });
  })
  .listen(PORT, () => log(`relay listening on :${PORT}`));

// ── sending the stream on ──

/** The address ffmpeg sends to: the destination's address and its stream key. */
const target = (d) => (d.stream_key ? `${d.url.replace(/\/+$/, '')}/${d.stream_key}` : d.url);
/** Never show a stream key in a log or in the app. */
const hide = (text, d) => (d.stream_key ? String(text).split(d.stream_key).join('••••') : String(text));

let live = false;
let startedAt = null;
/** destination id → { d, proc, state, message, since, tries, timer } */
const running = new Map();

function setState(r, state, message = '') {
  if (r.state === state && r.message === message) return;
  r.state = state;
  r.message = message;
  r.since = new Date().toISOString();
}

function launch(r) {
  const { d } = r;
  setState(r, 'starting');
  const args = ['-hide_banner', '-loglevel', 'error', '-rw_timeout', '15000000', '-i', `${MTX_RTMP}/${STREAM}`, '-c', 'copy', '-f', 'flv', target(d)];
  const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  r.proc = proc;
  let last = '';
  proc.stderr.on('data', (c) => {
    const lines = String(c).trim().split('\n').filter(Boolean);
    if (lines.length) last = hide(lines[lines.length - 1], d).slice(0, 300);
  });
  // Still running after 10 seconds: it's going out.
  const upTimer = setTimeout(() => {
    if (r.proc === proc) {
      setState(r, 'live');
      r.tries = 0;
    }
  }, 10000);
  proc.on('exit', (code) => {
    clearTimeout(upTimer);
    if (r.proc !== proc) return;
    r.proc = null;
    if (!live || r.stopped) return;
    r.tries = (r.tries || 0) + 1;
    const wait = Math.min(60, 5 * 2 ** Math.min(r.tries - 1, 4));
    setState(r, 'retrying', last || `stopped (code ${code}); trying again in ${wait} s`);
    log(`${d.name}: stopped (${hide(last || `code ${code}`, d)}); again in ${wait} s`);
    r.timer = setTimeout(() => {
      if (live && !r.stopped) launch(r);
    }, wait * 1000);
  });
  log(`${d.name}: sending`);
}

function halt(r) {
  r.stopped = true;
  clearTimeout(r.timer);
  if (r.proc) r.proc.kill('SIGTERM');
  r.proc = null;
}

/** Start the destinations switched on, stop those switched off or changed. */
async function reconcile() {
  let list;
  try {
    list = await rest('live_destinations?enabled=eq.true&select=id,name,url,stream_key&order=created_at');
  } catch (e) {
    log('could not read the destinations:', e.message);
    return;
  }
  const wanted = new Map(list.map((d) => [d.id, d]));
  for (const [id, r] of running) {
    const d = wanted.get(id);
    if (!d || d.url !== r.d.url || d.stream_key !== r.d.stream_key) {
      halt(r);
      running.delete(id);
      log(`${r.d.name}: stopped (switched off or changed)`);
    } else r.d = d;
  }
  for (const d of list) {
    if (running.has(d.id)) continue;
    const r = { d, proc: null, state: 'starting', message: '', since: new Date().toISOString(), tries: 0, stopped: false };
    running.set(d.id, r);
    launch(r);
  }
}

const states = () =>
  Object.fromEntries([...running].map(([id, r]) => [id, { name: r.d.name, state: r.state, message: r.message, since: r.since }]));

async function goLive() {
  live = true;
  startedAt = new Date().toISOString();
  log('live: OBS is streaming');
  await reconcile();
  await report({ is_live: true, started_at: startedAt, ended_at: null, destinations: states() });
}

async function endLive() {
  live = false;
  for (const r of running.values()) halt(r);
  running.clear();
  log('off the air');
  await report({ is_live: false, ended_at: new Date().toISOString(), destinations: {} });
}

async function streaming() {
  try {
    const res = await fetch(`${MTX_API}/v3/paths/get/${STREAM}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    return !!(await res.json()).ready;
  } catch {
    return null; // MediaMTX not answering: leave things as they are
  }
}

let lastReconcile = 0;
let lastReport = 0;
async function tick() {
  const on = await streaming();
  if (on === true && !live) {
    await goLive();
    lastReconcile = lastReport = Date.now();
  } else if (on === false && live) {
    await endLive();
    lastReport = Date.now();
  } else if (live && Date.now() - lastReconcile > RECONCILE_MS) {
    lastReconcile = Date.now();
    await reconcile();
  }
  // Keep the app's "live" fresh (it stops counting after 2 minutes without a report).
  if (Date.now() - lastReport > REPORT_MS) {
    lastReport = Date.now();
    await report(live ? { is_live: true, destinations: states() } : { is_live: false });
  }
}

(async function loop() {
  await report({ is_live: false, destinations: {} });
  for (;;) {
    try {
      await tick();
    } catch (e) {
      log('error:', e.message);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
})();

for (const sig of ['SIGTERM', 'SIGINT'])
  process.on(sig, async () => {
    for (const r of running.values()) halt(r);
    await report({ is_live: false, destinations: {} });
    process.exit(0);
  });
