// The garage: every bike is a data sheet used by the physics, the sound and the shop. `look` is its factory finish.
// kw: engine power, m: bike + rider, vg: speed (m/s) at the rev limit in each gear, h/b: centre of mass height and distance ahead of the rear axle.
// Listed from the weakest to the best: price, `top` speed (km/h), power per kilo and brakes all rise together.
export const BIKES = {
  scooter: { name: 'Zefi 125', type: 'SCOOTER', price: 0, top: 120, pw: 0.066, file: 'b_scooter', kw: 12, m: 205, vg: [32], red: 9500, idle: 1700, h: .55, b: .56, cda: .62, mu: 1.05, lean: .86, turn: 1.15, wr: .235, snd: 'one', wb: 0.645, pose: { seat: [420, 854], hand: [277, -200, 989], foot: [125, -190, 300], up: 0.95 },
    look: { c: '#17605c', c2: '#e6e8ea', p: 'factory', br: .6, r: '#2a2d31', rr: .5 } },
  classic: { name: 'Avaro 250', type: 'CLASSIC SPORT', price: 1500, top: 136, pw: 0.13, file: 'b_classic', kw: 104, m: 286, vg: [32, 43, 53, 62, 71, 78], red: 12500, idle: 1200, h: .62, b: .71, cda: .46, mu: 1.1, lean: .98, turn: .98, wr: .32, snd: 'i4', wb: 0.700, pose: { seat: [420, 796], hand: [250, -252, 1041], foot: [215, 150, 345], up: 0.45 },
    look: { c: '#eef0f2', c2: '#1b3a6e', p: 'factory', br: .45, r: '#24272b', rr: .5 } },
  motocross: { name: 'Dunar 450 X', type: 'MOTOCROSS', price: 3000, top: 148, pw: 0.17, file: 'b_motocross', kw: 42, m: 192, vg: [16, 22, 28, 34, 41], red: 11800, idle: 1800, h: .78, b: .70, cda: .62, mu: 1.1, lean: .94, turn: 1.2, wr: .34, dirt: 1, snd: 'one', wb: 0.735, pose: { seat: [230, 914], hand: [331, -248, 1164], foot: [205, 95, 418], up: 0.85 },
    look: { c: '#dba400', c2: '#14305f', p: 'factory', br: .3, r: '#17191c', rr: .5 } },
  cafe: { name: 'Rokka 59', type: 'CAFE RACER', price: 5000, top: 160, pw: 0.19, file: 'b_cafe', kw: 62, m: 262, vg: [24, 33, 42, 50, 57], red: 9500, idle: 1050, h: .60, b: .70, cda: .56, mu: 1.14, lean: .94, turn: 1.06, wr: .32, snd: 'v2', wb: 0.705, pose: { seat: [470, 804], hand: [356, -309, 1072], foot: [245, 165, 335], up: 0.38 },
    look: { c: '#123c2a', c2: '#f4f5f6', p: 'factory', br: .55, r: '#15171a', rr: .5 } },
  supermoto: { name: 'Slyda SM 450', type: 'SUPERMOTO', price: 8000, top: 172, pw: 0.22, file: 'b_supermoto', kw: 44, m: 200, vg: [19, 26, 33, 40, 47], red: 11500, idle: 1700, h: .74, b: .70, cda: .60, mu: 1.18, lean: 1, turn: 1.2, wr: .31, snd: 'one', wb: 0.735, pose: { seat: [230, 914], hand: [331, -248, 1164], foot: [205, 95, 418], up: 0.85 },
    look: { c: '#cf4a0c', c2: '#101318', p: 'factory', br: .35, r: '#1b1d20', rr: .5 } },
  adventure: { name: 'Trekko 1200', type: 'ADVENTURE', price: 12000, top: 185, pw: 0.24, file: 'b_adventure', kw: 88, m: 318, vg: [24, 33, 42, 51, 59, 65], red: 9000, idle: 1100, h: .72, b: .74, cda: .64, mu: 1.18, lean: .94, turn: 1.0, wr: .31, dirt: 1, snd: 'v2', wb: 0.735, pose: { seat: [285, 983], hand: [461, -323, 1303], foot: [250, 85, 455], up: 0.85 },
    look: { c: '#c9b48a', c2: '#101318', p: 'solid', f: 1, br: .2, r: '#15171a' } },
  cruiser: { name: 'Barrok 1800', type: 'CRUISER', price: 17000, top: 197, pw: 0.25, file: 'b_cruiser', kw: 70, m: 405, vg: [19, 28, 37, 46, 56], red: 5600, idle: 800, h: .52, b: .78, cda: .66, mu: 1.19, lean: .74, turn: .86, wr: .335, snd: 'v2', wb: 0.845, pose: { seat: [405, 842], hand: [392, -58, 1136], foot: [235, -60, 315], up: 1.10 },
    look: { c: '#4a0d16', c2: '#d8c27a', p: 'factory', br: .7, r: '#d9dcde', rr: .9 } },
  naked: { name: 'Razka N9', type: 'NAKED', price: 24000, top: 212, pw: 0.31, file: 'b_naked', kw: 88, m: 268, vg: [26, 35, 43, 51, 59, 66], red: 12000, idle: 1250, h: .64, b: .68, cda: .58, mu: 1.23, lean: 1, turn: 1.08, wr: .32, snd: 'i4', wb: 0.700, pose: { seat: [255, 804], hand: [301, -277, 1045], foot: [212, 215, 395], up: 0.40 },
    look: { c: '#23272e', c2: '#c23a1c', p: 'factory', br: .65, r: '#7d5a2b', rr: .7 } },
  classic2: { name: 'Avaro 750 Race', type: 'CLASSIC SPORT', price: 33000, top: 226, pw: 0.34, file: 'b_classic', kw: 122, m: 286, vg: [34, 45, 56, 66, 75, 82], red: 12500, idle: 1200, h: .62, b: .71, cda: .46, mu: 1.25, lean: .98, turn: .98, wr: .32, snd: 'i4', wb: 0.700, pose: { seat: [420, 796], hand: [250, -252, 1041], foot: [215, 150, 345], up: 0.45 }, model: 'classic',
    look: { c: '#122f66', c2: '#e6e8ea', p: 'factory', br: .65, r: '#a47d2c', rr: .7 } },
  cruiser2: { name: 'Barrok Midnight', type: 'CRUISER', price: 45000, top: 240, pw: 0.36, file: 'b_cruiser', kw: 96, m: 405, vg: [22, 32, 43, 54, 64], red: 5600, idle: 800, h: .52, b: .78, cda: .66, mu: 1.26, lean: .74, turn: .86, wr: .335, snd: 'v2', wb: 0.845, pose: { seat: [405, 842], hand: [392, -58, 1136], foot: [235, -60, 315], up: 1.10 }, model: 'cruiser',
    look: { c: '#0c0d0f', c2: '#c4121b', p: 'solid', f: 1, br: .5, r: '#0c0d0f' } },
  naked2: { name: 'Razka N9 Street', type: 'NAKED', price: 60000, top: 254, pw: 0.39, file: 'b_naked', kw: 104, m: 268, vg: [28, 38, 47, 56, 64, 71], red: 12000, idle: 1250, h: .64, b: .68, cda: .58, mu: 1.28, lean: 1, turn: 1.08, wr: .32, snd: 'i4', wb: 0.700, pose: { seat: [255, 804], hand: [301, -277, 1045], foot: [212, 215, 395], up: 0.40 }, model: 'naked',
    look: { c: '#8c0f16', c2: '#f4f5f6', p: 'solid', br: .7, r: '#15171a' } },
  sport: { name: 'Vyxor 600', type: 'SPORT', price: 80000, top: 268, pw: 0.42, file: 'b_sport', kw: 90, m: 272, vg: [29, 39, 48, 57, 66, 74], red: 15000, idle: 1300, h: .62, b: .70, cda: .47, mu: 1.31, lean: 1, turn: 1, wr: .315, snd: 'i4', wb: 0.700, pose: { seat: [393, 804], hand: [253, -415, 923], foot: [200, 250, 405], up: 0.02 },
    look: { c: '#0f2a63', c2: '#dfe3e6', p: 'factory', br: .75, r: '#8a6430', rr: .7 } },
  superbike: { name: 'Vyxor RR 1000', type: 'SUPERBIKE', price: 110000, top: 288, pw: 0.52, file: 'b_superbike', kw: 158, m: 274, vg: [38, 49, 60, 70, 79, 86], red: 14500, idle: 1300, h: .62, b: .72, cda: .44, mu: 1.35, lean: 1.02, turn: 1, wr: .32, snd: 'i4', wb: 0.700, pose: { seat: [240, 774], hand: [204, -442, 808], foot: [200, 215, 372], up: 0.00 },
    look: { c: '#f0f2f4', c2: '#a9111c', p: 'factory', br: .35, r: '#1a1c1f', rr: .6 } },
  hyper: { name: 'Gorvan 1300', type: 'HYPERBIKE', price: 150000, top: 308, pw: 0.56, file: 'b_hyper', kw: 150, m: 342, vg: [38, 50, 62, 73, 83, 92], red: 11500, idle: 1100, h: .57, b: .78, cda: .41, mu: 1.36, lean: .95, turn: .92, wr: .32, snd: 'i4', wb: 0.735, pose: { seat: [347, 792], hand: [337, -412, 916], foot: [215, 190, 400], up: 0.10 },
    look: { c: '#1c1f25', c2: '#a98232', p: 'factory', br: .85, r: '#a98232', rr: .8 } },
  superbike2: { name: 'Vyxor RR Carbon', type: 'SUPERBIKE', price: 200000, top: 328, pw: 0.66, file: 'b_superbike', kw: 176, m: 262, vg: [39, 51, 63, 74, 84, 92], red: 14500, idle: 1300, h: .62, b: .72, cda: .44, mu: 1.4, lean: 1.02, turn: 1, wr: .32, snd: 'i4', wb: 0.700, pose: { seat: [240, 774], hand: [204, -442, 808], foot: [200, 215, 372], up: 0.00 }, model: 'superbike',
    look: { c: '#0b0c0e', c2: '#ff5a1f', p: 'carbon', br: .5, r: '#b8451a', rr: .6 } },
  hyper2: { name: 'Gorvan Turbo', type: 'HYPERBIKE', price: 280000, top: 352, pw: 0.72, file: 'b_hyper', kw: 215, m: 342, vg: [40, 54, 68, 81, 93, 103], red: 11500, idle: 1100, h: .57, b: .78, cda: .41, mu: 1.42, lean: .95, turn: .92, wr: .32, snd: 'i4', wb: 0.735, pose: { seat: [347, 792], hand: [337, -412, 916], foot: [215, 190, 400], up: 0.10 }, model: 'hyper',
    look: { c: '#0a5a4a', c2: '#101318', p: 'solid', f: 2, br: .9, r: '#15171a', rf: 2, rr: .8 } },
  jet: { name: 'Zentra X1000', type: 'JET BIKE', price: 0, nis: 5, jet: 1, top: 1000, pw: 9, file: 'b_hyper', kw: 3000, m: 342, vg: [60, 105, 150, 195, 240, 282], red: 18000, idle: 2400, h: .55, b: .86, cda: .10, mu: 1.5, lean: 1, turn: 1, wr: .32, snd: 'i4', brk: 1.5, wb: 0.735, pose: { seat: [347, 792], hand: [337, -412, 916], foot: [215, 190, 400], up: 0.10 }, model: 'hyper',
    look: { c: '#eceff3', c2: '#ff5a1f', p: 'solid', br: .8, r: '#1a1c1f', rr: .7 } }, // sold for real money, never for game cash
};
export const IDS = Object.keys(BIKES);
const drag = (s, v) => v * (70 + .6 * s.cda * v * v) / 930;
for (const b of Object.values(BIKES)) { const v = b.top / 3.6, k = v / (b.vg.at(-1) * .985); b.vg = b.vg.map(g => g * k); b.kw = Math.round(Math.max(b.pw * b.m, drag(b, v) * 1.12)); }
export const specOf = id => ({ shift: .1, brk: 1, ...(BIKES[id] || BIKES.scooter), id });
export const topSpeed = s => { let v = 10; while (v < s.vg.at(-1) * .985 && s.kw * 930 / v > 70 + .6 * s.cda * v * v) v += .25; return v; };
