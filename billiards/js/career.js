// The journey: twelve rivals, each at a table of their own. err, perr: how far aim and power stray. plans: how many shots
// are weighed. miss: how often a shot goes badly wrong. nerve: from this many balls in a row on, they start to miss.
export const STAGES = [
  { name: 'שכן מלמטה', text: 'ירד רק לשתות משהו.', face: 'b1', cloth: 'green', table: 'mahogany', cue: 'house', err: 0.030, perr: 0.20, plans: 2, miss: 0.34 },
  { name: 'הברמנית', text: 'משחקת בין הזמנה להזמנה.', face: 'b10', cloth: 'wine', table: 'mahogany', cue: 'house', err: 0.024, perr: 0.17, plans: 3, miss: 0.28 },
  { name: 'סטודנט להנדסה', text: 'מחשב כל זווית. לא תמיד נכון.', face: 'b2', cloth: 'green', table: 'walnut', cue: 'ash', err: 0.019, perr: 0.15, plans: 4, miss: 0.22 },
  { name: 'נהגת המונית', text: 'מכירה את כל הקיצורים.', face: 'b9', cloth: 'teal', table: 'mahogany', cue: 'ash', err: 0.015, perr: 0.13, plans: 4, miss: 0.18 },
  { name: 'התאומים', text: 'היום בא רק אחד מהם. כנראה.', face: 'b13', cloth: 'slate', table: 'walnut', cue: 'walnut', err: 0.012, perr: 0.11, plans: 5, miss: 0.14 },
  { name: 'בעל המועדון', text: 'השולחן שלו, והכללים שלו.', face: 'b8', cloth: 'wine', table: 'walnut', cue: 'week', err: 0.0095, perr: 0.095, plans: 6, miss: 0.11, boss: true },
  { name: 'הפסנתרנית', text: 'יד יציבה מאוד.', face: 'b6', cloth: 'plum', table: 'black', cue: 'pro', err: 0.0078, perr: 0.08, plans: 6, miss: 0.09 },
  { name: 'סוחר השטיחים', text: 'קודם מדבר, אחר כך מכניס.', face: 'b15', cloth: 'sand', table: 'oak', cue: 'rose', err: 0.0062, perr: 0.07, plans: 7, miss: 0.07 },
  { name: 'מהנדסת הגשרים', text: 'אוהבת מכות דרך הדופן.', face: 'b3', cloth: 'blue', table: 'oak', cue: 'carbon', err: 0.0048, perr: 0.055, plans: 8, miss: 0.05, nerve: 4 },
  { name: 'השדרן', text: 'שמע הכול, ראה הכול.', face: 'b12', cloth: 'blue', table: 'walnut', cue: 'ocean', err: 0.0036, perr: 0.045, plans: 9, miss: 0.035, nerve: 4 },
  { name: 'צל', text: 'אף אחד לא זוכר מתי הגיע.', face: 'b5', cloth: 'night', table: 'black', cue: 'legend', err: 0.0025, perr: 0.035, plans: 11, miss: 0.02, nerve: 4 },
  { name: 'האלופה', text: 'שבע שנים בלי הפסד בשולחן הזה.', face: 'crown', cloth: 'green', table: 'cherry', cue: 'champion', err: 0.0015, perr: 0.028, plans: 12, miss: 0.008, nerve: 5, boss: true },
].map((s, i) => ({ ...s, coins: 60 + 15 * i + (i === 5 || i === 11 ? 150 : 0) }));

// Stars: for the win, for playing clean, for leaving the rival far behind.
export const STARS = ['ניצחון', 'לא יותר משתי עבירות', 'ליריב נשארו לפחות 3 כדורים'];
export const starsOf = m => m.won ? 1 + (m.fouls <= 2) + (m.left >= 3) : 0;
