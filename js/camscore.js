// BULLSEYE — camera scoring. A phone on a stand films the real board; this
// module finds each new dart and works out where its point went in.
//
// Calibration: the player taps the middle of four doubles (20, 6, 3, 11) on the
// camera image. That gives a homography from the image to the board's face, so
// a camera at any angle maps to true board millimetres.
//
// Detection: every frame is compared with a reference picture of the board.
// When something changes and then holds still, the new blob is examined:
//   a dart-sized, elongated blob  → a new dart; its thin end is the point;
//   most of the board changed     → darts pulled out (or someone in front);
//   a few pixels                  → noise, folded into the reference.
import { SECTORS, R as ENGINE_R, makeDart } from './engine.js';

/* ───────────── geometry ───────────── */

/** Real board dimensions (mm, from the centre): the scoring rings and the edge of the number ring. */
export const REAL = { bull: 6.35, outerBull: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170, edge: 225 };

/** Where the four calibration taps go: the middle of double 20, 6, 3 and 11. */
const MID_DOUBLE = (REAL.doubleIn + REAL.doubleOut) / 2;
export const CAL_POINTS = [
  { label: 'D20', x: 0, y: -MID_DOUBLE },
  { label: 'D6', x: MID_DOUBLE, y: 0 },
  { label: 'D3', x: 0, y: MID_DOUBLE },
  { label: 'D11', x: -MID_DOUBLE, y: 0 },
];

/** Solve A·x = b (n×n) by Gaussian elimination with partial pivoting. */
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** The homography taking four source points to four destination points ([[x,y]…]). */
export function homography(src, dst) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

export function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function invertH(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d];
  return inv.map((v) => v / det);
}

/** Calibration from the four taps (image pixels, in CAL_POINTS order): image→board and board→image. */
export function calibrate(taps) {
  const toBoard = homography(taps, CAL_POINTS.map((p) => [p.x, p.y]));
  if (!toBoard) return null;
  const toImage = invertH(toBoard);
  return toImage ? { toBoard, toImage, taps } : null;
}

/** Score a point on the real board (mm from the centre, y down). */
export function scoreReal(x, y) {
  const r = Math.hypot(x, y);
  if (r <= REAL.bull) return { value: 25, mult: 2 };
  if (r <= REAL.outerBull) return { value: 25, mult: 1 };
  if (r > REAL.doubleOut) return { value: 0, mult: 0 };
  const a = ((Math.atan2(y, x) * 180) / Math.PI + 90 + 9 + 360) % 360;
  const value = SECTORS[Math.floor(a / 18) % 20];
  const mult = r >= REAL.trebleIn && r <= REAL.trebleOut ? 3 : r >= REAL.doubleIn ? 2 : 1;
  return { value, mult };
}

/**
 * Real millimetres → the game's own board coordinates. The game draws slightly
 * wider beds than a real board, so map ring by ring: a dart on the treble wire
 * stays on the treble wire.
 */
export function toEngine(x, y) {
  const r = Math.hypot(x, y);
  if (!r) return { x: 0, y: 0 };
  const real = [0, REAL.bull, REAL.outerBull, REAL.trebleIn, REAL.trebleOut, REAL.doubleIn, REAL.doubleOut, REAL.edge];
  const eng = [0, ENGINE_R.bull, ENGINE_R.outerBull, ENGINE_R.trebleIn, ENGINE_R.trebleOut, ENGINE_R.doubleIn, ENGINE_R.doubleOut, 236];
  let m;
  if (r >= REAL.edge) m = 236 + (r - REAL.edge);
  else {
    const i = real.findIndex((v, j) => r >= v && r < real[j + 1]);
    m = eng[i] + ((r - real[i]) / (real[i + 1] - real[i])) * (eng[i + 1] - eng[i]);
  }
  return { x: (x / r) * m, y: (y / r) * m };
}

/** A dart for the game from a point on the real board. */
export function dartAt(x, y) {
  const { value, mult } = scoreReal(x, y);
  const e = toEngine(x, y);
  return makeDart(value, mult, Math.round(e.x * 10) / 10, Math.round(e.y * 10) / 10);
}

/* ───────────── blobs ───────────── */

/** Connected components (8-neighbour, so thin diagonal needles hold together) of a 0/1 mask; largest first. */
export function components(mask, w, h, minSize = 1) {
  const seen = new Uint8Array(w * h);
  const out = [];
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    const comp = [];
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop();
      comp.push(p);
      const x = p % w;
      const l = x > 0;
      const r = x < w - 1;
      const nb = [l ? p - 1 : -1, r ? p + 1 : -1, p - w, p + w, l ? p - w - 1 : -1, r ? p - w + 1 : -1, l ? p + w - 1 : -1, r ? p + w + 1 : -1];
      for (const q of nb) {
        if (q < 0 || q >= w * h || seen[q] || !mask[q]) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (comp.length >= minSize) out.push(comp);
  }
  return out.sort((a, b) => b.length - a.length);
}

/**
 * Shape of a blob: its main axis, how elongated it is, and its two ends.
 * The point of a dart is the thin end; the flights make the other end wide.
 */
