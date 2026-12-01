// BULLSEYE — TV broadcast graphics. The on-screen package of a televised darts
// final: the score bug, the player card at each turn, the stinger between legs
// and the stats breakdown after a leg. Everything here takes plain data and
// draws it; the game decides when.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduced = () => matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Count a number from one value to another (the score rolling down). */
function roll(el, to, ms = 650) {
  const from = Number(el.dataset.v ?? to);
  el.dataset.v = to;
  if (from === to || reduced() || !Number.isFinite(from) || !Number.isFinite(Number(to))) {
    el.textContent = to;
    return;
  }
  const t0 = performance.now();
  cancelAnimationFrame(Number(el.dataset.raf));
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = Math.round(from + (to - from) * e);
    if (k < 1) el.dataset.raf = requestAnimationFrame(step);
  };
  el.dataset.raf = requestAnimationFrame(step);
}

/* ───────────── the score bug ───────────── */

/**
 * The score graphic on the stage.
 *  data: { title, legsLabel, players: [{ id, name, color, face, score, legs, sets, active, darts: ['T20',…] }],
 *          route: ['T20','T19','D12'] | null, routeLabel }
 */
export function scorebug(host, data) {
  if (!host) return;
  let bug = host.querySelector('.bc-bug');
  if (!bug) {
    bug = document.createElement('div');
    bug.className = 'bc-bug';
    bug.innerHTML = `<div class="bc-head"><b class="bc-logo">BULLSEYE</b><span class="bc-title"></span><span class="bc-legs"></span></div><div class="bc-rows"></div><div class="bc-route"></div>`;
    host.appendChild(bug);
  }
  bug.querySelector('.bc-title').textContent = data.title ?? '';
  bug.querySelector('.bc-legs').textContent = data.legsLabel ?? '';
  bug.classList.toggle('has-legs', !!data.legsLabel);
  const rows = bug.querySelector('.bc-rows');
  const ids = data.players.map((p) => String(p.id)).join(',');
  if (rows.dataset.ids !== ids) {
    rows.dataset.ids = ids;
    rows.innerHTML = data.players
      .map(
        (p) => `<div class="bc-row" data-id="${esc(p.id)}">
          <i class="bc-on" aria-hidden="true"></i>
          <span class="bc-face">${p.face}</span>
          <span class="bc-name">${esc(p.name)}</span>
          <span class="bc-darts" dir="ltr"><i></i><i></i><i></i></span>
          ${data.showSets ? '<span class="bc-num bc-sets" dir="ltr"></span>' : ''}
          ${data.showLegs ? '<span class="bc-num bc-legsn" dir="ltr"></span>' : ''}
          <span class="bc-score" dir="ltr"></span>
        </div>`,
      )
      .join('');
  }
  data.players.forEach((p) => {
    const row = rows.querySelector(`[data-id="${CSS.escape(String(p.id))}"]`);
    if (!row) return;
    row.style.setProperty('--pc', p.color);
    row.classList.toggle('on', !!p.active);
    row.querySelector('.bc-face').innerHTML = p.face;
    roll(row.querySelector('.bc-score'), p.score);
    const sets = row.querySelector('.bc-sets');
    if (sets) sets.textContent = p.sets ?? 0;
    const legs = row.querySelector('.bc-legsn');
    if (legs) legs.textContent = p.legs ?? 0;
    const slots = row.querySelectorAll('.bc-darts i');
    slots.forEach((s, i) => {
      const v = p.active ? p.darts?.[i] ?? '' : '';
      if (s.textContent !== v) {
        s.textContent = v;
        s.className = v ? `f ${v[0] === 'T' ? 't' : v[0] === 'D' || v === 'BULL' ? 'd' : ''}` : '';
      }
    });
  });
  const route = bug.querySelector('.bc-route');
  const key = data.route?.join(' ') ?? '';
  if (route.dataset.k !== key) {
    route.dataset.k = key;
    route.innerHTML = key ? `<span>${esc(data.routeLabel)}</span>${data.route.map((r) => `<i dir="ltr">${esc(r)}</i>`).join('')}` : '';
    route.classList.toggle('show', !!key);
  }
}

/* ───────────── the player card ───────────── */

/**
 * The lower-third at each turn: { name, face, color, kicker, big, bigLabel, stats: [[label, value], …] }.
 * Replaces any card on screen; goes away on its own.
 */
export function playerCard(host, c, { duration = 2900 } = {}) {
  if (!host) return;
  host.querySelectorAll('.bc-card').forEach((n) => n.remove());
  const n = document.createElement('div');
  n.className = 'bc-card';
  n.style.setProperty('--pc', c.color);
  n.innerHTML = `
    <span class="bc-card-face">${c.face}</span>
    <div class="bc-card-main">
      <small>${esc(c.kicker)}</small>
      <b>${esc(c.name)}</b>
      ${c.stats?.length ? `<p>${c.stats.map(([l, v]) => `<span><em>${esc(l)}</em> <strong dir="ltr">${esc(v)}</strong></span>`).join('')}</p>` : ''}
    </div>
    ${c.big != null ? `<div class="bc-card-big"><small>${esc(c.bigLabel)}</small><strong dir="ltr">${esc(c.big)}</strong></div>` : ''}`;
  host.appendChild(n);
  setTimeout(() => n.classList.add('out'), duration);
  setTimeout(() => n.remove(), duration + 600);
}

