// Playing with friends. Two ways to reach them, one interface:
//   PeerNet  - WebRTC between phones (PeerJS introduces them); used when the game is a normal web page.
//   RoomNet  - Claude's own room, used when the game is opened as a Claude artifact.
// Interface: id, host (bool), code, send(msg), on.{msg(msg, from), peers([ids]), down(reason), up()}, close()

export const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => CODE_LETTERS[b % 32]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

export function myId() {
  try { let id = sessionStorage.getItem('pool-id'); if (!id) { id = makeCode() + makeCode(); sessionStorage.setItem('pool-id', id); } return id; } catch { return makeCode() + makeCode(); }
}

const PREFIX = 'bilyard-4f7c-';
const opts = () => {
  const q = new URLSearchParams(location.search).get('peer');            // ?peer=host:port for a server of your own
  if (!q) return { debug: 0 };
  const [host, port] = q.split(':'); return { host, port: +port || 443, path: '/', secure: +port === 443 || !port, debug: 0, config: { iceServers: [] } };
};

export class PeerNet {
  constructor(id) { this.id = id; this.on = {}; this.conns = new Map(); this.closed = false; }
  static available() { return typeof window.Peer === 'function' && typeof RTCPeerConnection === 'function'; }

  create() {
    this.host = true;
    return new Promise((ok, no) => {
      let tries = 0;
      const open = () => {
        this.code = makeCode(); const p = this.peer = new window.Peer(PREFIX + this.code, opts()); let ready = false;
        p.on('open', () => { ready = true; ok(this.code); });
        p.on('connection', c => this.accept(c));
        p.on('disconnected', () => { if (!this.closed && ready) setTimeout(() => { if (!this.closed && !p.destroyed && p.disconnected) p.reconnect(); }, 1200); });
        p.on('error', e => { if (ready) return; p.destroy(); if (e.type === 'unavailable-id' && ++tries < 5) open(); else no(new Error(e.type)); });
      };
      open(); setTimeout(() => no(new Error('timeout')), 15000);
    });
  }
  accept(c) {
    let id = null;
    c.on('data', d => {
      if (!d || typeof d !== 'object') return;
      if (!id) {
        if (d.t !== 'hi' || typeof d.id !== 'string' || d.id === this.id) return;
        id = d.id.slice(0, 24); const old = this.conns.get(id); this.conns.set(id, c); if (old && old !== c) old.close(); this.peersChanged(); return;
      }
      for (const [k, o] of this.conns) if (k !== id && o.open) o.send({ f: id, m: d });
      this.on.msg?.(d, id);
    });
    const gone = () => { if (id && this.conns.get(id) === c) { this.conns.delete(id); this.peersChanged(); } };
    c.on('close', gone); c.on('error', gone);
    c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') gone(); });
  }
  peersChanged() { this.on.peers?.([this.id, ...this.conns.keys()]); }