export function blobShape(pix, w) {
  const n = pix.length;
  let mx = 0;
  let my = 0;
  for (const p of pix) {
    mx += p % w;
    my += (p / w) | 0;
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pix) {
    const dx = (p % w) - mx;
    const dy = ((p / w) | 0) - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  sxx /= n;
  syy /= n;
  sxy /= n;
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l2 = Math.max(1e-6, tr - l1);
  let ax = sxy;
  let ay = l1 - sxx;
  if (Math.abs(ax) + Math.abs(ay) < 1e-9) [ax, ay] = sxx >= syy ? [1, 0] : [0, 1];
  const norm = Math.hypot(ax, ay);
  ax /= norm;
  ay /= norm;
  // project every pixel on the axis; look at the spread across the axis near each end
  const proj = pix.map((p) => ((p % w) - mx) * ax + (((p / w) | 0) - my) * ay);
  const perp = pix.map((p) => -((p % w) - mx) * ay + (((p / w) | 0) - my) * ax);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of proj) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const len = hi - lo || 1;
  const band = Math.max(2, len * 0.18);
  const spread = (near) => {
    let s = 0;
    let s2 = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (Math.abs(proj[i] - near) <= band) {
        s += perp[i];
        s2 += perp[i] * perp[i];
        k++;
      }
    }
    return k ? Math.sqrt(Math.max(0, s2 / k - (s / k) ** 2)) + k / band / 50 : 0;
  };
  const wLo = spread(lo);
  const wHi = spread(hi);
  // the pixels right at each end
  const endAt = (at) => {
    let tx = 0;
    let ty = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (Math.abs(proj[i] - at) <= 1.5) {
        tx += pix[i] % w;
        ty += (pix[i] / w) | 0;
        k++;
      }
    }
    return [tx / k, ty / k];
  };
  const ends = [
    { at: endAt(lo), width: wLo },
    { at: endAt(hi), width: wHi },
  ];
  const thin = wLo <= wHi ? 0 : 1;
  return {
    size: n,
    elongation: Math.sqrt(l1 / l2),
    length: len,
    ends,
    tip: ends[thin].at,
    tail: ends[1 - thin].at,
    // how sure the widths are about which end is the point (1 = no idea)
    widthRatio: (ends[1 - thin].width + 0.05) / (ends[thin].width + 0.05),
    thinEnd: ends[thin].width,
    wideEnd: ends[1 - thin].width,
  };
}

/** A shadow darkens what is under it evenly in all three colours; a dart changes the colour. */
function isShadow(F, Rf, i, below = 0.93) {
  const r0 = (F[i] + 6) / (Rf[i] + 6);
  const r1 = (F[i + 1] + 6) / (Rf[i + 1] + 6);
  const r2 = (F[i + 2] + 6) / (Rf[i + 2] + 6);
  const hi = Math.max(r0, r1, r2);
  return hi < below && hi - Math.min(r0, r1, r2) < 0.14;
}

/* ───────────── the detector ───────────── */

const WORK_W = 480; // frames are analysed at this width before calibration (whole picture)
const WORK_BOARD = 640; // once calibrated, only the board is analysed, up to this many pixels across
const TUNED_R = 125; // the board radius in work pixels the thresholds below were tuned at
// darts stick out of the board: from the side, the body of a dart near the rim shows past it
const LOOK_PAST = 100; // mm past the board's edge that are watched

/**
 * Watches frames (ImageData-like {data, width, height} at the work size) and reports darts.
 * Kept free of the DOM so it can be fed from a camera, a video file or a test.
 *   onDart(dart, info) — a new dart; info has the image tip for drawing
 *   onClear()          — the darts were pulled out
 *   onState(s)         — 'watching' | 'moving' | 'blocked'
 */
export class DartDetector {
  constructor({ cal, scale = 1, onDart, onClear, onState } = {}) {
    this.cal = cal; // calibration in camera-pixel units
    this.scale = scale; // camera pixels per work pixel
    this.offset = [0, 0]; // where the analysed part of the picture starts, in camera pixels
    this.k = 1; // how many work pixels stand for one at the tuned size (set with the board mask)
    this.onDart = onDart;
    this.onClear = onClear;
    this.onState = onState;
    this.ref = null; // reference frame (the board as it stands)
    this.empty = null; // the board with no darts, for spotting a clear-out
    this.prev = null;
    this.still = 0;
    this.changed = false;
    this.darts = 0;
    this.blockedFor = 0;
    this.state = 'watching';
    // from one camera, every dart in the board leans the same way (point → flights)
    this.lean = [0, 0];
    this.leanN = 0;
    this.seen = []; // the darts in the board: their pixels and how the board looked there before each one
    this.warm = 0; // steady frames so far, before the first picture of the board is taken
  }

  /** Pick the point of a dart: by its thin end, or by the lean of the darts before it when that is clearer. */
  pointOf(shape) {
    const [a, b] = shape.ends;
    const dir = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
    const len = Math.hypot(...dir) || 1;
    // the flights quiver for a moment after the dart sticks; the point does not move
    const q = [this.quiver(a.at), this.quiver(b.at)];
    shape.quiver = q;
    const quiverSays = Math.max(...q) > 0.6 && Math.max(...q) > Math.min(...q) * 2 ? (q[0] > q[1] ? b.at : a.at) : null;
    // the point is always in the board; an end cut off by the edge of the board (flights sticking
    // out past it) looks thin but is the back of the dart
    const cut = [this.atEdge(a.at), this.atEdge(b.at)];
    const edgeSays = cut[0] !== cut[1] ? (cut[0] ? b.at : a.at) : null;
    // where the camera stands says which way the back of a dart shows (when the camera is clearly to one side)
    const geoSays = this.geoSays(shape, dir, len);
    shape.geo = geoSays ? (geoSays === a.at ? 'a' : 'b') : '';
    if (edgeSays) return edgeSays;
    if (geoSays && (!this.leanN || this.geoStrong)) {
      // a learned lean that goes against the camera's geometry was learned from a misread dart: forget it
      if (this.leanN) {
        const cosL = (dir[0] * this.lean[0] + dir[1] * this.lean[1]) / (len * (Math.hypot(...this.lean) || 1));
        if ((cosL > 0 ? a.at : b.at) !== geoSays && Math.abs(cosL) > 0.6) {
          this.lean = [0, 0];
          this.leanN = 0;
        }
      }
      return geoSays;
    }
    if (this.leanN >= 2 || (this.leanN >= 1 && !edgeSays)) {
      const L = Math.hypot(...this.lean) || 1;
      const cos = (dir[0] * this.lean[0] + dir[1] * this.lean[1]) / (len * L);
      // once two clear darts agree on the lean it decides; after just one, very clear widths can overrule it
      // (flights seen edge-on can look thinner than the point, so a dart lined up almost exactly with the lean follows it)
      const trust = this.leanN >= 2 ? Math.abs(cos) > 0.6 : Math.abs(cos) > 0.9 || (Math.abs(cos) > 0.45 && shape.widthRatio < 2.6);
      if (trust) {
        const byLean = cos > 0 ? a.at : b.at;
        // a wrong first dart can teach the wrong lean: two very clear darts in a row against it turn it round
        if (shape.widthRatio > 3 && Math.abs(cos) > 0.6) {
          if (byLean !== shape.tip) this.contra = (this.contra ?? 0) + 1;
          else this.contra = 0;
          if (this.contra >= 2) {
            this.lean = [-this.lean[0], -this.lean[1]];
            this.leanN = 1;
            this.contra = 0;
            return shape.tip;
          }
        }
        return byLean;
      }
    }
    if (edgeSays) return edgeSays;
    if (quiverSays) return quiverSays;
    return shape.tip;
  }

