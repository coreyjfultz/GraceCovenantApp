import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { useSyncExternalStore } from 'react';

import { getDevotionalMeta } from './devotionals';
import { getCatalogEntry } from './library';
import { listenAlone, type SleepTimer } from './listening';
import { contentUrl } from './remote';
import { readStored, writeStored } from './storage';

/**
 * The devotionals and many of the library's books read aloud (docs/READ_ALOUD.md): one recording per
 * day's reading or chapter, with the time each paragraph starts. One player for the whole app, so
 * listening carries on from chapter to chapter and while you look at other things.
 */
const list: { voice: string; folder: string; readings: Record<string, [hash: string, seconds: number, steps: number[]]> } = require('../../content/readaloud/lewis.json');

export type Reading = { kind: 'book'; id: string; chapter: number } | { kind: 'devotional'; id: string; month: number; day: number; period: string };

export const readingKey = (r: Reading) => (r.kind === 'book' ? `b/${r.id}/${r.chapter}` : `d/${r.id}/${r.month}-${r.day}-${r.period}`);
export const hasReading = (r: Reading | null | undefined) => !!r && !!list.readings[readingKey(r)] && !!contentUrl('x');
/** How long a reading takes, in seconds (0 if it can't be listened to). */
export const readingSeconds = (r: Reading) => (hasReading(r) ? list.readings[readingKey(r)][1] : 0);
const audioBooks = new Set(Object.keys(list.readings).filter((k) => k.startsWith('b/')).map((k) => k.split('/')[1]));
/** Whether any of a book can be listened to. */
export const isAudioBook = (id: string) => audioBooks.has(id) && !!contentUrl('x');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function readingLabel(r: Reading): { title: string; from: string; author: string } {
  if (r.kind === 'book') {
    const b = getCatalogEntry(r.id);
    return { title: b?.chapters[r.chapter]?.title ?? '', from: b?.title ?? '', author: b?.author ?? '' };
  }
  const m = getDevotionalMeta(r.id);
  return { title: `${MONTHS[r.month - 1]} ${r.day}${r.period === 'daily' ? '' : `, ${r.period}`}`, from: m?.title ?? '', author: m?.author ?? '' };
}

/** Each recording begins with the title and (in a devotional) the day's verse, then the paragraphs. */
const LEAD = 2;

export type ReadAloudState = {
  /** What the player has (null when it is closed). */
  reading: Reading | null;
  key: string | null;
  /** The paragraph being read, or null during the title and the verse. */
  block: number | null;
  /** How far through that paragraph, 0 to 1 in twentieths. */
  within: number;
  /** Whole seconds. */
  time: number;
  duration: number;
  playing: boolean;
  loading: boolean;
  failed: boolean;
  rate: number;
  sleep: SleepTimer;
  sleepAt: number | null;
};

const CLOSED = { reading: null, key: null, block: null, within: 0, time: 0, duration: 0, playing: false, loading: false, failed: false, sleep: null, sleepAt: null };
let state: ReadAloudState = { ...CLOSED, rate: 1 };
const listeners = new Set<() => void>();
const set = (patch: Partial<ReadAloudState>) => {
  const next = { ...state, ...patch };
  if ((Object.keys(patch) as (keyof ReadAloudState)[]).every((k) => next[k] === state[k])) return;
  state = next;
  listeners.forEach((l) => l());
};

let player: AudioPlayer | null = null;
let starts: number[] = [];
let pendingSeek: number | null = null;
/** Where a jump is going: until the player gets there, its position is the old one. */
let seekTarget: number | null = null;
let loadTimer: ReturnType<typeof setTimeout> | null = null;
let onAdvance: ((from: Reading, to: Reading) => void) | null = null;
/** The reader follows the reading from chapter to chapter. */
export function setReadAloudAdvance(fn: typeof onAdvance) {
  onAdvance = fn;
}

// ── where you got to in each book, on this device ──
export type ListeningPlace = { chapter: number; time: number; at: string };
export const PLACES = 'listening-places';
let savedAt = 0;
function savePlace(time: number, chapter?: number) {
  const r = state.reading;
  if (r?.kind !== 'book') return;
  savedAt = Date.now();
  const place = { chapter: chapter ?? r.chapter, time: Math.floor(time), at: new Date().toISOString() };
  readStored<Record<string, ListeningPlace>>(PLACES, {}).then((all) => writeStored(PLACES, { ...all, [r.id]: place }));
}
function forgetPlace(id: string) {
  readStored<Record<string, ListeningPlace>>(PLACES, {}).then((all) => {
    const { [id]: _done, ...rest } = all;
    writeStored(PLACES, rest);
  });
}

