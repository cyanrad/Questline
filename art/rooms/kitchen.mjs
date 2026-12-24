import { CREAM, INK, block, dice, dk, drum, foliage, leaf, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD, rug, shade, windowed } from '../parts.mjs';
import { beams, cornice, papered, shell, skirting, tiles } from '../shell.mjs';

const WALL = '#e0ae57';
const TRIM = '#f0dfb9';
const BLUE = '#3d6f8e';
const RED = '#c24a3c';

const wall = (w, h) =>
  papered(WALL, w, h, 40, leaf(dk(WALL, 0.14), 7, 2.2, -50) + leaf(dk(WALL, 0.14), 7, 2.2, 50) + leaf(dk(WALL, 0.14), 8, 2.2, 0)) + `<svg x="0" y="150" width="${w}" height="106" overflow="hidden">${tiles('#dfe6d6', '#c9dccf', w, 106, 15, '#a9b8a6', 5)}${Array.from({ length: Math.ceil(w / 60) }, (_, i) => move(i * 60 + 22.5, 37.5, [0, 90, 180, 270].map((a) => leaf(BLUE, 6.4, 2.4, a + 45)).join('') + oval(RED, 0, 0, 1.4))).join('')}</svg>` + rect(TRIM, -4, 146, w + 8, 5) + rect(dk(TRIM, 0.3), -4, 150, w + 8, 2) + skirting(TRIM, w, h) + cornice(TRIM, w);

const pot = (c, x, y, w, h) => drum(c, x, y, w, h, 0.6, 3) + rect(dk(c, 0.2), x - 2, y - 2, w + 4, 3.6, 1.6) + line(dk(c, 0.3), `M${x + w} ${y + 4}h7`, 2.4) + line(dk(c, 0.3), `M${x} ${y + 4}h-7`, 2.4) + oval(INK, x + w / 2, y - 3.4, 2.2, 1.6);

const stove = () => {
  const c = '#3f7a78';
  return leg(INK, 8, 94, 8, 6) + leg(INK, 78, 94, 8, 6) + block(c, 0, 22, 92, 74, 3) + block('#4b3f44', -2, 16, 96, 8, 2) + rect(dk(c, 0.38), 10, 46, 66, 34, 4) + rect('#3a2230', 14, 50, 58, 25, 3) + path('#e8842f', 'M20 75q4 -14 10 -6q4 -12 10 -3q6 -12 11 1q6 -7 10 8Z') + path('#ffd06a', 'M28 75q3 -7 7 -2q4 -6 8 0q4 -4 7 2Z') + line(CREAM, 'M18 43h50', 3) + [16, 30, 58, 72].map((x) => oval('#d99a3d', x, 32, 4) + oval(lt('#d99a3d', 0.5), x - 1, 31, 1.4)).join('') + oval(CREAM, 44, 32, 5) + line(RED, 'M44 32l2 -3', 1.2) +
    rect(dk(c, 0.3), 14, 85, 58, 5, 1) + pot(RED, 12, 0, 27, 17) + move(66, 16, drum('#dfe6d6', -12, -18, 24, 18, 2, 5) + path('#dfe6d6', 'M12 -13q8 0 11 -8l-3 -1q-3 4 -8 4Z') + line(INK, 'M-8 -19q8 -12 16 0', 2.2) + oval(INK, 0, -19, 2));
};

const fridge = () => {
  const c = '#dc6a55';
  return leg(INK, 10, 164, 8, 5) + leg(INK, 66, 164, 8, 5) + path(dk(c, 0.3), 'M0 168V22Q0 0 22 0H62Q84 0 84 22V168Z') + path(c, 'M0 164V22Q0 0 22 0H58Q79 1 79 22V164Z') + path(lt(c, 0.36), 'M6 26Q6 6 24 5H44Q14 8 12 40V60H6Z') + rect(dk(c, 0.42), 0, 62, 82, 3) + rect('#f0dfb9', 64, 34, 5, 22, 2.4) + rect('#f0dfb9', 64, 74, 5, 36, 2.4) +
    move(18, 80, rect(CREAM, 0, 0, 24, 18) + path('#5f9a5a', 'M2 16l6 -8 5 5 4 -7 6 10Z') + oval('#e2ac48', 18, 4.6, 2.4) + oval(BLUE, 12, 0, 1.8)) + move(20, 108, rect('#e2ac48', 0, 0, 17, 21, 0) + [5, 9, 13].map((y) => line(INK, `M3 ${y}h11`, 0.9)).join('') + oval(RED, 8, 0, 1.8)) + rect('#f0dfb9', 26, 22, 24, 6, 2);
};

