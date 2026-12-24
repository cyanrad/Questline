import { CREAM, INK, block, dice, dk, drum, foliage, leaf, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD } from '../parts.mjs';
import { shell } from '../shell.mjs';

const FRAME = '#e4e6cf';
const LEAF = '#4f9a5e';
const CLAY = '#d9835a';
const SKY = '#a9d3cf';

const glass = (w, h) => {
  const roll = dice(w);
  let art = rect(SKY, -4, -4, w + 8, h + 8) + path(lt(SKY, 0.5), `M0 60q${w * 0.2} -30 ${w * 0.4} -6t${w * 0.6} -14v50H0Z`) + path('#7fb59a', `M-4 170q${w * 0.2} -50 ${w * 0.42} -16t${w * 0.62} -20V${h}H-4Z`);
  for (let x = 10; x < w; x += 58) art += foliage(mix('#5f9f6a', '#3f7f6a', roll()), x + roll(-14, 14), 172 + roll(-22, 14), 36, 34, 12, 70, x + 3);
  const bar = (x, y, bw, bh) => rect(dk(FRAME, 0.34), x, y, bw, bh) + rect(FRAME, x, y, Math.max(bw - 2, 1.6), Math.max(bh - 2, 1.6));
  const bays = Math.round(w / 64);
  for (let i = 0; i <= bays; i++) art += bar((i * w) / bays - 3.4, -4, 7, 216);
  for (let i = 0; i < bays; i++) art += bar(((i + 0.5) * w) / bays - 1.6, 58, 3.6, 150);
  for (const y of [-2, 56, 130]) art += bar(-4, y, w + 8, y < 0 ? 9 : 5.4);
  art += rect('#8f5a48', -4, 206, w + 8, 70);
  for (let y = 210, j = 0; y < h; y += 10, j++) for (let x = -(j % 2) * 12; x < w; x += 24) art += rect(mix('#b8705a', roll() < 0.5 ? INK : CREAM, roll(0, 0.2)), x + 0.8, y, 22.6, 8.8, 0.8);
  return art + bar(-4, 203, w + 8, 8) + Array.from({ length: Math.round(w / 40) }, () => tuft(LEAF, roll(0, w), h + 1, roll(12, 24), 3, 7, 50, Math.floor(roll(1, 99)))).join('');
};

const stones = () => {
  const roll = dice(4);
  let art = rect('#5a7350', -4, -4, 578, 332);
  for (let y = 0, j = 0; y < 330; y += 27, j++) for (let x = -(j % 2) * 20 - 6; x < 570; ) { const w = roll(30, 52); art += rect(mix('#a8a08e', roll() < 0.5 ? INK : '#d9c79a', roll(0.02, 0.24)), x + 2, y + 2, w - 4, 23, 6); x += w; }
  for (let i = 0; i < 90; i++) art += oval(mix('#6f9a55', '#4f7a48', roll()), roll(0, 570), roll(0, 324), roll(1, 4), roll(0.8, 2.6));
  return art;
};

const roof = () => { let art = rect(SKY, -4, -4, 578, 332); for (let x = 0; x < 574; x += 57) art += rect(dk(FRAME, 0.34), x - 3, -4, 7, 332) + rect(FRAME, x - 3, -4, 5, 332); for (let y = 0; y < 330; y += 65) art += rect(dk(FRAME, 0.34), -4, y, 578, 5) + rect(FRAME, -4, y, 578, 3.4); return art; };

const clay = (x, y, w, h, c = CLAY) => drum(c, x + 2, y + 5, w - 4, h - 5, w * 0.1, 2) + rect(dk(c, 0.2), x, y, w, 8, 2) + rect(lt(c, 0.24), x, y, w * 0.86, 3, 1.5);

const lemon = () => {
  const roll = dice(15);
  return line('#7a5236', 'M52 118Q48 96 53 70M52 92Q40 78 34 64M53 84Q64 72 70 60', 5.6) + foliage(LEAF, 52, 44, 47, 42, 14, 260, 3) + Array.from({ length: 13 }, () => { const [a, d] = [roll(0, 6.28), Math.sqrt(roll(0.05, 0.85))]; return move(52 + Math.cos(a) * 42 * d, 46 + Math.sin(a) * 36 * d, oval(dk('#f0c23f', 0.2), 0.6, 0.8, 4.6, 5.6) + oval('#f0c23f', 0, 0, 4, 5) + oval(CREAM, -1.4, -1.8, 1.1)); }).join('') + clay(28, 114, 48, 40, '#4f86a0');
};

