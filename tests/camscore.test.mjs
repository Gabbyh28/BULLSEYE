import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homography, applyH, invertH, calibrate, scoreReal, toEngine, dartAt, CAL_POINTS, REAL, components, blobShape, DartDetector } from '../js/camscore.js';
import { scoreAt } from '../js/engine.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('homography maps the four points and inverts', () => {
  const src = [[10, 20], [300, 15], [320, 260], [5, 240]];
  const dst = [[0, -166], [166, 0], [0, 166], [-166, 0]];
  const H = homography(src, dst);
  src.forEach(([x, y], i) => {
    const [u, v] = applyH(H, x, y);
    assert.ok(near(u, dst[i][0], 1e-6) && near(v, dst[i][1], 1e-6));
  });
  const Hi = invertH(H);
  const [x, y] = applyH(Hi, ...applyH(H, 123, 45));
  assert.ok(near(x, 123, 1e-6) && near(y, 45, 1e-6));
});

test('calibration from taps at the four doubles', () => {
  // a camera at an angle: the board is squashed and shifted
  const toImg = (x, y) => [400 + x * 1.3 + y * 0.2, 300 + y * 0.8 + x * 0.05];
  const taps = CAL_POINTS.map((p) => toImg(p.x, p.y));
  const cal = calibrate(taps);
  const [bx, by] = applyH(cal.toBoard, ...toImg(0, -103)); // treble 20
  assert.ok(near(bx, 0, 1e-6) && near(by, -103, 1e-6));
});

test('real board scoring uses real dimensions', () => {
  assert.deepEqual(scoreReal(0, 0), { value: 25, mult: 2 });
  assert.deepEqual(scoreReal(0, -10), { value: 25, mult: 1 });
  assert.deepEqual(scoreReal(0, -103), { value: 20, mult: 3 });
  assert.deepEqual(scoreReal(0, -96), { value: 20, mult: 1 }); // inside a real treble ring's edge
  assert.deepEqual(scoreReal(166, 0), { value: 6, mult: 2 });
  assert.deepEqual(scoreReal(0, 172), { value: 0, mult: 0 });
});

test('the game board shows a camera dart in the same bed', () => {
  for (let a = 3; a < 360; a += 7.3)
    for (const r of [3, 12, 50, 100, 104, 130, 165, 168, 180]) {
      const x = Math.cos((a * Math.PI) / 180) * r;
      const y = Math.sin((a * Math.PI) / 180) * r;
      const real = scoreReal(x, y);
      const e = toEngine(x, y);
      const shown = scoreAt(e.x, e.y);
      assert.equal(`${shown.value}x${shown.mult}`, `${real.value}x${real.mult}`, `angle ${a} r ${r}`);
    }
  assert.equal(dartAt(0, -103).label, 'T20');
});

test('blob shape finds the thin end of a dart', () => {
  const w = 60;
  const h = 60;
  const mask = new Uint8Array(w * h);
  // a dart from (10,50) up to (40,20): thin barrel, wide flights at the top
  for (let t = 0; t <= 30; t++) {
    const x = 10 + t;
    const y = 50 - t;
    const r = t > 24 ? 4 : 0;
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) mask[(y + dy) * w + x + dx] = 1;
    mask[y * w + x] = 1;
  }
  const [blob] = components(mask, w, h);
  const s = blobShape(blob, w);
  assert.ok(s.elongation > 2);
  assert.ok(Math.hypot(s.tip[0] - 10, s.tip[1] - 50) < 3, `tip ${s.tip}`);
});

/** A plain grey "board" filmed straight on, 1 px = 1 mm, centred at (240, 240). */
function scene(darts = []) {
  const w = 480;
  const h = 480;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = Math.hypot(x - 240, y - 240);
      const v = r < 170 ? ((Math.floor(Math.atan2(y - 240, x - 240) * 3.18) & 1) ? 40 : 200) : 20;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  for (const [px, py] of darts) {
    // point at (px,py), barrel up and to the right, flights at the end
    for (let t = 0; t <= 40; t++) {
      const x = px + t * 0.7;
      const y = py - t * 0.7;
      const r = t > 30 ? 4 : 1;
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++) {
          const i = (Math.round(y + dy) * w + Math.round(x + dx)) * 4;
          data[i] = t > 30 ? 230 : 150;
          data[i + 1] = t > 30 ? 30 : 160;
          data[i + 2] = t > 30 ? 40 : 175;
        }
    }
  }
  return { data, width: w, height: h };
}

test('the detector reports each new dart and a clear-out', () => {
  const cal = calibrate(CAL_POINTS.map((p) => [240 + p.x, 240 + p.y]));
  const got = [];
  const det = new DartDetector({ cal, onDart: (d) => got.push(d.label), onClear: () => got.push('CLEAR') });
  const feed = (f, n) => { for (let i = 0; i < n; i++) det.push(f); };
  const empty = scene();
  feed(empty, 6);
  const hand = scene();
  for (let i = 0; i < hand.data.length; i += 4 * 7) hand.data[i] = 255; // something moving
  feed(hand, 2);
  feed(scene([[240, 240 - 103]]), 9); // treble 20 (a dart is reported once it has stayed a moment)
  feed(hand, 2);
  feed(scene([[240, 240 - 103], [240 + 166, 240]]), 9); // double 6
  feed(hand, 2);
  feed(empty, 6);
  assert.deepEqual(got, ['T20', 'D6', 'CLEAR']);
});
