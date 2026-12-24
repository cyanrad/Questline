import { CREAM, INK, block, dice, dk, drum, foliage, leaf, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD, rug, windowed } from '../parts.mjs';
import { beams, cornice, shell, skirting, tiles } from '../shell.mjs';

const TEAL = '#3f8f92';
const CEDAR = '#b0683c';
const wall = (w, h) => {
  let art = rect(CEDAR, -4, -4, w + 8, h + 8);
  const roll = dice(w + 5);
  for (let x = 0; x < w; x += 15) art += rect(mix(CEDAR, roll() < 0.5 ? INK : '#ffcf8a', roll(0, 0.14)), x + 0.5, -4, 14, 140);
  let scales = '';
  for (let y = 0, j = 0; y < 150; y += 11, j++) for (let x = (j % 2) * 11 - 11; x < w + 11; x += 22) scales = path(mix(TEAL, roll() < 0.5 ? '#1f4a5a' : '#bfe6d6', roll(0, 0.3)), `M${x - 10.4} ${134 + y}V${138 + y}a10.4 10.4 0 0 0 20.8 0V${134 + y}Z`) + scales;
  return art + `<svg x="0" y="134" width="${w}" height="140" viewBox="0 134 ${w} 140">${rect(dk(TEAL, 0.34), 0, 130, w, 150)}${scales}</svg>` + rect('#ecd9b2', -4, 130, w + 8, 6) + rect(dk('#ecd9b2', 0.32), -4, 135, w + 8, 2.4) + cornice('#8a4f34', w);
};
const pebbles = () => { const roll = dice(9); let art = rect('#33505a', -4, -4, 578, 332); for (let y = 0, j = 0; y < 330; y += 15, j++) for (let x = -(j % 2) * 10; x < 575; x += 20) art += oval(mix(roll.pick(['#6f8f92', '#8fa39a', '#557a82', '#a8b0a0']), INK, roll(0, 0.16)), x + roll(0, 5), y + roll(0, 4) + 5, roll(7.6, 9.8), roll(5.4, 7)); return art; };

const tub = () => {
  const c = '#c98a52';
  return path(dk(c, 0.34), 'M2 40H168L158 104H12Z') + Array.from({ length: 13 }, (_, i) => { const x = 4 + i * 12.6; const lean = (i - 6.5) * -1.3; return path(mix(c, i % 3 ? CREAM : INK, i % 3 === 1 ? 0.14 : 0.06), `M${x} 40h11.4l${lean} 62h-10Z`); }).join('') + [54, 86].map((y) => path('#d99a3d', `M${3 + (y - 40) * 0.16} ${y}H${167 - (y - 40) * 0.16}v5H${4 + (y - 40) * 0.16}Z`)).join('') + oval(dk(c, 0.3), 85, 40, 84, 13) + oval('#7fc4c0', 85, 40, 77, 9.6) + oval(lt('#7fc4c0', 0.4), 66, 38, 34, 3.6) + [[30, 38, 9], [44, 33, 11], [60, 37, 9], [120, 38, 10], [136, 34, 12], [150, 39, 8], [74, 34, 7]].map(([x, y, r]) => oval(dk(CREAM, 0.1), x + 1, y + 1.4, r) + oval(CREAM, x, y, r * 0.92)).join('') + move(98, 34, path('#efb84c', 'M-13 2Q-15 -6 -6 -6Q-5 -17 4 -17Q13 -16 11 -7Q17 -4 14 3Q2 9 -13 2Z') + path('#e8842f', 'M12 -12l8 2l-8 3Z') + oval(INK, 6, -12, 1.5) + path(dk('#efb84c', 0.18), 'M-6 -3q8 6 12 -1q-6 -2 -12 1Z')) + [['M52 20q-6 -8 0 -15t0 -14'], ['M84 14q-6 -8 0 -15t0 -13'], ['M118 18q-6 -8 0 -15t0 -14']].map(([d]) => line('#e6efe6', d, 3, 'opacity=".6"')).join('');
};

