// The game itself: menus, turns, touch, and what is sent to friends.
import { Table, rack, respot, trace, plan, aimLines, emptyAim, nearestPlace, powerToSpeed, R, HL, HW, HEAD } from './physics.js';
import { newGame, judge, passTurn, legalTargets, remaining, groupOf } from './rules.js';
import { isCpu, seatAt, side, pairs, ways, lineup } from './teams.js';
import { Tray } from './tray.js';
import { Save } from './save.js';
import { Ads } from './ads.js';
import { UI, face } from './ui.js';
import { Solo } from './solo.js';
import { STAGES, starsOf } from './career.js';
import { banked } from './drills.js';
import { CUES, FACES, find } from './goods.js';
import * as P from './progress.js';
import { Voice, remark } from './voice.js';
import { decode } from './design.js';
import { think } from './ai.js';
import { View, ballColor } from './scene.js';
import { PeerNet, RoomNet, myId, cleanCode, makeCode, relayList } from './net.js';
import { Hall, nick } from './hall.js';
import * as snd from './audio.js';

const $ = id => document.getElementById(id), store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const TURN_SECONDS = 60;
const FOULS = { scratch: 'הלבן נכנס, עבירה', nohit: 'לא פגעו באף כדור, עבירה', wrong: 'קודם נפגע כדור לא נכון, עבירה', norail: 'אף כדור לא נגע בדופן, עבירה', break: 'פתיחה חלשה מדי, עבירה', time: 'נגמר הזמן' };
const GROUP = { solid: 'מלאים', stripe: 'פסים' };
const SAYS = ['יפה!', 'איזה מזל', 'אופס', 'תורך', 'לאט לאט', 'עוד משחק?', '👏', '😂', '😱'];

const view = new View($('view'), window.assetsAt), table = new Table(), tray = new Tray($('tray'), v => snd.click(0.25 + v * 0.05, -0.6));
const S = { mode: 'menu', stage: null, seats: [], game: null, phase: 'menu', n: 0, aim: { dx: 1, dy: 0, side: 0, vert: 0, power: 0 }, inbox: [], cam: 'aim', level: 'medium', patience: 45000 };          // patience: how long a place is kept for a player whose line is down
let net = null, me = myId(), roster = [], room = { live: false, seats: [], duo: false, how: 0 }, quiet = false, hall = null, open = false;         // open: this match is with a stranger, from the hall

// ---- what belongs to the player ------------------------------------------------------

const save = new Save(), buzz = ms => { if (save.me.set.buzz) navigator.vibrate?.(ms); };
// While an advertisement covers the page nothing moves and nothing sounds.
const voice = new Voice({ level: () => quiet || !save.me.set.voice ? 0 : save.me.set.volume });
const ads = new Ads({ pause: () => { quiet = true; voice.stop(); snd.volume(0); }, resume: () => { quiet = false; prev = performance.now(); snd.volume(save.me.set.volume); }, sound: () => save.me.set.volume > 0.01 });
const ui = new UI({ save, view, ads, snd, on: { show, look, settings, name: v => { if (v !== undefined) store.set('pool-name', v); return store.get('pool-name'); }, career: playStage, practice: () => solo.practice(), drill: i => solo.drill(i), tutorial: () => solo.lesson(), extraShot: () => solo.extraShot(), drillAd: w => solo.adReady(w), voice: () => voice.able, sample: () => voice.say('long') } });
const solo = new Solo({ S, table, view, snd, voice, save, ads, ui, show, toast, hint, start: soloTable, begin: () => beginTurn(), close: id => { toMenu(); show(id); } });
// The table as the player set it up in the shop; a rival of the journey plays at a table of their own.
function look() { const u = save.me.use, r = S.mode === 'ai' && S.stage !== null ? STAGES[S.stage] : null; view.equip({ cloth: r?.cloth || u.cloth, table: r?.table || u.table, balls: u.balls, cue: save.using('cue').id }); tray.repaint(); }
function settings() { const o = save.me.set; snd.volume(o.volume); ads.sounds(o.volume > 0.01); document.body.classList.toggle('lefty', o.lefty); view.sharp.prefer(o.quality, window.devicePixelRatio || 1); S.drawn = null; view.dirty = true; }
// The cue that is pulled at the side of the screen is the player's own one too.
function stick() { const c = $('power').querySelector('.stick'), k = Math.min(3, window.devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k), key = [save.using('cue').id, w, h].join(); if (!w || c.dataset.key === key) return; c.dataset.key = key; c.width = w; c.height = h; view.upright(c, save.using('cue').id); }
// What a better cue adds, against the computer and in practice only: power, length of the short lines, spin.
const edge = () => S.mode === 'ai' || S.mode === 'solo' ? save.using('cue').stats : [0, 0, 0];

// ---- screens ---------------------------------------------------------------------

