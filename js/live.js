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

/*
 * The live feed. Every event is sent at once (a few may be on their way together) and the
 * answers are played in the order the events happened. Small reactions (prio 0, a single
 * dart) are skipped when they would come late or the voice is still busy, so the commentary
 * stays live; turns (1) and big moments (2: 180s, wins, walk-ons) are always said.
 */
const MAX_IN_FLIGHT = 4;
const slots = [];
let inFlight = 0;
let seq = 0;
let player = null;
let hooks = { play: null, backlog: () => 0 };

/** How the feed plays a line: play(slot) shows and voices it; backlog() is the voice's queue length. */
export function liveHooks(h) {
  hooks = { ...hooks, ...h };
}

/** Forget everything waiting (new game, leaving the game). */
export function liveReset() {
  slots.length = 0;
}

/** Say something about this event. */
export function liveSay(event, { prio = 1, lang, personality } = {}) {
  if (!liveConfig()) return;
  if (prio === 0 && (inFlight >= MAX_IN_FLIGHT || hooks.backlog() > 1)) return; // already behind: let the small one go
  const slot = { id: ++seq, prio, at: Date.now(), state: 'pending', res: null };
  slots.push(slot);
  inFlight++;
  liveLine({ lang, personality, sole: true, ...event }, { force: true })
    .then((r) => {
      slot.res = r;
      slot.state = r ? 'ready' : 'failed';
    })
    .finally(() => {
      inFlight--;
      drain();
    });
}

function drain() {
  clearTimeout(player);
  while (slots.length) {
    const s = slots[0];
    const age = Date.now() - s.at;
    if (s.state === 'failed') {
      slots.shift();
      continue;
    }
    if (s.state === 'pending') {
      if (age > 12000) {
        slots.shift();
        continue;
      }
      break; // wait for it, to keep the order
    }
    // ready: a small reaction that comes late, or behind a bigger moment, is dropped
    const newer = slots.slice(1);
    const stale = s.prio === 0 && (age > 5500 || newer.some((n) => n.prio >= 2));
    const late = s.prio === 1 && age > 9000 && newer.some((n) => n.prio >= 1);
    if (stale || late) {
      slots.shift();
      continue;
    }
    if (hooks.backlog() > 0) break; // let the voice finish the line before, then this one
    slots.shift();
    hooks.play?.(s.res, s.prio);
  }
  if (slots.length) player = setTimeout(drain, 150);
}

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
export async function liveLine({ lang, personality, moment, facts, sole = false }, { timeout = 9000, force = false } = {}) {
  const c = liveConfig();
  if (!c || (busy && !force)) return null;
  if (!force) busy = true;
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
    if (!force) busy = false;
  }
}