  join(code) {
    this.host = false; this.code = code;
    return new Promise((ok, no) => {
      let done = false; const fail = e => { if (!done) { done = true; no(new Error(e)); } };
      this.link(() => { if (!done) { done = true; ok(code); } }, fail); setTimeout(() => fail('timeout'), 20000);
    });
  }
  link(ok, fail) {
    const p = this.peer = new window.Peer(opts());
    clearTimeout(this.slow); if (this.retry) this.slow = setTimeout(() => { if (this.peer === p && !this.conn?.open) { p.destroy(); this.conn = null; this.again(); } }, 7000);   // an attempt that hangs
    p.on('open', () => {
      const c = this.conn = p.connect(PREFIX + this.code, { reliable: true });
      c.on('open', () => { c.send({ t: 'hi', id: this.id }); this.retry = 0; clearTimeout(this.slow); ok?.(); this.on.up?.(); });
      c.on('data', d => { if (!d || typeof d !== 'object') return; if (d.t === 'bye') { this.close(); this.on.down?.('lost'); } else if (d.f) this.on.msg?.(d.m, d.f); else this.on.msg?.(d, 'host'); });
      const lost = () => { if (this.closed || this.conn !== c) return; this.conn = null; p.destroy(); this.again(); };
      c.on('close', lost); c.on('iceStateChanged', s => { if (s === 'failed' || s === 'disconnected') setTimeout(() => { if (c.peerConnection?.iceConnectionState !== 'connected' && c.peerConnection?.iceConnectionState !== 'completed') lost(); }, 4000); });
    });
    p.on('error', e => { if (this.retry) { p.destroy(); this.conn = null; this.again(); } else fail?.(e.type); });
  }
  again() {
    if (this.closed || this.waiting) return;
    if (!this.retry) { this.retry = 0; this.since = Date.now(); } this.retry++;
    if (Date.now() - this.since > 24000) { this.close(); this.on.down?.('lost'); return; }
    this.on.down?.('retry'); this.waiting = setTimeout(() => { this.waiting = 0; if (!this.closed) this.link(); }, Math.min(2500, 700 * this.retry));
  }
  send(m) { if (this.host) { for (const c of this.conns.values()) if (c.open) c.send(m); } else if (this.conn?.open) this.conn.send(m); }
  close() {
    if (this.closed) return; if (this.host) for (const c of this.conns.values()) if (c.open) c.send({ t: 'bye' });   // the room goes with its owner
    this.closed = true; clearTimeout(this.waiting); clearTimeout(this.slow); const p = this.peer; if (this.host) setTimeout(() => p?.destroy(), 300); else p?.destroy();
  }
}

// Claude's room lets every signed-in viewer set "presence", but only some send events. So messages
// travel inside presence, as a short numbered list, which also survives a dropped update.
export class RoomNet {
  constructor(id, room) { this.id = id; this.room = room; this.on = {}; this.n = 0; this.out = []; this.seen = new Map(); this.epoch = Date.now() % 1e9; }
  static async available() { try { return (await Promise.race([window.claude.use('room'), new Promise(ok => setTimeout(ok, 20000))])) || null; } catch { return null; } }
  async create() { this.host = true; this.code = makeCode(); await this.open(); return this.code; }
  async join(code) {
    this.host = false; this.code = code; await this.open();
    for (let i = 0; i < 40; i++) { if (this.r.peers().some(p => p.presence.host)) return code; await new Promise(r => setTimeout(r, 200)); }
    this.close(); throw new Error('peer-unavailable');
  }
  async open() {
    this.r = await this.room.join('pool-' + this.code.toLowerCase());
    await this.r.presence({ id: this.id, host: this.host || null, e: this.epoch, q: [] });
    this.r.onPeers(({ peers }) => {
      const ids = [];
      for (const p of peers) {
        const d = p.presence; if (typeof d.id !== 'string') continue;
        ids.push(d.id); if (p.sameTab || d.id === this.id || !Array.isArray(d.q)) continue;
        const key = d.id + d.e, last = this.seen.get(key) ?? -1; let max = last;
        for (const it of d.q) if (it && it.n > last) { max = Math.max(max, it.n); try { this.on.msg?.(it.m, d.host ? 'host' : d.id); } catch (e) { console.error(e); } }
        this.seen.set(key, max);
      }
      const k = [...new Set(ids)].sort().join(); if (k !== this.last) { this.last = k; if (this.host) this.on.peers?.([...new Set(ids)]); else if (!peers.some(p => p.presence.host)) this.gone ||= setTimeout(() => { if (!this.r.peers().some(p => p.presence.host)) this.on.down?.('lost'); this.gone = 0; }, 6000); }
    }, () => this.on.down?.('lost'));
  }
  send(m) {
    if (m.t === 'aim') this.out = this.out.filter(o => o.m.t !== 'aim');
    this.out.push({ n: this.n++, m }); while (this.out.length > 1 && (this.out.length > 8 || JSON.stringify(this.out).length > 3600)) this.out.shift();
    this.r?.presence({ q: this.out }).catch(() => {});
  }
  close() { this.r?.leave().catch(() => {}); this.r = null; }
}
