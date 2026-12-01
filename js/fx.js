// BULLSEYE — sound (synthesised, no files), caller voice, confetti and callouts.

let ctx = null;
let master = null;
const settings = { sound: true, voice: true, lang: 'en', voiceName: '' };

export function configureFx(s) {
  Object.assign(settings, s);
}

function audio() {
  if (!settings.sound) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noiseBuffer(c, seconds) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function tone(c, { type = 'sine', f0, f1 = f0, t = 0, dur = 0.2, gain = 0.3, attack = 0.005 }) {
  const o = c.createOscillator();
  const g = c.createGain();
  const now = c.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f0, now);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gain, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g).connect(master);
  o.start(now);
  o.stop(now + dur + 0.05);
}

function noise(c, { t = 0, dur = 0.1, gain = 0.4, type = 'bandpass', freq = 1800, q = 1, attack = 0.002, swell = false }) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c, dur + 0.1);
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  const now = c.currentTime + t;
  g.gain.setValueAtTime(0.0001, now);
  if (swell) {
    g.gain.exponentialRampToValueAtTime(gain, now + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  } else {
    g.gain.exponentialRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  }
  s.connect(f).connect(g).connect(master);
  s.start(now);
  s.stop(now + dur + 0.1);
}

export const sfx = {
  hit(dart) {
    const c = audio();
    if (!c) return;
    if (!dart.value) {
      noise(c, { dur: 0.12, gain: 0.25, freq: 600, q: 0.7 });
      tone(c, { f0: 140, f1: 70, dur: 0.12, gain: 0.25 });
      return;
    }
    noise(c, { dur: 0.06, gain: 0.55, freq: 2400, q: 0.9 });
    tone(c, { f0: 190, f1: 80, dur: 0.11, gain: 0.45, type: 'triangle' });
    if (dart.mult === 3 || (dart.value === 25 && dart.mult === 2)) {
      tone(c, { f0: 1568, dur: 0.25, gain: 0.12, t: 0.04 });
      tone(c, { f0: 2093, dur: 0.35, gain: 0.1, t: 0.09 });
    } else if (dart.mult === 2) {
      tone(c, { f0: 1175, dur: 0.22, gain: 0.1, t: 0.04 });
    }
  },
  bust() {
    const c = audio();
    if (!c) return;
    tone(c, { type: 'sawtooth', f0: 320, f1: 90, dur: 0.45, gain: 0.18 });
    tone(c, { type: 'square', f0: 160, f1: 60, dur: 0.45, gain: 0.08, t: 0.02 });
  },
  fanfare(big = false) {
    const c = audio();
    if (!c) return;
    const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      tone(c, { type: 'triangle', f0: f, dur: 0.5, gain: 0.16, t: i * 0.09 });
      tone(c, { type: 'sine', f0: f * 2, dur: 0.4, gain: 0.05, t: i * 0.09 });
    });
    noise(c, { dur: big ? 2.6 : 1.6, gain: big ? 0.22 : 0.14, freq: 1200, q: 0.4, swell: true, t: 0.05 });
  },
  tick() {
    const c = audio();
    if (!c) return;
    tone(c, { f0: 900, dur: 0.04, gain: 0.05 });
  },
  /** A dart bouncing off a wire: a hard metallic clack, then a softer tap as it lands. */
  clack() {
    const c = audio();
    if (!c) return;
    noise(c, { dur: 0.04, gain: 0.5, freq: 4200, q: 3 });
    tone(c, { type: 'square', f0: 2400, f1: 1500, dur: 0.06, gain: 0.08 });
    tone(c, { f0: 3100, dur: 0.12, gain: 0.05, t: 0.01 });
    noise(c, { dur: 0.05, gain: 0.18, freq: 1600, q: 1.2, t: 0.55 });
  },
  /** Stage pyro: a deep whoomp with a roaring rush of flame. */
  pyro() {
    const c = audio();
    if (!c) return;
    tone(c, { type: 'sine', f0: 70, f1: 34, dur: 0.7, gain: 0.35 });
    noise(c, { dur: 1.4, gain: 0.22, type: 'lowpass', freq: 700, q: 0.4, swell: true });
    noise(c, { dur: 1.1, gain: 0.08, freq: 2600, q: 0.6, swell: true, t: 0.05 });
  },
  /** Badge unlocked: a bright little sparkle run. */
  unlock() {
    const c = audio();
    if (!c) return;
    [1319, 1568, 2093, 2637].forEach((f, i) => {
      tone(c, { f0: f, dur: 0.35, gain: 0.06, attack: 0.01, t: i * 0.07 });
      tone(c, { type: 'triangle', f0: f / 2, dur: 0.3, gain: 0.025, t: i * 0.07 });
    });
  },
  /** Turn change: a soft two-note chime, quiet enough to sit under the caller. */
  turn() {
    const c = audio();
    if (!c) return;
    tone(c, { f0: 784, dur: 0.42, gain: 0.045, attack: 0.018 });
    tone(c, { f0: 1568, dur: 0.3, gain: 0.012, attack: 0.018 });
    tone(c, { f0: 1047, dur: 0.6, gain: 0.04, attack: 0.02, t: 0.11 });
    tone(c, { f0: 2093, dur: 0.4, gain: 0.01, attack: 0.02, t: 0.11 });
  },
  whoosh() {
    const c = audio();
    if (!c) return;
    noise(c, { dur: 0.25, gain: 0.08, freq: 900, q: 0.6, swell: true });
  },
  launch() {
    const c = audio();
    if (!c) return;
    noise(c, { dur: 0.5, gain: 0.05, freq: 2600, q: 0.8, swell: true });
    tone(c, { type: 'sine', f0: 500, f1: 1400, dur: 0.45, gain: 0.025 });
  },
  boom() {
    const c = audio();
    if (!c) return;
    noise(c, { dur: 0.9, gain: 0.32, type: 'lowpass', freq: 380, q: 0.4 });
    tone(c, { type: 'sine', f0: 90, f1: 38, dur: 0.6, gain: 0.3 });
    // crackle
    for (let i = 0; i < 6; i++) noise(c, { t: 0.15 + Math.random() * 0.6, dur: 0.03, gain: 0.08, freq: 3000 + Math.random() * 2000, q: 2 });
  },
  /** A stadium roar: layered, swelling crowd noise with a few whistles and whoops. */
  crowd(level = 1) {
    const c = audio();
    if (!c) return;
    const dur = 1.6 + level * 1.6;
    noise(c, { dur, gain: 0.16 * level, freq: 900, q: 0.5, swell: true });
    noise(c, { dur: dur * 0.9, gain: 0.1 * level, freq: 2200, q: 0.9, swell: true, t: 0.08 });
    noise(c, { dur: dur * 0.8, gain: 0.08 * level, type: 'lowpass', freq: 400, q: 0.3, swell: true, t: 0.04 });
    const whoops = Math.round(3 + level * 5);
    for (let i = 0; i < whoops; i++) {
      const f0 = 500 + Math.random() * 500;
      tone(c, { type: 'sine', f0, f1: f0 * (1.3 + Math.random() * 0.6), dur: 0.35 + Math.random() * 0.4, gain: 0.018 * level, t: 0.15 + Math.random() * dur * 0.6, attack: 0.05 });
    }
  },
  /** The "Olé!" played on any hit on 1 (same clip as Darts Arena). */
  ole() {
    const c = audio();
    if (!c) return;
    loadClip('ole').then((buf) => {
      if (buf) playBuffer(c, buf, 1);
      else playElement('ole');
    });
  },
};

