// BULLSEYE — dart styles: flight artwork and barrel finishes, shared by the
// 3D board (as textures) and the customiser preview (as a 2D drawing).

export const FLIGHTS = ['classic', 'solid', 'stripes', 'checker', 'star', 'flame'];
export const BARRELS = {
  silver: { color: '#8d959e', metalness: 1, roughness: 0.32, css: ['#e6eaee', '#8d959e', '#4a5058'] },
  black: { color: '#1f2226', metalness: 0.7, roughness: 0.38, css: ['#5a6068', '#24272c', '#0c0d0f'] },
  gold: { color: '#d2a24c', metalness: 1, roughness: 0.26, css: ['#fff0bf', '#d2a24c', '#7a5518'] },
};

/** Flight shapes, as an outline across (x: 0 at the shaft, 1 at the widest) and along (y: 0 front, 1 back). */
export const FLIGHT_SHAPES = {
  standard: [[0.06, 0], [0.9, 0.6], ['q', 1.0, 0.76, 0.9, 1], [0.06, 1]],
  slim: [[0.06, 0], [0.6, 0.62], ['q', 0.68, 0.8, 0.6, 1], [0.06, 1]],
  pear: [[0.06, 0], ['q', 0.2, 0.12, 0.55, 0.32], ['q', 1.02, 0.55, 0.92, 0.86], ['q', 0.86, 1, 0.6, 1], [0.06, 1]],
  kite: [[0.06, 0], [0.98, 0.72], [0.52, 1], [0.06, 1]],
};
/** Shaft lengths in model units (the barrel ends at 0.83), and shaft materials. */
export const SHAFTS = { short: 0.3, medium: 0.42, long: 0.54 };
export const SHAFT_MATS = ['aluminium', 'nylon', 'carbon'];
/** Barrel shapes (modelled in Blender: tools/blender/dart.py). */
export const BARREL_SHAPES = ['straight', 'torpedo', 'scallop'];
/** Flight artwork designed with AI (assets/flights/<id>.jpg). */
export const FLIGHT_ART = ['lion', 'tiger', 'galaxy', 'dragon', 'lightning', 'phoenix', 'carbon', 'wave', 'skull', 'deco', 'eagle', 'synth'];

/** The full style with defaults, from whatever was saved. */
export function dartStyle(s = {}) {
  const flight = FLIGHTS.includes(s.flight) || s.flight === 'photo' || (/^art:/.test(s.flight ?? '') && FLIGHT_ART.includes(s.flight.slice(4))) ? s.flight : 'classic';
  return {
    flight: flight === 'photo' && !s.photo ? 'classic' : flight,
    photo: flight === 'photo' ? s.photo : null,
    shape: FLIGHT_SHAPES[s.shape] ? s.shape : 'standard',
    color: /^#[0-9a-f]{6}$/i.test(s.color ?? '') ? s.color : '',
    barrel: BARRELS[s.barrel] ? s.barrel : 'silver',
    barrelShape: BARREL_SHAPES.includes(s.barrelShape) ? s.barrelShape : 'straight',
    shaft: SHAFTS[s.shaft] ? s.shaft : 'medium',
    shaftMat: SHAFT_MATS.includes(s.shaftMat) ? s.shaftMat : 'aluminium',
    shaftColor: /^#[0-9a-f]{6}$/i.test(s.shaftColor ?? '') ? s.shaftColor : '',
  };
}

/** The picture on the flight, if the design is one: a photo or an AI design. */
export const flightSrc = (style) => (style.flight === 'photo' ? style.photo : /^art:/.test(style.flight ?? '') ? `assets/flights/${style.flight.slice(4)}.jpg` : null);

const images = new Map();
/** A flight picture, loading once; `then` runs when it is ready (also if it already is). */
export function flightImage(src, then) {
  if (!src) return null;
  let rec = images.get(src);
  if (!rec) {
    const img = new Image();
    rec = { img, ready: false, wait: [] };
    img.onload = () => {
      rec.ready = true;
      rec.wait.splice(0).forEach((f) => f(img));
    };
    img.src = src;
    images.set(src, rec);
  }
  if (rec.ready) then?.(rec.img);
  else if (then) rec.wait.push(then);
  return rec.ready ? rec.img : null;
}

