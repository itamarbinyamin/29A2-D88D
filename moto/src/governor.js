// Keeps the ride even. What the eye calls a stutter is a frame that comes late, so late frames are counted: an average or a
// middle value hides them. Slow frames alone prove nothing: a phone saving battery shows 30 a second whatever is drawn. So the
// first time all frames come slowly, try a much lighter picture for a moment; if that does not help, the limit is the screen.
// tp: samples taken by the full-screen effects
export const LEVELS = [{ k: 1, lite: 0, tp: 10 }, { k: .88, lite: 0, tp: 8 }, { k: .77, lite: 0, tp: 7 }, { k: .70, lite: 1, tp: 6 }, { k: .62, lite: 2, tp: 5 }, { k: .54, lite: 3, tp: 4, fx: 0 }];
const N = 50, LATE = .0225;
export class Governor {
  constructor(lvl = 0) { this.lvl = Math.max(0, Math.min(LEVELS.length - 1, lvl | 0)); this.w = []; this.state = 'run'; this.probed = this.capped = false; this.good = this.floor = this.ups = 0; this.n = this.upAt = 0; this.skip = 45; }
  push(dt) { // seconds; true when the level changed
    if (dt > .2) return false; if (this.skip > 0) { this.skip--; return false; } this.w.push(dt); if (this.w.length < N) return false;
    this.n++; const s = this.w.sort((a, b) => a - b), med = s[N >> 1], old = this.lvl, top = LEVELS.length - 1, late = s.filter(x => x > (this.capped ? .042 : LATE)).length / N; this.w = [];
    if (this.capped && med < .02) this.capped = this.probed = false; // saving power is over
    if (this.state === 'probe') { this.state = 'run'; if (med > this.base * .88) { this.capped = true; this.lvl = this.keep; } else this.lvl = Math.min(top, this.keep + 2); }
    else if (med > .0245 && !this.probed && !this.capped) { this.good = 0; this.probed = true; this.keep = this.lvl; this.base = med; this.state = 'probe'; this.lvl = top; }
    else if (late > .10) { this.good = 0; if (this.ups && this.n - this.upAt < 60) this.floor = this.lvl + 1; this.lvl = Math.min(top, this.lvl + (late > .4 ? 2 : 1)); } // it was fine one step lighter: stay there from now on
    else if (late <= .02 && this.lvl > this.floor && this.ups < 3) { if (++this.good >= 14) { this.good = 0; this.lvl--; this.ups++; this.upAt = this.n; } }
    else if (late > .04) this.good = 0;
    if (this.lvl !== old) this.skip = 20; return this.lvl !== old;
  }
}