const counter = () => {
  const c = '#6f8f6a';
  return rect(dk(c, 0.5), 4, 86, 162, 8) + block(c, 0, 14, 170, 74, 2) + [6, 60, 114].map((x, i) => rect(dk(c, 0.26), x, 38, 48, 44, 1) + rect(lt(c, 0.08), x + 3, 41, 41, 37, 1) + rect(dk(c, 0.26), x, 21, 48, 13, 1) + rect(lt(c, 0.08), x + 3, 23, 41, 8, 1) + oval('#d99a3d', x + 24, 27, 2.2) + oval('#d99a3d', x + (i === 1 ? 8 : 40), 58, 2.2)).join('') + block(lt(WOOD, 0.12), -4, 8, 178, 8, 1.5) +
    move(24, 8, drum(CREAM, -11, -24, 22, 24, 1, 3) + rect(dk(WOOD, 0.1), -12, -27, 24, 5, 2) + rect(BLUE, -11, -15, 19, 3)) + move(48, 8, drum(CREAM, -8, -18, 16, 18, 1, 3) + rect(dk(WOOD, 0.1), -9, -21, 18, 4.6, 2) + rect(BLUE, -8, -11, 14, 2.4)) + move(92, 8, block(dk(WOOD, 0.1), -20, -4, 42, 4, 1.4) + path('#d29a55', 'M-15 -4Q-16 -17 0 -17Q17 -17 16 -4Z') + path('#edc383', 'M-12 -9Q-10 -16 0 -15.6Q4 -15.4 2 -14Q-8 -13 -12 -9Z') + [-6, 1, 8].map((x) => line('#8a5a3a', `M${x} -14.6q3 3 2 6`, 1.6)).join('')) + move(144, 8, drum('#8a5a3a', -8, -17, 16, 17, 1.4, 2) + line('#d9b07a', 'M-4 -16L-8 -37M0 -16V-40M4 -16L9 -35', 2.2) + oval('#d9b07a', -8.4, -38, 3, 5) + rect('#d9b07a', -2.6, -45, 5.4, 11, 1) + oval('#b9b3ad', 9.6, -37, 3.4, 5.4));
};

const table = () =>
  leg(WOOD, 24, 34, 46, 6, -7) + leg(WOOD, 112, 34, 46, 6, 7) + line(dk(WOOD, 0.3), 'M26 62h92', 3) + path(dk(WOOD, 0.36), 'M0 28Q0 40 20 40H122Q142 40 142 28Z') + path(WOOD, 'M0 26Q70 17 142 26Q142 35 122 35H20Q0 35 0 26Z') + path(RED, 'M22 23Q70 17 120 23L126 52l-9 -5 -8 6 -9 -6 -9 6 -10 -6 -10 6 -10 -6 -10 6 -9 -6 -9 6 -9 -6 -8 5Z') + path(lt(RED, 0.24), 'M22 23Q70 17 104 22L108 38Q60 34 19 40Z') + [30, 48, 66, 84, 102].map((x) => line(CREAM, `M${x} 22l${(x - 66) * 0.07} 26`, 1.4)).join('') + line(CREAM, 'M20 32Q70 25 121 32', 1.4) +
    move(70, 24, path(dk('#8fb8b5', 0.2), 'M-21 -10H21Q18 1 6 1H-6Q-18 1 -21 -10Z') + path('#8fb8b5', 'M-21 -10H15Q12 0 2 0H-6Q-18 0 -21 -10Z') + oval('#e2ac48', -8, -13, 6.6) + oval(RED, 4, -14, 6.6) + oval('#7fa64f', 12, -12, 5.6) + oval('#e8842f', -2, -18, 6) + leaf('#5f9a5a', 7, 2.4, 40));

