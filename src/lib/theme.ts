import { Platform, useColorScheme } from 'react-native';

import { usePrefs } from './prefs';

export const palette = {
  light: {
    background: '#F8F5EF',
    card: '#FFFFFF',
    cardAlt: '#F1ECE2',
    text: '#1F2430',
    textMuted: '#686C76',
    primary: '#0071BC', // the logo's blue
    primaryText: '#FFFFFF',
    accent: '#A9844C',
    border: '#E4DDD0',
    danger: '#B3261E',
    success: '#2E7D4F',
    highlight: '#F6E7B8',
  },
  dark: {
    background: '#111317',
    card: '#1B1E24',
    cardAlt: '#23272F',
    text: '#ECE8E1',
    textMuted: '#A2A5AD',
    primary: '#6FB3E4', // the logo's blue, lighter for dark backgrounds
    primaryText: '#0E1726',
    accent: '#D6B57E',
    border: '#2C3039',
    danger: '#F2B8B5',
    success: '#7FD3A0',
    highlight: '#5B4A1E',
  },
} as const;

export type Palette = { [K in keyof typeof palette.light]: string };

/** Reading surfaces get their own themes, like an e-reader. */
export const readerThemes = {
  paper: { background: '#FFFDF8', text: '#22201C', muted: '#7A746A', verseNum: '#A9844C', selection: '#F3E2B0' },
  sepia: { background: '#F3E9D2', text: '#3B2F20', muted: '#7D6B53', verseNum: '#9A6B2E', selection: '#E6CF97' },
  night: { background: '#121212', text: '#D9D4CA', muted: '#8C877E', verseNum: '#C9A86A', selection: '#4A3E20' },
} as const;
export type ReaderThemeName = keyof typeof readerThemes;

export const fonts = {
  serif: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' }) as string,
  sans: Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }) as string,
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 18, pill: 999 } as const;

export function useTheme() {
  const system = useColorScheme();
  const { prefs } = usePrefs();
  const mode = prefs.appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : prefs.appearance;
  return { mode, colors: palette[mode] as Palette, isDark: mode === 'dark' };
}

export function useReaderTheme() {
  const { prefs } = usePrefs();
  const { isDark } = useTheme();
  const name: ReaderThemeName = prefs.readerTheme === 'auto' ? (isDark ? 'night' : 'paper') : prefs.readerTheme;
  return { name, colors: readerThemes[name], fontSize: prefs.readerFontSize, lineHeight: prefs.readerFontSize * prefs.readerLineSpacing };
}
