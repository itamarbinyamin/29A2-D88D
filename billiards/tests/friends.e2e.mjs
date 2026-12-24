// Three "phones" in one room, through a local PeerJS server. Needs: npm i peer playwright (any folder on NODE_PATH).
//   python3 -m http.server 8123 &  a local PeerServer on 9000 &  node tests/friends.e2e.mjs [--crash]
//   --relay   no straight connection at all, only relays: two local MQTT brokers over web sockets, on 9101 and 9102 (npm i aedes ws)
//   --claude  inside a Claude artifact, with a stand-in for its room
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
const CLAUDE = process.argv.includes('--claude'), RELAY = process.argv.includes('--relay'), URL0 = 'http://localhost:8123/index.html' + (CLAUDE ? '' : RELAY ? '?peer=off&relay=ws://localhost:9101,ws://localhost:9102' : '?peer=localhost:9000');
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
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
const ctx = CLAUDE ? await b.newContext({ viewport: { width: 200, height: 360 } }) : null, errors = [];
const phone = async (name, hash = '') => {
  const c = ctx || await b.newContext({ viewport: { width: 200, height: 360 } }), p = await c.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e.stack)); if (CLAUDE) await p.addInitScript(MOCK);
  await p.goto(URL0 + hash); await p.waitForFunction('!document.body.classList.contains("loading")', null, { timeout: 90000 });
  await p.evaluate('__pool.view.auto = false; __pool.view.dpr = .3; __pool.view.resize(); __pool.view.r.render = () => {}'); return p; // no drawing: this tests the game
};
const st = p => p.evaluate('({ phase: __pool.S.phase, n: __pool.S.n, turn: __pool.S.game?.turn, g: __pool.S.game, b: __pool.table.save(), kind: __pool.S.seats[__pool.S.game?.turn]?.kind, winner: __pool.S.game?.winner })');
const until = async (f, what, ms = 40000) => { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) throw new Error('timed out: ' + what); await new Promise(r => setTimeout(r, 60)); } };
const settled = (ps, n) => until(async () => { const s = await Promise.all(ps.map(st)); return s.every(x => (x.phase === 'aim' || x.phase === 'over') && x.n === n) && s; }, 'shot ' + n);
const best = p => p.evaluate(`(async () => { const { think } = await import('./js/ai.js'), P = __pool; const g = think(P.table, P.S.game, 'hard'); let r; do r = g.next(); while (!r.done); const s = r.value, c = P.table.balls[0]; if (P.S.game.hand) { c.x = s.x; c.y = s.y; } Object.assign(P.S.aim, { dx: s.dx, dy: s.dy, side: s.side, vert: s.vert }); P.fire(s.power); })()`);
// The white ball, the cue and the aim lines must be there for everyone while a player aims.
const shown = (ps, n) => until(async () => (await Promise.all(ps.map(p => p.evaluate(`(() => { const { S, table, view: v } = __pool, c = table.balls[0], o = v.balls[0].position; return S.phase !== 'aim' || c.on && v.balls[0].visible && Math.hypot(o.x - c.x, o.z + c.y) < .001 && v.cue.visible && v.guide.ring.visible && v.guide.lines[0].visible; })()`)))).every(Boolean), 'white ball and lines after shot ' + n, 5000);
// Sends the white ball into a pocket on purpose, if there is a way.
const scratch = p => p.evaluate(`(async () => { const { powerToSpeed } = await import('./js/physics.js'), P = __pool; for (let k = 0; k < 720; k++) { const a = k * Math.PI / 360, dx = Math.cos(a), dy = Math.sin(a), t = P.table.clone(); t.strike(dx, dy, powerToSpeed(.45)); t.run(12); if (t.balls[0].on || !t.balls[8].on) continue; const h = P.S.aim; Object.assign(h, { dx, dy, side: 0, vert: 0 }); P.fire(.45); return P.S.phase === 'run'; } return false; })()`);