/* ── Recorded clips ── */
// Ogg/Opus first (the original file); MP3 for browsers that can't decode it.
const CLIPS = { ole: ['sounds/ole.ogg', 'sounds/ole.mp3'] };
const clipCache = new Map();

export function loadClip(name) {
  if (clipCache.has(name)) return clipCache.get(name);
  const job = (async () => {
    const c = audio();
    if (!c) return null;
    for (const url of CLIPS[name] ?? []) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.arrayBuffer();
        return await new Promise((ok, fail) => c.decodeAudioData(data, ok, fail));
      } catch {
        /* try the next format */
      }
    }
    return null;
  })();
  clipCache.set(name, job);
  return job;
}

function playBuffer(c, buf, gain) {
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(g).connect(master);
  src.start();
}

function playElement(name) {
  try {
    const a = new Audio();
    const [ogg, mp3] = CLIPS[name];
    a.src = a.canPlayType('audio/ogg; codecs=opus') ? ogg : mp3;
    a.play().catch(() => {});
  } catch {
    /* no audio */
  }
}

/* ── Caller voice ── */
let voices = [];
const loadVoices = () => {
  try {
    voices = speechSynthesis.getVoices() || [];
  } catch {
    voices = [];
  }
};
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

/**
 * Speak a line. Lines queue one after another (e.g. "60" then the next
 * player's name); pass { interrupt: true } to cut off whatever is playing.
 * Hebrew is spoken with a Hebrew voice when the device has one; otherwise the
 * line is still sent as he-IL so the system speech engine can handle it.
 */
