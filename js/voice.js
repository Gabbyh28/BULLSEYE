// BULLSEYE — the recorded announcer. Real recorded lines (voice/he/*.mp3) instead of the
// device's speech voice: every score, every "what's left", the big calls and the
// commentator's lines. A line can be built from pieces: a player's name (recorded for
// the group and kept encrypted with their videos) and then the line itself.
// When a piece is missing the line is still said without it; when the pack is missing
// (or the language has none) callers fall back to the device voice.
import { nameVoice } from './clips.js';

const BASE = 'voice/he/';
let lines = null; // key -> { t: text, n: said after the name }
let loading = null;
let ctx = null;
let out = null;
let on = { voice: true, lang: 'en' };
const buffers = new Map(); // key -> Promise<AudioBuffer|null>
let queue = []; // [[AudioBuffer]]
let playing = null; // { sources: [], until }
let busyUntil = 0;
const recent = [];

export function configureVoice(s) {
  on = { ...on, ...s };
}

/** Load the list of recorded lines (once). */
export function initVoice() {
  if (!loading)
    loading = fetch(`${BASE}lines.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        lines = m?.v === 1 && m.lines ? m.lines : null;
      })
      .catch(() => {
        lines = null;
      });
  return loading;
}

/** Is the recorded announcer used right now (Hebrew, voice on, pack present)? */
export const voiceReady = () => !!lines && on.voice && on.lang === 'he';
export const hasLine = (key) => !!lines?.[key];
export const lineText = (key) => lines?.[key]?.t ?? '';

function audio() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 1;
    out.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Phones only start audio inside a tap: call from the first tap. */
export function unlockVoice() {
  const c = audio();
  if (!c) return;
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(out);
  s.start();
}

const decode = (c, data) => new Promise((ok, no) => c.decodeAudioData(data, ok, no));

function load(key) {
  if (!buffers.has(key)) {
    const job = (async () => {
      const c = audio();
      if (!c || !lines?.[key]) return null;
      try {
        const r = await fetch(`${BASE}${key}.mp3`);
        return r.ok ? await decode(c, await r.arrayBuffer()) : null;
      } catch {
        return null;
      }
    })();
    buffers.set(key, job);
  }
  return buffers.get(key);
}

function loadName(name, kind) {
  const k = `name:${kind}:${String(name).trim().toLowerCase()}`;
  if (!buffers.has(k))
    buffers.set(
      k,
      (async () => {
        const c = audio();
        const bytes = c && (await nameVoice(name, kind).catch(() => null));
        if (!bytes) return null;
        try {
          return await decode(c, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        } catch {
          return null;
        }
      })(),
    );
  return buffers.get(k);
}

/** Warm the lines that come up most, so the first calls are instant. */
export function warmVoice() {
  if (!voiceReady()) return;
  const keys = Object.keys(lines).filter((k) => /^(n\d+|r\d+|max\.|noScore|shot|gameOn)/.test(k));
  let i = 0;
  const next = () => {
    const batch = keys.slice(i, i + 12);
    i += 12;
    if (!batch.length) return;
    Promise.all(batch.map(load)).then(() => setTimeout(next, 120));
  };
  next();
}

function stopAll() {
  queue = [];
  for (const s of playing?.sources ?? []) {
    try {
      s.stop();
    } catch {
      /* already stopped */
    }
  }
  playing = null;
  busyUntil = 0;
}

function pump() {
  const c = ctx;
  if (!c || !queue.length) return;
  const now = c.currentTime;
  if (busyUntil > now + 0.02) return setTimeout(pump, (busyUntil - now) * 1000 - 10);
  const bufs = queue.shift();
  let at = now + 0.03;
  const sources = [];
  for (const b of bufs) {
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(out);
    s.start(at);
    sources.push(s);
    at += b.duration + 0.06;
  }
  playing = { sources };
  busyUntil = at + 0.25; // a breath before the next line
  if (queue.length) setTimeout(pump, (busyUntil - now) * 1000);
}

/**
 * Say a line built from pieces: line keys ("n60", "c.hype.ton.0") and names
 * ({ name, kind: 'a' (called out) | 'b' (in passing) }). Missing pieces are skipped.
 * Returns false when nothing could be said.
 */
export async function speak(parts, { interrupt = false } = {}) {
  if (!voiceReady()) return false;
  const c = audio();
  if (!c) return false;
  if (interrupt) stopAll();
  const bufs = (await Promise.all(parts.map((p) => (typeof p === 'string' ? load(p) : loadName(p.name, p.kind || 'a'))))).filter(Boolean);
  if (!bufs.length) return false;
  if (interrupt) stopAll(); // something newer may have started while loading
  queue.push(bufs);
  pump();
  return true;
}

/** How many lines are playing or waiting to play. */
export const voiceBacklog = () => queue.length + (ctx && busyUntil > ctx.currentTime ? 1 : 0);

/** Play speech that arrived as MP3 bytes (the live commentator), in the same queue as the recorded lines. */
export async function speakAudio(bytes, { interrupt = false } = {}) {
  if (!on.voice || !bytes) return false;
  const c = audio();
  if (!c) return false;
  try {
    const buf = await decode(c, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    if (interrupt) stopAll();
    queue.push([buf]);
    pump();
    return true;
  } catch {
    return false;
  }
}

/** The first take of a fixed line that exists ("max" → "max.1"), chosen at random. */
export function take(base) {
  const all = Object.keys(lines ?? {}).filter((k) => k.startsWith(`${base}.`) && /^\d+$/.test(k.slice(base.length + 1)));
  if (!all.length) return null;
  const fresh = all.filter((k) => !recent.includes(k));
  const pick = (fresh.length ? fresh : all)[Math.floor(Math.random() * (fresh.length ? fresh : all).length)];
  recent.push(pick);
  if (recent.length > 16) recent.shift();
  return pick;
}

/** A recorded commentator line: { key, text, afterName } or null. */
export function commentTake(personality, situation) {
  const key = take(`c.${personality}.${situation}`);
  return key ? { key, text: lines[key].t, afterName: !!lines[key].n } : null;
}