try {
  const friends = async p => { await p.click('#goFriends'); if (CLAUDE) await p.click('#inside'); };
  const A = await phone('A'); await friends(A); await A.fill('#name', 'דנה'); await A.click('#mk'); await A.waitForSelector('#sLobby:not([hidden])', { timeout: 20000 });
  const code = (await A.textContent('#roomCode')).trim(); assert.match(code, /^[A-Z0-9]{5}$/);
  const B = await phone('B', CLAUDE ? '' : '#' + code); if (CLAUDE) { await friends(B); await B.fill('#code', code.toLowerCase()); } await B.fill('#name', 'יואב');
  if (!CLAUDE) { // the owner is in another app sending the invitation, so the page sleeps; the friend must wait, not fail
    A.evaluate('{ const t = Date.now(); while (Date.now() - t < 17000); }'); await B.click('#jn'); await B.waitForFunction('document.getElementById("netMsg").textContent.includes("ממשיכים לנסות")', null, { timeout: 15000 }); console.log('ok - waits for a sleeping owner:', (await B.textContent('#netMsg')).slice(0, 60)); await B.waitForSelector('#sLobby:not([hidden])', { timeout: 40000 });
  } else await B.click('#jn');
  await A.waitForFunction('document.querySelectorAll("#people li").length === 2 && !document.getElementById("startBtn").disabled'); await A.waitForFunction('document.getElementById("people").textContent.includes("יואב")');
  await A.click('#startBtn'); let [a, c] = await settled([A, B], 0); assert.deepEqual(a.b, c.b); assert.notEqual(a.kind, c.kind); console.log('ok - two phones, one table');

  // The other phone sees the cue turn while the shooter aims.
  const [P, Q] = a.kind === 'me' ? [A, B] : [B, A]; await P.evaluate('__pool.turnAim(.3)'); await until(async () => Math.abs(await Q.evaluate('Math.atan2(__pool.S.aim.dy, __pool.S.aim.dx)') - .3) < .02, 'live aim', 8000); await P.evaluate('__pool.turnAim(-.3)'); console.log('ok - live aim');

  // First shot by hand, on the power slider.
  const r = await P.locator('#power').boundingBox(); await P.mouse.move(r.x + 20, r.y + 20); await P.mouse.down(); await P.mouse.move(r.x + 20, r.y + 20 + r.height * .74, { steps: 5 }); await P.mouse.up();
  [a, c] = await settled([A, B], 1); assert.deepEqual(a.b, c.b); assert.deepEqual(a.g, c.g); console.log('ok - break by touch, same result');

  const C = await phone('C'); await friends(C); await C.fill('#name', 'נועה'); await C.fill('#code', code); await C.click('#jn'); await until(async () => (await st(C)).phase === 'aim', 'spectator'); assert.deepEqual((await st(C)).b, (await st(A)).b); console.log('ok - a third friend watches from the middle');
  await B.evaluate('document.querySelectorAll(".says button")[0].click()'); await A.waitForFunction('[...document.querySelectorAll(".say")].some(q => !q.hidden && q.textContent === "יפה!")', null, { timeout: 5000 }); console.log('ok - quick messages');

  if (!CLAUDE) { // B's connection drops and comes back
    await B.evaluate('__pool.net.conn.close()'); await until(async () => B.evaluate('!!__pool.net.conn?.open'), 'reconnect', 15000); await new Promise(r => setTimeout(r, 500)); assert.deepEqual((await st(B)).b, (await st(A)).b); console.log('ok - reconnects to the same game');
  }
  if (process.argv.includes('--crash')) { // the owner's phone threw the page away and loads it again
    await A.reload(); await A.waitForFunction('!document.body.classList.contains("loading")', null, { timeout: 90000 }); await A.evaluate('__pool.view.r.render = () => {}'); await until(async () => B.evaluate('!!__pool.net.conn?.open'), 'B returns', 30000); await until(async () => C.evaluate('!!__pool.net.conn?.open'), 'C returns', 30000);
    const [x, y, z] = await settled([A, B, C], 1); assert.deepEqual(x.b, y.b); assert.deepEqual(x.g, y.g); assert.deepEqual(x.b, z.b); assert.equal(x.kind, a.kind); console.log('ok - the owner reloads, everyone is back in the same game');
  }
  let n = 1, s = await st(A), whites = 0;
  while (s.winner === null && n < 60) { const all = [A, B], who = (await st(A)).kind === 'me' ? A : B; if (n > 3 || !await scratch(who)) await best(who); n++; const [x, y, z] = await settled([A, B, C], n); assert.deepEqual(x.b, y.b); assert.deepEqual(x.g, y.g); assert.deepEqual(x.b, z.b); s = x; await shown([A, B, C], n); if (x.g.hand) whites++; }
  assert.notEqual(s.winner, null); console.log(`ok - whole game, ${n} shots, always identical on all three, the white ball and the lines always there (${whites} times after a foul)`);
  await A.waitForSelector('#sOver:not([hidden])'); await A.click('#again'); const next = await settled([A, B, C], 0); assert.equal(next[2].kind === 'me' || (await C.evaluate('__pool.S.seats.some(s => s.kind === "me")')), true); console.log('ok - winner stays, the third friend plays next');
  if (CLAUDE || process.argv.includes('--crash')) await A.close(); else await A.evaluate('document.getElementById("quit").click()'); await until(async () => B.evaluate('!document.getElementById("sFriends").hidden && __pool.S.phase === "menu"'), 'host left', 45000); console.log('ok - the room closes cleanly when its owner leaves');
  assert.deepEqual(errors, []);
} catch (e) { console.log('FAILED', e.message, errors.join('\n')); process.exitCode = 1; }
await b.close();
