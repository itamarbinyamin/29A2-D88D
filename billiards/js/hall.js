// A quick match with whoever is looking for one right now, without a code. Everyone who looks says so in one hall on the
// public relays (relay.js). Two who hear each other agree there on the code of a room, and leave the hall for it.
import { Line, secrets, Relays } from './relay.js';

const EVERY = 1600, ANSWER = 5000;                       // how often to call out; how long an answer may take
export class Hall {
  // me: my id in rooms. code(): makes a room code. on.found({host, code, who}), on.others(n): how many more are looking.
  constructor(urls, me, code, on) { Object.assign(this, { urls, me, code, on, near: new Map(), shy: new Map(), asked: null, mate: null }); }
  static available(urls) { return urls.length > 0 && Relays.available(); }
  get up() { return !!this.lines?.some(l => l.up); }

  async open() {
    const s = await secrets('quick-hall-1'); if (this.closed) return;
    this.lines = this.urls.map(u => new Line(u, s, 'all', m => this.hear(m))); this.timer = setInterval(() => this.call(), EVERY); this.call();
  }
  say(m) { for (const l of this.lines) l.send('all', { ...m, id: this.me }); }
  call() {
    const t = Date.now(); for (const [id, at] of this.near) if (t - at > 7000) this.near.delete(id); for (const [id, at] of this.shy) if (t - at > 12000) this.shy.delete(id);
    if (this.asked && t - this.asked.at > ANSWER) { this.shy.set(this.asked.id, t); this.asked = null; }
    if (!this.mate) this.say({ c: 'here' }); this.on.others?.(this.near.size);
  }

  // Of two, the one whose id comes first opens the room; the other asks. The first to ask gets the place.
  hear(m) {
    const id = m.id, t = Date.now(); if (this.closed || typeof id !== 'string' || id.length > 24 || id === this.me) return;
    if (m.c === 'here') { const fresh = !this.near.has(id); this.near.set(id, t); if (fresh) this.on.others?.(this.near.size); if (!this.mate && !this.asked && id < this.me && !this.shy.has(id)) { this.asked = { id, at: t }; this.say({ c: 'ask', to: id }); } return; }
    if (m.to !== this.me) return;
    if (m.c === 'ask') {
      if (this.mate) { this.say(this.mate.id === id ? { c: 'yes', to: id, code: this.mate.code } : { c: 'no', to: id }); return; }
      if (this.asked) { this.say({ c: 'no', to: id }); return; }                                  // waiting for an answer myself
      this.mate = { id, code: this.code() }; this.say({ c: 'yes', to: id, code: this.mate.code }); this.on.found({ host: true, code: this.mate.code, who: id });
    } else if (this.asked?.id === id && !this.mate) {
      if (m.c === 'yes' && /^[A-Z0-9]{5}$/.test(m.code)) { this.mate = { id, code: m.code }; this.asked = null; this.on.found({ host: false, code: m.code, who: id }); } else if (m.c === 'no') { this.shy.set(id, t); this.asked = null; }
    }
  }
  // It did not work out with that one: look on.
  again() { if (this.mate) this.shy.set(this.mate.id, Date.now()); this.mate = this.asked = null; }
  wake() { for (const l of this.lines || []) l.wake(); }
  close() { this.closed = true; clearInterval(this.timer); for (const l of this.lines || []) l.close(); }
}

// Strangers see a name made here, never what somebody typed.
const WHO = ['נמר', 'ברק', 'עיט', 'זאב', 'דולפין', 'ינשוף', 'אריה', 'פנתר', 'שועל', 'קיפוד', 'לוויתן', 'דרקון', 'כוכב', 'סוס', 'דוב', 'עורב'], HOW = ['שקט', 'מהיר', 'כחול', 'ירוק', 'זהוב', 'חייכן', 'ממוקד', 'נועז', 'סגול', 'קופצני', 'רגוע', 'חכם', 'סקרן'];
export function nick(id) { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 1000003; return `${WHO[h % WHO.length]} ${HOW[(h >> 4) % HOW.length]}`; }