const chair = () => {
  const c = '#3d6f8e';
  return leg(c, 5, 52, 44, 5, -3) + leg(c, 38, 52, 44, 5, 3) + line(dk(c, 0.3), 'M8 76h32', 2.6) + rect(c, 5, 0, 5, 56, 2) + rect(dk(c, 0.2), 38, 0, 5, 56, 2) + block(c, 3, 2, 42, 9, 3) + [15, 23, 31].map((x) => rect(dk(c, 0.12), x, 10, 3.6, 40)).join('') + rect(dk(c, 0.3), 0, 49, 49, 8, 3) + rect('#e2ac48', 2, 45, 44, 7, 3) + rect(lt('#e2ac48', 0.3), 4, 45.4, 36, 2, 1);
};

const pans = () => {
  const pan = (x, y, r, c) => line('#6b5650', `M${x} 9V${y}`, 1.2) + rect(INK, x - 1.6, y, 3.4, 13, 1) + oval(dk(c, 0.35), x, y + 13 + r, r) + oval(c, x - 1, y + 12 + r, r * 0.86) + oval(lt(c, 0.32), x - r * 0.3, y + 11 + r * 0.7, r * 0.3, r * 0.2);
  return rect(INK, 10, -4, 2, 13) + rect(INK, 128, -4, 2, 13) + rect(dk(WOOD, 0.2), 0, 6, 140, 5, 2) + pan(20, 16, 13, '#c8743c') + pan(54, 20, 10, '#4f5560') + pan(84, 14, 15, '#c8743c') + pan(120, 20, 10, '#8b8f94') + move(102, 12, tuft('#6a9a5a', 0, 0, 20, 2.4, 7, 30, 4), 'rotate(180)') + move(37, 12, tuft('#b0628a', 0, 0, 17, 2.4, 6, 26, 9), 'rotate(180)');
};

const spices = () => {
  const roll = dice(8);
  const jar = (x, y) => { const c = roll.pick([RED, '#e2ac48', '#5f9a5a', '#8a5a3a', '#e8842f', '#b0628a']); return rect(dk('#dfe6d6', 0.1), x, y - 13, 9, 13, 2) + rect(c, x + 0.8, y - 9, 6.6, 8.4, 1) + rect(dk(WOOD, 0.3), x + 0.6, y - 16, 7.6, 3.6, 1); };
  return [24, 54].map((y) => block(WOOD, 0, y, 92, 5, 1) + Array.from({ length: y === 24 ? 5 : 6 }, (_, i) => jar(5 + i * 12, y)).join('') + path(dk(WOOD, 0.3), `M8 ${y + 5}h6l-6 8ZM84 ${y + 5}h-6l6 8Z`)).join('') + move(78, 24, drum('#d9835a', -8, -13, 16, 13, 2) + tuft('#6a9a5a', 0, -12, 12, 3, 8, 70, 4)) + move(82, 54, tuft('#8fbf6a', 0, -9, 10, 2.6, 7, 70, 3) + drum(BLUE, -6, -10, 12, 10, 1));
};

const hanging = () => rect(INK, 26, -4, 1.6, 34) + shade(RED, 0, 26, 56, 26, 0.3) + oval('#fff3cf', 28, 53, 7, 3.4);

export default {
  shell: shell(wall, tiles('#c9694a', '#efd9ae', 570, 324, 27, '#7a4a3c', 3, 0.14), beams('#efdcb4', '#8f5f3c')),
  items: {
    window: [190, 124, windowed(190, 124, TRIM, null, { cols: 4, rows: 2 })],
    lamp: [56, 57, hanging()],
    stove: [98, 102, stove(), 6],
    fridge: [84, 170, fridge()],
    counter: [178, 96, counter(), 48],
    table: [142, 82, table(), 26],
    chair: [50, 98, chair()],
    pans: [142, 72, pans()],
    spices: [94, 68, spices()],
    mat: [170, 92, rug(170, 92, '#8fb8b5', BLUE, RED, 12)],
  },
};
