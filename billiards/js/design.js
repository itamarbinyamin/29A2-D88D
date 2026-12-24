// The player's own cue, put together from parts. A design travels as a short code - 'my-' and one character for each kind
// of part - in the saved record and to friends in a room. So only ever add at the end of a list. How it looks: cues.js.
export const PARTS = [
  { key: 'base', name: 'חומר', list: [['mahogany', 'מהגוני'], ['walnut', 'אגוז'], ['maple', 'מייפל'], ['ebony', 'הובנה', 250], ['rose', 'סיסם אדום', 250], ['carbon', 'סיבי פחמן', 800], ['pearl', 'פנינה', 1200]] },
  { key: 'color', name: 'צבע', list: [['#b3151b', 'אדום'], ['#1450b8', 'כחול'], ['#0b6b40', 'ירוק'], ['#d9a019', 'צהוב'], ['#5a2596', 'סגול'], ['#e0601a', 'כתום'], ['#d8478f', 'ורוד'], ['#12a0a8', 'טורקיז'], ['#17171a', 'שחור'], ['#ece6d8', 'לבן']] },
  { key: 'pattern', name: 'דוגמה', list: [['plain', 'חלק'], ['points', 'חודים'], ['stripes', 'פסים'], ['diamonds', 'מעוינים', 200], ['spiral', 'ספירלה', 200], ['checker', 'משבצות', 300], ['marble', 'שיש', 400], ['flames', 'להבות', 600], ['bolts', 'ברקים', 600], ['galaxy', 'גלקסיה', 900]] },
  { key: 'metal', name: 'טבעות', list: [['steel', 'פלדה'], ['black', 'שחור'], ['copper', 'נחושת', 150], ['silver', 'כסף', 300], ['gold', 'זהב', 700]] },
  { key: 'wrap', name: 'אחיזה', list: [['rubber', 'גומי'], ['linen', 'פשתן'], ['none', 'בלי'], ['tint', 'פשתן צבעוני', 150], ['brown', 'עור חום', 200], ['dark', 'עור שחור', 300]] },
  { key: 'sign', name: 'סמל', list: [['none', 'בלי'], ['star', 'כוכב'], ['disc', 'עיגול'], ['heart', 'לב', 100], ['diamond', 'יהלום', 100], ['moon', 'ירח', 200], ['bolt', 'ברק', 200], ['crown', 'כתר', 400]] },
  { key: 'shaft', name: 'מוט', list: [['light', 'בהיר'], ['honey', 'דבש'], ['smoked', 'מעושן', 200], ['black', 'שחור', 500], ['white', 'לבן', 500]] },
];
export const FIRST = 'my-0010010';                         // mahogany with red points and a star; every part of it is free

export const encode = picks => 'my-' + picks.map(i => i.toString(36)).join('');
// The picks of a code, or null if it is not one.
export function decode(code) {
  if (typeof code !== 'string' || code.length !== 3 + PARTS.length || !code.startsWith('my-')) return null;
  const picks = [...code.slice(3)].map(c => /[0-9a-z]/.test(c) ? parseInt(c, 36) : 99); return picks.every((n, i) => n < PARTS[i].list.length) ? picks : null;
}
// The names of the parts: {base: 'mahogany', color: '#b3151b', ...}
export const partsOf = code => Object.fromEntries(decode(code).map((n, i) => [PARTS[i].key, PARTS[i].list[n][0]]));

export const partId = (i, n) => PARTS[i].key + ':' + PARTS[i].list[n][0], partPrice = (i, n) => PARTS[i].list[n][2] || 0;
export const hasPart = (me, i, n) => !partPrice(i, n) || me.parts.includes(partId(i, n));
const missing = (me, code) => decode(code).map((n, i) => [i, n]).filter(([i, n]) => !hasPart(me, i, n));
export const designPrice = (me, code) => missing(me, code).reduce((a, [i, n]) => a + partPrice(i, n), 0);
// Pays for the parts that are new, keeps the design, and takes the cue in hand.
export function keepDesign(me, code) {
  if (!decode(code)) return []; const price = designPrice(me, code); if (me.coins < price) return [];
  for (const [i, n] of missing(me, code)) me.parts.push(partId(i, n)); me.coins -= price; me.stats.spent += price; me.mine = code; me.use.cue = 'mine'; me.trial = null; return [{ k: 'design' }];
}
// A surprise, only from parts that cost nothing more.
export const dice = (me, rnd = Math.random) => encode(PARTS.map((p, i) => { const can = p.list.map((_, n) => n).filter(n => hasPart(me, i, n)); return can[Math.floor(rnd() * can.length)]; }));
