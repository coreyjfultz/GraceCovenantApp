import { church } from '@/church.config';

import { useStoredState } from './storage';

export type Prefs = {
  appearance: 'system' | 'light' | 'dark';
  readerTheme: 'auto' | 'paper' | 'sepia' | 'night';
  readerFontSize: number;
  readerLineSpacing: number;
  translation: 'kjv' | 'nasb1995' | 'esv';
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
  const [{ esv, ...stored }, setStored, loaded] = useStoredState<Partial<Prefs> & { esv?: boolean }>('prefs', {});
  const prefs: Prefs = { ...defaultPrefs, ...stored };
  if (esv !== undefined) prefs.translation = esv ? 'esv' : (stored.translation ?? 'kjv');
  // Choosing the ESV is kept apart from `translation`, which follows the person to all their devices:
  // versions of the app from before the ESV can't open the Bible to a translation they don't know.
  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setStored((p) => (k === 'translation' ? { ...p, translation: v === 'esv' ? 'kjv' : (v as Prefs['translation']), esv: v === 'esv' } : { ...p, [k]: v }));
  return { prefs, setPref, loaded };
}