const HEBREW_NAME = /hebrew|carmit|asaf|עברית/i;
const keepAlive = new Set();
let unlocked = false;

const normLang = (v) => (v.lang || '').toLowerCase().replace('_', '-');
const isHebrewVoice = (v) => normLang(v).startsWith('he') || normLang(v).startsWith('iw') || HEBREW_NAME.test(v.name);

/**
 * How natural a voice is likely to sound. Neural "Natural"/"Online" voices
 * (Edge, Windows), Apple's Enhanced/Premium voices and Google's voices beat
 * the basic compact system voices by a long way.
 */
function voiceScore(v, hebrew) {
  const n = `${v.name} ${v.voiceURI || ''}`.toLowerCase();
  const lang = normLang(v);
  let s = 0;
  if (/natural|neural|online/.test(n)) s += 40;
  if (/premium/.test(n)) s += 30;
  if (/enhanced|siri/.test(n)) s += 25;
  if (/google/.test(n)) s += 18;
  if (/compact|espeak|robot|novelty|whisper|bad news|bells|zarvox|trinoids|albert|jester|organ|cellos|bubbles|boing/.test(n)) s -= 60;
  if (!v.localService) s += 4; // cloud voices tend to be the neural ones
  if (hebrew) s += lang === 'he-il' || lang === 'iw-il' ? 6 : 0;
  else s += lang === 'en-gb' ? 6 : lang === 'en-ie' || lang === 'en-au' ? 4 : lang.startsWith('en-us') ? 3 : 0;
  return s;
}

/** Voices for a language, most natural first. */
export function voiceChoices(lang) {
  if (!('speechSynthesis' in window)) return [];
  if (!voices.length) loadVoices();
  const hebrew = lang === 'he';
  return voices
    .filter((v) => (hebrew ? isHebrewVoice(v) : normLang(v).startsWith('en')))
    .sort((a, b) => voiceScore(b, hebrew) - voiceScore(a, hebrew));
}

function pickVoice(hebrew) {
  const list = voiceChoices(hebrew ? 'he' : 'en');
  if (settings.voiceName) {
    const chosen = list.find((v) => v.name === settings.voiceName);
    if (chosen) return chosen;
  }
  return list[0] ?? null;
}

/**
 * Phones (iOS Safari especially) only allow speech that starts inside a tap.
 * Speaking a silent line on the first tap unlocks it for the rest of the visit.
 */
export function unlockSpeech() {
  if (unlocked || !('speechSynthesis' in window)) return;
  unlocked = true;
  try {
    loadVoices();
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    keepAlive.add(u);
    u.onend = u.onerror = () => keepAlive.delete(u);
    speechSynthesis.speak(u);
  } catch {
    /* speech not available */
  }
}

