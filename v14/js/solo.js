// Playing alone at the table: free practice, the practice shots, and the short lesson for new players.
import { trace, nearestPlace, MOUTHS, R, HL, HW } from './physics.js';
import { DRILLS, judgeDrill, drillStars } from './drills.js';
import * as P from './progress.js';
import { h, coins, icon } from './ui.js';

const $ = id => document.getElementById(id);
const lay = (table, cue, balls) => { for (const b of table.balls) b.on = false; const s = table.save(); s[0] = [...cue]; for (const [id, x, y] of balls) s[id] = [x, y]; table.load(s); };

const LESSON = [
  { text: 'גוררים על השולחן ימינה ושמאלה. מביאים את העיגול אל הכדור הצהוב.', done: (g, aim) => trace(g.table, aim.dx, aim.dy).ball?.id === 1 },
  { text: 'הסרגל שלמטה מסובב לאט. מכוונים עד שהקו הקצר של הצהוב מצביע אל הכיס.', done: (g, aim) => { const t = trace(g.table, aim.dx, aim.dy), b = g.table.balls[1]; if (t.ball !== b) return false; const m = MOUTHS[2], d = Math.hypot(m.x - b.x, m.y - b.y); return t.nx * (m.x - b.x) / d + t.ny * (m.y - b.y) / d > 0.9988; } },
  { text: 'עכשיו מושכים למטה את המקל שבצד, עד בערך חצי, ומשחררים.', shot: true },
  { text: 'יפה! נגיעה בכדור הלבן שבפינה בוחרת איפה המקל פוגע: נמוך מושך את הלבן אחורה, גבוה מקדם אותו.', done: g => g.spun },
  { text: 'הכפתור עם הטלפון מראה את השולחן מלמעלה. לוחצים עליו.', done: g => g.turned },
];

export class Solo {
  // g: what main.js lends: S, table, view, save, ads, show, toast, hint, start(), begin().
  constructor(g) {
    Object.assign(this, g); $('undo').onclick = () => this.undo(); $('rerack').onclick = () => this.rack(); $('coachSkip').onclick = () => this.leave();
    $('drillAgain').onclick = () => this.drill(this.i); $('drillList').onclick = () => this.leave(); $('drillNext').onclick = () => this.ads.between('next-drill').then(() => this.i + 1 < DRILLS.length ? this.drill(this.i + 1) : this.leave());
  }
  get on() { return this.S.mode === 'solo'; }

  open(kind, i = 0) { this.kind = kind; this.i = i; this.used = 0; this.extra = 0; this.before = null; this.step = 0; this.spun = this.turned = false; this.view.setZone(null); this.start(kind === 'practice' ? 'any' : null); }
  practice() { this.open('practice'); this.rack(); }
  rack() { this.start('any'); this.before = null; this.rackUp(); this.begin(); }
  drill(i) { this.open('drill', i); this.reset(); this.toast(DRILLS[i].name, false, 1800); }
  reset() { const d = DRILLS[this.i]; lay(this.table, d.cue, d.balls); this.view.setBalls(this.table.balls); this.view.setZone(d.goal === 'zone' ? d.zone : null); this.begin(); this.hint(d.text); }
  lesson() { this.open('lesson'); this.setLesson(); this.coach(); }
  setLesson() { const m = MOUTHS[2], a = 0.12, ux = m.nx * Math.cos(a) - m.ny * Math.sin(a), uy = m.nx * Math.sin(a) + m.ny * Math.cos(a), b = [m.x + ux * 0.34, m.y + uy * 0.34]; lay(this.table, [b[0] - 0.42, b[1] - 0.10], [[1, ...b]]); this.view.setBalls(this.table.balls); this.begin(); }
  leave() { this.view.setZone(null); $('coach').hidden = true; this.close(this.kind === 'lesson' ? 'sHome' : 'sPractice'); }
  undo() { if (this.S.phase !== 'aim' || !this.before) return; this.table.load(this.before); this.before = null; this.view.scrambleBalls(3); this.view.setBalls(this.table.balls); this.begin(); }

  // Which balls belong to this table, so that the tube at the side shows only them.
  holds(id) { return this.kind === 'practice' || (this.kind === 'drill' && DRILLS[this.i].balls.some(b => b[0] === id)); }

  // Two lines for the plates on top.
  plates() {
    if (this.kind === 'practice') return [['אימון חופשי', 'אפשר להזיז את הלבן'], ['על השולחן', `${this.table.balls.filter(b => b.id && b.on).length} כדורים`]];
    if (this.kind === 'lesson') return [['הדרכה', ''], ['', '']]; const d = DRILLS[this.i]; return [[d.name, `תרגיל ${this.i + 1}`], [`מכה ${Math.min(this.used + 1, d.shots + this.extra)} מתוך ${d.shots + this.extra}`, `3 כוכבים: עד ${d.stars[0]}`]];
  }