function show(id) {
  for (const s of document.querySelectorAll('#menu>section')) s.hidden = s.id !== id;
  if (id === 'sPause') $('sndBtn').textContent = snd.sound.on ? 'צלילים: פועל' : 'צלילים: כבוי'; ui.enter(id);
}
let toastTimer; function toast(text, bad = false, ms = 2300) { const t = $('toast'); t.textContent = text; t.className = bad ? 'on bad' : 'on'; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', ms); }
const linked = () => S.mode !== 'net' || !!net?.ready;                                       // no shots while the line is down
const shooter = () => S.seats[seatAt(S.game)], duo = () => S.seats.length === 4;
const isMine = () => S.phase === 'aim' && !!S.game && shooter()?.kind === 'me' && linked();
const names = t => side(S.seats, t).map(s => s.name).join(' ו'), hasMe = t => S.mode !== 'local' && side(S.seats, t).some(s => s.kind === 'me');
const myName = () => ($('name').value.trim() || store.get('pool-name') || 'שחקן').slice(0, 14);

function hud() {
  const inGame = S.mode !== 'menu'; $('hud').hidden = !inGame; if (!inGame) return;
  $('hud').classList.toggle('idle', !isMine()); $('bSay').hidden = S.mode !== 'net'; $('solo').hidden = !(solo.on && solo.kind === 'practice');
  if (solo.on) solo.plates().forEach(([a, b], i) => { const p = $('p' + i); p.className = 'plate'; p.querySelector('.who').replaceChildren(); p.querySelector('.name').textContent = a; p.querySelector('.rest').textContent = b; p.style.visibility = a ? '' : 'hidden'; });
  else   [0, 1].forEach(i => {
    const p = $('p' + i), g = S.game, sign = side(S.seats, i)[g.who?.[i] || 0]?.face || 'b1'; p.style.visibility = ''; if (p.dataset.face !== sign) { p.dataset.face = sign; p.querySelector('.who').replaceChildren(face(sign, 30)); } else if (!p.querySelector('.who').firstChild) p.querySelector('.who').append(face(sign, 30)); p.querySelector('.name').replaceChildren(...side(S.seats, i).map((s, k) => { const n = document.createElement('span'); n.textContent = s.name; if (k === (g.who?.[i] || 0)) n.className = 'next'; return n; })); p.classList.toggle('duo', duo()); p.classList.toggle('on', g.turn === i && S.phase !== 'over');
    const rest = p.querySelector('.rest'), grp = g.groups[i]; rest.replaceChildren();
    if (!grp) { rest.textContent = g.broke ? 'שולחן פתוח' : g.turn === i ? 'פתיחה' : ''; return; }
    const ids = table.balls.filter(b => b.on && groupOf(b.id) === grp).map(b => b.id);
    for (const id of ids.length ? ids : table.balls[8].on ? [8] : []) { const b = document.createElement('i'); if (id > 8) b.className = 's'; b.style.setProperty('--c', ballColor(id)); rest.append(b); }
  });
  const sp = $('spin').querySelector('.bigball'); for (const el of [$('bSpin'), sp]) { el.style.setProperty('--sx', S.aim.side * 78); el.style.setProperty('--sy', S.aim.vert * 78); }
  $('bCam').classList.toggle('on', S.cam === 'top');
}
function hint(text) { $('hint').textContent = text || ''; $('hint').hidden = !text; }

// ---- a match ------------------------------------------------------------------------

function startMatch(mode, seats, seed, breaker = 0, stage = null) {
  Object.assign(S, { mode, seats, stage, idle: seats.map(() => 0), track: { pots: 0, shots: 0, fouls: 0, run: 0, t0: performance.now() }, game: newGame(breaker, seats.length / 2), n: 0, phase: 'aim', inbox: [], seed, thinking: null, pull: 0, late: null });
  look(); rack(table, seed); view.scrambleBalls(seed % 1000); view.setBalls(table.balls); show(null); view.snap = false; beginTurn(true); wake();
  if (stage !== null) voice.say('stage', { n: stage + 1, name: STAGES[stage].name }); else voice.say('start');
}

function beginTurn(first = false) {
  const g = S.game; S.phase = 'aim'; S.pull = 0; S.anim = null; S.target = null; S.deadline = S.mode === 'net' ? performance.now() + TURN_SECONDS * 1000 : 0; S.warned = 0;
  Object.assign(S.aim, { side: 0, vert: 0, power: 0 }); setPower(0);
  const c = table.balls[0];
  if (g.hand) { const [x, y] = nearestPlace(table, c.on && !first ? c.x : HEAD, c.on && !first ? c.y : 0, g.hand === 'kitchen'); Object.assign(c, { on: true, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, moving: false }); view.setBalls(table.balls); }
  const to = g.broke ? emptyAim(table) : { dx: 1, dy: 0 }; S.aim.dx = to.dx; S.aim.dy = to.dy;             // only the break starts lined up
  view.mode = S.cam; hud(); tidy();
  const seat = shooter(); if (!g.streak && S.track) S.track.run = 0; view.equip({ cue: seat.kind === 'me' ? save.using('cue').id : seat.cue || 'house' }); if (seat.kind === 'me') stick();
  if (seat.kind === 'ai') S.thinking = { gen: think(table, g, S.level), t0: performance.now() };
  if (seat.kind === 'me') {
    if (S.mode !== 'ai' || !first) buzz(20);
    if (S.mode === 'net') { snd.tick(); sendAim(true); }
    const seen = +(store.get('pool-hints') || 0);
    hint(g.hand ? 'אפשר לגרור את הכדור הלבן למקום אחר' : seen < 2 ? 'גוררים על המסך כדי לכוון' : '');
  } else hint('');
  if (!first && (S.mode === 'local' || seat.kind !== 'me') && !$('toast').classList.contains('on')) toast(`התור של ${seat.name}${duo() && hasMe(g.turn) ? ', בקבוצה שלך' : ''}`, false, 1300);
  if (S.mode === 'net') remember();
  const q = S.inbox.shift(); if (q) receiveShot(q);
}

// The tube at the side holds every ball that is off the table.
function tidy() { tray.set(table.balls.filter(b => b.id && !b.on && (!solo.on || solo.holds(b.id))).map(b => b.id)); }

function shoot(p) {
  Object.assign(table.balls[0], { on: true, x: p.x, y: p.y }); table.load(table.save()); hint('');      // no trace of the shot before, so that every phone plays this one from the same state
  S.before = table.balls.filter(b => b.on).map(b => b.id); S.phase = 'run'; S.cursor = 0; S.shotAt = performance.now();
  Object.assign(S.aim, { dx: p.dx, dy: p.dy, side: p.side, vert: p.vert }); view.setGuide(null); view.handRing.visible = false;
  if (S.idle) S.idle[seatAt(S.game)] = 0;
  S.follow = { x: p.x, y: p.y, t: 0, power: Math.min(1, p.power) }; if (p.power > 0.45) view.burst('chalk', p.x - p.dx * R, p.y - p.dy * R, R);
  if (solo.on) solo.before = S.before ? table.save() : null;
  table.strike(p.dx, p.dy, powerToSpeed(p.power), p.side, p.vert); snd.strike(powerToSpeed(p.power)); if (shooter().kind === 'me') buzz(12);
  hud();
}

function fire(power) {
  if (!isMine() || power < 0.03 || (solo.on && !solo.mayShoot)) return;
  const p = plan(table, S.aim, power * (1 + 0.015 * edge()[0])); sendShot(p);
  store.set('pool-hints', +(store.get('pool-hints') || 0) + 1); shoot(p);
}

function sendShot(p) { if (S.mode === 'net') net.send({ t: 'shot', n: S.n, x: p.x, y: p.y, dx: p.dx, dy: p.dy, power: p.power, side: p.side, vert: p.vert, st: table.save(), g: S.game }); }

// My own shot, for the statistics and the goals of the day.
function count(j, before) {
  const t = S.track ||= { pots: 0, shots: 0, fouls: 0, run: 0, t0: performance.now() }, mine = j.game.groups[before.turn], own = j.foul ? [] : j.potted.filter(id => id && (id === 8 ? j.game.winner === before.turn : !before.broke || groupOf(id) === mine)); t.shots++; if (j.foul) t.fouls++;
  t.run = own.length ? t.run + own.length : 0; t.pots += own.length; save.change(me => P.shot(me, { pots: own.length, foul: !!j.foul, banks: own.filter(id => banked(table.events, id)).length, onBreak: !before.broke, run: t.run }));
}

function endShot() {
  if (solo.on) return solo.after();
  const by = shooter(), j = judge(S.game, S.before, table.events, table.balls), word = remark(S.game, j, table.events, S.saved, table.balls); if (word) voice.say(...word);
  if (by.kind === 'me' && S.mode !== 'local') count(j, S.game);
  if (j.respot8) respot(table, 8);
  S.game = j.game; S.n++;
  if (S.mode === 'net') {
    if (by.kind !== 'net') net.send({ t: 'end', n: S.n, st: table.save(), g: S.game });
    else if (S.late && S.late.n === S.n) { table.load(S.late.st); S.game = S.late.g; }
    S.late = null;
  }
  view.setBalls(table.balls);
  if (S.game.winner !== null) return over(j.foul);
  if (j.foul) { toast(FOULS[j.foul], true, 2600); snd.ding(false); }
  else if (j.respot8) toast('ה-8 חוזר לשולחן');
  else if (j.msg === 'groups') { toast(`${names(j.game.turn)}: ${GROUP[S.game.groups[j.game.turn]]}`, false, 2600); snd.ding(true); }
  else if (S.game.streak > 1) toast(`${S.game.streak} ברצף`);
  if (j.foul && shooter().kind === 'me') setTimeout(() => isMine() && hint('הלבן ביד: אפשר לגרור אותו לכל מקום'), 50);
  beginTurn();
}

function over() {
  S.phase = 'over'; if (open && roster.length < 2) S.alone = true; ads.matchDone(); setTimeout(remember); const w = S.game.winner, mine = hasMe(w), two = duo(); hud(); tidy(); view.setGuide(null); view.setCue(null); view.mode = 'menu'; hint('');
  const iPlay = S.seats.some(s => s.kind === 'me'); snd.ding(mine || !iPlay || S.mode === 'local'); room.live = false;
  $('overT').textContent = mine ? two ? 'ניצחתם!' : 'ניצחון!' : S.mode === 'local' || !iPlay ? `${names(w)} בראש` : 'הפעם לא'; $('overT').classList.toggle('long', two && !mine && (S.mode === 'local' || !iPlay));
  const left = S.game.groups[1 - w] ? remaining(table.balls, S.game.groups[1 - w]) : 7, whom = hasMe(1 - w) ? two ? 'לכם' : 'לך' : S.stage !== null || names(1 - w) === 'המחשב' ? 'ל' + names(1 - w).replace(/^ה/, '') : 'ל־' + names(1 - w);
  $('overP').textContent = S.forfeit ? 'היריב התנתק מהמשחק.' : left ? `${left === 1 ? 'נשאר' : 'נשארו'} ${whom} ${left === 1 ? 'כדור אחד' : left + ' כדורים'}.` : 'צמוד עד הכדור האחרון.'; S.forfeit = false;
  let r = null, won = 0; if (iPlay && S.mode !== 'local') {
    const t = S.track || { pots: 0, shots: 0, fouls: 0, t0: performance.now() }, m = { mode: S.mode === 'net' ? 'net' : S.stage !== null ? 'career' : 'ai', level: typeof S.level === 'string' ? S.level : 'medium', stage: S.stage, won: mine, duo: two, pots: t.pots, shots: t.shots, fouls: t.fouls, left: mine ? left : 0, minutes: (performance.now() - t.t0) / 6e4 };
    m.stars = won = S.stage !== null ? starsOf(m) : 0; r = save.change(me => P.finish(me, m)); if (mine) view.burst('win', 0, 0);
  }
  const next = S.stage !== null && mine && S.stage + 1 < STAGES.length; $('overMap').hidden = S.stage === null; $('overStars').hidden = !won; if (won) { $('overStars').replaceChildren(...[0, 1, 2].map(i => { const e = document.createElement('i'); if (i < won) e.className = 'on'; return e; })); $('overStars').className = 'stars large'; }
  $('again').disabled = false; $('again').textContent = S.stage !== null ? next ? 'לשלב הבא' : mine ? 'לשחק שוב' : 'לנסות שוב' : S.mode === 'net' && roster.length > S.seats.length ? two ? 'המשחק הבא (המנצחים נשארים)' : 'המשחק הבא (המנצח נשאר)' : 'עוד משחק'; $('overRoom').hidden = S.mode !== 'net' || !net?.host || open; $('overNew').hidden = !open; $('again').hidden = open && !!S.alone; setTimeout(() => { if (S.phase === 'over') { $('hud').hidden = true; ui.result(r); show('sOver'); } }, 1500);
}

function toMenu() {
  stopLooking(); open = false; S.alone = false; if (net) { net.close(); net = null; tab.set('pool-room', null); } roster = []; room = { live: false, seats: [], duo: false, how: 0 };
  Object.assign(S, { mode: 'menu', phase: 'menu', game: null, thinking: null, stage: null }); view.mode = 'menu'; view.setGuide(null); view.setCue(null); view.setZone(null); view.handRing.visible = false; look(); hud(); hint(''); $('coach').hidden = true;
  rack(table, 7); view.setBalls(table.balls); tidy(); show('sHome'); if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

// ---- frame loop --------------------------------------------------------------------------

let prev = performance.now(), aimSent = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.25, (now - prev) / 1000); prev = now; const c = table.balls[0]; if (quiet) return;
  if (S.phase === 'run') {
    let left = dt; while (left > 1e-6) { const h = Math.min(left, 0.012); left -= h; if (!table.advance(h)) left = 0; view.setBalls(table.balls, h, table.moving ? table.acc : 0); }
    while (S.cursor < table.events.length) {
      const e = table.events[S.cursor++], pan = e.a !== undefined ? Math.max(-1, Math.min(1, table.balls[e.a].x * 0.6)) : 0;
      if (e.k === 'ball') snd.click(e.v, pan); else if (e.k === 'rail') snd.rail(e.v, pan); else if (e.k === 'liner') snd.leather(e.v, pan); else { snd.pocket(e.v, pan); view.drop(e); view.setBalls(table.balls); if (e.a) { tray.roll(e.a); view.burst(save.me.use.fx, e.x, e.y, 0.012, e.a); } }
    }
    if (S.follow) {
      const f = S.follow; f.t += dt; const out = Math.min(1, f.t / 0.07) * (0.02 + 0.07 * f.power);
      if (f.t < 0.42) view.setCue(f, S.aim.dx, S.aim.dy, 0.003 - out, S.aim.side, S.aim.vert); else { view.setCue(null); S.follow = null; if (S.cam !== 'top') view.mode = 'watch'; }
    }
    if (!table.moving && !view.falling.some(f => f.t < 0.7) && !S.follow) { S.rest = (S.rest || 0) + dt; if (S.rest > 0.25) { S.rest = 0; endShot(); } }
  } else if (S.phase === 'aim' && S.game) aimFrame(dt, now);
  if (S.mode !== 'menu') tray.frame(dt);
  view.aim.dx = S.aim.dx; view.aim.dy = S.aim.dy;
  if (document.visibilityState === 'visible') view.frame(dt, now / 1000, S.phase === 'aim' ? c : S.phase === 'run' ? c.on ? c : { x: 0, y: 0 } : null);
}

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function turnAim(da) { const c = Math.cos(da), s = Math.sin(da), { dx, dy } = S.aim, l = Math.hypot(dx, dy); S.aim.dx = (dx * c - dy * s) / l; S.aim.dy = (dx * s + dy * c) / l; }

