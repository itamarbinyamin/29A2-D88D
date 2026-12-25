// Playing with friends. Two ways to reach them, one interface:
//   PeerNet  - used when the game is a normal web page: straight between the phones (WebRTC, PeerJS introduces
//              them), and when the network doesn't allow that, through public relays (relay.js).
//   RoomNet  - Claude's own room, used when the game is opened as a Claude artifact.
// Interface: id, host (bool), code, ready, send(msg), close(), on.{msg(msg, from), peers([ids]), down(reason), up(), seek(state)}

import { Relays, RELAYS } from './relay.js';

export const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => CODE_LETTERS[b % 32]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

export function myId() {
  try { let id = sessionStorage.getItem('pool-id'); if (!id) { id = makeCode() + makeCode(); sessionStorage.setItem('pool-id', id); } return id; } catch { return makeCode() + makeCode(); }
}

const PREFIX = 'bilyard-4f7c-';
// For tests or a server of your own: ?peer=host:port (or "off"), ?relay=wss://one,wss://two
const setup = () => {
  const q = new URLSearchParams(location.search), peer = q.get('peer'), relay = q.get('relay'), [host, port] = (peer || '').split(':');
  return {
    relays: relay ? relay.split(',') : peer ? [] : RELAYS, direct: peer !== 'off' && typeof window.Peer === 'function' && typeof RTCPeerConnection === 'function',
    opts: port ? { host, port: +port, path: '/', secure: +port === 443, debug: 0, config: { iceServers: [] } } : { debug: 0 },
  };
};
export const relayList = () => setup().relays;
const PATIENCE = 180000, ATTEMPT = 11000, HEAD_START = 3000;               // a straight line gets a short head start over a relay

export class PeerNet {
  constructor(id) { this.id = id; this.on = {}; this.conns = new Map(); this.closed = false; this.cfg = setup(); }
  static available() { const c = setup(); return c.direct || (Relays.available() && c.relays.length > 0); }
  get ready() { return this.host ? !this.closed : !!this.conn?.open; }
  get relayed() { return this.host ? [...this.conns.values()].some(c => c.line) : !!this.conn?.line; }

  // ---- the room's owner: reachable both ways, for as long as the room is open

