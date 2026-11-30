/** Nave's Topical Bible: browse Scripture by subject, and see the subjects a verse belongs to. */
import { topicalSource, topicsByBook } from '../../content/registry';
import { readAssetJSON } from './assets';
import { loadOnce } from './content';

export type Topic = { subs: { label: string; refs: string[] }[]; see?: string[] };

export const hasTopical = () => topicalSource != null;

export function loadTopical(): Promise<Record<string, Topic>> {
  if (topicalSource == null) return Promise.resolve({});
  return loadOnce('topical', () => readAssetJSON<{ topics: Record<string, Topic> }>(topicalSource!), (raw: any) => raw.topics ?? raw);
}

export async function topicsForVerse(book: string, chapter: number, verse: number, endVerse = verse): Promise<string[]> {
  const mod = topicsByBook[book];
  if (mod == null) return [];
  const map = await loadOnce<Record<string, string[]>>(`topics:${book}`, () => readAssetJSON(mod));
  const out = new Set<string>();
  for (let v = verse; v <= endVerse; v++) (map[`${chapter}:${v}`] ?? []).forEach((t) => out.add(t));
  return [...out].sort();
}

/** "ABIDING IN CHRIST" → "Abiding in Christ" */
export function topicTitle(t: string) {
  t = t.replace(/'\s+S\b/gi, "'s"); // the source has "DAY' S JOURNEY"
  const small = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
  return t
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('');
}
