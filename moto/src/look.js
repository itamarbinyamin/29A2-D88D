// Looking around while riding: a finger dragged over the open part of the screen (or the mouse, or the right stick) turns the view
// without changing the camera. Let go and it waits a moment, then swings back to the road; standing still it stays where it was left.
import { clamp } from './track.js';
const UP = .62, DOWN = 1.15, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export class Look {
  constructor(on) { // on(): whether there is a ride to look around in
    const open = n => !n.closest?.('button,input,a,summary,dialog,.panel,.steer,#shop,#diag,#rot,[role=slider],[role=dialog]'); // anywhere but on something that can be pressed
    this.yaw = this.pitch = this.ty = this.tp = 0; this.id = null; this.rest = 9; this.used = false; const T = ev => { for (const t of ev.changedTouches) if (t.identifier === this.id) return t; };
    const gone = ev => { if (this.id !== null && this.id !== 'mouse' && ![...ev.touches].some(t => t.identifier === this.id)) this._up(); }; // the list of fingers really on the glass decides, not what was remembered
    addEventListener('touchstart', ev => { gone(ev); if (this.id !== null || !on()) return; for (const t of ev.changedTouches) if (open(t.target)) { this._down(t.identifier, t.clientX, t.clientY); break; } }, { passive: true });
    addEventListener('touchmove', ev => { gone(ev); const t = T(ev); if (t) this._move(t.clientX, t.clientY); }, { passive: true });
    for (const n of ['touchend', 'touchcancel']) addEventListener(n, gone, { passive: true });
    addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && open(e.target) && on()) this._down('mouse', e.clientX, e.clientY); }); addEventListener('pointermove', e => { if (this.id === 'mouse' && e.pointerType !== 'touch') e.buttons ? this._move(e.clientX, e.clientY) : this._up(); });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (this.id === 'mouse' && e.pointerType !== 'touch') this._up(); }); for (const n of ['blur', 'pagehide', 'orientationchange']) addEventListener(n, () => this._up());
  }
  _down(id, x, y) { this.id = id; this.x = x; this.y = y; this.go = false; }
  _move(x, y) { let dx = x - this.x, dy = y - this.y; if (!this.go) { if (Math.hypot(dx, dy) < 9) return; this.go = this.used = true; dx = dy = 0; } this.x = x; this.y = y; const k = 2.5 / Math.min(innerWidth, innerHeight); this.ty += dx * k; this.tp = clamp(this.tp - dy * k, -DOWN, UP); this.rest = 0; }
  _up() { this.id = null; this.go = false; }
  reset() { this._up(); this.yaw = this.pitch = this.ty = this.tp = 0; this.rest = 9; }
  // v: how fast the bike goes. After it, yaw (right is plus) and pitch (up is plus) say how far the view is turned
  update(dt, v) {
    for (const g of navigator.getGamepads?.() || []) if (g?.mapping === 'standard') { const a = g.axes[2] || 0, b = g.axes[3] || 0; if (Math.hypot(a, b) > .18) { this.ty += a * dt * 2.6; this.tp = clamp(this.tp - b * dt * 1.8, -DOWN, UP); this.rest = 0; } }
    if (this.id === null || !this.go) { this.rest += dt; if (this.rest > .9 && v > 2) { const e = Math.exp(-dt * Math.min(3.2, (this.rest - .9) * 5)); this.ty = wrap(this.ty) * e; this.yaw = this.ty + wrap(this.yaw - this.ty); this.tp *= e; } }
    const k = 1 - Math.exp(-dt * 16); this.yaw += (this.ty - this.yaw) * k; this.pitch += (this.tp - this.pitch) * k; if (Math.abs(this.yaw) + Math.abs(this.pitch) < 1e-4 && this.rest > 1) this.yaw = this.pitch = this.ty = this.tp = 0;
  }
}
