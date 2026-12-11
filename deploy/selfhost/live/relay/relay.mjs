/**
 * The church's live-stream relay (docs/LIVE_STREAMING.md).
 *
 * - Checks OBS's stream key for MediaMTX (POST /auth), against the key admins see in the app.
 * - Watches MediaMTX: when OBS starts, sends the stream on to every destination switched on in the
 *   app (YouTube, Facebook, Twitch, any RTMP address), one ffmpeg each, copying the video as it is
 *   (no re-encoding, so it needs little of the computer). A destination that drops is tried again.
 * - Puts the stream on Cloudflare R2 for the app and the website, when R2 is set up: ffmpeg cuts it
 *   into 2-second pieces (copied, not re-encoded) and the relay uploads them and the playlist.
 * - Makes the in-building feed: a copy with Opus sound and no B-frames, which browsers can play
 *   over WebRTC less than a second behind (MediaMTX path "room").
 * - Reports to the app (live_status): live or not, since when, and how each of these is doing.
 *
 * Settings (environment, .env.live): SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the same the
 * server functions use), MEDIAMTX_API, MEDIAMTX_RTMP, MEDIAMTX_RTSP; for R2 R2_ACCOUNT_ID (or
 * R2_ENDPOINT), R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_PREFIX (default
 * "church"); ROOM_FEED on (default), copy (OBS already sends no B-frames) or off.
 * No packages: Node and ffmpeg only.
 */
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import { bucket } from './s3.mjs';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const MTX_API = (process.env.MEDIAMTX_API || 'http://mediamtx:9997').replace(/\/+$/, '');
const MTX_RTMP = (process.env.MEDIAMTX_RTMP || 'rtmp://mediamtx:1935').replace(/\/+$/, '');
const MTX_RTSP = (process.env.MEDIAMTX_RTSP || 'rtsp://mediamtx:8554').replace(/\/+$/, '');
const STREAM = process.env.STREAM_PATH || 'church';
const ROOM = process.env.ROOM_PATH || 'room';
const ROOM_FEED = (process.env.ROOM_FEED || 'on').trim().toLowerCase();
const HLS_DIR = process.env.HLS_DIR || '/tmp/live';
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const R2_ENDPOINT = process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com` : '');
const R2 =
  R2_ENDPOINT && process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY
    ? bucket({
        endpoint: R2_ENDPOINT,
        bucket: process.env.R2_BUCKET.trim(),
        accessKeyId: process.env.R2_ACCESS_KEY_ID.trim(),
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY.trim(),
        region: process.env.R2_REGION || 'auto',
      })
    : null;
const R2_PREFIX = (process.env.R2_PREFIX || 'church').replace(/^\/+|\/+$/g, '');
const PLAYLIST = `${R2_PREFIX}/index.m3u8`;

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
  const ours = path === STREAM || path === ROOM;
  if ((action === 'read' || action === 'playback') && ours) return true;
  if (action !== 'publish' || !ours) return false;
  // OBS: stream key "church?key=…" (RTMP), or the password in an SRT stream id. The relay itself
  // publishes the in-building feed with the key as its RTSP password.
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
        // (The relay's own in-building feed asks first without its password, as RTSP does.)
        if (r.action === 'publish' && r.path === STREAM) log(ok ? 'OBS connected' : 'refused a stream with a wrong key', 'from', r.ip);
      } catch (e) {
        log('auth check failed:', e.message);
      }
      res.writeHead(ok ? 200 : 401).end();
    });
  })
  .listen(PORT, () => log(`relay listening on :${PORT}`));

// ── sending the stream on ──

const SOURCE = () => `${MTX_RTMP}/${STREAM}`;
const IN = () => ['-hide_banner', '-loglevel', 'error', '-rw_timeout', '15000000', '-i', SOURCE()];

/** The address ffmpeg sends to: the destination's address and its stream key. */
const target = (d) => (d.stream_key ? `${d.url.replace(/\/+$/, '')}/${d.stream_key}` : d.url);
/** Never show a stream key in a log or in the app. */
const hide = (text, w) => w.secrets.filter(Boolean).reduce((t, k) => t.split(k).join('••••'), String(text));

let live = false;
let startedAt = null;
/**
 * Everything ffmpeg is doing while live, by id: one per destination (its id in the app), and
 * "r2" and "room". { id, kind, name, argv, secrets, d?, proc, state, message, since, tries, timer, stopped }
 */
const workers = new Map();

const worker = (id, kind, name, argv, extra = {}) => ({
  id, kind, name, argv, secrets: [], proc: null, state: 'starting', message: '', since: new Date().toISOString(), tries: 0, stopped: false, ...extra,
});

function setState(w, state, message = '') {
  if (w.state === state && w.message === message) return;
  w.state = state;
  w.message = message;
  w.since = new Date().toISOString();
}

/** Try again later, waiting longer each time (5 s, 10, 20, 40, then every minute). */
function retry(w, why) {
  w.tries = (w.tries || 0) + 1;
  const wait = Math.min(60, 5 * 2 ** Math.min(w.tries - 1, 4));
  setState(w, 'retrying', why || `stopped; trying again in ${wait} s`);
  log(`${w.name}: stopped (${why}); again in ${wait} s`);
  clearTimeout(w.timer);
  w.timer = setTimeout(() => {
    if (live && !w.stopped) launch(w);
  }, wait * 1000);
}

async function launch(w) {
  setState(w, 'starting');
  let args;
  try {
    args = await w.argv(w);
  } catch (e) {
    if (live && !w.stopped) retry(w, hide(e.message, w));
    return;
  }
  if (!live || w.stopped) return;
  const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  w.proc = proc;
  let last = '';
  proc.stderr.on('data', (c) => {
    const lines = String(c).trim().split('\n').filter(Boolean);
    if (lines.length) last = hide(lines[lines.length - 1], w).slice(0, 300);
  });
  proc.on('error', (e) => {
    last = e.message;
  });
  // Still running after 10 seconds: it's going out.
  const upTimer = setTimeout(() => {
    if (w.proc === proc) {
      setState(w, 'live');
      w.tries = 0;
    }
  }, 10000);
  proc.on('close', (code) => {
    clearTimeout(upTimer);
    if (w.proc !== proc) return;
    w.proc = null;
    if (!live || w.stopped) return;
    retry(w, last || `ffmpeg exited with code ${code}`);
  });
  log(`${w.name}: ${w.kind === 'destination' ? 'sending' : 'started'}`);
}

function halt(w) {
  w.stopped = true;
  clearTimeout(w.timer);
  if (w.proc) w.proc.kill('SIGTERM');
  w.proc = null;
}

/** A destination: the stream as it is, to YouTube, Facebook, Twitch or any RTMP address. */
const destination = (d) =>
  worker(d.id, 'destination', d.name, () => [...IN(), '-c', 'copy', '-f', 'flv', target(d)], { d, secrets: [d.stream_key] });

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
  for (const [id, w] of workers) {
    if (w.kind !== 'destination') continue;
    const d = wanted.get(id);
    if (!d || d.url !== w.d.url || d.stream_key !== w.d.stream_key) {
      halt(w);
      workers.delete(id);
      log(`${w.name}: stopped (switched off or changed)`);
    } else {
      w.d = d;
      w.name = d.name;
    }
  }
  for (const d of list) {
    if (workers.has(d.id)) continue;
    const w = destination(d);
    workers.set(d.id, w);
    launch(w);
  }
}

// ── the in-building feed ──
// WebRTC (under a second behind) can't carry OBS's AAC sound or H.264 with B-frames, so this copy
// has Opus sound and, unless ROOM_FEED=copy, video re-encoded quickly at up to 720p without
// B-frames (about a third of one processor core for a 1080p stream). The relay publishes it with the stream key.

async function roomArgs(w) {
  const s = await getSettings(true);
  if (!s || !s.stream_key) throw new Error('no stream key yet (More → Live streaming in the app)');
  const key = encodeURIComponent(s.stream_key);
  w.secrets = [s.stream_key, key];
  const video =
    ROOM_FEED === 'copy'
      ? ['-c:v', 'copy']
      : ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-bf', '0', '-pix_fmt', 'yuv420p',
         '-vf', 'scale=-2:min(720\\,ih)', '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '2500k', '-g', '60'];
  const out = `${MTX_RTSP.replace(/^rtsp:\/\//, `rtsp://relay:${key}@`)}/${ROOM}`;
  return [...IN(), ...video, '-c:a', 'libopus', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-f', 'rtsp', '-rtsp_transport', 'tcp', out];
}

// ── the app and the website: Cloudflare R2 ──
// ffmpeg writes 2-second pieces and a playlist into HLS_DIR (memory); the relay uploads each new
// piece to <prefix>/s/<run>/sNNNNN.ts, then its own playlist to <prefix>/index.m3u8, the address
// the app and the website play. Pieces are deleted half a minute after they leave the playlist,
// and everything is cleared after the service (and when the relay starts).

const KEEP = 6; // pieces in the playlist: about 12 seconds
const cdn = { run: null, window: [], seq: 0, discSeq: 0, target: 2, gone: [], busy: false, timer: null, error: '' };

function playlist(ended = false) {
  cdn.target = Math.max(cdn.target, ...cdn.window.map((p) => Math.round(p.dur)));
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3', `#EXT-X-TARGETDURATION:${cdn.target}`, `#EXT-X-MEDIA-SEQUENCE:${cdn.seq}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${cdn.discSeq}`, '#EXT-X-INDEPENDENT-SEGMENTS'];
  for (const p of cdn.window) {
    if (p.disc) lines.push('#EXT-X-DISCONTINUITY');
    lines.push(`#EXTINF:${p.dur.toFixed(3)},`, p.uri);
  }
  if (ended) lines.push('#EXT-X-ENDLIST');
  return `${lines.join('\n')}\n`;
}

const putPlaylist = (ended) => R2.put(PLAYLIST, playlist(ended), 'application/vnd.apple.mpegurl', 'no-cache, no-store, max-age=0');

/** Each time ffmpeg (re)starts: a new folder, and a break in the playlist so players carry on. */
async function r2Args() {
  if (cdn.run) await rm(cdn.run.dir, { recursive: true, force: true }).catch(() => {});
  const id = Date.now().toString(36);
  const dir = `${HLS_DIR}/${id}`;
  await mkdir(dir, { recursive: true });
  cdn.run = { id, dir, done: new Set(), first: true };
  return [...IN(), '-c', 'copy', '-f', 'hls', '-hls_time', '2', '-hls_list_size', String(KEEP),
    '-hls_flags', 'delete_segments+independent_segments+temp_file', '-hls_segment_filename', `${dir}/s%05d.ts`, `${dir}/index.m3u8`];
}

async function deleteDue() {
  const now = Date.now();
  for (const g of cdn.gone.filter((x) => x.at <= now)) {
    await R2.del(g.key);
    cdn.gone.splice(cdn.gone.indexOf(g), 1);
  }
}

/** Upload what ffmpeg has finished since last time (twice a second while live). */
async function r2Poll() {
  const run = cdn.run;
  if (cdn.busy || !run) return;
  cdn.busy = true;
  try {
    let text = '';
    try {
      text = await readFile(`${run.dir}/index.m3u8`, 'utf8');
    } catch {
      return; // nothing yet
    }
    let dur = 2;
    let added = false;
    for (const line of text.split('\n').map((l) => l.trim())) {
      if (line.startsWith('#EXTINF:')) dur = parseFloat(line.slice(8)) || 2;
      if (!line || line.startsWith('#') || run.done.has(line)) continue;
      let body;
      try {
        body = await readFile(`${run.dir}/${line}`);
      } catch {
        run.done.add(line); // already gone: skip it
        continue;
      }
      const key = `${R2_PREFIX}/s/${run.id}/${line}`;
      await R2.put(key, body, 'video/mp2t', 'public, max-age=3600, immutable');
      run.done.add(line);
      cdn.window.push({ key, uri: `s/${run.id}/${line}`, dur, disc: run.first && cdn.seq + cdn.window.length > 0 });
      run.first = false;
      added = true;
      while (cdn.window.length > KEEP) {
        const old = cdn.window.shift();
        cdn.seq++;
        if (old.disc) cdn.discSeq++;
        cdn.gone.push({ key: old.key, at: Date.now() + 30000 });
      }
    }
    if (added) await putPlaylist(false);
    await deleteDue();
    if (cdn.error) log('R2: uploading again');
    cdn.error = '';
  } catch (e) {
    if (e.message !== cdn.error) log('R2:', e.message);
    cdn.error = e.message;
  } finally {
    cdn.busy = false;
  }
}

function r2Begin() {
  Object.assign(cdn, { run: null, window: [], seq: 0, discSeq: 0, target: 2, error: '' });
  clearInterval(cdn.timer);
  cdn.timer = setInterval(r2Poll, 500);
}

/** Off the air: end the playlist (players stop cleanly), then clear it all a minute later. */
async function r2End() {
  clearInterval(cdn.timer);
  cdn.timer = null;
  while (cdn.busy) await sleep(100);
  cdn.busy = true;
  try {
    if (cdn.window.length) await putPlaylist(true);
  } catch (e) {
    log('R2:', e.message);
  }
  for (const p of cdn.window) cdn.gone.push({ key: p.key, at: Date.now() + 60000 });
  cdn.window = [];
  if (cdn.run) await rm(cdn.run.dir, { recursive: true, force: true }).catch(() => {});
  cdn.run = null;
  cdn.busy = false;
  setTimeout(async () => {
    if (live || cdn.busy) return; // back on the air: the uploads clear them
    cdn.busy = true;
    try {
      await deleteDue();
      await R2.del(PLAYLIST);
    } catch (e) {
      log('R2: clearing up:', e.message);
    } finally {
      cdn.busy = false;
    }
  }, 65000);
}

/** When the relay starts: anything left from before (a restart mid-service) goes. */
async function r2Clear() {
  try {
    const keys = await R2.list(`${R2_PREFIX}/`);
    for (const k of keys) await R2.del(k);
    log(`R2: ready (bucket ${process.env.R2_BUCKET.trim()}, ${keys.length ? `cleared ${keys.length} old files` : 'empty'})`);
  } catch (e) {
    log('R2: could not reach the bucket:', e.message);
  }
}

const states = () =>
  Object.fromEntries(
    [...workers].map(([id, w]) => {
      let { state, message } = w;
      if (w.kind === 'r2' && cdn.error && state !== 'retrying') {
        state = 'retrying';
        message = `Upload failed: ${cdn.error}`.slice(0, 300);
      }
      return [id, { name: w.name, kind: w.kind, state, message, since: w.since }];
    }),
  );

async function goLive() {
  live = true;
  startedAt = new Date().toISOString();
  log('live: OBS is streaming');
  if (R2) {
    r2Begin();
    const w = worker('r2', 'r2', 'App & website (R2)', r2Args);
    workers.set(w.id, w);
    launch(w);
  }
  if (ROOM_FEED !== 'off') {
    const w = worker('room', 'room', 'In the building', roomArgs);
    workers.set(w.id, w);
    launch(w);
  }
  await reconcile();
  await report({ is_live: true, started_at: startedAt, ended_at: null, destinations: states() });
}

async function endLive() {
  live = false;
  for (const w of workers.values()) halt(w);
  workers.clear();
  log('off the air');
  if (R2) await r2End();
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
  await mkdir(HLS_DIR, { recursive: true }).catch(() => {});
  if (R2) await r2Clear();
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
    for (const w of workers.values()) halt(w);
    await report({ is_live: false, destinations: {} });
    process.exit(0);
  });
