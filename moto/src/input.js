import { clamp, lerp } from './track.js';
// Touch (thumb slider or phone tilt), keyboard and gamepad, merged into throttle / brake / steer.
// a button or key turned into a thumb-stick: a tap gives a small nudge, holding builds up to full in about half a second
const press = (v, to, dt) => { if (!to) return Math.abs(v) < .02 ? 0 : v * Math.exp(-dt * 9); if (v * to < 0) v *= Math.exp(-dt * 16); if (v * to < .3) v = to * Math.min(.3, Math.max(0, v * to) + dt * 4.5); return to * Math.min(1, v * to + dt * 1.9); };
export class Input {
  constructor(el, opt) { this.el = el; this.opt = opt; this.throttle = this.brake = this.steer = 0; this.keys = new Set(); this.tilt = 0; this.tiltOk = false; this.touch = { steer: 0, t: 0, b: 0, w: 0, s: 0, r: 0, l: 0, rt: 0, u: 0 }; this.wheelie = this.stoppie = this.rear = this.btn = 0;
    addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; this.keys.add(e.code); if (/Arrow|Space/.test(e.code)) e.preventDefault(); this.onkey?.(e.code); }); addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.clear());
    this.pads = [['gas', 't'], ['brk', 'b'], ['whe', 'w'], ['stp', 's'], ['rear', 'r'], ['left', 'l'], ['right', 'rt'], ['tur', 'u']].map(([n, k]) => ({ e: el[n], k })); this.sid = null; this.sx = 0;
    // Fingers: never remembered. Every touch event lists the fingers really on the glass, and all buttons are worked out again from that list.
    const sync = ev => { if (ev.type === 'touchstart' && ev.cancelable && (this._padOf(ev.target) || this.el.steer.contains(ev.target))) ev.preventDefault(); this._fingers(ev.touches, ev.type === 'touchstart' ? ev.changedTouches : null); };
    for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(t, sync, { capture: true, passive: false });
    // mouse: one pointer, let go anywhere
    const drop = e => { if (e.pointerType !== 'touch' && this.mouse) { this.mouse = null; this._fingers([]); } }; addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || !(this._padOf(e.target) || this.el.steer.contains(e.target))) return; this.mouse = { identifier: 'm', target: e.target, clientX: e.clientX }; this._fingers([this.mouse], [this.mouse]); }, true);
    addEventListener('pointermove', e => { if (this.mouse && e.pointerType !== 'touch') { if (!e.buttons) return drop(e); this.mouse.clientX = e.clientX; this._fingers([this.mouse]); } }, true); addEventListener('pointerup', drop, true); addEventListener('pointercancel', drop, true);
    for (const p of [...this.pads.map(p => p.e), el.steer]) p.addEventListener('contextmenu', e => e.preventDefault());
    for (const t of ['pagehide', 'orientationchange']) addEventListener(t, () => this.clear()); document.addEventListener('visibilitychange', () => this.clear()); }
  _padOf(n) { return this.pads.find(p => p.e.contains(n)); }
  _fingers(list, fresh) {
    const on = new Set(), { left, right, steer } = this.el; let slide = null; for (const t of list) { const p = this._padOf(t.target); if (p) { if (p.k === 'l' || p.k === 'rt') { const a = left.getBoundingClientRect(), b = right.getBoundingClientRect(); on.add(t.clientX < (a.right + b.left) / 2 ? 'l' : 'rt'); } else on.add(p.k); } else if (steer.contains(t.target)) slide = t; } // a thumb may slide from one arrow to the other
    for (const p of this.pads) { const v = on.has(p.k) ? 1 : 0; if (v && !this.touch[p.k]) navigator.vibrate?.(8); this.touch[p.k] = v; p.e.classList.toggle('on', !!v); }
    if (!slide) { if (this.sid !== null) { this.sid = null; this._knob(0); } return; } const r = this.el.knob.parentElement.getBoundingClientRect(), c = r.left + r.width / 2, x = slide.clientX; if (this.sid !== slide.identifier || fresh && [...fresh].some(f => f.identifier === slide.identifier)) { this.sid = slide.identifier; this.sx = Math.abs(x - c) < 34 ? x : clamp(x, c - 40, c + 40); } this._knob(clamp((x - this.sx) / 62, -1, 1));
  }
  _knob(v) { this.touch.steer = v; this.el.knob.style.transform = `translate(calc(-50% + ${v * 62}px),-50%)`; this.el.steer.classList.toggle('on', this.sid !== null); }
  clear() { this.keys.clear(); this.mouse = null; this.sid = null; for (const k in this.touch) this.touch[k] = 0; this.btn = this.ks = 0; for (const p of this.pads) p.e.classList.remove('on'); this._knob(0); }
  async enableTilt() { try { const D = window.DeviceOrientationEvent; if (!D) return false; if (D.requestPermission && await D.requestPermission() !== 'granted') return false; if (!this._ti) { this._ti = 1; addEventListener('deviceorientation', e => { if (e.beta == null) return; this.tiltOk = true; const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), a = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180; const r = ux * Math.cos(a) - uy * Math.sin(a), u = ux * Math.sin(a) + uy * Math.cos(a), z = Math.cos(b) * Math.cos(g); this.tilt = Math.atan2(-r, Math.hypot(u, z)); }); } return true; } catch { return false; } }
  update(dt, v) {
    const k = this.keys, h = (...a) => a.some(c => k.has(c)); let t = this.touch.t, b = this.touch.b, s = this.touch.steer; if (h('ArrowUp', 'KeyW')) t = 1; if (h('ArrowDown', 'KeyS', 'Space')) b = 1; const ks = (h('ArrowRight', 'KeyD') ? 1 : 0) - (h('ArrowLeft', 'KeyA') ? 1 : 0); this.ks = press(this.ks || 0, ks, dt); if (Math.abs(this.ks) > .02) s = this.ks;
    { const d = this.touch.rt - this.touch.l; this.btn = press(this.btn, d, dt); if (Math.abs(this.btn) > .02 && !this.touch.steer) s = this.btn; }
    this.wheelie = this.touch.w || h('ShiftLeft', 'ShiftRight', 'KeyF', 'KeyQ') ? 1 : 0; this.stoppie = this.touch.s || h('KeyE') ? 1 : 0; this.turbo = this.touch.u || h('KeyT', 'KeyN') ? 1 : 0; this.rear = this.touch.r || h('KeyX', 'ControlLeft') ? 1 : 0;
    if (this.opt.steer === 'tilt' && this.tiltOk) { const d = this.tilt * 57.3, a = Math.abs(d); s = Math.sign(d) * clamp((a - 1.8) / 24, 0, 1); }
    for (const g of navigator.getGamepads?.() || []) if (g) { if (Math.abs(g.axes[0]) > .08) s = g.axes[0]; t = Math.max(t, g.buttons[7]?.value || 0); b = Math.max(b, g.buttons[6]?.value || 0); if (g.buttons[0]?.pressed) this.wheelie = 1; if (g.buttons[1]?.pressed) this.stoppie = 1; if (g.buttons[2]?.pressed) this.rear = 1; if (g.buttons[3]?.pressed || g.buttons[5]?.pressed) this.turbo = 1; }
    if (this.turbo && !b) t = 1; if (this.wheelie && !b && t < .75) t = .75; // the wheelie button feeds its own throttle
    if (this.opt.auto && !b) t = 1; this.throttle = b > .3 && !(v < 1.5 && t > .5) ? 0 : t; this.brake = b; this.reverse = b > .5; this.steer = s; return this;
  }
}
