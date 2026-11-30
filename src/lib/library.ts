import { libraryBooks, libraryCatalog } from '../../content/registry';
import type { Block } from '@/components/reader/Blocks';
import { loadOnce, useContent } from './content';
import { useStoredState } from './storage';

export type CatalogEntry = {
  id: string; title: string; author: string; year: number | null; category: string;
  description: string; source: string; chapters: { title: string; words: number }[]; words: number;
};
export type Book = { id: string; title: string; author: string; chapters: { title: string; blocks: Block[] }[]; source?: string };

export const CATEGORY_LABELS: Record<string, string> = {
  puritan: 'Puritans', reformer: 'Reformers', sermons: 'Sermons', devotional: 'Devotional', catechism: 'Catechisms',
  confession: 'Confessions', hymns: 'Hymns', biography: 'Biography', theology: 'Theology',
};

export const catalog = libraryCatalog as CatalogEntry[];
export const getCatalogEntry = (id: string) => catalog.find((b) => b.id === id);

export function loadBook(id: string): Promise<Book | null> {
  const l = libraryBooks[id];
  if (!l) return Promise.resolve(null);
  return loadOnce<Book>(`book:${id}`, l);
}
export function useBook(id: string) {
  return useContent<Book | null>(`book:${id}`, () => loadBook(id));
}

export type BookProgress = { chapter: number; offset: number; updatedAt: string };
export function useBookProgress() {
  return useStoredState<Record<string, BookProgress>>('library-progress', {});
}

/** Rough reading time at 230 words per minute. */
export const readingMinutes = (words: number) => Math.max(1, Math.round(words / 230));