/* ───────────── the stinger ───────────── */

/** The full-screen wipe between legs: "LEG 2". Resolves when the screen is clear again. */
export function stinger({ title, sub, colors = ['#f5c46b', '#4fd1c5'] }) {
  if (reduced()) return Promise.resolve();
  return new Promise((done) => {
    const n = document.createElement('div');
    n.className = 'bc-stinger';
    n.style.setProperty('--c1', colors[0]);
    n.style.setProperty('--c2', colors[1] ?? colors[0]);
    n.innerHTML = `<i class="b1"></i><i class="b2"></i><i class="b3"></i><div class="bc-st-text"><b class="bc-logo">BULLSEYE</b><strong>${esc(title)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
    document.body.appendChild(n);
    setTimeout(() => n.classList.add('out'), 1500);
    setTimeout(() => {
      n.remove();
      done();
    }, 2150);
  });
}

/* ───────────── the leg stats ───────────── */

/**
 * The stats breakdown after a leg. data: { title, sub, players: [{ name, face, color, winner }],
 * rows: [{ label, values: [number|null…], fmt?: (v) => string, low?: true (lower is better) }] }.
 * Two players get head-to-head bars; more get a table. Resolves when dismissed.
 */
export function legStats(data, { continueLabel = 'Continue', auto = 9000 } = {}) {
  return new Promise((done) => {
    const two = data.players.length === 2;
    const n = document.createElement('div');
    n.className = `bc-stats ${two ? 'two' : 'many'}`;
    const fmt = (r, v) => (v == null ? '–' : r.fmt ? r.fmt(v) : String(v));
    const head = data.players
      .map((p) => `<div class="bc-sp ${p.winner ? 'win' : ''}" style="--pc:${p.color}"><span class="bc-sp-face">${p.face}</span><b>${esc(p.name)}</b>${p.winner ? '<i aria-hidden="true">🏆</i>' : ''}</div>`)
      .join('');
    const rows = data.rows
      .map((r, ri) => {
        if (two) {
          const [a, b] = r.values;
          const total = (Number(a) || 0) + (Number(b) || 0);
          const pa = total ? ((Number(a) || 0) / total) * 100 : 50;
          const better = r.plain || a == null || b == null || a === b ? 0 : (r.low ? a < b : a > b) ? -1 : 1;
          return `<div class="bc-srow" style="--d:${ri * 90}ms">
            <strong class="${better === -1 ? 'lead' : ''}" dir="ltr" data-to="${a ?? ''}">${esc(fmt(r, a))}</strong>
            <div class="bc-bar"><span>${esc(r.label)}</span><i class="l" style="--w:${pa}%;--pc:${data.players[0].color}"></i><i class="r" style="--w:${100 - pa}%;--pc:${data.players[1].color}"></i></div>
            <strong class="${better === 1 ? 'lead' : ''}" dir="ltr">${esc(fmt(r, b))}</strong>
          </div>`;
        }
        const best = r.plain ? null : r.values.filter((v) => v != null).reduce((m, v) => (m == null ? v : r.low ? Math.min(m, v) : Math.max(m, v)), null);
        return `<div class="bc-srow" style="--d:${ri * 90}ms"><span class="bc-slabel">${esc(r.label)}</span>${r.values.map((v) => `<strong class="${v != null && v === best ? 'lead' : ''}" dir="ltr">${esc(fmt(r, v))}</strong>`).join('')}</div>`;
      })
      .join('');
    n.innerHTML = `
      <div class="bc-stats-card" role="dialog" aria-label="${esc(data.title)}">
        <header><b class="bc-logo">BULLSEYE</b><strong>${esc(data.title)}</strong>${data.sub ? `<span>${esc(data.sub)}</span>` : ''}</header>
        <div class="bc-heads" style="--n:${data.players.length}">${two ? head : `<span></span>${head}`}</div>
        <div class="bc-srows" style="--n:${data.players.length}">${rows}</div>
        <button class="btn primary bc-go">${esc(continueLabel)}</button>
      </div>`;
    document.body.appendChild(n);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      n.classList.add('out');
      setTimeout(() => {
        n.remove();
        done();
      }, 380);
    };
    n.addEventListener('click', (e) => {
      if (e.target.closest('.bc-go') || !e.target.closest('.bc-stats-card')) close();
    });
    const timer = setTimeout(close, auto);
    n.querySelector('.bc-go').focus({ preventScroll: true });
  });
}

/** Per-player numbers for a leg (X01): average, darts, 180s, 140+, 100+, best visit, checkout. */
export function legNumbers(turns, pid) {
  const mine = turns.filter((t) => t.pid === pid);
  const darts = mine.reduce((s, t) => s + t.darts.length, 0);
  const pts = mine.reduce((s, t) => s + t.counted, 0);
  const co = mine.find((t) => t.checkout);
  return {
    avg: darts ? (pts / darts) * 3 : null,
    darts,
    t180: mine.filter((t) => t.counted === 180).length,
    t140: mine.filter((t) => t.counted >= 140 && t.counted < 180).length,
    t100: mine.filter((t) => t.counted >= 100 && t.counted < 140).length,
    best: mine.length ? Math.max(...mine.map((t) => t.counted)) : null,
    checkout: co ? co.startScore : null,
  };
}