/** What the caller can do on this device, for the settings screen. */
export function voiceStatus(lang) {
  if (!('speechSynthesis' in window)) return { supported: false, voice: null };
  const v = pickVoice(lang === 'he');
  return { supported: true, voice: v ? v.name : null };
}

/**
 * Speak a line. Lines queue one after another (e.g. "60" then the next
 * player's name); pass { interrupt: true } to cut off whatever is playing.
 */
export function say(text, { interrupt = false, force = false, rate = 1, pitch = 1 } = {}) {
  if ((!settings.voice && !force) || !('speechSynthesis' in window)) return;
  try {
    const line = String(text);
    const hebrew = settings.lang === 'he' || /[֐-׿]/.test(line);
    const v = pickVoice(hebrew);
    const u = new SpeechSynthesisUtterance(line);
    u.lang = v?.lang?.replace('_', '-') || (hebrew ? 'he-IL' : 'en-GB');
    if (v) u.voice = v;
    u.rate = rate;
    u.pitch = pitch;
    u.volume = 1;
    // Chrome drops utterances that get garbage-collected mid-queue.
    keepAlive.add(u);
    u.onend = u.onerror = () => keepAlive.delete(u);
    if (interrupt) speechSynthesis.cancel();
    if (speechSynthesis.paused) speechSynthesis.resume();
    speechSynthesis.speak(u);
  } catch {
    /* speech not available */
  }
}

/* ── Confetti: ticker tape from the arena's confetti cannons ── */
let canvas = null;
let parts = [];
let raf = 0;
let lastT = 0;

// metallic foil and paper, as fired in real arenas
const FOIL = [
  [212, 175, 55],
  [238, 208, 110],
  [192, 192, 200],
  [232, 232, 238],
  [255, 255, 255],
];

/**
 * Strips of foil and paper blasted up from two cannons, then fluttering down:
 * each strip spins as it falls, so its face catches the light and flashes.
 */
export function confetti(amount = 160) {
  if (document.documentElement.dataset.motion === 'off') return;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'confetti';
    document.body.appendChild(canvas);
  }
  const phone = matchMedia?.('(pointer: coarse)').matches;
  const dpr = Math.min(phone ? 1.5 : 2, devicePixelRatio || 1);
  const w = (canvas.width = innerWidth * dpr);
  const h = (canvas.height = innerHeight * dpr);
  canvas.dataset.dpr = dpr;
  const n = phone ? Math.round(amount * 0.6) : amount;
  for (let i = 0; i < n; i++) {
    const base = FOIL[Math.floor(Math.random() * FOIL.length)];
    // most drift down from ceiling cannons across the whole stage; the rest are
    // blasted up from two floor cannons, fanning wide
    const ceiling = i % 5 < 3;
    const left = i % 2 === 0;
    const x = ceiling ? Math.random() * w : left ? w * 0.06 : w * 0.94;
    const y = ceiling ? -40 * dpr - Math.random() * h * 0.6 : h * 1.02;
    parts.push({
      x,
      y,
      vx: ceiling ? (Math.random() - 0.5) * 120 * dpr : (left ? 1 : -1) * (300 + Math.random() * 1700) * dpr,
      vy: ceiling ? 60 * dpr * Math.random() : -(h * (1.6 + Math.random() * 1.4)),
      w: (5 + Math.random() * 4) * dpr,
      l: (14 + Math.random() * 16) * dpr,
      a: Math.random() * Math.PI * 2,
      va: (Math.random() - 0.5) * 7,
      flip: Math.random() * Math.PI * 2,
      vflip: 5 + Math.random() * 9,
      sway: Math.random() * Math.PI * 2,
      base,
      life: 1,
    });
  }
  if (!raf) {
    lastT = performance.now();
    raf = requestAnimationFrame(loop);
  }
}

