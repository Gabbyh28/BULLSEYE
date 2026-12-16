// BULLSEYE — the caller. Lines in the style of a TV darts referee, in English
// and Hebrew. Hebrew uses the recorded announcer (voice.js) when the pack is
// there; everything else is spoken by the browser's speech voice (fx.say).
import { say } from './fx.js';
import { voiceReady, speak, take, hasLine } from './voice.js';
import { hasNameVoice } from './clips.js';
import { liveOn } from './live.js';

// With live commentary on, the live voice is the only voice: it calls the scores too,
// so the game's own caller stays quiet (except the settings' voice test).
let commentaryOn = true;
export const configureCaller = ({ commentary }) => (commentaryOn = !!commentary && commentary !== 'off');
const liveTakesOver = () => commentaryOn && liveOn();

const SLANG = {
  en: { 26: 'Twenty-six. Bed and breakfast!', 45: 'Forty-five. Bag of nuts!', 3: 'Three. Ouch.' },
  he: { 26: 'עשרים ושש. לינה וארוחת בוקר!', 45: 'ארבעים וחמש. שקית אגוזים!' },
};

const isHe = (lang) => lang === 'he';
/** Hebrew "to {name}": a hyphen after the prefix when the name is written in Latin letters ("ל-Dan"). */
const heTo = (name) => (/^[A-Za-z0-9]/.test(name) ? `ל-${name}` : `ל${name}`);
/** The recorded voice, for Hebrew, when the pack is there. */
const rec = (lang) => isHe(lang) && voiceReady();
const named = (name, kind = 'a') => (name && hasNameVoice(name) ? [{ name, kind }] : []);

/** The maximum: one natural, emphatic line. */
export function call180(lang) {
  if (liveTakesOver()) return;
  if (rec(lang)) return void speak([take('max')], { interrupt: true });
  say(isHe(lang) ? 'מאה ושמונים!' : 'One hundred and eighty!', { interrupt: true, rate: 0.92 });
}

/** A finished turn in X01: the score, with a little colour on the famous ones. */
export function callTurnScore(points, lang) {
  if (liveTakesOver()) return;
  if (points === 180) return call180(lang);
  if (rec(lang)) {
    const k = points === 0 ? take('noScore') : points === 26 ? 'bnb.0' : points === 45 ? 'nuts.0' : `n${points}`;
    if (k && hasLine(k)) return void speak([k]);
  }
  if (points === 0) return say(isHe(lang) ? 'אין ניקוד' : 'No score');
  const slang = SLANG[isHe(lang) ? 'he' : 'en'][points];
  if (slang) return say(slang);
  return say(String(points), { rate: points >= 100 ? 0.95 : 1 });
}

export function callBust(lang) {
  if (liveTakesOver()) return;
  if (rec(lang)) return void speak([take('noScore')], { interrupt: true });
  say(isHe(lang) ? 'אין ניקוד' : 'No score', { interrupt: true });
}

/** Leg or match won; on a 170 checkout, the big fish. */
export function callGameShot({ names, matchOver, checkout, lang }) {
  if (liveTakesOver()) return;
  const he = isHe(lang);
  if (rec(lang)) {
    if (checkout === 170) speak(['fish.0'], { interrupt: true });
    speak([matchOver ? 'shotMatch.0' : take('shot'), ...named(names)], { interrupt: checkout !== 170 });
    return;
  }
  if (checkout === 170) say(he ? 'הדג הגדול! מאה שבעים!' : 'The big fish! One hundred and seventy!', { interrupt: true, rate: 0.95 });
  const shot = he ? (matchOver ? `סגירה, והמשחק, ${heTo(names)}!` : `סגירה ${heTo(names)}!`) : matchOver ? `Game shot, and the match, ${names}!` : `Game shot, ${names}!`;
  say(shot, { interrupt: checkout !== 170, rate: 0.95 });
}

/** Turn start: only when a finish is on, like a TV referee ("Gabby, you require 32"). */
export function callUpNext({ require, lang, name }) {
  if (liveTakesOver()) return;
  if (!require) return;
  if (rec(lang) && hasLine(`r${require}`)) return void speak([...named(name, 'b'), `r${require}`]);
  say(isHe(lang) ? `נשארו ${require}` : `You require ${require}`);
}

/** Player introduction for the start of a match. */
export function callGameOn(lang) {
  if (liveTakesOver()) return;
  if (rec(lang)) return void speak([take('gameOn')]);
  say(isHe(lang) ? 'המשחק מתחיל!' : 'Game on!', { rate: 0.95 });
}

/** Walk-on: "Introducing... Gabby!" as one natural sentence. */
export function callIntro(name, lang) {
  if (liveTakesOver()) return;
  if (rec(lang)) return void speak(hasNameVoice(name) ? ['introLead.0', { name, kind: 'a' }] : ['introAny.0'], { interrupt: true });
  say(isHe(lang) ? `ועכשיו, ${name}!` : `Introducing, ${name}!`, { interrupt: true, rate: 0.95 });
}

export function callVersus(a, b, lang) {
  if (liveTakesOver()) return;
  if (rec(lang)) {
    if (hasNameVoice(a) && hasNameVoice(b)) speak([{ name: a, kind: 'a' }, 'versus.0', { name: b, kind: 'a' }], { interrupt: true });
    return;
  }
  say(isHe(lang) ? `${a} נגד ${b}` : `${a}, versus ${b}`, { interrupt: true, rate: 0.95 });
}

/** The face-off record: "Gabby leads 7 to 4" / all square. */
export function callRivalry({ lead, w, l, lang }) {
  if (liveTakesOver()) return;
  const he = isHe(lang);
  if (rec(lang)) return void speak(lead ? [...named(lead, 'b'), 'leads.0'] : ['even.0']);
  if (!lead) say(he ? `שוויון, ${w} מול ${l}` : `All square, ${w} games each`, { rate: 0.95 });
  else say(he ? `${lead} ביתרון, ${w} מול ${l}` : `${lead} leads, ${w} to ${l}`, { rate: 0.95 });
}

/** The trophy ceremony: "Ladies and gentlemen, the cup goes to… Gabby!" */
export function callChampion(name, lang) {
  if (liveTakesOver()) return;
  if (rec(lang)) return void speak(hasNameVoice(name) ? ['champLead.0', { name, kind: 'a' }] : ['champAny.0'], { interrupt: true });
  say(isHe(lang) ? `גבירותיי ורבותיי, הגביע הולך ${heTo(name)}!` : `Ladies and gentlemen, your champion, ${name}!`, { interrupt: true, rate: 0.95 });
}

/** The settings screen's "test the caller". */
export function callCheck(lang, name) {
  if (rec(lang)) return void speak(['check.0'], { interrupt: true });
  say(isHe(lang) ? `בדיקת קריין. התור של ${name ?? 'גבי'}, נשארו 40` : `Caller check. ${name ?? 'Player one'}, you require 40`, { interrupt: true, force: true });
}
