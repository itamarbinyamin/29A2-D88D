// The garage: every bike is a data sheet used by the physics, the sound and the shop.
// kw: engine power, m: bike + rider, vg: speed (m/s) at the rev limit in each gear, h/b: centre of mass height and distance ahead of the rear axle.
export const BIKES = {
  sport:      { name: 'Viper 600', type: 'ספורט', file: 'bike', price: 0, kw: 90, m: 272, vg: [29, 39, 48, 57, 66, 74], red: 15000, idle: 1300, h: .62, b: .70, cda: .47, mu: 1.28, lean: 1, turn: 1, wr: .315, snd: 'i4', pose: null, col: '#d3121b' },
  scooter:    { name: 'Vento 125', type: 'קטנוע', file: 'b_scooter', price: 1500, kw: 12, m: 205, vg: [32], red: 9500, idle: 1700, h: .55, b: .56, cda: .62, mu: 1.12, lean: .86, turn: 1.15, wr: .235, snd: 'one', pose: { seat: [250, 795], hand: [297, -167, 1027], foot: [120, -250, 366], up: 1.05 }, wb: .645, col: '#11a14a' },
  supermoto:  { name: 'Cobra SM 450', type: 'סופרמוטו', file: 'b_supermoto', price: 4500, kw: 44, m: 200, vg: [19, 26, 33, 40, 47], red: 11500, idle: 1700, h: .74, b: .70, cda: .60, mu: 1.24, lean: 1, turn: 1.2, wr: .31, snd: 'one', pose: { seat: [190, 905], hand: [343, -280, 1146], foot: [205, 150, 382], up: .95 }, wb: .735, col: '#ff5a0a' },
  motocross:  { name: 'Dune 450 X', type: 'שטח', file: 'b_motocross', price: 5500, kw: 42, m: 192, vg: [16, 22, 28, 34, 41], red: 11800, idle: 1800, h: .78, b: .70, cda: .62, mu: 1.08, lean: .94, turn: 1.2, wr: .34, dirt: 1, snd: 'one', pose: { seat: [190, 905], hand: [343, -280, 1146], foot: [205, 150, 382], up: .95 }, wb: .735, col: '#f2b300' },
  naked:      { name: 'Fury N9', type: 'נייקד', file: 'b_naked', price: 9000, kw: 88, m: 268, vg: [26, 35, 43, 51, 59, 66], red: 12000, idle: 1250, h: .64, b: .68, cda: .58, mu: 1.27, lean: 1, turn: 1.08, wr: .32, snd: 'i4', pose: { seat: [225, 820], hand: [330, -345, 1029], foot: [215, 262, 420], up: .55 }, col: '#0b4bd6' },
  cruiser:    { name: 'Boss 1800', type: 'קרוזר', file: 'b_cruiser', price: 14000, kw: 70, m: 405, vg: [19, 28, 37, 46, 56], red: 5600, idle: 800, h: .52, b: .78, cda: .66, mu: 1.08, lean: .74, turn: .86, wr: .335, snd: 'v2', pose: { seat: [300, 694], hand: [383, -224, 1097], foot: [240, -420, 318], up: 1.15 }, wb: .845, col: '#15181c' },
  superbike:  { name: 'Viper RR 1000', type: 'סופרבייק', file: 'b_superbike', price: 24000, kw: 158, m: 274, vg: [38, 49, 60, 70, 79, 86], red: 14500, idle: 1300, h: .62, b: .72, cda: .44, mu: 1.34, lean: 1.02, turn: 1, wr: .32, snd: 'i4', pose: { seat: [225, 820], hand: [271, -383, 820], foot: [215, 262, 420], up: 0 }, col: '#e9ecef' },
  hyper:      { name: 'Titan 1300', type: 'היפרבייק', file: 'b_hyper', price: 32000, kw: 150, m: 342, vg: [38, 50, 62, 73, 83, 92], red: 11500, idle: 1100, h: .57, b: .78, cda: .41, mu: 1.27, lean: .95, turn: .92, wr: .32, snd: 'i4', pose: { seat: [225, 820], hand: [271, -373, 850], foot: [215, 262, 420], up: .08 }, wb: .735, col: '#7a1fd0' },
};
export const UPG = { engine: ['מנוע וטורבו', 1200], gearbox: ['תיבת הילוכים', 700], tyres: ['צמיגים', 800], brakes: ['בלמים', 600] };
export const upgCost = (id, k, lvl) => Math.round(UPG[k][1] * (lvl + 1) * (1 + BIKES[id].price / 14000) / 50) * 50;
// data sheet with the bought upgrades applied
export function specOf(id, up = {}) {
  const b = BIKES[id] || BIKES.sport, l = k => Math.max(0, Math.min(3, up[k] | 0));
  return { ...b, id, kw: b.kw * (1 + .08 * l('engine')), vg: b.vg.map(v => v * (1 + .02 * l('engine'))), shift: .12 - .028 * l('gearbox'), mu: b.mu * (1 + .025 * l('tyres')), brk: 1 + .07 * l('brakes') };
}
export const topSpeed = s => { let v = 10; const n = v => (v / s.vg.at(-1)); while (v < s.vg.at(-1) * .985 && s.kw * 930 / v > 70 + .6 * s.cda * v * v) v += .25; return v; };
