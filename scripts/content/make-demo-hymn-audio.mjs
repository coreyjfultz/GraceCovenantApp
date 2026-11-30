#!/usr/bin/env node
/**
 * Generates simple demo organ accompaniment for the sample hymnal (OLD HUNDREDTH),
 * and writes the exact line timings into content/hymnal/hymnal.json so the
 * follow-along highlighting is perfectly in step.
 *
 * Your own recordings replace these: drop an .mp3 in content/hymnal/audio/,
 * set the hymn's "audio" field, and record timings with the in-app Sync tool.
 *
 * Requires ffmpeg.  Usage:  node scripts/content/make-demo-hymn-audio.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const hymnalPath = path.join(root, 'content/hymnal/hymnal.json');
const audioDir = path.join(root, 'content/hymnal/audio');
const RATE = 22050;
const BEAT = 0.62; // seconds per beat (~97 bpm)

const NOTE = { D4: 62, E4: 64, 'F#4': 66, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74 };
const freq = (m) => 440 * 2 ** ((m - 69) / 12);

// OLD HUNDREDTH (G major). First and last notes of each line are held.
const LINES = [
  ['G4', 'G4', 'F#4', 'E4', 'D4', 'G4', 'A4', 'B4'],
  ['B4', 'B4', 'B4', 'A4', 'G4', 'C5', 'B4', 'A4'],
  ['G4', 'A4', 'B4', 'A4', 'G4', 'E4', 'F#4', 'G4'],
  ['D5', 'B4', 'G4', 'A4', 'C5', 'B4', 'A4', 'G4'],
];
// Supporting bass (root of a simple I–IV–V harmonization), one per melody note.
const BASS = [
  ['G4', 'E4', 'D4', 'C5', 'B4', 'E4', 'D4', 'G4'],
  ['G4', 'G4', 'E4', 'D4', 'E4', 'A4', 'G4', 'D4'],
  ['E4', 'D4', 'G4', 'D4', 'E4', 'C5', 'D4', 'G4'],
  ['B4', 'E4', 'E4', 'D4', 'A4', 'G4', 'D4', 'G4'],
];
const durs = [2, 1, 1, 1, 1, 1, 1, 2];
const BREATH = 1; // beat of rest between lines

function render(stanzas, withIntro) {
  const events = []; // {t, dur, midi, gain}
  const lineStarts = [];
  let t = 0.4;
  const playLine = (li, record) => {
    if (record) lineStarts.push(Number(t.toFixed(2)));
    LINES[li].forEach((n, i) => {
      const d = durs[i] * BEAT;
      events.push({ t, dur: d * 0.95, midi: NOTE[n], gain: 0.5 });
      events.push({ t, dur: d * 0.95, midi: NOTE[n] - 12, gain: 0.22 });
      events.push({ t, dur: d * 0.95, midi: NOTE[BASS[li][i]] - 24, gain: 0.3 });
      t += d;
    });
    t += BREATH * BEAT;
  };
  let intro = 0;
  if (withIntro) {
    playLine(3, false); // play the last line as an introduction
    intro = Number(t.toFixed(2));
    t += BEAT;
  }
  for (let s = 0; s < stanzas; s++) {
    for (let l = 0; l < 4; l++) playLine(l, true);
    t += BEAT; // breath between stanzas
  }
  const total = t + 2;
  const buf = new Float32Array(Math.ceil(total * RATE));
  for (const e of events) {
    const f = freq(e.midi);
    const start = Math.floor(e.t * RATE);
    const len = Math.floor(e.dur * RATE);
    for (let i = 0; i < len && start + i < buf.length; i++) {
      const x = i / RATE;
      const env = Math.min(1, x / 0.03) * Math.min(1, (len - i) / RATE / 0.08);
      const w = 2 * Math.PI * f * x;
      // organ-like: fundamental + a few harmonics
      const s = Math.sin(w) + 0.45 * Math.sin(2 * w) + 0.25 * Math.sin(3 * w) + 0.12 * Math.sin(4 * w) + 0.06 * Math.sin(6 * w);
      buf[start + i] += s * env * e.gain * 0.32;
    }
  }
  return { buf, lineStarts, intro };
}

function writeWav(file, buf) {
  const data = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) data.writeInt16LE(Math.max(-1, Math.min(1, buf[i])) * 32767 | 0, i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

const hymnal = JSON.parse(fs.readFileSync(hymnalPath, 'utf8'));
fs.mkdirSync(audioDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hymn-'));
for (const [id, stanzas, file] of [['1', 4, '001-old-hundredth.mp3'], ['2', 1, '002-doxology.mp3']]) {
  const { buf, lineStarts, intro } = render(stanzas, true);
  const wav = path.join(tmp, `${id}.wav`);
  writeWav(wav, buf);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-af', 'aecho=0.8:0.6:60|110:0.25|0.15,volume=1.6', '-ac', '1', '-b:a', '64k', path.join(audioDir, file)]);
  const hymn = hymnal.hymns.find((h) => h.id === id);
  hymn.audio = file;
  hymn.sync = { intro, lines: lineStarts };
  console.log(`${file}: ${lineStarts.length} lines, ${(buf.length / RATE).toFixed(1)}s`);
}
fs.writeFileSync(hymnalPath, JSON.stringify(hymnal, null, 2) + '\n');
