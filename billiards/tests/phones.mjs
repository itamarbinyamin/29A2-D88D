// The "phones" of the room tests: pages of one browser, and what the tests ask them.
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
export const CLAUDE = process.argv.includes('--claude'), RELAY = process.argv.includes('--relay'), URL0 = (process.env.GAME || 'http://localhost:8123/index.html') + (CLAUDE ? '' : RELAY ? '?peer=off&relay=ws://localhost:9101,ws://localhost:9102' : '?peer=localhost:9000');
// A stand-in for Claude's room capability, over BroadcastChannel.
const MOCK = `(() => {
  const mk = name => { const ch = new BroadcastChannel('r-' + name), peer = Math.random().toString(36).slice(2), all = new Map(); let mine = {}, subs = [], snap = [];
    const upd = () => { snap = [...all.values()]; subs.forEach(f => queueMicrotask(() => f({ peers: snap }))); };
    const put = (id, p) => { all.set(id, { peer: id, sameTab: id === peer, isMe: id === peer, presence: p, kind: 'viewer' }); upd(); };
    ch.onmessage = ({ data: d }) => { if (d.k === 'p') { const fresh = !all.has(d.id); put(d.id, d.p); if (fresh) ch.postMessage({ k: 'p', id: peer, p: mine }); } else if (d.k === 'x') { all.delete(d.id); upd(); } };
    addEventListener('pagehide', () => { try { ch.postMessage({ k: 'x', id: peer }); } catch { /* left already */ } });
    return { peers: () => snap, async presence(q) { mine = { ...mine, ...q }; for (const k in mine) if (mine[k] === null) delete mine[k]; if (JSON.stringify(mine).length > 4096) throw new Error('too big'); mine = JSON.parse(JSON.stringify(mine)); put(peer, mine); ch.postMessage({ k: 'p', id: peer, p: mine }); }, onPeers(f) { subs.push(f); queueMicrotask(() => f({ peers: snap })); }, async leave() { ch.postMessage({ k: 'x', id: peer }); ch.close(); } }; };
  window.claude = { use: async n => n === 'room' ? { join: async n => mk(n) } : null };
})()`;
export const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
export const ctx = CLAUDE ? await b.newContext({ viewport: { width: 200, height: 360 } }) : null, errors = [];
export const phone = async (name, hash = '') => {
  const c = ctx || await b.newContext({ viewport: { width: 200, height: 360 } }), p = await c.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e.stack)); if (CLAUDE) await p.addInitScript(MOCK);
  await p.goto(URL0 + hash); await p.waitForFunction('!document.body.classList.contains("loading")', null, { timeout: 90000 });
  await p.evaluate('__pool.view.auto = false; __pool.view.dpr = .3; __pool.view.resize(); __pool.view.r.render = () => {}'); return p; // no drawing: this tests the game
};
export const st = p => p.evaluate('({ phase: __pool.S.phase, n: __pool.S.n, turn: __pool.S.game?.turn, g: __pool.S.game, b: __pool.table.save(), kind: __pool.S.seats[__pool.S.game?.turn]?.kind, winner: __pool.S.game?.winner })');
export const until = async (f, what, ms = 40000) => { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) throw new Error('timed out: ' + what); await new Promise(r => setTimeout(r, 60)); } };
export const settled = (ps, n) => until(async () => { const s = await Promise.all(ps.map(st)); return s.every(x => (x.phase === 'aim' || x.phase === 'over') && x.n === n) && s; }, 'shot ' + n);
export const best = p => p.evaluate(`(async () => { const { think } = await import(new URL('.', document.querySelector('script[type=module]').src) + 'ai.js'), P = __pool; const g = think(P.table, P.S.game, 'hard'); let r; do r = g.next(); while (!r.done); const s = r.value, c = P.table.balls[0]; if (P.S.game.hand) { c.x = s.x; c.y = s.y; } Object.assign(P.S.aim, { dx: s.dx, dy: s.dy, side: s.side, vert: s.vert }); P.fire(s.power); })()`);
// The white ball, the cue and the aim lines must be there for everyone while a player aims.
export const shown = (ps, n) => until(async () => (await Promise.all(ps.map(p => p.evaluate(`(() => { const { S, table, view: v } = __pool, c = table.balls[0], o = v.balls[0].position; return S.phase !== 'aim' || c.on && v.balls[0].visible && Math.hypot(o.x - c.x, o.z + c.y) < .001 && v.cue.visible && v.guide.ring.visible && v.guide.lines[0].visible; })()`)))).every(Boolean), 'white ball and lines after shot ' + n, 5000);
// Sends the white ball into a pocket on purpose, if there is a way.
export const scratch = p => p.evaluate(`(async () => { const { powerToSpeed } = await import(new URL('.', document.querySelector('script[type=module]').src) + 'physics.js'), P = __pool; for (let k = 0; k < 720; k++) { const a = k * Math.PI / 360, dx = Math.cos(a), dy = Math.sin(a), t = P.table.clone(); t.strike(dx, dy, powerToSpeed(.45)); t.run(12); if (t.balls[0].on || !t.balls[8].on) continue; const h = P.S.aim; Object.assign(h, { dx, dy, side: 0, vert: 0 }); P.fire(.45); return P.S.phase === 'run'; } return false; })()`);
export const friends = async p => { await p.click('#goFriends'); if (CLAUDE) await p.click('#inside'); };
