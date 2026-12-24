// The detour. Many mobile networks don't let two phones reach each other directly, so the same room is
// also open on public MQTT relays, over ordinary secure web sockets. Everything is encrypted with a key
// made from the room code; a relay sees neither names nor shots.

// These are open test relays, free for anyone; the names and passwords below are the public ones.
export const RELAYS = ['wss://public:public@public.cloud.shiftr.io', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io/mqtt'];

const enc = new TextEncoder(), dec = new TextDecoder();
const text = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const packet = (kind, head, body = new Uint8Array(0)) => {
  let n = head.length + body.length; const len = []; do { len.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
  const out = new Uint8Array(1 + len.length + head.length + body.length); out[0] = kind; out.set(len, 1); out.set(head, 1 + len.length); out.set(body, 1 + len.length + head.length); return out;
};
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');

export async function secrets(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('bilyard-4f7c'), iterations: 60000 }, base, 384));
  return { key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), topic: 'bilyard/' + Array.from(bits.slice(32), b => b.toString(16).padStart(2, '0')).join('') };
}

// One relay: stays connected by itself, hears one address and can speak to any other in the room.
export class Line {
  constructor(url, { key, topic }, me, hear) {
    this.url = url; this.key = key; this.topic = topic; this.me = me; this.hear = hear; this.fails = 0; this.outQ = this.inQ = Promise.resolve();
    this.timer = setInterval(() => this.check(), 4000); this.open();
  }
  open() {
    if (this.dead) return; clearTimeout(this.wait); this.up = false; this.since = this.heard = Date.now(); let ws, buf = new Uint8Array(0); const [, scheme, user, pass, rest] = this.url.match(/^(wss?:\/\/)(?:(\w+):(\w+)@)?(.+)$/) || [];
    try { ws = this.ws = new WebSocket(scheme + rest, 'mqtt'); } catch { this.ws = null; this.again(); return; }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...text('MQTT'), 4, user ? 0xC2 : 2, 0, 30, ...text('bl' + random(8)), ...(user ? [...text(user), ...text(pass)] : [])]));
    ws.onclose = () => { if (this.ws === ws) this.again(); };
    ws.onmessage = e => {
      if (this.ws !== ws) return; this.heard = Date.now(); const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length); all.set(buf); all.set(add, buf.length); let i = 0;
      while (all.length - i >= 2) {
        let len = 0, sh = 0, j = i + 1, b; do { b = all[j++]; if (b === undefined) break; len |= (b & 127) << sh; sh += 7; } while (b & 128);
        if (b === undefined || all.length < j + len) break; this.take(all[i], all.subarray(j, j + len)); i = j + len;
      }
      buf = all.slice(i);
    };
  }
  take(kind, b) {
    if (kind === 0x20) { if (b[1]) { this.ws.close(); return; } this.ws.send(packet(0x82, [0, 1, ...text(`${this.topic}/${this.me}`), 0])); }
    else if (kind === 0x90) { if (b[2] > 2) { this.ws.close(); return; } this.up = true; this.fails = 0; this.onUp?.(); }
    else if (kind >> 4 === 3) {
      const data = b.slice(2 + (b[0] << 8 | b[1])); if (data.length < 28 || data.length > 60000) return;
      this.inQ = this.inQ.then(async () => { try { const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, this.key, data.subarray(12)))); if (!this.dead && m && typeof m === 'object') this.hear(m, this); } catch { /* not ours */ } });
    }
  }
  send(to, m) {
    this.outQ = this.outQ.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(JSON.stringify(m)))), body = new Uint8Array(12 + c.length); body.set(iv); body.set(c, 12);
      if (this.up && this.ws?.readyState === 1) this.ws.send(packet(0x30, text(`${this.topic}/${to}`), body));
    }).catch(() => {});
  }
  again() { const ws = this.ws; this.ws = null; this.up = false; try { ws?.close(); } catch { /* already gone */ } if (this.dead) return; clearTimeout(this.wait); this.wait = setTimeout(() => this.open(), Math.min(8000, 600 * 2 ** this.fails++)); }
  check() { const quiet = Date.now() - this.heard; if (!this.ws) return; if (quiet > (this.up ? 13000 : 9000)) this.again(); else if (this.up && this.ws.readyState === 1) this.ws.send(packet(0xC0, [])); }
  wake() { if (!this.ws || Date.now() - this.heard > 9000) { this.fails = 0; this.again(); } }   // back from another app: the old socket is probably dead
  close() { this.dead = true; clearInterval(this.timer); clearTimeout(this.wait); this.outQ.then(() => { this.up = false; try { this.ws?.close(); } catch { /* already gone */ } }); }
}

