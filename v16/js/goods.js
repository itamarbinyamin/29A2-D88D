// Everything a player can own. Looks are drawn in cues.js and scene.js; here are names, prices and what opens them.
// need: {level}, {stage}, {ach}, {goals}, {streak}: the item is a prize for that and has no price, unless a price is given too.

export const TIERS = ['מתחילים', 'קלאסי', 'מקצועי', 'עלית', 'אגדי'];
// stats: power, line, spin, each 0 to 3. They count against the computer and in practice; with friends all cues are equal.
export const CUES = [
  { id: 'house', tier: 0, name: 'מקל הבית', text: 'מייפל ישר ופשוט, כמו במועדון השכונתי.', price: 0, stats: [0, 0, 0] },
  { id: 'mine', tier: 0, name: 'המקל שלי', text: 'מעצבים לבד. היתרונות כמו של המקל הכי טוב שלך.', price: 0, stats: [0, 0, 0] },
  { id: 'ash', tier: 1, name: 'אשור קלאסי', text: 'אשור עם חיצי סיבים וידית הובנה, בסגנון סנוקר אנגלי.', price: 600, stats: [0, 1, 0] },
  { id: 'walnut', tier: 1, name: 'אגוז וכרום', text: 'אגוז כהה, טבעות כרום וליפוף פשתן.', price: 1400, need: { level: 3 }, stats: [1, 0, 1] },
  { id: 'week', tier: 1, name: 'גחלים', text: 'עץ שרוף ונחושת. פרס על שבוע רצוף של משחק.', price: 0, need: { streak: 7 }, stats: [1, 1, 0] },
  { id: 'pro', tier: 2, name: 'המקצועי', text: 'שמונה חודי הובנה שזורים במייפל, עם פסי פורניר.', price: 3200, need: { level: 5 }, stats: [1, 2, 1] },
  { id: 'ocean', tier: 2, name: 'ים סוער', text: 'שרף כחול ועץ מפותל. פרס על 25 אתגרים יומיים.', price: 0, need: { goals: 25 }, stats: [1, 1, 2] },
  { id: 'carbon', tier: 2, name: 'סיבי פחמן', text: 'מוט פחמן ארוג, קל ונוקשה.', price: 6000, need: { level: 8 }, stats: [3, 2, 0] },
  { id: 'rose', tier: 3, name: 'העלית', text: 'סיסם אדום, משובצי פנינה וכסף.', price: 10000, need: { level: 11 }, stats: [2, 3, 2] },
  { id: 'champion', tier: 3, name: 'מקל האלוף', text: 'ירוק עמוק וכתרי זהב. רק למי שסיים את המסע.', price: 0, need: { stage: 12 }, stats: [2, 2, 3] },
  { id: 'royal', tier: 4, name: 'המלכותי', text: 'הובנה שחורה בעיטורי זהב.', price: 20000, need: { level: 15 }, stats: [3, 3, 3] },
  { id: 'legend', tier: 4, name: 'האגדי', text: 'לילה, כוכבים וזהב. פרס על 15 הישגים.', price: 0, need: { ach: 15 }, stats: [3, 3, 3] },
];

// c: the colour of the cloth, as light (linear).
export const CLOTHS = [
  { id: 'green', name: 'ירוק קלאסי', price: 0, c: [0.0045, 0.064, 0.036] },
  { id: 'blue', name: 'כחול תחרות', price: 300, c: [0.008, 0.060, 0.150] },
  { id: 'wine', name: 'בורדו', price: 300, c: [0.058, 0.0045, 0.010] },
  { id: 'teal', name: 'טורקיז', price: 500, c: [0.004, 0.078, 0.085] },
  { id: 'slate', name: 'גרפיט', price: 500, c: [0.028, 0.031, 0.037] },
  { id: 'plum', name: 'סגול', price: 700, c: [0.052, 0.016, 0.100] },
  { id: 'sand', name: 'חול', price: 900, c: [0.200, 0.128, 0.058] },
  { id: 'night', name: 'כחול לילה', price: 1200, need: { level: 6 }, c: [0.0045, 0.012, 0.042] },
];