function loop(now) {
  const c = canvas.getContext('2d');
  const dpr = +canvas.dataset.dpr || 1;
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  c.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    // strong air drag: blasted up fast, then they float down slowly at ~1.5 m/s
    const drag = Math.exp(-2.6 * dt);
    p.vx *= drag;
    p.vy = (p.vy + 900 * dpr * dt) * drag; // gravity against air drag: settles at ~350px/s
    p.sway += dt * 2.2;
    p.x += (p.vx + Math.sin(p.sway) * 40 * dpr) * dt;
    p.y += p.vy * dt;
    p.a += p.va * dt;
    p.flip += p.vflip * dt;
    if (p.y > canvas.height + 40 || (p.life -= dt / 9) <= 0) {
      parts[i] = parts[parts.length - 1];
      parts.pop();
      continue;
    }
    // the face catches the light as it turns: brightness follows the flip angle
    const f = Math.cos(p.flip);
    const lit = 0.45 + 0.55 * Math.abs(f) + (Math.abs(f) > 0.93 ? 0.35 : 0);
    const [r, g, b] = p.base;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.a);
    c.scale(1, Math.max(0.08, Math.abs(f)));
    c.fillStyle = `rgb(${Math.min(255, r * lit)},${Math.min(255, g * lit)},${Math.min(255, b * lit)})`;
    c.globalAlpha = Math.min(1, p.life * 3);
    c.fillRect(-p.l / 2, -p.w / 2, p.l, p.w);
    c.restore();
  }
  if (parts.length) raf = requestAnimationFrame(loop);
  else {
    raf = 0;
    c.clearRect(0, 0, canvas.width, canvas.height);
  }
}

/* ── Big callouts over the board ── */
export function callout(host, { title, sub = '', tone = 'gold', duration = 1600 }) {
  if (!host) return;
  host.querySelectorAll('.callout').forEach((n) => n.remove());
  const n = document.createElement('div');
  n.className = `callout tone-${tone}`;
  n.innerHTML = `<div class="callout-burst"></div><strong>${title}</strong>${sub ? `<span>${sub}</span>` : ''}`;
  host.appendChild(n);
  setTimeout(() => n.classList.add('out'), duration);
  setTimeout(() => n.remove(), duration + 500);
}

export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* noop */
  }
}

/* ── Fireworks ── */
let fwCanvas = null;
let rockets = [];
let sparks = [];
let fwRaf = 0;
let fwUntil = 0;

/** Rockets launch from the bottom of the screen and burst into glittering shells. */
export function fireworks(duration = 4200, colors) {
  if (document.documentElement.dataset.motion === 'off') return;
  if (!fwCanvas) {
    fwCanvas = document.createElement('canvas');
    fwCanvas.className = 'fireworks';
    document.body.appendChild(fwCanvas);
  }
  const css = getComputedStyle(document.documentElement);
  const palette = colors ?? [css.getPropertyValue('--accent'), css.getPropertyValue('--accent-2'), css.getPropertyValue('--hot'), '#ffffff', '#ffd166'].map((s) => s.trim() || '#fff');
  const dpr = Math.min(2, devicePixelRatio || 1);
  fwCanvas.width = innerWidth * dpr;
  fwCanvas.height = innerHeight * dpr;
  fwCanvas.dataset.dpr = dpr;
  fwUntil = performance.now() + duration;
  const launch = (delay) =>
    setTimeout(() => {
      const w = fwCanvas.width;
      const h = fwCanvas.height;
      rockets.push({
        x: w * (0.15 + Math.random() * 0.7),
        y: h + 10,
        vx: (Math.random() - 0.5) * 3 * dpr,
        vy: -(h * 0.0135 + Math.random() * h * 0.004),
        color: palette[Math.floor(Math.random() * palette.length)],
        fuse: 0,
      });
      sfx.launch?.();
    }, delay);
  const count = Math.max(5, Math.round(duration / 380));
  for (let i = 0; i < count; i++) launch(i * (duration / count) * 0.85 + Math.random() * 180);
  if (!fwRaf) fwRaf = requestAnimationFrame(fwLoop);
}

