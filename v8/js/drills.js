// Practice shots. Each table is built from a pocket outwards, so that every shot in it can be made.
import { MOUTHS, R } from './physics.js';

// A ball `far` metres from pocket p, `side` radians off its middle, and the cue ball `back` metres behind, cutting by `cut` radians.
const at = (p, far, side = 0) => { const m = MOUTHS[p], c = Math.cos(side), s = Math.sin(side); return [m.x + (m.nx * c - m.ny * s) * far, m.y + (m.nx * s + m.ny * c) * far]; };
const ghost = (p, b) => { const m = MOUTHS[p], d = Math.hypot(m.x - b[0], m.y - b[1]), ux = (m.x - b[0]) / d, uy = (m.y - b[1]) / d; return { x: b[0] - ux * 2 * R, y: b[1] - uy * 2 * R, ux, uy }; };
const behind = (p, b, back, cut = 0) => { const g = ghost(p, b), c = Math.cos(cut), s = Math.sin(cut); return [g.x - (g.ux * c - g.uy * s) * back, g.y - (g.ux * s + g.uy * c) * back]; };
const past = (p, b, d) => { const g = ghost(p, b); return [g.x + g.ux * d, g.y + g.uy * d]; };

const b1 = at(2, 0.34), b2 = at(5, 0.60, -0.12), b3 = at(0, 0.40, 0.05), b4 = at(3, 0.34, -0.25), b5 = at(1, 0.34, 0.15), b7 = at(2, 0.42), b8 = at(5, 0.50), b9 = at(0, 0.36);

// goal: 'all' - every ball in; 'zone' - the ball in and the cue ball at rest inside the circle; 'bank' - in, off a cushion.
// stars: at most this many shots for three stars, for two. shots: the limit.
export const DRILLS = [
  { id: 'd1', name: 'ישר לכיס', text: 'קו אחד: הלבן, הכדור והכיס.', goal: 'all', balls: [[1, ...b1]], cue: behind(2, b1, 0.36), stars: [1, 2], shots: 4 },
  { id: 'd2', name: 'ישר, מרחוק', text: 'אותו דבר, רק עם יותר סבלנות בכיוון.', goal: 'all', balls: [[2, ...b2]], cue: behind(5, b2, 0.46), stars: [1, 2], shots: 4 },
  { id: 'd3', name: 'חיתוך קל', text: 'העיגול צריך לשבת מאחורי הכדור, בקו עם הכיס.', goal: 'all', balls: [[3, ...b3]], cue: behind(0, b3, 0.45, 0.45), stars: [1, 2], shots: 4 },
  { id: 'd4', name: 'חיתוך חד', text: 'פוגעים רק בקצה הכדור. צריך קצת יותר כוח.', goal: 'all', balls: [[4, ...b4]], cue: behind(3, b4, 0.42, 0.95), stars: [1, 2], shots: 5 },
  { id: 'd5', name: 'הכיס האמצעי', text: 'הפתח צר יותר. מכה רכה עוזרת.', goal: 'all', balls: [[5, ...b5]], cue: behind(1, b5, 0.36, -0.40), stars: [1, 2], shots: 5 },
  { id: 'd6', name: 'שניים בזה אחר זה', text: 'חושבים איפה הלבן ייעצר לפני המכה הראשונה.', goal: 'all', balls: [[6, ...at(2, 0.30, 0.1)], [1, ...at(5, 0.34, -0.1)]], cue: behind(2, at(2, 0.30, 0.1), 0.34, 0.3), stars: [2, 3], shots: 6 },
  { id: 'd7', name: 'לעצור במקום', text: 'פוגעים מתחת למרכז, והלבן נעצר בנקודת הפגיעה.', goal: 'zone', balls: [[7, ...b7]], cue: behind(2, b7, 0.40), zone: [...past(2, b7, 0), 0.10], stars: [1, 3], shots: 6 },
  { id: 'd8', name: 'להמשיך קדימה', text: 'פוגעים מעל המרכז, והלבן ממשיך אחרי הכדור.', goal: 'zone', balls: [[2, ...b8]], cue: behind(5, b8, 0.36), zone: [...past(5, b8, 0.24), 0.11], stars: [1, 3], shots: 6 },
  { id: 'd9', name: 'למשוך אחורה', text: 'פוגעים נמוך ובכוח, והלבן חוזר אליך.', goal: 'zone', balls: [[3, ...b9]], cue: behind(0, b9, 0.32), zone: [...past(0, b9, -0.34), 0.16], stars: [1, 3], shots: 6 },
  { id: 'd10', name: 'דרך הדופן', text: 'הכדור פוגע בדופן ורק אז נכנס. זווית הפגיעה שווה בערך לזווית החזרה.', goal: 'bank', balls: [[4, 0.30, 0.18]], cue: [0.30, -0.16], stars: [2, 4], shots: 8 },
  { id: 'd11', name: 'שלושה בסדר', text: 'מנקים שלושה כדורים. הכול עניין של מיקום.', goal: 'all', balls: [[1, ...at(2, 0.30)], [2, ...at(5, 0.32, 0.1)], [3, ...at(4, 0.34, -0.1)]], cue: [0.42, 0.02], stars: [3, 5], shots: 7 },
  { id: 'd12', name: 'לנקות שולחן', text: 'חמישה כדורים. כאן כבר משחקים ברצינות.', goal: 'all', balls: [[1, ...at(2, 0.34, 0.1)], [2, ...at(5, 0.38, -0.1)], [3, ...at(0, 0.34)], [4, ...at(3, 0.40, 0.15)], [5, ...at(1, 0.32, -0.2)]], cue: [0.10, -0.06], stars: [5, 8], shots: 11 },
];

// After a shot: 'done', 'again' (set the same table up once more) or 'on' (play on from here).
export function judgeDrill(d, events, balls) {
  const pots = events.filter(e => e.k === 'pot').map(e => e.a), white = balls[0], left = d.balls.filter(([id]) => balls[id].on).length;
  if (pots.includes(0)) return 'again';
  if (d.goal === 'all') return left ? 'on' : 'done';
  if (left) return 'again';                                // these are one-shot tables: missed, so from the start
  if (d.goal === 'zone') return Math.hypot(white.x - d.zone[0], white.y - d.zone[1]) <= d.zone[2] ? 'done' : 'again';
  return banked(events, d.balls[0][0]) ? 'done' : 'again';
}
// Did ball id touch a cushion, not just the jaws of the pocket, before it dropped?
export function banked(events, id) {
  const pot = events.find(e => e.k === 'pot' && e.a === id); return !!pot && events.some(e => e.k === 'rail' && e.a === id && e.nose && e.t < pot.t);
}
export const drillStars = (d, used) => used <= d.stars[0] ? 3 : used <= d.stars[1] ? 2 : 1;
