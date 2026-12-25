// What playing is worth: coins, experience, levels, daily goals, achievements, and what opens in the shop.
// Pure functions on the record in save.js. Each returns the list of news to show.
import { KINDS, CUES, find } from './goods.js';
import { STAGES } from './career.js';
import { DRILLS } from './drills.js';

// ---- levels ------------------------------------------------------------------------

export const need = level => 80 + 40 * (level - 1);                      // experience from this level to the next
export function levelOf(xp) { let level = 1; while (xp >= need(level) && level < 99) { xp -= need(level); level++; } return { level, at: xp, of: need(level) }; }
export const levelPrize = level => 40 + 10 * level + (level % 5 === 0 ? 200 : 0);

function gain(me, coins, xp, why) {
  const news = []; if (coins) { me.coins += coins; me.stats.earned += coins; news.push({ k: 'coins', n: coins, why }); }
  if (xp) { const was = levelOf(me.xp).level; me.xp += xp; news.push({ k: 'xp', n: xp }); for (let l = was + 1; l <= levelOf(me.xp).level; l++) { me.coins += levelPrize(l); me.stats.earned += levelPrize(l); news.push({ k: 'level', level: l, n: levelPrize(l) }); } }
  return news;
}

// ---- days --------------------------------------------------------------------------

export const dateOf = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const dayNumber = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8)) / 864e5);
export const STREAK = [50, 60, 80, 100, 120, 150, 300];

// The daily gift: {ready, n: which day in a row, coins}. A clock that was turned back gives nothing.
export function gift(me, today = dateOf()) {
  const { last, n } = me.streak, gap = last ? dayNumber(today) - dayNumber(last) : 99, next = gap === 1 ? n + 1 : 1;
  return gap <= 0 ? { ready: false, n, coins: STREAK[(n - 1 + 7) % 7] } : { ready: true, n: next, coins: STREAK[(next - 1) % 7] };
}
export function takeGift(me, today = dateOf()) {
  const g = gift(me, today); if (!g.ready) return []; me.streak = { last: today, n: g.n, best: Math.max(me.streak.best, g.n) };
  return [...gain(me, g.coins, 15, 'מתנה יומית'), ...open(me)];
}

// ---- goals of the day --------------------------------------------------------------

const GOALS = [
  { key: 'pots', n: [8, 14, 20], text: n => `להכניס ${n} כדורים` },
  { key: 'wins', n: [1, 2, 3], text: n => n === 1 ? 'לנצח משחק' : `לנצח ${n} משחקים` },
  { key: 'run', n: [3, 4, 5], text: n => `להכניס ${n} כדורים ברצף` },
  { key: 'clean', n: [1, 1, 1], text: () => 'לנצח עם עבירה אחת לכל היותר' },
  { key: 'stage', n: [1, 1, 2], text: n => n === 1 ? 'לנצח שלב במסע' : `לנצח ${n} שלבים במסע` },
  { key: 'stars', n: [2, 4, 6], text: n => `לאסוף ${n} כוכבים באימון` },
  { key: 'banks', n: [1, 1, 2], text: n => n === 1 ? 'להכניס כדור דרך הדופן' : `להכניס ${n} כדורים דרך הדופן` },
  { key: 'friends', n: [1, 1, 2], text: n => n === 1 ? 'לשחק משחק ברשת' : `לשחק ${n} משחקים ברשת` },
  { key: 'matches', n: [2, 3, 4], text: n => `לסיים ${n} משחקים` },
];
const PAY = [60, 90, 130];
function roll(me, today) { if (!me.day.date || dayNumber(today) > dayNumber(me.day.date)) me.day = { date: today, c: {}, got: [] }; }