// wood: times the scanned mahogany. metal: the corner plates.
export const TABLES = [
  { id: 'mahogany', name: 'מהגוני ופליז', price: 0, wood: [0.50, 0.37, 0.30], metal: [0.83, 0.58, 0.26] },
  { id: 'walnut', name: 'אגוז וניקל', price: 900, wood: [0.25, 0.27, 0.28], metal: [0.66, 0.64, 0.60] },
  { id: 'oak', name: 'אלון בהיר וברונזה', price: 1800, wood: [1.05, 1.35, 1.45], metal: [0.42, 0.25, 0.13] },
  { id: 'black', name: 'לכה שחורה וזהב', price: 2600, need: { level: 6 }, wood: [0.030, 0.034, 0.040], metal: [1.00, 0.70, 0.24] },
  { id: 'cherry', name: 'דובדבן וכרום שחור', price: 3400, need: { level: 9 }, wood: [0.66, 0.24, 0.14], metal: [0.085, 0.085, 0.095] },
];

// ink: white, then 1 to 8. style: how the shader paints them, see BALL_PAINT.
export const BALLS = [
  { id: 'classic', name: 'קלאסי', price: 0, style: 0, ink: ['#f4eedd', '#f0b400', '#0c3ea3', '#cf1d1a', '#4c2182', '#ea6410', '#0a6a3c', '#7b1520', '#111010'] },
  { id: 'tv', name: 'שידור חי', text: 'גוונים בהירים, כמו בתחרויות בטלוויזיה.', price: 600, style: 0, ink: ['#fbf8f0', '#ffc400', '#0058c8', '#e8201c', '#e85a9a', '#ff7a1a', '#12a05a', '#8a5a34', '#101012'] },
  { id: 'vintage', name: 'מועדון ישן', text: 'קרם מיושן וצבעים רכים.', price: 900, style: 0, ink: ['#ead7a8', '#c99a2e', '#2c4f7c', '#a23a2c', '#5b3a63', '#b9622c', '#3c6646', '#5f2526', '#221d1a'] },
  { id: 'marble', name: 'שיש', text: 'עורקים בתוך הצבע.', price: 2500, need: { level: 7 }, style: 1, ink: ['#f4eedd', '#e0a100', '#0a3fae', '#c41a18', '#5a2596', '#e05c0c', '#0a7040', '#80161f', '#161414'] },
  { id: 'metal', name: 'נצנצים', text: 'אבקת מתכת בתוך הלכה.', price: 4000, need: { level: 10 }, style: 2, ink: ['#f4eedd', '#c98f00', '#0b3a9c', '#b51512', '#4a1f80', '#cc500a', '#086038', '#701019', '#121216'] },
];

// What happens when a ball drops.
export const EFFECTS = [
  { id: 'dust', name: 'אבק גיר', price: 0 },
  { id: 'sparks', name: 'ניצוצות', price: 500 },
  { id: 'smoke', name: 'עשן צבעוני', price: 800 },
  { id: 'stars', name: 'כוכבים', price: 1200, need: { level: 4 } },
  { id: 'gold', name: 'גשם זהב', price: 3000, need: { level: 9 } },
];

// The player's sign: a ball. ink and stripe are for the special ones.
export const FACES = [
  ...[1, 2, 3, 6, 9, 10, 13].map(n => ({ id: 'b' + n, name: 'כדור ' + n, price: 0, ball: n })),
  { id: 'b5', name: 'כדור 5', price: 150, ball: 5 }, { id: 'b12', name: 'כדור 12', price: 150, ball: 12 }, { id: 'b15', name: 'כדור 15', price: 150, ball: 15 },
  { id: 'b8', name: 'השמונה', price: 0, need: { ach: 5 }, ball: 8 },
  { id: 'gold', name: 'כדור זהב', price: 2000, need: { level: 5 }, ball: 7, ink: '#e0a42a' },
  { id: 'crown', name: 'כדור האלוף', price: 0, need: { stage: 12 }, ball: 9, ink: '#0f7a4c' },
];

// One tap for a whole look. The price is what the missing parts cost, nothing else.
export const SETS = [
  { id: 'club', name: 'המועדון הישן', cloth: 'wine', table: 'walnut', balls: 'vintage' },
  { id: 'live', name: 'שידור מהתחרות', cloth: 'blue', table: 'oak', balls: 'tv' },
  { id: 'midnight', name: 'חצות', cloth: 'night', table: 'black', balls: 'metal' },
];

export const KINDS = { cue: CUES, cloth: CLOTHS, table: TABLES, balls: BALLS, fx: EFFECTS, face: FACES };
export const find = (kind, id) => KINDS[kind].find(x => x.id === id) || KINDS[kind][0];
export const free = kind => KINDS[kind].filter(x => !x.price && !x.need).map(x => x.id);
