// Rooms for friends, with no server of our own.
//  1. WebRTC data channels (PeerJS cloud only introduces the phones to each other) - lowest latency.
//  2. Encrypted relay over public MQTT brokers - used for any friend a direct link cannot reach
//     (typical on mobile networks). Both run together and duplicates are dropped.
import { Peer } from 'peerjs';
import mqtt from 'mqtt';
const APP = 'moto29a2', qs = new URLSearchParams(location.search);
const BROKERS = qs.get('mqtt') ? [qs.get('mqtt')] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const NOP2P = qs.has('nop2p'), NORELAY = qs.has('norelay'), ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }];
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => ALPHA[b % ALPHA.length]).join('');
export const cleanCode = c => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');

export class Net {
  constructor(on) { this.on = on; this.pid = hex(crypto.getRandomValues(new Uint8Array(5))); this.peers = new Map(); this.seq = 0; this.closed = false; this.born = Date.now(); this.relayUp = 0; this.isCreator = false; this.gone = new Set(); }

  async enter(code, creator) {
    this.code = code; this.isCreator = creator; const enc = new TextEncoder();
    const raw = await crypto.subtle.digest('SHA-256', enc.encode(APP + ':key:' + code)); this.key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    this.topic = APP + '/' + hex(await crypto.subtle.digest('SHA-256', enc.encode(APP + ':topic:' + code))).slice(0, 24); this.hostId = APP + '-' + code.toLowerCase();
    if (!NOP2P) this._p2p(); if (!NORELAY) this._relay();
    this.timer = setInterval(() => this._tick(), 1000);
  }
  // --- direct links ---
  _p2p() {
    const p = this.peer = this.isCreator ? new Peer(this.hostId, { config: { iceServers: ICE } }) : new Peer({ config: { iceServers: ICE } });
    p.on('connection', c => this._wire(c)); p.on('disconnected', () => { if (!this.closed) setTimeout(() => { try { !p.destroyed && p.disconnected && p.reconnect(); } catch { } }, 1500); });
    p.on('open', () => { if (!this.isCreator) this._dial(this.hostId); }); p.on('error', e => { if (e.type === 'unavailable-id') { this.isCreator = false; p.destroy(); this._p2p(); } });
  }
  _dial(id) { if (!this.peer || this.peer.destroyed || this.peer.disconnected) return; const c = this.peer.connect(id, { serialization: 'json', reliable: false, metadata: { pid: this.pid } }); if (c) this._wire(c); }
  _wire(c) {
    const intro = () => { try { c.send({ t: 'id', p: this.pid, a: this.peer.id, l: [...this.peers.values()].filter(q => q.addr).map(q => [q.pid, q.addr]) }); } catch { } }; if (c.open) intro(); else c.on('open', intro);
    c.on('data', m => { if (!m || typeof m !== 'object') return; if (m.t === 'id') { if (typeof m.p !== 'string' || m.p === this.pid || this.gone.has(m.p)) return; c.pid = m.p; const q = this._peer(m.p); if (q.conn && q.conn !== c && q.conn.open && q.conn.peer === c.peer) { /* both dialled: keep both, send on newest */ } q.conn = c; q.addr = String(m.a);
        for (const [pid, addr] of Array.isArray(m.l) ? m.l.slice(0, 16) : []) if (pid !== this.pid && this.pid > pid) { const o = this.peers.get(pid); if (!o?.conn?.open) this._dial(String(addr)); } this.on('link', q); return; }
      if (c.pid) this._recv(c.pid, m, 'd'); });
    const end = () => { const q = this.peers.get(c.pid); if (q && q.conn === c) { q.conn = null; this.on('link', q); } }; c.on('close', end); c.on('error', end);
  }
  // --- relay ---
  _relay() {
    this.mq = BROKERS.map(url => { const m = mqtt.connect(url, { clientId: APP + this.pid + Math.random().toString(36).slice(2, 6), keepalive: 25, reconnectPeriod: 4000, connectTimeout: 10000, clean: true });
      m.on('connect', () => m.subscribe(this.topic, () => { this.relayUp++; this._cast({ t: 'hi' }); this.on('status'); })); m.on('close', () => { this.on('status'); }); m.on('error', () => { });
      m.on('message', async (_, buf) => { try { const u = new Uint8Array(buf); const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, this.key, u.slice(12)); const { p, m: body } = JSON.parse(new TextDecoder().decode(d)); if (typeof p === 'string' && p !== this.pid) this._recv(p, body, 'r'); } catch { } }); return m; });
  }
  async _cast(m) { if (!this.mq) return; m.q ??= ++this.seq; const iv = crypto.getRandomValues(new Uint8Array(12)); const d = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify({ p: this.pid, m })))); const o = new Uint8Array(12 + d.length); o.set(iv); o.set(d, 12); for (const c of this.mq) if (c.connected) c.publish(this.topic, o); }
  get relayOnline() { return !!this.mq?.some(m => m.connected); }

  _peer(pid) { let q = this.peers.get(pid); if (!q) { this.peers.set(pid, q = { pid, seen: Date.now(), seqs: new Set(), last: 0, conn: null, info: null, joined: Date.now() }); this.on('join', q); } return q; }
  _recv(pid, m, via) {
    if (!m || typeof m !== 'object' || this.gone.has(pid) || (this.peers.size > 14 && !this.peers.has(pid))) return; const q = this._peer(pid); q.seen = Date.now();
    if (m.q) { if (q.seqs.has(m.q)) return; q.seqs.add(m.q); if (q.seqs.size > 400) q.seqs = new Set([...q.seqs].slice(-150)); }
    if (m.t === 'hi') { this.on('hello', q); return; } if (m.t === 'bye') { this.gone.add(pid); this._drop(q); return; } if (m.t === 'pg') { this._to(q, { t: 'po', k: m.k }); return; } if (m.t === 'po') { q.rtt = performance.now() - m.k; return; }
    if (m.t === 's') { if (m.q < q.last) return; q.last = m.q; } this.on('msg', q, m, via);
  }
  _to(q, m) { m.q ??= ++this.seq; if (q.conn?.open) try { q.conn.send(m); return true; } catch { } return false; }
  // events: sent to everybody on every path. state: relay only when somebody has no direct link
  send(m) { m.q = ++this.seq; for (const q of this.peers.values()) this._to(q, m); this._cast(m); }
  state(m) { m.q = ++this.seq; let need = false; for (const q of this.peers.values()) if (!this._to(q, m)) need = true; if (need) { this._n = (this._n || 0) + 1; if (this._n % 2) this._cast(m); } }
  _drop(q) { try { q.conn?.close(); } catch { } if (this.peers.delete(q.pid)) this.on('leave', q); }
  _tick() {
    const now = Date.now(); this._t = (this._t || 0) + 1; for (const q of [...this.peers.values()]) { if (now - q.seen > 12000) this._drop(q); else if (this._t % 3 === 0) this._to(q, { t: 'pg', k: performance.now() }); }
    if (this._t % 3 === 0) this._cast({ t: 'hi' });
    if (this._t % 6 === 0 && this.peer && !this.peer.destroyed) { // keep trying for direct links; somebody always answers at the room address
      const linked = [...this.peers.values()].some(q => q.conn?.open); if (!this.isCreator && !linked) this._dial(this.hostId);
      if (!this.isCreator && !this.keeper && linked && this.pid === [this.pid, ...this.peers.keys()].sort()[0] && ![...this.peers.values()].some(q => q.addr === this.hostId && q.conn?.open)) { const k = this.keeper = new Peer(this.hostId, { config: { iceServers: ICE } }); k.on('connection', c => this._wire(c)); k.on('error', e => { k.destroy(); this.keeper = null; }); }
    }
  }
  leave() { this.closed = true; this.send({ t: 'bye' }); clearInterval(this.timer); setTimeout(() => { this.peer?.destroy(); this.keeper?.destroy(); this.mq?.forEach(m => m.end(true)); }, 250); }
}
