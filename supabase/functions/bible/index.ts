// The NASB 1995, a chapter at a time, to read or to hear, from the YouVersion Platform (docs/NASB.md).
// The Lockman Foundation's license is for text read through YouVersion's SDK, and the App Key must
// stay secret, so the SDK runs here and the app asks this function.
// And the ESV, from Crossway (docs/ESV.md).
// Secrets:  YOUVERSION_APP_KEY, ESV_API_KEY
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ApiClient, AudioBiblesClient, BibleClient, getHttpStatus } from 'npm:@youversion/platform-core@3.6.0';

import { EsvError, readEsv } from './esv.ts';
import { chapterVerses, verseStarts } from './verses.ts';

/** New American Standard Bible 1995, in YouVersion's list of Bibles. */
const NASB1995 = 100;

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };

// YouVersion says in each answer how long it may be kept (Cache-Control). The SDK doesn't pass that
// on, so note it as the answers come in.
const keepFor = new Map<string, number>();
const plainFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  // A kept-open connection to YouVersion is sometimes closed just as it's used again: ask once more.
  // (Not after the SDK's own time limit, nor for anything but YouVersion's questions, all of them GETs.)
  const again = url.startsWith('https://api.youversion.com/') && !(input instanceof Request);
  const res = await plainFetch(input, init).catch((e) => {
    if (!again || init?.signal?.aborted) throw e;
    return plainFetch(input, init);
  });
  const passage = /^https:\/\/api\.youversion\.com\/.*\/passages\/([^?]+)/.exec(url)?.[1];
  const heard = /^https:\/\/api\.youversion\.com\/.*\/audio-bibles\/.*\/books\/(\w+)\/chapters\/(\d+)/.exec(url);
  if (passage) keepFor.set(decodeURIComponent(passage), res.ok ? seconds(res.headers) : 0);
  // A recording's link is for the person who asked: passed on to them, never kept here for others.
  if (heard) keepFor.set(`audio:${heard[1]}.${heard[2]}`, res.ok ? seconds(res.headers, true) : 0);
  return res;
};
function seconds(h: Headers, forOne = false) {
  const cc = h.get('cache-control') ?? '';
  if (/no-store|no-cache/i.test(cc) || (!forOne && /private/i.test(cc))) return 0;
  return Math.max(0, Number(/max-age=(\d+)/i.exec(cc)?.[1] ?? 0) - Number(h.get('age') ?? 0));
}
const cache = new Map<string, { until: number; verses: string[] }>();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // Only people signed in to the church's app, and only so many chapters a day: the license asks
    // that copying out the whole Bible be impractical.
    const auth = req.headers.get('Authorization') ?? '';
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: user } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    const { book, chapter, audio, translation } = await req.json();
    if (!user?.user) return json({ code: 'sign_in', error: `Sign in to read the ${translation === 'esv' ? 'ESV' : 'NASB 1995'}.` }, 401);
    if (!/^[1-3A-Z][A-Z]{2}$/.test(book ?? '') || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) return json({ code: 'bad_request', error: 'Bad request' }, 400);

    if (translation === 'esv') return await esv(sb, book, chapter);

    const appKey = Deno.env.get('YOUVERSION_APP_KEY');
    if (!appKey) return json({ code: 'not_set_up', error: 'The NASB 1995 isn’t set up on the church’s server yet.' }, 503);

    const { data: allowed, error: countError } = await sb.rpc(audio ? 'count_nasb_audio' : 'count_nasb_chapter');
    if (countError) throw new Error(countError.message);
    if (!allowed) return json({ code: 'limit', error: 'You’ve reached today’s limit for the NASB 1995. It opens again tomorrow; the KJV has no limit.' }, 429);

    const passage = `${book}.${chapter}`;
    if (audio) return json(await recording(appKey, book, chapter));

    const hit = cache.get(passage);
    if (hit && hit.until > Date.now()) return json({ verses: hit.verses, maxAge: Math.floor((hit.until - Date.now()) / 1000) });

    const bible = new BibleClient(new ApiClient({ appKey }));
    // Untransformed HTML: the verses are read from it by verses.ts.
    const { content } = await bible.getPassage(NASB1995, passage, 'html', false, false, false);
    const verses = chapterVerses(content);
    if (!verses.length) throw new Error(`No verses in ${passage}`);
    const maxAge = keepFor.get(passage) ?? 0;
    if (maxAge) cache.set(passage, { until: Date.now() + maxAge * 1000, verses });
    return json({ verses, maxAge });
  } catch (e) {
    const status = getHttpStatus(e);
    console.error('bible:', status ?? '', String(e instanceof Error ? e.message : e).slice(0, 200));
    if (status === 401 || status === 403) return json({ code: 'not_set_up', error: 'YouVersion didn’t accept the church’s App Key for the NASB 1995.' }, 503);
    return json({ code: 'unavailable', error: 'The NASB 1995 can’t be reached right now. Please try again in a minute.' }, 502);
  }
});

/**
 * A chapter of the ESV. Only the last few chapters are kept, for others opening the same one (readEsv).
 * Its words are never logged.
 */
async function esv(sb: { rpc: (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> }, book: string, chapter: number) {
  const key = Deno.env.get('ESV_API_KEY');
  if (!key) return json({ code: 'not_set_up', error: 'The ESV isn’t set up on the church’s server yet.' }, 503);
  const { data: allowed, error } = await sb.rpc('count_esv_chapter');
  if (error) throw new Error(error.message);
  if (!allowed) return json({ code: 'limit', error: 'Today’s limit for the ESV has been reached. It opens again tomorrow; the KJV has no limit.' }, 429);
  try {
    return json({ translation: 'esv', verses: await readEsv(key, book, chapter) });
  } catch (e) {
    console.error('bible: esv', String(e instanceof Error ? e.message : e).slice(0, 200));
    const status = e instanceof EsvError ? e.status : 0;
    if (status === 401 || status === 403) return json({ code: 'not_set_up', error: 'Crossway didn’t accept the church’s key for the ESV.' }, 503);
    if (status === 429) return json({ code: 'limit', error: 'The ESV is busy just now. Please try again in a few minutes.' }, 429);
    return json({ code: 'unavailable', error: 'The ESV can’t be reached right now. Please try again in a minute.' }, 502);
  }
}

/** The chapter read aloud: where to play it from, when each verse starts, and whose recording it is. */
async function recording(appKey: string, book: string, chapter: number) {
  const audio = new AudioBiblesClient(new ApiClient({ appKey }));
  // The list has only recordings this app may play, the fullest first.
  const { data } = await audio.getAudioBibles({ bible_id: NASB1995 });
  for (const r of data.filter((x) => !x.dramatized)) {
    const found = await audio.getChapter(r.id, book, String(chapter));
    const url = found?.playback_sources.find((s) => s.format === 'mp3')?.url;
    if (found && url) return { url, starts: verseStarts(found.timings), credit: r.copyright, maxAge: keepFor.get(`audio:${book}.${chapter}`) ?? 0 };
  }
  throw new Error(`No recording of ${book}.${chapter}`);
}

function json(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
}
