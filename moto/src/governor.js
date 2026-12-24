// Keeps the picture as good as the phone can carry. Slow frames alone prove nothing: a phone saving battery shows
// 30 a second whatever is drawn. So the first time frames come slowly, try a much lighter picture for a moment;
// if that does not help, the limit is the screen and full quality stays.
export const LEVELS = [{ k: 1, lite: 0 }, { k: .88, lite: 0 }, { k: .77, lite: 0 }, { k: .72, lite: 1 }, { k: .64, lite: 2 }, { k: .55, lite: 3, fx: 0 }];
export class Governor {
  constructor() { this.lvl = 0; this.w = []; this.state = 'run'; this.probed = this.capped = false; this.good = this.ups = 0; this.skip = 45; }
  push(dt) { // seconds; true when the level changed
    if (dt > .2) return false; if (this.skip > 0) { this.skip--; return false; } this.w.push(dt); if (this.w.length < 60) return false; const s = this.w.sort((a, b) => a - b), med = s[30], old = this.lvl; this.w = [];
    if (this.state === 'probe') { this.state = 'run'; if (med > this.base * .88) { this.capped = true; this.lvl = this.keep; } else this.lvl = Math.max(this.keep, 2); }
    else if (med > (this.capped ? .042 : .0245)) { this.good = 0; if (!this.probed) { this.probed = true; this.keep = this.lvl; this.base = med; this.state = 'probe'; this.lvl = 4; } else this.lvl = Math.min(LEVELS.length - 1, this.lvl + 1); }
    else if (med < .0178 && this.lvl > 0 && this.ups < 2) { if (++this.good >= 8) { this.good = 0; this.ups++; this.lvl--; } }
    if (this.lvl !== old) this.skip = 20; return this.lvl !== old;
  }
}