function burst(r) {
  const dpr = +fwCanvas.dataset.dpr || 1;
  const n = 70 + Math.floor(Math.random() * 50);
  const speed = (3.2 + Math.random() * 2.6) * dpr;
  const ring = Math.random() < 0.3;
  const second = Math.random() < 0.5 ? '#ffffff' : r.color;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.08;
    const s = ring ? speed : speed * (0.35 + Math.random() * 0.75);
    sparks.push({
      x: r.x,
      y: r.y,
      px: r.x,
      py: r.y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 1,
      decay: 0.009 + Math.random() * 0.012,
      color: i % 4 === 0 ? second : r.color,
      glitter: Math.random() < 0.35,
    });
  }
  sfx.boom?.();
}

function fwLoop() {
  const c = fwCanvas.getContext('2d');
  const dpr = +fwCanvas.dataset.dpr || 1;
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = 'rgba(0,0,0,0.22)';
  c.fillRect(0, 0, fwCanvas.width, fwCanvas.height);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';

  rockets = rockets.filter((r) => {
    const px = r.x;
    const py = r.y;
    r.x += r.vx;
    r.y += r.vy;
    r.vy *= 0.985;
    r.vy += 0.06 * dpr;
    c.strokeStyle = '#ffe9c4';
    c.lineWidth = 2.2 * dpr;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(r.x, r.y);
    c.stroke();
    if (r.vy > -1.2 * dpr) {
      burst(r);
      return false;
    }
    return true;
  });

  sparks = sparks.filter((p) => {
    p.px = p.x;
    p.py = p.y;
    p.vx *= 0.975;
    p.vy = p.vy * 0.975 + 0.045 * dpr;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) return false;
    const flick = p.glitter ? (Math.random() < 0.5 ? 1 : 0.25) : 1;
    c.globalAlpha = Math.max(0, p.life) * flick;
    c.strokeStyle = p.color;
    c.lineWidth = (1.4 + p.life * 1.6) * dpr;
    c.beginPath();
    c.moveTo(p.px, p.py);
    c.lineTo(p.x, p.y);
    c.stroke();
    return true;
  });
  c.globalAlpha = 1;

  if (rockets.length || sparks.length || performance.now() < fwUntil) fwRaf = requestAnimationFrame(fwLoop);
  else {
    fwRaf = 0;
    c.clearRect(0, 0, fwCanvas.width, fwCanvas.height);
  }
}

/* ── Winner banner ── */
export function winnerBanner({ name, label, color = 'var(--accent)', avatar = '🏆', duration = 3200 }) {
  document.querySelectorAll('.winner-banner').forEach((n) => n.remove());
  const n = document.createElement('div');
  n.className = 'winner-banner';
  n.style.setProperty('--pc', color);
  const safe = String(name).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  n.innerHTML = `<div class="wb-inner"><span class="wb-avatar">${avatar}</span><small>${label}</small><strong>${safe}</strong><i class="wb-shine"></i></div>`;
  document.body.appendChild(n);
  setTimeout(() => n.classList.add('out'), duration);
  setTimeout(() => n.remove(), duration + 600);
}

/* ── Stage pyro: flame jets and smoke along the bottom of the screen ── */
let pyroCanvas = null;
let pyroRaf = 0;
let pyroSprites = null;

/** Soft round sprites drawn once (hot core, flame, smoke): per particle we only copy an image. */
function makePyroSprites() {
  const sprite = (stops) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    stops.forEach(([at, col]) => g.addColorStop(at, col));
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return c;
  };
  return {
    hot: sprite([[0, 'rgba(255,250,225,1)'], [0.35, 'rgba(255,200,90,.85)'], [0.7, 'rgba(255,110,20,.35)'], [1, 'rgba(200,30,0,0)']]),
    warm: sprite([[0, 'rgba(255,170,60,.9)'], [0.5, 'rgba(240,90,15,.45)'], [1, 'rgba(160,20,0,0)']]),
    smoke: sprite([[0, 'rgba(110,110,118,.55)'], [1, 'rgba(110,110,118,0)']]),
  };
}

