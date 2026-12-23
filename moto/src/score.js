// Stunts to cash: tricks chain into a combo that is banked after a clean pause and lost in a crash.
export class Score {
  constructor() { this.reset(); }
  reset() { this.cur = null; this.pend = 0; this.mult = 1; this.idle = 0; this.fast = 0; this.out = []; this.last = ''; }
  _add(name, cash) { cash = Math.round(cash); if (cash < 1) return; this.pend += cash; this.last = name; this.idle = 0; this.mult = Math.min(5, this.mult + .5); this.out.push({ name, cash }); }
  _end() { const c = this.cur; this.cur = null; if (!c) return; if (c.k === 'wheelie' && c.d > 12) this._add('ווילי', c.d * .55 * (1 + c.t / 14)); else if (c.k === 'stoppie' && c.d > 5) this._add('סטופי', c.d * 3); else if (c.k === 'drift' && c.d > 8) this._add('דריפט', c.d * 1.5); else if (c.k === 'burn' && c.t > 1.5) this._add('ברנאאוט', c.t * 9); }
  miss() { this._add('מעבר צמוד', 45); }
  step(dt, b, moved) {
    if (b.crash) { const lost = this.pend; this.cur = null; this.pend = 0; this.mult = 1; b.landed = null; return lost ? -lost : 0; }
    const k = b.air ? null : b.wheelie > .3 ? 'wheelie' : b.wheelie < -.2 ? 'stoppie' : Math.abs(b.drift) > .22 && b.v > 6 ? 'drift' : b.burn > .6 ? 'burn' : null;
    if (this.cur && this.cur.k !== k) { this.cur.gap = (this.cur.gap || 0) + dt; if (this.cur.gap > .25) this._end(); } if (k && !this.cur) this.cur = { k, d: 0, t: 0 }; if (this.cur && this.cur.k === k) { this.cur.gap = 0; this.cur.d += b.v * dt; this.cur.t += dt; }
    if (b.landed) { const l = b.landed; b.landed = null; if (l.flips) { const n = Math.abs(l.flips); this._add((n > 1 ? n + '× ' : '') + (l.flips > 0 ? 'סלטה אחורה' : 'סלטה קדימה'), 420 * n * n); } else if (l.t > .75) this._add('קפיצה', l.t * l.t * 48); }
    if (b.v > 44 && !b.offroad) { this.fast += b.v * dt; if (this.fast > 600) { this.fast = 0; this._add('מהירות', 40); } }
    if (this.pend && !this.cur && !b.air) { this.idle += dt; if (this.idle > 2.6) { const c = Math.round(this.pend * this.mult); this.pend = 0; this.mult = 1; this.idle = 0; return c; } } return 0;
  }
  // text for the trick in progress
  live(b) { const c = this.cur; if (b.air && b.airT > .5) return ['אוויר', b.airT.toFixed(1) + ' ש׳']; if (c && c.t > .5) return [{ wheelie: 'ווילי', stoppie: 'סטופי', drift: 'דריפט', burn: 'ברנאאוט' }[c.k], c.k === 'burn' ? c.t.toFixed(1) + ' ש׳' : Math.round(c.d) + ' מ׳']; return null; }
}
