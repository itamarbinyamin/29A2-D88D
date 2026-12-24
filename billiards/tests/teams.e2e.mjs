// Two against two in one room: three friends and a computer, then four friends, then one of them leaves.
// Needs the same servers as friends.e2e.mjs, and takes the same --relay and --claude.
import assert from 'node:assert/strict'; import { CLAUDE, b, errors, phone, st, until, best, shown, scratch, friends } from './phones.mjs';

const all = p => p.evaluate('({ phase: __pool.S.phase, n: __pool.S.n, g: __pool.S.game, b: __pool.table.save(), tube: __pool.tray.ids, kinds: __pool.S.seats.map(s => s.kind), names: __pool.S.seats.map(s => s.name), seats: __pool.room.seats })');
const seat = g => g.turn + 2 * g.who[g.turn], down = b => b.map((p, i) => i && !p ? i : 0).filter(Boolean);
// Everybody at rest after the same shot, or the match over.
const still = (ps, n) => until(async () => { const s = await Promise.all(ps.map(all)); return s.every(x => (x.phase === 'aim' || x.phase === 'over') && x.n === s[0].n) && s[0].n >= n && s; }, 'shot ' + n, 60000);
const join = async (name, text, code) => { const p = await phone(name); await friends(p); await p.fill('#name', text); await p.fill('#code', code); await p.click('#jn'); return p; };
const play = async (ps, limit) => {
  let s = await still(ps, 0), n = s[0].n, turns = new Set(), whites = 0;
  for (let k = 0; k < limit && s[0].g.winner === null; k++) {
    const g = s[0].g, i = seat(g), who = ps.find((_, j) => s[j].kinds[i] === 'me'); turns.add(i);
    assert.equal(s.flatMap(x => x.kinds[i]).filter(k => k === 'me' || k === 'ai').length, 1, 'exactly one phone plays a seat');
    if (who) { if (k > 4 || !await scratch(who)) await best(who); } const was = s[0].n; s = await still(ps, was + 1);
    for (const x of s) { assert.deepEqual(x.b, s[0].b); assert.deepEqual(x.g, s[0].g); assert.deepEqual([...x.tube].sort((a, b) => a - b), down(x.b)); }
    const h = s[0].g; if (s[0].n === was + 1 && h.winner === null) { if (h.turn === g.turn) assert.deepEqual(h.who, g.who); else { assert.equal(h.who[g.turn], 1 - g.who[g.turn], 'the partner is next'); assert.equal(h.who[h.turn], g.who[h.turn]); } }
    if (h.winner === null) await shown(ps, s[0].n); if (h.hand) whites++; n = s[0].n;
  }
  return { s, n, turns, whites };
};

try {
  const A = await phone('A'); await friends(A); await A.fill('#name', 'דנה'); await A.click('#mk'); await A.waitForSelector('#sLobby:not([hidden])', { timeout: 20000 }); const code = (await A.textContent('#roomCode')).trim();
  const B = await join('B', 'יואב', code), C = await join('C', 'נועה', code); await A.waitForFunction('document.getElementById("people").textContent.includes("נועה") && document.getElementById("people").textContent.includes("יואב")', null, { timeout: 30000 });
  const rows = p => p.evaluate('[...document.querySelectorAll("#people li")].map(l => [l.firstChild.textContent.replace(" (כאן)", ""), l.querySelector("small").textContent])');
  await A.click('#kinds [data-duo="1"]'); await until(async () => (await rows(B)).length === 4 && (await rows(C)).length === 4, 'teams on every phone', 8000);
  const one = await rows(A); assert.deepEqual(one, await rows(B)); assert.deepEqual(one.map(r => r[1]), ['קבוצה א', 'קבוצה א', 'קבוצה ב', 'קבוצה ב']); assert.equal(one.filter(r => r[0] === 'המחשב').length, 1);
  await A.click('#mix'); await until(async () => JSON.stringify(await rows(B)) !== JSON.stringify(one) && JSON.stringify(await rows(B)) === JSON.stringify(await rows(A)), 'other teams', 8000); console.log('ok - teams of three friends and a computer, the same on every phone');

  await A.click('#startBtn'); let r = await play([A, B, C], 5); assert.equal(r.s[0].seats.filter(x => x === 'cpu1').length, 1);
  const D = await join('D', 'רון', code); await until(async () => (await st(D)).phase === 'aim' || (await st(D)).phase === 'run', 'spectator', 20000); r = await play([A, B, C, D], 60);
  assert.notEqual(r.s[0].g.winner, null); console.log(`ok - a whole match, ${r.n} shots, the same on all four phones, partners in turn, ${r.whites} times after a foul`);

  await A.waitForSelector('#sOver:not([hidden])', { timeout: 15000 }); const over = await Promise.all([A, B, C, D].map(p => p.evaluate('document.getElementById("overT").textContent + " | " + document.getElementById("overP").textContent'))); console.log('   ', over.join('  //  '));
  const won = r.s[0].seats.filter((_, i) => i % 2 === r.s[0].g.winner).filter(x => x !== 'cpu1'); await A.evaluate('document.getElementById("again").click()');
  let s = await until(async () => { const s = await Promise.all([A, B, C, D].map(all)); return s.every(x => x.phase === 'aim' && x.n === 0) && s; }, 'next match'); assert.ok(s[0].seats.every(x => !x.startsWith('cpu')) && new Set(s[0].seats).size === 4); for (const w of won) assert.ok([0, 2].includes(s[0].seats.indexOf(w)));
  r = await play([A, B, C, D], 4); assert.ok(r.turns.size > 1); console.log('ok - four friends play next, the winners stay together');

  await A.evaluate('__pool.S.patience = 1500'); const at = r.s[0].seats.indexOf(r.s[3].seats[r.s[3].kinds.indexOf('me')]); await D.close();
  s = await until(async () => { const s = await Promise.all([A, B, C].map(all)); return s.every(x => x.seats[at].startsWith('cpu')) && s; }, 'a computer takes the empty place', 40000); assert.equal(s[0].kinds[at], 'ai'); r = await play([A, B, C], 8); console.log('ok - a player leaves, a computer goes on in the same place');
  assert.deepEqual(errors, []);
} catch (e) { console.log('FAILED', e.stack, errors.join('\n')); process.exitCode = 1; }
await b.close();