const cacti = () => {
  const c = '#5a9a62';
  const ridged = (x, y, w, h, k = c) => rect(dk(k, 0.24), x, y, w, h, w / 2) + rect(k, x, y, w * 0.8, h, w * 0.4) + [0.28, 0.5].map((t) => line(lt(k, 0.32), `M${x + w * t} ${y + w * 0.4}V${y + h - 4}`, 1.1)).join('');
  return block(WOOD, 0, 78, 112, 7, 1) + leg(WOOD, 8, 84, 44, 6) + leg(WOOD, 98, 84, 44, 6) + block(dk(WOOD, 0.14), 6, 108, 100, 5, 1) + ridged(12, 16, 17, 48) + ridged(2, 32, 9, 20) + rect(c, 6, 44, 12, 7, 3) + ridged(29, 24, 9, 20) + rect(c, 24, 38, 10, 7, 3) + clay(6, 60, 30, 19) + oval(dk('#7aa84a', 0.2), 56, 54, 14, 13) + oval('#7aa84a', 54, 53, 12, 12) + [46, 52, 58].map((x) => line(lt('#7aa84a', 0.4), `M${x} 44Q${x - 2} 54 ${x} 64`, 1.1)).join('') + move(55, 41, [0, 60, 120, 180, 240, 300].map((a) => leaf('#e2608a', 7, 2.6, a)).join('') + oval('#f0c23f', 0, 0, 1.8)) + clay(42, 62, 28, 17, '#e2ac48') + ridged(82, 34, 13, 32, '#3f8a72') + path('#3f8a72', 'M84 44Q70 42 72 28q6 -2 6 4q0 7 8 6ZM94 52q14 -2 12 -16q-6 -2 -6 4q0 7 -8 6Z') + clay(76, 62, 26, 17, '#8f6fa0') + move(30, 108, tuft('#6fa87a', 0, -11, 14, 4, 9, 76, 2) + drum(CREAM, -8, -12, 16, 12, 1.4)) + move(76, 108, drum('#5f8a8f', -10, -16, 20, 16, 1, 2) + line('#5f8a8f', 'M10 -11l11 -7M-10 -13q-9 4 -1 11', 2.6) + rect('#5f8a8f', 18, -21, 7, 4, 1));
};

const fountain = () => {
  const s = '#b5b8ab';
  return drum(s, 6, 86, 120, 28, 5, 4) + oval(dk(s, 0.2), 66, 86, 64, 9) + oval('#6fb3b8', 66, 86, 57, 6.6) + drum(s, 57, 46, 18, 40, -3, 2) + path(dk(s, 0.24), 'M32 38H100Q92 54 74 55H58Q40 54 32 38Z') + path(s, 'M32 38H92Q84 52 68 53H58Q40 52 32 38Z') + oval(dk(s, 0.12), 66, 38, 35, 5) + oval('#6fb3b8', 66, 38, 30, 3.4) + drum(s, 62, 16, 9, 20, -1.4, 1) + oval(s, 66, 15, 9, 4) + [['M66 12Q52 -4 42 32', 2.4], ['M66 12Q80 -4 90 32', 2.4], ['M66 12Q60 -10 54 30', 1.6], ['M66 12Q72 -10 78 30', 1.6], ['M36 42Q24 54 22 82', 2.4], ['M96 42Q108 54 110 82', 2.4]].map(([d, w]) => line('#c5e6e2', d, w)).join('') + [[30, 88], [96, 89], [70, 90]].map(([x, y]) => oval('#5f9a5a', x, y, 8, 2.2) + move(x, y - 2, [-40, 0, 40].map((a) => leaf('#f0a0b0', 6, 2.6, a)).join(''))).join('');
};

