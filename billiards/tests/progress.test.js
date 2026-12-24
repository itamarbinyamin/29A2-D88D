import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, clean, Save, KEY } from '../js/save.js';
import * as P from '../js/progress.js';
import { KINDS, CUES, SETS, find } from '../js/goods.js';
import { STAGES, starsOf } from '../js/career.js';
import { rng } from '../js/physics.js';

const store = (start = {}) => { const m = new Map(Object.entries(start)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };
const day = n => P.dateOf(new Date(2026, 0, 1 + n, 12)), coins = news => news.filter(x => x.k === 'coins').reduce((a, x) => a + x.n, 0);

test('the record survives a reload, two tabs, and any rubbish in its place', () => {
  const st = store(), a = new Save(st), b = new Save(st); a.change(me => { me.coins = 700; }); b.change(me => { me.xp = 50; });
  assert.deepEqual([new Save(st).me.coins, new Save(st).me.xp], [700, 50], 'the second tab does not undo the first');
  for (const bad of ['', 'null', '[]', '{"coins":"many"}', '{"coins":-5,"own":{"cue":["house","nope"]},"use":{"cue":"royal"}}', '{"stars":[9,"x"],"trial":{"id":"zz","left":3}}', '{broken']) {
    const me = new Save(store({ [KEY]: bad })).me; assert.ok(me.coins >= 0 && me.own.cue.includes('house') && me.use.cue === 'house' && me.stars.length === 12 && me.stars.every(x => x >= 0 && x <= 3) && !me.trial, bad);
  }
  const me = fresh(); me.coins = 5; me.drills = { d1: 2 }; me.ach = { win1: 1 }; assert.deepEqual(clean(JSON.parse(JSON.stringify(me))), me);
  const broken = new Save({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }); broken.change(m => { m.coins += 10; }); assert.equal(broken.me.coins, 110, 'without storage it lasts as long as the page');
});

test('levels: every one asks a little more, and pays', () => {
  assert.deepEqual(P.levelOf(0), { level: 1, at: 0, of: 80 }); assert.equal(P.levelOf(79).level, 1); assert.equal(P.levelOf(80).level, 2); assert.equal(P.levelOf(80 + 119).level, 2); assert.equal(P.levelOf(200).level, 3);
  const me = fresh(); me.xp = 75; const r = P.finish(me, { mode: 'ai', level: 'easy', won: true, pots: 8, shots: 14, fouls: 2, left: 3 }, day(1)); assert.ok(r.news.some(x => x.k === 'level' && x.level === 2)); assert.ok(P.levelPrize(5) > P.levelPrize(6));
});

test('a match pays by its lines; one that hardly happened pays nothing', () => {
  const me = fresh(), before = me.coins, r = P.finish(me, { mode: 'ai', level: 'medium', won: true, pots: 8, shots: 15, fouls: 0, left: 2 }, day(1));
  assert.equal(r.coins, 70 + 16 + 20); assert.equal(r.coins, r.lines.reduce((a, l) => a + l.n, 0)); assert.equal(me.coins - before, coins(r.news) + r.news.filter(x => x.k === 'level').reduce((a, x) => a + x.n, 0));
  assert.ok(me.ach.win1 && me.ach.clean); assert.equal(P.finish(fresh(), { mode: 'net', won: true, pots: 0, shots: 0, fouls: 0 }, day(1)).coins, 0);
  const f = fresh(); let last; for (let i = 0; i < 9; i++) last = P.finish(f, { mode: 'net', won: false, pots: 0, shots: 9, fouls: 1 }, day(1)); assert.equal(last.coins, 0, 'friends cannot trade games for coins all day');
});

test('the journey: stars count once, and playing again pays less', () => {
  const me = fresh(), m = { mode: 'career', stage: 0, won: true, pots: 8, shots: 12, fouls: 3, left: 4 }; m.stars = starsOf(m); assert.equal(m.stars, 2);
  const a = P.finish(me, m, day(1)); assert.equal(me.stars[0], 2); const b = P.finish(me, { ...m, fouls: 0, stars: 3 }, day(1)); assert.equal(me.stars[0], 3); assert.ok(b.lines.some(l => l.why === 'כוכבים' && l.n === 25)); assert.ok(b.lines[0].n < a.lines[0].n);
  P.finish(me, { ...m, stars: 1 }, day(1)); assert.equal(me.stars[0], 3); assert.equal(starsOf({ won: false, fouls: 0, left: 7 }), 0);
  for (let i = 1; i < STAGES.length; i++) P.finish(me, { ...m, stage: i, stars: 1 }, day(1)); assert.ok(P.owns(me, 'cue', 'champion') && P.owns(me, 'face', 'crown') && me.ach.journey);
});

test('the daily gift: once a day, a row grows, a gap starts over, a clock set back gives nothing', () => {
  const me = fresh(); let got = []; for (let d = 0; d < 7; d++) { assert.ok(P.gift(me, day(d)).ready); got.push(coins(P.takeGift(me, day(d)).filter(x => x.why === 'מתנה יומית'))); assert.deepEqual(P.takeGift(me, day(d)), []); }
  assert.deepEqual(got, P.STREAK); assert.ok(P.owns(me, 'cue', 'week')); assert.deepEqual(P.takeGift(me, day(3)), []); assert.equal(P.gift(me, day(9)).n, 1); P.takeGift(me, day(9)); assert.equal(me.streak.best, 7);
});

test('three goals a day, paid once each, with a prize for all three', () => {
  const me = fresh(), g = P.goals(me, day(4)); assert.equal(new Set(g.map(x => x.text)).size, 3); assert.deepEqual(P.goals(fresh(), day(4)).map(x => x.text), g.map(x => x.text), 'the same for everybody');
  assert.deepEqual(P.takeGoal(me, 0, day(4)), []); for (const k of ['pots', 'wins', 'run', 'clean', 'stage', 'stars', 'banks', 'friends', 'matches']) me.day.c[k] = 99;
  let sum = 0; for (const i of [0, 1, 2]) { sum += coins(P.takeGoal(me, i, day(4)).filter(x => x.why === 'אתגר יומי' || x.why === 'כל האתגרים של היום')); assert.deepEqual(P.takeGoal(me, i, day(4)), []); } assert.equal(sum, 60 + 90 + 130 + 100); assert.equal(me.stats.goals, 3);
  assert.ok(P.goals(me, day(5)).every(x => !x.got && x.at === 0)); assert.notDeepEqual([4, 5, 6, 7].map(d => P.goals(fresh(), day(d)).map(x => x.text).join()).filter((x, i, a) => a.indexOf(x) === i).length, 1);
});

test('the shop: coins, conditions, no double sale, prizes cannot be bought', () => {
  const me = fresh(); me.coins = 599; assert.deepEqual(P.buy(me, 'cue', 'ash'), []); me.coins = 700; assert.equal(P.buy(me, 'cue', 'ash')[0].k, 'item'); assert.deepEqual([me.coins, me.use.cue], [100, 'ash']); assert.deepEqual(P.buy(me, 'cue', 'ash'), []);
  me.coins = 1e6; assert.deepEqual(P.buy(me, 'cue', 'royal'), [], 'level 15 first'); assert.deepEqual(P.buy(me, 'cue', 'legend'), [], 'a prize'); assert.equal(P.wear(me, 'cue', 'legend'), false); assert.equal(me.use.cue, 'ash');
  const s = SETS[1], price = P.setPrice(me, s); assert.equal(price, find('cloth', s.cloth).price + find('table', s.table).price + find('balls', s.balls).price); P.buySet(me, s); assert.equal(me.coins, 1e6 - price); assert.equal(me.use.cloth, s.cloth); assert.equal(P.setPrice(me, s), 0);
  for (const [k, l] of Object.entries(KINDS)) { assert.equal(new Set(l.map(x => x.id)).size, l.length, k); assert.ok(l.some(x => !x.price && !x.need), 'something to start with: ' + k); }
  for (const c of CUES) assert.ok(c.stats.length === 3 && c.stats.every(x => x >= 0 && x <= 3));
});

test('an advertisement pays only once, only so many a day, and only what was promised', () => {
  const me = fresh(), c = me.coins; assert.equal(coins(P.adReward(me, 'r1', 'coins', {}, day(1))), P.AD.coins); assert.deepEqual(P.adReward(me, 'r1', 'coins', {}, day(1)), []); assert.deepEqual(P.adReward(me, '', 'coins', {}, day(1)), []); assert.equal(me.coins, c + P.AD.coins);
  assert.equal(coins(P.adReward(me, 'r2', 'double', { n: 9999 }, day(1))), P.AD.double); P.adReward(me, 'r3', 'trial', { id: 'royal' }, day(1)); assert.deepEqual(me.trial, { id: 'royal', left: 3 }); assert.ok(!P.owns(me, 'cue', 'royal'));
  for (let i = 0; i < 3; i++) P.finish(me, { mode: 'ai', level: 'easy', won: false, pots: 1, shots: 9, fouls: 1 }, day(1)); assert.equal(me.trial, null, 'three games, then it goes back');
  for (let i = 4; i < 12; i++) P.adReward(me, 'r' + i, 'coins', {}, day(1)); assert.equal(P.adsLeft(me, day(1)), 0); assert.equal(me.ads.n, P.AD.perDay); assert.equal(P.adsLeft(me, day(2)), P.AD.perDay);
});

// A player of four games a day who wins a little over half, takes the gift, does most goals and never watches an advertisement.
test('the pace is fair without a single advertisement', () => {
  const me = fresh(), r = rng(5), when = {}, seen = () => { for (const c of CUES) if (P.owns(me, 'cue', c.id) && !(c.id in when)) when[c.id] = d; }; let d = 0;
  for (; d < 150 && !when.royal; d++) {
    P.takeGift(me, day(d));
    for (let k = 0; k < 4; k++) {
      const next = me.stars.findIndex(x => !x), career = k === 0 && next >= 0, won = r() < (career ? 0.62 - next * 0.03 : 0.55), pots = won ? 8 : 2 + Math.floor(r() * 5), fouls = Math.floor(r() * 4), m = { mode: career ? 'career' : 'ai', level: d < 10 ? 'easy' : 'medium', stage: next, won, pots, shots: pots + 7, fouls, left: Math.floor(r() * 5), minutes: 6 };
      m.stars = starsOf(m); for (let i = 0; i < 6; i++) P.shot(me, { pots: i < 5 ? 1 : 0, run: 1 + Math.floor(r() * 4), banks: r() < 0.03 ? 1 : 0 }, day(d)); P.finish(me, m, day(d));
    }
    if (d % 2 === 0 && d < 24) P.drillDone(me, 'd' + (d / 2 + 1), 2, day(d)); for (const i of [0, 1, 2]) P.takeGoal(me, i, day(d));
    for (const c of CUES) if (c.price && !P.owns(me, 'cue', c.id) && P.met(me, c.need) && me.coins >= c.price) P.buy(me, 'cue', c.id); seen();
  }
  console.log('  first owned on day:', Object.entries(when).map(([k, v]) => `${k} ${v + 1}`).join(', '), `- level ${P.levelOf(me.xp).level}, ${me.stats.earned} coins earned`);
  assert.ok(when.ash <= 2 && when.pro <= 16 && when.carbon <= 32, JSON.stringify(when)); assert.ok(when.royal > 25 && when.royal < 110, JSON.stringify(when));
});
