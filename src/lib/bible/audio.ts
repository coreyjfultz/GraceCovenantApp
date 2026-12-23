import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { useSyncExternalStore } from 'react';

import { contentUrl } from '../remote';
import { adjacentChapter, getBook } from './books';
import { getNasbRecording, isTranslationAvailable, type TranslationId } from './source';

/**
 * The audio Bible, one recording per chapter with the time each verse starts: the KJV read by "Lewis"
 * (scripts/audiobible/), and the NASB 1995 from YouVersion (docs/NASB.md), whose links are asked for
 * chapter by chapter and don't last. One player for the whole app, so listening carries on from
 * chapter to chapter and while you look at other things.
 */
const list: { voice: string; folder: string; chapters: Record<string, [file: string, seconds: number, starts: number[]]> } = require('../../../content/bible/audio/kjv-lewis.json');

export const BIBLE_VOICE = list.voice;
export const AUDIO_SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
/** Minutes, or 'chapter' to stop at the end of the chapter. */
export type SleepTimer = null | 15 | 30 | 60 | 'chapter';
export const SLEEP_CHOICES: SleepTimer[] = [null, 15, 30, 60, 'chapter'];

export type BibleAudioState = {
  /** The chapter the player has (null when it is closed). */
  book: string | null;
  chapter: number;
  translation: TranslationId;
  /** Who reads, or whose recording it is. */
  credit: string;
  /** The verse being read (0 while the chapter's title is read). */
  verse: number;
  verses: number;
  playing: boolean;
  loading: boolean;
  failed: boolean;
  /** Why it failed, when the server said. */
  message: string | null;
  rate: number;
  sleep: SleepTimer;
  sleepAt: number | null;
};

function entry(book: string, chapter: number) {
  return list.chapters[`${book}.${chapter}`] ?? null;
}
/** Whether this chapter can be listened to in this translation. */
export function hasBibleAudio(translation: TranslationId, book: string, chapter: number) {
  if (translation === 'nasb1995') return isTranslationAvailable('nasb1995');
  return !!entry(book, chapter) && !!contentUrl('x');
}

type Recording = { url: string; starts: number[]; credit: string; until: number };
const nasbLinks = new Map<string, Recording>();
/** A recording ready to play now, if there is one. */
function ready(translation: TranslationId, book: string, chapter: number): Recording | null {
  if (translation === 'nasb1995') {
    const r = nasbLinks.get(`${book}.${chapter}`);
    return r && r.until > Date.now() ? r : null;
  }
  const e = entry(book, chapter);
  const url = e && contentUrl(`${list.folder}/${e[0]}`);
  return e && url ? { url, starts: e[2].map((cs) => cs / 100), credit: `KJV, read by ${BIBLE_VOICE}`, until: Infinity } : null;
}
async function fetchNasb(book: string, chapter: number) {
  const r = await getNasbRecording(book, chapter);
  nasbLinks.set(`${book}.${chapter}`, r);
  return r;
}
export function chapterLabel(book: string, chapter: number) {
  const b = getBook(book);
  return `${b?.name === 'Psalms' ? 'Psalm' : b?.name ?? book} ${chapter}`;
}

let state: BibleAudioState = { book: null, chapter: 0, translation: 'kjv', credit: '', verse: 0, verses: 0, playing: false, loading: false, failed: false, message: null, rate: 1, sleep: null, sleepAt: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<BibleAudioState>) => {
  const next = { ...state, ...patch };
  if ((Object.keys(patch) as (keyof BibleAudioState)[]).every((k) => next[k] === state[k])) return;
  state = next;
  listeners.forEach((l) => l());
};

let player: AudioPlayer | null = null;
let starts: number[] = [];
let pendingSeek: number | null = null;
/** Where a jump is going: until the player gets there, its position is the old one. */
let seekTarget: number | null = null;
let loadTimer: ReturnType<typeof setTimeout> | null = null;
/** Counts the chapters loaded, so an answer that comes after you've moved on is dropped. */
let loads = 0;
/** Asking for a recording's link: the player still has the one before. */
let waiting = false;
/** When the link in the player stops being good. */
let until = Infinity;
/** The chapter whose link was asked for ahead of time. */
let ahead = '';
let onAdvance: ((from: { book: string; chapter: number; translation: TranslationId }, to: { book: string; chapter: number }) => void) | null = null;

/** The Bible screen follows the reading from chapter to chapter. */
export function setBibleAudioAdvance(fn: typeof onAdvance) {
  onAdvance = fn;
}

function verseAt(t: number) {
  let lo = 0;
  let hi = starts.length - 1;
  let v = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t + 0.2) {
      v = mid + 1;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return v;
}

function lockScreen() {
  if (!player || !state.book) return;
  const title = chapterLabel(state.book, state.chapter);
  const meta = state.translation === 'nasb1995'
    ? { title, artist: 'New American Standard Bible 1995', albumTitle: state.credit }
    : { title, artist: 'King James Bible', albumTitle: `Read by ${BIBLE_VOICE}` };
  try {
    player.setActiveForLockScreen(true, meta, { showSeekBackward: true, showSeekForward: true });
  } catch {
    /* not on this platform */
  }
}

