// BULLSEYE — real-time 3D dartboard (three.js / WebGL).
// Physically based board with sisal fibre, chrome spider and numbers, a pro
// surround with an LED ring, spotlit wall with light beams, 3D darts with
// shadows and filmic tone mapping. Tuned for a steady 60fps: no post-processing,
// shadows re-rendered only while darts move, adaptive resolution. Same API as the SVG Board.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SECTORS, R, scoreAt } from './engine.js';
import { BOARD_SKINS } from './board.js';
import { loadHand, poseHand, GRIP } from './hand.js';
import { BARRELS, SHAFTS, drawFlight, dartStyle, flightSrc, flightImage, FLIGHT_SHAPES } from './dartstyle.js';
import { buildThrower } from './thrower.js';

const U = 0.01; // world units per millimetre
const BOARD_R = 2.26; // sisal face radius (226mm)
const HOST_HALF = 2.3; // the square host maps to ±HOST_HALF at the board plane (tight on the numbers ring)
const OVERSCAN = 1.4; // the canvas is this much larger than the host square
const DEG = Math.PI / 180;

const SCENES = {
  championship: { wall: 'panels', a: '#222c42', b: '#0c111c', led: '#ffcf86', led2: '#ffcf86', ledI: 2.4, key: '#fff0d8', fill: '#7a9cff', amb: 0.22, bloom: 0.6, surround: '#141619', beam: 0.07, exposure: 1.05 },
  neon: { wall: 'grid', a: '#1a0d3a', b: '#06021a', led: '#ff2e88', led2: '#18d8ff', ledI: 2.4, key: '#ffe6f6', fill: '#3fe2ff', amb: 0.14, bloom: 0.8, surround: '#0c0822', beam: 0.11, exposure: 1.05 },
  tavern: { wall: 'brick', a: '#6b3520', b: '#2a140b', led: '#ffb15a', led2: '#ffb15a', ledI: 1.5, key: '#ffd09a', fill: '#ff9248', amb: 0.2, bloom: 0.5, surround: '#1c130c', beam: 0.1, exposure: 1.08 },
  daylight: { wall: 'plaster', a: '#e9edf0', b: '#cfd6db', led: '#ffffff', led2: '#ffffff', ledI: 1.1, key: '#ffffff', fill: '#e3f0ff', amb: 0.9, bloom: 0.12, surround: '#2b2f34', beam: 0, exposure: 1.0 },
  blaze: { wall: 'carbon', a: '#1a222b', b: '#080b0f', led: '#ff6a2b', led2: '#2fb3ff', ledI: 2.8, key: '#ffe8da', fill: '#4fb8ff', amb: 0.18, bloom: 0.75, surround: '#0e1217', beam: 0.08, exposure: 1.05 },
  candy: { wall: 'dots', a: '#5f2c93', b: '#2c0f4d', led: '#ff7ac8', led2: '#5ef2d0', ledI: 2.8, key: '#ffe6f7', fill: '#a68bff', amb: 0.34, bloom: 0.8, surround: '#2b1342', beam: 0.09, exposure: 1.05 },
};

export function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch {
    return false;
  }
}

const coarse = () => matchMedia?.('(pointer: coarse)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function canvasTex(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/* ───────────── photographic assets ───────────── */

// A macro photo of real bristle (sisal) and a photo of an arena crowd. Boards
// draw procedurally until they arrive, then redraw with them.
const PHOTO = { sisal: null, crowd: null };
const boards = new Set();
function loadPhoto(key, src) {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    PHOTO[key] = img;
    if (key === 'sisal') boards.forEach((b) => b.usePhotoSisal());
  };
  img.src = src;
}
loadPhoto('sisal', 'assets/real/sisal.jpg');
loadPhoto('crowd', 'assets/real/crowd.jpg');

/** The sisal photo mirrored 2×2, so tiling it never shows a seam. */
let sisalTile = null;
function mirroredSisal() {
  if (sisalTile || !PHOTO.sisal) return sisalTile;
  const img = PHOTO.sisal;
  const w = Math.min(1024, img.width);
  const c = document.createElement('canvas');
  c.width = c.height = w * 2;
  const x = c.getContext('2d');
  [[1, 1, 0, 0], [-1, 1, 2, 0], [1, -1, 0, 2], [-1, -1, 2, 2]].forEach(([sx, sy, ox, oy]) => {
    x.save();
    x.translate(ox * w, oy * w);
    x.scale(sx, sy);
    x.drawImage(img, 0, 0, w, w);
    x.restore();
  });
  sisalTile = c;
  return c;
}

/* ───────────── textures ───────────── */

function drawFace(ctx, S, skin) {
  const c = S / 2;
  const k = (S / 2) / (BOARD_R / U); // px per mm
  const arc = (r0, r1, a0, a1, fill) => {
    ctx.beginPath();
    ctx.arc(c, c, r1 * k, a0, a1);
    ctx.arc(c, c, r0 * k, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.fillStyle = skin.ring;
  ctx.fillRect(0, 0, S, S);
  SECTORS.forEach((v, i) => {
    const a0 = (-90 + i * 18 - 9) * DEG;
    const a1 = a0 + 18 * DEG;
    const even = i % 2 === 0;
    const single = even ? skin.dark : skin.light;
    const ring = even ? skin.red : skin.green;
    arc(R.outerBull, R.trebleIn, a0, a1, single);
    arc(R.trebleIn, R.trebleOut, a0, a1, ring);
    arc(R.trebleOut, R.doubleIn, a0, a1, single);
    arc(R.doubleIn, R.doubleOut, a0, a1, ring);
  });
  arc(R.bull, R.outerBull, 0, Math.PI * 2, skin.green);
  arc(0, R.bull, 0, Math.PI * 2, skin.red);

  // Sisal: the real bristle photo laid over the bed colours (overlay keeps each
  // bed's colour and adds the fibre light and shadow); procedural fibres until it loads.
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, BOARD_R / U * k, 0, Math.PI * 2);
  ctx.clip();
  const tile = mirroredSisal();
  if (tile) {
    // one mirrored tile spans about 120mm of board, so a fibre cluster is ~1.5mm as on a real board
    const span = 120 * k;
    const pat = ctx.createPattern(tile, 'repeat');
    const m = new DOMMatrix().scale(span / tile.width, span / tile.width);
    pat.setTransform(m);
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, S, S);
    // a second pass in multiply deepens the gaps between fibre bundles
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  const n = tile ? 0 : S > 1500 ? 52000 : 26000;
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(Math.random()) * (S / 2);
    const a = Math.random() * Math.PI * 2;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    const len = 2 + Math.random() * 5 * (S / 2048);
    const da = a + (Math.random() - 0.5) * 0.9;
    ctx.strokeStyle = Math.random() < 0.5 ? `rgba(0,0,0,${0.05 + Math.random() * 0.12})` : `rgba(255,255,255,${0.015 + Math.random() * 0.035})`;
    ctx.lineWidth = 0.6 + Math.random() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(da) * len, y + Math.sin(da) * len);
    ctx.stroke();
  }
  // Wire contact shadows (ambient occlusion under the spider)
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.lineWidth = 3 * (S / 2048);
  [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].forEach((r) => {
    ctx.beginPath();
    ctx.arc(c + 1.5, c + 2, r * k, 0, Math.PI * 2);
    ctx.stroke();
  });
  for (let i = 0; i < 20; i++) {
    const a = (-90 + i * 18 - 9) * DEG;
    ctx.beginPath();
    ctx.moveTo(c + 1.5 + Math.cos(a) * R.outerBull * k, c + 2 + Math.sin(a) * R.outerBull * k);
    ctx.lineTo(c + 1.5 + Math.cos(a) * R.doubleOut * k, c + 2 + Math.sin(a) * R.doubleOut * k);
    ctx.stroke();
  }
  wearFace(ctx, c, k, S);
  ctx.restore();
}

/*
 * A well-played board: where people aim most, the sisal gets fluffed up (lighter, with
 * loose fibre ends) and the paint fades. [sector index, radius mm, strength, size mm]
 */
const WEAR = [
  [0, 102, 1, 20], // treble 20
  [0, 132, 0.55, 26], // big single 20
  [0, 62, 0.4, 24],
  [-1, 0, 0.7, 24], // bull
  [11, 102, 0.55, 16], // treble 19
  [19, 102, 0.35, 14], // treble 5
  [1, 102, 0.35, 14], // treble 1
  [0, 162, 0.45, 14], // double 20
  [13, 162, 0.4, 13], // double 16
  [8, 162, 0.3, 12], // double 2... and the usual finishing doubles
  [5, 162, 0.3, 12], // double 6
  [15, 162, 0.25, 12], // double 8
];
function wearFace(ctx, c, k, S) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  WEAR.forEach(([i, r, str, size]) => {
    const a = (-90 + i * 18) * DEG;
    const x = c + (i < 0 ? 0 : Math.cos(a) * r * k);
    const y = c + (i < 0 ? 0 : Math.sin(a) * r * k);
    const R0 = size * k;
    // faded paint: pull the colour toward grey
    ctx.globalCompositeOperation = 'saturation';
    let g = ctx.createRadialGradient(x, y, 0, x, y, R0);
    g.addColorStop(0, `rgba(128,128,128,${0.55 * str})`);
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R0, y - R0, R0 * 2, R0 * 2);
    // fluffed sisal: a little lighter
    ctx.globalCompositeOperation = 'screen';
    g = ctx.createRadialGradient(x, y, 0, x, y, R0);
    g.addColorStop(0, `rgba(214,200,170,${0.26 * str})`);
    g.addColorStop(1, 'rgba(214,200,170,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R0, y - R0, R0 * 2, R0 * 2);
    // loose fibre ends
    ctx.globalCompositeOperation = 'source-over';
    const n = Math.round(260 * str * (S / 2048));
    for (let j = 0; j < n; j++) {
      const d = Math.sqrt(rnd()) * R0 * 0.9;
      const t = rnd() * Math.PI * 2;
      const px = x + Math.cos(t) * d;
      const py = y + Math.sin(t) * d;
      const len = (0.7 + rnd() * 1.3) * k;
      const da = rnd() * Math.PI * 2;
      ctx.strokeStyle = `rgba(236,224,196,${0.08 + rnd() * 0.18})`;
      ctx.lineWidth = Math.max(0.5, 0.22 * k);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + Math.cos(da + 0.6) * len * 0.6, py + Math.sin(da + 0.6) * len * 0.6, px + Math.cos(da) * len, py + Math.sin(da) * len);
      ctx.stroke();
    }
  });
  ctx.globalCompositeOperation = 'source-over';
}

function drawBump(ctx, S) {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 120;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}

function drawNumbers(ctx, S) {
  const c = S / 2;
  const k = (S / 2) / (BOARD_R / U);
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(24 * k)}px "Rubik", "Arial", "Helvetica Neue", sans-serif`;
  SECTORS.forEach((v, i) => {
    const a = (-90 + i * 18) * DEG;
    const r = 197 * k;
    ctx.save();
    ctx.translate(c + Math.cos(a) * r, c + Math.sin(a) * r);
    ctx.fillText(String(v), 0, 0);
    ctx.restore();
  });
  // Outer numbers wire ring
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2.2 * k;
  ctx.beginPath();
  ctx.arc(c, c, 219 * k, 0, Math.PI * 2);
  ctx.stroke();
}

function noise(ctx, w, h, amt, alpha = 1) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
    d[i + 3] = d[i + 3] * alpha;
  }
  ctx.putImageData(img, 0, 0);
}

function drawWall(ctx, S, sc) {
  const { a, b } = sc;
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, S, S);
  switch (sc.wall) {
    case 'panels': {
      const w = S / 8;
      for (let i = 0; i < 8; i++) {
        const g = ctx.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        g.addColorStop(0, b);
        g.addColorStop(0.15, a);
        g.addColorStop(0.85, a);
        g.addColorStop(1, b);
        ctx.fillStyle = g;
        ctx.fillRect(i * w + 3, 0, w - 6, S);
      }
      noise(ctx, S, S, 18);
      break;
    }
    case 'grid': {
      ctx.fillStyle = b;
      ctx.fillRect(0, 0, S, S);
      noise(ctx, S, S, 10);
      ctx.strokeStyle = a;
      ctx.lineWidth = 3;
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(i * (S / 8), 0);
        ctx.lineTo(i * (S / 8), S);
        ctx.moveTo(0, i * (S / 8));
        ctx.lineTo(S, i * (S / 8));
        ctx.stroke();
      }
      break;
    }
    case 'brick': {
      const bh = S / 16;
      const bw = S / 4;
      for (let row = 0; row < 16; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < 5; col++) {
          const shade = Math.random() * 0.35;
          ctx.fillStyle = a;
          ctx.globalAlpha = 1 - shade;
          ctx.fillRect(col * bw + off + 4, row * bh + 4, bw - 8, bh - 8);
        }
      }
      ctx.globalAlpha = 1;
      noise(ctx, S, S, 40);
      break;
    }
    case 'plaster': {
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, S, S);
      noise(ctx, S, S, 14);
      break;
    }
    case 'carbon': {
      const t = S / 32;
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
          const g = (x + y) % 2 ? ctx.createLinearGradient(x * t, 0, x * t + t, 0) : ctx.createLinearGradient(0, y * t, 0, y * t + t);
          g.addColorStop(0, b);
          g.addColorStop(0.5, a);
          g.addColorStop(1, b);
          ctx.fillStyle = g;
          ctx.fillRect(x * t, y * t, t, t);
        }
      break;
    }
    case 'dots': {
      ctx.fillStyle = b;
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = a;
      const step = S / 10;
      for (let y = 0; y < 11; y++)
        for (let x = 0; x < 11; x++) {
          ctx.beginPath();
          ctx.arc(x * step + (y % 2 ? step / 2 : 0), y * step, step * 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
      noise(ctx, S, S, 10);
      break;
    }
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const c = (v) => clamp(v + amt, 0, 255);
  return `#${((1 << 24) | (c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).slice(1)}`;
}