/**
 * Flame jets fire up from the stage edge in bursts, then smoke drifts up and clears.
 * Light on phones: a low-resolution canvas (stretched by CSS; flames are soft anyway),
 * pre-drawn sprites, a capped particle count and fewer flames on touch devices.
 */
export function pyro(duration = 3600) {
  if (document.documentElement.dataset.motion === 'off') return;
  if (!pyroCanvas) {
    pyroCanvas = document.createElement('canvas');
    pyroCanvas.className = 'pyro';
    document.body.appendChild(pyroCanvas);
  }
  pyroSprites ??= makePyroSprites();
  const phone = matchMedia?.('(pointer: coarse)').matches;
  const q = phone ? 0.45 : 0.7; // canvas pixels per CSS pixel
  const W = (pyroCanvas.width = Math.round(innerWidth * q));
  const H = (pyroCanvas.height = Math.round(innerHeight * q));
  const c = pyroCanvas.getContext('2d');
  const jets = [0.08, 0.3, 0.7, 0.92].map((x, i) => ({ x: x * W, delay: (i % 2) * 380 }));
  const RATE = phone ? 160 : 380; // flames per second per jet
  const MAX = phone ? 420 : 1100;
  const flames = [];
  const smoke = [];
  const t0 = performance.now();
  let last = t0;
  const bursts = [0, 1300, 2300];
  sfx.pyro?.();
  setTimeout(() => sfx.pyro?.(), 1300);
  cancelAnimationFrame(pyroRaf);
  const S = pyroSprites;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const el = now - t0;
    for (const j of jets) {
      const on = bursts.some((b) => el - j.delay > b && el - j.delay < b + 650);
      if (!on) continue;
      // emitted at a steady rate, spread along this frame's path: a continuous jet at any frame rate
      const count = Math.min(Math.round(RATE * dt) + 1, MAX - flames.length);
      for (let i = 0; i < count; i++) {
        const vy = -(H * (1.2 + Math.random() * 0.45));
        const ahead = Math.random() * dt;
        flames.push({ x: j.x + (Math.random() - 0.5) * 22 * q, y: H + 4 + vy * ahead, vx: (Math.random() - 0.5) * 70 * q, vy, life: 1 - ahead * 1.7, size: (18 + Math.random() * 22) * q });
      }
      if (smoke.length < 40 && Math.random() < 0.35) smoke.push({ x: j.x + (Math.random() - 0.5) * 80 * q, y: H * (0.55 + Math.random() * 0.25), vx: (Math.random() - 0.5) * 30 * q, vy: -(30 + Math.random() * 40) * q, life: 1, size: (70 + Math.random() * 90) * q });
    }
    c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += 40 * q * dt;
      p.life -= dt / 3.2;
      if (p.life <= 0) {
        smoke[i] = smoke[smoke.length - 1];
        smoke.pop();
        continue;
      }
      c.globalAlpha = 0.4 * p.life;
      c.drawImage(S.smoke, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
    }
    c.globalCompositeOperation = 'lighter';
    for (let i = flames.length - 1; i >= 0; i--) {
      const p = flames[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy *= Math.exp(-2.3 * dt);
      p.vx *= Math.exp(-1.5 * dt);
      p.life -= dt * 1.7;
      if (p.life <= 0) {
        flames[i] = flames[flames.length - 1];
        flames.pop();
        continue;
      }
      const r = p.size * (0.5 + 1.1 * p.life * (1 - p.life) + 0.5 * p.life);
      c.globalAlpha = Math.min(1, p.life * 1.1);
      c.drawImage(p.life > 0.6 ? S.hot : S.warm, p.x - r, p.y - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
    if (el < duration || flames.length || smoke.length) pyroRaf = requestAnimationFrame(frame);
    else c.clearRect(0, 0, W, H);
  };
  pyroRaf = requestAnimationFrame(frame);
}
