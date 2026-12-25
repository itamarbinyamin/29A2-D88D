import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, FIRST, encode, decode, partsOf, designPrice, keepDesign, dice, hasPart } from '../js/design.js';
import { fresh, clean, Save, KEY } from '../js/save.js';
import * as P from '../js/progress.js';
import { CUES } from '../js/goods.js';
import { rng } from '../js/physics.js';

test('a design travels as a short code, and nothing else passes for one', () => {
  for (const p of PARTS) { assert.ok(p.list.length <= 36 && p.list.some(x => !x[2])); assert.equal(new Set(p.list.map(x => x[0])).size, p.list.length); }
  const code = encode(PARTS.map(p => p.list.length - 1)); assert.deepEqual(decode(code), PARTS.map(p => p.list.length - 1)); assert.equal(partsOf(FIRST).pattern, 'points');
  for (const bad of ['', null, 7, 'house', 'my-', 'my-000000', 'my-00000000', 'my-z000000', 'my-000000-', 'my-000000A', '__proto__', { length: 10 }]) assert.equal(decode(bad), null, String(bad));
});

test('parts are paid for once, and only when the cue is kept', () => {
  const me = fresh(); assert.equal(designPrice(me, FIRST), 0); assert.ok(me.own.cue.includes('mine')); const picks = PARTS.map(() => 0); picks[0] = 5; picks[2] = 7; const code = encode(picks); assert.equal(designPrice(me, code), 1400);
  assert.deepEqual(keepDesign(me, code), []); assert.deepEqual([me.coins, me.mine, me.parts.length], [100, FIRST, 0], 'too dear: nothing changes'); me.coins = 1500; assert.equal(keepDesign(me, code).length, 1); assert.deepEqual([me.coins, me.mine, me.use.cue, me.stats.spent], [100, code, 'mine', 1400]);
  picks[1] = 3; assert.equal(designPrice(me, encode(picks)), 0, 'the parts are mine now'); assert.deepEqual(keepDesign(me, 'my-zzzzzzz'), []); assert.deepEqual(clean(JSON.parse(JSON.stringify(me))), me);
  const cheat = fresh(); cheat.mine = code; assert.equal(clean(cheat).mine, FIRST, 'a design with parts that were never bought'); const r = rng(3); for (let i = 0; i < 60; i++) { const d = dice(me, r); assert.equal(designPrice(me, d), 0); } assert.ok(hasPart(me, 0, 5) && !hasPart(me, 0, 6));
});

test('my cue has the gifts of my best cue, and does not count as a collected one', () => {
  const m = new Map(), s = new Save({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }); s.change(me => { me.use.cue = 'mine'; }); assert.equal(s.using('cue').id, FIRST); assert.deepEqual(s.using('cue').stats, [0, 0, 0]);
  s.change(me => { me.own.cue.push('carbon', 'ash'); }); assert.deepEqual(s.using('cue').stats, CUES.find(c => c.id === 'carbon').stats); s.change(me => { me.trial = { id: 'royal', left: 2 }; }); assert.equal(s.using('cue').id, 'royal');
  const me = fresh(); me.own.cue.push('ash', 'walnut', 'pro'); P.open(me); assert.ok(!me.ach.cues5); me.own.cue.push('carbon'); P.open(me); assert.ok(me.ach.cues5); assert.ok(m.has(KEY));
});
