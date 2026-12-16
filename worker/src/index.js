// BULLSEYE live commentary server (Cloudflare Worker).
//
// POST /line  { lang, personality, moment, facts, recent }  ->  { text, audio }
//   Claude writes one fresh line of TV-style commentary for exactly this moment of the
//   game, then ElevenLabs says it; the reply carries the line and the speech (base64 MP3).
// GET /health  ->  { ok, voice }  (for the game's "Test" button)
//
// The API keys live here as Worker secrets, never in the public site. The game must send
// the group's ACCESS_TOKEN, and only ALLOWED_ORIGIN may call it from a browser.
import Anthropic from '@anthropic-ai/sdk';

const PERSONAS = {
  classic: 'a warm, experienced TV darts commentator: knowledgeable, measured, with the odd dry aside',
  hype: 'an over-the-top hype announcer: big energy, exclamations, the crowd in your voice',
  roast: 'a cheeky friend roasting the players: teasing but affectionate, never cruel',
  dry: 'a bone-dry, deadpan commentator: understated, ironic, few words',
};

function systemPrompt({ lang, personality, gender, sole }) {
  const persona = PERSONAS[personality] ?? PERSONAS.classic;
  const he = lang === 'he';
  return [
    `You are the live commentator on a darts night among friends, broadcast like TV. You are ${persona}.`,
    'Each request describes the moment that just happened in the game, with the facts: who threw, the three darts, the turn score, what is left, the match situation, and the players\' history.',
    'Write ONE line that a commentator would say out loud right now, reacting to this exact moment. Make it specific: use names, the darts actually thrown, what is left, who is ahead, streaks and history, the way a real commentator connects the moment to the story of the match.',
    'What to say depends on moment.situation:',
    '- "dart": one dart just landed mid-turn (facts.current_turn). React like live TV in 1 to 6 words: call the bed or the moment ("טריפל עשרים!", "ועוד אחד!", "החטאה…", "הנה הסגירה מתקרבת"). Never more than 6 words.',
    '- "turn" or any other turn moment (max, ton, ton40, bust, low, good, bnb, leave, doubles, pb, first180, comeback): the turn is over (facts.last_turn).',
    '- "upNext": the player is about to throw and is on a finish: call it like a referee ("<name>, נשארו שלושים ושתיים") and you may add the route (facts route) or the tension.',
    '- "intro": the walk-on, introduce this player like an MC with their record (facts players career, head_to_head). "versus": the face-off between the two, with the head-to-head story. "gameOn": the big "game on" call to start, short and loud.',
    '- "start..." moments: open the broadcast. "checkout", "bigCheckout", "fish", "legWin": call the game shot and who won the leg. "matchWin", "whitewash", "streakWin", "streakEnd": call game shot and the match, the winner, loud, with the story. "champion": the trophy moment, crown the winner.',
    sole
      ? 'You are the only voice on this broadcast: there is no separate caller. For a turn, open by calling it the way a darts referee would (the score, said with the energy it deserves: a big score loud, a 180 huge, a bust as no score, a finish as game shot), then add your colour in the same breath. When the player is now on a finish, say what they need. For the start, a leg or the match, just say it like the broadcast.'
      : 'The caller has already announced the score, so add colour rather than just repeating the number.',
    `Sound spoken, not written: short sentences, natural rhythm, the way people really talk. ${sole ? '4 to 26' : '6 to 22'} words. No emojis, no hashtags, no stage directions, no quotation marks.`,
    'Never repeat or closely rephrase any of the recent lines you are given.',
    he
      ? `Speak everyday Israeli Hebrew, the way a sports commentator talks on TV. Write numbers as Hebrew words, not digits (״מאה ארבעים״, not 140). Darts terms in Hebrew as players say them: טריפל, דאבל, בול, בולסאיי, סגירה, לג. You are ${gender === 'male' ? 'a man: speak about yourself in the masculine' : 'a woman: speak about yourself in the feminine'}. Players may be men or women: never use a gendered verb or adjective about a player; use the name, nouns, the plural, or impersonal phrasing instead.`
      : 'Speak natural British-flavoured English, like a darts broadcast. Write numbers as words (one hundred and forty).',
    'Reply with the line only.',
  ].join('\n');
}

const cors = (env, origin) => ({
  'Access-Control-Allow-Origin': origin && origin === env.ALLOWED_ORIGIN ? origin : env.ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});

const json = (env, origin, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(env, origin) } });

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/*
 * A single dart is called from a fixed phrase, not written by Claude: that is instant, and
 * once a phrase has been voiced its audio is kept in Cloudflare's cache, so the next
 * "טריפל עשרים!" plays straight away.
 */
