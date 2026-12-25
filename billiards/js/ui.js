// The screens around the game: home, shop, goals, profile, settings, journey, practice, and the end of a match.
// What things are worth is decided in progress.js; here it is only shown.
import { CUES, KINDS, SETS, TIERS, find } from './goods.js';
import { STAGES, STARS } from './career.js';
import { DRILLS } from './drills.js';
import * as P from './progress.js';
import { drawBall } from './tray.js';
import { PARTS, decode, encode, designPrice, hasPart, keepDesign, dice } from './design.js';

const $ = id => document.getElementById(id);
const ICONS = {
  shop: 'M5 9h14l-1 11H6zM9 9V7a3 3 0 0 1 6 0v2', goals: 'M6 21V4M6 5h11l-2.500 4 2.500 4H6', me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500', set: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.500 11h13v9h-13z', check: 'M5 12.500l4.500 4.500L19 7.500', film: 'M4 6h16v12H4zM10 9.500v5l4.500-2.500z', back: 'M9 5l7 7-7 7',
};
export const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p); return s; };
// h('div.card.on', 'text', child, ...)
export function h(what, ...kids) { const [tag, ...cls] = what.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' '); e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e; }
const button = (what, f, ...kids) => { const b = h('button.' + what, ...kids); b.onclick = f; return b; };
const num = n => Math.round(n).toLocaleString('en-US');
export const coins = (n, plus = false) => h('span.money', (plus ? '+' : '') + num(n));
const ratio = (a, b, tail = '') => { const s = h('small', h('bdo', `${num(a)} / ${num(b)}`), tail); s.firstChild.dir = 'ltr'; return s; };
const bar = (at, of) => { const b = h('div.meter', h('i')); b.firstChild.style.width = Math.max(0, Math.min(100, at / of * 100)) + '%'; return b; };
const stars = n => { const s = h('span.stars'); for (let i = 0; i < 3; i++) s.append(h(i < n ? 'i.on' : 'i')); s.setAttribute('aria-label', `${n} מתוך 3 כוכבים`); return s; };
const srgb = c => 'rgb(' + c.map(v => Math.round(255 * Math.min(1, (v * 2.1) ** (1 / 2.2)))).join() + ')';
export function face(id, size = 40) { const f = find('face', id), c = h('canvas.face'); c.style.width = c.style.height = size + 'px'; drawBall(c, Math.round(size * Math.min(3, window.devicePixelRatio || 1)), f.ball, f.ink || find('balls', 'classic').ink[f.ball > 8 ? f.ball - 8 : f.ball]); return c; }

const TABS = [['cue', 'מקלות'], ['cloth', 'בד'], ['table', 'שולחן'], ['balls', 'כדורים'], ['fx', 'אפקטים'], ['set', 'ערכות'], ['face', 'סמל אישי']];
const STAT = ['עוצמה', 'קו כיוון', 'סיבוב'];
const FULL = ['sHome', 'sShop', 'sGoals', 'sMe', 'sSet', 'sCareer', 'sPractice', 'sDesign'];            // the screens with the purse on top

export class UI {
  // on: what a tap starts: career(i), drill(i), practice(), tutorial(), look() - put the player's own things on the table.
  constructor({ save, view, ads, snd, on }) { Object.assign(this, { save, view, ads, snd, on, tab: 'cue', pick: {}, news: [], stage: null }); this.wire(); }
  get me() { return this.save.me; }