/** Trace a flight outline into a canvas path: (x0, y0) is the shaft end, w across, h along. */
export function traceFlight(ctx, shape, map) {
  const pts = FLIGHT_SHAPES[shape] ?? FLIGHT_SHAPES.standard;
  ctx.beginPath();
  pts.forEach((p, i) => {
    if (p[0] === 'q') ctx.quadraticCurveTo(...map(p[1], p[2]), ...map(p[3], p[4]));
    else ctx[i ? 'lineTo' : 'moveTo'](...map(p[0], p[1]));
  });
  ctx.closePath();
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function shade(hex, amt) {
  const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16) || 0;
  const c = (v) => clamp(v + amt, 0, 255);
  return `#${((1 << 24) | (c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).slice(1)}`;
}

/** Paint one flight's artwork into a w×h canvas (u across the flight, v along the dart). */
export function drawFlight(ctx, w, h, color, pattern = 'classic', img = null) {
  if (img) {
    // a picture: cover the flight with it, centred
    const k = Math.max(w / img.width, h / img.height);
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k);
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = w * 0.02;
    ctx.strokeRect(0, 0, w, h);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, shade(color, 40));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -70));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  switch (pattern) {
    case 'solid':
      break;
    case 'stripes': {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      const step = h / 7;
      for (let k = -8; k < 16; k += 2) {
        ctx.beginPath();
        ctx.moveTo(0, k * step);
        ctx.lineTo(w, k * step - w * 0.6);
        ctx.lineTo(w, (k + 1) * step - w * 0.6);
        ctx.lineTo(0, (k + 1) * step);
        ctx.fill();
      }
      break;
    }
    case 'checker': {
      const n = 4;
      const cw = w / n;
      ctx.fillStyle = 'rgba(10,12,16,.85)';
      for (let y = 0; y * cw < h; y++) for (let x = 0; x < n; x++) if ((x + y) % 2) ctx.fillRect(x * cw, y * cw, cw, cw);
      break;
    }
    case 'star': {
      const cx = w * 0.55;
      const cy = h * 0.55;
      const R = w * 0.36;
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? R * 0.42 : R;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        ctx[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'flame': {
      ctx.fillStyle = '#121317';
      ctx.fillRect(0, 0, w, h);
      const fg = ctx.createLinearGradient(0, h, 0, 0);
      fg.addColorStop(0, '#fff3a0');
      fg.addColorStop(0.35, '#ffb02e');
      fg.addColorStop(0.75, color);
      fg.addColorStop(1, shade(color, -60));
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(0, h);
      const tongues = 4;
      for (let k = 0; k < tongues; k++) {
        const x0 = (k / tongues) * w;
        const x1 = ((k + 1) / tongues) * w;
        const top = h * (0.12 + ((k * 37) % 30) / 100);
        ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.1, h * 0.5, (x0 + x1) / 2, top);
        ctx.quadraticCurveTo(x1 - (x1 - x0) * 0.1, h * 0.55, x1, h * 0.7);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default: {
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = w * 0.05;
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.9);
      ctx.lineTo(w * 0.6, h * 0.45);
      ctx.lineTo(w * 0.15, h * 0.1);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.lineWidth = w * 0.02;
  ctx.strokeRect(0, 0, w, h);
}

/** Side view of a whole dart for the customiser (point on the left). */
export function drawDartPreview(canvas, style = {}) {
  const st = { ...dartStyle(style), color: style.color || '#f5c46b' };
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const W = canvas.clientWidth || 360;
  const H = canvas.clientHeight || 120;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // shaft lengths move the flights; the whole dart is scaled to fit
  const sl = { short: 70, medium: 100, long: 130 }[st.shaft];
  const total = 200 + sl + 110;
  const k = W / (total + 16);
  const cy = H / 2;
  const X = (v) => (v + 6) * k;
  const shaftEnd = 196 + sl;
  // flights: two fins seen edge-on, top and bottom, filled with the artwork
  const src = flightSrc(st);
  const img = src ? flightImage(src, () => requestAnimationFrame(() => drawDartPreview(canvas, style))) : null;
  const art = document.createElement('canvas');
  art.width = 128;
  art.height = 256;
  drawFlight(art.getContext('2d'), 128, 256, st.color, st.flight, img);
  const f0 = shaftEnd - 34;
  const fl = 130;
  const fin = (dir) => {
    ctx.save();
    traceFlight(ctx, st.shape, (x, y) => [X(f0 + y * fl), cy + dir * x * H * 0.46]);
    ctx.clip();
    // the artwork runs along the dart: rotate it a quarter turn into the fin
    ctx.translate(X(f0), cy);
    ctx.scale(1, -dir);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(art, 0, 0, H * 0.47, X(fl) - X(0));
    ctx.restore();
  };
  fin(-1);
  fin(1);
  // shaft
  const sc = st.shaftColor || shade(st.color, -70);
  const sg = ctx.createLinearGradient(0, cy - 5 * k, 0, cy + 5 * k);
  if (st.shaftMat === 'carbon') {
    sg.addColorStop(0, '#4a4d52');
    sg.addColorStop(0.5, '#15161a');
    sg.addColorStop(1, '#050506');
  } else if (st.shaftMat === 'nylon') {
    sg.addColorStop(0, shade(sc, 25));
    sg.addColorStop(1, shade(sc, -25));
  } else {
    sg.addColorStop(0, shade(sc, 80));
    sg.addColorStop(0.4, sc);
    sg.addColorStop(1, shade(sc, -60));
  }
  ctx.fillStyle = sg;
  ctx.fillRect(X(196), cy - 4.5 * k, X(shaftEnd) - X(196), 9 * k);
  if (st.shaftMat === 'carbon') {
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.lineWidth = 1;
    for (let x = 198; x < shaftEnd; x += 6) {
      ctx.beginPath();
      ctx.moveTo(X(x), cy - 4 * k);
      ctx.lineTo(X(x + 3), cy + 4 * k);
      ctx.stroke();
    }
  }
  // barrel with knurled rings
  const b = BARRELS[st.barrel] ?? BARRELS.silver;
  const bg = ctx.createLinearGradient(0, cy - 14 * k, 0, cy + 14 * k);
  bg.addColorStop(0, b.css[0]);
  bg.addColorStop(0.45, b.css[1]);
  bg.addColorStop(1, b.css[2]);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(X(70), cy - 6 * k);
  ctx.lineTo(X(92), cy - 13 * k);
  ctx.lineTo(X(186), cy - 13 * k);
  ctx.lineTo(X(200), cy - 6 * k);
  ctx.lineTo(X(200), cy + 6 * k);
  ctx.lineTo(X(186), cy + 13 * k);
  ctx.lineTo(X(92), cy + 13 * k);
  ctx.lineTo(X(70), cy + 6 * k);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.lineWidth = 1.4 * k;
  for (let x = 100; x < 182; x += 9) {
    ctx.beginPath();
    ctx.moveTo(X(x), cy - 12 * k);
    ctx.lineTo(X(x), cy + 12 * k);
    ctx.stroke();
  }
  // steel point
  const pg = ctx.createLinearGradient(0, cy - 4, 0, cy + 4);
  pg.addColorStop(0, '#f4f7fa');
  pg.addColorStop(1, '#7d858d');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.moveTo(X(8), cy);
  ctx.lineTo(X(70), cy - 4.5 * k);
  ctx.lineTo(X(70), cy + 4.5 * k);
  ctx.closePath();
  ctx.fill();
}

/** A small chip of a flight shape (for the customiser's shape buttons). */
export function drawShapeChip(canvas, shape, color) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = color;
  traceFlight(ctx, shape, (x, y) => [w * 0.1 + x * w * 0.8, h * 0.08 + y * h * 0.84]);
  ctx.fill();
}