function aimFrame(dt, now) {
  const c = table.balls[0], a = S.aim, kind = shooter().kind;
  if (kind === 'ai') aiFrame(dt, now); if (solo.on) solo.watch(a);
  if (S.phase !== 'aim') return;
  if (kind === 'net' && S.target) {
    const t = S.target, k = 1 - Math.exp(-dt * 12), da = wrap(Math.atan2(t.dy, t.dx) - Math.atan2(a.dy, a.dx)); turnAim(da * k);
    a.power += (t.p - a.power) * k; a.side = t.s; a.vert = t.v; if (t.hand) { c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; view.setBalls(table.balls); }
  }
  const key = [c.x, c.y, a.dx, a.dy, a.power, a.side, a.vert, S.game.hand, kind].join();
  if (key !== S.drawn || !view.cue.visible) {
    S.drawn = key; const hit = trace(table, a.dx, a.dy), legal = legalTargets(S.game, table.balls);
    const l = aimLines(c, a.dx, a.dy, hit, 1 + 0.12 * edge()[1]); if (!save.me.set.lines) l.object = l.cue = null;
    view.setGuide(l, hit.ball && S.game.broke && !solo.on && !legal.includes(hit.ball.id));
    view.setCue(c, a.dx, a.dy, 0.012 + a.power * 0.20, a.side, a.vert);
    view.handRing.visible = !!S.game.hand && kind !== 'ai'; view.handRing.position.set(c.x, 0.7916, -c.y);
    if (kind !== 'net' && S.mode === 'net') sendAim();
  }
  if (S.mode === 'net' && S.deadline) {
    const left = (S.deadline - now) / 1000, bar = $('p' + S.game.turn).querySelector('.time'); bar.style.transform = `scaleX(${Math.max(0, left / TURN_SECONDS)})`; bar.classList.toggle('low', left < 12);
    if (kind === 'me' && left < 10 && Math.ceil(left) !== S.warned) { if (!S.warned) voice.say('time'); S.warned = Math.ceil(left); snd.tick(); }
    if (!linked()) S.deadline = Math.max(S.deadline, now + 20000); else if (left < 0 && kind === 'me') { net.send({ t: 'pass', n: S.n }); pass(); } else if (left < -12 && net?.host) { net.send({ t: 'pass', n: S.n }); pass(); }
  }
}
function pass() {
  const i = seatAt(S.game); if (open && S.idle && ++S.idle[i] >= 2 && net?.host) { net.send({ t: 'forfeit', seat: i }); return forfeit(i); }        // a stranger who is not there
  S.game = { ...passTurn(S.game), hand: S.game.broke ? 'any' : 'kitchen', n: S.game.n + 1 }; S.n++; toast(FOULS.time, true); beginTurn();
}

