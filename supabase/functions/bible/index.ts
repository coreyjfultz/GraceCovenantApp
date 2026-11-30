// Proxies licensed Bible text (e.g. NASB 1995) from API.Bible so the API key stays secret.
// Secrets:  supabase secrets set API_BIBLE_KEY=...
// Deploy:   supabase functions deploy bible
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const cache = new Map<string, { at: number; body: string }>();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // Only signed-in church members may use the licensed text.
    const auth = req.headers.get('Authorization') ?? '';
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: user } = await sb.auth.getUser();
    if (!user?.user) return json({ error: 'Sign in to read this translation.' }, 401);

    const { bibleId, chapterId } = await req.json();
    if (!/^[\w-]+$/.test(bibleId ?? '') || !/^[1-3A-Z]{3}\.\d{1,3}$/.test(chapterId ?? '')) return json({ error: 'Bad request' }, 400);

    const key = `${bibleId}/${chapterId}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 6 * 3600_000) return new Response(hit.body, { headers: { ...cors, 'content-type': 'application/json' } });

    const url = `https://api.scripture.api.bible/v1/bibles/${bibleId}/chapters/${chapterId}?content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true&include-verse-spans=false`;
    const res = await fetch(url, { headers: { 'api-key': Deno.env.get('API_BIBLE_KEY')! } });
    if (!res.ok) return json({ error: `API.Bible returned ${res.status}` }, 502);
    const payload = await res.json();

    // Text format marks verses like "[16] For God so loved…"
    const verses: string[] = [];
    for (const m of String(payload.data?.content ?? '').matchAll(/\[(\d+)\]\s*([^[]*)/g)) {
      verses[Number(m[1]) - 1] = m[2].replace(/\s+/g, ' ').trim();
    }
    const body = JSON.stringify({ verses: Array.from(verses, (v) => v ?? ''), copyright: payload.data?.copyright ?? '', fums: payload.meta?.fumsToken ?? null });
    cache.set(key, { at: Date.now(), body });
    return new Response(body, { headers: { ...cors, 'content-type': 'application/json' } });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
}
