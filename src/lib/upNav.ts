/**
 * Where "up" goes from a page opened directly (a reload, a link, a bookmark), when there is no
 * earlier page to go back to: the page above it in the app. A preparation's step goes to the
 * preparation, the preparation to the Workshop, the Workshop to More, and so on.
 */

/** Folders with a page of their own ([x]: any one segment). */
const LISTS = [
  'admin', 'attendance', 'closet', 'closet/journal', 'directory', 'doctrine', 'events', 'finance', 'hymnal', 'library/[x]', 'live', 'pastor', 'pastor/people',
  'prayer', 'sermons', 'services', 'services/[x]', 'study', 'tasks', 'topics', 'workshop', 'workshop/[x]',
].map((p) => p.split('/'));

/** Where each part of the app sits among the tabs. */
const TAB: Record<string, string> = {
  library: '/library', commentary: '/library', devotional: '/library', doctrine: '/library', topics: '/library', word: '/library',
  chat: '/connect', notes: '/notes', events: '/', sermons: '/', live: '/', calendar: '/', giving: '/', plan: '/', study: '/bible',
};

const matches = (pattern: string[], segs: string[]) => pattern.length === segs.length && pattern.every((p, i) => p === '[x]' || p === segs[i]);

export function parentOf(pathname: string): string {
  const segs = pathname.split('?')[0].split('/').filter(Boolean);
  if (segs[0] === 'chat' && segs[1] === 'info' && segs[2]) return `/chat/${segs[2]}`;
  for (let k = segs.length - 1; k >= 1; k--) {
    const prefix = segs.slice(0, k);
    if (LISTS.some((l) => matches(l, prefix))) return `/${prefix.join('/')}`;
  }
  return TAB[segs[0]] ?? '/more';
}
