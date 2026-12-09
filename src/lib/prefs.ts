import { church } from '@/church.config';

import { useStoredState } from './storage';

export type Prefs = {
  appearance: 'system' | 'light' | 'dark';
  readerTheme: 'auto' | 'paper' | 'sepia' | 'night';
  readerFontSize: number;
  readerLineSpacing: number;
  translation: 'kjv' | 'nasb1995';
  showVerseNumbers: boolean;
  paragraphMode: boolean;
  dailyVerseReminder: boolean;
  dailyVerseTime: string; // "HH:MM"
  /** Which accompaniment the hymnal plays. */
  hymnVoice: HymnVoice;
  /** The devotional shown on the Home page ('none' hides it). */
  homeDevotional: string;
};

export type HymnVoice = 'organ' | 'piano';

export const defaultPrefs: Prefs = {
  appearance: 'system',
  readerTheme: 'auto',
  readerFontSize: 19,
  readerLineSpacing: 1.6,
  translation: church.bible.defaultTranslation,
  showVerseNumbers: true,
  paragraphMode: false,
  dailyVerseReminder: false,
  dailyVerseTime: '07:00',
  hymnVoice: 'organ',
  homeDevotional: 'jay',
};

export function usePrefs() {
  const [stored, setStored, loaded] = useStoredState<Partial<Prefs>>('prefs', {});
  const prefs: Prefs = { ...defaultPrefs, ...stored };
  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setStored((p) => ({ ...p, [k]: v }));
  return { prefs, setPref, loaded };
}
