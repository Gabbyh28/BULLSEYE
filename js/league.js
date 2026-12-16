// BULLSEYE — league season. Pure rules: fixtures (round robin), results from
// finished matches, the table and the player of the month. Nothing here touches
// the page or storage.

const key = (n) => String(n ?? '').trim().toLowerCase();
export const WIN_POINTS = 2;

/**
 * A new season. Every player meets every other player once (rounds 1) or twice
 * (rounds 2, home and away), in an order where everyone plays about as often.
 */
export function createLeague({ name, players, rounds = 1, now = Date.now() }) {
  const list = [...new Set(players.map((p) => String(p).trim()).filter(Boolean))];
  if (list.length < 2) throw new Error('players');
  // circle method: fix the first player, rotate the rest
  const ring = list.length % 2 ? [...list, null] : [...list];
  const n = ring.length;
  const order = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i];
      const b = ring[n - 1 - i];
      if (a && b) order.push(r % 2 ? [b, a] : [a, b]);
    }
    ring.splice(1, 0, ring.pop());
  }
  const all = rounds === 2 ? [...order, ...order.map(([a, b]) => [b, a])] : order;
  return {
    id: now,
    name: String(name || '').trim() || 'Season',
    players: list,
    rounds: rounds === 2 ? 2 : 1,
    createdAt: now,
    fixtures: all.map(([a, b], i) => ({ id: i + 1, a, b, result: null })),
  };
}

/**
 * Record a finished one-on-one match. It fills the first unplayed fixture between
 * the two players (either way round). Returns the fixture, or null when the two
 * have no game left to play in this season.
 */
export function applyResult(league, { players, winner, legs = {}, at = Date.now() }) {
  if (!league || !players || players.length !== 2) return null;
  const [x, y] = players.map(key);
  if (!league.players.some((p) => key(p) === x) || !league.players.some((p) => key(p) === y)) return null;
  const f = league.fixtures.find((fx) => !fx.result && ((key(fx.a) === x && key(fx.b) === y) || (key(fx.a) === y && key(fx.b) === x)));
  if (!f) return null;
  const legsOf = (n) => Number(Object.entries(legs).find(([k]) => key(k) === key(n))?.[1] ?? 0);
  f.result = { winner: league.players.find((p) => key(p) === key(winner)) ?? winner, legsA: legsOf(f.a), legsB: legsOf(f.b), at };
  return f;
}

/** The table: points (2 a win), then leg difference, then wins. */
export function leagueTable(league) {
  const rows = new Map(league.players.map((p) => [key(p), { name: p, played: 0, won: 0, lost: 0, legsFor: 0, legsAgainst: 0, points: 0, form: [] }]));
  const played = league.fixtures.filter((f) => f.result).sort((p, q) => p.result.at - q.result.at);
  for (const f of played) {
    const a = rows.get(key(f.a));
    const b = rows.get(key(f.b));
    if (!a || !b) continue;
    const aWon = key(f.result.winner) === key(f.a);
    a.played++;
    b.played++;
    a.legsFor += f.result.legsA;
    a.legsAgainst += f.result.legsB;
    b.legsFor += f.result.legsB;
    b.legsAgainst += f.result.legsA;
    (aWon ? a : b).won++;
    (aWon ? b : a).lost++;
    (aWon ? a : b).points += WIN_POINTS;
    a.form.push(aWon ? 'W' : 'L');
    b.form.push(aWon ? 'L' : 'W');
  }
  return [...rows.values()]
    .map((r) => ({ ...r, legDiff: r.legsFor - r.legsAgainst, form: r.form.slice(-5) }))
    .sort((p, q) => q.points - p.points || q.legDiff - p.legDiff || q.won - p.won || p.name.localeCompare(q.name));
}

/**
 * Player of the month: most league points in the given calendar month (by the
 * date each match was played), then leg difference. Null until someone wins.
 */
export function playerOfMonth(league, now = Date.now()) {
  const d = new Date(now);
  const inMonth = (t) => {
    const x = new Date(t);
    return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth();
  };
  const month = { ...league, fixtures: league.fixtures.filter((f) => f.result && inMonth(f.result.at)) };
  const best = leagueTable(month)[0];
  return best && best.points > 0 ? best : null;
}

export const fixturesLeft = (league) => league.fixtures.filter((f) => !f.result);
export const seasonDone = (league) => league.fixtures.length > 0 && league.fixtures.every((f) => f.result);