const bench = () => leg('#4f6f66', 8, 44, 34, 6) + leg('#4f6f66', 118, 44, 34, 6) + line('#4f6f66', 'M8 50Q-4 38 8 28M126 50Q138 38 126 28', 4) + [2, 14, 26].map((y, i) => block(mix(WOOD, CREAM, i * 0.06), 4, y, 126, 8.6, 2)).join('') + block(WOOD, 0, 42, 134, 7, 2) + rect(dk(WOOD, 0.36), 2, 49, 130, 3) + move(26, 42, block('#b23f3f', -10, -5, 24, 5, 1) + path('#e9d6b0', 'M-9 -10h19q8 2 0 5h-19Z'));

const baskets = () => {
  const one = (x, y, c, seed) => { const roll = dice(seed); return line(INK, `M${x} -4V${y - 16}M${x} ${y - 16}L${x - 15} ${y}M${x} ${y - 16}L${x + 15} ${y}`, 1.1) + Array.from({ length: 12 }, (_, i) => { const px = x - 17 + i * 3.1; const long = roll(12, 34); return line(dk(LEAF, 0.1), `M${px} ${y + 2}q${roll(-5, 5)} ${long * 0.5} ${roll(-3, 3)} ${long}`, 1.3) + [0.35, 0.6, 0.85, 1].map((t) => move(px + roll(-2, 2), y + 2 + long * t, leaf(roll() < 0.5 ? LEAF : lt(LEAF, 0.2), 5.4, 2.6, roll(120, 240)))).join(''); }).join('') + path(dk('#a8713f', 0.2), `M${x - 17} ${y}h34q-3 17 -17 17t-17 -17Z`) + path('#a8713f', `M${x - 17} ${y}h29q-3 14 -14 14.4t-15 -14.4Z`) + foliage(LEAF, x, y - 5, 18, 7, 8, 34, seed) + Array.from({ length: 7 }, () => oval(c, x + roll(-15, 15), y + roll(-11, 1), 2.8)).join(''); };
  return one(24, 34, '#e2608a', 5) + one(74, 50, '#f0c23f', 8) + one(124, 30, '#c9a5e0', 13);
};

const barrow = () => oval(INK, 20, 48, 13) + oval('#8b95a0', 20, 48, 7) + line(WOOD, 'M20 48L60 34L112 28', 4) + leg('#4f6f66', 76, 34, 28, 5) + path(dk('#c2473a', 0.3), 'M22 12H96L82 40H38Z') + path('#c2473a', 'M22 12H90L77 37H37Z') + rect(lt('#c2473a', 0.3), 22, 12, 70, 3, 1) + foliage(LEAF, 58, 5, 34, 11, 10, 70, 6) + [[34, 2, '#e2608a'], [46, -4, '#f0c23f'], [58, 0, '#e2608a'], [70, -5, '#c9a5e0'], [82, 2, '#f0c23f'], [50, 6, '#c9a5e0'], [74, 6, '#e2608a']].map(([x, y, c]) => move(x, y, [0, 72, 144, 216, 288].map((a) => leaf(c, 6, 2.6, a)).join('') + oval(CREAM, 0, 0, 1.7))).join('');

const sunflowers = () => [[20, 26, 15], [46, 10, 17], [70, 32, 13]].map(([x, y, r], i) => line(dk(LEAF, 0.1), `M${46 + (x - 46) * 0.3} 96Q${x + (i - 1) * -3} 60 ${x} ${y}`, 3) + move(x + (46 - x) * 0.24, 62, leaf(LEAF, 18, 6, i % 2 ? 60 : -60))+ move(x, y, Array.from({ length: 14 }, (_, k) => leaf(k % 2 ? '#f0b53a' : '#e8962f', r, r * 0.26, k * 25.7)).join('') + oval('#5a3428', 0, 0, r * 0.45) + oval('#7a4a30', -1, -1, r * 0.3))).join('') + clay(26, 92, 40, 34, '#7d9a6a');

export default {
  shell: shell(glass, stones(), roof()),
  items: {
    lemon: [106, 156, lemon()],
    cacti: [114, 130, cacti()],
    fountain: [134, 116, fountain(), 8],
    bench: [136, 80, bench()],
    baskets: [150, 88, baskets()],
    barrow: [114, 64, barrow(), 12],
    sunflowers: [92, 128, sunflowers(), 10],
  },
};