function aiFrame(dt, now) {
  const T = S.thinking, a = S.aim, c = table.balls[0]; if (!T) return;
  if (!T.shot) { const until = performance.now() + 7; while (performance.now() < until) { const r = T.gen.next(); if (r.done) { T.shot = r.value; break; } } if (T.shot) { T.at = Math.max(now, T.t0 + 700); T.a0 = Math.atan2(a.dy, a.dx); T.x0 = c.x; T.y0 = c.y; } return; }
  const s = T.shot, u = (now - T.at) / 1000; if (u < 0) return;
  const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, k = ease(u / 0.9);
  if (S.game.hand) { c.x = T.x0 + (s.x - T.x0) * k; c.y = T.y0 + (s.y - T.y0) * k; view.setBalls(table.balls); }
  const ang = T.a0 + wrap(Math.atan2(s.dy, s.dx) - T.a0) * k; a.dx = Math.cos(ang); a.dy = Math.sin(ang); a.side = s.side * k; a.vert = s.vert * k;
  a.power = s.power * ease((u - 0.95) / 0.65);
  if (u > 1.8) { S.thinking = null; sendShot(s); shoot(s); }
}

// ---- touch ---------------------------------------------------------------------------------

const touch = new Map(); let grab = null, pinch = 0;
const cv = $('view');
cv.addEventListener('pointerdown', e => {
  snd.unlock(); touch.set(e.pointerId, [e.clientX, e.clientY]); try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  if (touch.size === 2) { const [a, b] = [...touch.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); grab = null; return; }
  grab = { x: e.clientX, y: e.clientY, kind: null };
  if (isMine() && S.game.hand) { const c = table.balls[0], p = view.project(c.x, c.y); if (Math.hypot(p.x - e.clientX, p.y - e.clientY) < 52) { const w = view.pick(e.clientX, e.clientY); grab = { kind: 'hand', ox: c.x - w.x, oy: c.y - w.y }; } }
});
cv.addEventListener('pointermove', e => {
  const t = touch.get(e.pointerId); if (!t) return; const mx = e.clientX - t[0], my = e.clientY - t[1]; t[0] = e.clientX; t[1] = e.clientY;
  if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) view.zoom = Math.max(0.6, Math.min(1.6, view.zoom * pinch / d)); pinch = d; view.dirty = true; return; }
  if (!grab || S.phase === 'menu') return;
  if (grab.kind === 'hand') {
    const w = view.pick(e.clientX, e.clientY); if (!w || !isMine()) return; const c = table.balls[0], [x, y] = nearestPlace(table, w.x + grab.ox, w.y + grab.oy, S.game.hand === 'kitchen');
    c.x = x; c.y = y; view.setBalls(table.balls); hint(''); return;
  }
  if (!grab.kind) { const ax = Math.abs(e.clientX - grab.x), ay = Math.abs(e.clientY - grab.y); if (Math.max(ax, ay) < 5) return; grab.kind = ay > ax * 1.4 && S.cam !== 'top' ? 'pitch' : 'aim'; }
  if (grab.kind === 'pitch') { view.pitch = Math.max(0, Math.min(1, view.pitch + my * 0.0032)); view.dirty = true; }
  else if (isMine()) {
    if (S.cam === 'top') { const c = table.balls[0], p = view.project(c.x, c.y), a0 = Math.atan2(e.clientY - my - p.y, e.clientX - mx - p.x), a1 = Math.atan2(e.clientY - p.y, e.clientX - p.x); turnAim(-Math.max(-0.2, Math.min(0.2, wrap(a1 - a0)))); }
    else turnAim(-mx * save.me.set.sens * 0.0021 * Math.min(2.2, 0.45 + Math.abs(mx) * 0.16));
    if ($('hint').textContent.startsWith('גוררים')) hint('מושכים את המקל למטה ומשחררים');
  }
});
const lift = e => { touch.delete(e.pointerId); pinch = 0; if (!touch.size) grab = null; };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('wheel', e => { view.zoom = Math.max(0.6, Math.min(1.6, view.zoom * (1 + e.deltaY * 0.001))); view.dirty = true; }, { passive: true });

function setPower(p) { S.aim.power = p; const el = $('power'); el.style.setProperty('--p', p); el.querySelector('output').textContent = Math.round(p * 100); el.setAttribute('aria-valuenow', Math.round(p * 100)); }
{
  const el = $('power'); let y0 = null;
  el.addEventListener('pointerdown', e => { if (!isMine()) return; snd.unlock(); el.setPointerCapture(e.pointerId); y0 = e.clientY; el.classList.add('pull'); });
  el.addEventListener('pointermove', e => { if (y0 === null || !isMine()) return; setPower(Math.max(0, Math.min(1, (e.clientY - y0 - 6) / (el.clientHeight * 0.72)))); });
  const up = go => () => { if (y0 === null) return; y0 = null; el.classList.remove('pull'); const p = S.aim.power; setPower(0); if (go) fire(p); };
  el.addEventListener('pointerup', up(true)); el.addEventListener('pointercancel', up(false));
  const f = $('fine'); let fx = null, off = 0;
  f.addEventListener('pointerdown', e => { if (!isMine()) return; snd.unlock(); f.setPointerCapture(e.pointerId); fx = e.clientX; });
  f.addEventListener('pointermove', e => { if (fx === null || !isMine()) return; const d = e.clientX - fx; fx = e.clientX; off += d; f.firstElementChild.style.setProperty('--x', off + 'px'); turnAim(-d * 0.00042); });
  for (const k of ['pointerup', 'pointercancel']) f.addEventListener(k, () => fx = null);
  const big = $('spin').querySelector('.bigball'), put = e => {
    const b = big.getBoundingClientRect(); let x = ((e.clientX - b.left) / b.width - .5) * 2, y = (.5 - (e.clientY - b.top) / b.height) * 2; const l = Math.hypot(x, y); if (l > 0.56) { x *= .56 / l; y *= .56 / l; }
    const k = 0.86 * (1 + 0.04 * edge()[2]); S.aim.side = x * k; S.aim.vert = y * k; hud();
  };
  big.addEventListener('pointerdown', e => { big.setPointerCapture(e.pointerId); put(e); }); big.addEventListener('pointermove', e => { if (e.buttons) put(e); });
}
const shutSpin = () => { $('spin').hidden = true; solo.spun = true; }; $('bSpin').onclick = () => { if (isMine()) $('spin').hidden = false; }; $('spinOk').onclick = shutSpin;
$('spinReset').onclick = () => { S.aim.side = S.aim.vert = 0; hud(); }; $('spin').addEventListener('pointerdown', e => { if (e.target === $('spin')) shutSpin(); });
$('bCam').onclick = () => { solo.turned = true; S.cam = S.cam === 'top' ? 'aim' : 'top'; view.mode = S.phase === 'run' && S.cam !== 'top' ? 'watch' : S.cam; hud(); };
$('bMenu').onclick = () => show('sPause'); $('resume').onclick = () => show(null); $('quit').onclick = toMenu;
$('sndBtn').onclick = () => { save.change(me => { me.set.volume = me.set.volume > 0.01 ? 0 : 0.9; }); settings(); show('sPause'); };
$('rulesBtn').onclick = () => show('sRules'); $('rulesBack').onclick = () => show('sPause');
addEventListener('keydown', e => {
  if (!isMine() || /INPUT/.test(document.activeElement?.tagName)) return; const f = e.shiftKey ? 0.0012 : 0.008;
  if (e.key === 'ArrowLeft') turnAim(f); else if (e.key === 'ArrowRight') turnAim(-f);
  else if (e.key === 'ArrowDown') setPower(Math.min(1, S.aim.power + 0.03)); else if (e.key === 'ArrowUp') setPower(Math.max(0, S.aim.power - 0.03));
  else if (e.key === ' ') { const p = S.aim.power; setPower(0); fire(p); } else return; e.preventDefault();
});

// ---- menus ------------------------------------------------------------------------------------