  wire() {
    const go = (id, to) => { $(id).onclick = () => { this.snd.tap(); this.on.show(to); }; };
    go('goShop', 'sShop'); go('goGoals', 'sGoals'); go('goMe', 'sMe'); go('chip', 'sMe'); go('goSet', 'sSet'); go('goCareer', 'sCareer'); go('goPractice', 'sPractice'); $('purse').onclick = () => { this.tab = 'cue'; this.on.show('sShop'); };
    for (const [id, name] of [['goShop', 'shop'], ['goGoals', 'goals'], ['goMe', 'me'], ['goSet', 'set']]) $(id).prepend(icon(name));
    $('giftBtn').onclick = () => this.gain(this.save.change(me => P.takeGift(me))); $('goTutorial').onclick = () => this.on.tutorial();
    $('freePlay').onclick = () => this.on.practice(); $('again2').onclick = () => this.on.tutorial(); $('careerGo').onclick = () => this.on.career(this.stage);
    $('myName').onchange = () => this.on.name($('myName').value.trim());
    const set = (id, key, read) => { $(id).oninput = () => { this.save.change(me => { me.set[key] = read($(id)); }); this.on.settings(); }; };
    set('setVol', 'volume', e => +e.value / 100); set('setSens', 'sens', e => +e.value / 100); for (const k of ['buzz', 'lefty', 'lines', 'voice']) set('set-' + k, k, e => e.checked);
    $('set-voice').addEventListener('change', () => { if ($('set-voice').checked) this.on.sample(); });
    $('dBack').onclick = () => { this.snd.tap(); this.on.show('sShop'); }; $('dDice').onclick = () => { this.snd.tap(); this.draft = decode(dice(this.me)); this.sDesign(); };
    $('dSave').onclick = () => { const news = this.save.change(me => keepDesign(me, encode(this.draft))); if (!news.length) return; this.thumbs?.delete('cuemine'); this.pick.cue = 'mine'; this.tab = 'cue'; this.on.show('sShop'); this.gain(news); };
    for (const b of $('setQuality').children) b.onclick = () => { this.save.change(me => { me.set.quality = b.dataset.q; }); this.on.settings(); this.enter('sSet'); };
    $('wipe').onclick = () => { if (!this.sure) { this.sure = true; $('wipe').textContent = 'לחיצה נוספת מוחקת הכול'; setTimeout(() => { this.sure = false; $('wipe').textContent = 'מחיקת כל ההתקדמות'; }, 4000); return; } this.sure = false; this.save.reset(); this.on.look(); this.on.settings(); this.on.show('sHome'); };
  }

  // A screen opens. null: none, the game is on.
  enter(id) {
    const was = this.at; this.at = id; $('topbar').hidden = !FULL.includes(id); this.view.lift = 0; if (was !== id && ['sShop', 'sCareer', 'sDesign'].includes(was)) { this.view.show(null); this.on.look(); }
    if (!id) { this.drop(); return; } if ($('topbar').hidden === false) this.purse(); const f = this[id]; if (was !== id) { this.drop(); this.watch = null; } if (f) f.call(this); this.view.dirty = true;
  }
  purse() {
    const l = P.levelOf(this.me.xp); $('chip').replaceChildren(face(this.me.use.face, 38), h('span', h('b', this.on.name() || 'שחקן'), h('small', 'רמה ' + l.level), bar(l.at, l.of))); $('purse').replaceChildren(coins(this.me.coins));
  }

  sHome() {
    const me = this.me, g = P.gift(me), n = me.stars.findIndex(s => !s), ready = P.goals(me).some(x => x.done && !x.got);
    $('giftBtn').hidden = !g.ready; $('giftBtn').replaceChildren(h('span', 'המתנה היומית'), coins(g.coins, true)); $('goTutorial').hidden = me.tutorial;
    $('goCareer').replaceChildren(h('b', 'המסע'), h('small', n < 0 ? 'הושלם' : `שלב ${n + 1} מתוך ${STAGES.length}`)); $('goPractice').replaceChildren(h('b', 'אימון'), h('small', `${Object.keys(me.drills).length} מתוך ${DRILLS.length} תרגילים`));
    $('goGoals').classList.toggle('dot', ready); $('goShop').classList.toggle('dot', CUES.some(c => c.price && !P.owns(me, 'cue', c.id) && P.met(me, c.need) && me.coins >= c.price)); this.ads.menu($('adHome'));
  }

  // ---- shop -------------------------------------------------------------------------

