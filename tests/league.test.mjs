// League rules. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLeague, applyResult, leagueTable, playerOfMonth, fixturesLeft, seasonDone } from '../js/league.js';

const four = ['גבי', 'ליעד', 'שי', 'שחר'];

test('round robin: everyone meets everyone once, or twice home and away', () => {
  const lg = createLeague({ name: 'Winter', players: four });
  assert.equal(lg.fixtures.length, 6);
  const pairs = new Set(lg.fixtures.map((f) => [f.a, f.b].sort().join('|')));
  assert.equal(pairs.size, 6);
  const twice = createLeague({ name: 'Winter', players: four, rounds: 2 });
  assert.equal(twice.fixtures.length, 12);
  const odd = createLeague({ name: 'x', players: ['a', 'b', 'c', 'd', 'e'] });
  assert.equal(odd.fixtures.length, 10, 'odd counts get a bye each round');
});

test('a finished match fills the next fixture between the two, either way round', () => {
  const lg = createLeague({ name: 'x', players: four });
  const f = applyResult(lg, { players: ['שי', 'גבי'], winner: 'שי', legs: { שי: 2, גבי: 1 }, at: 1 });
  assert.ok(f);
  assert.equal(f.result.winner, 'שי');
  assert.equal(fixturesLeft(lg).length, 5);
  assert.equal(applyResult(lg, { players: ['גבי', 'שי'], winner: 'גבי', at: 2 }), null, 'single round: no second game');
  assert.equal(applyResult(lg, { players: ['גבי', 'דני'], winner: 'גבי', at: 3 }), null, 'not in the league');
});

test('table: 2 points a win, then leg difference', () => {
  const lg = createLeague({ name: 'x', players: four });
  applyResult(lg, { players: ['גבי', 'ליעד'], winner: 'גבי', legs: { גבי: 3, ליעד: 0 }, at: 1 });
  applyResult(lg, { players: ['שי', 'שחר'], winner: 'שי', legs: { שי: 3, שחר: 2 }, at: 2 });
  applyResult(lg, { players: ['ליעד', 'שחר'], winner: 'ליעד', legs: { ליעד: 3, שחר: 1 }, at: 3 });
  const t = leagueTable(lg);
  assert.deepEqual(t.map((r) => r.name), ['גבי', 'שי', 'ליעד', 'שחר']);
  assert.equal(t[0].points, 2);
  assert.equal(t[0].legDiff, 3);
  assert.deepEqual(t.find((r) => r.name === 'ליעד').form, ['L', 'W']);
});

test('player of the month counts only that month; the season ends when all are played', () => {
  const lg = createLeague({ name: 'x', players: ['a', 'b'] });
  assert.equal(playerOfMonth(lg), null);
  const nov = Date.UTC(2026, 10, 20);
  const dec = Date.UTC(2026, 11, 2);
  applyResult(lg, { players: ['a', 'b'], winner: 'b', legs: { a: 0, b: 1 }, at: nov });
  assert.equal(playerOfMonth(lg, nov).name, 'b');
  assert.equal(playerOfMonth(lg, dec), null);
  assert.ok(seasonDone(lg));
});