const seatsFor = (mode, two) => mode === 'ai' ? [{ kind: 'me', name: store.get('pool-name') || 'אני', face: save.me.use.face }, S.stage !== null && S.stage !== undefined ? { kind: 'ai', name: STAGES[S.stage].name, face: STAGES[S.stage].face, cue: STAGES[S.stage].cue } : { kind: 'ai', name: 'המחשב', face: 'b8', cue: { easy: 'house', medium: 'walnut', hard: 'carbon', max: 'legend' }[S.level] }] : Array.from({ length: two ? 4 : 2 }, (_, i) => ({ kind: 'me', face: ['b1', 'b10', 'b3', 'b13'][i], name: 'שחקן ' + (two ? [1, 3, 2, 4][i] : i + 1) }));
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
for (const b of document.querySelectorAll('.back')) b.onclick = () => { snd.tap(); show('sHome'); };
$('goAi').onclick = () => { snd.unlock(); show('sAi'); };
for (const b of document.querySelectorAll('#sAi [data-l]')) b.onclick = () => { S.level = b.dataset.l; S.first = 0; S.stage = null; startMatch('ai', seatsFor('ai'), newSeed(), 0); };
$('goLocal').onclick = () => { snd.unlock(); show('sLocal'); };
for (const b of document.querySelectorAll('#sLocal [data-p]')) b.onclick = () => { S.first = 0; startMatch('local', seatsFor('local', b.dataset.p === '4'), newSeed(), 0); };
// ---- a quick match -----------------------------------------------------------------------------

function quick() {
  if (window.claude || !Hall.available(relayList())) { $('goFriends').click(); return; } snd.unlock(); toMenu(); $('seekT').textContent = 'מחפשים יריב'; $('seekP').textContent = 'מתחברים'; show('sQuick'); wake(); const t0 = Date.now();
  const h = hall = new Hall(relayList(), me, makeCode, { others: n => { if (hall !== h) return; $('seekP').textContent = !h.up ? Date.now() - t0 > 9000 ? 'עוד לא הגענו לשרת המשחק. ממשיכים לנסות.' : 'מתחברים' : n ? 'יש עוד מישהו שמחפש. מתחברים אליו.' : 'כרגע אין עוד מי שמחפש. ברגע שמישהו ייכנס, המשחק יתחיל לבד.'; }, found: f => meet(h, f) }); h.open();
}
function stopLooking() { hall?.close(); hall = null; $('seeking').hidden = true; }
// Someone was found: both go to the room they agreed on. If it does not work out, the search goes on.
async function meet(h, { host: mine, code, who }) {
  if (hall !== h) return; toast('נמצא יריב!', false, 1600); voice.say('found'); $('seekP').textContent = 'נמצא יריב! נכנסים לשולחן.'; const n = new PeerNet(me); n.patience = 25000; n.only = mine ? who : null; let ok = false;
  const start = () => { if (hall !== h || ok) { return; } ok = true; h.close(); hall = null; $('seeking').hidden = true; if (S.mode !== 'menu') { Object.assign(S, { mode: 'menu', phase: 'menu', game: null, thinking: null, stage: null }); view.setGuide(null); } net = n; open = true; S.alone = false; S.patience = 20000; room = { live: false, seats: [], duo: false, how: 0 }; roster = []; order = []; wire(); };
  const fail = () => { if (!ok) { n.close(); if (hall === h) h.again(); } }; setTimeout(fail, 22000);
  try {
    if (mine) { n.on.peers = ids => { if (!ids.includes(who)) return; start(); if (net !== n) return; roster = ids.map(id => ({ id, name: nick(id), cue: 'house', face: 'b1' })); order = [...ids]; hostSync(); setTimeout(() => { if (net === n && roster.length > 1 && !room.live) nextMatch(); }, 700); }; await n.create(code); }
    else { n.on.msg = () => {}; n.on.up = () => { start(); if (net === n) n.send(hello()); }; await n.join(code); }
  } catch { fail(); }
}
// The other side left for good: the match is mine.
function theyLeft() { if (S.phase !== 'over' && S.game) { S.alone = true; S.forfeit = true; S.game = { ...S.game, winner: S.seats.findIndex(s => s.kind === 'me') }; over(); } else { S.alone = true; $('again').hidden = true; toast('היריב יצא', false, 2200); } net?.close(); net = null; }
$('goQuick').onclick = quick; $('overNew').onclick = quick; $('seekStop').onclick = toMenu;
$('seekAi').onclick = () => { S.level = 'medium'; S.first = 0; S.stage = null; startMatch('ai', seatsFor('ai'), newSeed(), 0); $('seeking').hidden = false; };

$('goFriends').onclick = () => { snd.unlock(); $('name').value ||= store.get('pool-name') || ''; $('netMsg').textContent = ''; show('sFriends'); };
// Inside Claude a room only reaches people invited to the page by name, so the open website comes first there.
const WEB = window.playLink;
if (window.claude) { $('webLink').href = WEB; $('web').hidden = false; $('roomForm').hidden = true; $('inside').onclick = () => { $('web').hidden = true; $('roomForm').hidden = false; }; }
function playStage(i) { S.stage = i; S.level = STAGES[i]; startMatch('ai', seatsFor('ai'), newSeed(), S.first = 0, i); toast(`שלב ${i + 1}: ${STAGES[i].name}`, false, 2200); }
// A table for one: free practice, a practice shot or the lesson.
function soloTable(hand) {
  Object.assign(S, { mode: 'solo', stage: null, seats: [{ kind: 'me', name: '', face: 'b1' }, { kind: 'none', name: '', face: 'b1' }], game: { ...newGame(0), broke: true, hand }, n: 0, phase: 'aim', inbox: [], thinking: null, pull: 0, late: null, track: null }); solo.rackUp = () => { rack(table, newSeed()); view.scrambleBalls(newSeed() % 1000); view.setBalls(table.balls); };
  look(); show(null); view.snap = false; wake();
}
$('overHome').onclick = () => ads.between('after-match').then(toMenu); $('overMap').onclick = () => { const i = S.stage; ads.between('after-stage').then(() => { toMenu(); ui.stage = null; show('sCareer'); }); }; $('overRoom').onclick = () => { net?.send({ t: 'lobby' }); backToLobby(); hostSync(); };
$('again').onclick = () => {
  if (S.stage !== null) { const i = S.stage + ($('again').textContent === 'לשלב הבא' ? 1 : 0); return ads.between('next-stage').then(() => playStage(i)); }
  if (S.mode !== 'net') return ads.between('next-match').then(() => startMatch(S.mode, S.seats, newSeed(), S.first ^= 1));
  if (net.host) nextMatch(); else { net.send({ t: 'again' }); $('again').disabled = true; $('again').textContent = 'מחכים למארח'; }
}; S.first = 0;

// ---- friends -------------------------------------------------------------------------------------

