// The announcer: a few words at the right moment, in the Hebrew voice that the phone already has, so nothing is
// downloaded. Where there is no such voice the announcer stays silent.
import { POCKETS } from './physics.js';
import { groupOf, remaining } from './rules.js';
import { banked } from './drills.js';

export const LINES = {
  start: ['בהצלחה', 'מתחילים'], stage: [({ n, name }) => `שלב ${n}. ${name}`], found: ['נמצא יריב. בהצלחה'],
  opening: ['פתיחה יפה', 'נכנס כבר בפתיחה'], solid: ['משחקים על המלאים'], stripe: ['משחקים על הפסים'],
  pot: ['מכה יפה', 'יפה מאוד', 'נקי', 'בול בכיס'], long: ['מרחוק! מכה יפה', 'איזו מכה, מכל השולחן'], bank: ['דרך הדופן! איזה יופי', 'דופן, וכיס!'], many: [({ n }) => n === 2 ? 'שניים במכה אחת!' : `${n} כדורים במכה אחת!`],
  three: ['שלושה ברצף'], four: ['ארבעה ברצף'], run: ['איזה רצף!', 'אי אפשר לעצור את זה'], eight: ['נשאר רק כדור שמונה', 'עכשיו כדור שמונה'],
  scratch: ['הלבן בפנים. עבירה'], foul: ['עבירה'], win: ['כדור שמונה בפנים! ניצחון', 'כדור שמונה, וזה נגמר!'], early: ['כדור שמונה נכנס מוקדם מדי'],
  time: ['עשר שניות'], perfect: ['מושלם!'], done: ['יפה'], clear: ['שולחן נקי!'],
};
// What matters more may cut off what matters less.
const WEIGHT = { win: 5, early: 5, scratch: 4, eight: 4, found: 4, stage: 3, foul: 3, many: 3, bank: 3, run: 3, four: 3, three: 3, solid: 3, stripe: 3, opening: 3, time: 3, perfect: 3, clear: 3, long: 2, start: 2, done: 2, pot: 1 };

// The one thing worth saying about a shot: [kind, data], or null. was: the game before it; j: what judge() said; saved: the balls before.
export function remark(was, j, events, saved, balls) {
  const g = j.game, by = was.turn, group = g.groups[by];
  if (g.winner !== null) return [g.winner === by ? 'win' : 'early', {}];
  if (j.foul) return [j.foul === 'scratch' ? 'scratch' : 'foul', {}];
  const own = j.potted.filter(id => id && id !== 8 && (!was.broke || groupOf(id) === group)); if (!own.length) return null;
  if (!was.broke) return ['opening', {}]; if (j.msg === 'groups') return [group, {}]; if (!remaining(balls, group)) return ['eight', {}];
  if (own.length > 1) return ['many', { n: own.length }]; if (own.some(id => banked(events, id))) return ['bank', {}];
  if (g.streak >= 3) return [g.streak === 3 ? 'three' : g.streak === 4 ? 'four' : 'run', {}];
  const far = own.some(id => { const e = events.find(e => e.k === 'pot' && e.a === id), p = POCKETS[e?.p], b = saved?.[id]; return p && b && Math.hypot(p.x - b[0], p.y - b[1]) > 0.95; }); return [far ? 'long' : 'pot', {}];
}

export class Voice {
  // level(): 0 to 1, how loud; 0 when it is turned off.
  constructor({ level = () => 1, synth = globalThis.speechSynthesis, Words = globalThis.SpeechSynthesisUtterance, rnd = Math.random, now = () => Date.now() } = {}) {
    Object.assign(this, { level, synth, Words, rnd, now, last: {}, weight: 0, quietTill: 0 }); if (!synth || !Words) return; this.find(); synth.addEventListener?.('voiceschanged', () => this.find());
  }
  // Best first: a voice that lives on the phone, then one that is said to be good.
  find() { const good = v => (v.localService ? 2 : 0) + (/premium|enhanced|natural|neural/i.test(v.name) ? 1 : 0); this.voice = [...this.synth.getVoices()].filter(v => /^(he|iw)\b/i.test(v.lang)).sort((a, b) => good(b) - good(a))[0] || null; }
  get able() { return !!this.voice; }
  // Phones let a page speak only after it spoke once in answer to a touch.
  unlock() { if (this.open || !this.able) return; this.open = true; const u = new this.Words(' '); u.volume = 0; u.voice = this.voice; u.lang = this.voice.lang; try { this.synth.speak(u); } catch { /* not allowed */ } }
  stop() { this.weight = 0; if (this.able) this.synth.cancel(); }

  say(kind, data = {}) {
    const w = WEIGHT[kind], v = this.level(); if (!this.able || !(v > 0.01) || !LINES[kind]) return ''; const t = this.now();
    if (kind === 'pot' && (t < this.quietTill || this.rnd() > 0.45)) return '';            // not after every ball
    if (this.weight && t < this.until) { if (w <= this.weight) return ''; this.synth.cancel(); }
    const l = LINES[kind]; let i = Math.floor(this.rnd() * l.length); if (l.length > 1 && i === this.last[kind]) i = (i + 1) % l.length; this.last[kind] = i; const text = typeof l[i] === 'function' ? l[i](data) : l[i];
    const u = this.words = new this.Words(text); u.voice = this.voice; u.lang = this.voice.lang; u.volume = Math.min(1, v); u.rate = 1.05; u.pitch = 1; const end = () => { if (this.words === u) this.weight = 0; }; u.onend = u.onerror = end;
    this.weight = w; this.until = t + 1200 + text.length * 110; this.quietTill = t + 9000; try { this.synth.speak(u); } catch { this.weight = 0; return ''; } return text;
  }
}
