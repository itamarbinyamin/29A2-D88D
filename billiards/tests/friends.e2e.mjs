// Three "phones" in one room, through a local PeerJS server. Needs: npm i peer playwright (any folder on NODE_PATH).
//   python3 -m http.server 8123 &  a local PeerServer on 9000 &  node tests/friends.e2e.mjs [--crash]
//   --relay   no straight connection at all, only relays: two local MQTT brokers over web sockets, on 9101 and 9102 (npm i aedes ws)
//   --claude  inside a Claude artifact, with a stand-in for its room
import assert from 'node:assert/strict'; import { CLAUDE, b, errors, phone, st, until, settled, best, shown, scratch, friends } from './phones.mjs';

try {
  const A = await phone('A'); await A.evaluate('__pool.save.change(m => { m.mine = "my-1230012"; m.parts = ["pattern:diamonds", "shaft:smoked"]; m.use.cue = "mine"; })'); await friends(A); await A.fill('#name', 'דנה'); await A.click('#mk'); await A.waitForSelector('#sLobby:not([hidden])', { timeout: 20000 });
  const code = (await A.textContent('#roomCode')).trim(); assert.match(code, /^[A-Z0-9]{5}$/);
  const B = await phone('B', CLAUDE ? '' : '#' + code); if (CLAUDE) { await friends(B); await B.fill('#code', code.toLowerCase()); } await B.fill('#name', 'יואב');
  if (!CLAUDE) { // the owner is in another app sending the invitation, so the page sleeps; the friend must wait, not fail
    A.evaluate('{ const t = Date.now(); while (Date.now() - t < 17000); }'); await B.click('#jn'); await B.waitForFunction('document.getElementById("netMsg").textContent.includes("ממשיכים לנסות")', null, { timeout: 15000 }); console.log('ok - waits for a sleeping owner:', (await B.textContent('#netMsg')).slice(0, 60)); await B.waitForSelector('#sLobby:not([hidden])', { timeout: 40000 });
  } else await B.click('#jn');
  await A.waitForFunction('document.querySelectorAll("#people li").length === 2 && !document.getElementById("startBtn").disabled'); await A.waitForFunction('document.getElementById("people").textContent.includes("יואב")');
  await A.click('#startBtn'); let [a, c] = await settled([A, B], 0); assert.deepEqual(a.b, c.b); assert.notEqual(a.kind, c.kind); assert.ok((await B.evaluate('__pool.S.seats.map(s => s.cue)')).includes('my-1230012'), 'a friend sees my own cue'); console.log('ok - two phones, one table');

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
