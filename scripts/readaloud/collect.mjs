#!/usr/bin/env node
/**
 * Gather the recordings made by the "Read aloud" workflow (scripts/readaloud/render.py) and write the
 * list the app reads: content/readaloud/lewis.json (each reading's recording, its length and when
 * each paragraph starts).
 *
 *   npm run -s readaloud:text                       # first: what the recordings should say now
 *   node scripts/readaloud/collect.mjs <run id>     # download that run's recordings, then write the list
 *   node scripts/readaloud/collect.mjs              # only write the list from what is already here
 *
 * Recordings land in .content-publish/readaloud/audio/; `npm run content:publish` uploads the ones
 * the list names to the church website (app-content/readaloud/).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const OUT = path.join(ROOT, '.content-publish', 'readaloud');
const LIST = path.join(ROOT, 'content', 'readaloud', 'lewis.json');
const REPO = 'coreyjfultz/GraceCovenantApp';
const run = process.argv[2];

if (run) {
  const gh = (...a) => execFileSync('gh', ['api', ...a], { maxBuffer: 1 << 30 });
  const { artifacts } = JSON.parse(gh(`repos/${REPO}/actions/runs/${run}/artifacts?per_page=100`).toString());
  const zip = path.join(OUT, 'share.zip');
  for (const a of artifacts.filter((x) => x.name.startsWith('readaloud-'))) {
    const done = path.join(OUT, `.${a.id}.done`);
    if (fs.existsSync(done)) continue;
    console.log(`Downloading ${a.name} (${(a.size_in_bytes / 1e6).toFixed(0)} MB)…`);
    fs.writeFileSync(zip, gh(`repos/${REPO}/actions/artifacts/${a.id}/zip`));
    execFileSync('unzip', ['-q', '-o', zip, '-d', OUT]);
    fs.rmSync(zip);
    fs.writeFileSync(done, '');
  }
}

// What the list already names stays, if its recording isn't here (it is on the church website).
const before = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')).readings : {};
const readings = {};
let kept = 0;
let missing = 0;
let seconds = 0;
let bytes = 0;
for (const line of fs.readFileSync(path.join(OUT, 'say.jsonl'), 'utf8').trim().split('\n')) {
  const { key, parts } = JSON.parse(line);
  const f = path.join(OUT, 'timings', `${key.replaceAll('/', '~')}.json`);
  const t = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
  const file = t && path.join(OUT, 'audio', t.file);
  if (!t || !fs.existsSync(file) || t.starts.length !== parts.length) {
    if (before[key]?.[2].length === parts.length) {
      readings[key] = before[key];
      kept++;
    } else missing++;
    continue;
  }
  // [the hash in the file's name, length in seconds, when the title, the verse and each paragraph
  //  start, in tenths of a second, each counted from the one before]
  const starts = t.starts.map((s) => Math.round(s * 10));
  readings[key] = [t.file.split('.').at(-2), Math.round(t.duration), starts.map((s, i) => s - (starts[i - 1] ?? 0))];
  seconds += t.duration;
  bytes += fs.statSync(file).size;
}
fs.mkdirSync(path.dirname(LIST), { recursive: true });
fs.writeFileSync(LIST, JSON.stringify({ voice: 'Lewis', folder: 'readaloud', readings }) + '\n');
console.log(`${Object.keys(readings).length} readings (${kept ? `${kept} as they were; the rest ` : ''}${(seconds / 3600).toFixed(1)} hours, ${(bytes / 1e9).toFixed(2)} GB) in ${path.relative(ROOT, LIST)}${missing ? `; ${missing} not made yet` : ''}.`);
