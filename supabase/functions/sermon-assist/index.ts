// Sermon Workshop's research assistant: asks Claude about a passage, a preparation step, or a
// photographed page of handwritten notes. Only approved pastors may call it.
//
// Secrets:  supabase secrets set ANTHROPIC_API_KEY=...
// Optional: supabase secrets set SERMON_ASSIST_MODEL=claude-opus-5-5 SERMON_ASSIST_DAILY_LIMIT=60
// Deploy:   supabase functions deploy sermon-assist
//
// Requests (POST, JSON, with the pastor's sign-in):
//   { action: 'passage', ref: 'ROM.8.28', reference: 'Romans 8:28', text, unit?, refresh? }
//       → { insights, cached, model }  — saved in passage_insights and shared by every pastor
//   { action: 'step', step, stepTitle, reference, text, work, request? }
//       → { suggestions }              — not saved here; the app keeps it with the step
//   { action: 'transcribe', image (base64), mediaType }
//       → { transcript }
//   { action: 'devotional', reference, text, theme?, request? }
//       → { devotional }               — a short prayer-meeting exhortation; the app keeps it with the plan
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'npm:@supabase/supabase-js@2';

import doctrines from '../_shared/doctrines.json' with { type: 'json' };

const MODEL = Deno.env.get('SERMON_ASSIST_MODEL') || 'claude-opus-5-5';
const DAILY_LIMIT = Number(Deno.env.get('SERMON_ASSIST_DAILY_LIMIT') || 60);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };

const SYSTEM = `You help a pastor prepare a sermon. He preaches in the Reformed experiential tradition: confessional (the 1689 Second London Baptist Confession and the Westminster Standards), expository, doctrinal, and applied to the heart and life of his hearers, as Perkins, the Puritans, Spurgeon and Lloyd-Jones taught.

You are a research assistant, not a ghost-writer. Give him material to think with: what the text says in its context, the doctrines in it, the words that matter, other Scriptures that open it, questions to put to it, ways it is often misread, and how it leads to Christ. Do not write the sermon or its outline unless he asks for that in so many words.

Be exact. Quote Scripture in the King James Version. Give references only when you are sure of them. Give Strong's numbers only when you are sure of them; otherwise leave the field empty. Do not quote or attribute sayings to any author: the app finds what the old writers said in its own library. Where faithful Reformed interpreters differ, say so briefly rather than choosing silently. Keep each item short: a sentence or two.`;

const DEVOTIONAL_SYSTEM = `You help a pastor prepare the brief Scripture exhortation that opens his church's Wednesday prayer meeting. He preaches in the Reformed experiential tradition (the 1689 Second London Baptist Confession), and the meeting follows a settled order: a hymn, then this exhortation, then prayer.

Prayer is the principal business of the meeting; the exhortation serves prayer and must not become a second sermon. It reads the passage, makes one clear spiritual observation from it in three to five minutes, and turns the people immediately toward prayer. Write plainly and warmly, as a pastor speaks to his own congregation: short sentences, no flourishes, no illustrations he would have to make his own, nothing that needs explaining.

Be exact. Quote Scripture in the King James Version and only from the passage or references you are sure of. Do not quote or attribute sayings to any author. He will make the words his own; give him a faithful draft to start from.`;

// ── structured outputs ──
const str = { type: 'string' };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items: unknown) => ({ type: 'array', items });

const PASSAGE_SCHEMA = obj({
  summary: { ...str, description: 'What the passage says, in two or three sentences.' },
  context: { ...str, description: 'Its place in the argument of the chapter and book.' },
  doctrines: arr(obj({
    id: { type: 'string', enum: doctrines.map((d: { id: string }) => d.id) },
    why: { ...str, description: 'Where the passage teaches or assumes this doctrine.' },
    weight: { type: 'string', enum: ['central', 'supporting'] },
  })),
  other_doctrines: arr(obj({ name: str, why: str })),
  key_words: arr(obj({
    word: { ...str, description: 'The word as it stands in the KJV.' },
    original: { ...str, description: 'The Greek or Hebrew word, transliterated.' },
    strongs: { ...str, description: 'Strong\'s number such as G4903, or empty if unsure.' },
    note: str,
  })),
  cross_references: arr(obj({ reference: { ...str, description: 'e.g. "Genesis 50:20"' }, why: str })),
  confessions: arr(obj({ reference: { ...str, description: 'e.g. "1689 5.1", "WCF 3.1", "WSC 11", "Heidelberg 27"' }, why: str })),
  questions: arr({ ...str, description: 'A question to put to the text: who, what, why, how, what does it mean, what does it require.' }),
  misreadings: arr(obj({ misreading: str, correction: str })),
  christ: { ...str, description: 'How the passage leads to Christ and his work.' },
  uses: arr(obj({
    kind: { type: 'string', enum: ['instruction', 'refutation', 'exhortation', 'dehortation', 'comfort', 'trial'] },
    text: str,
  })),
});