  create(code = makeCode()) {
    this.host = true; this.code = code;
    return new Promise((ok, no) => {
      const up = () => ok(this.code);
      if (this.cfg.direct) this.listen(up);
      if (this.cfg.relays.length && Relays.available()) { this.relays = new Relays(this.cfg.relays, code, 'h'); this.relays.accept = c => this.accept(c); this.relays.onUp = up; }
      setTimeout(() => no(new Error('server')), 20000);
    });
  }
  listen(up) {
    if (this.closed) return; const p = this.peer = new window.Peer(PREFIX + this.code, this.cfg.opts), later = ms => { clearTimeout(this.relisten); this.relisten = setTimeout(() => this.listen(up), ms); };
    p.on('open', up); p.on('connection', c => this.accept(c));
    p.on('disconnected', () => { if (!this.closed && !p.destroyed) setTimeout(() => { if (!this.closed && !p.destroyed && p.disconnected) p.reconnect(); }, 1200); });
    p.on('error', e => { if (this.closed || this.peer !== p || !['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) return; if (![...this.conns.values()].some(c => c.open && !c.line)) { p.destroy(); later(4000); } });
  }
  accept(c) {
    let id = null;
    c.on('data', d => {
      if (!d || typeof d !== 'object') return;
      if (!id) {
        if (d.t !== 'hi' || typeof d.id !== 'string' || d.id === this.id) return; if (this.only && d.id !== this.only) { c.close(); return; }       // a quick match is for two
        id = d.id.slice(0, 24); const old = this.conns.get(id); this.conns.set(id, c); if (old && old !== c) old.close(); this.peersChanged(); return;
      }
      for (const [k, o] of this.conns) if (k !== id && o.open) o.send({ f: id, m: d });
      this.on.msg?.(d, id);
    });
    const gone = () => { if (id && this.conns.get(id) === c) { this.conns.delete(id); this.peersChanged(); } };
    c.on('close', gone); c.on('error', gone);
    // A phone that vanished leaves the line 'disconnected' for good. If it is still there, it will knock again.
    c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') gone(); else if (s === 'disconnected') setTimeout(() => { if (!['connected', 'completed'].includes(c.peerConnection?.iceConnectionState)) { gone(); c.close(); } }, 9000); });
  }
  peersChanged() { this.on.peers?.([this.id, ...this.conns.keys()]); }

  // ---- a guest: keeps looking for the room, both ways at once, until it answers

  join(code) {
    this.host = false; this.code = code; if (this.cfg.relays.length && Relays.available()) this.relays = new Relays(this.cfg.relays, code, this.id);
    return new Promise((ok, no) => { this.first = { ok: () => ok(code), no }; this.seek(this.patience || PATIENCE); });
  }
  seek(patience) {
    if (this.closed || this.stop) return; const t0 = Date.now(); let peer, next, met = false, missing = false, told = '';
    const straight = () => {
      if (!this.stop || !this.cfg.direct) return; peer?.destroy(); const p = peer = new window.Peer(this.cfg.opts); clearTimeout(next); next = setTimeout(straight, ATTEMPT);
      const knock = () => { if (!this.stop || p.destroyed) return; const c = p.connect(PREFIX + this.code, { reliable: true }); c.on('open', () => found(c, p)); };
      p.on('open', () => { met = true; knock(); });
      p.on('error', e => { if (e.type === 'peer-unavailable') { missing = true; clearTimeout(next); next = setTimeout(straight, 2500); } });
    };
    const found = (c, p) => {
      if (!this.stop) { c.close(); return; } this.stop(c); this.conn = c; this.peer = p || null;
      c.on('data', d => { if (!d || typeof d !== 'object' || this.conn !== c) return; if (d.t === 'bye') { this.close(); this.on.down?.('lost'); } else if (d.t === 'away') { this.lost(c, 30000); } else if (d.f) this.on.msg?.(d.m, d.f); else this.on.msg?.(d, 'host'); });
      c.on('close', () => this.lost(c)); c.on('error', () => this.lost(c));
      c.on('iceStateChanged', s => { if (s === 'failed' || s === 'disconnected') setTimeout(() => { if (!['connected', 'completed'].includes(c.peerConnection?.iceConnectionState)) this.lost(c); }, 4000); });
      c.send({ t: 'hi', id: this.id }); const f = this.first; this.first = null; f?.ok(); this.on.up?.();
    };
    const tick = setInterval(() => {
      const t = Date.now() - t0; if (this.relays?.up) met = true;
      if (t > patience) { this.stop(); const f = this.first; this.close(); if (f) f.no(new Error(met ? 'peer-unavailable' : 'server')); else this.on.down?.('lost'); return; }
      const now = met ? (t > 6000 ? (missing || !this.cfg.direct ? 'missing' : 'silent') : 'looking') : t > 7000 ? 'server' : 'looking';
      if (now !== told) { told = now; this.on.seek?.(now); } if (!this.first && t % 4000 < 500) this.on.down?.('retry');
    }, 500);
    this.stop = keep => { this.stop = null; clearInterval(tick); clearTimeout(next); quit?.(keep); if (peer && peer !== keep?.provider) { const p = peer; p.destroy(); } };
    const quit = this.relays?.knock('h', c => setTimeout(() => { if (this.stop && c.open) found(c); }, this.cfg.direct ? Math.max(0, HEAD_START - (Date.now() - t0)) : 0));
    straight();
  }
  lost(c, patience = this.patience || PATIENCE) { if (this.closed || this.conn !== c) return; this.conn = null; const p = this.peer; this.peer = null; if (c.line) c.close(); p?.destroy(); this.on.down?.('retry'); if (!this.closed) this.seek(patience); }

  send(m) { if (this.host) { for (const c of this.conns.values()) if (c.open) c.send(m); } else if (this.conn?.open) this.conn.send(m); }
  // Back from another app. Sockets often die in the meantime without saying so.
  wake(away) { if (this.closed) return; this.relays?.wake(); const p = this.peer; if (this.host && away > 8000 && p && !p.destroyed && !p.disconnected && p.open) p.disconnect(); }
  close(away) {
    if (this.closed) return; if (this.host) this.send({ t: away ? 'away' : 'bye' });   // the room goes with its owner; after a reload it may come back
    this.closed = true; this.stop?.(); clearTimeout(this.relisten); const p = this.peer, r = this.relays; if (this.host && !away) setTimeout(() => { p?.destroy(); r?.close(); }, 400); else { p?.destroy(); r?.close(); }
  }
}

// Claude's room lets every signed-in viewer set "presence", but only some send events. So messages
// travel inside presence, as a short numbered list, which also survives a dropped update.
export class RoomNet {
  constructor(id, room) { this.id = id; this.room = room; this.on = {}; this.n = 0; this.out = []; this.seen = new Map(); this.epoch = Date.now() % 1e9; }
  get ready() { return !!this.r; }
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