function placeAt(t: number): Pick<ReadAloudState, 'block' | 'within' | 'time'> {
  let part = 0;
  for (let lo = 0, hi = starts.length - 1; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t + 0.2) {
      part = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const from = starts[part] ?? 0;
  const to = starts[part + 1] ?? state.duration;
  return { block: part < LEAD ? null : part - LEAD, within: to > from ? Math.round(Math.min(1, Math.max(0, (t - from) / (to - from))) * 20) / 20 : 0, time: Math.floor(t) };
}

function onStatus(s: AudioStatus) {
  if (!state.reading) return;
  if (s.isLoaded && pendingSeek !== null) {
    const at = pendingSeek;
    pendingSeek = null;
    player?.seekTo(at);
  }
  // A new recording may start at normal speed: keep the chosen one.
  if (s.isLoaded && Math.abs((s.playbackRate || 1) - state.rate) > 0.01) player?.setPlaybackRate(state.rate);
  if (s.isLoaded && loadTimer) {
    clearTimeout(loadTimer);
    loadTimer = null;
  }
  if (state.sleepAt && Date.now() >= state.sleepAt && s.playing) {
    player?.pause();
    set({ sleep: null, sleepAt: null });
  }
  if (s.didJustFinish) return finished();
  if (seekTarget !== null && s.currentTime >= seekTarget - 0.5 && s.currentTime < seekTarget + 1.5) seekTarget = null;
  const settled = pendingSeek === null && seekTarget === null;
  if (settled && s.isLoaded && s.currentTime > 0 && ((s.playing && Date.now() - savedAt > 10000) || (state.playing && !s.playing))) savePlace(s.currentTime);
  set({ playing: s.playing, loading: !s.isLoaded || (s.isBuffering && !s.playing && state.playing), failed: false, ...(settled ? placeAt(s.currentTime) : null) });
}

function finished() {
  const from = state.reading;
  if (!from) return;
  const next: Reading | null = from.kind === 'book' ? { ...from, chapter: from.chapter + 1 } : null;
  if (!next || !hasReading(next)) {
    if (from.kind === 'book') forgetPlace(from.id);
    set({ playing: false, sleep: state.sleep === 'chapter' ? null : state.sleep, time: state.duration });
    return;
  }
  if (state.sleep === 'chapter') {
    savePlace(0, from.kind === 'book' ? from.chapter + 1 : undefined);
    set({ playing: false, sleep: null, sleepAt: null, time: state.duration });
    return;
  }
  load(next, 0, true);
  onAdvance?.(from, next);
}

function load(reading: Reading, time: number, play: boolean) {
  const key = readingKey(reading);
  const e = list.readings[key];
  const url = e && contentUrl(`${list.folder}/${key}.${e[0]}.m4a`);
  if (!url) return;
  listenAlone('read-aloud', readAloud.close);
  let t = 0;
  starts = e[2].map((step) => (t += step) / 10);
  if (!player) {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    player = createAudioPlayer({ uri: url }, { updateInterval: 250 });
    player.addListener('playbackStatusUpdate', onStatus);
  } else {
    player.replace({ uri: url });
  }
  pendingSeek = time > 0 ? time : null;
  seekTarget = pendingSeek;
  player.setPlaybackRate(state.rate);
  if (play) player.play();
  set({ reading, key, duration: e[1], loading: true, failed: false, playing: play });
  set(placeAt(time));
  savedAt = Date.now();
  if (loadTimer) clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    loadTimer = null;
    if (state.loading) set({ failed: true, playing: false });
  }, 20000);
  const label = readingLabel(reading);
  try {
    player.setActiveForLockScreen(true, { title: label.title, artist: label.author, albumTitle: label.from }, { showSeekBackward: true, showSeekForward: true });
  } catch {
    /* not on this platform */
  }
}

function seek(to: number) {
  if (!player || !state.reading) return;
  const at = Math.max(0, Math.min(to, state.duration - 1));
  seekTarget = at;
  if (state.loading) pendingSeek = at;
  else player.seekTo(at);
  set(placeAt(at));
}

export const readAloud = {
  /** Start a reading: from a paragraph, from a time in seconds, or from its beginning. */
  play(reading: Reading, from: { block?: number; time?: number } = {}) {
    if (!hasReading(reading)) return;
    const steps = list.readings[readingKey(reading)][2];
    const time = from.block != null ? Math.max(0, steps.slice(0, from.block + LEAD + 1).reduce((a, b) => a + b, 0) / 10 - 0.15) : from.time ?? 0;
    if (player && !state.failed && state.key === readingKey(reading)) {
      seek(time);
      player.play();
      return;
    }
    load(reading, time, true);
  },
  toggle() {
    if (!state.reading) return;
    if (state.playing) return player?.pause();
    if (!player || state.failed) return load(state.reading, state.time, true);
    if (state.time >= state.duration - 1) seek(0); // it had finished: from the start again
    player.play();
  },
  /** Back or on by some seconds. */
  skip(seconds: number) {
    seek((seekTarget ?? player?.currentTime ?? state.time) + seconds);
  },
  setRate(rate: number) {
    player?.setPlaybackRate(rate);
    set({ rate });
  },
  setSleep(sleep: SleepTimer) {
    set({ sleep, sleepAt: typeof sleep === 'number' ? Date.now() + sleep * 60000 : null });
  },
  close() {
    if (player) {
      if (state.time > 0 && state.time < state.duration - 1) savePlace(state.time);
      try {
        player.setActiveForLockScreen(false);
      } catch {
        /* not on this platform */
      }
      player.pause();
      player.remove();
      player = null;
    }
    if (loadTimer) clearTimeout(loadTimer);
    loadTimer = null;
    pendingSeek = null;
    seekTarget = null;
    set(CLOSED);
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useReadAloud() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