// A conversation between two players over a line. It looks like a PeerJS connection. Messages are
// numbered: if one is missing the conversation ends, and the players meet again with a fresh start.
class Talk {
  constructor(line, me, to, id) { Object.assign(this, { line, me, to, id, open: false, out: 0, in: 0, heard: Date.now(), fns: {} }); this.timer = setInterval(() => { if (Date.now() - this.heard > 14000) this.end(); else if (this.open) this.say('p', { s: this.out }); }, 3500); }
  on(k, f) { (this.fns[k] ||= []).push(f); }
  emit(k, v) { for (const f of this.fns[k] || []) f(v); }
  say(c, more) { this.line.send(this.to, { f: this.me, i: this.id, c, ...more }); }
  send(d) { if (this.open) this.say('d', { s: ++this.out, d }); }
  get(m) {
    this.heard = Date.now();
    if (m.c === 'x') this.end(true); else if (m.c === 'p') { if (m.s > this.in) this.end(); }
    else if (m.c === 'd') { if (m.s === this.in + 1) { this.in++; this.emit('data', m.d); } else if (m.s > this.in) this.end(); }
  }
  start() { if (!this.open) { this.open = true; this.emit('open'); } }
  end(told) { if (this.over) return; this.over = true; if (!told) this.say('x'); this.open = false; clearInterval(this.timer); this.emit('close'); }
  close() { this.end(); }
}

export class Relays {
  static available() { return typeof WebSocket === 'function' && !!globalThis.crypto?.subtle; }
  constructor(urls, code, me) { this.me = me; this.talks = new Map(); this.lines = []; this.ready = secrets(code).then(s => { if (this.dead) return; this.lines = urls.map(u => { const l = new Line(u, s, me, (m, l) => this.hear(m, l)); l.onUp = () => this.onUp?.(); return l; }); }); }
  get up() { return this.lines.some(l => l.up); }
  hear(m, line) {
    if (typeof m.f !== 'string' || typeof m.i !== 'string') return; const k = line.url + m.i, t = this.talks.get(k);
    if (this.accept && m.c === 'hi') {                                   // the room's owner: someone knocks
      if (t) { t.heard = Date.now(); t.say('ok'); return; } if (this.talks.size > 60) return;
      const n = this.keep(k, new Talk(line, this.me, m.f, m.i)); this.accept(n); n.say('ok'); n.start(); return;
    }
    if (!t) { if (m.c !== 'x') line.send(m.f, { f: this.me, i: m.i, c: 'x' }); return; }
    if (m.c === 'ok') { t.heard = Date.now(); t.start(); } else t.get(m);
  }
  keep(k, t) { this.talks.set(k, t); t.on('close', () => this.talks.delete(k)); return t; }
  // Knocks on every relay until one is answered. Returns a function that stops, keeping one conversation.
  knock(to, answered) {
    const tries = new Map(); let done = false;
    const go = () => { for (const l of this.lines) {
      if (!l.up) continue; let t = tries.get(l);
      if (!t || t.over) { const id = random(6); t = this.keep(l.url + id, new Talk(l, this.me, to, id)); tries.set(l, t); t.on('open', () => { if (done) t.close(); else answered(t); }); }
      if (!t.open) { t.heard = Date.now(); t.say('hi'); }
    } };
    const timer = setInterval(go, 1500); this.onUp = go; go();
    return keep => { if (done) return; done = true; clearInterval(timer); this.onUp = null; for (const t of tries.values()) if (t !== keep) t.close(); };
  }
  wake() { for (const l of this.lines) l.wake(); }
  close() { this.dead = true; for (const t of [...this.talks.values()]) t.close(); for (const l of this.lines) l.close(); }
}