const HE_NUM = ['', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע', 'עשר', 'אחת עשרה', 'שתים עשרה', 'שלוש עשרה', 'ארבע עשרה', 'חמש עשרה', 'שש עשרה', 'שבע עשרה', 'שמונה עשרה', 'תשע עשרה', 'עשרים'];
const EN_NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function dartCall(lang, moment, facts) {
  const he = lang === 'he';
  const label = String(moment?.dart ?? '');
  const so = facts?.current_turn?.darts_so_far ?? [];
  const again = so.length >= 2 && so.at(-1) === so.at(-2);
  if (!label || label === 'MISS') return he ? pick(['החטאה…', 'מחוץ ללוח!', 'אוי, החטאה.']) : pick(['Missed.', 'Off the board!', 'Oh, a miss.']);
  if (label === 'BULL') return he ? pick(['בולסאיי!!!', 'בול! באמצע!', 'בולסאיי! מושלם!']) : pick(['Bullseye!!!', 'Bang in the middle!', 'Bullseye!']);
  if (label === '25') return he ? pick(['עשרים וחמש.', 'הבול החיצוני.', 'עשרים וחמש, ליד הבול.']) : pick(['Twenty-five.', 'Outer bull.']);
  const kind = label[0];
  const n = Number(label.slice(1));
  const name = (he ? HE_NUM : EN_NUM)[n] ?? String(n);
  if (kind === 'T') {
    if (n === 20) return again ? (he ? pick(['ועוד טריפל עשרים!!', 'שוב טריפל עשרים!!']) : pick(['And another treble twenty!!', 'Treble twenty again!!'])) : he ? pick(['טריפל עשרים!', 'בטריפל עשרים!', 'טריפל עשרים, יפה!']) : pick(['Treble twenty!', 'In the treble twenty!']);
    return he ? pick([`טריפל ${name}!`, `טריפל ${name}, יפה.`]) : pick([`Treble ${name}!`, `Treble ${name}, nice.`]);
  }
  if (kind === 'D') return he ? pick([`דאבל ${name}!`, `בדאבל ${name}!`]) : pick([`Double ${name}!`, `In the double ${name}!`]);
  const cap = name.charAt(0).toUpperCase() + name.slice(1);
  return he ? pick([`${name}.`, `${name}…`, `רק ${name}.`]) : pick([`${cap}.`, `Just ${name}.`]);
}

async function writeLine(env, { lang, personality, moment, facts, recent, sole }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  // Claude Haiku 5.5: the fastest model, so the line comes while the moment is still live
  const model = env.LINE_MODEL || 'claude-haiku-5-5';
  const response = await client.messages.create({
    model,
    max_tokens: 400,
    output_config: { effort: 'low' },
    ...(/haiku/.test(model) ? { thinking: { type: 'disabled' } } : {}),
    system: systemPrompt({ lang, personality, gender: env.VOICE_GENDER, sole: !!sole }),
    messages: [
      {
        role: 'user',
        content: JSON.stringify({ moment, facts, recent_lines: (recent ?? []).slice(-8) }),
      },
    ],
  });
  if (response.stop_reason === 'refusal') return null;
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join(' ')
    .replace(/^["״'“”]+|["״'“”]+$/g, '')
    .trim();
  return text || null;
}

/** Speech for the line: { audio } or { error } saying why there is none. */
async function voice(env, text, { cache = false } = {}) {
  if (!env.ELEVENLABS_API_KEY) return { error: 'ELEVENLABS_API_KEY is not set' };
  if (!env.ELEVENLABS_VOICE_ID) return { error: 'ELEVENLABS_VOICE_ID is not set' };
  const model = env.ELEVENLABS_MODEL || 'eleven_v3';
  const key = cache && globalThis.caches ? new Request(`https://tts-cache.bullseye/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}/${model}/${encodeURIComponent(text)}`) : null;
  if (key) {
    const hit = await caches.default.match(key);
    if (hit) return { audio: toB64(await hit.arrayBuffer()), cached: true };
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: env.ELEVENLABS_MODEL || 'eleven_v3' }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 400);
    console.log('tts', res.status, detail);
    let msg = detail;
    try {
      const j = JSON.parse(detail);
      msg = j?.detail?.message ?? j?.detail?.status ?? j?.message ?? detail;
    } catch {
      /* plain text */
    }
    return { error: `ElevenLabs ${res.status}: ${String(msg).slice(0, 200)}` };
  }
  const buf = await res.arrayBuffer();
  if (key) await caches.default.put(key, new Response(buf, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000' } }));
  return { audio: toB64(buf) };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, origin) });
    if (origin && origin !== env.ALLOWED_ORIGIN) return json(env, origin, { error: 'origin' }, 403);
    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!env.ACCESS_TOKEN || token !== env.ACCESS_TOKEN) return json(env, origin, { error: 'token' }, 401);

    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/health') {
      // a real test of the voice, so the game can say what is wrong
      const v = await voice(env, 'בדיקה');
      return json(env, origin, { ok: true, voice: !!v.audio, voice_error: v.error ?? null, model: env.ELEVENLABS_MODEL || 'eleven_v3' });
    }
    if (request.method !== 'POST' || pathname !== '/line') return json(env, origin, { error: 'not found' }, 404);

    let body;
    try {
      body = await request.json();
    } catch {
      return json(env, origin, { error: 'bad json' }, 400);
    }
    if (JSON.stringify(body).length > 12000) return json(env, origin, { error: 'too big' }, 413);
    try {
      const isDart = body?.moment?.situation === 'dart';
      const text = isDart ? dartCall(body.lang, body.moment, body.facts) : await writeLine(env, body);
      if (!text) return json(env, origin, { error: 'no line' }, 502);
      const v = await voice(env, text, { cache: isDart });
      return json(env, origin, { text, audio: v.audio ?? null, voice_error: v.error ?? null });
    } catch (e) {
      console.log('line', e?.status ?? '', e?.message ?? e);
      return json(env, origin, { error: 'upstream', status: e?.status ?? null }, 502);
    }
  },
};
