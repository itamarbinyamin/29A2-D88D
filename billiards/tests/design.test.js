import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, FIRST, encode, decode, partsOf, designPrice, keepDesign, dice, hasPart } from '../js/design.js';
import { fresh, clean, Save, KEY } from '../js/save.js';
import * as P from '../js/progress.js';
import { CUES } from '../js/goods.js';
import { rng } from '../js/physics.js';
import { Voice, LINES, remark } from '../js/voice.js';
import { makeBalls } from '../js/physics.js';
import { newGame, judge } from '../js/rules.js';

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

test('the announcer picks the one thing worth saying', () => {
  const balls = makeBalls(), all = balls.map(b => b.id), g = { ...newGame(0), broke: true, hand: null, groups: ['solid', 'stripe'] }, saved = balls.map(() => [0, 0]);
  const say = (events, over = {}, off = []) => { const b = balls.map(x => ({ ...x, on: !off.includes(x.id) })), was = { ...g, ...over }, before = all.filter(i => !over.gone?.includes(i)); return remark(was, judge(was, before, events, b), events, saved, b)?.[0] ?? null; };
  const hit = { k: 'ball', a: 0, b: 3, t: 1 }, pot = (a, p = 1) => ({ k: 'pot', a, p, t: 3 }), rail = { k: 'rail', a: 3, t: 2, nose: true }, solids = [1, 2, 3, 4, 5, 6, 7];
  assert.equal(say([hit, pot(3)], {}, [3]), 'pot'); assert.equal(say([hit, pot(3, 0)], {}, [3]), 'long'); assert.equal(say([hit, rail, pot(3)], {}, [3]), 'bank'); assert.equal(say([hit, pot(3), pot(2)], {}, [2, 3]), 'many'); assert.equal(say([hit, pot(3)], { streak: 2 }, [3]), 'three'); assert.equal(say([hit, pot(3)], { streak: 6 }, [3]), 'run');
  assert.equal(say([hit, pot(3)], {}, solids), 'eight'); assert.equal(say([hit, rail]), null, 'a miss needs no words'); assert.equal(say([hit, pot(0)]), 'scratch'); assert.equal(say([]), 'foul'); assert.equal(say([hit, pot(3)], { groups: [null, null] }, [3]), 'solid');
  assert.equal(say([{ ...hit, b: 8 }, pot(8)], { gone: solids }, [...solids, 8]), 'win'); assert.equal(say([hit, pot(8)], {}, [8]), 'early');
});

test('the announcer: only in Hebrew, not all the time, and what matters goes first', () => {
  const words = [], make = langs => ({ getVoices: () => langs.map(([lang, name = 'x', localService = true]) => ({ lang, name, localService })), addEventListener() {}, speak: u => words.push(u), cancel: () => words.push('cut') }), Words = class { constructor(t) { this.text = t; } }; let t = 1e6, level = 0.8; const mk = (l, rnd = () => 0) => new Voice({ synth: make(l), Words, rnd, now: () => t, level: () => level });
  const none = mk([['en-US'], ['ar']]); assert.equal(none.able, false); none.unlock(); assert.equal(none.say('win'), ''); assert.equal(words.length, 0); assert.equal(new Voice({ synth: null, Words: null }).say('win'), '');
  const v = mk([['en-US'], ['iw_IL', 'far', false], ['he-IL', 'near']]); assert.equal(v.voice.name, 'near'); assert.equal(v.say('three'), 'שלושה ברצף'); assert.equal(words.at(-1).volume, 0.8); assert.equal(v.say('pot'), '', 'too soon'); assert.equal(v.say('three'), '', 'still speaking'); assert.ok(v.say('win')); assert.equal(words.at(-2), 'cut');
  t += 60000; const a = v.say('win'), b = (t += 60000, v.say('win')); assert.notEqual(a, b, 'not the same words twice'); level = 0; t += 60000; assert.equal(v.say('win'), ''); level = 1; const shy = mk([['he-IL']], () => 0.9); assert.equal(shy.say('pot'), '');
  for (const [k, l] of Object.entries(LINES)) for (const x of l) assert.match(typeof x === 'function' ? x({ n: 2, name: 'התאומים' }) : x, /^[א-ת0-9 .,!]+$/, k);
});
