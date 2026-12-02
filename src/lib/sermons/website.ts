/**
 * Sermons read live from the church's WordPress site (church.config.ts → sermonsWebsite).
 *
 * The site has a "Sermons" post type with series, speaker and Bible-book categories; each
 * sermon's MP3 is uploaded to the media library attached to its sermon, and its YouTube video
 * is embedded on its page. Everything here uses WordPress's public REST API, so no key is needed.
 *
 * The list is kept on the device, so the app opens instantly and still shows sermons offline;
 * it is refreshed from the website whenever it is a few minutes old or the list is pulled down.
 */
import { church } from '@/church.config';
import { parseReference } from '@/lib/bible/books';
import type { Sermon } from '@/lib/data/types';
import { readStored, writeStored } from '@/lib/storage';

const SITE = church.sermonsWebsite?.url?.replace(/\/+$/, '') ?? '';
const KEY = 'website-sermons-v1';
const FRESH_MS = 3 * 60 * 1000;

export const websiteSermonsEnabled = !!SITE;
export const isWebsiteSermonId = (id: string) => /^wp-\d+$/.test(id);

type Cache = { fetchedAt: number; sermons: Sermon[] };
type WpTerm = { id: number; name: string };
type WpSermon = { id: number; date: string; link: string; title: { rendered: string }; sermon_series?: number[]; sermon_speaker?: number[]; sermon_book?: number[] };
type WpMedia = { post: number | null; source_url: string; media_details?: { length?: number; filesize?: number } };

let inFlight: Promise<Sermon[]> | null = null;

/** The website's sermons, newest first. `force` skips the few-minute cache (pull to refresh). */
export async function websiteSermons(force = false): Promise<Sermon[]> {
  if (!SITE) return [];
  const cached = await readStored<Cache | null>(KEY, null);
  if (cached && !force && Date.now() - cached.fetchedAt < FRESH_MS) return cached.sermons;
  inFlight ??= fetchAll()
    .then((sermons) => {
      writeStored<Cache>(KEY, { fetchedAt: Date.now(), sermons });
      return sermons;
    })
    .finally(() => {
      inFlight = null;
    });
  try {
    return await inFlight;
  } catch (e) {
    if (cached) return cached.sermons; // offline: keep showing what we had
    throw e;
  }
}

export async function websiteSermon(id: string): Promise<Sermon | null> {
  const list = await websiteSermons();
  return list.find((s) => s.id === id) ?? (await websiteSermons(true)).find((s) => s.id === id) ?? null;
}

async function getJSON<T>(path: string): Promise<{ data: T; pages: number }> {
  const res = await fetch(`${SITE}/wp-json/wp/v2/${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`The church website didn't answer (${res.status}). Showing saved sermons.`);
  return { data: (await res.json()) as T, pages: Number(res.headers.get('X-WP-TotalPages')) || 1 };
}
async function getAll<T>(path: string): Promise<T[]> {
  const sep = path.includes('?') ? '&' : '?';
  const first = await getJSON<T[]>(`${path}${sep}per_page=100&page=1`);
  const rest = await Promise.all(Array.from({ length: Math.min(first.pages, 20) - 1 }, (_, i) => getJSON<T[]>(`${path}${sep}per_page=100&page=${i + 2}`)));
  return [first.data, ...rest.map((r) => r.data)].flat();
}

async function fetchAll(): Promise<Sermon[]> {
  const [posts, series, speakers, books, audio] = await Promise.all([
    getAll<WpSermon>('sermons?_fields=id,date,link,title,sermon_series,sermon_speaker,sermon_book'),
    getAll<WpTerm>('sermon_series?_fields=id,name'),
    getAll<WpTerm>('sermon_speaker?_fields=id,name'),
    getAll<WpTerm>('sermon_book?_fields=id,name'),
    getAll<WpMedia>('media?media_type=audio&_fields=post,source_url,media_details'),
  ]);
  const name = (terms: WpTerm[], ids?: number[]) => (ids?.length ? decode(terms.find((t) => t.id === ids[0])?.name ?? '') || null : null);
  const audioFor = new Map(audio.filter((m) => m.post).map((m) => [m.post!, m]));
  return posts
    .map((p): Sermon => {
      const { title, scripture } = splitTitle(decode(p.title.rendered));
      const a = audioFor.get(p.id);
      return {
        id: `wp-${p.id}`,
        title,
        scripture: scripture ?? null,
        preacher: name(speakers, p.sermon_speaker) ?? church.name,
        preached_on: p.date.slice(0, 10),
        series: name(series, p.sermon_series) ?? name(books, p.sermon_book),
        audio_url: a?.source_url ?? null,
        video_url: null, // read from the sermon's page when it is opened: websiteSermonVideo()
        website: { url: p.link, audioBytes: a?.media_details?.filesize ?? null, seconds: a?.media_details?.length ?? null },
      };
    })
    .sort((a, b) => b.preached_on.localeCompare(a.preached_on));
}

/** "The Promise, the Seal – Ephesians 1:13-14" → title + passage, when the end is a passage. */
function splitTitle(t: string): { title: string; scripture?: string } {
  const m = t.match(/^(.*\S)\s+[–—-]\s+([^–—]+)$/);
  if (m && parseReference(m[2].replace(/[–—]/g, '-'))) return { title: m[1], scripture: m[2].trim() };
  return { title: t };
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
function decode(s: string) {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .trim();
}

const videoCache = new Map<string, string | null>();
/** The YouTube video embedded on a sermon's page, if any. */
export async function websiteSermonVideo(pageUrl: string): Promise<string | null> {
  if (videoCache.has(pageUrl)) return videoCache.get(pageUrl)!;
  const stored = await readStored<Record<string, string>>('website-sermon-videos', {});
  if (stored[pageUrl]) return stored[pageUrl];
  try {
    const html = await (await fetch(pageUrl)).text();
    const id = html.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/)?.[1] ?? html.match(/youtu\.be\/([\w-]{6,})/)?.[1] ?? html.match(/youtube\.com\/watch\?v=([\w-]{6,})/)?.[1];
    const url = id ? `https://www.youtube.com/watch?v=${id}` : null;
    videoCache.set(pageUrl, url);
    if (url) writeStored('website-sermon-videos', { ...stored, [pageUrl]: url }); // a video may be added later, so only remember found ones
    return url;
  } catch {
    return null; // offline; try again next time
  }
}