const sink = () => block(CEDAR, 6, 72, 82, 64, 2) + [12, 48].map((x) => rect(dk(CEDAR, 0.32), x, 80, 32, 48, 1) + rect(lt(CEDAR, 0.06), x + 2, 82, 27, 44, 1) + oval('#d99a3d', x + (x < 20 ? 26 : 6), 104, 2)).join('') + block('#e9e6d6', 0, 64, 96, 9, 2) + path(dk('#e9e6d6', 0.16), 'M20 50H76Q74 66 58 66H38Q22 66 20 50Z') + path('#f3f0e0', 'M20 50H70Q68 63 54 64H38Q22 64 20 50Z') + line('#d99a3d', 'M48 50V36Q48 30 55 31Q60 32 60 38', 3.6) + oval('#d99a3d', 40, 46, 3) + oval('#d99a3d', 57, 48, 3) + move(86, 64, drum('#e2608a', -5, -13, 10, 13, 1) + rect(CREAM, -2, -18, 4, 5)) + move(10, 64, drum('#8fb8b5', -5, -11, 11, 11, 1) + line('#c2473a', 'M-1 -11l-3 -10', 1.8) + line('#4a5a8f', 'M2 -11l3 -11', 1.8));
const glass = () => oval(dk('#d99a3d', 0.34), 34, 43, 33, 42) + oval('#d99a3d', 33, 41.6, 31, 40) + oval('#a5cdd0', 33, 41.6, 26, 35) + path('#d0e8e2', 'M16 60L44 16L50 24L22 70Z');
const towels = () => rect(dk(WOOD, 0.2), 4, 0, 6, 112, 2) + rect(dk(WOOD, 0.2), 64, 0, 6, 112, 2) + [10, 46, 82].map((y) => rect(WOOD, 0, y, 74, 5, 2)).join('') + [[12, 10, 30, 40, '#e2ac48'], [40, 10, 22, 30, '#c2574a'], [14, 46, 46, 32, '#4f9a96']].map(([x, y, w, h, c]) => rect(dk(c, 0.24), x, y - 2, w, h, 2) + rect(c, x, y - 2, w * 0.86, h - 2, 2) + rect(lt(c, 0.45), x, y + h - 12, w * 0.86, 3)).join('') + [0, 1, 2].map((i) => move(22 + i * 15, 104, oval(dk(CREAM, 0.12), 0, 0, 7) + oval(CREAM, -0.6, -0.6, 6) + line(dk(CREAM, 0.3), 'M-3 0a3 3 0 1 1 3 3', 1.2))).join('') + rect(WOOD, 0, 110, 74, 5, 2);
const bamboo = () => { const roll = dice(21); return [[24, 8], [34, 0], [44, 16], [52, 30], [16, 34]].map(([x, top], i) => { const c = mix('#7fae5a', '#4f8a5e', i / 5); let a = rect(dk(c, 0.18), x, top, 5.4, 134 - top) + rect(c, x, top, 3.8, 134 - top); for (let y = top + 14; y < 126; y += 19) a += rect(lt(c, 0.4), x - 0.8, y, 7, 2); for (let k = 0; k < 9; k++) a += move(x + 2, top + roll(0, 62), leaf(k % 2 ? c : lt(c, 0.16), roll(13, 21), 3.2, (k % 2 ? 1 : -1) * roll(46, 118))); return a; }).join('') + drum('#5a4a5e', 10, 122, 50, 32, 4, 3) + rect(dk('#5a4a5e', 0.1), 7, 119, 56, 8, 2) + rect(lt('#5a4a5e', 0.3), 7, 119, 46, 2.6, 1); };
const lantern = () => rect(INK, 20, -4, 1.4, 16) + rect('#5a2f28', 11, 10, 20, 4, 1) + path(dk('#e2734f', 0.14), 'M10 14H32Q44 30 32 48H10Q-2 30 10 14Z') + path('#f0a05a', 'M11 14H27Q36 30 27 48H11Q0 30 11 14Z') + path('#ffdca0', 'M14 16H22Q26 31 22 46H14Q8 31 14 16Z') + [22, 30, 38].map((y) => line(dk('#e2734f', 0.3), `M${y === 30 ? 3.4 : 5} ${y}H${y === 30 ? 38.6 : 37}`, 0.9)).join('') + rect('#5a2f28', 11, 47, 20, 4, 1) + line('#c2473a', 'M21 51v12M19 58v8M23 58v8', 1.6);
const stool = () => leg(CEDAR, 6, 10, 26, 6, -2) + leg(CEDAR, 40, 10, 26, 6, 2) + block(CEDAR, 0, 5, 54, 8, 2) + move(16, 5, drum('#d9b07a', -10, -13, 21, 13, 2) + rect('#8a5a3a', -10, -9, 20, 2)) + move(40, 5, block('#f0c9c0', -7, -6, 14, 6, 2));

export default {
  shell: shell(wall, pebbles(), beams('#a8683f', '#7a4630', 570, 324, 5)),
  items: {
    window: [150, 100, windowed(150, 100, '#8a4f34', null, { cols: 3, rows: 1, hills: ['#5f8f8a', '#46716f'] })],
    lantern: [44, 68, lantern()],
    tub: [172, 108, tub(), 22],
    sink: [98, 140, sink()],
    mirror: [68, 86, glass()],
    towels: [76, 118, towels()],
    bamboo: [74, 156, bamboo(), 6],
    stool: [56, 40, stool(), 12],
    mat: [130, 80, rug(130, 80, '#e9e0c6', '#4f9a96', '#e2734f', 23)],
  },
};
