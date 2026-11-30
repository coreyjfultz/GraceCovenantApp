import { devotionalSources } from '../../content/registry';
import type { Block } from '@/components/reader/Blocks';
import { loadOnce, useContent } from './content';

export type DevotionalMeta = { id: string; title: string; author: string; year?: number; periods: string[]; description: string; source?: string };
export type DevotionalEntry = { month: number; day: number; period: string; title?: string; scripture?: string; reference?: string; blocks: Block[] };

export function availableDevotionals(): DevotionalMeta[] {
  return Object.entries(devotionalSources).map(([id, d]) => ({ ...d.meta, id }));
}
export function getDevotionalMeta(id: string): DevotionalMeta | null {
  const d = devotionalSources[id];
  return d ? { ...d.meta, id } : null;
}

function loadMonth(id: string, month: number): Promise<DevotionalEntry[]> {
  const loader = devotionalSources[id]?.months[month];
  if (!loader) return Promise.resolve([]);
  return loadOnce<DevotionalEntry[]>(`devo:${id}:${month}`, loader, (raw) => raw.entries ?? []);
}

export async function getDevotionalEntry(id: string, date: Date, period: string): Promise<DevotionalEntry | null> {
  const month = date.getMonth() + 1;
  const entries = await loadMonth(id, month);
  const find = (day: number) => entries.find((e) => e.day === day && e.period === period);
  return find(date.getDate()) ?? (month === 2 && date.getDate() === 29 ? find(28) : null) ?? null;
}

/** The entry for a day, undefined while loading, null if missing. */
export function useDevotionalEntry(id: string | undefined, date: Date, period: string) {
  const key = id ? `devo-entry:${id}:${date.getMonth() + 1}-${date.getDate()}:${period}` : null;
  return useContent<DevotionalEntry | null>(key, () => getDevotionalEntry(id!, date, period));
}

/** Morning until 3pm, evening after. */
export const currentPeriod = (d = new Date()) => (d.getHours() < 15 ? 'morning' : 'evening');
