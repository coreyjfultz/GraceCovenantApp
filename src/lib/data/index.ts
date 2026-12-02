import { isWebsiteSermonId, websiteSermon, websiteSermons, websiteSermonsEnabled } from '../sermons/website';
import { createDemoBackend } from './demo';
import { createSupabaseBackend, getSupabase } from './supabase';
import type { Backend, Sermon } from './types';

export * from './types';

const sb = getSupabase();
/** The app talks to Supabase when EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY are set, otherwise to the on-device demo. */
const backend: Backend = sb ? createSupabaseBackend(sb) : createDemoBackend();
export const api: Backend = websiteSermonsEnabled ? withWebsiteSermons(backend) : backend;

/**
 * Sermons come from the church website (src/lib/sermons/website.ts). The app's own sermon
 * records add what the website doesn't have — the pastor's outline, summary and notes — to a
 * website sermon through `website_id`. Sermons entered only in the app still show too, except
 * the demo's sample sermons, which would only get in the way of the real ones.
 */
function withWebsiteSermons(b: Backend): Backend {
  const merge = (w: Sermon, extra?: Sermon): Sermon =>
    extra
      ? { ...w, description: extra.description ?? null, notes: extra.notes ?? null, outline: extra.outline ?? null, video_url: extra.video_url || w.video_url }
      : w;
  const appSermons = () => b.listSermons().catch(() => [] as Sermon[]);
  return {
    ...b,
    async listSermons() {
      const [site, mine] = await Promise.all([websiteSermons(), appSermons()]);
      const extras = new Map(mine.filter((s) => s.website_id).map((s) => [s.website_id!, s]));
      const own = sb ? mine.filter((s) => !s.website_id) : [];
      return [...site.map((w) => merge(w, extras.get(w.id))), ...own].sort((x, y) => y.preached_on.localeCompare(x.preached_on));
    },
    async getSermon(id) {
      if (!isWebsiteSermonId(id)) return b.getSermon(id);
      const [w, mine] = await Promise.all([websiteSermon(id), appSermons()]);
      return w ? merge(w, mine.find((s) => s.website_id === id)) : null;
    },
    async saveSermon(s) {
      if (!s.id || !isWebsiteSermonId(s.id)) return b.saveSermon(s);
      // A website sermon: keep the outline, summary and notes in the app's own record for it.
      const w = await websiteSermon(s.id);
      if (!w) throw new Error('That sermon is no longer on the church website.');
      const existing = (await b.listSermons()).find((x) => x.website_id === s.id);
      const { id: _id, website: _website, ...fields } = s;
      return b.saveSermon({
        ...fields,
        id: existing?.id,
        website_id: w.id,
        title: w.title,
        preacher: w.preacher,
        preached_on: w.preached_on,
        series: w.series,
        scripture: w.scripture,
        audio_url: null,
      });
    },
    async deleteSermon(id) {
      if (isWebsiteSermonId(id)) throw new Error('Sermons from the church website are removed on the website.');
      return b.deleteSermon(id);
    },
  };
}
