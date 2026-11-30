import { hymnal as hymnalData, hymnAudio } from '../../content/registry';
import { useStoredState } from './storage';

export type Stanza = { label: string; lines: string[]; refrain?: boolean };
export type HymnSync = { intro?: number; lines: number[] };
export type Hymn = {
  id: string; number: number; title: string; author?: string; composer?: string; tune?: string; meter?: string;
  scripture?: string; topics?: string[]; copyright?: string; audio?: string | null; audioNote?: string;
  stanzas: Stanza[]; order?: string[]; sync?: HymnSync | null;
};
export type Hymnal = { title: string; subtitle?: string; editor?: string; description?: string; hymns: Hymn[] };

export const hymnal: Hymnal | null = hymnalData;
export const getHymn = (id: string) => hymnal?.hymns.find((h) => h.id === id) ?? null;

/** The sung order of stanzas: explicit `order`, or each verse followed by the refrain if there is one. */
export function performance(h: Hymn): { stanza: Stanza; stanzaIndex: number; occurrence: number }[] {
  const byLabel = new Map(h.stanzas.map((s, i) => [s.label, i]));
  let order: number[];
  if (h.order?.length) order = h.order.map((l) => byLabel.get(l)).filter((i): i is number => i != null);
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

export function audioSource(h: Hymn): number | string | null {
  if (!h.audio) return null;
  if (/^https?:\/\//.test(h.audio)) return h.audio;
  return hymnAudio[h.audio] ?? null;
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
