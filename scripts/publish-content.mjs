#!/usr/bin/env node
/**
 * Publish the library books and commentaries that the app downloads on demand, and the recordings
 * it streams: the hymnal's accompaniment (organ and piano), the audio Bible, and the devotionals and
 * books read aloud.
 *
 *   npm run content:index          # first: decides what is built in vs downloaded (content/bundled.txt)
 *   npm run content:publish        # prepares .content-publish/app-content/ and uploads what's new
 *
 * The files go to the folder named by church.config.ts → content.baseUrl (on the church's
 * Hostinger website: public_html/app-content). Each file's name carries a hash of its contents,
 * so files never change once published: only new or changed books are uploaded, and the app
 * fetches the new name when a book is updated.
 *
 * Uploading uses Hostinger's file-upload link (TUS). Get one in hPanel or through Hostinger's API
 * ("Generate upload URL" for the website) and pass it in the environment:
 *   HOSTINGER_UPLOAD_URL=… HOSTINGER_AUTH_KEY=… HOSTINGER_REST_AUTH_KEY=… npm run content:publish
 * Without those, the script only prepares the folder (upload it with FTP or the File Manager).
 * Options: --only readaloud/ (just the files whose names start so; quicker than looking for them all),
 *          --dry-run (list what would upload), --all (upload everything, not only missing files).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const C = path.join(ROOT, 'content');
const OUT = path.join(ROOT, '.content-publish', 'app-content');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const ALL = args.includes('--all');
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';

const config = fs.readFileSync(path.join(ROOT, 'src/church.config.ts'), 'utf8');
const BASE = (config.match(/content:\s*\{[^}]*baseUrl:\s*'([^']+)'/) || [])[1]?.replace(/\/+$/, '');
if (!BASE) throw new Error('Set church.config.ts → content.baseUrl first.');
const FOLDER = new URL(BASE).pathname.replace(/^\/+|\/+$/g, ''); // e.g. "app-content"

const files = JSON.parse(fs.readFileSync(path.join(C, 'remote-files.json'), 'utf8'));
fs.rmSync(OUT, { recursive: true, force: true });
const missing = files.filter((f) => !fs.existsSync(path.join(C, f.from)));
if (missing.length) {
  // content/study/ (the Sermon Workshop's indexes) isn't kept in git: it is rebuilt by content:index.
  throw new Error(`${missing.length} files are missing (e.g. content/${missing[0].from}). Run \`npm run content:index\` first.`);
}
for (const f of files) {
  const dest = path.join(OUT, f.to);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(C, f.from), dest);
}
// Let the app's web version read the files, and let phones cache them for good (names never change).
fs.writeFileSync(
  path.join(OUT, '.htaccess'),
  ['<IfModule mod_headers.c>', '  Header set Access-Control-Allow-Origin "*"', '  Header set Cache-Control "public, max-age=31536000, immutable"', '</IfModule>', 'Options -Indexes', ''].join('\n'),
);
// The hymnal's accompaniment recordings, made by scripts/hymnal/import_gcc.py --audio.
const AUDIO = path.join(ROOT, '.content-publish', 'hymnal-audio');
const hymnal = JSON.parse(fs.readFileSync(path.join(C, 'hymnal', 'hymnal.json'), 'utf8'));
const wanted = (hymnal.hymns ?? []).flatMap((h) => [h.audio, ...Object.values(h.voices ?? {})]).filter((a) => a && a.startsWith('hymnal/'));
const unmade = wanted.filter((a) => !fs.existsSync(path.join(AUDIO, path.basename(a))));
if (unmade.length) console.log(`${unmade.length} hymn recordings aren't made yet (e.g. ${unmade[0]}): run python3 scripts/hymnal/import_gcc.py --audio. Skipping those.`);
for (const a of wanted) {
  if (unmade.includes(a)) continue;
  fs.mkdirSync(path.join(OUT, 'hymnal'), { recursive: true });
  fs.copyFileSync(path.join(AUDIO, path.basename(a)), path.join(OUT, a));
  files.push({ from: null, to: a });
}
// The audio Bible's recordings, made by the "Audio Bible" workflow and gathered by
// scripts/audiobible/collect.mjs; content/bible/audio/kjv-lewis.json names the ones the app plays.
const READ = path.join(ROOT, '.content-publish', 'audiobible', 'audio');
const bibleAudio = JSON.parse(fs.readFileSync(path.join(C, 'bible', 'audio', 'kjv-lewis.json'), 'utf8'));
const readings = Object.values(bibleAudio.chapters).map(([file]) => file);
const unread = readings.filter((f) => !fs.existsSync(path.join(READ, f)));
if (unread.length) console.log(`${unread.length} audio Bible chapters aren't here (e.g. ${unread[0]}): run node scripts/audiobible/collect.mjs <run id>. Skipping those.`);
for (const f of readings) {
  if (unread.includes(f)) continue;
  const to = `${bibleAudio.folder}/${f}`;
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.copyFileSync(path.join(READ, f), path.join(OUT, to));
  files.push({ from: null, to });
}
// The devotionals and books read aloud, made by the "Read aloud" workflow and gathered by
// scripts/readaloud/collect.mjs; content/readaloud/lewis.json names the ones the app plays.
const ALOUD = path.join(ROOT, '.content-publish', 'readaloud', 'audio');
const aloud = JSON.parse(fs.readFileSync(path.join(C, 'readaloud', 'lewis.json'), 'utf8'));
const spoken = Object.entries(aloud.readings).map(([key, [hash]]) => `${key}.${hash}.m4a`);
const unspoken = spoken.filter((f) => !fs.existsSync(path.join(ALOUD, f)));
if (unspoken.length) console.log(`${unspoken.length} readings aloud aren't here (e.g. ${unspoken[0]}): run node scripts/readaloud/collect.mjs <run id>. Skipping those.`);
for (const f of spoken) {
  if (unspoken.includes(f)) continue;
  const to = `${aloud.folder}/${f}`;
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.linkSync(path.join(ALOUD, f), path.join(OUT, to)); // the same file under another name: no second copy
  files.push({ from: null, to });
}
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(OUT, f.to)).size, 0);
console.log(`Prepared ${files.length} files (${(bytes / 1e6).toFixed(0)} MB) in ${path.relative(ROOT, OUT)}/`);

const UPLOAD = process.env.HOSTINGER_UPLOAD_URL?.replace(/\/+$/, '');
const AUTH = process.env.HOSTINGER_AUTH_KEY;
const REST = process.env.HOSTINGER_REST_AUTH_KEY;
if (!UPLOAD || !AUTH || !REST) {
  console.log(`No upload link set — upload ${path.relative(ROOT, OUT)}/ to public_html/${FOLDER}/ yourself, or see the header of this script.`);
  process.exit(0);
}

const published = async (rel) => {
  try {
    const r = await fetch(`${BASE}/${rel}`, { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
};
const headers = { 'X-Auth': AUTH, 'X-Auth-Rest': REST, 'Tus-Resumable': '1.0.0' };
async function upload(rel) {
  const data = fs.readFileSync(path.join(OUT, rel));
  const url = `${UPLOAD}/${FOLDER}/${rel}?override=true`;
  const make = await fetch(url, { method: 'POST', headers: { ...headers, 'Upload-Length': String(data.length), 'Upload-Offset': '0' } });
  if (make.status === 403 || make.status === 429) throw Object.assign(new Error(`${rel}: the host refused it (${make.status})`), { refused: true });
  if (make.status !== 201) throw new Error(`${rel}: create failed (${make.status} ${await make.text()})`);
  const put = await fetch(url, { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/offset+octet-stream', 'Upload-Offset': '0' }, body: data });
  if (put.status !== 204) throw new Error(`${rel}: upload failed (${put.status} ${await put.text()})`);
}

// Several at a time: with the audio Bible there are nearly two thousand files, and each request
// to the website takes about a second.
async function eachAtOnce(list, fn, at = 4) {
  let next = 0;
  await Promise.all(Array.from({ length: at }, async () => { while (next < list.length) await fn(list[next++]); }));
}

const all = ['.htaccess', ...files.map((f) => f.to)].filter((f) => f.startsWith(ONLY));
const todo = [];
await eachAtOnce(all, async (rel) => { if (ALL || rel === '.htaccess' || !(await published(rel))) todo.push(rel); });
console.log(`${todo.length} file(s) to upload${DRY ? ' (dry run)' : ''}.`);
if (DRY) {
  for (const rel of todo.slice(0, 50)) console.log('  ' + rel);
  process.exit(0);
}
let done = 0;
await eachAtOnce(todo, async (rel) => {
  for (let tries = 1; ; tries++) {
    try {
      await upload(rel);
      break;
    } catch (e) {
      // The host refuses for a while when asked too much too fast (and for good once the link has expired).
      if (e.refused && tries < 6) {
        console.log(`  the host refused ${rel}: waiting ${tries} min`);
        await new Promise((r) => setTimeout(r, 60000 * tries));
        continue;
      }
      if (e.refused) throw new Error(`${e.message}. Get a new upload link, then run this again: it carries on from here.`);
      if (tries >= 3) throw e;
      await new Promise((r) => setTimeout(r, 2000 * tries));
    }
  }
  if (++done % 25 === 0 || done === todo.length) console.log(`  uploaded ${done}/${todo.length}`);
});
console.log('Done.');
