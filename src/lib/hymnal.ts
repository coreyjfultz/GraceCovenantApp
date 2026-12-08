import { hymnal as hymnalData, hymnAudio } from '../../content/registry';
import { contentUrl } from './remote';
import { useStoredState } from './storage';

/** `verses`: a psalm's verse number where each line starts a verse; `italic`: lines printed in italics. */
export type Stanza = { label: string; lines: string[]; refrain?: boolean; verses?: (string | null)[]; italic?: boolean[] };
export type HymnSync = { intro?: number; lines: number[] };
export type Hymn = {
  id: string; kind?: 'hymn' | 'psalm';
  /** The printed number (a psalm's is its psalm number); `label` is how it is shown ("123", "Psalm 23"). */
  number: number | string; label?: string; title: string; subtitle?: string;
  section?: string; subsection?: string; author?: string; composer?: string; tune?: string; meter?: string;
  /** The motto verse printed under the title; `scripture` is its plain reference. */
  motto?: string; scripture?: string; topics?: string[]; copyright?: string;
  /** A bundled file name, a full https link, or a path on the church's content host ("hymnal/H12.3fa9c2e1d0.m4a"). */
  audio?: string | null; audioNote?: string;
  /** The same tune on other instruments, with the same timing (`audio` is the organ). */
  voices?: { piano?: string };
  /** The stanzas in sung order: stanza labels, or indexes into `stanzas`. */
  stanzas: Stanza[]; order?: (string | number)[]; sync?: HymnSync | null;
};
export type Hymnal = { title: string; subtitle?: string; editor?: string; description?: string; hymns: Hymn[] };

export const hymnal: Hymnal | null = hymnalData;
export const getHymn = (id: string) => hymnal?.hymns.find((h) => h.id === id) ?? null;

/** The sung order of stanzas: explicit `order`, or each verse followed by the refrain if there is one. */
export function performance(h: Hymn): { stanza: Stanza; stanzaIndex: number; occurrence: number }[] {
  const byLabel = new Map(h.stanzas.map((s, i) => [s.label, i]));
  let order: number[];
  if (h.order?.length) order = h.order.map((l) => (typeof l === 'number' ? (h.stanzas[l] ? l : undefined) : byLabel.get(l))).filter((i): i is number => i != null);
  else {
    const refrain = h.stanzas.findIndex((s) => s.refrain);
    order = [];
    h.stanzas.forEach((s, i) => {
      if (s.refrain) return;
      order.push(i);
      if (refrain >= 0) order.push(refrain);
    });
  }
  return order.map((i, occurrence) => ({ stanza: h.stanzas[i], stanzaIndex: i, occurrence }));
}

/** Every sung line in order, with its position — this is what `sync.lines` timestamps. */
export function performanceLines(h: Hymn) {
  const out: { text: string; block: number; line: number }[] = [];
  performance(h).forEach((p, block) => p.stanza.lines.forEach((text, line) => out.push({ text, block, line })));
  return out;
}

/** The recording to play: the organ, or another instrument if the hymn has one. */
export function audioSource(h: Hymn, voice: 'organ' | 'piano' = 'organ'): number | string | null {
  const file = (voice !== 'organ' && h.voices?.[voice]) || h.audio;
  if (!file) return null;
  if (/^https?:\/\//.test(file)) return file;
  return hymnAudio[file] ?? contentUrl(file);
}

/** Index of the line being sung at `time`, or -1 during the introduction. */
export function lineAt(sync: HymnSync | null | undefined, time: number) {
  if (!sync?.lines.length) return -1;
  let idx = -1;
  for (let i = 0; i < sync.lines.length; i++) {
    if (time + 0.05 >= sync.lines[i]) idx = i;
    else break;
  }
  return idx;
}

/** Timings recorded with the in-app Sync tool are kept on this device until copied into hymnal.json. */
export function useSyncOverrides() {
  return useStoredState<Record<string, HymnSync>>('hymn-sync-overrides', {});
}

export function firstLine(h: Hymn) {
  return h.stanzas[0]?.lines[0] ?? '';
}

export const isPsalm = (h: Hymn) => h.kind === 'psalm';
/** "Hymn 123" or "Psalm 23". */
export const hymnName = (h: Hymn) => (isPsalm(h) ? (h.label ?? `Psalm ${h.number}`) : `Hymn ${h.label ?? h.number}`);
/** How a service plan or bulletin names it: "Holy, Holy, Holy - Hymn 48", or a psalm's own title ("Psalm 119 (part 3)"). */
export const hymnCitation = (h: Hymn) => (isPsalm(h) ? h.title : `${h.title} - Hymn ${h.number}`);