  // The balls came to rest.
  after() {
    const t = this.table, white = t.balls[0], hand = () => { const [x, y] = nearestPlace(t, -HL / 2, 0, false); const s = t.save(); s[0] = [x, y]; t.load(s); };
    if (this.kind === 'practice') { if (!white.on) hand(); if (!t.balls.some(b => b.id && b.on)) { this.toast('שולחן נקי!', false, 1800); this.voice.say('clear'); this.snd.ding(true); this.view.burst('win', 0, 0); return this.rack(); } this.view.setBalls(t.balls); return this.begin(); }
    if (this.kind === 'lesson') { if (this.step === 2) { if (!t.balls[1].on && white.on) { this.step = 3; this.snd.ding(true); this.setLesson(); this.coach(); return; } this.toast('כמעט. עוד פעם', false, 1500); this.step = 0; this.setLesson(); this.coach(); return; } if (!white.on) hand(); if (!t.balls[1].on) return this.setLesson(); return this.begin(); }
    const d = DRILLS[this.i], v = judgeDrill(d, t.events, t.balls); this.used++;
    if (v === 'done') { const n = drillStars(d, this.used), was = this.save.me.drills[d.id] || 0, news = this.save.change(me => P.drillDone(me, d.id, n)); this.snd.ding(true); this.voice.say(n === 3 ? 'perfect' : 'done'); this.view.burst('win', 0, 0); return this.result(n, was, news); }
    if (this.used >= d.shots + this.extra) return this.result(0, 0, []);
    if (v === 'again') { this.toast(!white.on ? 'הלבן נכנס. מההתחלה' : d.goal === 'zone' && !t.balls[d.balls[0][0]].on ? 'נכנס, אבל הלבן לא בעיגול' : d.goal === 'bank' && !t.balls[d.balls[0][0]].on ? 'נכנס, אבל בלי הדופן' : 'עוד ניסיון', true, 1700); return this.reset(); }
    this.begin();
  }

  result(n, was, news) {
    const d = DRILLS[this.i], c = news.filter(x => x.k === 'coins' && x.why === d.name).reduce((a, x) => a + x.n, 0); this.S.phase = 'over'; this.view.setGuide(null); this.view.setCue(null); this.hint(''); this.ads.matchDone();
    $('drillT').textContent = n ? ['', 'עבר', 'יפה!', 'מושלם!'][n] : 'נגמרו המכות'; const s = h('span.stars.large'); for (let i = 0; i < 3; i++) s.append(h(i < n ? 'i.on' : 'i')); $('drillS').replaceChildren(s); $('drillP').replaceChildren(n ? c ? h('span', 'פרס ', coins(c, true)) : `${this.used} מכות. לשיפור התוצאה צריך עד ${d.stars[Math.max(0, 2 - n)] ?? d.stars[0]}.` : d.text);
    $('drillNext').hidden = !n; $('drillNext').textContent = this.i + 1 < DRILLS.length ? 'לתרגיל הבא' : 'לכל התרגילים'; $('drillAgain').className = n ? 'second' : 'big'; $('drillAd').replaceChildren(); this.ui.tell(news.filter(x => !['coins', 'xp'].includes(x.k)));
    setTimeout(() => { if (this.S.phase !== 'over' || !this.on) return; $('hud').hidden = true; this.show('sDrill'); if (!n && d.goal === 'all' && !this.extra) this.ui.askAd(); }, n ? 900 : 500);
  }
  // One more shot at the same table for watching an advertisement: only where there is one, and once in a try.
  adReady(watch) { $('drillAd').replaceChildren(...(watch ? [this.ui.adButton('עוד מכה מכאן', () => ['shot', {}])] : [])); }
  extraShot() { this.extra++; this.S.phase = 'aim'; this.show(null); $('hud').hidden = false; if (!this.table.balls[0].on) this.reset(); else this.begin(); }

  // ---- the lesson -------------------------------------------------------------------

  coach() { const s = LESSON[this.step]; $('coach').hidden = this.kind !== 'lesson' || !this.on; if (!s) return; $('coachN').textContent = `${this.step + 1} מתוך ${LESSON.length}`; $('coachT').textContent = s.text; }
  // Every frame while aiming.
  watch(aim) {
    if (this.kind !== 'lesson' || this.S.phase !== 'aim') return; const s = LESSON[this.step]; if (!s || s.shot || !s.done(this, aim)) { this.held = 0; return; }
    this.held = (this.held || 0) + 1; if (this.held < 14) return; this.held = 0; this.step++; this.snd.coin(); if (this.step < LESSON.length) return this.coach();
    const news = this.save.change(me => P.tutorialDone(me)); $('coach').hidden = true; this.close('sHome'); this.ui.gain(news); this.toast('זהו, אפשר לשחק!', false, 2600);
  }
  // Before the shot step, a shot would only confuse.
  get mayShoot() { return this.kind !== 'lesson' || this.step >= 2; }
}