  sShop() {
    const me = this.me, tab = this.tab; this.view.slideTo = undefined; this.view.lift = this.wide() ? 0.42 : 0.54; $('tabs').replaceChildren(...TABS.map(([k, name]) => { const b = button(k === tab ? 'tab.on' : 'tab', () => { this.tab = k; this.sShop(); $('goods').scrollLeft = 0; }, name); b.setAttribute('aria-pressed', k === tab); return b; }));
    const list = tab === 'set' ? SETS : KINDS[tab], using = tab === 'set' ? null : me.use[tab], id = this.pick[tab] ||= using || list[0].id;
    $('goods').replaceChildren(...list.map(x => { const own = tab === 'set' ? P.setPrice(me, x) === 0 : P.owns(me, tab, x.id), open = P.met(me, x.need), b = button('good' + (x.id === id ? '.on' : '') + (own ? '' : open ? '' : '.shut'), () => { this.pick[tab] = x.id; this.snd.tap(); this.sShop(); }, this.thumb(tab, x), h('span', x.name), h('small', x.id === using ? 'בשימוש' : own ? 'שלך' : !open && x.need ? P.needText(x.need) : coins(tab === 'set' ? P.setPrice(me, x) : x.price))); b.dataset.id = x.id; return b; }));
    $('goods').querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); this.detail(); if (!this.watch) this.askAd();
  }
  thumb(kind, x) {
    const key = kind + x.id; this.thumbs ||= new Map(); if (this.thumbs.has(key)) return this.thumbs.get(key);
    const c = document.createElement('canvas'), W = c.width = 168, H = c.height = 132, g = c.getContext('2d'), felt = v => { const r = g.createRadialGradient(W * 0.5, H * 0.25, 10, W * 0.5, H * 0.4, W * 0.8), s = srgb(v); r.addColorStop(0, s); r.addColorStop(1, '#0b0705'); g.fillStyle = s; g.fillRect(0, 0, W, H); g.globalAlpha = 0.55; g.fillStyle = r; g.fillRect(0, 0, W, H); g.globalAlpha = 1; };
    const ball = (n, color, px, x0, y0) => { const t = document.createElement('canvas'); drawBall(t, px, n, color, 0.12, (n % 5 - 2) * 0.12); g.drawImage(t, x0 - px / 2, y0 - px / 2); };
    if (kind === 'cue') this.later(() => this.view.picture(c, this.cueId(x.id)));
    else if (kind === 'cloth') felt(x.c);
    else if (kind === 'table') { felt(KINDS.cloth[0].c); const wood = x.wood.map((v, i) => v * [0.17, 0.052, 0.022][i]); g.fillStyle = srgb(wood); g.fillRect(0, 0, W, 34); g.fillRect(0, 0, 34, H); const m = g.createLinearGradient(0, 0, 70, 70); m.addColorStop(0, srgb(x.metal.map(v => v * 0.25))); m.addColorStop(0.5, srgb(x.metal.map(v => v * 0.9 + 0.1))); m.addColorStop(1, srgb(x.metal.map(v => v * 0.3))); g.fillStyle = m; g.beginPath(); g.moveTo(0, 0); g.lineTo(78, 0); g.lineTo(78, 34); g.arc(34, 34, 40, 0, Math.PI / 2); g.lineTo(0, 78); g.closePath(); g.fill(); g.fillStyle = '#050403'; g.beginPath(); g.arc(38, 38, 25, 0, 7); g.fill(); }
    else if (kind === 'balls') { felt(KINDS.cloth[0].c); [[3, 44, 84], [10, 84, 44], [8, 124, 84], [1, 84, 98]].forEach(([n, a, b]) => ball(n, x.ink[n > 8 ? n - 8 : n], 46, a, b)); }
    else if (kind === 'face') ball(x.ball, x.ink || KINDS.balls[0].ink[x.ball > 8 ? x.ball - 8 : x.ball], 100, W / 2, H / 2);
    else if (kind === 'set') { felt(find('cloth', x.cloth).c); const t = find('table', x.table), b = find('balls', x.balls); g.fillStyle = srgb(t.wood.map((v, i) => v * [0.17, 0.052, 0.022][i])); g.fillRect(0, H - 30, W, 30); [[1, 50], [8, 84], [14, 118]].forEach(([n, a]) => ball(n, b.ink[n > 8 ? n - 8 : n], 40, a, 62)); }
    else { felt(KINDS.cloth[0].c); g.fillStyle = '#050403'; g.beginPath(); g.ellipse(W / 2, H * 0.80, 40, 13, 0, 0, 7); g.fill(); let a = 11; const r = () => (a = a * 48271 % 2147483647) / 2147483647, C = { dust: '#d9ccb0', sparks: '#ffb14a', smoke: '#7f9fe0', stars: '#ffdf87', gold: '#f2b53c' }[x.id];
      g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 46; i++) { const u = (r() - 0.5) * 2, v = r(), px = W / 2 + u * (18 + 46 * v), py = H * 0.78 - v * 84; g.globalAlpha = 1 - v * 0.7; g.fillStyle = C; if (x.id === 'stars') { const s = 3 + r() * 6; g.beginPath(); for (let k = 0; k < 8; k++) { const d = k % 2 ? s * 0.3 : s, q = k * Math.PI / 4; g.lineTo(px + Math.cos(q) * d, py + Math.sin(q) * d); } g.fill(); } else { const s = x.id === 'smoke' ? 13 : x.id === 'dust' ? 7 : 1.6 + r() * 2; g.globalAlpha *= x.id === 'smoke' || x.id === 'dust' ? 0.16 : 1; g.beginPath(); g.arc(px, py, s, 0, 7); g.fill(); } } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    this.thumbs.set(key, c); return c;
  }
  // Work that may wait a moment, one piece at a time, so that the screen opens at once.
  later(f, first = false) { this.jobs ||= []; if (first) this.jobs.unshift(f); else this.jobs.push(f); if (this.jobs.length === 1) { const go = () => { const t = performance.now(); do { this.jobs[0](); this.jobs.shift(); } while (this.jobs.length && performance.now() - t < 10); if (this.jobs.length) setTimeout(go, 0); }; setTimeout(go, 0); } }

  cueId(id) { return id === 'mine' ? this.me.mine : id; }

  detail() {
    const me = this.me, kind = this.tab, box = $('detail'), act = $('act'), id = this.pick[kind]; box.replaceChildren(); act.replaceChildren();
    if (kind === 'set') {
      const x = SETS.find(s => s.id === id), price = P.setPrice(me, x), miss = P.parts(x).map(([k, i]) => find(k, i)).find(g => g.need && !P.met(me, g.need) && !me.own.cloth.concat(me.own.table, me.own.balls).includes(g.id)); box.append(h('h3', x.name), h('p', P.parts(x).map(([k, i]) => find(k, i).name).join(', ') + '.'));
      act.append(miss ? this.locked(miss.need) : this.payButton(price, price ? null : 'להניח על השולחן', () => this.gain(this.save.change(m => price ? P.buySet(m, x) : (P.parts(x).forEach(([k, i]) => P.wear(m, k, i)), []))))); this.view.equip(Object.fromEntries(P.parts(x))); this.view.show('cloth'); return;
    }
    const x = find(kind, id), own = P.owns(me, kind, id), using = me.use[kind] === id && !(kind === 'cue' && me.trial);
    box.append(h('h3', x.name, kind === 'cue' && id !== 'mine' ? h('small.tier', TIERS[x.tier]) : null)); if (x.text) box.append(h('p', x.text));
    if (kind === 'cue') box.append(h('div.statlist', ...(id === 'mine' ? this.save.best : x.stats).map((v, i) => h('div', h('span', STAT[i]), h('span.pips', ...[0, 1, 2].map(k => h(k < v ? 'i.on' : 'i')))))), h('p.note', 'היתרונות פועלים נגד המחשב ובאימון. עם חברים כל המקלות שווים.'));
    if (own) act.append(using ? button('second', () => {}, 'בשימוש') : button('big', () => { this.save.change(m => P.wear(m, kind, id)); this.snd.tap(); this.on.look(); this.purse(); this.sShop(); }, 'לבחור')); else if (x.need && !P.met(me, x.need)) act.append(this.locked(x.need)); else act.append(this.payButton(x.price, null, () => this.gain(this.save.change(m => P.buy(m, kind, id)))));
    if (own && using) act.firstChild.disabled = true;
    if (id === 'mine' && kind === 'cue' && using) act.replaceChildren();
    if (id === 'mine' && kind === 'cue') act.prepend(button('big', () => { this.snd.tap(); this.draft = decode(this.me.mine); this.part = 0; this.on.show('sDesign'); }, 'לעצב את המקל')); if (id === 'mine' && kind === 'cue' && !using) act.children[1].className = 'second';
    if (kind === 'cue' && me.trial?.id === id) box.append(h('p.note', `מקל לניסיון: נשארו ${me.trial.left} משחקים.`));
    if (this.watch && P.adsLeft(me)) act.append(kind === 'cue' && !own && me.trial?.id !== id ? this.adButton(`לנסות ${P.AD.trial} משחקים`, () => ['trial', { id }]) : this.adButton('לקבל', () => ['coins', {}], P.AD.coins));
    if (kind !== 'cue' && kind !== 'face') this.view.equip({ [kind]: id }); this.view.show(kind === 'face' ? null : kind, kind === 'cue' ? this.cueId(id) : id); if (kind === 'fx') this.demo(id);
  }
  // ---- a cue of one's own --------------------------------------------------------------

  // Every part is shown on the cue at once; what costs coins is paid for only when the cue is kept.
  sDesign() {
    const me = this.me, i = this.part ||= 0, d = this.draft ||= decode(me.mine), code = encode(d); this.view.lift = this.wide() ? 0.42 : 0.44;
    $('dTabs').replaceChildren(...PARTS.map((p, k) => { const b = button(k === i ? 'tab.on' : 'tab', () => { this.part = k; this.sDesign(); $('dParts').scrollLeft = 0; }, p.name); b.setAttribute('aria-pressed', k === i); return b; }));
    $('dParts').replaceChildren(...PARTS[i].list.map(([id, name, price], n) => { const b = button('good' + (n === d[i] ? '.on' : ''), () => { this.draft = d.map((v, k) => k === i ? n : v); this.snd.tap(); this.sDesign(); }, this.swatch(i, n, d), h('span', name), price && !hasPart(me, i, n) ? h('small', coins(price)) : null); b.dataset.id = id; return b; }));
    $('dParts').querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    const price = designPrice(me, code), poor = me.coins < price, same = code === me.mine && me.use.cue === 'mine' && !me.trial; $('dSave').replaceChildren(same ? 'זה המקל שלך' : price ? 'לקנות ' : 'לשמור ולבחור', ...(price && !same ? [coins(price)] : [])); $('dSave').disabled = same || poor; $('dNote').textContent = poor ? `חסרים עוד ${num(price - me.coins)} מטבעות.` : '';
    this.view.slideTo = { wrap: 0.26, shaft: 1.02, sign: 0.86, metal: 0.86 }[PARTS[i].key]; const at = this.view.spinAt; this.view.show('cue', code); if (at && this.drawn === 'sDesign') this.view.spinAt = at; this.drawn = 'sDesign';
  }
  // The cue as it would be with this part, close up at the place where the part is.
  swatch(i, n, d) {
    const c = document.createElement('canvas'); c.width = 168; c.height = 132; if (PARTS[i].key === 'color') { const g = c.getContext('2d'); g.fillStyle = PARTS[i].list[n][0]; g.fillRect(0, 0, 168, 132); const s = g.createLinearGradient(0, 0, 168, 132); s.addColorStop(0, 'rgba(255,255,255,.28)'); s.addColorStop(0.5, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = s; g.fillRect(0, 0, 168, 132); return c; }
    const code = encode(d.map((v, k) => k === i ? n : v)), [a, b] = { base: [0.23, 0.40], pattern: [0.38, 0.78], metal: [0.15, 0.31], wrap: [0.68, 0.92], sign: [0.24, 0.41], shaft: [0.05, 0.28] }[PARTS[i].key]; this.later(() => { if (c.isConnected) this.view.picture(c, code, a, b); }, n === d[i]); return c;
  }

  demo(id) { clearInterval(this.demoing); const go = () => { if (this.at !== 'sShop' || this.tab !== 'fx') return clearInterval(this.demoing); this.view.burst(id, 0.995, -0.500, 0.01, 1 + Math.floor(Math.random() * 7)); }; setTimeout(go, 350); this.demoing = setInterval(go, 2100); }
  locked(need) { const at = P.needAt(this.me, need), of = Object.values(need)[0]; return h('div.locked', icon('lock'), h('span', 'נפתח עם ' + P.needText(need)), ratio(Math.min(at, of), of), bar(at, of)); }
  payButton(price, text, f) { if (text) return button('big', f, text); const b = button('big', f, 'לקנות ', coins(price)); if (this.me.coins < price) { b.disabled = true; return h('div', b, h('p.note', `חסרים עוד ${num(price - this.me.coins)} מטבעות.`)); } return b; }

  // ---- advertisements with a reward ---------------------------------------------------

  adButton(text, what, n = 0) { return button('second.ad', () => { this.want = what(); this.watch?.(); }, icon('film'), h('span', 'צפייה בפרסומת: ' + text + ' '), n ? coins(n, true) : null); }
  askAd() {
    if (!P.adsLeft(this.me)) return; const at = this.at;
    this.dropAd = this.ads.offer('reward', { ready: watch => { if (this.at !== at) return; this.watch = watch; this.refresh(); }, gone: () => { this.watch = null; if (this.at === at) this.refresh(true); },
      paid: receipt => { const [what, more] = this.want || []; if (!what) return; const news = this.save.change(me => P.adReward(me, receipt, what, more)); this.want = null; if (what === 'shot') { if (news.length) this.on.extraShot(); return; } if (what === 'double' && news.length) this.doubled = true; this.gain(news); } });
  }
  refresh(done = false) { if (this.at === 'sShop') { this.detail(); if (done) setTimeout(() => this.at === 'sShop' && !this.watch && this.askAd(), 1500); } if (this.at === 'sOver') this.overAd(); if (this.at === 'sDrill') this.on.drillAd(this.watch); }
  drop() { this.dropAd?.(); this.dropAd = null; this.watch = null; }

  // ---- goals and achievements ------------------------------------------------------------

  sGoals() {
    const me = this.me, g = P.gift(me), n = g.ready ? g.n : me.streak.n, week = Math.floor((Math.max(1, n) - 1) / 7) * 7; $('goalBox').replaceChildren(
      h('h3', 'מתנה יומית'), h('div.week', ...P.STREAK.map((c, i) => { const d = week + i + 1, got = d < n || (d === n && !g.ready); return h('div' + (got ? '.got' : '') + (d === n && g.ready ? '.now' : ''), h('small', 'יום ' + d), got ? icon('check') : coins(c)); })), ...(g.ready ? [button('big', () => this.gain(this.save.change(m => P.takeGift(m))), 'לקבל ', coins(g.coins, true))] : [h('p.note', 'המתנה הבאה מחכה מחר. שבוע רצוף מזכה במקל "גחלים".')]),
      h('h3', 'האתגרים של היום'), ...P.goals(me).map(x => h('div.goal' + (x.got ? '.got' : ''), h('div', h('span', x.text), ratio(x.at, x.n)), bar(x.at, x.n), x.got ? h('span.done', icon('check')) : x.done ? button('small', () => this.gain(this.save.change(m => P.takeGoal(m, x.i))), 'לקבל ', coins(x.coins)) : coins(x.coins))), h('p.note', 'שלושת האתגרים יחד: עוד 100 מטבעות.'),
      h('h3', 'הישגים ', ratio(Object.keys(me.ach).length, P.ACHIEVEMENTS.length)), ...P.ACHIEVEMENTS.map(a => { const at = Math.min(a.of, a.at(me)), got = !!me.ach[a.id]; return h('div.goal' + (got ? '.got' : ''), h('div', h('span', a.name), h('small', a.text)), bar(at, a.of), got ? h('span.done', icon('check')) : coins(a.coins)); }));
  }

  sMe() {
    const me = this.me, s = me.stats, l = P.levelOf(me.xp), pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-'; $('myName').value = this.on.name() || '';
    $('meTop').replaceChildren(face(me.use.face, 76), h('div', h('b', 'רמה ' + l.level), bar(l.at, l.of), ratio(l.at, l.of, ' לרמה הבאה'), button('small', () => { this.tab = 'face'; this.on.show('sShop'); }, 'לבחור סמל')));
    $('stats').replaceChildren(...[['משחקים', num(s.matches)], ['ניצחונות', num(s.wins)], ['אחוז ניצחונות', pct(s.wins, s.matches)], ['דיוק: מכות שהכניסו', pct(s.potShots, s.shots)], ['כדורים שנכנסו', num(s.pots)], ['הרצף הכי טוב', num(s.run)], ['דרך הדופן', num(s.banks)], ['ניצחונות בלי עבירה', num(s.cleanWins)], ['משחקים ברשת', num(s.friends)], ['כוכבים במסע', `${me.stars.reduce((a, b) => a + b, 0)} / 36`], ['מקלות באוסף', `${me.own.cue.length - 1} / ${CUES.length - 1}`], ['מטבעות שהורווחו', num(s.earned)]].map(([k, v]) => h('div', h('b', v), h('small', k))));
  }

  sSet() {
    const o = this.me.set; $('setVol').value = o.volume * 100; $('setSens').value = o.sens * 100; for (const k of ['buzz', 'lefty', 'lines', 'voice']) $('set-' + k).checked = o[k]; $('voiceNote').hidden = this.on.voice(); for (const b of $('setQuality').children) b.classList.toggle('on', b.dataset.q === o.quality);
  }

  // ---- journey and practice ----------------------------------------------------------------

  sCareer() {
    const me = this.me, next = me.stars.findIndex(s => !s), last = next < 0 ? STAGES.length - 1 : next; if (this.stage === null || this.stage > last) this.stage = last; this.view.lift = this.wide() ? 0.42 : 0.60;
    $('stages').replaceChildren(...STAGES.map((s, i) => { const b = button('stage' + (i === this.stage ? '.on' : '') + (i > last ? '.shut' : '') + (s.boss ? '.boss' : ''), () => { this.stage = i; this.snd.tap(); this.sCareer(); }, face(s.face, 44), h('small', String(i + 1)), i > last ? icon('lock') : stars(me.stars[i])); b.disabled = i > last; b.setAttribute('aria-label', `שלב ${i + 1}, ${s.name}`); return b; })); $('stages').querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    const i = this.stage, s = STAGES[i], got = me.stars[i]; $('rival').replaceChildren(h('h3', `${i + 1}. ${s.name}`, s.boss ? h('small.tier', 'יריב מיוחד') : null), h('p', s.text), h('ul.aims', ...STARS.map((t, k) => h('li' + (k < got ? '.on' : ''), t))));
    $('careerGo').replaceChildren(got ? 'לשחק שוב ' : 'למשחק ', coins(got ? Math.round(s.coins * 0.35) : s.coins, true)); this.view.equip({ cloth: s.cloth, table: s.table }); this.view.show('cloth');
  }
  sPractice() { const me = this.me; $('drills').replaceChildren(...DRILLS.map((d, i) => button('drill', () => this.on.drill(i), h('span', h('b', `${i + 1}. ${d.name}`), h('small', d.text)), stars(me.drills[d.id] || 0)))); }

  // ---- the end of a match --------------------------------------------------------------------

  // r: what progress.finish() returned, or null where nothing is counted.
  result(r) {
    this.last = r; this.doubled = false; $('gains').replaceChildren(); $('overAd').replaceChildren(); if (!r) return;
    const l = P.levelOf(this.me.xp), xp = r.news.filter(x => x.k === 'xp').reduce((a, x) => a + x.n, 0); $('gains').append(...r.lines.map(x => h('div', h('span', x.why), coins(x.n, true)))); if (r.lines.length > 1) $('gains').append(h('div.sum', h('span', 'יחד'), coins(r.coins, true))); if (xp) $('gains').append(h('div.lvl', h('span', `רמה ${l.level}`), bar(l.at, l.of), h('bdo', `+${xp}`)));
    this.tell(r.news.filter(x => x.k !== 'coins' && x.k !== 'xp'));
  }
  sOver() { if (this.last?.coins && !this.doubled) this.askAd(); }
  overAd() { const box = $('overAd'); box.replaceChildren(); if (this.watch && this.last?.coins && !this.doubled && P.adsLeft(this.me)) { const n = Math.min(P.AD.double, this.last.coins); box.append(this.adButton('להכפיל', () => ['double', { n }], n)); } }

  // ---- news -------------------------------------------------------------------------------------

  // Coins came in or something opened: tell, and draw the screen again.
  gain(news) {
    if (!news.length) return; const c = news.filter(x => x.k === 'coins').reduce((a, x) => a + x.n, 0); if (c || news.some(x => x.k === 'item')) this.snd.coin();
    this.on.look(); this.tell(news.filter(x => x.k !== 'xp' && (x.k !== 'coins' || x.why === 'פרס על צפייה' || x.why === 'הכפלה' || x.why === 'מתנה יומית'))); const at = this.at; this.purse(); if (this[at] && at !== 'sOver') this[at](); if (at === 'sOver') this.overAd();
  }
  tell(news) {
    for (const x of news) {
      if (x.k === 'coins') this.news.push([h('span.money.lone'), `+${num(x.n)} מטבעות`, x.why]); else if (x.k === 'level') this.news.push([h('span.badge', String(x.level)), `רמה ${x.level}!`, `+${num(x.n)} מטבעות`, true]);
      else if (x.k === 'ach') { const a = P.ACHIEVEMENTS.find(q => q.id === x.id); this.news.push([h('span.badge', icon('check')), a.name, `הישג: ${a.text}. +${num(a.coins)} מטבעות`, true]); } else if (x.k === 'item') this.news.push([h('span.badge', icon('shop')), find(x.kind, x.id).name, x.kind === 'cue' ? 'מקל חדש באוסף' : 'נוסף לאוסף', true]); else if (x.k === 'design') this.news.push([h('span.badge', icon('check')), 'המקל שלך מוכן', 'חברים יראו אותו במשחק']); else if (x.k === 'trial') this.news.push([h('span.badge', icon('film')), find('cue', x.id).name, `שלך ל־${P.AD.trial} משחקים`]);
    }
    if (!this.telling) this.nextNews();
  }
  nextNews() {
    const n = this.news.shift(), box = $('news'); if (!n) { this.telling = false; box.className = ''; return; } this.telling = true; box.replaceChildren(n[0], h('span', h('b', n[1]), h('small', n[2]))); box.className = 'on'; if (n[3]) this.snd.fanfare();
    setTimeout(() => { box.className = ''; setTimeout(() => this.nextNews(), 260); }, this.news.length > 3 ? 1500 : 2400);
  }
  wide() { return innerWidth > innerHeight; }
}