  /** The camera's geometry on this dart: the end the back of the dart should not be at, when clear. */
  geoSays(shape, dir, len) {
    this.geoStrong = false;
    if (!this.geo) return null;
    const mid = this.toCam((shape.ends[0].at[0] + shape.ends[1].at[0]) / 2, (shape.ends[0].at[1] + shape.ends[1].at[1]) / 2);
    const [bx, by] = applyH(this.cal.toBoard, ...mid);
    const sh = this.geo.shift(bx, by, 100);
    if (!sh) return null;
    const sw = [sh[0] / this.scale, sh[1] / this.scale]; // in work pixels
    const m = Math.hypot(...sw);
    if (!m) return null;
    const cos = (dir[0] * sw[0] + dir[1] * sw[1]) / (len * m);
    // how much the back of a dart moves sideways compared to the dart's length in the picture
    const strength = Math.min(1, m / Math.max(len, 1)) * (this.geo.measured ? 1 : 0.4);
    const sure = strength * Math.abs(cos);
    if (sure < 0.45) return null;
    this.geoStrong = sure > 0.6;
    // the back of the dart (tail) lies along the shift from the point: a→b with the shift means a is the point
    return cos > 0 ? shape.ends[0].at : shape.ends[1].at;
  }

  /** Is this point at the edge of the analysed board area? */
  atEdge([x, y]) {
    const r = Math.max(2, Math.round(2.5 * this.k));
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const px = Math.round(x + dx);
        const py = Math.round(y + dy);
        if (px < 0 || py < 0 || px >= this.w || py >= this.h || !this.mask[py * this.w + px]) return true;
      }
    return false;
  }

  /** How much the picture moved around a point in the last few frames. */
  quiver([x, y]) {
    if (!this.motionMap) return 0;
    let s = 0;
    let n = 0;
    const r = Math.max(2, Math.round(4 * this.k));
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const px = Math.round(x + dx);
        const py = Math.round(y + dy);
        if (px < 0 || py < 0 || px >= this.w || py >= this.h) continue;
        s += this.motionMap[py * this.w + px];
        n++;
      }
    return n ? s / n : 0;
  }

  /**
   * The silver barrel and needle barely show against cream sisal, so the blob often stops
   * short of the point. Walk on along the dart from that end while there is still a faint
   * change (small gaps allowed); the point is where the dart really ends.
   */
  followNeedle(end, shape, frame) {
    const other = shape.ends.find((e) => e.at !== end)?.at ?? shape.tail;
    let dx = end[0] - other[0];
    let dy = end[1] - other[1];
    const n = Math.hypot(dx, dy) || 1;
    dx /= n;
    dy /= n;
    const { w, h } = this;
    const F = frame.data;
    const Rf = this.ref.data;
    const dAt = (p) => {
      const i = p * 4;
      return Math.max(Math.abs(F[i] - Rf[i]), Math.abs(F[i + 1] - Rf[i + 1]), Math.abs(F[i + 2] - Rf[i + 2]));
    };
    // how much the board itself flickers around the dart: the walk has to stay above that
    const noise = [];
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      for (const rr of [shape.length * 0.7, shape.length * 0.9]) {
        const px = Math.round((end[0] + other[0]) / 2 + Math.cos(ang) * rr);
        const py = Math.round((end[1] + other[1]) / 2 + Math.sin(ang) * rr);
        if (px >= 0 && py >= 0 && px < w && py < h && this.mask[py * w + px]) noise.push(dAt(py * w + px));
      }
    }
    noise.sort((a, b) => a - b);
    const thr = Math.max(15, (noise[Math.floor(noise.length * 0.75)] ?? 0) * 1.6);
    const faint = (x, y) => {
      for (let o = -1.5 * this.k; o <= 1.5 * this.k + 1e-6; o += 0.75 * this.k) {
        const px = Math.round(x - dy * o);
        const py = Math.round(y + dx * o);
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const p = py * w + px;
        if (!this.mask[p]) continue;
        if (dAt(p) <= thr) continue;
        const i = p * 4;
        // a needle is silver-grey over any colour; a strongly coloured change is the board, not the dart
        const sat = Math.max(F[i], F[i + 1], F[i + 2]) - Math.min(F[i], F[i + 1], F[i + 2]);
        if (sat < 48 && !isShadow(F, Rf, i, 0.975)) return true;
      }
      return false;
    };
    let last = 0;
    let gap = 0;
    const reach = Math.max(6 * this.k, shape.length * 1.1);
    for (let t = 1; t <= reach; t += 0.5) {
      if (faint(end[0] + dx * t, end[1] + dy * t)) {
        last = t;
        gap = 0;
      } else if ((gap += 0.5) > 3 * this.k) break;
    }
    return [end[0] + dx * last, end[1] + dy * last];
  }

  /** Learn the lean only from clear darts: long ones whose ends are clearly different, or that agree with it. */
  learnLean(tip, shape) {
    const tail = shape.ends.find((e) => e.at !== tip)?.at ?? shape.tail;
    const v = [tail[0] - tip[0], tail[1] - tip[1]];
    const n = Math.hypot(...v);
    if (!n) return;
    const u = [v[0] / n, v[1] / n];
    const L = Math.hypot(...this.lean);
    const agrees = L > 0 && (u[0] * this.lean[0] + u[1] * this.lean[1]) / L > 0.5;
    if (shape.elongation < (agrees ? 1.8 : 2.2)) return;
    if (this.leanN && !agrees && shape.widthRatio < 2.6) return;
    const quiverAgrees = shape.quiver && Math.max(...shape.quiver) > 0.6;
    if (!this.leanN && shape.widthRatio < 1.3 && !quiverAgrees && shape.elongation < 4) return;
    const k = this.leanN ? 0.3 : 1;
    const nx = this.lean[0] * (1 - k) + u[0] * k;
    const ny = this.lean[1] * (1 - k) + u[1] * k;
    const nn = Math.hypot(nx, ny) || 1;
    this.lean = [nx / nn, ny / nn];
    this.leanN++;
  }

  /** Which work pixels are on the board, and where they are on it. */
  buildMask(w, h) {
    this.w = w;
    this.h = h;
    this.mask = new Uint8Array(w * h);
    let count = 0;
    let board = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [bx, by] = applyH(this.cal.toBoard, ...this.toCam(x, y));
        const r = Math.hypot(bx, by);
        if (r <= REAL.edge + LOOK_PAST - 10) {
          this.mask[y * w + x] = 1;
          count++;
          if (r <= REAL.edge - 10) board++;
        }
      }
    this.maskCount = count;
    this.boardCount = board;
    this.k = Math.max(0.5, Math.sqrt(board / Math.PI) / TUNED_R);
    this.geo = this.view ? standOff(this.cal, this.view[0], this.view[1]) : null;
  }

  /** A work pixel in camera pixels. */
  toCam(x, y) {
    return [this.offset[0] + x * this.scale, this.offset[1] + y * this.scale];
  }

  setState(s) {
    if (s === this.state) return;
    this.state = s;
    this.onState?.(s);
  }

  /** Per-pixel change between two frames (largest channel difference), on the board only. */
  diff(a, b, thr) {
    const out = new Uint8Array(this.w * this.h);
    let n = 0;
    const A = a.data;
    const B = b.data;
    for (let i = 0, p = 0; p < out.length; p++, i += 4) {
      if (!this.mask[p]) continue;
      const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
      if (d > thr) {
        out[p] = 1;
        n++;
      }
    }
    return { map: out, n };
  }

  /** Remove single stray pixels (camera noise) from a change map. */
  clean(map) {
    const { w, h } = this;
    const out = new Uint8Array(map.length);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!map[p]) continue;
        const nb = map[p - 1] + map[p + 1] + map[p - w] + map[p + w] + map[p - w - 1] + map[p - w + 1] + map[p + w - 1] + map[p + w + 1];
        if (nb >= 2) out[p] = 1;
      }
    return out;
  }

  copy(f) {
    return { data: new Uint8ClampedArray(f.data), width: f.width, height: f.height };
  }

  /** Feed one frame. */
  push(frame) {
    if (!this.mask || this.w !== frame.width || this.h !== frame.height) this.buildMask(frame.width, frame.height);
    if (this.ref && (this.ref.width !== frame.width || this.ref.height !== frame.height)) {
      this.ref = null; // the picture changed size: start again
      this.prev = null;
      this.seen = [];
    }
    if (!this.ref) {
      // the first picture of the board is taken only once it holds still (no hand passing in front)
      const steady = this.prev && this.prev.width === frame.width && this.prev.height === frame.height && this.diff(frame, this.prev, 28).n < this.boardCount * 0.002;
      this.warm = steady ? this.warm + 1 : 0;
      this.prev = this.copy(frame);
      if (this.warm < 4) return;
      this.ref = this.copy(frame);
      this.empty = this.copy(frame);
      return;
    }
    const m = this.diff(frame, this.prev, 14);
    const motion = this.diff(frame, this.prev, 28).n;
    this.prev = this.copy(frame);
    // where things moved lately (decaying): quivering flights show up here, a stuck point does not
    if (!this.motionMap || this.motionMap.length !== m.map.length) this.motionMap = new Float32Array(m.map.length);
    for (let i = 0; i < m.map.length; i++) this.motionMap[i] = this.motionMap[i] * 0.6 + m.map[i];
    // a dart far away is only a few hundred pixels: any change that size counts (the noise is far below 28)
    const moving = motion > Math.max(10 * this.k * this.k, this.boardCount * 0.0005);
    if (moving) {
      this.still = 0;
      this.changed = true;
      this.setState('moving');
      return;
    }
    this.still++;
    if (this.still < 3) return; // wait until things hold still (flights stop quivering)
    if (this.pending && --this.pending.wait <= 0) this.confirm(this.matchLight(frame));
    if (!this.changed) {
      if (this.still % 30 === 0) this.blend(frame); // follow slow light changes
      return;
    }
    this.settle(frame);
  }

  /** Things have stopped moving after a change: what changed? */
  settle(raw) {
    const frame = this.matchLight(raw);
    this.confirm(frame); // a dart still waiting to be confirmed is settled first
    if (this.darts) {
      // the darts were pulled out: the board looks like the empty board again
      const vsEmpty = this.diff(frame, this.empty, 34).n / this.boardCount;
      const vsRefNow = this.diff(frame, this.ref, 34).n / this.boardCount;
      if (vsEmpty < 0.004 && vsRefNow > 0.003 && vsEmpty < vsRefNow * 0.35) {
        this.darts = 0;
        this.seen = [];
        this.ref = this.copy(frame);
        this.changed = false;
        this.blockedFor = 0;
        this.setState('watching');
        this.onClear?.();
        return;
      }
    }
    const vsRef = this.clean(this.diff(frame, this.ref, 34).map);
    let n = 0;
    for (let p = 0; p < vsRef.length; p++) n += vsRef[p];
    const frac = n / this.boardCount;
    this.trace?.('settle', { frac: +frac.toFixed(4), darts: this.darts });
    if (frac > 0.12) {
      // most of the board looks different: darts pulled, or someone standing in front
      const vsEmpty = this.diff(frame, this.empty, 34).n / this.boardCount;
      if (this.darts && vsEmpty < 0.02) {
        this.darts = 0;
        this.seen = [];
        this.ref = this.copy(frame);
        this.changed = false;
        this.setState('watching');
        this.onClear?.();
        return;
      }
      this.blockedFor++;
      this.setState('blocked');
      if (this.blockedFor > 40) {
        // it stayed like this: the camera or the light moved; start again from here
        this.ref = this.copy(frame);
        if (!this.darts) this.empty = this.copy(frame);
        this.blockedFor = 0;
        this.changed = false;
        this.setState('watching');
      }
      return;
    }
    this.blockedFor = 0;
    this.changed = false;
    this.setState('watching');
    // darts pulled out: their spots changed back; a dart thrown in the same moment is still looked for
    const gone = this.pulled(frame);
    for (const d of gone) for (const p of d.pix) vsRef[p] = 0;
    const k2 = this.k * this.k;
    const comps = components(vsRef, this.w, this.h, Math.round(12 * k2));
    const minDart = Math.max(14 * k2, this.boardCount * 0.00035);
    const blob = comps[0];
    if (!blob || blob.length < minDart) {
      this.trace?.('small', { blob: blob?.length ?? 0, minDart });
      this.rest(frame, gone);
      return;
    }
    // a dart can come out in pieces (barrel and flights): take the pieces near the biggest one.
    // Its shadow falls by the point and would make that end look wide, so leave shadow out.
    const pieces = this.near(comps, blob);
    const body = this.withoutShadow(pieces, frame);
    const shape = blobShape(body.length >= minDart * 0.6 ? body : pieces, this.w);
    if (shape.elongation < 1.4 && shape.size < minDart * 3) {
      this.trace?.('blobby', { size: shape.size, el: shape.elongation });
      this.rest(frame, gone);
      return;
    }
    // the camera refocusing or re-exposing changes the whole board a little: a big round change,
    // or one far longer than a dart, is the picture changing, not a dart landing
    const mm = shape.ends.map((e) => applyH(this.cal.toBoard, ...this.toCam(e.at[0], e.at[1])));
    const lengthMM = Math.hypot(mm[0][0] - mm[1][0], mm[0][1] - mm[1][1]);
    // an arm, a hand or a big shadow is far bigger than a dart (one with its flights face-on is under 3000 mm²)
    const mmPerPx = (REAL.edge - 10) / Math.sqrt(this.boardCount / Math.PI);
    const areaMM = shape.size * mmPerPx * mmPerPx;
    if ((shape.size > this.boardCount * 0.03 && shape.elongation < 1.8) || lengthMM > 300 || areaMM > 6000) {
      this.trace?.('global', { size: shape.size, el: shape.elongation, lengthMM: Math.round(lengthMM), mask: this.boardCount });
      // usually passing (the focus comes back): keep the last good picture of the board, so a dart
      // that lands meanwhile is still seen against it. Only a change that stays is the new normal.
      this.globalFor = (this.globalFor ?? 0) + 1;
      if (gone.length) this.rest(frame, gone);
      else if (this.globalFor >= 3) {
        this.globalFor = 0;
        this.ref = this.copy(frame);
        if (!this.darts) this.empty = this.copy(frame);
      }
      return;
    }
    this.globalFor = 0;
    const end = this.pointOf(shape);
    this.learnLean(end, shape);
    const tip = this.followNeedle(end, shape, frame);
    if (this.debug) this.debug({ frame: this.copy(frame), before: this.copy(this.ref), pieces, body, shape: { ...shape, tip, end }, w: this.w, h: this.h, scale: this.scale, offset: [...this.offset], k: this.k, lean: [...this.lean], leanN: this.leanN });
    const [ix, iy] = this.toCam(tip[0], tip[1]);
    const [bx, by] = applyH(this.cal.toBoard, ix, iy);
    // remember how the board looked under this dart, to know when it is pulled out again
    const R0 = this.ref.data;
    const under = new Uint8ClampedArray(pieces.length * 3);
    pieces.forEach((p, j) => {
      under[j * 3] = R0[p * 4];
      under[j * 3 + 1] = R0[p * 4 + 1];
      under[j * 3 + 2] = R0[p * 4 + 2];
    });
    // a dart stays; a hand or an arm moves on: report it once it is still there a moment later
    const now = new Uint8ClampedArray(pieces.length * 3);
    pieces.forEach((p, j) => {
      now[j * 3] = frame.data[p * 4];
      now[j * 3 + 1] = frame.data[p * 4 + 1];
      now[j * 3 + 2] = frame.data[p * 4 + 2];
    });
    this.pending = { wait: 3, pix: pieces, under, now, frame: this.copy(frame), dart: dartAt(bx, by), info: { image: [ix, iy], board: [bx, by], shape } };
  }

  /** The dart found a moment ago: still there (report it) or gone (it was a hand passing)? */
  confirm(frame) {
    const pd = this.pending;
    if (!pd) return;
    this.pending = null;
    const F = frame.data;
    let same = 0;
    pd.pix.forEach((p, j) => {
      const i = p * 4;
      if (Math.max(Math.abs(F[i] - pd.now[j * 3]), Math.abs(F[i + 1] - pd.now[j * 3 + 1]), Math.abs(F[i + 2] - pd.now[j * 3 + 2])) < 30) same++;
    });
    if (same / pd.pix.length < 0.6) {
      this.trace?.('gone', { same: +(same / pd.pix.length).toFixed(2) });
      return;
    }
    this.seen.push({ pix: pd.pix, under: pd.under });
    this.ref = pd.frame; // the board as it was with this dart in (anything newer is still to be looked at)
    this.darts++;
    this.onDart?.(pd.dart, pd.info);
  }

  /**
   * Darts pulled out one at a time (or all at once): where a dart was, the board looks the way
   * it did before that dart landed. When the last one is out, the turn is cleared.
   */
  pulled(frame) {
    if (!this.seen.length) return [];
    const F = frame.data;
    const back = this.seen.filter(({ pix, under }) => {
      let same = 0;
      pix.forEach((p, j) => {
        const i = p * 4;
        if (Math.max(Math.abs(F[i] - under[j * 3]), Math.abs(F[i + 1] - under[j * 3 + 1]), Math.abs(F[i + 2] - under[j * 3 + 2])) < 30) same++;
      });
      return same / pix.length > 0.7;
    });
    if (!back.length) return [];
    this.trace?.('pulled', { n: back.length, left: this.seen.length - back.length });
    // several out at once is the player clearing the board (also of anything misread before)
    this.seen = back.length >= 2 ? [] : this.seen.filter((d) => !back.includes(d));
    this.darts = Math.max(0, this.darts - back.length);
    if (!this.seen.length) {
      this.darts = 0;
      this.onClear?.();
    }
    return back;
  }

  /** Nothing new landed: take the board as it is now (after darts were pulled), or fold it in gently. */
  rest(frame, gone) {
    if (!gone.length) return this.blend(frame);
    this.ref = this.copy(frame);
    if (!this.seen.length) this.empty = this.copy(frame);
  }

  /** Pixels that are the dart itself: a shadow only darkens the board, evenly in all three colours. */
  withoutShadow(pix, frame) {
    const F = frame.data;
    const Rf = this.ref.data;
    return pix.filter((p) => !isShadow(F, Rf, p * 4));
  }

  /** The biggest blob plus any smaller ones close to it (a dart split by a wire). */
  near(comps, main) {
    const w = this.w;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of main) {
      const x = p % w;
      const y = (p / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const pad = Math.max(6 * this.k, Math.max(x1 - x0, y1 - y0) * 0.6);
    const out = [...main];
    // changes on darts already in the board (a flight knocked, a shadow moved) are not this dart
    const old = new Set();
    for (const d of this.seen) for (const p of d.pix) old.add(p);
    // a piece belongs to this dart when any part of it comes close (the barrel of a dart seen from
    // the side often shows as a separate line, starting far from the flights)
    for (const c of comps.slice(1)) {
      if (old.size && c.filter((p) => old.has(p)).length > c.length * 0.4) continue;
      const step = Math.max(1, Math.floor(c.length / 60));
      for (let j = 0; j < c.length; j += step) {
        const x = c[j] % w;
        const y = (c[j] / w) | 0;
        if (x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad) {
          out.push(...c);
          break;
        }
      }
    }
    return out;
  }

  /**
   * Phones change exposure and white balance on their own (an arm comes into view, a light goes on):
   * bring the frame's overall brightness per colour back to the reference's before comparing.
   */
  matchLight(frame) {
    if (!this.ref) return frame;
    const F = frame.data;
    const Rf = this.ref.data;
    const sf = [0, 0, 0];
    const sr = [0, 0, 0];
    for (let p = 0; p < this.mask.length; p += 5) {
      if (!this.mask[p]) continue;
      const i = p * 4;
      for (let c = 0; c < 3; c++) {
        sf[c] += F[i + c];
        sr[c] += Rf[i + c];
      }
    }
    const g = sr.map((v, c) => (sf[c] ? v / sf[c] : 1));
    if (g.every((v) => Math.abs(v - 1) < 0.025) || g.some((v) => v < 0.6 || v > 1.6)) return frame;
    const out = new Uint8ClampedArray(F.length);
    for (let i = 0; i < F.length; i += 4) {
      out[i] = F[i] * g[0];
      out[i + 1] = F[i + 1] * g[1];
      out[i + 2] = F[i + 2] * g[2];
      out[i + 3] = 255;
    }
    return { data: out, width: frame.width, height: frame.height };
  }

  /** Fold the current frame gently into the reference. */
  blend(frame) {
    const R = this.ref.data;
    const F = frame.data;
    for (let i = 0; i < R.length; i++) R[i] = (R[i] * 3 + F[i]) >> 2;
  }

  /** The player pulled the darts or the turn moved on: take the board as it is now. */
  reset({ empty = false } = {}) {
    if (this.prev) {
      this.ref = this.copy(this.prev);
      if (empty) this.empty = this.copy(this.prev);
    }
    this.darts = empty ? 0 : this.darts;
    if (empty) this.seen = [];
    this.pending = null;
    this.changed = false;
  }
}

