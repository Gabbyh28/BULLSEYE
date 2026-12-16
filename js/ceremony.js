// BULLSEYE — the trophy ceremony. When a match is won, the arena goes dark,
// spotlights find the podium, the trophy rises out of it with the champion's
// name on the plate, and the match numbers come up. It takes plain data and
// resolves when it is dismissed; the game decides when to show it.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A tall championship cup in polished gold, with a glint that sweeps across it. */
function cupSVG() {
  const cup = 'M58 30h84v40c0 34-18 58-42 62-24-4-42-28-42-62z';
  return `<svg class="cer-cup" viewBox="0 0 200 270" aria-hidden="true">
    <defs>
      <linearGradient id="cer-gold" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#7a5212"/><stop offset=".18" stop-color="#d9a441"/><stop offset=".38" stop-color="#fff1bf"/>
        <stop offset=".52" stop-color="#f2c45c"/><stop offset=".78" stop-color="#b07a22"/><stop offset="1" stop-color="#5c3c0c"/>
      </linearGradient>
      <linearGradient id="cer-gold-v" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffe9a6"/><stop offset=".5" stop-color="#d9a441"/><stop offset="1" stop-color="#7a5212"/>
      </linearGradient>
      <linearGradient id="cer-base" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#14100a"/><stop offset=".45" stop-color="#3a2c18"/><stop offset="1" stop-color="#0d0a06"/>
      </linearGradient>
      <clipPath id="cer-clip"><path d="${cup}"/><rect x="88" y="130" width="24" height="44"/><path d="M70 174h60l8 18H62z"/></clipPath>
    </defs>
    <path d="M60 42H34c-2 30 12 50 34 56M140 42h26c2 30-12 50-34 56" fill="none" stroke="url(#cer-gold-v)" stroke-width="9" stroke-linecap="round"/>
    <path d="${cup}" fill="url(#cer-gold)"/>
    <ellipse cx="100" cy="30" rx="42" ry="7" fill="#fff4cc" opacity=".55"/>
    <ellipse cx="100" cy="31" rx="36" ry="4.5" fill="#6b470f" opacity=".7"/>
    <path d="M100 52l7 14 15 2-11 10 3 15-14-7-14 7 3-15-11-10 15-2z" fill="#fff8de" opacity=".9"/>
    <rect x="88" y="130" width="24" height="44" fill="url(#cer-gold)"/>
    <ellipse cx="100" cy="152" rx="17" ry="5" fill="url(#cer-gold-v)"/>
    <path d="M70 174h60l8 18H62z" fill="url(#cer-gold)"/>
    <rect x="52" y="192" width="96" height="58" rx="4" fill="url(#cer-base)"/>
    <rect x="52" y="192" width="96" height="5" fill="url(#cer-gold)"/>
    <rect x="52" y="245" width="96" height="5" fill="url(#cer-gold)"/>
    <g clip-path="url(#cer-clip)"><rect class="cer-glint" x="-60" y="0" width="36" height="270" fill="#fff" opacity=".55" transform="skewX(-18)"/></g>
  </svg>`;
}

/**
 * Show the ceremony.
 *  c: { kicker, name, faces: [html], color, sub, stats: [[label, value]], caller(), onReveal() }
 *  opts: { continueLabel, auto }
 */
export function ceremony(c, { continueLabel = 'Continue', auto = 14000 } = {}) {
  return new Promise((done) => {
    const n = document.createElement('div');
    n.className = `cer ${reduced() ? 'still' : ''}`;
    n.style.setProperty('--pc', c.color || '#f5c46b');
    const sparks = Array.from({ length: 18 }, (_, i) => `<i style="--x:${(Math.sin(i * 2.4) * 46).toFixed(1)}%;--y:${(Math.cos(i * 1.7) * 40).toFixed(1)}%;--d:${(1.9 + (i % 6) * 0.35).toFixed(2)}s;--s:${(0.6 + (i % 3) * 0.3).toFixed(1)}"></i>`).join('');
    n.innerHTML = `
      <div class="cer-beams" aria-hidden="true"><i class="l"></i><i class="r"></i><i class="c"></i></div>
      <div class="cer-floor" aria-hidden="true"></div>
      <div class="cer-flash" aria-hidden="true"></div>
      <div class="cer-stage" role="dialog" aria-label="${esc(c.kicker)} · ${esc(c.name)}">
        <header class="cer-head">
          <div class="cer-faces">${(c.faces ?? []).map((f) => `<span class="cer-face">${f}</span>`).join('')}</div>
          <small>${esc(c.kicker)}</small>
          <h2 dir="auto">${esc(c.name)}</h2>
          ${c.sub ? `<span class="cer-sub" dir="auto">${esc(c.sub)}</span>` : ''}
        </header>
        <div class="cer-podium-wrap">
          <div class="cer-sparks" aria-hidden="true">${sparks}</div>
          <div class="cer-trophy">${cupSVG()}<span class="cer-plate" dir="auto">${esc(c.name)}</span></div>
          <div class="cer-podium" aria-hidden="true"><i class="top"></i><i class="front"><b>1</b></i></div>
        </div>
        ${c.stats?.length ? `<ul class="cer-stats">${c.stats.map(([l, v], i) => `<li style="--i:${i}"><em>${esc(l)}</em><strong dir="ltr">${esc(v)}</strong></li>`).join('')}</ul>` : ''}
        <button class="btn primary cer-go">${esc(continueLabel)}</button>
      </div>`;
    document.body.appendChild(n);

    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    // the reveal: the trophy is up, the name lands, the arena erupts
    later(() => {
      n.classList.add('revealed');
      c.onReveal?.();
    }, reduced() ? 0 : 1900);
    later(() => c.caller?.(), reduced() ? 300 : 2100);

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      timers.forEach(clearTimeout);
      document.removeEventListener('keydown', onKey);
      n.classList.add('out');
      setTimeout(() => {
        n.remove();
        done();
      }, 450);
    };
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    n.querySelector('.cer-go').addEventListener('click', close);
    later(close, auto);
    setTimeout(() => n.querySelector('.cer-go')?.focus({ preventScroll: true }), 2200);
  });
}