/* ───────────── geometry helpers ───────────── */

/** Bed under a dart, as a RingGeometry in world space (y up). */
function bedGeometry(dart) {
  if (!dart || !dart.value) return null;
  if (dart.value === 25) {
    return dart.mult === 2 ? new THREE.CircleGeometry(R.bull * U, 48) : new THREE.RingGeometry(R.bull * U, R.outerBull * U, 64);
  }
  const idx = SECTORS.indexOf(dart.value);
  const start = (90 - idx * 18 - 9) * DEG;
  const len = 18 * DEG;
  let r0;
  let r1;
  if (dart.mult === 3) [r0, r1] = [R.trebleIn, R.trebleOut];
  else if (dart.mult === 2) [r0, r1] = [R.doubleIn, R.doubleOut];
  else {
    const r = dart.x != null ? Math.hypot(dart.x, dart.y) : 130;
    [r0, r1] = r > R.trebleOut ? [R.trebleOut, R.doubleIn] : [R.outerBull, R.trebleIn];
  }
  return new THREE.RingGeometry(r0 * U, r1 * U, 24, 1, start, len);
}

function sectorGeometry(value) {
  if (value === 25) return new THREE.CircleGeometry(R.outerBull * U * 1.08, 48);
  const idx = SECTORS.indexOf(value);
  return new THREE.RingGeometry(R.outerBull * U, R.doubleOut * U, 24, 1, (90 - idx * 18 - 9) * DEG, 18 * DEG);
}

/* ───────────── the dart model ───────────── */

// Geometry and materials are built once and shared by every dart, so a throw
// allocates almost nothing and never triggers a shader compile mid-game.
let SHARED = null;
const shaftCache = new Map();
const flightCache = new Map();