// Three goals, the same for everybody that day: an easy one, a middle one and a hard one.
export function goals(me, today = dateOf()) {
  roll(me, today); let a = dayNumber(me.day.date) * 7919 % 2147483647; const rnd = n => (a = a * 48271 % 2147483647) % n, left = [...GOALS];
  return PAY.map((coins, i) => { const g = left.splice(rnd(left.length), 1)[0], n = g.n[i], at = Math.min(n, me.day.c[g.key] || 0); return { i, text: g.text(n), at, n, coins, done: at >= n, got: me.day.got.includes(i) }; });
}
export function takeGoal(me, i, today = dateOf()) {
  const g = goals(me, today)[i]; if (!g || !g.done || g.got) return [];
  me.day.got.push(i); me.stats.goals++; const news = gain(me, g.coins, 25, 'אתגר יומי');
  if ([0, 1, 2].every(k => me.day.got.includes(k)) && !me.day.got.includes(3)) { me.day.got.push(3); news.push(...gain(me, 100, 0, 'כל האתגרים של היום')); }
  return [...news, ...open(me)];
}
const count = (me, key, n = 1, today) => { roll(me, today); me.day.c[key] = (me.day.c[key] || 0) + n; };

// ---- achievements ------------------------------------------------------------------

const S = k => me => me.stats[k], sum = l => l.reduce((a, b) => a + b, 0);
export const ACHIEVEMENTS = [
  { id: 'win1', name: 'ניצחון ראשון', text: 'לנצח משחק', of: 1, at: S('wins'), coins: 50 },
  { id: 'win10', name: 'שחקן קבוע', text: 'לנצח 10 משחקים', of: 10, at: S('wins'), coins: 200 },
  { id: 'win50', name: 'בעל הבית', text: 'לנצח 50 משחקים', of: 50, at: S('wins'), coins: 800 },
  { id: 'pots100', name: 'מאה בכיס', text: 'להכניס 100 כדורים', of: 100, at: S('pots'), coins: 200 },
  { id: 'pots1000', name: 'אלף בכיס', text: 'להכניס 1,000 כדורים', of: 1000, at: S('pots'), coins: 1500 },
  { id: 'run4', name: 'יד חמה', text: 'להכניס 4 כדורים ברצף', of: 4, at: S('run'), coins: 100 },
  { id: 'run8', name: 'לנקות שולחן', text: 'להכניס 8 כדורים ברצף, ולנצח בתור אחד', of: 8, at: S('run'), coins: 1000 },
  { id: 'break', name: 'פתיחה מושלמת', text: 'להכניס כדור במכת הפתיחה', of: 1, at: S('breakPots'), coins: 80 },
  { id: 'bank10', name: 'חכם על הדפנות', text: 'להכניס 10 כדורים דרך הדופן', of: 10, at: S('banks'), coins: 400 },
  { id: 'clean', name: 'בלי טעויות', text: 'לנצח בלי אף עבירה', of: 1, at: S('cleanWins'), coins: 150 },
  { id: 'hard', name: 'אגוז קשה', text: 'לנצח את המחשב ברמה קשה', of: 1, at: S('hardWins'), coins: 300 },
  { id: 'max', name: 'הבלתי אפשרי', text: 'לנצח את המחשב ברמה הבלתי אפשרית', of: 1, at: S('maxWins'), coins: 1500 },
  { id: 'friend', name: 'מול בן אדם', text: 'לסיים משחק ברשת', of: 1, at: S('friends'), coins: 100 },
  { id: 'friend10', name: 'חבורה', text: 'לסיים 10 משחקים ברשת', of: 10, at: S('friends'), coins: 400 },
  { id: 'duo', name: 'צוות מנצח', text: 'לנצח בשתיים על שתיים', of: 1, at: S('duoWins'), coins: 200 },
  { id: 'half', name: 'באמצע הדרך', text: 'לסיים 6 שלבים במסע', of: 6, at: me => me.stars.filter(Boolean).length, coins: 300 },
  { id: 'journey', name: 'האלוף', text: 'לסיים את כל המסע', of: 12, at: me => me.stars.filter(Boolean).length, coins: 1000 },
  { id: 'perfect', name: 'כל הכוכבים', text: 'לאסוף 36 כוכבים במסע', of: 36, at: me => sum(me.stars), coins: 2000 },
  { id: 'student', name: 'תלמיד חרוץ', text: 'לסיים את כל תרגילי האימון', of: 12, at: me => Object.keys(me.drills).length, coins: 400 },
  { id: 'week', name: 'שבוע רצוף', text: 'להיכנס 7 ימים ברצף', of: 7, at: me => me.streak.best, coins: 200 },
  { id: 'cues5', name: 'אספן', text: 'להחזיק 5 מקלות', of: 5, at: me => me.own.cue.length - 1, coins: 500 },
];

