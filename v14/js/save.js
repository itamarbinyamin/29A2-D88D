// The player's own record: coins, things owned, progress, settings. It lives in this browser only.
import { KINDS, free, find } from './goods.js';
import { STAGES } from './career.js';
import { DRILLS } from './drills.js';
import { PARTS, FIRST, decode, partId, designPrice } from './design.js';

export const KEY = 'pool-save';
export const COUNTS = ['matches', 'wins', 'losses', 'friends', 'friendWins', 'duoWins', 'hardWins', 'maxWins', 'shots', 'potShots', 'pots', 'fouls', 'banks', 'breakPots', 'cleanWins', 'run', 'goals', 'earned', 'spent', 'minutes'];
export const SETTINGS = { volume: 0.9, buzz: true, sens: 1, quality: 'auto', lefty: false, lines: true, voice: true };

export const fresh = () => ({
  v: 1, coins: 100, xp: 0, own: Object.fromEntries(Object.keys(KINDS).map(k => [k, free(k)])),
  use: { cue: 'house', cloth: 'green', table: 'mahogany', balls: 'classic', fx: 'dust', face: 'b1' }, trial: null, parts: [], mine: FIRST,
  stats: Object.fromEntries(COUNTS.map(k => [k, 0])), ach: {}, stars: STAGES.map(() => 0), drills: {},
  day: { date: '', c: {}, got: [] }, streak: { last: '', n: 0, best: 0 }, tutorial: false, ads: { date: '', n: 0, coins: 0 }, paid: [], set: { ...SETTINGS },
});

// Whatever was stored - an older version, a damaged one, one edited by hand - becomes a record that the game can use.
export function clean(d) {
  const f = fresh(); if (!d || typeof d !== 'object') return f;
  const num = (v, lo, hi, or) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or, int = (v, hi, or = 0) => Math.floor(num(v, 0, hi, or));
  const day = v => /^\d{4}-\d\d-\d\d$/.test(v) ? v : '', obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  f.coins = int(d.coins, 1e7, f.coins); f.xp = int(d.xp, 1e7);
  for (const k of Object.keys(KINDS)) {
    const has = Array.isArray(obj(d.own)[k]) ? d.own[k] : []; f.own[k] = KINDS[k].map(x => x.id).filter(id => f.own[k].includes(id) || has.includes(id));
    const u = obj(d.use)[k]; if (f.own[k].includes(u)) f.use[k] = u;
  }
  const all = PARTS.flatMap((p, i) => p.list.map((_, n) => partId(i, n))); f.parts = Array.isArray(d.parts) ? all.filter(x => d.parts.includes(x)) : []; if (decode(d.mine) && !designPrice(f, d.mine)) f.mine = d.mine;
  const t = obj(d.trial); if (KINDS.cue.some(c => c.id === t.id) && int(t.left, 9) > 0) f.trial = { id: t.id, left: int(t.left, 9) };
  for (const k of COUNTS) f.stats[k] = int(obj(d.stats)[k], 1e9);
  for (const [k, v] of Object.entries(obj(d.ach))) if (/^[a-z0-9]{2,12}$/.test(k) && v) f.ach[k] = 1;
  f.stars = f.stars.map((_, i) => int(Array.isArray(d.stars) ? d.stars[i] : 0, 3));
  for (const x of DRILLS) { const n = int(obj(d.drills)[x.id], 3); if (n) f.drills[x.id] = n; }
  const y = obj(d.day); f.day = { date: day(y.date), c: Object.fromEntries(Object.entries(obj(y.c)).filter(([k]) => /^[a-z]{2,10}$/.test(k)).map(([k, v]) => [k, int(v, 1e6)])), got: Array.isArray(y.got) ? y.got.filter(i => [0, 1, 2, 3].includes(i)) : [] };
  const s = obj(d.streak); f.streak = { last: day(s.last), n: int(s.n, 1e5), best: int(s.best, 1e5) };
  const a = obj(d.ads); f.ads = { date: day(a.date), n: int(a.n, 1e4), coins: int(a.coins, 1e6) };
  f.tutorial = !!d.tutorial; f.paid = Array.isArray(d.paid) ? d.paid.filter(x => typeof x === 'string').slice(-40) : [];
  const o = obj(d.set); f.set = { volume: num(o.volume, 0, 1, 0.9), buzz: o.buzz !== false, sens: num(o.sens, 0.4, 2, 1), quality: ['auto', 'high', 'low'].includes(o.quality) ? o.quality : 'auto', lefty: !!o.lefty, lines: o.lines !== false, voice: o.voice !== false };
  return f;
}

// me: the record. change(f) reads it again first, so that two open tabs do not undo each other.
export class Save {
  constructor(store = globalThis.localStorage) { this.store = store; this.me = this.read(); this.on = []; }
  read() { try { return clean(JSON.parse(this.store.getItem(KEY))); } catch { return this.me || fresh(); } }
  change(f) {
    this.me = this.read(); const out = f(this.me); try { this.store.setItem(KEY, JSON.stringify(this.me)); } catch { /* private mode: it lasts as long as the page */ }
    for (const g of this.on) g(this.me); return out;
  }
  reset() { return this.change(me => { const set = me.set; Object.assign(me, fresh(), { set }); }); }
  // What is in use. The player's own cue goes by the code of its design, with the gifts of the best cue that the player has.
  get using() {
    return kind => { const x = kind === 'cue' && this.me.trial ? find('cue', this.me.trial.id) : find(kind, this.me.use[kind]); return x.id === 'mine' ? { ...x, id: this.me.mine, stats: this.best } : x; };
  }
  get best() { const sum = c => c.stats.reduce((a, b) => a + b, 0); return KINDS.cue.filter(c => this.me.own.cue.includes(c.id)).reduce((a, c) => sum(c) > sum(a) ? c : a).stats; }
}
