import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERSONALITIES, SITUATIONS, _lines, line, turnMoment, checkoutMoment, startMoment, endMoment } from '../js/commentary.js';

test('every personality has lines for every situation in both languages', () => {
  for (const lang of ['en', 'he'])
    for (const p of PERSONALITIES)
      for (const s of SITUATIONS) assert.ok(_lines[lang][p][s]?.length, `${lang}/${p}/${s}`);
});

test('slots are filled and nothing is left in braces', () => {
  const vars = { name: 'Maya', other: 'Dan', lead: 'Maya', trail: 'Dan', n: 140, need: 32, w: 7, l: 4, played: 11, streak: 4 };
  for (const lang of ['en', 'he'])
    for (const p of PERSONALITIES)
      for (const s of SITUATIONS)
        for (let i = 0; i < 6; i++) {
          const out = line(s, vars, { lang, personality: p });
          assert.ok(out && !/[{}]/.test(out), `${lang}/${p}/${s}: ${out}`);
        }
});

test('a line whose slots cannot be filled is never picked', () => {
  assert.equal(line('startRival', {}, { lang: 'en' }), null);
  assert.ok(line('start', {}, { lang: 'he', personality: 'roast' }));
});

test('Hebrew numbers are wrapped so they read left to right', () => {
  const out = line('ton40', { name: 'גבי', n: 140 }, { lang: 'he', personality: 'classic', rand: () => 0 });
  assert.ok(out.includes('⁦140⁩'));
});

test('lines do not repeat back to back', () => {
  const seen = [];
  for (let i = 0; i < 3; i++) seen.push(line('max', { name: 'A', n: 180 }, { personality: 'classic' }));
  assert.equal(new Set(seen).size, 3);
});

const turn = (counted, extra = {}) => ({ counted, bust: false, startScore: 301, darts: [{}, {}, {}], ...extra });
const ctx = (extra = {}) => ({ name: 'A', x01: true, need: 200, finishable: false, best: 140, turns: 50, t180: 2, behindBy: 0, aheadNow: false, dartsAtDouble: 0, ...extra });

test('turn moments pick the right situation', () => {
  assert.equal(turnMoment(turn(180), ctx()).situation, 'max');
  assert.equal(turnMoment(turn(180), ctx({ t180: 0 })).situation, 'first180');
  assert.equal(turnMoment(turn(150), ctx({ best: 140 })).situation, 'pb');
  assert.equal(turnMoment(turn(150), ctx({ best: 140, turns: 3 })).situation, 'ton40'); // too new for a personal best
  assert.equal(turnMoment(turn(100), ctx({ best: 180 })).situation, 'ton');
  assert.equal(turnMoment(turn(26), ctx()).situation, 'bnb');
  assert.equal(turnMoment(turn(45), ctx({ need: 40, finishable: true })).situation, 'leave');
  assert.equal(turnMoment(turn(12), ctx()).situation, 'low');
  assert.equal(turnMoment(turn(0, { bust: true }), ctx()).situation, 'bust');
  assert.equal(turnMoment(turn(4), ctx({ dartsAtDouble: 3 })).situation, 'doubles');
  assert.equal(turnMoment(turn(80), ctx({ behindBy: 120, aheadNow: true })).situation, 'comeback');
  assert.equal(turnMoment(turn(40), ctx()), null);
  assert.equal(turnMoment(turn(60), ctx({ x01: false })), null);
});

test('checkouts, openings and endings', () => {
  assert.equal(checkoutMoment(170, 'A').situation, 'fish');
  assert.equal(checkoutMoment(121, 'A').situation, 'bigCheckout');
  assert.equal(checkoutMoment(40, 'A').situation, 'checkout');
  assert.equal(startMoment('A').situation, 'start');
  assert.equal(startMoment('A', 'B', { played: 0 }).situation, 'start');
  assert.deepEqual(startMoment('A', 'B', { played: 6, a: 3, b: 3, streak: 1, streakA: true }).situation, 'startEven');
  const r = startMoment('A', 'B', { played: 11, a: 4, b: 7, streak: 1, streakA: false });
  assert.equal(r.situation, 'startRival');
  assert.equal(r.vars.lead, 'B');
  assert.equal(r.vars.w, 7);
  const s = startMoment('A', 'B', { played: 9, a: 5, b: 4, streak: 4, streakA: false });
  assert.equal(s.situation, 'startStreak');
  assert.equal(s.vars.lead, 'B');
  assert.equal(endMoment('A', 'B', { played: 5, streakA: false, streak: 3 }).situation, 'streakEnd');
  assert.equal(endMoment('A', 'B', { played: 5, streakA: true, streak: 2 }).vars.streak, 3);
  assert.equal(endMoment('A', 'B', { played: 0 }, { whitewash: true }).situation, 'whitewash');
  assert.equal(endMoment('A', 'B', null).situation, 'matchWin');
});
