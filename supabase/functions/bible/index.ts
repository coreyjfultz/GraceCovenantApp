// The NASB 1995, a chapter at a time, from the YouVersion Platform (docs/NASB.md).
// The Lockman Foundation's license is for text read through YouVersion's SDK, and the App Key must
// stay secret, so the SDK runs here and the app asks this function.
// Secret:   YOUVERSION_APP_KEY
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ApiClient, BibleClient, getHttpStatus } from 'npm:@youversion/platform-core@3.6.0';

import { chapterVerses } from './verses.ts';

/** New American Standard Bible 1995, in YouVersion's list of Bibles. */
const NASB1995 = 100;

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };

// YouVersion says in each answer how long it may be kept (Cache-Control). The SDK doesn't pass that
// on, so note it as the answers come in.
const keepFor = new Map<string, number>();
const plainFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const res = await plainFetch(input, init);
  const passage = /^https:\/\/api\.youversion\.com\/.*\/passages\/([^?]+)/.exec(input instanceof Request ? input.url : String(input))?.[1];
  if (passage) keepFor.set(decodeURIComponent(passage), res.ok ? seconds(res.headers) : 0);
  return res;
};
function seconds(h: Headers) {
  const cc = h.get('cache-control') ?? '';
  if (/no-store|no-cache|private/i.test(cc)) return 0;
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
    if (!user?.user) return json({ code: 'sign_in', error: 'Sign in to read the NASB 1995.' }, 401);

    const { book, chapter } = await req.json();
    if (!/^[1-3A-Z][A-Z]{2}$/.test(book ?? '') || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) return json({ code: 'bad_request', error: 'Bad request' }, 400);

    const appKey = Deno.env.get('YOUVERSION_APP_KEY');
    if (!appKey) return json({ code: 'not_set_up', error: 'The NASB 1995 isn’t set up on the church’s server yet.' }, 503);

    const { data: allowed, error: countError } = await sb.rpc('count_nasb_chapter');
    if (countError) throw new Error(countError.message);
    if (!allowed) return json({ code: 'limit', error: 'You’ve reached today’s limit for the NASB 1995. It opens again tomorrow; the KJV has no limit.' }, 429);

    const passage = `${book}.${chapter}`;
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
    console.error('bible:', status ?? '', e instanceof Error ? e.message : e);
    if (status === 401 || status === 403) return json({ code: 'not_set_up', error: 'YouVersion didn’t accept the church’s App Key for the NASB 1995.' }, 503);
    return json({ code: 'unavailable', error: 'The NASB 1995 can’t be reached right now. Please try again in a minute.' }, 502);
  }
});

function json(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
}
