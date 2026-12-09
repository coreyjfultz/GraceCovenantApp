import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { useSyncExternalStore } from 'react';

import { contentUrl } from '../remote';
import { adjacentChapter, getBook } from './books';

/**
 * The audio Bible: the KJV read by "Lewis", one recording per chapter (scripts/audiobible/), with the
 * time each verse starts. One player for the whole app, so listening carries on from chapter to
 * chapter and while you look at other things.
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
  /** The verse being read (0 while the chapter's title is read). */
  verse: number;
  verses: number;
  playing: boolean;
  loading: boolean;
  failed: boolean;
  rate: number;
  sleep: SleepTimer;
  sleepAt: number | null;
};

function entry(book: string, chapter: number) {
  return list.chapters[`${book}.${chapter}`] ?? null;
}
/** Whether this chapter can be listened to. */
export function hasBibleAudio(book: string, chapter: number) {
  return !!entry(book, chapter) && !!contentUrl('x');
}
export function chapterLabel(book: string, chapter: number) {
  const b = getBook(book);
  return `${b?.name === 'Psalms' ? 'Psalm' : b?.name ?? book} ${chapter}`;
}

let state: BibleAudioState = { book: null, chapter: 0, verse: 0, verses: 0, playing: false, loading: false, failed: false, rate: 1, sleep: null, sleepAt: null };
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
let onAdvance: ((from: { book: string; chapter: number }, to: { book: string; chapter: number }) => void) | null = null;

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
  const meta = { title: chapterLabel(state.book, state.chapter), artist: 'King James Bible', albumTitle: `Read by ${BIBLE_VOICE}` };
  try {
    player.setActiveForLockScreen(true, meta, { showSeekBackward: true, showSeekForward: true });
  } catch {
    /* not on this platform */
  }
}

function onStatus(s: AudioStatus) {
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
  if (seekTarget !== null && s.currentTime >= seekTarget - 0.05 && s.currentTime < seekTarget + 1.5) seekTarget = null;
  const settled = pendingSeek === null && seekTarget === null;
  set({ playing: s.playing, loading: !s.isLoaded || (s.isBuffering && !s.playing && state.playing), verse: settled ? verseAt(s.currentTime) : state.verse, failed: false });
}

function finished() {
  if (!state.book) return;
  if (state.sleep === 'chapter') {
    set({ playing: false, sleep: null, sleepAt: null });
    return;
  }
  const from = { book: state.book, chapter: state.chapter };
  const next = adjacentChapter(from.book, from.chapter, 1);
  if (!next || !entry(next.book, next.chapter)) {
    set({ playing: false });
    return;
  }
  load(next.book, next.chapter, 0, true);
  onAdvance?.(from, next);
}

function load(book: string, chapter: number, verse: number, play: boolean) {
  const e = entry(book, chapter);
  const url = e && contentUrl(`${list.folder}/${e[0]}`);
  if (!e || !url) return;
  starts = e[2].map((cs) => cs / 100);
  const at = verse > 1 ? Math.max(0, starts[verse - 1] - 0.15) : 0;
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
  set({ book, chapter, verse: Math.max(verse, 0), verses: starts.length, loading: true, failed: false, playing: play });
  if (loadTimer) clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    loadTimer = null;
    if (state.loading) set({ failed: true });
  }, 20000);
  lockScreen();
}

export const bibleAudio = {
  /** Start a chapter, from a verse if given (or carry on, if it's the chapter already playing). */
  play(book: string, chapter: number, verse?: number) {
    if (player && state.book === book && state.chapter === chapter) {
      if (verse) bibleAudio.toVerse(verse);
      player.play();
      return;
    }
    load(book, chapter, verse ?? 0, true);
  },
  toggle() {
    if (!player || !state.book) return;
    if (state.playing) player.pause();
    else player.play();
  },
  toVerse(v: number) {
    if (!player || !state.book) return;
    const verse = Math.max(1, Math.min(state.verses, v));
    const at = Math.max(0, starts[verse - 1] - 0.15);
    seekTarget = at;
    if (state.loading) pendingSeek = at;
    else player.seekTo(at);
    set({ verse });
  },
  step(dir: 1 | -1) {
    if (!state.book) return;
    if (dir > 0 && state.verse >= state.verses) return finished();
    // Back from the chapter's title: the chapter before.
    const prev = dir < 0 && state.verse === 0 ? adjacentChapter(state.book, state.chapter, -1) : null;
    if (prev && entry(prev.book, prev.chapter)) {
      const from = { book: state.book, chapter: state.chapter };
      load(prev.book, prev.chapter, 0, state.playing);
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
    set({ book: null, chapter: 0, verse: 0, verses: 0, playing: false, loading: false, failed: false, sleep: null, sleepAt: null });
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useBibleAudio() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
