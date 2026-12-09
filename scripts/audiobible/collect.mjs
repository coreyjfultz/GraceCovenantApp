#!/usr/bin/env node
/**
 * Gather the audio Bible made by the "Audio Bible" workflow (scripts/audiobible/render.py) and write
 * the list the app reads: content/bible/audio/kjv-lewis.json (each chapter's recording, its length
 * and when each verse starts).
 *
 *   node scripts/audiobible/collect.mjs <run id>    # download that run's recordings, then write the list
 *   node scripts/audiobible/collect.mjs             # only write the list from what is already here
 *
 * Recordings land in .content-publish/audiobible/audio/; `npm run content:publish` uploads the ones
 * the list names to the church website (app-content/audiobible/).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const OUT = path.join(ROOT, '.content-publish', 'audiobible');
const LIST = path.join(ROOT, 'content', 'bible', 'audio', 'kjv-lewis.json');
const REPO = 'coreyjfultz/GraceCovenantApp';
const run = process.argv[2];

if (run) {
  const gh = (...a) => execFileSync('gh', ['api', ...a], { maxBuffer: 1 << 30 });
  const { artifacts } = JSON.parse(gh(`repos/${REPO}/actions/runs/${run}/artifacts?per_page=100`).toString());
  const tmp = path.join(ROOT, '.content-publish', 'audiobible-zips');
  fs.mkdirSync(tmp, { recursive: true });
  for (const a of artifacts.filter((x) => x.name.startsWith('audiobible-'))) {
    const zip = path.join(tmp, `${a.name}.zip`);
    if (!fs.existsSync(zip) || fs.statSync(zip).size !== a.size_in_bytes) {
      console.log(`Downloading ${a.name} (${(a.size_in_bytes / 1e6).toFixed(0)} MB)…`);
      fs.writeFileSync(zip + '.part', gh(`repos/${REPO}/actions/artifacts/${a.id}/zip`));
      fs.renameSync(zip + '.part', zip);
    }
    fs.mkdirSync(OUT, { recursive: true });
    execFileSync('unzip', ['-q', '-o', zip, '-d', OUT]);
  }
}

const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'bible', 'kjv', 'meta.json'), 'utf8'));
const chapters = {};
let missing = 0;
let seconds = 0;
for (const b of meta.books) {
  for (let c = 1; c <= b.chapters; c++) {
    const f = path.join(OUT, 'timings', `${b.id}.${c}.json`);
    const t = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
    if (!t || !fs.existsSync(path.join(OUT, 'audio', t.file))) {
      missing++;
      continue;
    }
    // [file, length in seconds, when each verse starts in hundredths of a second]
    chapters[`${b.id}.${c}`] = [t.file, t.duration, t.starts.map((s) => Math.round(s * 100))];
    seconds += t.duration;
  }
}
fs.mkdirSync(path.dirname(LIST), { recursive: true });
fs.writeFileSync(LIST, JSON.stringify({ voice: 'Lewis', translation: 'kjv', folder: 'audiobible', chapters }) + '\n');
console.log(`${Object.keys(chapters).length} chapters (${(seconds / 3600).toFixed(1)} hours) in ${path.relative(ROOT, LIST)}${missing ? `; ${missing} not made yet` : ''}.`);
