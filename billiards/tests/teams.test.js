import test from 'node:test';
import assert from 'node:assert/strict';
import { pairs, lineup, seatAt, side, ways } from '../js/teams.js';
import { newGame, judge, passTurn } from '../js/rules.js';
import { makeBalls } from '../js/physics.js';

test('two against two: the sides take turns, and partners take turns within a side', () => {
  let g = newGame(0, 2); const order = []; for (let i = 0; i < 9; i++) { order.push(seatAt(g)); g = passTurn(g); }
  assert.deepEqual(order, [0, 1, 2, 3, 0, 1, 2, 3, 0]);
  g = newGame(1, 2); assert.deepEqual([0, 1, 2, 3].map(() => { const s = seatAt(g); g = passTurn(g); return s; }), [1, 0, 3, 2]);
  g = newGame(0); assert.deepEqual([0, 1, 2].map(() => { const s = seatAt(g); g = passTurn(g); return s; }), [0, 1, 0]);
});

test('whoever pots plays on; a miss or a foul brings the other side', () => {
  const balls = makeBalls(), all = balls.map(b => b.id), g = { ...newGame(0, 2), broke: true, hand: null, groups: ['solid', 'stripe'], who: [1, 0] };
  const hit = { k: 'ball', a: 0, b: 3, t: 1 }, rail = { k: 'rail', a: 3, t: 2 }, pot = { k: 'pot', a: 3, t: 2 };
  assert.equal(seatAt(judge(g, all, [hit, pot], balls).game), 2);
  const miss = judge(g, all, [hit, rail], balls).game; assert.equal(seatAt(miss), 1); assert.deepEqual(miss.who, [0, 0]);
  const foul = judge(g, all, [], balls); assert.equal(foul.foul, 'nohit'); assert.equal(seatAt(foul.game), 1); assert.equal(foul.game.hand, 'any');
  assert.deepEqual(g.who, [1, 0], 'the old state is left alone');
});

test('a room makes pairs, and computers fill the empty places', () => {
  assert.deepEqual(pairs(['a', 'b', 'c', 'd'], 0), [['a', 'b'], ['c', 'd']]); assert.deepEqual(pairs(['a', 'b', 'c', 'd'], 1), [['a', 'c'], ['b', 'd']]); assert.deepEqual(pairs(['a', 'b', 'c', 'd'], 2), [['a', 'd'], ['b', 'c']]);
  const duo = (q, how) => lineup(q, { duo: true, how }).seats;
  assert.deepEqual(duo(['a', 'b', 'c', 'd', 'e'], 0), ['a', 'c', 'b', 'd']);
  assert.deepEqual(duo(['a', 'b'], 0), ['a', 'cpu1', 'b', 'cpu2']); assert.deepEqual(duo(['a', 'b'], 1), ['a', 'b', 'cpu1', 'cpu2']);
  assert.deepEqual(duo(['a', 'b', 'c'], 0), ['a', 'c', 'b', 'cpu1']); assert.equal(ways(2), 2); assert.equal(ways(4), 3);
  for (const n of [2, 3, 4]) for (let how = 0; how < 3; how++) { const s = duo(['a', 'b', 'c', 'd'].slice(0, n), how); assert.equal(new Set(s).size, 4); assert.equal(s.filter(x => x.startsWith('cpu')).length, 4 - n); }
});

test('the winners stay, and whoever waited comes in', () => {
  const next = (q, seats, winner, duo = true) => lineup(q, { duo, last: { seats, winner } });
  let l = next(['a', 'b', 'c', 'd'], ['a', 'c', 'b', 'd'], 1); assert.deepEqual(l.seats, ['c', 'a', 'd', 'b']); assert.deepEqual(side(l.seats, 0), ['c', 'd']);
  l = next(['a', 'b', 'c', 'd', 'e'], ['a', 'c', 'b', 'd'], 0); assert.deepEqual(side(l.seats, 0), ['a', 'b']); assert.deepEqual(side(l.seats, 1), ['e', 'c']); assert.deepEqual(l.queue, ['a', 'b', 'e', 'c', 'd']);
  l = next(['a', 'b'], ['a', 'cpu1', 'b', 'cpu2'], 1); assert.deepEqual(side(l.seats, 1), ['a', 'b'], 'the friends stay together against the computers');
  l = next(['a', 'b'], ['a', 'b', 'cpu1', 'cpu2'], 1); assert.deepEqual([side(l.seats, 0)[0], side(l.seats, 1)[0]], ['b', 'a']);
  l = next(['a', 'b', 'c'], ['a', 'b'], 1, false); assert.deepEqual(l.seats, ['b', 'c']); assert.deepEqual(l.queue, ['b', 'c', 'a']);
  assert.deepEqual(lineup(['a', 'b', 'c']).seats, ['a', 'b']);
});