// ---- the shop ----------------------------------------------------------------------

export const met = (me, need) => !need || (need.level ? levelOf(me.xp).level >= need.level : need.stage ? me.stars.filter(Boolean).length >= need.stage : need.ach ? Object.keys(me.ach).length >= need.ach : need.goals ? me.stats.goals >= need.goals : need.streak ? me.streak.best >= need.streak : false);
export const needText = need => need.level ? `רמה ${need.level}` : need.stage ? 'סיום המסע' : need.ach ? `${need.ach} הישגים` : need.goals ? `${need.goals} אתגרים יומיים` : `${need.streak} ימים ברצף`;
export const needAt = (me, need) => need.level ? levelOf(me.xp).level : need.stage ? me.stars.filter(Boolean).length : need.ach ? Object.keys(me.ach).length : need.goals ? me.stats.goals : me.streak.best;
export const owns = (me, kind, id) => me.own[kind].includes(id);

export function buy(me, kind, id) {
  const x = KINDS[kind].find(g => g.id === id); if (!x || owns(me, kind, id) || !x.price || !met(me, x.need) || me.coins < x.price) return [];
  me.coins -= x.price; me.stats.spent += x.price; me.own[kind].push(id); me.use[kind] = id; if (kind === 'cue') me.trial = null; return [{ k: 'item', kind, id }, ...open(me)];
}
export function wear(me, kind, id) { if (!owns(me, kind, id)) return false; me.use[kind] = id; if (kind === 'cue') me.trial = null; return true; }
export const parts = set => [['cloth', set.cloth], ['table', set.table], ['balls', set.balls]];
export const setPrice = (me, set) => sum(parts(set).filter(([k, id]) => !owns(me, k, id)).map(([k, id]) => find(k, id).price));
export function buySet(me, set) {
  const miss = parts(set).filter(([k, id]) => !owns(me, k, id)); if (me.coins < setPrice(me, set) || miss.some(([k, id]) => !met(me, find(k, id).need))) return [];
  const news = miss.flatMap(([k, id]) => buy(me, k, id)); for (const [k, id] of parts(set)) wear(me, k, id); return news;
}

// Prizes that have been earned but not handed over yet: achievements first, then the things they open.
export function open(me) {
  const news = [];
  for (let again = true; again;) {
    again = false;
    for (const a of ACHIEVEMENTS) if (!me.ach[a.id] && a.at(me) >= a.of) { me.ach[a.id] = 1; again = true; news.push({ k: 'ach', id: a.id }, ...gain(me, a.coins, 30, a.name)); }
    for (const kind of Object.keys(KINDS)) for (const x of KINDS[kind]) if (!x.price && x.need && !owns(me, kind, x.id) && met(me, x.need)) { me.own[kind].push(x.id); again = true; news.push({ k: 'item', kind, id: x.id }); }
  }
  return news;
}

// ---- playing -----------------------------------------------------------------------

// After each of the player's own shots, in any mode but one phone passed around. pots: balls of theirs that dropped.
export function shot(me, { pots = 0, foul = false, banks = 0, onBreak = false, run = 0 }, today = dateOf()) {
  const s = me.stats; s.shots++; if (pots && !foul) { s.potShots++; s.pots += pots; count(me, 'pots', pots, today); }
  if (foul) s.fouls++; else { if (banks) { s.banks += banks; count(me, 'banks', banks, today); } if (onBreak && pots) s.breakPots++; }
  s.run = Math.max(s.run, run); roll(me, today); me.day.c.run = Math.max(me.day.c.run || 0, run);
}

