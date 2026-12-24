// How many pixels to draw for each point of the screen.
// A slow phone gets fewer while things move, but only when that really makes it faster: a phone that is held at
// 30 frames a second (battery saver) or busy with something else stays sharp. When nothing moves, every pixel is drawn.
export class Sharp {
  constructor(screen = 1) {
    this.top = Math.min(screen, 2); this.low = Math.min(screen, 1.25); this.full = Math.min(screen, 3);
    this.dpr = this.top; this.ms = []; this.sum = 0; this.trial = null; this.cap = 0; this.upAt = 0; this.wait = 10;
  }

  // What the player asked for in the settings: 'high' never saves pixels, 'low' always does.
  prefer(q, screen) {
    this.top = Math.min(screen, q === 'low' ? 1.25 : 2); this.low = q === 'high' ? this.top : Math.min(screen, q === 'low' ? 1 : 1.25); this.full = Math.min(screen, q === 'low' ? 1.5 : 3); this.dpr = this.top; this.trial = null; this.cap = 0; this.ms = []; this.sum = 0;
  }

  // For a picture that stands still.
  get still() { return this.dpr < this.top ? this.top : this.full; }

  // The time one moving frame took; t in seconds. Returns the ratio for the next one.
  frame(ms, t) {
    this.ms.push(ms); this.sum += ms; if (this.sum < 1200 || this.ms.length < 9) return this.dpr;
    const m = this.ms.sort((a, b) => a - b)[this.ms.length >> 1], was = this.trial; this.ms = []; this.sum = 0; this.trial = null;
    if (was && this.dpr < was.dpr && m > was.ms * 0.85) { this.dpr = was.dpr; this.cap = m; return this.dpr; }          // fewer pixels, same speed: not the pixels
    if (was && this.dpr > was.dpr && m > 21) { this.dpr = was.dpr; this.upAt = t + this.wait; this.wait = Math.min(160, this.wait * 2); return this.dpr; }   // too many
    if (m < this.cap * 0.8) this.cap = 0;
    if (m > 25 && m > this.cap * 1.25 && this.dpr > this.low) { this.trial = { dpr: this.dpr, ms: m }; this.dpr = this.low; }
    else if (m < 19 && this.dpr < this.top && t >= this.upAt) { this.trial = { dpr: this.dpr, ms: m }; this.dpr = Math.min(this.top, this.dpr * 1.2); }
    return this.dpr;
  }
}