/* ───────────── the camera ───────────── */

/**
 * Open a back camera: the one asked for (a lens picked by the player), else the default back
 * camera. Asks for full HD so a camera standing well back still sees the board in detail.
 */
export async function openCamera(video, { deviceId = null } = {}) {
  const want = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { ...want, deviceId: { exact: deviceId } } : { ...want, facingMode: { ideal: 'environment' } } });
  } catch (e) {
    if (!deviceId || e?.name === 'NotAllowedError') throw e;
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...want, facingMode: { ideal: 'environment' } } }); // that lens is gone
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  return stream;
}

/** What kind of lens a camera is, from its name: 'tele' | 'ultra' | 'wide' | 'front'. */
export function lensKind(label = '') {
  const l = label.toLowerCase();
  if (/front|user|facing front|selfie|face ?time/.test(l)) return 'front';
  if (/tele/.test(l)) return 'tele';
  if (/ultra/.test(l)) return 'ultra';
  return 'wide';
}

/** The back cameras (lenses) this phone offers, once camera access is allowed: [{ id, label, kind }]. */
export async function listLenses() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((d) => d.kind === 'videoinput' && d.deviceId)
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}`, kind: lensKind(d.label) }))
      .filter((d) => d.kind !== 'front');
  } catch {
    return [];
  }
}

/** The camera's own optical/digital zoom, if the browser lets a page set it: { min, max, step, value } or null. */
export function zoomRange(stream) {
  const track = stream?.getVideoTracks?.()[0];
  const caps = track?.getCapabilities?.();
  if (!caps?.zoom || !(caps.zoom.max > caps.zoom.min)) return null;
  return { min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1, value: track.getSettings?.().zoom ?? caps.zoom.min };
}

/** Without the camera's own zoom, ask for the most pixels the camera gives (the board is then a small part of the picture). */
export async function moreDetail(stream) {
  const track = stream?.getVideoTracks?.()[0];
  if (!track?.applyConstraints) return;
  const { width = 0, height = 0 } = track.getSettings?.() ?? {};
  const portrait = height > width;
  try {
    await track.applyConstraints(portrait ? { width: { ideal: 2160 }, height: { ideal: 3840 } } : { width: { ideal: 3840 }, height: { ideal: 2160 } });
  } catch {
    /* keep what it has */
  }
}

/** How big the board is in the camera picture: the double ring's radius in camera pixels. */
export function boardPixels(cal) {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [x, y] = applyH(cal.toImage, Math.cos(a) * 170, Math.sin(a) * 170);
    const [cx, cy] = applyH(cal.toImage, 0, 0);
    r += Math.hypot(x - cx, y - cy) / 8;
  }
  return r;
}

export async function setZoom(stream, value) {
  const track = stream?.getVideoTracks?.()[0];
  if (!track) return;
  await track.applyConstraints({ advanced: [{ zoom: value }] });
}

/** The part of the camera picture the board is in (with a margin), in camera pixels. */
export function boardRegion(cal, vw, vh) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const [x, y] = applyH(cal.toImage, Math.cos(a) * (REAL.edge + LOOK_PAST), Math.sin(a) * (REAL.edge + LOOK_PAST));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: vw, h: vh };
  const x = Math.max(0, Math.floor(x0));
  const y = Math.max(0, Math.floor(y0));
  return { x, y, w: Math.max(8, Math.min(vw, Math.ceil(x1)) - x), h: Math.max(8, Math.min(vh, Math.ceil(y1)) - y) };
}

/**
 * Where to read frames from and at what size. Calibrated: only the board, at the camera's
 * full detail (up to WORK_BOARD pixels across), so a far camera or a small board still
 * gets enough pixels per millimetre. Not calibrated: the whole picture, small.
 */
export function workArea(cal, vw, vh) {
  const r = cal ? boardRegion(cal, vw, vh) : { x: 0, y: 0, w: vw, h: vh };
  const s = Math.max(1, Math.max(r.w, r.h) / (cal ? WORK_BOARD : WORK_W));
  return { ...r, ww: Math.max(8, Math.round(r.w / s)), wh: Math.max(8, Math.round(r.h / s)) };
}

/**
 * Run a detector on a playing video: grabs frames at about 10 a second,
 * the board only, at the work size. Returns a stop function.
 */
export function watchVideo(video, detector, { fps = 10 } = {}) {
  const c = document.createElement('canvas');
  const x = c.getContext('2d', { willReadFrequently: true });
  let stopped = false;
  let timer = 0;
  const tick = () => {
    if (stopped) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw && vh && !video.paused) {
      const a = workArea(detector.cal, vw, vh);
      const key = `${vw}x${vh}:${a.x},${a.y},${a.w},${a.h}`;
      if (c.dataset.k !== key) {
        c.dataset.k = key;
        c.width = a.ww;
        c.height = a.wh;
        detector.scale = a.w / a.ww;
        detector.offset = [a.x, a.y];
        detector.view = [vw, vh];
        detector.mask = null;
      }
      x.drawImage(video, a.x, a.y, a.w, a.h, 0, 0, a.ww, a.wh);
      detector.push(x.getImageData(0, 0, a.ww, a.wh));
    }
    timer = setTimeout(tick, 1000 / fps);
  };
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** Draw the calibrated rings over the camera picture, so the player can see it lines up. */
export function drawRings(ctx, cal, { color = 'rgba(79, 209, 197, .9)', width = 2 } = {}) {
  const ring = (r) => {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const [x, y] = applyH(cal.toImage, Math.cos(a) * r, Math.sin(a) * r);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  [REAL.outerBull, REAL.trebleIn, REAL.trebleOut, REAL.doubleIn, REAL.doubleOut].forEach(ring);
  for (let i = 0; i < 20; i++) {
    const a = ((-90 + i * 18 - 9) * Math.PI) / 180;
    const [x0, y0] = applyH(cal.toImage, Math.cos(a) * REAL.outerBull, Math.sin(a) * REAL.outerBull);
    const [x1, y1] = applyH(cal.toImage, Math.cos(a) * REAL.doubleOut, Math.sin(a) * REAL.doubleOut);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Where the camera stands, from the calibration: darts stick out of the board into the room,
 * so from the camera's side the back of a dart shows on a predictable side of its point.
 * Returns (bx, by) → the image shift, in camera pixels, of a point 100 mm in front of the
 * board at (bx, by) mm; or null when the picture is too square-on to tell.
 */
export function standOff(cal, w, h) {
  const H = cal.toImage;
  const cx = w / 2;
  const cy = h / 2;
  const col = (j) => [H[j] - cx * H[6 + j], H[3 + j] - cy * H[6 + j], H[6 + j]];
  const a = col(0);
  const b = col(1);
  const c = col(2);
  const ests = [];
  const f1 = -(a[0] * b[0] + a[1] * b[1]) / (a[2] * b[2]);
  if (Number.isFinite(f1) && f1 > 0) ests.push(Math.sqrt(f1));
  const f2 = (a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2) / (b[2] ** 2 - a[2] ** 2);
  if (Number.isFinite(f2) && f2 > 0) ests.push(Math.sqrt(f2));
  const sane = ests.filter((f) => f > 0.4 * Math.max(w, h) && f < 12 * Math.max(w, h));
  const f = sane.length ? sane.reduce((s, v) => s + v, 0) / sane.length : 1.2 * Math.max(w, h);
  const un = (v) => [v[0] / f, v[1] / f, v[2]];
  let r1 = un(a);
  let r2 = un(b);
  let t = un(c);
  const lam = 2 / (Math.hypot(...r1) + Math.hypot(...r2));
  [r1, r2, t] = [r1, r2, t].map((v) => v.map((x) => x * lam));
  if (t[2] < 0) [r1, r2, t] = [r1, r2, t].map((v) => v.map((x) => -x));
  let n = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const nn = Math.hypot(...n) || 1;
  n = n.map((x) => x / nn);
  if (n[0] * -t[0] + n[1] * -t[1] + n[2] * -t[2] < 0) n = n.map((x) => -x); // out of the board, toward the camera
  const proj = (X) => [(f * X[0]) / X[2] + cx, (f * X[1]) / X[2] + cy];
  return {
    f,
    measured: sane.length > 0,
    shift(bx, by, d = 100) {
      const X0 = [0, 1, 2].map((i) => bx * r1[i] + by * r2[i] + t[i]);
      const X1 = X0.map((x, i) => x + d * n[i]);
      if (X1[2] <= 1) return null;
      const p0 = proj(X0);
      const p1 = proj(X1);
      return [p1[0] - p0[0], p1[1] - p0[1]];
    },
  };
}

/**
 * Hold the camera's focus, exposure and white balance where they are now (where the browser
 * allows it), so an arm coming into view does not make the whole picture change.
 */
export async function holdCamera(stream, hold = true) {
  const tr = stream?.getVideoTracks?.()[0];
  const caps = tr?.getCapabilities?.() ?? {};
  const st = tr?.getSettings?.() ?? {};
  const tries = [];
  if (hold) {
    if (caps.focusMode?.includes('manual') && st.focusDistance != null) tries.push({ focusMode: 'manual', focusDistance: st.focusDistance });
    else if (caps.focusMode?.includes('single-shot')) tries.push({ focusMode: 'single-shot' });
    if (caps.exposureMode?.includes('manual') && st.exposureTime != null) tries.push({ exposureMode: 'manual', exposureTime: st.exposureTime });
    if (caps.whiteBalanceMode?.includes('manual') && st.colorTemperature != null) tries.push({ whiteBalanceMode: 'manual', colorTemperature: st.colorTemperature });
  } else {
    for (const k of ['focusMode', 'exposureMode', 'whiteBalanceMode']) if (caps[k]?.includes('continuous')) tries.push({ [k]: 'continuous' });
  }
  for (const c of tries) {
    try {
      await tr.applyConstraints({ advanced: [c] });
    } catch {
      /* not on this phone */
    }
  }
}

/**
 * Line the calibration up with the board itself: the four taps are moved, a fraction of a pixel
 * at a time, until the rings and wires drawn from them sit on the board's colour edges. A finger
 * is never exact; this takes its few pixels of error out of every reading.
 *   img: the camera picture { data, width, height }; taps: the four taps. Returns better taps.
 */
export function refineTaps(img, taps, { reach = 26 } = {}) {
  const { data, width: w, height: h } = img;
  const start = calibrate(taps);
  if (!start) return taps;
  // edge strength around the board (largest colour change to the right/below), only where needed
  const box = boardRegion(start, w, h);
  const x0 = Math.max(1, box.x - reach);
  const y0 = Math.max(1, box.y - reach);
  const x1 = Math.min(w - 2, box.x + box.w + reach);
  const y1 = Math.min(h - 2, box.y + box.h + reach);
  const gw = x1 - x0 + 1;
  const G = new Float32Array(gw * (y1 - y0 + 1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4;
      let g = 0;
      for (let c = 0; c < 3; c++) {
        const gx = data[i + 4 + c] - data[i - 4 + c];
        const gy = data[i + w * 4 + c] - data[i - w * 4 + c];
        g = Math.max(g, Math.abs(gx) + Math.abs(gy));
      }
      G[(y - y0) * gw + (x - x0)] = g;
    }
  // a blurred copy finds the edges from a few pixels away; the sharp one then sits on them exactly
  const gh = y1 - y0 + 1;
  const blur = (src, r) => {
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < gh; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[y * gw + Math.min(gw - 1, Math.max(0, x))];
      for (let x = 0; x < gw; x++) {
        tmp[y * gw + x] = acc / (2 * r + 1);
        acc += src[y * gw + Math.min(gw - 1, x + r + 1)] - src[y * gw + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < gw; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(gh - 1, Math.max(0, y)) * gw + x];
      for (let y = 0; y < gh; y++) {
        out[y * gw + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(gh - 1, y + r + 1) * gw + x] - tmp[Math.max(0, y - r) * gw + x];
      }
    }
    return out;
  };
  const sharp = G;
  const soft = blur(blur(G, 3), 3);
  const softer = blur(blur(G, 7), 7);
  let cur = softer;
  const at = (x, y) => {
    const G = cur;
    const fx = x - x0;
    const fy = y - y0;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    if (ix < 0 || iy < 0 || ix >= gw - 1 || iy >= y1 - y0) return 0;
    const ax = fx - ix;
    const ay = fy - iy;
    const p = iy * gw + ix;
    return G[p] * (1 - ax) * (1 - ay) + G[p + 1] * ax * (1 - ay) + G[p + gw] * (1 - ax) * ay + G[p + gw + 1] * ax * ay;
  };
  // where the board has edges: the five ring borders and the twenty wires between the numbers
  const pts = [];
  for (const r of [REAL.outerBull, REAL.trebleIn, REAL.trebleOut, REAL.doubleIn, REAL.doubleOut])
    for (let i = 0; i < 160; i++) {
      const a = ((i + 0.5) / 160) * Math.PI * 2;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  for (let s = 0; s < 20; s++) {
    const a = ((-90 + s * 18 - 9) * Math.PI) / 180;
    for (const r of [30, 45, 60, 75, 90, 120, 135, 150]) pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const score = (t) => {
    const c = calibrate(t);
    if (!c) return -1;
    let s = 0;
    for (const [bx, by] of pts) s += at(...applyH(c.toImage, bx, by));
    return s;
  };
  let best = taps.map((p) => [...p]);
  let bestS = score(best);
  // coarse to fine: move one tap at a time while it helps
  for (const step of [8, 4, 2, 1, 0.5, 0.25]) {
    const want = step >= 4 ? softer : step >= 2 ? soft : sharp;
    if (cur !== want) {
      cur = want;
      bestS = score(best);
    }
    let moved = true;
    let rounds = 0;
    while (moved && rounds++ < 12) {
      moved = false;
      for (let k = 0; k < 4; k++)
        for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
          const t = best.map((p) => [...p]);
          t[k] = [t[k][0] + dx, t[k][1] + dy];
          if (Math.hypot(t[k][0] - taps[k][0], t[k][1] - taps[k][1]) > reach) continue;
          const s = score(t);
          if (s > bestS) {
            bestS = s;
            best = t;
            moved = true;
          }
        }
    }
  }
  return best;
}