/** Fine machining for metal parts: circumferential lathe marks crossed by a diamond knurl. */
function knurlTexture() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    // lathe marks running round the barrel (v runs along the dart)
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + Math.random() * 0.06})`;
      ctx.fillRect(0, y, w, 1);
    }
    // diamond knurl
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1.4;
    for (let x = -h; x < w + h; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.moveTo(x + h, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, { srgb: false, repeat: true });
}

/** Printed polyester: faint grain and a slightly darker printed edge. */
function finishFlight(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.lineWidth = Math.max(2, w * 0.035);
  ctx.strokeRect(0, 0, w, h);
}

function shared() {
  if (SHARED) return SHARED;
  const point = new THREE.LatheGeometry(
    [new THREE.Vector2(0, 0), new THREE.Vector2(0.0035, 0.012), new THREE.Vector2(0.0085, 0.05), new THREE.Vector2(0.0105, 0.16), new THREE.Vector2(0.0112, 0.3)],
    18,
  );
  // tungsten barrel: a tapered nose, machined rings with sharp shoulders, and a stepped back end
  const prof = [new THREE.Vector2(0.0112, 0.3), new THREE.Vector2(0.022, 0.318), new THREE.Vector2(0.03, 0.345)];
  for (let y = 0.36; y < 0.74; y += 0.024) {
    prof.push(new THREE.Vector2(0.0345, y), new THREE.Vector2(0.0345, y + 0.014), new THREE.Vector2(0.0305, y + 0.017), new THREE.Vector2(0.0305, y + 0.021));
  }
  prof.push(new THREE.Vector2(0.033, 0.75), new THREE.Vector2(0.033, 0.78), new THREE.Vector2(0.024, 0.805), new THREE.Vector2(0.0145, 0.815), new THREE.Vector2(0.0145, 0.83));
  const barrel = new THREE.LatheGeometry(prof, 36);
  const shaft = new THREE.CylinderGeometry(0.0118, 0.0128, 0.42, 20);
  shaft.translate(0, 1.04, 0);
  // threaded collar where the shaft screws into the barrel
  const collar = new THREE.CylinderGeometry(0.0155, 0.0155, 0.03, 20);
  collar.translate(0, 0.845, 0);
  const knurl = knurlTexture();
  knurl.repeat.set(3, 10);
  const shape = new THREE.Shape();
  shape.moveTo(0.012, 1.1);
  shape.lineTo(0.17, 1.34);
  shape.quadraticCurveTo(0.19, 1.4, 0.17, 1.5);
  shape.lineTo(0.012, 1.5);
  shape.closePath();
  const flight = new THREE.ShapeGeometry(shape);
  const pos = flight.attributes.position;
  const uv = flight.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.19, (pos.getY(i) - 1.1) / 0.4);
  SHARED = {
    point,
    barrel,
    shaft,
    collar,
    flight,
    knurl,
    steel: new THREE.MeshStandardMaterial({ color: '#d9dee3', metalness: 1, roughness: 0.22, bumpMap: knurl, bumpScale: 0.15 }),
    tungsten: new THREE.MeshStandardMaterial({ color: '#8a929b', metalness: 1, roughness: 0.36, bumpMap: knurl, bumpScale: 0.6 }),
    collarMat: new THREE.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.9, roughness: 0.3 }),
  };
  return SHARED;
}

const barrelCache = new Map();

/** A dart in the player's colour; style = { flight, barrel, color } from the customiser. */
/** Flight geometry for a shape, with UVs across (u) and along (v) the flight, from y = 0 to 0.4. */
const flightGeoCache = new Map();
function flightGeo(shape) {
  if (flightGeoCache.has(shape)) return flightGeoCache.get(shape);
  const W = 0.19;
  const L = 0.4;
  const sh = new THREE.Shape();
  (FLIGHT_SHAPES[shape] ?? FLIGHT_SHAPES.standard).forEach((p, i) => {
    if (p[0] === 'q') sh.quadraticCurveTo(p[1] * W, p[2] * L, p[3] * W, p[4] * L);
    else if (i) sh.lineTo(p[0] * W, p[1] * L);
    else sh.moveTo(p[0] * W, p[1] * L);
  });
  sh.closePath();
  const g = new THREE.ShapeGeometry(sh, 16);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W, pos.getY(i) / L);
  flightGeoCache.set(shape, g);
  return g;
}

/** A shaft of a given length, starting where the barrel ends (0.83). */
const shaftGeoCache = new Map();
function shaftGeo(len) {
  if (!shaftGeoCache.has(len)) {
    const g = new THREE.CylinderGeometry(0.0118, 0.0128, len, 20);
    g.translate(0, 0.83 + len / 2, 0);
    shaftGeoCache.set(len, g);
  }
  return shaftGeoCache.get(len);
}

let carbonTex = null;
function shaftMaterial(mat, color) {
  const key = `${mat}|${color}`;
  if (shaftCache.has(key)) return shaftCache.get(key);
  let m;
  if (mat === 'carbon') {
    carbonTex ??= canvasTex(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#0d0e10';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = (x + y) % 16 ? '#2a2c31' : '#18191c';
        ctx.fillRect(x, y, 8, 4);
        ctx.fillStyle = (x + y) % 16 ? '#18191c' : '#2a2c31';
        ctx.fillRect(x, y + 4, 8, 4);
      }
    }, { repeat: true });
    carbonTex.repeat.set(2, 14);
    m = new THREE.MeshPhysicalMaterial({ map: carbonTex, metalness: 0.2, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  } else if (mat === 'nylon') m = new THREE.MeshStandardMaterial({ color, metalness: 0, roughness: 0.55 });
  // anodised aluminium with a clear coat
  else m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.85, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 });
  shaftCache.set(key, m);
  return m;
}

/* The dart's metal parts modelled in Blender (tools/blender/dart.py); darts built before the file arrives use the simpler ones. */
const DART_PARTS = {};
new GLTFLoader()
  .loadAsync('assets/models/dart.glb')
  .then((g) => g.scene.traverse((o) => o.isMesh && (DART_PARTS[o.name] = o.geometry)))
  .catch(() => {});

/** A dart in the player's colour; style from the customiser (see dartStyle). */
function buildDart(color, style) {
  const st = dartStyle(style ?? {});
  const S = shared();
  const fc = st.color || color;
  const src = flightSrc(st);
  const fkey = `${fc}|${st.flight}|${src ? src.length + src.slice(-40) : ''}`;
  const bk = st.barrel;
  if (!barrelCache.has(bk)) {
    const b = BARRELS[bk];
    barrelCache.set(bk, bk === 'silver' ? S.tungsten : new THREE.MeshStandardMaterial({ color: b.color, metalness: b.metalness, roughness: b.roughness + 0.04, bumpMap: S.knurl, bumpScale: 0.6 }));
  }
  if (!flightCache.has(fkey)) {
    let paint = null;
    const tex = canvasTex(256, 512, (ctx, w, h) => {
      paint = () => {
        drawFlight(ctx, w, h, fc, st.flight, src ? flightImage(src) : null);
        finishFlight(ctx, w, h);
      };
      paint();
    });
    // a picture arrives later: paint it in when it does
    if (src) flightImage(src, () => {
      paint();
      tex.needsUpdate = true;
    });
    flightCache.set(
      fkey,
      // printed polyester flight with a glossy laminate
      new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.55, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.18, side: THREE.DoubleSide }),
    );
  }
  const len = SHAFTS[st.shaft];
  const g = new THREE.Group();
  g.add(new THREE.Mesh(DART_PARTS.point ?? S.point, S.steel));
  g.add(new THREE.Mesh(DART_PARTS[`barrel_${st.barrelShape}`] ?? S.barrel, barrelCache.get(bk)));
  g.add(new THREE.Mesh(shaftGeo(len), shaftMaterial(st.shaftMat, st.shaftColor || shade(fc, -70))));
  g.add(new THREE.Mesh(DART_PARTS.collar ?? S.collar, S.collarMat));
  const flights = new THREE.Group();
  // the flights sit on the back of the shaft
  flights.position.y = 0.83 + len - 0.15;
  const geo = flightGeo(st.shape);
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(geo, flightCache.get(fkey));
    m.rotation.y = k * (Math.PI / 2) + Math.PI / 4;
    flights.add(m);
  }
  g.add(flights);
  g.userData.flights = flights;
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

/*
 * The board hardware modelled in Blender (tools/blender/board.py): the round-wire spider,
 * raised metal numbers and the surround. The board draws its own simpler versions first
 * and swaps these in when the file has loaded.
 */
let boardModel = null;
function loadBoardModel() {
  boardModel ??= new GLTFLoader().loadAsync('assets/models/board.glb').catch(() => null);
  return boardModel;
}

const wallTex = new Map();
function venueWallTexture(venue) {
  if (!wallTex.has(venue))
    wallTex.set(
      venue,
      new THREE.TextureLoader()
        .loadAsync(`assets/env/wall-${venue}.jpg`)
        .then((t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          const n = venue === 'pub' ? 3.4 : 2;
          t.repeat.set(n, n);
          t.anisotropy = 8;
          return t;
        })
        .catch(() => null),
    );
  return wallTex.get(venue);
}

let stageModel = null;
function loadStageModel() {
  stageModel ??= new GLTFLoader().loadAsync('assets/models/stage.glb').catch(() => null);
  return stageModel;
}

/* The venue panoramas (made with AI), shared by every board. */
const venueTex = new Map();
function venueTexture(venue) {
  if (!venueTex.has(venue))
    venueTex.set(
      venue,
      new THREE.TextureLoader()
        .loadAsync(`assets/env/${venue}.jpg`)
        .then((t) => {
          t.mapping = THREE.EquirectangularReflectionMapping;
          t.colorSpace = THREE.SRGBColorSpace;
          return t;
        })
        .catch(() => null),
    );
  return venueTex.get(venue);
}

/* ───────────── Board3D ───────────── */

export class Board3D {
  constructor(host, opts = {}) {
    boards.add(this);
    this.host = host;
    this.opts = { interactive: true, skin: 'championship', cinematic: false, ...opts };
    this.darts = [];
    this.anims = [];
    this.disposables = [];
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.shake = 0;
    this.clock = new THREE.Clock();
    this.visible = true;
    this.is3D = true;
    host.classList.add('board3d');

    this.overlay = document.createElement('div');
    this.overlay.className = 'b3d-overlay';
    host.appendChild(this.overlay);

    this.initRenderer();
    this.buildScene();
    this.setSkin(this.opts.skin);
    if (this.opts.interactive) this.bindInput();
    this.observe();
    this.setQuality(this.opts.quality ?? 'high'); // the 3D board only runs at high quality
    this.precompile();
    if (this.opts.interactive) loadHand().catch(() => {});
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    document.fonts?.ready?.then(() => !this.dead && this.paintNumbers());
  }

  initRenderer() {
    const mobile = coarse();
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.maxPR = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75);
    this.pr = this.maxPR;
    r.setPixelRatio(this.pr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; // re-rendered only while something moves
    r.shadowMap.needsUpdate = true;
    r.setClearColor(0x000000, 0);
    this.renderer = r;
    this.canvas = r.domElement;
    this.canvas.className = 'b3d-canvas';
    this.host.prepend(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

    const pmrem = new THREE.PMREMGenerator(r);
    this.envTex = pmrem.fromScene(new RoomEnvironment(r), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();
    this.setVenue(this.opts.venue ?? 'arena');

    this.mobile = mobile;
    this.frameTimes = [];
    this.lastScale = 0;
  }

  buildScene() {
    const s = this.scene;
    const faceSize = this.mobile ? 1536 : 2048;

    // Wall
    this.wallMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, envMapIntensity: 0.12 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), this.wallMat);
    wall.position.z = -0.75;
    wall.receiveShadow = true;
    s.add(wall);
    this.wall = wall;

    // Board body (metal band) and sisal face
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(BOARD_R + 0.015, BOARD_R + 0.015, 0.38, 128, 1, true),
      new THREE.MeshStandardMaterial({ color: '#16181b', metalness: 0.7, roughness: 0.4, envMapIntensity: 0.5 }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.z = -0.19;
    band.castShadow = true;
    s.add(band);

    this.faceTex = canvasTex(faceSize, faceSize, () => {});
    queueMicrotask(() => PHOTO.sisal && this.usePhotoSisal());
    this.bumpTex = canvasTex(1024, 1024, (ctx, w) => drawBump(ctx, w), { srgb: false, repeat: true });
    this.bumpTex.repeat.set(2, 2);
    this.faceMat = new THREE.MeshStandardMaterial({
      map: this.faceTex,
      bumpMap: this.bumpTex,
      bumpScale: 1.4,
      roughness: 0.93,
      metalness: 0,
      envMapIntensity: 0.08,
    });
    const face = new THREE.Mesh(new THREE.CircleGeometry(BOARD_R, 160), this.faceMat);
    face.receiveShadow = true;
    s.add(face);

    // Chrome numbers + outer wire, as a metal decal
    this.numTex = canvasTex(faceSize, faceSize, () => {}, { srgb: false });
    this.numMat = new THREE.MeshStandardMaterial({ color: '#e9e9e9', metalness: 1, roughness: 0.22, alphaMap: this.numTex, transparent: true, depthWrite: false });
    const nums = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_R * 2, BOARD_R * 2), this.numMat);
    nums.position.z = 0.006;
    s.add(nums);
    this.paintNumbers();

    // Spider (raised round wires)
    this.wireMat = new THREE.MeshStandardMaterial({ color: '#f2f2f2', metalness: 1, roughness: 0.32, envMapIntensity: 0.45 });
    const spider = new THREE.Group();
    [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].forEach((r) => {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r * U, 0.0062, 8, Math.max(48, Math.round(r * 1.2))), this.wireMat);
      t.position.z = 0.004;
      t.castShadow = true;
      spider.add(t);
    });
    const len = (R.doubleOut + 6 - R.outerBull) * U;
    const wireGeo = new THREE.CylinderGeometry(0.0052, 0.0052, len, 6);
    for (let i = 0; i < 20; i++) {
      const a = (90 - i * 18 - 9) * DEG;
      const m = new THREE.Mesh(wireGeo, this.wireMat);
      const mid = (R.outerBull * U + len / 2);
      m.position.set(Math.cos(a) * mid, Math.sin(a) * mid, 0.004);
      m.rotation.z = a - Math.PI / 2;
      m.castShadow = true;
      spider.add(m);
    }
    s.add(spider);

    // Pro surround + LED ring
    const prof = [
      [BOARD_R + 0.02, -0.5], [BOARD_R + 0.02, 0.04], [BOARD_R + 0.08, 0.12], [3.0, 0.12], [3.1, 0.06], [3.12, -0.5],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    this.surroundMat = new THREE.MeshStandardMaterial({ color: '#141619', roughness: 0.5, metalness: 0.1, envMapIntensity: 0.35, side: THREE.DoubleSide });
    const surround = new THREE.Mesh(new THREE.LatheGeometry(prof, 160), this.surroundMat);
    surround.rotation.x = Math.PI / 2;
    surround.receiveShadow = true;
    surround.castShadow = true;
    s.add(surround);

    // the Blender model, when it arrives
    loadBoardModel().then((g) => {
      if (!g || this.dead) return;
      const part = (name, mat, old, shadow = true) => {
        const src = g.scene.getObjectByName(name);
        if (!src?.geometry) return;
        const m = new THREE.Mesh(src.geometry.clone(), mat);
        m.castShadow = shadow;
        m.receiveShadow = true;
        s.add(m);
        old.visible = false;
      };
      this.numberMat = new THREE.MeshStandardMaterial({ color: '#f2f2f2', metalness: 0.85, roughness: 0.3, envMapIntensity: 0.4 });
      part('wires', this.wireMat, spider);
      const staples = g.scene.getObjectByName('staples');
      if (staples?.geometry) {
        this.stapleMat ??= new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 1, roughness: 0.38 });
        const st = new THREE.Mesh(staples.geometry.clone(), this.stapleMat);
        st.castShadow = true;
        s.add(st);
      }
      part('numbers', this.numberMat, nums);
      part('surround', this.surroundMat, surround, false);
    });

    this.ledTex = canvasTex(512, 4, () => {}, { repeat: true });
    this.ledMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: this.ledTex, emissiveIntensity: 2.5 });
    const led = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.032, 12, 220), this.ledMat);
    led.position.z = 0.13;
    // The LED ring and its halo are built (big moments drive their materials) but not shown.
    this.led = led;

    // Soft halo around the LED ring (replaces a full-screen bloom pass).
    const haloTex = canvasTex(512, 512, (ctx, w) => {
      const c = w / 2;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, '#000');
      g.addColorStop(0.86, '#000');
      g.addColorStop(0.9375, '#fff');
      g.addColorStop(1, '#000');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    }, { srgb: false });
    this.haloMat = new THREE.MeshBasicMaterial({ color: '#ffffff', alphaMap: haloTex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.Mesh(new THREE.RingGeometry(2.72, 3.2, 160, 1), this.haloMat);
    halo.position.z = 0.14;

    // Lights
    this.hemi = new THREE.HemisphereLight('#ffffff', '#000000', 0.25);
    s.add(this.hemi);

    this.key = new THREE.SpotLight('#ffffff', 2.0, 0, 0.42, 0.75, 0);
    this.key.position.set(4.2, 7.5, 7.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.015;
    this.key.shadow.radius = 3;
    this.key.shadow.camera.near = 4;
    this.key.shadow.camera.far = 20;
    s.add(this.key, this.key.target);

    this.rim = new THREE.SpotLight('#88aaff', 0.9, 0, 0.5, 0.8, 0);
    this.rim.position.set(-6, 6, 5);
    s.add(this.rim, this.rim.target);

    this.ledLight = new THREE.PointLight('#ffffff', 0.6, 0, 0);
    this.ledLight.position.set(0, 0, 1.6);
    s.add(this.ledLight);

    // Volumetric beams
    this.beams = [this.key, this.rim].map((light) => {
      const from = light.position.clone();
      const to = new THREE.Vector3(0, 0, -0.2);
      const h = from.distanceTo(to);
      const geo = new THREE.ConeGeometry(Math.tan(light.angle) * h * 0.85, h, 48, 1, true);
      geo.translate(0, -h / 2, 0);
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        alphaMap: canvasTex(4, 256, (ctx, w, hh) => {
          const g = ctx.createLinearGradient(0, 0, 0, hh);
          g.addColorStop(0, '#fff');
          g.addColorStop(0.55, '#555');
          g.addColorStop(1, '#000');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, hh);
        }, { srgb: false }),
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(geo, mat);
      cone.position.copy(from);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
      s.add(cone);
      return cone;
    });

    // Dust motes drifting through the light
    const N = this.mobile ? 110 : 200;
    const dp = new Float32Array(N * 3);
    this.dustVel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      dp[i * 3] = (Math.random() - 0.5) * 9;
      dp[i * 3 + 1] = (Math.random() - 0.5) * 9;
      dp[i * 3 + 2] = Math.random() * 5;
      this.dustVel[i * 3] = (Math.random() - 0.5) * 0.02;
      this.dustVel[i * 3 + 1] = -0.01 - Math.random() * 0.02;
      this.dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.01;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dot = canvasTex(64, 64, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.035, map: dot, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.add(this.dust);

    // Interaction layers
    this.hoverMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
    this.hover = new THREE.Mesh(new THREE.BufferGeometry(), this.hoverMat);
    this.hover.position.z = 0.003;
    this.hover.visible = false;
    s.add(this.hover);

    this.targetMat = new THREE.MeshBasicMaterial({ color: '#f5c46b', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
    this.targets = new THREE.Group();
    this.targets.position.z = 0.002;
    s.add(this.targets);

    this.dartGroup = new THREE.Group();
    s.add(this.dartGroup);
    this.fx = new THREE.Group();
    s.add(this.fx);

    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.ray = new THREE.Raycaster();
  }

  /** Compile every shader up front so the first dart doesn't stutter. */
  precompile() {
    const probe = buildDart('#888888');
    probe.position.set(0, 0, -5);
    this.scene.add(probe);
    try {
      this.cameraPose(0, 0);
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* compile is an optimisation only */
    }
    this.scene.remove(probe);
  }

  paintNumbers() {
    const img = this.numTex.image;
    drawNumbers(img.getContext('2d'), img.width);
    this.numTex.needsUpdate = true;
  }

  setSkin(name) {
    const skin = BOARD_SKINS[name] ?? BOARD_SKINS.championship;
    const sc = SCENES[name] ?? skin.scene ?? SCENES.championship;
    this.skinName = name;
    const fimg = this.faceTex.image;
    drawFace(fimg.getContext('2d'), fimg.width, skin);
    this.paintHoles();
    this.faceTex.needsUpdate = true;

    if (this.wallTex) this.wallTex.dispose();
    this.wallTex = canvasTex(1024, 1024, (ctx, w) => drawWall(ctx, w, sc), { repeat: true });
    this.wallTex.repeat.set(5, 5);
    this.wallMat.map = this.wallTex;
    this.wallMat.emissive = new THREE.Color(sc.wall === 'grid' ? sc.led2 : '#000000');
    this.wallMat.emissiveMap = sc.wall === 'grid' ? this.wallTex : null;
    this.wallMat.emissiveIntensity = sc.wall === 'grid' ? 0.35 : 0;
    this.wallMat.color.set('#ffffff');
    this.wallMat.needsUpdate = true;
    this.applyVenueWall(); // a pub or basement keeps its own wall whatever the theme

    const limg = this.ledTex.image;
    const lctx = limg.getContext('2d');
    const g = lctx.createLinearGradient(0, 0, limg.width, 0);
    g.addColorStop(0, sc.led);
    g.addColorStop(0.5, sc.led2);
    g.addColorStop(1, sc.led);
    lctx.fillStyle = g;
    lctx.fillRect(0, 0, limg.width, limg.height);
    this.ledTex.needsUpdate = true;
    this.ledMat.emissiveIntensity = sc.ledI * 0.5;
    this.haloMat.color.set(sc.led).lerp(new THREE.Color(sc.led2), 0.3);
    this.haloMat.opacity = Math.min(0.28, 0.08 + sc.bloom * 0.18);
    this.ledLight.color.set(sc.led);
    this.ledLight.intensity = 0; // no LED ring, so no light from it

    this.surroundMat.color.set(sc.surround).multiplyScalar(0.55);
    this.wireMat.color.set(skin.wire[0]);
    this.numMat.color.set(skin.numbers[0]);
    this.key.color.set(sc.key);
    this.rim.color.set(sc.fill);
    this.hemi.color.set(sc.fill);
    this.hemi.intensity = sc.amb * 0.8;
    this.beams.forEach((b, i) => {
      b.material.opacity = sc.beam * (i ? 0.4 : 0.6);
      b.material.color.set(i ? sc.fill : sc.key);
      b.visible = sc.beam > 0;
    });
    this.renderer.toneMappingExposure = sc.exposure * 0.9;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || sc.led;
    this.targetMat.color.set(accent);
    this.dust.material.color.set(sc.key);
    this.sc = sc;
    this.shadowDirty = true;
    this.calm = {
      key: this.key.intensity,
      rim: this.rim.intensity,
      keyColor: this.key.color.clone(),
      rimColor: this.rim.color.clone(),
      hemi: this.hemi.intensity,
    };
  }

  /** 'high' on a computer adds the camera effects (soft shadows, glow, depth of field). */
  setQuality(q) {
    this.quality = q;
    const want = q !== 'low' && !this.mobile;
    if (want && !this.composer) this.initPost();
    if (this.composer) this.composer.enabled = want;
  }

  initPost() {
    const r = this.renderer;
    const size = this.size || 1024;
    const c = new EffectComposer(r);
    c.addPass(new RenderPass(this.scene, this.camera));
    // soft contact shadows between the wires, the darts and the board
    const ao = new GTAOPass(this.scene, this.camera, size, size);
    ao.output = GTAOPass.OUTPUT.Default;
    ao.blendIntensity = 0.75;
    ao.updateGtaoMaterial({ radius: 0.18, distanceExponent: 1.4, thickness: 1, scale: 1, samples: 12, distanceFallOff: 1 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    c.addPass(ao);
    // a gentle glow on the brightest lights and highlights
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size, size), 0.18, 0.45, 0.97);
    c.addPass(this.bloom);
    // depth of field, only in the cinematic shots
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 6, aperture: 0.0035, maxblur: 0.008 });
    this.bokeh.enabled = false;
    c.addPass(this.bokeh);
    c.addPass(new OutputPass());
    this.composer = c;
    this.composer.enabled = true;
    this.resize();
  }

  /** The wall behind the board in a pub (oak panelling) or a basement (concrete); the arena uses the theme's. */
  applyVenueWall() {
    const venue = this.venue;
    if (!venue || venue === 'arena' || !this.wallMat) return;
    venueWallTexture(venue).then((t) => {
      if (!t || this.dead || this.venue !== venue) return;
      this.wallMat.map = t;
      this.wallMat.color.set(venue === 'pub' ? '#a8978a' : '#b4b4b4');
      this.wallMat.emissive.set('#000000');
      this.wallMat.emissiveMap = null;
      this.wallMat.emissiveIntensity = 0;
      this.wallMat.needsUpdate = true;
    });
  }

  /** The venue around the board: its wall, and its panorama lights and reflects in the metal. */
  setVenue(venue) {
    if (!['arena', 'pub', 'basement'].includes(venue)) venue = 'arena';
    const was = this.venue;
    this.venue = venue;
    if (was && was !== venue && this.skinName) this.setSkin(this.skinName);
    else this.applyVenueWall();
    venueTexture(venue).then((tex) => {
      if (!tex || this.dead || this.venue !== venue) return;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const env = pmrem.fromEquirectangular(tex).texture;
      pmrem.dispose();
      if (this.venueEnv) this.venueEnv.dispose();
      this.venueEnv = env;
      this.scene.environment = env;
      this.shadowDirty = true;
    });
  }

  /* ── sizing & loop ── */
  observe() {
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.host);
    this.io = new IntersectionObserver(([e]) => (this.visible = e.isIntersecting));
    this.io.observe(this.host);
    this.resize();
  }

  resize() {
    const w = this.host.clientWidth;
    if (!w) return;
    const size = Math.round(w * OVERSCAN);
    this.size = size;
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(size, size, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.pr);
      this.composer.setSize(size, size);
    }
    this.shadowDirty = true;
    this.canvas.style.width = `${OVERSCAN * 100}%`;
    this.canvas.style.height = `${OVERSCAN * 100}%`;
  }

  cameraPose(t, dt = 1 / 60) {
    const cam = this.camera;
    if (this.cine) {
      const pos = this.cine.pos.clone();
      if (this.shake > 0.001) {
        pos.x += (Math.random() - 0.5) * this.shake;
        pos.y += (Math.random() - 0.5) * this.shake;
        this.shake *= Math.exp(-dt * 7);
      }
      cam.position.copy(pos);
      cam.lookAt(this.cine.look);
      return;
    }
    const half = HOST_HALF * OVERSCAN;
    const dist = half / Math.tan((cam.fov / 2) * DEG);
    let pos;
    let look = new THREE.Vector3(0, 0, 0);
    if (this.opts.cinematic) {
      const a = Math.sin(t * 0.18) * 0.32 - 0.12;
      const d = dist * 1.18;
      pos = new THREE.Vector3(Math.sin(a) * d, -0.9 + Math.sin(t * 0.23) * 0.5, Math.cos(a) * d);
      look = new THREE.Vector3(0, -0.1, 0);
    } else {
      // Fly-in on first frames, then settle into the throwing view.
      const intro = easeOut(clamp(t / 1.4, 0, 1));
      this.introK = intro;
      const k = 1 - Math.exp(-dt * 4.5);
      this.pointer.x += (this.pointer.tx - this.pointer.x) * k;
      this.pointer.y += (this.pointer.ty - this.pointer.y) * k;
      pos = new THREE.Vector3(1.3 + this.pointer.x * 0.3 + (1 - intro) * 6, -1.25 + this.pointer.y * 0.22 - (1 - intro) * 4, dist + (1 - intro) * 9);
    }
    if (this.punch > 0.001) {
      pos.lerp(look, this.punch * 0.14);
      this.punch *= Math.exp(-dt * 2.2);
    }
    if (this.shake > 0.001) {
      pos.x += (Math.random() - 0.5) * this.shake;
      pos.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-dt * 9);
    }
    cam.position.copy(pos);
    cam.lookAt(look);
  }

  /* ───────────── big moments ───────────── */

  /** 'max' (180), 'ton' (100+) or 'win': strobe the arena in the player's colour, chase the LED ring, punch in. */
  bigMoment(kind = 'ton', color = '#ffffff') {
    const strong = kind === 'max' || kind === 'win';
    this.moment = { t0: performance.now(), dur: strong ? 2600 : 1300, strong, color: new THREE.Color(color) };
    this.punch = strong ? 1 : 0.45;
    this.shake = Math.max(this.shake, strong ? 0.06 : 0.025);
    this.crowdCheer?.(strong ? 1 : 0.5);
  }

  updateMoment(now, t) {
    const m = this.moment;
    if (!m || !this.calm) return;
    const k = (now - m.t0) / m.dur;
    if (k >= 1) {
      this.key.intensity = this.calm.key;
      this.rim.intensity = this.calm.rim;
      this.key.color.copy(this.calm.keyColor);
      this.rim.color.copy(this.calm.rimColor);
      this.hemi.intensity = this.calm.hemi;
      this.ledTex.offset.x = 0;
      this.ledTex.repeat.x = 1;
      this.moment = null;
      return;
    }
    const fade = 1 - k;
    // strobe early, then a warm glow that fades out
    const strobe = m.strong && k < 0.45 ? (Math.sin(t * 38) > 0 ? 1 : 0.25) : 1;
    const mix = Math.min(1, fade * 1.3);
    // real arena light stays white on the board; the player's colour is only a hint in the rim light
    this.key.color.copy(this.calm.keyColor).lerp(m.color, 0.12 * mix);
    this.rim.color.copy(this.calm.rimColor).lerp(m.color, 0.35 * mix);
    this.key.intensity = this.calm.key * (1 + (m.strong ? 0.9 : 0.4) * fade * strobe);
    this.rim.intensity = this.calm.rim * (1 + (m.strong ? 2.2 : 1) * fade * strobe);
    this.hemi.intensity = this.calm.hemi * (1 + 0.6 * fade);
    // LED ring: a chase of light running around the ring
    this.ledTex.repeat.x = 6;
    this.ledTex.offset.x = (now / 1000) * (m.strong ? 2.4 : 1.4);
    this.ledMat.emissiveIntensity = (this.sc?.ledI ?? 2) * 0.5 * (1 + 1.4 * fade * strobe);
  }

  loop() {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    // a cinematic plays full screen even when the board itself is hidden (phone keypad mode)
    // paused while a player's video plays full screen, so the video gets the whole GPU
    if (this.held || (!this.visible && !this.cine && !this.stage) || document.hidden) return;
    const raw = this.clock.getDelta();
    const dt = Math.min(0.05, raw);
    const t = this.clock.elapsedTime;
    this.cameraPose(t, dt);

    // Animations
    const now = performance.now();
    // Run a snapshot so animations started inside a step (e.g. impact effects)
    // are kept for the next frame instead of being lost.
    const running = this.anims;
    this.anims = [];
    const alive = running.filter((a) => a(now) !== false);
    this.anims = alive.concat(this.anims);

    // LED breathing + target pulse (a big moment takes over the lights while it runs)
    if (this.sc && !this.moment) this.ledMat.emissiveIntensity = this.sc.ledI * 0.5 * (0.95 + Math.sin(t * 1.6) * 0.05);
    this.updateMoment(now, t);
    this.crowd?.update(t, dt);
    this.targetMat.opacity = 0.05 + (Math.sin(t * 3.2) * 0.5 + 0.5) * 0.07;

    // Dust
    const p = this.dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i) + this.dustVel[i * 3] * dt * 8;
      let y = p.getY(i) + this.dustVel[i * 3 + 1] * dt * 8;
      let z = p.getZ(i) + this.dustVel[i * 3 + 2] * dt * 8;
      if (y < -4.5) y = 4.5;
      if (x < -4.5) x = 4.5;
      if (x > 4.5) x = -4.5;
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;

    // Shadows only change when darts move.
    const animating = this.anims.length > 0;
    if (animating || this.wasAnimating || this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }
    this.wasAnimating = animating;

    if (this.composer?.enabled) {
      // depth of field follows the cinematic camera's subject
      const cine = this.cine;
      this.bokeh.enabled = !!cine;
      if (cine) this.bokeh.uniforms.focus.value = this.camera.position.distanceTo(cine.look);
      this.composer.render();
    } else this.renderer.render(this.scene, this.camera);
    this.adaptResolution(raw);
  }

  /** Lower the render resolution if the device can't keep ~50fps; raise it back when it can. */
  adaptResolution(raw) {
    if (raw <= 0 || raw > 0.25) return;
    this.frameTimes.push(raw);
    if (this.frameTimes.length < 40) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    const now = performance.now();
    if (avg > 0.02 && this.pr > 0.85) {
      this.pr = Math.max(0.85, this.pr - 0.2);
      this.lastScale = now;
      this.resize();
    } else if (avg < 0.0125 && this.pr < this.maxPR && now - this.lastScale > 4000) {
      this.pr = Math.min(this.maxPR, this.pr + 0.1);
      this.lastScale = now;
      this.resize();
    }
  }

  /* ── input ── */
  toBoard(e) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = -((e.clientY - r.top) / r.height) * 2 + 1;
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, hit)) return null;
    return { x: hit.x / U, y: -hit.y / U };
  }

  bindInput() {
    const el = this.host;
    let pressed = null;
    const aim = (e) => {
      if (this.disabled) return this.clearHover();
      const p = this.toBoard(e);
      if (!p) return this.clearHover();
      const dart = scoreAt(p.x, p.y);
      this.showHover(dart, e, e.pointerType !== 'mouse' && pressed != null);
      return dart;
    };
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        const r = el.getBoundingClientRect();
        this.pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        this.pointer.ty = -((e.clientY - r.top) / r.height - 0.5) * 2;
      }
      if (e.pointerType === 'mouse' || pressed != null) aim(e);
    });
    el.addEventListener('pointerdown', (e) => {
      if (this.disabled) return;
      pressed = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
      aim(e);
    });
    el.addEventListener('pointerup', (e) => {
      if (pressed == null || this.disabled) return;
      pressed = null;
      const p = this.toBoard(e);
      if (!p || Math.hypot(p.x, p.y) > 320) return this.clearHover();
      this.opts.onHit?.(scoreAt(p.x, p.y));
      if (e.pointerType !== 'mouse') this.clearHover();
    });
    el.addEventListener('pointercancel', () => {
      pressed = null;
      this.clearHover();
    });
    el.addEventListener('pointerleave', () => {
      this.pointer.tx = this.pointer.ty = 0;
      if (pressed == null) this.clearHover();
    });
  }

  showHover(dart, e, touch) {
    const key = dart.value ? `${dart.label}:${dart.mult === 1 && dart.value !== 25 ? (Math.hypot(dart.x, dart.y) > R.trebleOut ? 'o' : 'i') : ''}` : '';
    if (key !== this.hoverKey) {
      this.hoverKey = key;
      this.hover.geometry.dispose();
      const g = bedGeometry(dart);
      this.hover.geometry = g ?? new THREE.BufferGeometry();
      this.hover.visible = !!g;
    }
    this.hostEl = this.host;
    if (touch) {
      if (!this.loupe) {
        this.loupe = document.createElement('div');
        this.loupe.className = 'b3d-loupe';
        this.overlay.appendChild(this.loupe);
      }
      const r = this.host.getBoundingClientRect();
      this.loupe.textContent = dart.label;
      this.loupe.style.left = `${e.clientX - r.left}px`;
      this.loupe.style.top = `${e.clientY - r.top - 70}px`;
      this.loupe.hidden = false;
    }
  }

  clearHover() {
    this.hover.visible = false;
    this.hoverKey = null;
    if (this.loupe) this.loupe.hidden = true;
  }

  setDisabled(v) {
    this.disabled = v;
    this.host.classList.toggle('disabled', v);
    if (v) this.clearHover();
  }

  setTargets(values = []) {
    const key = values.join(',');
    if (key === this.targetKey) return;
    this.targetKey = key;
    this.targets.children.forEach((m) => m.geometry.dispose());
    this.targets.clear();
    values.forEach((v) => {
      if (v === 25 || SECTORS.includes(v)) this.targets.add(new THREE.Mesh(sectorGeometry(v), this.targetMat));
    });
  }

  /* ── darts ── */
  project(v) {
    const p = v.clone().project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    const h = this.host.getBoundingClientRect();
    return { x: ((p.x + 1) / 2) * r.width + (r.left - h.left), y: ((1 - p.y) / 2) * r.height + (r.top - h.top) };
  }

  addDart(dart, { animate = true, color = '#f4c46b', index = 0, style, mark = true } = {}) {
    if (dart.x == null) return null;
    const model = buildDart(color, style);
    const holder = new THREE.Group();
    holder.add(model);
    // Axis points out of the board, flights slightly raised as on a real throw.
    const yaw = ((index - 1) * 5 + (Math.random() * 6 - 3)) * DEG;
    const pitch = (14 + Math.random() * 6) * DEG;
    const dir = new THREE.Vector3(Math.sin(yaw), Math.sin(pitch), 1).normalize();
    const finalQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    // how deep it sinks and how it sits around its own axis differ every throw
    const tip = new THREE.Vector3(dart.x * U, -dart.y * U, -0.022 - Math.random() * 0.03);
    model.rotation.y = Math.random() * Math.PI * 2;
    holder.position.copy(tip);
    holder.quaternion.copy(finalQ);
    this.dartGroup.add(holder);
    const entry = { holder, model, dart, mark };
    this.darts.push(entry);

    if (!animate || document.documentElement.dataset.motion === 'off') return entry;

    const start = new THREE.Vector3(tip.x * 0.4 + 0.8, tip.y * 0.4 - 2.2, 9.5);
    const t0 = performance.now();
    const dur = 300;
    const arc = 1.1;
    const prev = new THREE.Vector3().copy(start);
    holder.visible = false;
    const trail = this.trail(color);
    this.anims.push((now) => {
      const k = clamp((now - t0) / dur, 0, 1);
      holder.visible = true;
      const pos = new THREE.Vector3().lerpVectors(start, tip, k);
      pos.y += arc * 4 * k * (1 - k);
      holder.position.copy(pos);
      trail.push(pos, k >= 1);
      const vel = pos.clone().sub(prev);
      prev.copy(pos);
      if (k < 1 && vel.lengthSq() > 1e-8) {
        const back = vel.clone().negate().normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), back);
        holder.quaternion.copy(q.slerp(finalQ, k * k));
        model.userData.flights.rotation.y += 0.45;
        return true;
      }
      holder.position.copy(tip);
      holder.quaternion.copy(finalQ);
      this.impact(entry);
      return false;
    });
    return entry;
  }

  /* ───────────── winning-dart cinematic ───────────── */

  /** Pause or resume rendering (used while a full-screen video plays over the board). */
  hold(on) {
    this.held = !!on;
    if (!on) this.clock.getDelta(); // no time jump when rendering resumes
  }

  gamePose() {
    const half = HOST_HALF * OVERSCAN;
    const dist = half / Math.tan((26 / 2) * DEG);
    return { pos: new THREE.Vector3(1.3, -1.25, dist), look: new THREE.Vector3(0, 0, 0) };
  }

  setCameraFov(fov, aspect) {
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  enterCinema({ title = 'WINNING DART', name = '', skip = 'Skip', color = '#f5c46b', avatar = '', detail = '' }) {
    const stage = document.createElement('div');
    stage.className = 'cine-stage';
    stage.style.setProperty('--pc', color);
    const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
    stage.innerHTML = `
      <div class="cine-bar top"><span class="cine-tag"><i></i>${esc(title)}</span><span class="cine-who">${avatar ? `<span class="cine-av">${avatar}</span>` : ''}<b>${esc(name)}</b></span></div>
      ${avatar ? `<div class="cine-lower"><span class="cl-av">${avatar}</span><div class="cl-text"><small>${esc(title)}</small><b>${esc(name)}</b>${detail ? `<em>${esc(detail)}</em>` : ''}</div></div>` : ''}
      <div class="cine-bar bottom"><span class="cine-speed" dir="ltr">0.25×</span><button type="button" class="cine-skip">${esc(skip)} ›</button></div>`;
    document.body.appendChild(stage);
    stage.prepend(this.canvas);
    this.canvas.classList.add('cine');
    stage.querySelector('.cine-skip').addEventListener('click', () => this.cine && (this.cine.skip = true));
    this.cineKey = (e) => e.key === 'Escape' && this.cine && (this.cine.skip = true);
    document.addEventListener('keydown', this.cineKey);
    this.stage = stage;
    this.sizeCinema = () => {
      const w = innerWidth;
      const h = innerHeight;
      this.renderer.setSize(w, h, false);
      this.setCameraFov(38, w / h);
    };
    this.sizeCinema();
    addEventListener('resize', this.sizeCinema);

    // Set dressing only the cinematic sees: a floor, a side wall and a key light on the thrower.
    const sc = this.sc ?? SCENES.championship;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: sc.b, roughness: 0.45, metalness: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -16, 10);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(40, 32), this.wallMat);
    side.rotation.y = Math.PI / 2;
    side.position.set(7, -1, 10);
    side.rotation.y = -Math.PI / 2;
    const light = new THREE.SpotLight(sc.key, 2.6, 0, 0.6, 0.8, 0);
    light.position.set(-6, 6, 17);
    light.target.position.set(1.3, -0.5, 13);
    const rim = new THREE.SpotLight(sc.fill, 1.6, 0, 0.7, 0.9, 0);
    rim.position.set(5, 4, 9);
    rim.target.position.set(1.3, -0.5, 13);
    this.cineSet = [floor, side, light, light.target, rim, rim.target];
    this.crowd = buildCrowd({ name, color });
    this.cineSet.push(this.crowd.group);
    if (PHOTO.crowd) {
      // a real crowd, photographed from the stage, along the side of the arena
      const tex = new THREE.Texture(PHOTO.crowd);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      const aspect = PHOTO.crowd.width / PHOTO.crowd.height;
      const w = 38;
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(0.82, 0.82, 0.82) });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w / aspect), mat);
      plane.rotation.y = -Math.PI / 2;
      plane.position.set(6.8, 1.6, 9);
      this.cineSet.push(plane);
      this.crowd.group.visible = false;
      this.cineDispose = [...(this.cineDispose ?? []), tex];
    }
    // Big screens: one above the board, one behind the thrower, showing the player and the moment
    const screenTex = jumbotronTexture({ name, color, avatar, title, detail });
    const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#0b0d12', roughness: 0.5, metalness: 0.6 });
    [
      { pos: [0.2, 5.4, -0.6], rot: 0 },
      { pos: [0.6, 3.6, 27], rot: Math.PI },
    ].forEach(({ pos, rot }) => {
      const g = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.4, 0.25), frameMat);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), screenMat);
      face.position.z = 0.13;
      g.add(frame, face);
      g.position.set(...pos);
      g.rotation.y = rot;
      this.cineSet.push(g);
    });
    this.cineDispose = [...(this.cineDispose ?? []), screenTex, screenMat, frameMat];
    // Light beams sweeping across the crowd
    const beamMat = new THREE.MeshBasicMaterial({ color: sc.key, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beamGeo = new THREE.ConeGeometry(1.6, 16, 24, 1, true);
    beamGeo.translate(0, -8, 0);
    const sweeps = [0, 1, 2].map((i) => {
      const b = new THREE.Mesh(beamGeo, beamMat);
      b.position.set(4.5 + i * 0.8, 9, 2 + i * 7);
      this.cineSet.push(b);
      return { b, phase: i * 2.1, speed: 0.55 + i * 0.17 };
    });
    this.cineDispose.push(beamMat, beamGeo);
    const t0 = performance.now();
    this.anims.push((now) => {
      if (!this.stage) return false;
      const t = (now - t0) / 1000;
      sweeps.forEach(({ b, phase, speed }) => {
        b.rotation.z = Math.sin(t * speed + phase) * 0.55;
        b.rotation.x = Math.cos(t * speed * 0.8 + phase) * 0.35;
      });
      return true;
    });
    this.crowdCheer = (level) => this.crowd?.cheer(level);

    // The venue: the arena has the stands, the screens and a stage; a pub or a basement is
    // just the room around you, from its panorama, with an oche on the floor.
    const venue = this.venue ?? 'arena';
    const arena = venue === 'arena';
    if (!arena) {
      this.crowd.group.visible = false;
      this.cineSet.forEach((o) => {
        if (o !== floor && o !== light && o !== light.target && o !== rim && o !== rim.target) o.visible = false;
      });
      this.wall.visible = false;
    }
    venueTexture(venue).then((t) => {
      if (!t || !this.stage) return;
      this.scene.background = t;
      this.scene.backgroundBlurriness = arena ? 0.25 : 0.08;
      this.scene.backgroundIntensity = arena ? 0.5 : 0.85;
    });
    // the stage, modelled in Blender (tools/blender/stage.py)
    const stageGroup = new THREE.Group();
    this.cineSet.push(stageGroup);
    loadStageModel().then((g) => {
      if (!g || !this.stage) return;
      const mats = {
        stage: new THREE.MeshStandardMaterial({ color: '#0d0f13', roughness: 0.32, metalness: 0.4 }),
        edge: new THREE.MeshStandardMaterial({ color: '#000', emissive: sc.led, emissiveIntensity: 2.2 }),
        oche: new THREE.MeshStandardMaterial({ color: '#d8dbe0', roughness: 0.28, metalness: 1 }),
        truss: new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.35, metalness: 1 }),
        cans: new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.4, metalness: 0.7 }),
      };
      this.cineDispose.push(...Object.values(mats));
      Object.entries(mats).forEach(([name, mat]) => {
        if (!arena && name !== 'oche') return; // a pub or basement only has the oche
        const src = g.scene.getObjectByName(name);
        if (!src?.geometry) return;
        const m = new THREE.Mesh(src.geometry.clone(), mat);
        m.castShadow = name !== 'edge';
        m.receiveShadow = true;
        if (!arena) m.position.y = -1.2; // no platform: the oche sits on the floor
        stageGroup.add(m);
      });
      this.shadowDirty = true;
    });
    this.cineSet.forEach((o) => this.scene.add(o));
  }

  exitCinema() {
    if (!this.stage) return;
    removeEventListener('resize', this.sizeCinema);
    document.removeEventListener('keydown', this.cineKey);
    this.canvas.classList.remove('cine');
    this.host.prepend(this.canvas);
    this.stage.remove();
    this.stage = null;
    this.cineSet.forEach((o) => {
      this.scene.remove(o);
      o.traverse?.((m) => {
        if (!m.isMesh) return;
        m.geometry.dispose();
        if (m.material !== this.wallMat && !this.cineDispose?.includes(m.material)) m.material.dispose();
      });
    });
    this.cineSet = [];
    (this.cineDispose ?? []).forEach((d) => d.dispose?.());
    this.cineDispose = [];
    this.crowd?.dispose();
    this.crowd = null;
    this.crowdCheer = null;
    this.scene.background = null;
    if (this.wall) this.wall.visible = true;
    this.setCameraFov(26, 1);
    this.resize();
  }

  buildArm(color) {
    const skin = new THREE.MeshStandardMaterial({ color: '#e2ab88', roughness: 0.55, metalness: 0 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: shade(color, -40), roughness: 0.85, metalness: 0 });
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    root.add(pivot);
    const L = 2.0;
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, L - 0.25, 8, 20), skin);
    fore.position.y = L / 2;
    fore.scale.set(1, 1, 0.82);
    pivot.add(fore);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.85, 24), sleeveMat);
    sleeve.position.y = 0.18;
    pivot.add(sleeve);

    const hand = new THREE.Group();
    hand.position.y = L - 0.05;
    pivot.add(hand);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), skin);
    palm.scale.set(0.25, 0.33, 0.14);
    palm.position.set(0, 0.24, -0.02);
    hand.add(palm);
    const finger = (x, len, curl, y0 = 0.5) => {
      const g = new THREE.Group();
      g.position.set(x, y0, -0.06);
      g.rotation.x = -curl;
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, len, 6, 12), skin);
      seg.position.y = len / 2 + 0.04;
      g.add(seg);
      hand.add(g);
      return g;
    };
    finger(-0.15, 0.22, 2.1, 0.46);
    finger(-0.05, 0.28, 1.9);
    finger(0.06, 0.3, 1.45);
    finger(0.16, 0.28, 1.1);
    const thumb = new THREE.Group();
    thumb.position.set(0.22, 0.22, -0.06);
    thumb.rotation.set(-1.0, 0, -0.55);
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 6, 12), skin);
    th.position.y = 0.17;
    thumb.add(th);
    hand.add(thumb);
    // Grip point between thumb and index finger; the dart points at the board (-z).
    const slot = new THREE.Group();
    slot.position.set(0.26, 0.52, -0.33);
    slot.rotation.x = Math.PI / 2;
    hand.add(slot);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 12), sleeveMat);
    root.add(elbow);
    const upDir = new THREE.Vector3(0.25, -0.55, 1).normalize();
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.9, 8, 20), sleeveMat);
    upper.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upDir);
    upper.position.copy(upDir.clone().multiplyScalar(1.15));
    root.add(upper);
    root.traverse((o) => o.isMesh && (o.castShadow = true));
    return { root, pivot, slot, mats: [skin, sleeveMat] };
  }

  /** Forearm + rigged, posed hand (falls back to buildArm if the model isn't available). */
  buildRealArm(hand, color) {
    const skin = hand.mesh.material;
    const sleeveMat = new THREE.MeshStandardMaterial({ color: shade(color, -45), roughness: 0.9, metalness: 0 });
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    root.add(pivot);
    // Tapered forearm: wider at the elbow, narrow at the wrist.
    const L = 2.55;
    const prof = [
      [0.0, -0.1], [0.36, -0.05], [0.42, 0.25], [0.4, 0.8], [0.34, 1.6], [0.28, 2.15], [0.25, L - 0.1], [0.235, L + 0.12], [0.18, L + 0.3], [0.0, L + 0.34],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const fore = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), skin);
    fore.scale.set(1, 1, 0.78);
    pivot.add(fore);
    // Rolled-up sleeve near the elbow.
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.9, 32), sleeveMat);
    sleeve.position.y = 0.15;
    pivot.add(sleeve);
    // Sweatband at the wrist in the player's colour (also hides the hand/forearm join).
    const ribs = canvasTex(64, 256, (ctx, w, h) => {
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = y % 16 ? '#9a9a9a' : '#5c5c5c';
        ctx.fillRect(0, y, w, 8);
      }
    }, { srgb: false, repeat: true });
    ribs.repeat.set(12, 1);
    const bandMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.95, metalness: 0, bumpMap: ribs, bumpScale: 2 });
    const bandProf = [[0.255, -0.17], [0.3, -0.15], [0.315, 0], [0.3, 0.15], [0.255, 0.17]].map(([r, y]) => new THREE.Vector2(r, y));
    const band = new THREE.Mesh(new THREE.LatheGeometry(bandProf, 40), bandMat);
    band.scale.set(1.04, 1, 0.84);
    band.position.y = L - 0.02;
    pivot.add(band);
    this.bandMat = bandMat;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.09, 12, 40), sleeveMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.6;
    pivot.add(cuff);

    // Hand: model metres -> world units (x10), fingers up (+y), palm toward the board (-z).
    poseHand(hand, GRIP, 1);
    const f = new THREE.Vector3(0, -1, 0);
    const pSide = hand.palmSide.clone().projectOnPlane(f).normalize();
    const mBasis = new THREE.Matrix4().makeBasis(f, pSide, new THREE.Vector3().crossVectors(f, pSide));
    const wUp = new THREE.Vector3(0, 1, 0);
    const wPalm = new THREE.Vector3(0, -0.35, -1).normalize(); // palm tipped slightly down, as in a real throw
    const wBasis = new THREE.Matrix4().makeBasis(wUp, wPalm, new THREE.Vector3().crossVectors(wUp, wPalm));
    const rot = new THREE.Quaternion().setFromRotationMatrix(wBasis.multiply(mBasis.transpose()));
    const handGroup = new THREE.Group();
    handGroup.quaternion.copy(rot);
    handGroup.scale.setScalar(10);
    const wrist = hand.rest.wrist.p.clone().multiplyScalar(10).applyQuaternion(rot);
    handGroup.position.set(0, L - 0.05, 0).sub(wrist);
    handGroup.add(hand.root);
    hand.root.position.set(0, 0, 0);
    hand.root.quaternion.identity();
    hand.root.scale.setScalar(1);
    pivot.add(handGroup);

    // The dart sits in the pinch, pointing at the board.
    const slot = new THREE.Group();
    handGroup.updateMatrixWorld(true);
    slot.position.copy(hand.grip).multiplyScalar(10).applyQuaternion(rot).add(handGroup.position);
    slot.rotation.x = Math.PI / 2;
    pivot.add(slot);

    root.traverse((o) => o.isMesh && (o.castShadow = true));
    return {
      root,
      pivot,
      slot,
      mats: [sleeveMat, bandMat],
      keep: hand.root,
      open: (k) => k > 0 && poseHand(hand, { ...GRIP, thumb: { ...GRIP.thumb, pinch: 0 } }, 1 - 0.55 * k),
      detach: () => handGroup.remove(hand.root),
    };
  }

  /**
   * The winning dart: a profile shot of the throw, a slow-motion chase of the
   * dart to the board, a close-up on the winning bed, then back to the game view.
   * Resolves when the camera is back. onImpact fires as the dart sticks.
   */
  async playWinningThrow(dart, opts = {}) {
    let hand = null;
    try {
      hand = await Promise.race([loadHand(), new Promise((r) => setTimeout(() => r(null), 1500))]);
    } catch {
      hand = null;
    }
    return this.runWinningThrow(dart, { ...opts, hand });
  }

  runWinningThrow(dart, { color = '#f5c46b', style, title, name, skip, avatar, detail, onImpact, hand = null, fromClip = false } = {}) {
    return new Promise((resolve) => {
      if (dart.x == null) {
        onImpact?.();
        resolve();
        return;
      }
      this.clearHover();
      const T = new THREE.Vector3(dart.x * U, -dart.y * U, -0.035);
      const finalDir = new THREE.Vector3(Math.sin(-3 * DEG), Math.sin(16 * DEG), 1).normalize();
      const finalQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), finalDir);
      this.enterCinema({ title, name, skip, color, avatar, detail });

      const arm = hand ? this.buildRealArm(hand, color) : this.buildArm(color);
      const side = hand ? -1 : 1; // film the thumb side of the real hand
      const HW = new THREE.Vector3(1.3, -0.1, 13.4); // hand at the moment of release
      arm.root.position.copy(HW).add(new THREE.Vector3(0, -2.4, 0));
      // after a real intro video the throw has been seen: start at the flight, no 3D thrower
      if (!fromClip) this.scene.add(arm.root);
      const model = buildDart(color, style);
      model.position.y = -0.55;
      arm.slot.add(model);

      // The thrower: a body in the player's colours, wearing their face.
      const body = buildThrower({ elbow: arm.root.position.clone(), color, name, avatar, skinMat: hand?.mesh?.material ?? null });
      (hand ? arm.mats[0] : arm.mats[1])?.color?.copy(new THREE.Color(color).multiplyScalar(0.8)); // forearm sleeve matches the jersey
      if (!fromClip) this.scene.add(body.group);
      const faceLight = new THREE.SpotLight('#fff4e6', 2.2, 0, 0.42, 0.7, 0);
      faceLight.position.copy(body.headCenter).add(new THREE.Vector3(-3.5, 2.5, -7));
      faceLight.target.position.copy(body.headCenter);
      this.scene.add(faceLight, faceLight.target);
      const removeBody = () => {
        this.scene.remove(body.group, faceLight, faceLight.target);
      };

      // Trail of glowing points behind the flights
      const TRAIL = 48;
      const tpos = new Float32Array(TRAIL * 3);
      const tcol = new Float32Array(TRAIL * 3);
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(tpos, 3));
      tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
      const tm = new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, map: this.dust.material.map });
      const trail = new THREE.Points(tg, tm);
      trail.frustumCulled = false;
      trail.visible = false;
      this.scene.add(trail);
      const trailColor = new THREE.Color(color);
      const history = [];

      // 0. Face-on: the player sighting down the dart, before the wind-up
      const INTRO = 2100;
      const faceAt = body.headCenter;
      // a head-and-shoulders shot from the board's side, the dart hand in the foreground
      // on a tall (phone) screen the view is narrow: step back and centre on the face
      const tall = this.camera.aspect < 1;
      const far = tall ? 1.55 : 1;
      const introFrom = faceAt.clone().add(new THREE.Vector3(-4.2, 0.9, -10.5).multiplyScalar(far));
      const introTo = faceAt.clone().add(new THREE.Vector3(-2.7, 0.5, -7.6).multiplyScalar(far));
      const introLook = faceAt.clone().add(tall ? new THREE.Vector3(-0.35, -1.3, -0.6) : new THREE.Vector3(0.25, -1.0, -1.2));
      const cine = {
        pos: introFrom.clone(),
        look: introLook.clone(),
        skip: false,
      };
      this.cine = cine;
      this.setDisabled(true);

      const RELEASE = 1700;
      const FLIGHT = 3000;
      const HOLD = 1500;
      const RETURN = 1300;
      // After a player's own video: 'cut' means the video stopped mid-flight, so the 3D chase
      // takes over for the last stretch and lands the dart in the real winning bed; 'full'
      // means the video already showed it hitting (a bullseye), so only the landing is shown.
      const skipTo = fromClip === 'cut' ? 0.5 : fromClip ? 0.86 : 0;
      const t0 = performance.now() - (fromClip ? INTRO + RELEASE + FLIGHT * skipTo : 0);
      let last = performance.now();
      if (fromClip === 'cut') {
        cine.pos.copy(HW).lerp(T, 0.5).add(new THREE.Vector3(side * 2.2, 0.62, 1.55));
        cine.look.copy(HW).lerp(T, 0.65);
      } else if (fromClip) {
        cine.pos.copy(T).add(new THREE.Vector3(side * 1.6, 0.5, 2.3));
        cine.look.copy(T);
      }
      let holder = null;
      let R = null;
      let impactAt = 0;
      let returnAt = 0;
      let from = null;
      const lerp = (a, b, k) => a + (b - a) * k;
      const easeIn = (k) => k * k * k;
      const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
      const armAngle = (ms) => {
        if (ms < 1100) return lerp(0.05, 0.62, easeInOut(ms / 1100));
        if (ms < RELEASE) return lerp(0.62, -0.32, easeIn((ms - 1100) / (RELEASE - 1100)));
        return lerp(-0.32, -1.05, easeOut(clamp((ms - RELEASE) / 700, 0, 1)));
      };
      const pathAt = (u) => new THREE.Vector3().lerpVectors(R, T, u).add(new THREE.Vector3(0, 0.95 * 4 * u * (1 - u), 0));

      const release = () => {
        model.updateWorldMatrix(true, false);
        const wp = new THREE.Vector3();
        const wq = new THREE.Quaternion();
        model.getWorldPosition(wp);
        model.getWorldQuaternion(wq);
        holder = new THREE.Group();
        holder.position.copy(wp);
        holder.quaternion.copy(wq);
        model.position.set(0, 0, 0);
        model.quaternion.identity();
        holder.add(model);
        this.dartGroup.add(holder);
        R = wp.clone();
        trail.visible = true;
        this.stage?.querySelector('.cine-lower')?.classList.add('out');
      };

      const stick = () => {
        holder.position.copy(T);
        holder.quaternion.copy(finalQ);
        const entry = { holder, model, dart };
        this.darts.push(entry);
        this.impact(entry, { label: false });
        this.shake = 0.14;
        this.crowd?.cheer(1);
        impactAt = performance.now();
        this.scene.remove(arm.root);
        removeBody();
        trail.visible = false;
        const sp = this.stage?.querySelector('.cine-speed');
        if (sp) sp.textContent = '1×';
        onImpact?.();
      };

      const finish = () => {
        this.scene.remove(trail);
        tg.dispose();
        tm.dispose();
        arm.detach?.(); // the loaded hand is reused next time
        arm.root.traverse((o) => o.isMesh && o.geometry.dispose());
        arm.mats.forEach((m) => m.dispose());
        removeBody();
        body.dispose();
        faceLight.dispose();
        this.cine = null;
        this.setDisabled(false);
        this.shadowDirty = true;
        resolve();
      };

      this.anims.push((now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const ms = now - t0 - INTRO;
        const k = 1 - Math.exp(-dt * 6.5);
        if (!impactAt) body.update((now - t0) / 1000);

        if (cine.skip && !returnAt) {
          if (!holder) release();
          if (!impactAt) stick();
          this.stage?.classList.add('out');
          this.exitCinema();
          returnAt = now;
          from = { pos: cine.pos.clone(), look: cine.look.clone() };
        }

        // 0. Slow push-in on the face
        if (!holder && ms < 0) {
          const f = easeInOut(clamp((now - t0) / INTRO, 0, 1));
          arm.pivot.rotation.x = 0.05;
          cine.pos.lerpVectors(introFrom, introTo, f);
          cine.look.copy(introLook).add(new THREE.Vector3(0, lerp(0, 0.35, f), lerp(0, -0.4, f)));
          return true;
        }

        // 1. Wind-up and throw, seen in profile
        if (!holder) {
          arm.pivot.rotation.x = armAngle(ms);
          // Track the hand so it stays framed through the wind-up and throw.
          const hand = arm.slot.getWorldPosition(new THREE.Vector3()); // eslint-disable-line no-shadow
          const kk = 1 - Math.exp(-dt * 5);
          const want = hand.clone().add(new THREE.Vector3(side * lerp(4.4, 3.4, clamp(ms / RELEASE, 0, 1)), 0.25, 0.7));
          cine.pos.lerp(want, kk);
          cine.look.lerp(hand.clone().add(new THREE.Vector3(0, -0.35, -0.5)), kk);
          if (ms >= RELEASE) release();
          return true;
        }
        if (!impactAt) {
          arm.pivot.rotation.x = armAngle(ms);
          arm.open?.(clamp((ms - RELEASE) / 180, 0, 1)); // fingers open as the dart leaves
        }

        // 2. Slow-motion flight with a chase camera
        if (!impactAt) {
          const u = clamp((ms - RELEASE) / FLIGHT, 0, 1);
          const p = pathAt(u);
          const ahead = pathAt(Math.min(1, u + 0.01));
          const vel = ahead.sub(p);
          holder.position.copy(p);
          if (vel.lengthSq() > 1e-10) {
            const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.normalize().negate());
            holder.quaternion.copy(u > 0.88 ? q.slerp(finalQ, (u - 0.88) / 0.12) : q);
          }
          model.userData.flights.rotation.y += dt * 2.2;
          // trail
          const tail = new THREE.Vector3(0, 1.45, 0).applyQuaternion(holder.quaternion).add(holder.position);
          history.unshift(tail);
          if (history.length > TRAIL) history.length = TRAIL;
          for (let i = 0; i < TRAIL; i++) {
            const h = history[i] ?? tail;
            tpos.set([h.x, h.y, h.z], i * 3);
            const f = 1 - i / TRAIL;
            tcol.set([trailColor.r * f, trailColor.g * f, trailColor.b * f], i * 3);
          }
          tg.attributes.position.needsUpdate = true;
          tg.attributes.color.needsUpdate = true;

          const off = new THREE.Vector3(side * lerp(2.4, 1.35, u), lerp(0.7, 0.42, u), lerp(1.2, 1.9, u));
          cine.pos.lerp(p.clone().add(off), k);
          cine.look.lerp(p.clone().lerp(T, 0.3), k * 1.4);
          if (u >= 1) stick();
          return true;
        }

        // 3. Hold on the winning bed, pushing in slowly
        if (!returnAt) {
          const h = clamp((now - impactAt) / HOLD, 0, 1);
          const want = T.clone().add(new THREE.Vector3(side * lerp(1.35, 1.0, h), lerp(0.42, 0.3, h), lerp(1.9, 1.45, h)));
          cine.pos.lerp(want, k);
          cine.look.lerp(T, k);
          if (h >= 1) {
            this.stage?.classList.add('out');
            this.exitCinema();
            returnAt = now;
            from = { pos: cine.pos.clone(), look: cine.look.clone() };
          }
          return true;
        }

        // 4. Back to the throwing view
        const r = clamp((now - returnAt) / RETURN, 0, 1);
        const e = easeInOut(r);
        const g = this.gamePose();
        cine.pos.lerpVectors(from.pos, g.pos, e);
        cine.look.lerpVectors(from.look, g.look, e);
        if (r >= 1) {
          finish();
          return false;
        }
        return true;
      });
    });
  }

  /**
   * A short motion streak behind a flying dart: the last few positions as a thin tube that
   * fades away once the dart lands.
   */
  trail(color) {
    const pts = [];
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.6), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    let mesh = null;
    let fading = 0;
    const build = () => {
      if (mesh) {
        this.fx.remove(mesh);
        mesh.geometry.dispose();
      }
      if (pts.length < 3) return;
      const curve = new THREE.CatmullRomCurve3(pts);
      mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.012, 5, false), mat);
      this.fx.add(mesh);
    };
    return {
      push: (p, landed) => {
        if (document.documentElement.dataset.motion === 'off') return;
        if (!landed) {
          pts.push(p.clone());
          if (pts.length > 7) pts.shift();
          build();
          return;
        }
        if (fading) return;
        fading = performance.now();
        this.anims.push((now) => {
          const k = (now - fading) / 220;
          mat.opacity = 0.35 * Math.max(0, 1 - k);
          if (k < 1) return true;
          if (mesh) {
            this.fx.remove(mesh);
            mesh.geometry.dispose();
          }
          mat.dispose();
          return false;
        });
      },
    };
  }

  impact(entry, { label = true } = {}) {
    const { holder, dart } = entry;
    this.shake = dart.mult >= 2 ? 0.05 : 0.025;
    // Shudder: the dart rings down like a struck rod, mostly up-down with a little side-to-side
    const t0 = performance.now();
    const base = holder.quaternion.clone();
    const ax = new THREE.Vector3(1, 0, 0);
    const az = new THREE.Vector3(0, 0, 1);
    const strength = 0.07 + (dart.mult >= 2 ? 0.03 : 0) + Math.random() * 0.02;
    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion();
    this.anims.push((now) => {
      const k = (now - t0) / 900;
      if (k >= 1) {
        holder.quaternion.copy(base);
        this.shadowDirty = true;
        return false;
      }
      const env = Math.exp(-k * 4.2);
      qa.setFromAxisAngle(ax, Math.sin(k * Math.PI * 15) * strength * env);
      qb.setFromAxisAngle(az, Math.sin(k * Math.PI * 11 + 1.3) * strength * 0.45 * env);
      holder.quaternion.copy(base).multiply(qa).multiply(qb);
      // the flights flutter and settle
      const fl = entry.model?.userData.flights;
      if (fl) {
        fl.userData.rest ??= fl.rotation.y;
        fl.rotation.y = fl.userData.rest + Math.sin(k * Math.PI * 9) * 0.22 * Math.exp(-k * 3.2);
        fl.scale.x = fl.scale.z = 1 + Math.sin(k * Math.PI * 13) * 0.05 * env;
      }
      return true;
    });
    // Fibre bits: a few heavier flecks of sisal knocked loose, falling away
    if (document.documentElement.dataset.motion !== 'off') this.fibres(holder.position);
    // The dart leaves a hole in the board
    if (entry.mark !== false) this.addHole(dart);
    // Sisal dust puff
    const n = 26;
    const pos = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      pos.set([holder.position.x, holder.position.y, 0.02], i * 3);
      vel.push(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.2) * 0.9, Math.random() * 0.8));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ size: 0.028, color: dart.mult >= 2 ? this.targetMat.color : new THREE.Color('#e8dcc0'), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, m);
    this.fx.add(pts);
    const p0 = performance.now();
    this.anims.push((now) => {
      const k = (now - p0) / 600;
      if (k >= 1) {
        this.fx.remove(pts);
        g.dispose();
        m.dispose();
        return false;
      }
      const a = g.attributes.position;
      for (let i = 0; i < n; i++) {
        a.setXYZ(i, a.getX(i) + vel[i].x * 0.016, a.getY(i) + vel[i].y * 0.016 - k * 0.01, a.getZ(i) + vel[i].z * 0.016);
      }
      a.needsUpdate = true;
      m.opacity = 0.9 * (1 - k);
      return true;
    });
    // Floating label
    if (!label) return;
    const at = this.project(holder.position);
    const lab = document.createElement('div');
    lab.className = `b3d-label m${dart.mult}`;
    lab.textContent = dart.label;
    lab.style.left = `${at.x}px`;
    lab.style.top = `${at.y}px`;
    this.overlay.appendChild(lab);
    setTimeout(() => lab.remove(), 1200);
  }

  /** Heavier sisal flecks that tumble down from an impact point. */
  fibres(at) {
    const n = 10;
    const geo = new THREE.BoxGeometry(0.018, 0.006, 0.004);
    const mat = new THREE.MeshStandardMaterial({ color: '#cbb48a', roughness: 1, metalness: 0, transparent: true });
    const bits = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(at.x, at.y, 0.03);
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      bits.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 0.7, Math.random() * 0.5, 0.25 + Math.random() * 0.5), s: (Math.random() - 0.5) * 18 });
      this.fx.add(m);
    }
    let last = performance.now();
    const t0 = last;
    this.anims.push((now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = (now - t0) / 1100;
      if (k >= 1) {
        bits.forEach((b) => this.fx.remove(b.m));
        geo.dispose();
        mat.dispose();
        return false;
      }
      bits.forEach((b) => {
        b.v.y -= 3.2 * dt;
        b.m.position.addScaledVector(b.v, dt);
        b.m.rotation.x += b.s * dt;
        b.m.rotation.z += b.s * 0.7 * dt;
      });
      mat.opacity = 1 - k * k;
      return true;
    });
  }

  /* ── board wear: every dart leaves a small hole in the sisal, remembered on this device ── */

  loadHoles() {
    if (this.holes) return this.holes;
    try {
      this.holes = JSON.parse(localStorage.getItem('bullseye:holes') || '[]').filter((h) => Array.isArray(h) && h.length === 2);
    } catch {
      this.holes = [];
    }
    return this.holes;
  }

  addHole(dart) {
    if (dart.x == null || Math.hypot(dart.x, dart.y) > R.doubleOut + 4) return;
    const holes = this.loadHoles();
    holes.push([Math.round(dart.x * 10) / 10, Math.round(dart.y * 10) / 10]);
    if (holes.length > 600) holes.splice(0, holes.length - 600);
    try {
      localStorage.setItem('bullseye:holes', JSON.stringify(holes));
    } catch {
      /* the holes just won't be remembered */
    }
    this.drawHole(holes.at(-1), 1);
    this.faceTex.needsUpdate = true;
  }

  /** One hole: a dark puncture with a tiny lighter lip where the fibres were pushed aside. */
  drawHole([x, y], age) {
    const img = this.faceTex?.image;
    if (!img) return;
    const ctx = img.getContext('2d');
    const S = img.width;
    const k = S / 2 / (BOARD_R / U);
    const cx = S / 2 + x * k;
    const cy = S / 2 + y * k;
    const r = Math.max(1.2, 1.05 * k);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.55 * age;
    ctx.fillStyle = 'rgba(255,240,210,.35)';
    ctx.beginPath();
    ctx.arc(cx + r * 0.25, cy + r * 0.25, r * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(10,6,2,.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  paintHoles() {
    const holes = this.loadHoles();
    holes.forEach((h, i) => this.drawHole(h, 0.35 + 0.65 * (i / Math.max(1, holes.length - 1))));
  }

  /** Start with a fresh board (no holes). */
  clearHoles() {
    this.holes = [];
    try {
      localStorage.removeItem('bullseye:holes');
    } catch {
      /* ignore */
    }
    this.setSkin(this.skinName);
  }

  /**
   * A miss that bounces out: the dart flies in, strikes a wire, kicks back off the
   * board and tumbles to the floor. Purely visual; the score is already a miss.
   */
  bounceOut({ color = '#f4c46b', style, onHit } = {}) {
    const model = buildDart(color, style);
    const holder = new THREE.Group();
    holder.add(model);
    this.dartGroup.add(holder);
    const wires = [R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut];
    const r = wires[Math.floor(Math.random() * wires.length)];
    const a = Math.random() * Math.PI * 2;
    const hit = new THREE.Vector3(Math.cos(a) * r * U, -Math.sin(a) * r * U, 0.02);
    const start = new THREE.Vector3(hit.x * 0.4 + 0.8, hit.y * 0.4 - 2.2, 9.5);
    const t0 = performance.now();
    const IN = 300;
    let bounced = null;
    let last = t0;
    const prev = start.clone();
    const vel = new THREE.Vector3();
    const spin = new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14);
    this.anims.push((now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!bounced) {
        const k = clamp((now - t0) / IN, 0, 1);
        const pos = new THREE.Vector3().lerpVectors(start, hit, k);
        pos.y += 1.1 * 4 * k * (1 - k);
        const v = pos.clone().sub(prev);
        prev.copy(pos);
        holder.position.copy(pos);
        if (v.lengthSq() > 1e-8) holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize().negate());
        model.userData.flights.rotation.y += 0.45;
        if (k >= 1) {
          bounced = now;
          vel.set((Math.random() - 0.5) * 1.4, 0.9 + Math.random() * 0.6, 2.2 + Math.random());
          this.shake = 0.02;
          this.spark(hit);
          onHit?.();
        }
        return true;
      }
      vel.y -= 9.8 * dt;
      holder.position.addScaledVector(vel, dt);
      holder.rotation.x += spin.x * dt;
      holder.rotation.y += spin.y * dt;
      holder.rotation.z += spin.z * dt;
      if (now - bounced > 1100 || holder.position.y < -6) {
        this.dartGroup.remove(holder);
        this.shadowDirty = true;
        return false;
      }
      this.shadowDirty = true;
      return true;
    });
  }

  /** A short metallic spark where a dart strikes a wire. */
  spark(at) {
    const n = 14;
    const pos = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z + 0.01], i * 3);
      vel.push(new THREE.Vector3((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 2.4, Math.random() * 1.6));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ size: 0.03, color: '#fff2c4', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, m);
    this.fx.add(pts);
    const p0 = performance.now();
    this.anims.push((now) => {
      const k = (now - p0) / 380;
      if (k >= 1) {
        this.fx.remove(pts);
        g.dispose();
        m.dispose();
        return false;
      }
      const at2 = g.attributes.position;
      for (let i = 0; i < n; i++) at2.setXYZ(i, at2.getX(i) + vel[i].x * 0.016, at2.getY(i) + vel[i].y * 0.016, at2.getZ(i) + vel[i].z * 0.016);
      at2.needsUpdate = true;
      m.opacity = 1 - k;
      return true;
    });
  }

  clearDarts(animate = true) {
    const old = this.darts;
    this.darts = [];
    old.forEach((d, i) => {
      if (!animate) return this.removeDart(d);
      const t0 = performance.now() + i * 70;
      const from = d.holder.position.clone();
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(d.holder.quaternion).multiplyScalar(1.4);
      this.anims.push((now) => {
        const k = (now - t0) / 320;
        if (k < 0) return true;
        if (k >= 1) {
          this.removeDart(d);
          return false;
        }
        d.holder.position.copy(from).addScaledVector(out, easeOut(k));
        d.holder.scale.setScalar(1 - k * 0.6);
        return true;
      });
    });
  }

  removeDart(d) {
    // Dart geometry and materials are shared, so there is nothing to dispose.
    this.dartGroup.remove(d.holder);
    this.shadowDirty = true;
  }

  showDarts(darts, color, style) {
    this.clearDarts(false);
    darts.forEach((d, i) => this.addDart(d, { animate: false, color, index: i, style }));
    this.shadowDirty = true;
  }

  setHeat() {}

  /** The sisal photo has arrived: redraw the face with it and use it for the surface relief. */
  usePhotoSisal() {
    if (this.dead || !this.faceTex) return;
    const tile = mirroredSisal();
    if (tile && this.bumpTex) {
      const bimg = this.bumpTex.image;
      const bx = bimg.getContext('2d');
      bx.drawImage(tile, 0, 0, bimg.width, bimg.height);
      this.bumpTex.wrapS = this.bumpTex.wrapT = THREE.RepeatWrapping;
      this.bumpTex.repeat.set(452 / 120, 452 / 120);
      this.bumpTex.needsUpdate = true;
      this.faceMat.bumpScale = 2.2;
      this.faceMat.needsUpdate = true;
    }
    this.setSkin(this.skinName);
  }

  destroy() {
    boards.delete(this);
    if (this.stage) this.exitCinema();
    this.cine = null;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.io?.disconnect();
    this.darts.forEach((d) => this.removeDart(d));
    this.dartGroup.clear();
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => {
        Object.values(m).forEach((v) => v?.isTexture && v.dispose());
        m.dispose();
      });
    });
    this.envTex?.dispose();
    this.venueEnv?.dispose();
    this.composer?.dispose?.();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.canvas.remove();
    this.overlay.remove();
    this.host.classList.remove('board3d');
  }
}


/* ───────────── the crowd ───────────── */

/**
 * Tiers of spectators along the arena side wall, seen behind the thrower in
 * the cinematic. Instanced bodies and heads that sway, signs that wave, and
 * phone-camera flashes when they cheer.
 */
/** The arena's big screen: the player's photo or emoji, their name and the moment. */
function jumbotronTexture({ name = '', color = '#f5c46b', avatar = '', title = '', detail = '' }) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paint = (img) => {
    const g = ctx.createLinearGradient(0, 0, 1024, 512);
    g.addColorStop(0, '#05070c');
    g.addColorStop(1, new THREE.Color(color).multiplyScalar(0.35).getStyle());
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    // LED pixel grid
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    for (let y = 0; y < 512; y += 4) ctx.fillRect(0, y, 1024, 1);
    // portrait
    ctx.save();
    ctx.beginPath();
    ctx.arc(250, 256, 170, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(80, 86, 340, 340);
    if (img) {
      const sd = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - sd) / 2, (img.height - sd) / 2, sd, sd, 80, 86, 340, 340);
    } else {
      ctx.font = '200px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(avatar).replace(/<[^>]*>/g, '').trim() || '🎯', 250, 270);
    }
    ctx.restore();
    ctx.strokeStyle = color;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(250, 256, 172, 0, Math.PI * 2);
    ctx.stroke();
    // text
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = '800 38px Rubik, system-ui, sans-serif';
    ctx.fillText(String(title).toUpperCase(), 470, 190, 520);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 120px "Big Shoulders Display", Impact, sans-serif';
    ctx.fillText(String(name).toUpperCase(), 466, 320, 530);
    if (detail) {
      ctx.fillStyle = color;
      ctx.font = '800 46px Rubik, system-ui, sans-serif';
      ctx.fillText(String(detail), 470, 392, 520);
    }
    tex.needsUpdate = true;
  };
  paint(null);
  const src = /<img[^>]+src="([^"]+)"/.exec(avatar)?.[1];
  if (src) {
    const img = new Image();
    img.onload = () => paint(img);
    img.src = src;
  }
  return tex;
}

function buildCrowd({ name = '', color = '#f5c46b' } = {}) {
  const group = new THREE.Group();
  const ROWS = 4;
  const PER = 34;
  const N = ROWS * PER;
  // Dark, low-saturation tones so the stands read as a crowd in the shadows, not as toys.
  const shirts = ['#2a3242', '#3a2730', '#23332d', '#33302a', '#2b2a3d', '#402f22', '#1f2a36', '#3a3a3a'].map((c) => new THREE.Color(c).multiplyScalar(0.6));
  const skin = ['#b9876a', '#8d5d43', '#e0b49a', '#6b4532', '#cf9f84'].map((c) => new THREE.Color(c).multiplyScalar(0.45));

  const bodyGeo = new THREE.CapsuleGeometry(0.21, 0.42, 4, 10);
  const headGeo = new THREE.SphereGeometry(0.15, 14, 10);
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const headMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, N);
  const heads = new THREE.InstancedMesh(headGeo, headMat, N);
  bodies.frustumCulled = heads.frustumCulled = false;

  // Stepped stands
  const standMat = new THREE.MeshStandardMaterial({ color: '#15171c', roughness: 0.85 });
  const people = [];
  for (let r = 0; r < ROWS; r++) {
    const x = 3.7 + r * 1.05;
    const yBase = -3.3 + r * 1.0;
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.25, 26), standMat);
    step.position.set(x, yBase - 0.15, 8);
    group.add(step);
    for (let i = 0; i < PER; i++) {
      const z = -4 + i * 0.72 + (r % 2) * 0.36 + (Math.random() - 0.5) * 0.15;
      const p = {
        x: x + (Math.random() - 0.5) * 0.2,
        y: yBase + 0.25 + Math.random() * 0.08,
        z,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 0.8,
        jump: 0.6 + Math.random() * 0.6,
        lean: (Math.random() - 0.5) * 0.12,
      };
      people.push(p);
      bodies.setColorAt(people.length - 1, shirts[Math.floor(Math.random() * shirts.length)]);
      heads.setColorAt(people.length - 1, skin[Math.floor(Math.random() * skin.length)]);
    }
  }
  group.add(bodies, heads);

  // Signs held above a few heads
  const signTexts = [name ? name.toUpperCase() : 'BULLSEYE', '180!', 'GAME ON', '🎯', name ? `${name.toUpperCase()} ★` : 'ONE MORE!', 'BULLSEYE'];
  const signs = [];
  signTexts.forEach((text, i) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = i % 2 ? '#ffffff' : color;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = i % 2 ? '#111111' : '#111111';
    ctx.font = '900 54px "Big Shoulders Display", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 66, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
    sign.rotation.y = -Math.PI / 2; // facing the camera side (-x)
    const who = people[Math.floor(((i + 0.5) / signTexts.length) * PER) + PER * (i % ROWS)];
    signs.push({ mesh: sign, who, phase: Math.random() * 6 });
    group.add(sign);
  });

  // Phone-camera flashes
  const flashGeo = new THREE.BufferGeometry();
  const FL = 40;
  const fpos = new Float32Array(FL * 3);
  flashGeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const flashMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const flashes = new THREE.Points(flashGeo, flashMat);
  flashes.frustumCulled = false;
  group.add(flashes);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const shoulders = new THREE.Vector3(1, 1, 1.35); // broader across the shoulders (z faces the camera)
  let cheerUntil = 0;
  let cheerLevel = 0;

  return {
    group,
    cheer(level = 1) {
      cheerLevel = level;
      cheerUntil = performance.now() + 2200 + level * 1200;
    },
    update(t) {
      const now = performance.now();
      const excite = now < cheerUntil ? cheerLevel * Math.min(1, (cheerUntil - now) / 900) : 0;
      people.forEach((p, i) => {
        const hop = excite ? Math.max(0, Math.sin(t * (6 + p.speed * 3) + p.phase)) * 0.28 * p.jump * excite : 0;
        const sway = Math.sin(t * p.speed + p.phase) * (0.04 + excite * 0.08);
        const y = p.y + hop + Math.sin(t * p.speed * 1.3 + p.phase) * 0.015;
        e.set(sway, 0, p.lean + sway * 0.5);
        q.setFromEuler(e);
        m.compose(v.set(p.x, y + 0.42, p.z), q, shoulders);
        bodies.setMatrixAt(i, m);
        m.compose(v.set(p.x + Math.sin(sway) * 0.1, y + 0.92, p.z + p.lean * 0.4), q, one);
        heads.setMatrixAt(i, m);
      });
      bodies.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      signs.forEach((sg) => {
        const p = sg.who;
        const wave = Math.sin(t * (2 + excite * 6) + sg.phase) * (0.12 + excite * 0.25);
        const hop = excite ? Math.max(0, Math.sin(t * 7 + sg.phase)) * 0.25 * excite : 0;
        sg.mesh.position.set(p.x - 0.05, p.y + 1.55 + hop, p.z);
        sg.mesh.rotation.x = wave;
      });
      // camera flashes sparkle while they cheer
      flashMat.opacity = excite ? 0.9 : 0;
      if (excite) {
        for (let i = 0; i < FL; i++) {
          if (Math.random() < 0.25) {
            const p = people[Math.floor(Math.random() * people.length)];
            fpos.set([p.x - 0.25, p.y + 1.1, p.z], i * 3);
          } else fpos.set([0, -99, 0], i * 3);
        }
        flashGeo.attributes.position.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) {
          o.material.map?.dispose?.();
          o.material.dispose?.();
        }
      });
    },
  };
}
