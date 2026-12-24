// Held stunts pay for every full second at once (a wheelie: 5 a second). Single tricks chain into a combo.
const PAY = { wheelie: { n: 'WHEELIE', rate: 5, min: 1 }, stoppie: { n: 'STOPPIE', rate: 10, min: .5 }, drift: { n: 'DRIFT', rate: 5, min: .6 }, burn: { n: 'BURNOUT', rate: 2, min: 1 } };
// Stunts to cash: tricks chain into a combo that is banked after a clean pause and lost in a crash.
export class Score {
  constructor() { this.reset(); }
  reset() { this.tick = 0; this.cur = null; this.pend = 0; this.mult = 1; this.idle = 0; this.fast = 0; this.out = []; this.last = ''; }
  _add(name, cash) { cash = Math.round(cash); if (cash < 1) return; this.pend += cash; this.last = name; this.idle = 0; this.mult = Math.min(3, this.mult + .25); this.out.push({ name, cash }); }
  _end() { const c = this.cur; this.cur = null; if (!c) return; const q = PAY[c.k]; if (c.t < q.min) return; const bonus = c.k === 'wheelie' ? (c.t > 30 ? 500 : c.t > 20 ? 200 : c.t > 10 ? 60 : 0) : 0; if (bonus) { this._add('LONG WHEELIE', bonus); return; } this.last = q.n; this.idle = 0; }
  miss() { this._add('NEAR MISS', 20); }
  step(dt, b, moved) {
    if (b.crash) { const lost = this.pend; this.cur = null; this.pend = 0; this.mult = 1; b.landed = null; return lost ? -lost : 0; }
    const k = b.air ? null : b.wheelie > .3 ? 'wheelie' : b.wheelie < -.2 ? 'stoppie' : Math.abs(b.drift) > .22 && b.v > 6 ? 'drift' : b.burn > .6 ? 'burn' : null;
    if (this.cur && this.cur.k !== k) { this.cur.gap = (this.cur.gap || 0) + dt; if (this.cur.gap > .25) this._end(); } if (k && !this.cur) this.cur = { k, d: 0, t: 0, paid: 0 }; if (this.cur && this.cur.k === k) { this.cur.gap = 0; this.cur.d += b.v * dt; this.cur.t += dt; const q = PAY[k]; if (Math.floor(this.cur.t) > (this.cur.paid || 0)) { this.cur.paid = Math.floor(this.cur.t); this.tick = q.rate; } }
    if (b.landed) { const l = b.landed; b.landed = null; if (l.flips) { const n = Math.abs(l.flips); this._add((n > 1 ? n + '× ' : '') + (l.flips > 0 ? 'BACKFLIP' : 'FRONTFLIP'), 250 * n * n); } else if (l.t > .75) this._add('BIG AIR', l.t * l.t * 45); }
    if (b.v > Math.max(24, b.spec.vg.at(-1) * .8) && !b.offroad) { this.fast += b.v * dt; if (this.fast > 600) { this.fast = 0; this._add('SPEED', 25); } }
    if (this.pend && !this.cur && !b.air) { this.idle += dt; if (this.idle > 2.6) { const c = Math.round(this.pend * this.mult); this.pend = 0; this.mult = 1; this.idle = 0; return c; } } return 0;
  }
  // text for the trick in progress
  live(b) { const c = this.cur; if (b.air && b.airT > .5) return ['AIR', b.airT.toFixed(1) + ' s']; if (c && c.t > .5) return [PAY[c.k].n, c.t.toFixed(1) + ' s', c.paid * PAY[c.k].rate]; return null; }
}