async function makeNet() {
  if (window.claude) { const r = await RoomNet.available(); if (r) return new RoomNet(me, r); throw new Error('claude'); }
  if (PeerNet.available()) return new PeerNet(me);
  throw new Error('browser');
}
const NET = {
  looking: 'מתחברים לחדר',
  silent: 'מחכים שהחדר יענה. צריך שהמשחק יהיה פתוח על המסך אצל מי ששלח את ההזמנה. ממשיכים לנסות.',
  missing: 'כרגע אין חדר פתוח עם הקוד הזה. כדאי לבדוק את הקוד, ושהמשחק פתוח על המסך אצל מי ששלח את ההזמנה. ממשיכים לנסות.',
  server: 'עוד לא הגענו לשרת המשחק. אם זה נמשך, כדאי לעבור בין Wi-Fi לסלולר או לפתוח בדפדפן אחר. ממשיכים לנסות.',
  offline: 'הטלפון לא מחובר עכשיו לאינטרנט. ממשיכים לנסות.',
};
const netError = e => ({ 'peer-unavailable': 'החדר לא ענה. כדאי לבדוק את הקוד, ושהמשחק פתוח על המסך אצל מי ששלח את ההזמנה, ולנסות שוב.', server: 'לא הצלחנו להגיע לשרת המשחק. אפשר לעבור בין Wi-Fi לסלולר, או לפתוח בדפדפן אחר, ולנסות שוב.', claude: 'החדר כאן פתוח רק למי שהוזמן לעמוד אישית. באתר של המשחק כל אחד יכול להיכנס.', browser: 'הדפדפן הזה לא תומך במשחק ברשת. כדאי לפתוח את הקישור ב-Chrome או ב-Safari.' }[e.message] || `החיבור לא הצליח (${e.message}). כדאי לנסות שוב.`);
const failed = e => { $('netMsg').textContent = netError(e); if (e.message === 'claude') { $('web').hidden = false; $('roomForm').hidden = true; } };
function wire() {
  net.on.msg = receive;
  net.on.seek = k => { if (S.mode !== 'net') $('netMsg').textContent = NET[navigator.onLine === false ? 'offline' : k]; };
  net.on.up = () => {
    net.send(hello()); if (S.mode !== 'net') return; toast('מחוברים שוב', false, 1500); if (S.deadline) S.deadline = Math.max(S.deadline, performance.now() + 20000);
    if ((S.phase === 'aim' || S.phase === 'over') && room.seats.includes(me)) net.send({ t: 'end', n: S.n, st: table.save(), g: S.game });   // in case the last word was lost with the line
  };
  net.on.peers = ids => {
    const known = new Map(roster.map(p => [p.id, p])); roster = ids.map(id => known.get(id) || { ...(id === me ? hello() : { name: '' }), id }); // the order of arrival is the queue
    if (open) for (const p of roster) p.name = nick(p.id); if (open && roster.length < 2 && !room.live) return theyLeft();
    roster.sort((a, b) => (known.has(b.id) - known.has(a.id)) || 0); if (known.size) roster.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99)); order = roster.map(p => p.id); hostSync(); checkSeats();
  };
  net.on.down = why => { if (open && why !== 'retry') return theyLeft(); if (why === 'retry') { if (S.mode === 'net') toast('החיבור נקטע, מתחברים מחדש', true, 4600); else $('lobbyMsg').textContent = 'החיבור נקטע, מתחברים מחדש.'; return; } toMenu(); $('netMsg').textContent = 'החיבור לחדר נסגר.'; show('sFriends'); };
}
// Who I am, for the others in the room: they see my sign, and my cue in my hands.
const hello = () => ({ t: 'name', name: open ? nick(me) : myName(), cue: save.using('cue').id, face: save.me.use.face }), idOf = (list, id) => list.some(x => x.id === id) ? id : list[0].id, cueOf = id => decode(id) ? id : id === 'mine' ? 'house' : idOf(CUES, id);     // a design of a friend, or a cue from the shop
let order = [], absent = {};
const tab = { get: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { if (v) sessionStorage.setItem(k, JSON.stringify(v)); else sessionStorage.removeItem(k); } catch { /* private mode */ } } };
async function host(back) {
  const old = back?.code ? back : null; let mine; if (!old) store.set('pool-name', $('name').value.trim()); $('netMsg').textContent = old ? 'פותחים שוב את החדר' : 'פותחים חדר'; $('mk').disabled = true;
  try {
    mine = net = await makeNet(); wire(); await net.create(old?.code); if (net !== mine) return; roster = [{ ...hello(), id: me }]; order = [me];
    if (!window.claude) { history.replaceState(null, '', location.pathname + location.search + '#' + net.code); tab.set('pool-room', { code: net.code }); }
    const l = old?.live; if (l && gOk(l.g) && stOk(l.st) && Array.isArray(l.seats)) { room = { ...room, live: true, seats: l.seats, host: me, duo: !!l.duo, how: l.how || 0 }; order = l.order; roster = [{ ...hello(), id: me }]; Object.assign(S, { mode: 'net', seats: seatList(l.seats).map((x, i) => ({ ...x, name: l.names[i] })), game: l.g, n: l.n, inbox: [], late: null }); table.load(l.st); view.setBalls(table.balls); show(null); beginTurn(); wake(); checkSeats(); }
    else lobby();
  } catch (e) { if (net !== mine) return; net?.close(); net = null; failed(e); } $('mk').disabled = false;
}
function remember() { if (net?.host && !window.claude && !open) tab.set('pool-room', { code: net.code, live: room.live && S.game?.winner == null ? { seats: room.seats, duo: room.duo, how: room.how, names: S.seats.map(s => s.name), order, n: S.n, g: S.game, st: table.save() } : null }); }
async function join(code) {
  code = cleanCode(code); if (code.length !== 5) { $('netMsg').textContent = 'בקוד יש 5 תווים.'; return; }
  store.set('pool-name', $('name').value.trim()); $('netMsg').textContent = NET.looking; $('jn').disabled = $('mk').disabled = true; let mine;
  try { mine = net = await makeNet(); wire(); await net.join(code); if (net !== mine) return; net.send(hello()); lobby(); } catch (e) { if (net === mine) { net?.close(); net = null; failed(e); } } $('jn').disabled = $('mk').disabled = false;
}
$('sFriends').querySelector('.back').addEventListener('click', () => { $('sFriends').classList.remove('invited'); if (net) { net.close(); net = null; } $('jn').disabled = $('mk').disabled = false; });   // stops looking
function lobby() {
  if (!net || open) return; $('roomCode').textContent = net.code; $('shareRow').hidden = !!window.claude; $('startBtn').hidden = $('kinds').hidden = !net.host; $('startBtn').disabled = roster.length < 2;
  for (const b of $('kinds').children) b.classList.toggle('on', (b.dataset.duo === '1') === room.duo); $('mix').hidden = !net.host || !room.duo || roster.length < 2;
  const row = (text, note, cls = '') => { const li = document.createElement('li'), s = document.createElement('small'); li.textContent = text; li.className = cls; s.textContent = note; li.append(s); return li; };
  const who = p => (p.name || 'מצטרף/ת') + (p.id === me ? ' (כאן)' : '');
  if (room.duo) $('people').replaceChildren(...pairs(roster, room.how).flatMap((pair, t) => pair.map(p => row(p ? who(p) : roster.length < 2 ? 'מחכים לחבר' : 'המחשב', t ? 'קבוצה ב' : 'קבוצה א', t ? 'tb' : 'ta'))), ...roster.slice(4).map(p => row(who(p), 'אחרי זה')));
  else $('people').replaceChildren(...roster.map((p, i) => row(who(p), i < 2 ? 'במשחק הראשון' : 'אחרי זה')));
  $('lobbyMsg').textContent = net.host ? (roster.length < 2 ? (window.claude ? 'מזמינים חבר לעמוד לפי המייל שלו (לא בקישור ציבורי), והוא נכנס עם הקוד.' : 'שולחים את ההזמנה, חוזרים לכאן ומשאירים את המסך הזה פתוח עד שהחבר נכנס.') : room.duo && roster.length < 4 ? 'אפשר לחכות לעוד חברים, או להתחיל והמחשב ישלים את החסרים.' : 'כולם כאן? אפשר להתחיל.') : 'מחכים שהמשחק יתחיל אצל מי שפתח את החדר.';
  if (S.mode === 'menu') { show('sLobby'); wake(); }
}
for (const b of $('kinds').children) b.onclick = () => { room.duo = b.dataset.duo === '1'; hostSync(); };
$('mix').onclick = () => { room.how = (room.how + 1) % ways(roster.length); hostSync(); };
function hostSync() { if (!net?.host) return; net.send({ t: 'room', list: roster.map(p => [p.id, p.name, p.cue, p.face]), host: me, live: room.live, duo: room.duo, how: room.how, seats: room.seats, n: S.n, st: room.live ? { b: S.phase === 'run' ? S.saved : table.save(), g: S.game } : null }); lobby(); }
function nextMatch() {
  if (open && net?.host && roster.length < 2) return theyLeft();
  if (!net?.host || roster.length < 2) { if (net && roster.length < 2) { toast('מחכים לעוד שחקן'); backToLobby(); hostSync(); } return; }
  const won = S.game?.winner != null && room.seats.length > 0, l = lineup(order.filter(id => roster.some(p => p.id === id)), { duo: room.duo, how: room.how, last: won ? { seats: room.seats, winner: S.game.winner } : null });
  order = l.queue; S.level = 'medium'; const m = { t: 'start', seed: newSeed(), seats: l.seats, br: won ? 0 : newSeed() % 2 }; net.send(m); begin(m);
}
function setSeats(ids) { room.seats = ids; S.seats = seatList(ids); }
function begin(m) { room.live = true; room.seats = m.seats; absent = {}; startMatch('net', seatList(m.seats), m.seed, m.br); if (!m.seats.includes(me)) toast('צופים במשחק, התור שלך אחריו', false, 3000); }
// The computers of a room play on the phone of whoever opened it.
const cpuName = (id, ids) => ids.filter(isCpu).length === 1 ? 'המחשב' : 'מחשב ' + id.slice(3);
const seatList = ids => ids.map(id => ({ id, kind: id === me ? 'me' : isCpu(id) && net?.host ? 'ai' : 'net', cue: roster.find(p => p.id === id)?.cue || 'house', face: roster.find(p => p.id === id)?.face || 'b8', name: isCpu(id) ? cpuName(id, ids) : roster.find(p => p.id === id)?.name || 'שחקן' }));
const plays = (from, id) => !!id && (from === id || (isCpu(id) && from === room.host));
function backToLobby() { Object.assign(S, { mode: 'menu', phase: 'menu', game: null }); room.live = false; view.mode = 'menu'; view.setGuide(null); view.setCue(null); hud(); lobby(); show('sLobby'); }
function checkSeats() {
  if (!net?.host || !room.live) return;
  room.seats.forEach((id, i) => {
    if (isCpu(id)) return; const here = roster.some(p => p.id === id); if (here) { if (absent[id]) { clearTimeout(absent[id]); absent[id] = 0; } return; } if (absent[id]) return;
    toast(`החיבור עם ${S.seats[i].name} נקטע, מחכים קצת`, true, 5000); if (S.deadline) S.deadline += 20000;
    absent[id] = setTimeout(() => { if (net && room.live && !roster.some(p => p.id === id)) { if (room.seats.length === 4) sub(i); else { net.send({ t: 'forfeit', seat: i }); forfeit(i); } } }, S.patience);
  });
}
// Two against two goes on without a player who is gone: a computer takes the place.
function sub(i) {
  const ids = [...room.seats], gone = S.seats[i].name; ids[i] = 'cpu' + [1, 2, 3, 4].find(k => !ids.includes('cpu' + k)); setSeats(ids); net.send({ t: 'sub', seats: ids, name: gone }); subbed(gone);
}
function subbed(name) { toast(`המחשב ממשיך במקום ${name}`, false, 3000); hud(); if (S.phase === 'aim' && shooter().kind === 'ai' && !S.thinking) beginTurn(); }
function forfeit(i) { S.game = { ...S.game, winner: 1 - i }; S.forfeit = true; over(); }

