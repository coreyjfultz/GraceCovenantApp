import { router } from 'expo-router';

import { useStoredState } from '../storage';
import type { BibleRef } from './books';

export type BiblePosition = { book: string; chapter: number; verse?: number; endVerse?: number };
export type Bookmark = { book: string; chapter: number; verse: number; createdAt: string };
export type HighlightColor = 'gold' | 'green' | 'blue' | 'rose';
export const HIGHLIGHT_COLORS: Record<HighlightColor, { light: string; dark: string }> = {
  gold: { light: '#F7E3A1', dark: '#6B5714' },
  green: { light: '#CDEBC9', dark: '#2D5A31' },
  blue: { light: '#CFE0F7', dark: '#26456E' },
  rose: { light: '#F6D3DA', dark: '#6A2E3B' },
};

export function useBiblePosition() {
  return useStoredState<BiblePosition>('bible-position', { book: 'JHN', chapter: 1 });
}
export function useHighlights() {
  return useStoredState<Record<string, HighlightColor>>('bible-highlights', {});
}
export function useBookmarks() {
  return useStoredState<Bookmark[]>('bible-bookmarks', []);
}

let setPositionExternal: ((p: BiblePosition) => void) | null = null;
export function registerBibleNavigator(fn: (p: BiblePosition) => void) {
  setPositionExternal = fn;
}

/** Open the Bible tab at a reference (from a reading plan, devotional, daily verse…). */
export function openBible(ref: BibleRef) {
  const pos = { book: ref.book, chapter: ref.chapter, verse: ref.verse, endVerse: ref.endVerse ?? ref.verse };
  setPositionExternal?.(pos);
  router.navigate({ pathname: '/bible', params: { book: ref.book, chapter: String(ref.chapter), ...(ref.verse ? { verse: String(ref.verse), endVerse: String(ref.endVerse ?? ref.verse) } : {}) } });
}
