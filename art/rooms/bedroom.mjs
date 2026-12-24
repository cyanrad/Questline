import { CREAM, INK, block, books, cushion, dice, dk, drum, leaf, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD, rug, shade, windowed } from '../parts.mjs';
import { beams, cornice, papered, planks, shell, skirting, wainscot } from '../shell.mjs';

const WALL = '#5a6c9e';
const TRIM = '#d8d0dc';
const star = (c, x, y, r, turn = 0) => move(x, y, path(c, `M0 ${-r}Q${r * 0.16} ${-r * 0.16} ${r} 0Q${r * 0.16} ${r * 0.16} 0 ${r}Q${-r * 0.16} ${r * 0.16} ${-r} 0Q${-r * 0.16} ${-r * 0.16} 0 ${-r}Z`), `rotate(${turn})`);

const wall = (w, h) => papered(WALL, w, h, 46, star('#e9c878', 0, 0, 4.4) + star(lt(WALL, 0.24), 20, 12, 2.6, 20)) + wainscot('#7a84b0', w, h, 70, 60) + cornice(TRIM, w);

const bed = () => {
  const [q, s] = ['#c65f6b', '#f0dcc4'];
  return leg(WOOD, 6, 96, 12, 8) + leg(WOOD, 176, 96, 12, 8) + path(dk(WOOD, 0.34), 'M0 96V24Q2 2 30 6Q96 -10 160 6Q188 2 190 24V96Z') + path(WOOD, 'M2 94V25Q5 6 30 10Q94 -5 156 10Q180 7 183 25V94Z') + [30, 62, 94, 126, 158].map((x) => rect(dk(WOOD, 0.2), x - 10, 18, 20, 36, 8) + rect(dk(WOOD, 0.06), x - 8, 20.5, 14, 32, 6)).join('') +
    cushion(s, 18, 34, 66, 32, -3) + cushion(s, 104, 34, 66, 32, 3) + cushion('#e2ac48', 74, 40, 42, 28, 2) + path(dk(q, 0.34), 'M2 96V70Q4 60 18 61Q95 52 172 61Q186 60 188 70V96Z') + path(q, 'M2 92V70Q4 62 18 63Q95 54 168 63Q180 62 181 70V92Z') +
    path(lt(s, 0.1), 'M4 74Q95 60 182 74V66Q178 60 168 60Q95 51 20 60Q6 60 4 66Z') + Array.from({ length: 7 }, (_, i) => Array.from({ length: 2 }, (_, j) => { const [x, y] = [18 + i * 25 + j * 11, 78 + j * 9]; return star(j ? '#f3b7a0' : '#e2ac48', x, y, 4.6, 45); }).join('')).join('') + path('#3f7f7a', 'M118 72q30 -6 62 0l4 24q-34 6 -70 0Z') + [77, 83, 89].map((y) => line(lt('#3f7f7a', 0.4), `M117 ${y}q32 -5 65 0`, 1.6)).join('');
};

const nightstand = () => block('#8a5a3a', 0, 0, 48, 46, 2) + [[6, 7], [6, 25]].map(([x, y]) => rect(dk('#8a5a3a', 0.34), x, y, 34, 14, 1) + rect(lt('#8a5a3a', 0.08), x + 2, y + 2, 28, 9.4, 1) + oval('#d99a3d', 23, y + 7, 2)).join('') + leg('#8a5a3a', 5, 45, 10, 5) + leg('#8a5a3a', 38, 45, 10, 5) +
  move(26, 0, drum('#c65f6b', -8, -17, 16, 17, 3, 5) + shade('#f3dcae', -17, -42, 34, 25)) + move(6, 0, block('#3f7f7a', -3, -4, 17, 4, 1));

const wardrobe = () => {
  const c = '#7f9a86';
  return leg(c, 6, 178, 10, 8) + leg(c, 92, 178, 10, 8) + block(c, 0, 10, 106, 170, 2) + path(dk(c, 0.2), 'M-3 12Q53 -12 109 12V16H-3Z') + path(lt(c, 0.14), 'M-3 11Q50 -12 101 11V13H-3Z') + [5, 54].map((x) => rect(dk(c, 0.3), x, 22, 44, 112, 1) + rect(lt(c, 0.06), x + 3, 25, 37, 105, 1) + move(x + 21, 78, [0, 60, 120, 180, 240, 300].map((a) => leaf('#c65f6b', 13, 4.6, a)).join('') + oval('#e2ac48', 0, 0, 3.6) + tuft('#4b7f5e', 0, 40, 26, 3.6, 5, 32, x))).join('') + oval('#d99a3d', 46, 82, 2.6) + oval('#d99a3d', 58, 82, 2.6) + rect(dk(c, 0.3), 5, 142, 93, 28, 1) + rect(lt(c, 0.04), 8, 145, 85, 21, 1) + oval('#d99a3d', 34, 156, 2.4) + oval('#d99a3d', 70, 156, 2.4);
};