const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi, dirOk = m => num(m.dx, -1.01, 1.01) && num(m.dy, -1.01, 1.01) && Math.abs(Math.hypot(m.dx, m.dy) - 1) < 0.01;
const stOk = st => Array.isArray(st) && st.length === 16 && st.every(p => p === 0 || (Array.isArray(p) && num(p[0], -1.1, 1.1) && num(p[1], -0.7, 0.7)));
const gOk = g => g && (g.turn === 0 || g.turn === 1) && Array.isArray(g.groups) && g.groups.length === 2 && g.groups.every(x => x === null || x === 'solid' || x === 'stripe') && [null, 0, 1].includes(g.winner) && [null, 'any', 'kitchen'].includes(g.hand) && [undefined, 1, 2].includes(g.size) && (g.who === undefined || (Array.isArray(g.who) && g.who.length === 2 && g.who.every(w => w === 0 || (w === 1 && g.size === 2))));
const seatsOk = l => Array.isArray(l) && (l.length === 2 || l.length === 4) && l.every(id => typeof id === 'string');

function receive(m, from) {
  if (!m || typeof m !== 'object' || !net) return; if (from === 'host') from = room.host || from;
  const turnId = S.mode === 'net' && S.game ? room.seats[seatAt(S.game)] : null, isHost = from === room.host || from === 'host';
  switch (m.t) {
    case 'name': { if (!net.host) return; const p = roster.find(p => p.id === from); if (p) { p.name = open ? nick(p.id) : String(m.name || 'שחקן').slice(0, 14); p.cue = cueOf(m.cue); p.face = idOf(FACES, m.face); const i = room.seats.indexOf(from); if (i >= 0 && S.seats[i]) Object.assign(S.seats[i], { name: p.name, cue: p.cue, face: p.face }); hostSync(); hud(); } break; }
    case 'room': {
      if (net.host || !Array.isArray(m.list)) return; room.host = m.host; roster = m.list.slice(0, 32).map(([id, name, cue, sign]) => ({ id: String(id), name: open ? nick(id) : String(name || '').slice(0, 14), cue: cueOf(cue), face: idOf(FACES, sign) })); room.duo = !!m.duo; room.how = Number.isInteger(m.how) && m.how >= 0 ? m.how : 0;
      if (m.live && seatsOk(m.seats) && m.st && gOk(m.st.g) && stOk(m.st.b) && (S.mode !== 'net' || !room.live || (m.n > S.n && S.phase !== 'run'))) {   // arriving, or back after a break
        room.live = true; room.seats = m.seats; Object.assign(S, { mode: 'net', seats: seatList(m.seats), game: m.st.g, n: m.n, inbox: [], late: null }); table.load(m.st.b); view.setBalls(table.balls); show(null); beginTurn(); wake();
      } else if (!m.live && S.mode === 'net' && S.phase !== 'over') backToLobby(); else { if (m.live && S.mode === 'net' && seatsOk(m.seats) && m.seats.length === S.seats.length && m.seats.join() !== room.seats.join()) { setSeats(m.seats); hud(); } lobby(); }
      break;
    }
    case 'start': if (isHost && seatsOk(m.seats) && Number.isInteger(m.seed)) begin(m); break;
    case 'aim': if (plays(from, turnId) && S.phase === 'aim' && dirOk(m) && num(m.p, 0, 1) && num(m.s, -.5, .5) && num(m.v, -.5, .5) && num(m.x, -HL, HL) && num(m.y, -HW, HW)) S.target = { ...m, hand: !!S.game.hand }; break;
    case 'shot': if (S.mode === 'net' && dirOk(m) && num(m.power, 0, 1) && num(m.side, -.5, .5) && num(m.vert, -.5, .5) && num(m.x, -HL, HL) && num(m.y, -HW, HW) && stOk(m.st) && gOk(m.g) && plays(from, room.seats[seatAt(m.g)]) && m.n >= S.n) { if (S.phase === 'aim') receiveShot(m); else if (S.phase === 'run') S.inbox.push(m); } break;
    case 'end': if (S.mode === 'net' && stOk(m.st) && gOk(m.g) && (room.seats.includes(from) || isHost)) { if (S.phase === 'run') { if (m.n === S.n + 1) S.late = m; } else if (m.n > S.n && S.phase === 'aim') { S.n = m.n; S.game = m.g; table.load(m.st); view.setBalls(table.balls); if (m.g.winner !== null) over(); else beginTurn(); } } break;
    case 'pass': if (S.phase === 'aim' && m.n === S.n && (from === turnId || isHost)) pass(); break;
    case 'sub': if (isHost && S.mode === 'net' && seatsOk(m.seats) && m.seats.length === S.seats.length) { setSeats(m.seats); subbed(String(m.name || '').slice(0, 14)); } break;
    case 'lobby': if (isHost && S.mode === 'net') backToLobby(); break;
    case 'forfeit': if (isHost && S.mode === 'net' && (m.seat === 0 || m.seat === 1) && S.seats.length === 2 && S.phase !== 'over') forfeit(m.seat); break;
    case 'again': if (net.host && !room.live && S.phase === 'over') nextMatch(); break;
    case 'say': say(from, m.k); break;
  }
}
function receiveShot(m) { S.n = m.n; S.game = m.g; table.load(m.st); view.setBalls(table.balls); S.target = null; hud(); tidy(); shoot(m); }
function sendAim(force) { const now = performance.now(); if (!net || (!force && now - aimSent < (net.relayed ? 170 : 80))) { clearTimeout(S.aimTimer); S.aimTimer = setTimeout(() => S.phase === 'aim' && S.game && shooter()?.kind !== 'net' && sendAim(true), net?.relayed ? 180 : 90); return; } aimSent = now; const a = S.aim, c = table.balls[0]; net.send({ t: 'aim', dx: a.dx, dy: a.dy, p: a.power, s: a.side, v: a.vert, x: c.x, y: c.y }); }
function say(from, k) { const i = room.seats.indexOf(from), text = SAYS[k]; if (!text) return; if (i < 0) { toast(`${roster.find(p => p.id === from)?.name || ''}: ${text}`); return; } const q = $('p' + i % 2).querySelector('.say'); q.textContent = duo() ? `${S.seats[i].name}: ${text}` : text; q.hidden = false; clearTimeout(q.t); q.t = setTimeout(() => q.hidden = true, 2600); }