function onStatus(s: AudioStatus) {
  if (waiting) return;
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
  if (s.didJustFinish) {
    finished();
    return;
  }
  // Near the end, ask for the next chapter's link, so the reading goes straight on (and a phone with
  // its screen off isn't left waiting in silence).
  if (state.translation === 'nasb1995' && state.book && s.playing && s.duration > 0 && s.duration - s.currentTime < 60 && state.sleep !== 'chapter') {
    const next = adjacentChapter(state.book, state.chapter, 1);
    const key = next ? `${next.book}.${next.chapter}` : '';
    if (next && ahead !== key && !ready('nasb1995', next.book, next.chapter)) {
      ahead = key;
      fetchNasb(next.book, next.chapter).catch(() => {});
    }
  }
  if (seekTarget !== null && s.currentTime >= seekTarget - 0.05 && s.currentTime < seekTarget + 1.5) seekTarget = null;
  const settled = pendingSeek === null && seekTarget === null;
  set({ playing: s.playing, loading: !s.isLoaded || (s.isBuffering && !s.playing && state.playing), verse: settled ? verseAt(s.currentTime) : state.verse, failed: false, message: null });
}

function finished() {
  if (!state.book) return;
  if (state.sleep === 'chapter') {
    set({ playing: false, sleep: null, sleepAt: null });
    return;
  }
  const from = { book: state.book, chapter: state.chapter, translation: state.translation };
  const next = adjacentChapter(from.book, from.chapter, 1);
  if (!next || !hasBibleAudio(from.translation, next.book, next.chapter)) {
    set({ playing: false });
    return;
  }
  load(from.translation, next.book, next.chapter, 0, true);
  onAdvance?.(from, next);
}

/** Load a chapter, at a verse or (coming back to it) at a time in seconds. */
async function load(translation: TranslationId, book: string, chapter: number, verse: number, play: boolean, time?: number) {
  const n = ++loads;
  let r = ready(translation, book, chapter);
  if (!r) {
    if (translation !== 'nasb1995') return;
    waiting = true;
    if (loadTimer) clearTimeout(loadTimer);
    loadTimer = null;
    player?.pause();
    set({ translation, book, chapter, verse, verses: 0, credit: '', loading: true, failed: false, message: null, playing: play });
    try {
      r = await fetchNasb(book, chapter);
    } catch (e) {
      if (n !== loads) return;
      waiting = false;
      ahead = '';
      set({ failed: true, message: e instanceof Error ? e.message : null, loading: false, playing: false });
      return;
    }
    if (n !== loads) return;
    play = state.playing; // paused or not while it was coming
  }
  waiting = false;
  start(r, translation, book, chapter, verse, play, time);
}

const timeOf = (verse: number) => Math.max(0, (starts[Math.min(verse, starts.length) - 1] ?? 0) - 0.15);

function start(r: Recording, translation: TranslationId, book: string, chapter: number, verse: number, play: boolean, time?: number) {
  const { url } = r;
  starts = r.starts;
  until = r.until;
  const at = time ?? (verse > 1 ? timeOf(verse) : 0);
  if (!player) {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    player = createAudioPlayer({ uri: url }, { updateInterval: 250 });
    player.addListener('playbackStatusUpdate', onStatus);
  } else {
    player.replace({ uri: url });
  }
  pendingSeek = at > 0 ? at : null;
  seekTarget = at > 0 ? at : null;
  player.setPlaybackRate(state.rate);
  if (play) player.play();
  set({ translation, credit: r.credit, book, chapter, verse: Math.max(verse, 0), verses: starts.length, loading: true, failed: false, message: null, playing: play });
  if (loadTimer) clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    loadTimer = null;
    if (state.loading) set({ failed: true, playing: false });
  }, 20000);
  lockScreen();
}

/** Play what is loaded; again from the start of the trouble if it failed or its link has run out. */
function resume() {
  if (!state.book) return;
  if (waiting) return set({ playing: true });
  if (!player || state.failed || until <= Date.now()) {
    const time = player && !state.failed && player.currentTime > 0 ? player.currentTime : undefined;
    load(state.translation, state.book, state.chapter, state.verse, true, time);
    return;
  }
  player.play();
}

export const bibleAudio = {
  /** Start a chapter, from a verse if given (or carry on, if it's the chapter already playing). */
  play(translation: TranslationId, book: string, chapter: number, verse?: number) {
    if (player && !waiting && !state.failed && until > Date.now() && state.translation === translation && state.book === book && state.chapter === chapter) {
      if (verse) bibleAudio.toVerse(verse);
      player.play();
      return;
    }
    load(translation, book, chapter, verse ?? 0, true);
  },
  toggle() {
    if (!state.book) return;
    if (!state.playing) resume();
    else if (waiting) set({ playing: false });
    else player?.pause();
  },
  toVerse(v: number) {
    if (!player || !state.book || waiting || !starts.length) return;
    const verse = Math.max(1, Math.min(state.verses, v));
    const at = timeOf(verse);
    seekTarget = at;
    if (state.loading) pendingSeek = at;
    else player.seekTo(at);
    set({ verse });
  },
  step(dir: 1 | -1) {
    if (!state.book || waiting) return;
    if (dir > 0 && state.verse >= state.verses) return finished();
    // Back from the chapter's title: the chapter before.
    const prev = dir < 0 && state.verse === 0 ? adjacentChapter(state.book, state.chapter, -1) : null;
    if (prev && hasBibleAudio(state.translation, prev.book, prev.chapter)) {
      const from = { book: state.book, chapter: state.chapter, translation: state.translation };
      load(state.translation, prev.book, prev.chapter, 0, state.playing);
      onAdvance?.(from, prev);
      return;
    }
    bibleAudio.toVerse(state.verse + dir);
  },
  setRate(rate: number) {
    player?.setPlaybackRate(rate);
    set({ rate });
  },
  setSleep(sleep: SleepTimer) {
    set({ sleep, sleepAt: typeof sleep === 'number' ? Date.now() + sleep * 60000 : null });
  },
  close() {
    loads++;
    waiting = false;
    ahead = '';
    if (player) {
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
    set({ book: null, chapter: 0, verse: 0, verses: 0, playing: false, loading: false, failed: false, message: null, sleep: null, sleepAt: null });
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useBibleAudio() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
