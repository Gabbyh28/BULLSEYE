// BULLSEYE — live commentary. Each turn, the game sends what just happened to the group's
// own commentary server (worker/), which writes a fresh line for exactly that moment and
// voices it. The server's address and access phrase are kept on this device only (not in
// backups). When it is not set, slow or down, the recorded lines are used instead.

const KEY = 'bullseye:live';
const recent = [];
let busy = false;

export function liveConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    return c?.url && c?.token ? c : null;
  } catch {
    return null;
  }
}

export function setLiveConfig(url, token) {
  try {
    if (!url || !token) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ url: String(url).trim().replace(/\/+$/, ''), token: String(token).trim() }));
  } catch {
    /* storage blocked */
  }
}

export const liveOn = () => !!liveConfig();
export const liveBusy = () => busy;

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

let voiceError = null;
/** Why the last line came without a voice (ElevenLabs' answer), or null. */
export const liveVoiceError = () => voiceError;

/** Check the server: 'ok' | 'novoice' | 'token' | 'down' (the reason for 'novoice' is in liveVoiceError()). */
export async function liveCheck(url, token) {
  try {
    const r = await fetch(`${String(url).trim().replace(/\/+$/, '')}/health`, { headers: { Authorization: `Bearer ${String(token).trim()}` } });
    if (r.status === 401) return 'token';
    if (!r.ok) return 'down';
    const j = await r.json();
    voiceError = j.voice ? null : j.voice_error ?? null;
    return j.voice ? 'ok' : 'novoice';
  } catch {
    return 'down';
  }
}

/**
 * A fresh line for this moment: { text, audio: Uint8Array | null } or null (not set up,
 * busy with the last one, or no answer in time).
 */
export async function liveLine({ lang, personality, moment, facts, sole = false }, { timeout = 9000 } = {}) {
  const c = liveConfig();
  if (!c || busy) return null;
  busy = true;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${c.url}/line`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang, personality, moment, facts, sole, recent: recent.slice(-8) }),
      signal: ctl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j?.text) return null;
    voiceError = j.audio ? null : j.voice_error ?? 'no voice';
    recent.push(j.text);
    if (recent.length > 12) recent.shift();
    return { text: j.text, audio: j.audio ? fromB64(j.audio) : null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    busy = false;
  }
}