$('mk').onclick = () => host(); $('joinForm').onsubmit = e => { e.preventDefault(); join($('code').value); }; $('startBtn').onclick = nextMatch; $('leaveLobby').onclick = toMenu;
const invite = () => ({ url: (/(^|\.)(github\.io|githack\.com)$/.test(location.hostname) ? window.playLink : location.href.split('#')[0]) + '#' + net.code, text: `בוא/י לשחק איתי ביליארד. הקוד: ${net.code}` });
const copy = async () => { const v = invite(); try { await navigator.clipboard.writeText(`${v.text}\n${v.url}`); toastLobby('ההזמנה הועתקה.'); } catch { toastLobby(v.url); } };
const toastLobby = t => $('lobbyMsg').textContent = t;
$('copyBtn').onclick = copy; $('shareBtn').onclick = async () => { const v = invite(); if (navigator.share) { try { await navigator.share({ title: 'ביליארד', ...v }); } catch { /* closed */ } } else copy(); };
$('bSay').onclick = () => { $('says').hidden = !$('says').hidden; }; $('says').addEventListener('pointerdown', e => { if (e.target === $('says')) $('says').hidden = true; });
$('says').firstElementChild.append(...SAYS.map((t, k) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { $('says').hidden = true; net?.send({ t: 'say', k }); say(me, k); }; return b; }));

// ---- start-up ---------------------------------------------------------------------------------------

let lock, hidAt = 0; async function wake() { if (window.claude) return; try { lock ||= await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => lock = null); } catch { /* not allowed */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') { hidAt = Date.now(); voice.stop(); return; } prev = performance.now(); view.dirty = view.shadowDirty = true; save.me = save.read(); if (S.deadline) S.deadline = Math.max(S.deadline, prev + 15000); if (S.mode !== 'menu' || net) wake(); net?.wake?.(Date.now() - hidAt); hall?.wake(); });
addEventListener('pagehide', e => { if (!e.persisted) net?.close(true); }); addEventListener('resize', () => { view.resize(); tray.dirty = true; if (S.mode !== 'menu') stick(); }); addEventListener('contextmenu', e => e.preventDefault());
for (const k of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(k, () => { snd.unlock(); voice.unlock(); ads.start(); }, { passive: true, capture: true }); // phones only start sound from a finished touch
S.saved = null; // the host hands newcomers the table as it was before the running shot
{ const strike = table.strike.bind(table); table.strike = (...a) => { S.saved = table.save(); strike(...a); }; }

// A new version of the page reloads it for whoever is playing: carry the game over.
const hot = window.claude?.hot; if (window.claude) RoomNet.available();   // asks early: the answer can take a while

hot?.snapshot?.(() => ({ name: $('name').value, code: net && !net.host ? net.code : $('code').value, friends: !!net,
  live: (S.mode === 'ai' || S.mode === 'local') && S.phase !== 'over' ? { mode: S.mode, level: S.level, stage: S.stage, first: S.first, n: S.n, g: S.game, st: S.phase === 'run' ? S.saved : table.save() } : null }));
function resume(d) {
  if (d?.name) $('name').value = String(d.name).slice(0, 14); if (d?.code) $('code').value = cleanCode(String(d.code)); const l = d?.live;
  if (l && gOk(l.g) && stOk(l.st) && (l.mode === 'ai' || l.mode === 'local')) { const stage = Number.isInteger(l.stage) && STAGES[l.stage] ? l.stage : null; Object.assign(S, { mode: l.mode, stage, level: stage !== null ? STAGES[stage] : ['easy', 'medium', 'hard', 'max'].includes(l.level) ? l.level : 'medium', track: { pots: 0, shots: 0, fouls: 0, run: 0, t0: performance.now() }, first: l.first }); Object.assign(S, { seats: seatsFor(l.mode, l.g.size === 2), game: l.g, n: l.n, inbox: [], late: null }); look(); table.load(l.st); view.setBalls(table.balls); show(null); beginTurn(); }
  else if (d?.friends) { $('web').hidden = true; $('roomForm').hidden = false; $('netMsg').textContent = 'המשחק עודכן. אפשר להיכנס שוב עם הקוד.'; show('sFriends'); }
}

(async () => {
  try {
    await Promise.all([document.fonts.load('700 40px Rubik', '123'), view.load(p => $('barFill').style.width = p * 100 + '%')]);
    await Promise.race([window.newest, new Promise(ok => setTimeout(ok, 2500))]); window.started = true; try { sessionStorage.removeItem('pool-tries'); } catch { /* private mode */ }       // on the public link: a newer version replaces this page before anyone plays
    S.stage = null; look(); settings(); rack(table, 7); view.scrambleBalls(7); view.setBalls(table.balls); view.snap = true; document.body.classList.remove('loading'); show('sHome');
    const code = cleanCode(location.hash.slice(1)); const old = tab.get('pool-room');
    if (code.length === 5 && old?.code === code) { $('name').value = store.get('pool-name') || ''; show('sFriends'); host(old); }   // the phone reloaded the page while it was away
    else if (code.length === 5) { $('code').value = code; $('name').value = store.get('pool-name') || ''; $('sFriends').classList.add('invited'); $('netMsg').textContent = 'קיבלת הזמנה. כותבים שם ולוחצים על כניסה.'; show('sFriends'); }
    if (hot) resume(await Promise.race([new Promise(ok => hot.ready ? hot.ready(ok) : ok(hot.data)), new Promise(ok => setTimeout(ok, 2000))]));
    prev = performance.now(); requestAnimationFrame(loop);
  } catch (e) { console.error(e); $('loadText').textContent = 'הטעינה נכשלה. כדאי לרענן את העמוד, או לנסות בדפדפן אחר.'; }
})();
window.__pool = { S, table, view, tray, voice, over, save, ui, ads, solo, P, get net() { return net; }, get hall() { return hall; }, get open() { return open; }, get room() { return room; }, startMatch, fire, turnAim };  // for the tests