const mirror = () => leg('#d99a3d', 6, 118, 26, 5, -6) + leg('#d99a3d', 46, 118, 26, 5, 6) + path(dk('#d99a3d', 0.32), 'M0 140V34Q2 0 29 0Q57 0 58 34V140Z') + path('#d99a3d', 'M1 138V34Q4 3 28 3Q52 3 53 34V138Z') + path('#9fc3cf', 'M7 133V35Q9 9 28 9Q47 9 48 35V133Z') + path('#c9e2df', 'M12 90L40 26L46 40L18 112ZM20 126L46 66V82L30 126Z') + path('#7fa3b8', 'M7 133V112Q30 120 48 104V133Z');

const lights = () => {
  const wire = 'M0 4Q40 34 80 12T160 14T240 6';
  const at = [[12, 12], [30, 20], [50, 22], [70, 17], [92, 9], [112, 15], [134, 19], [156, 15], [178, 10], [200, 13], [222, 11]];
  return line(INK, wire, 1.2) + at.map(([x, y], i) => { const c = ['#e2ac48', '#c65f6b', '#8fb8b5', '#f0dcc4'][i % 4]; return line(INK, `M${x} ${y - 3}v5`, 1.6) + path(dk(c, 0.1), `M${x - 3.4} ${y + 1}h6.8q1.6 8 -3.4 11q-5 -3 -3.4 -11Z`) + path(lt(c, 0.5), `M${x - 2} ${y + 3}h3q0.6 4 -1.4 6q-2 -2 -1.6 -6Z`); }).join('');
};

const chest = () => {
  const c = '#a8663a';
  return path(dk(c, 0.3), 'M0 20Q0 0 20 0H76Q96 0 96 20V54H0Z') + path(c, 'M0 20Q0 0 20 0H72Q90 1 90 20V50H0Z') + path(lt(c, 0.24), 'M4 18Q5 4 20 3H70Q20 6 14 18Z') + rect(dk(c, 0.4), 0, 20, 96, 3.4) + [14, 74].map((x) => rect('#d99a3d', x, 0, 7, 52)).join('') + block('#d99a3d', 40, 16, 14, 14, 2) + oval(INK, 46, 22, 2) + rect(INK, 45.2, 22, 1.8, 5) + move(48, -1, path('#d8d0dc', 'M-26 1q26 -12 52 0Z') + path('#8f6fa0', 'M-24 1q12 -9 24 -5t24 5Z'));
};

const bear = () => {
  const c = '#a8713f';
  return oval(dk(c, 0.16), 13, 54, 10, 7) + oval(dk(c, 0.16), 41, 54, 10, 7) + oval(dk(c, 0.2), 28, 42, 18, 17) + oval(c, 26, 41, 16, 16) + oval(lt(c, 0.36), 26, 43, 9, 10) + oval(c, 7, 37, 5.6, 10) + oval(dk(c, 0.16), 48, 37, 5.6, 10) + oval(c, 13, 6, 6.6) + oval(dk(c, 0.12), 41, 6, 6.6) + oval(lt(c, 0.36), 13, 6.6, 3.2) + oval(lt(c, 0.36), 41, 6.6, 3.2) + oval(dk(c, 0.14), 28, 17, 17, 15) + oval(c, 26.6, 16, 15.6, 14) + oval(lt(c, 0.42), 27, 21, 7, 5.6) + oval(INK, 27, 18.6, 2.6, 1.9) + oval(INK, 19.6, 14, 1.7) + oval(INK, 34.4, 14, 1.7) + path('#c65f6b', 'M27 32l-9 -4v9ZM27 32l9 -4v9Z') + oval(dk('#c65f6b'), 27, 32, 2.2) + oval(lt(c, 0.36), 12, 55, 5, 3.6) + oval(lt(c, 0.36), 42, 55, 5, 3.6);
};

export default {
  shell: shell(wall, planks('#8f5b3d', 570, 324, 22, 9), beams('#cfc6d8', null)),
  items: {
    window: [176, 140, windowed(176, 140, TRIM, '#8f6fa0', { cols: 2, rows: 2, hills: ['#4a6f7c', '#38556a'] })],
    bed: [190, 108, bed(), 4],
    nightstand: [48, 56, nightstand(), 42],
    wardrobe: [112, 188, wardrobe()],
    mirror: [60, 146, mirror()],
    lights: [240, 34, lights()],
    chest: [98, 56, chest(), 8],
    bear: [56, 62, bear()],
    rug: [190, 150, rug(190, 150, '#d8d0dc', '#8f6fa0', '#e2ac48', 5, true)],
  },
};