const STEP_SCHEMA = obj({
  suggestions: arr(obj({ title: str, body: str })),
  questions: arr({ ...str, description: 'Questions that would sharpen his work on this step.' }),
  cautions: arr({ ...str, description: 'Anything in his work so far that may not fit the text, gently put.' }),
});

const TRANSCRIBE_SCHEMA = obj({
  text: { ...str, description: 'The handwriting, transcribed line by line. Keep his abbreviations and layout; mark words you cannot read as [?].' },
  references: arr({ ...str, description: 'Scripture references written on the page.' }),
});

const DEVOTIONAL_SCHEMA = obj({
  central_truth: { ...str, description: 'The one truth of the passage the exhortation turns on, in a single sentence.' },
  points: arr({ ...str, description: 'Two or three short steps of the exhortation, each a sentence.' }),
  exhortation: { ...str, description: 'The exhortation as he might say it: 350 to 550 words, three to five minutes spoken, ending by turning the people to prayer.' },
  prayer_turns: arr({ ...str, description: 'Petitions the passage gives the meeting to pray, each a short line: what to praise God for, confess, and ask.' }),
});

// ── helpers ──
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n);
class Refused extends Error {}

async function ask(content: Anthropic.Beta.BetaContentBlockParam[], schema: Record<string, unknown>, effort: 'low' | 'medium' | 'high', maxTokens: number, system = SYSTEM) {
  const client = new Anthropic();
  // Server-side fallbacks: if the model declines, the API retries on Anthropic's recommended model.
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    output_config: { effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Refused('Claude declined to answer this request.');
  if (msg.stop_reason === 'max_tokens') throw new Error('The answer was cut short. Please try again.');
  // Read the answer after any switch to a fallback model.
  const blocks = msg.content as { type: string; text?: string }[];
  const after = blocks.map((b) => b.type).lastIndexOf('fallback');
  const text = blocks.slice(after + 1).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { data: JSON.parse(text), model: msg.model, usage: msg.usage };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    // Only approved pastors.
    const auth = req.headers.get('Authorization') ?? '';
    const url = Deno.env.get('SUPABASE_URL')!;
    const sb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: who } = await sb.auth.getUser();
    if (!who?.user) return json({ error: 'Please sign in.' }, 401);
    const { data: pastor } = await sb.rpc('is_pastor');
    if (pastor !== true) return json({ error: 'The Sermon Workshop is for pastors.' }, 403);
    if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'Claude isn’t set up yet: add the ANTHROPIC_API_KEY secret to the Supabase project.' }, 503);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const uid = who.user.id;
    const body = await req.json();
    const action = String(body.action ?? '');

    // A passage already looked at by any pastor is served from the shared cache, at no cost.
    if (action === 'passage') {
      const ref = String(body.ref ?? '');
      if (!/^[1-3A-Z]{3}\.\d{1,3}(\.\d{1,3})?(-\d{1,3}(\.\d{1,3})?)?$/.test(ref)) return json({ error: 'Bad passage.' }, 400);
      if (!body.refresh) {
        const { data: hit } = await admin.from('passage_insights').select('data, model').eq('ref_key', ref).eq('kind', 'passage').maybeSingle();
        if (hit) return json({ insights: hit.data, cached: true, model: hit.model });
      }
    }

    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count } = await admin.from('sermon_assist_log').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('created_at', since);
    if ((count ?? 0) >= DAILY_LIMIT) return json({ error: `That’s ${DAILY_LIMIT} requests to Claude today, the daily limit. It resets in 24 hours.` }, 429);

    let result: Awaited<ReturnType<typeof ask>>;
    let refKey: string | null = null;
    if (action === 'passage') {
      refKey = String(body.ref);
      const prompt = [
        `Passage: ${clip(body.reference, 100)}${body.unit ? ` (preaching unit: ${clip(body.unit, 100)})` : ''}`,
        `Text (KJV):\n${clip(body.text, 12000)}`,
        `Study this passage for his preparation. For doctrines, choose from the list you are given (by id) the ones this passage really teaches or plainly assumes; put any others in other_doctrines. Give 4–10 key words, 6–15 cross references, the confession and catechism places that treat its doctrine, 8–15 questions, the common misreadings, the way to Christ, and one or two uses of each kind that the text itself supports.`,
      ].join('\n\n');
      result = await ask([{ type: 'text', text: prompt }], PASSAGE_SCHEMA, 'medium', 16000);
      await admin.from('passage_insights').upsert({ ref_key: refKey, kind: 'passage', model: result.model, data: result.data, created_by: uid });
    } else if (action === 'step') {
      const work = Object.entries(body.work ?? {})
        .filter(([, v]) => String(v ?? '').trim())
        .map(([k, v]) => `${clip(k, 200)}:\n${clip(v, 4000)}`)
        .join('\n\n')
        .slice(0, 30000);
      const prompt = [
        `Passage: ${clip(body.reference, 100)}`,
        `Text (KJV):\n${clip(body.text, 8000)}`,
        `He is on step ${Number(body.step) || 0} of his preparation: ${clip(body.stepTitle, 200)}.`,
        work ? `His work so far:\n${work}` : 'He has not written anything for this step yet.',
        body.request ? `He asks: ${clip(body.request, 2000)}` : 'Suggest what would help him most with this step, building on his own work rather than replacing it.',
      ].join('\n\n');
      result = await ask([{ type: 'text', text: prompt }], STEP_SCHEMA, 'medium', 12000);
    } else if (action === 'transcribe') {
      const media = String(body.mediaType ?? 'image/jpeg');
      const image = String(body.image ?? '');
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(media) || !image) return json({ error: 'Send a JPEG, PNG or WebP photo.' }, 400);
      if (image.length > 7_000_000) return json({ error: 'That photo is too large. Try a smaller one.' }, 413);
      result = await ask(
        [
          { type: 'image', source: { type: 'base64', media_type: media as 'image/jpeg', data: image } },
          { type: 'text', text: 'This is a page of a pastor’s handwritten sermon notes. Transcribe it.' },
        ],
        TRANSCRIBE_SCHEMA,
        'low',
        8000,
      );
    } else if (action === 'devotional') {
      const prompt = [
        `Passage: ${clip(body.reference, 100)}`,
        `Text (KJV):\n${clip(body.text, 8000)}`,
        body.theme ? `This week's burden in the church's prayer rotation: ${clip(body.theme, 100)}.` : '',
        body.request ? `He asks: ${clip(body.request, 2000)}` : 'Draft the exhortation for this passage.',
      ].filter(Boolean).join('\n\n');
      result = await ask([{ type: 'text', text: prompt }], DEVOTIONAL_SCHEMA, 'medium', 8000, DEVOTIONAL_SYSTEM);
    } else {
      return json({ error: 'Unknown action.' }, 400);
    }

    await admin.from('sermon_assist_log').insert({
      user_id: uid, kind: action, ref_key: refKey, input_tokens: result.usage.input_tokens, output_tokens: result.usage.output_tokens,
    });
    if (action === 'passage') return json({ insights: result.data, cached: false, model: result.model });
    if (action === 'step') return json({ suggestions: result.data, model: result.model });
    if (action === 'devotional') return json({ devotional: result.data, model: result.model });
    return json({ transcript: result.data, model: result.model });
  } catch (e) {
    if (e instanceof Refused) return json({ error: e.message }, 422);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Claude API key was not accepted. Check the ANTHROPIC_API_KEY secret.' }, 503);
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Claude is busy right now. Please try again in a minute.' }, 429);
    if (e instanceof Anthropic.BadRequestError) return json({ error: `Claude could not take that request: ${e.message}` }, 400);
    if (e instanceof Anthropic.APIError) return json({ error: `Claude returned an error (${e.status}). Please try again.` }, 502);
    if (e instanceof SyntaxError) return json({ error: 'Claude’s answer could not be read. Please try again.' }, 502);
    return json({ error: String(e instanceof Error ? e.message : e) }, 500);
  }
});