const WIN = { easy: 40, medium: 70, hard: 120, max: 250, friends: 90 }, LOSS = { easy: 10, medium: 15, hard: 20, max: 25, friends: 35 };
// A finished match. m: {mode: 'ai' | 'career' | 'net', level: 'easy' | 'medium' | 'hard' | 'max', stage, won, duo, pots, shots, fouls, left, minutes}. Returns {news, lines}: lines for the
// table of coins. A match that hardly happened - given up, or the other side left at once - pays nothing.
export function finish(me, m, today = dateOf()) {
  const s = me.stats, real = m.shots >= 3, lines = []; s.matches++; s.minutes += Math.min(90, Math.round(m.minutes || 0)); if (m.won) s.wins++; else s.losses++;
  count(me, 'matches', 1, today); if (m.won) { count(me, 'wins', 1, today); if (m.fouls <= 1) count(me, 'clean', 1, today); if (!m.fouls && real) s.cleanWins++; }
  if (m.mode === 'net') { s.friends++; count(me, 'friends', 1, today); if (m.won) { s.friendWins++; if (m.duo) s.duoWins++; } }
  if (m.mode === 'ai' && m.won) { if (m.level === 'hard' || m.level === 'max') s.hardWins++; if (m.level === 'max') s.maxWins++; }
  if (me.trial && --me.trial.left <= 0) me.trial = null;
  if (real) {
    if (m.mode === 'career') {
      const was = me.stars[m.stage], got = m.stars, st = STAGES[m.stage];
      if (m.won) { count(me, 'stage', 1, today); lines.push({ why: was ? 'ניצחון חוזר' : 'שלב חדש', n: was ? Math.round(st.coins * 0.35) : st.coins }); if (got > was) { lines.push({ why: 'כוכבים', n: 25 * (got - was) }); me.stars[m.stage] = got; } } else lines.push({ why: 'השתתפות', n: 15 });
    } else {
      const kind = m.mode === 'net' ? 'friends' : m.level, many = m.mode === 'net' && (me.day.c.friends || 0) > 8;      // the first eight of the day
      if (!many) lines.push({ why: m.won ? 'ניצחון' : 'השתתפות', n: (m.won ? WIN : LOSS)[kind] });
    }
    if (m.pots) lines.push({ why: `${m.pots} כדורים`, n: 2 * m.pots });
    if (m.won && !m.fouls) lines.push({ why: 'בלי עבירות', n: 20 });
  }
  const coins = sum(lines.map(l => l.n)), xp = real ? (m.won ? 60 : 25) + 3 * m.pots : 0;
  return { lines, coins, news: [...gain(me, coins, xp, 'משחק'), ...open(me)] };
}

export function drillDone(me, id, stars, today = dateOf()) {
  const was = me.drills[id] || 0, up = Math.max(0, stars - was); count(me, 'stars', stars, today); if (up) me.drills[id] = stars;
  return [...gain(me, up * 20, up ? 10 + up * 5 : 4, DRILLS.find(d => d.id === id).name), ...open(me)];
}
export function tutorialDone(me) { if (me.tutorial) return []; me.tutorial = true; return [...gain(me, 100, 20, 'ההדרכה'), ...open(me)]; }

// ---- rewards for watching an advertisement -----------------------------------------

export const AD = { coins: 60, perDay: 6, double: 150, trial: 3 };
export const adsLeft = (me, today = dateOf()) => me.ads.date === today ? Math.max(0, AD.perDay - me.ads.n) : AD.perDay;
// receipt: one for each advertisement; the same one never pays twice. what: 'coins' | 'double' (n: coins of the match) | 'trial' (id: a cue) | 'shot'.
export function adReward(me, receipt, what, { n = 0, id = '' } = {}, today = dateOf()) {
  if (!receipt || me.paid.includes(receipt) || !adsLeft(me, today)) return [];
  me.paid = [...me.paid, receipt].slice(-40); if (me.ads.date !== today) me.ads = { date: today, n: 0, coins: 0 }; me.ads.n++;
  if (what === 'trial') { if (owns(me, 'cue', id) || !CUES.some(c => c.id === id)) return []; me.trial = { id, left: AD.trial }; return [{ k: 'trial', id }]; }
  if (what === 'shot') return [{ k: 'shot' }];
  const c = what === 'double' ? Math.min(AD.double, Math.max(0, Math.round(n))) : AD.coins; me.ads.coins += c; return gain(me, c, 0, what === 'double' ? 'הכפלה' : 'פרס על צפייה');
}
