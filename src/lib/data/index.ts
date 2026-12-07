import { parseReference } from '../bible/books';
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
 *
 * The pastor usually posts the outline before the service, when the sermon isn't on the website
 * yet, so it's entered in the app on its own. When the website's sermon appears (with the
 * recording), it is recognised as the same sermon: preached within a few days of the date given
 * in the app, with the same title or the same passage. The two then show as one, keeping the app
 * record (and so every member's notes on it) and adding the website's recording.
 */
const dayOf = (d: string) => Math.round(Date.parse(`${d.slice(0, 10)}T12:00:00Z`) / 86400000);
const plain = (t?: string | null) => (t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const chapterOf = (r?: string | null) => {
  const ref = r ? parseReference(r.replace(/[–—]/g, '-').replace(/\s+v+\.?\s*/i, ':')) : null;
  return ref ? `${ref.book} ${ref.chapter}` : '';
};
/** The website sermon an outline posted in the app (with no website_id) belongs to, if it's there yet. */
function websiteMatch(own: Sermon, site: Sermon[], taken: Set<string>) {
  const near = site.filter((w) => !taken.has(w.id) && Math.abs(dayOf(w.preached_on) - dayOf(own.preached_on)) <= 3);
  const title = plain(own.title);
  const chapter = chapterOf(own.scripture);
  return (
    near.find((w) => title && plain(w.title) === title) ??
    near.find((w) => chapter && chapterOf(w.scripture) === chapter) ??
    null
  );
}
const withRecording = (own: Sermon, w: Sermon): Sermon => ({
  ...own,
  audio_url: own.audio_url || w.audio_url,
  video_url: own.video_url || w.video_url,
  series: own.series ?? w.series,
  website: w.website,
});

function withWebsiteSermons(b: Backend): Backend {
  const merge = (w: Sermon, extra?: Sermon): Sermon =>
    extra
      ? { ...w, description: extra.description ?? null, notes: extra.notes ?? null, outline: extra.outline ?? null, video_url: extra.video_url || w.video_url }
      : w;
  const appSermons = () => b.listSermons().catch(() => [] as Sermon[]);
  // The demo's sample sermons stay hidden beside the website's real ones; outlines posted in the demo still show.
  const ownSermon = (s: Sermon) => !s.website_id && (!!sb || !/^s\d+$/.test(s.id));
  return {
    ...b,
    async listSermons() {
      const [site, mine] = await Promise.all([websiteSermons(), appSermons()]);
      const extras = new Map(mine.filter((s) => s.website_id).map((s) => [s.website_id!, s]));
      const own = mine.filter(ownSermon);
      const taken = new Set(extras.keys());
      const joined = own.map((o) => {
        const w = websiteMatch(o, site, taken);
        if (!w) return o;
        taken.add(w.id);
        return withRecording(o, w);
      });
      const rest = site.filter((w) => extras.has(w.id) || !taken.has(w.id)).map((w) => merge(w, extras.get(w.id)));
      return [...rest, ...joined].sort((x, y) => y.preached_on.localeCompare(x.preached_on));
    },
    async getSermon(id) {
      if (!isWebsiteSermonId(id)) {
        const own = await b.getSermon(id);
        if (!own || own.website_id) return own;
        const [site, mine] = await Promise.all([websiteSermons().catch(() => [] as Sermon[]), appSermons()]);
        const w = websiteMatch(own, site, new Set(mine.map((s) => s.website_id).filter((x): x is string => !!x)));
        return w ? withRecording(own, w) : own;
      }
      const [w, mine] = await Promise.all([websiteSermon(id), appSermons()]);
      if (!w) return null;
      const extra = mine.find((s) => s.website_id === id);
      if (extra) return merge(w, extra);
      // A link to the website's sermon (from the Bible, say) when its outline was posted in the app first.
      const own = mine.filter(ownSermon).find((o) => websiteMatch(o, [w], new Set()));
      return own ? withRecording(own, w) : w;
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
