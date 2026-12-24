import { CREAM, INK, block, books, cushion, dice, dk, drum, leaf, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD, framed, landscape, rug, shade, windowed } from '../parts.mjs';
import { beams, cornice, herringbone, papered, shell, wainscot } from '../shell.mjs';

const WALL = '#7d3440';
const OAK = '#7a4a30';
const GOLD = '#d99a3d';

const damask = [0, 72, 144, 216, 288].map((a) => leaf(lt(WALL, 0.14), 10, 3.4, a)).join('') + leaf(lt(WALL, 0.14), 17, 2.4, 0) + leaf(lt(WALL, 0.14), 17, 2.4, 180) + oval(GOLD, 0, 0, 1.5);
const wall = (w, h) => papered(WALL, w, h, 40, damask) + wainscot(OAK, w, h, 88, 52) + cornice(OAK, w);

const tall = () => {
  const rows = [14, 58, 102, 146];
  return rect(dk(OAK, 0.6), 4, 8, 142, 206) + rows.map((y, i) => books(9, y + 38, i === 1 ? 88 : 132, 31, 21 + i * 13)).join('') + move(122, 96, drum(GOLD, -9, -7, 18, 7, 3) + oval('#4a7fa0', 0, -18, 12) + path('#6aa06a', 'M-8 -24q7 -6 12 0t-4 9q-9 1 -8 -9ZM3 -12q6 -2 5 3q-4 3 -5 -3Z') + line(GOLD, 'M-11 -27Q-20 -8 0 -5', 1.8)) +
    rows.map((y) => rect(dk(OAK, 0.32), 3, y + 38, 144, 6) + rect(lt(OAK, 0.1), 3, y + 38, 144, 2.8)).join('') + block(OAK, 0, 188, 150, 34, 1) + [8, 78].map((x) => rect(dk(OAK, 0.34), x, 195, 60, 20, 1) + rect(lt(OAK, 0.05), x + 2.4, 197.4, 54, 14, 1) + oval(GOLD, x + 29, 204, 2.4)).join('') + rect(OAK, 0, 4, 9, 218) + rect(dk(OAK, 0.25), 141, 4, 9, 218) + block(lt(OAK, 0.06), -5, 0, 160, 11, 1.4) + path(lt(OAK, 0.02), 'M50 0Q75 -14 100 0Z') + oval(GOLD, 75, -4, 3);
};

const ladder = () => line(dk(WOOD, 0.3), 'M36 3L48 206', 5) + line(WOOD, 'M12 3L0 206', 5) + Array.from({ length: 9 }, (_, i) => { const y = 18 + i * 21; return line(i % 2 ? WOOD : dk(WOOD, 0.14), `M${11 - y * 0.055} ${y}L${37 + y * 0.055} ${y}`, 4.2); }).join('');

const fireplace = () => {
  const s = '#b9a48c';
  const roll = dice(6);
  let stones = '';
  for (let y = 24, j = 0; y < 122; y += 16, j++) for (let x = -(j % 2) * 13; x < 150; x += 26) stones += rect(mix(s, roll() < 0.5 ? INK : CREAM, roll(0.04, 0.24)), x + 1, y + 1, 24, 14, 3);
  return `<svg x="0" y="22" width="150" height="102" viewBox="0 22 150 102">${rect(dk(s, 0.5), 0, 22, 150, 102)}${stones}</svg>` + path('#2a1420', 'M34 124V74Q36 48 75 47Q114 48 116 74V124Z') + path('#4a1f26', 'M42 124V78Q46 56 75 55Q104 56 108 78V124Z') + path('#d9482f', 'M48 118q2 -22 13 -30q0 9 6 10q1 -18 14 -30q-1 16 9 20q3 -6 2 -12q12 14 11 42Z') + path('#f0922f', 'M56 118q2 -14 9 -19q1 8 6 8q2 -14 10 -22q0 14 9 18q5 5 4 15Z') + path('#ffdc7a', 'M66 118q1 -9 6 -12q2 5 5 4q2 -8 6 -11q1 10 6 13q1 4 0 6Z') + line('#5a3428', 'M46 118L104 112', 8) + line('#7a4a30', 'M50 111L102 119', 7) + oval('#e9c59a', 102, 119, 3) +
    block(OAK, -8, 12, 166, 12, 2) + rect(dk(s, 0.4), -4, 122, 158, 7, 2) + move(20, 12, drum(GOLD, -4, -6, 8, 6, 1) + rect(CREAM, -2.4, -22, 5, 16, 1) + path('#f0922f', 'M0 -31q5 6 0 9q-5 -3 0 -9Z')) + move(34, 12, drum(GOLD, -4, -5, 8, 5, 1) + rect(CREAM, -2.4, -15, 5, 10, 1) + path('#f0922f', 'M0 -24q5 6 0 9q-5 -3 0 -9Z')) + move(75, 12, block(dk(OAK, 0.1), -15, -26, 30, 26, 3) + oval(CREAM, -1, -14, 9) + line(INK, 'M-1 -14v-6M-1 -14l4 2', 1.4)) + move(122, 12, tuft('#5f8a55', 0, -13, 18, 3.4, 9, 70, 6) + drum('#3f7f7a', -9, -14, 18, 14, 3, 2));
};

const wing = () => {
  const c = '#2f6a5c';
  return leg(OAK, 14, 98, 12, 6, -2) + leg(OAK, 72, 98, 12, 6, 2) + path(dk(c, 0.28), 'M10 80V20Q12 0 46 0Q80 0 82 20V80Z') + path(c, 'M12 80V22Q15 4 44 4Q72 4 74 22V80Z') + [18, 34, 50].map((y, j) => [28, 44, 60].map((x) => oval(dk(c, 0.45), x + (j % 2 ? 7 : 0) - 3, y, 1.7)).join('')).join('') + path(dk(c, 0.1), 'M10 16Q-2 26 4 52L16 58Q20 30 10 16Z') + path(dk(c, 0.36), 'M82 16Q95 26 89 52L77 58Q73 30 82 16Z') + line(lt(c, 0.4), 'M24 10q20 -8 40 -1', 2.4) + rect(dk(c, 0.36), 10, 82, 74, 18, 4) + rect(c, 10, 82, 68, 13, 4) + rect(lt(c, 0.12), 17, 66, 56, 18, 7) + rect(lt(c, 0.36), 21, 67, 46, 4, 2) + [[0, 0], [74, 1]].map(([x, f]) => path(dk(c, f ? 0.36 : 0.22), `M${x} 60q1 -10 9 -10t10 10v38h-19Z`) + path(c, `M${x} 60q1 -9 8 -9t8 9v34h-16Z`) + oval(lt(c, 0.3), x + 8, 59, 4.6)).join('') + cushion('#c0583a', 30, 44, 30, 26, -7);
};

const desk = () =>
  [0, 98].map((x) => block(OAK, x, 28, 46, 52, 2) + [33, 48, 63].map((y) => rect(dk(OAK, 0.34), x + 5, y, 34, 12.4, 1) + rect(lt(OAK, 0.08), x + 7, y + 2, 28, 7.6, 1) + oval(GOLD, x + 21, y + 6, 2)).join('')).join('') + rect(dk(OAK, 0.6), 46, 30, 52, 10) + block(lt(OAK, 0.06), -5, 20, 154, 10, 2) + rect('#2f6a5c', 34, 19, 74, 3, 1) + move(22, 20, rect(GOLD, -1.6, -24, 3.4, 24) + oval(GOLD, 0, -1, 10, 2.6) + path('#2f8a6a', 'M-17 -22Q-15 -36 0 -36Q15 -36 17 -22Z') + path(lt('#2f8a6a', 0.45), 'M-13 -24Q-11 -33 0 -33.4Q-6 -30 -7 -24Z')) + move(72, 19, path(CREAM, 'M-20 0Q-10 -6 0 -1Q10 -6 20 0V2.4H-20Z') + line(dk(CREAM, 0.4), 'M0 -1V2', 1)) + move(114, 19, block('#b5473c', -10, -5, 24, 5, 1) + block(GOLD, -8, -10, 20, 5, 1) + block('#4a5a8f', -10, -14.6, 22, 4.6, 1)) + move(54, 18, drum(INK, -4, -7, 8, 7, 1) + leaf('#e9d6b0', 24, 3.4, 24));

const globe = () => leg(OAK, 14, 74, 26, 5, -8) + leg(OAK, 42, 74, 26, 5, 8) + leg(dk(OAK, 0.2), 28, 74, 24, 5) + oval(dk(OAK, 0.3), 30, 73, 26, 5) + oval(OAK, 30, 71.4, 26, 4.4) + line(dk(GOLD, 0.2), 'M30 2A32 32 0 0 1 30 70', 3.4) + oval(dk('#3f7f9a', 0.3), 30, 37, 28) + oval('#3f7f9a', 28.6, 36, 26) + path('#8fae5e', 'M8 24q8 -14 20 -12q8 4 2 10t-6 14q-6 8 -10 -2q-8 0 -6 -10ZM34 34q10 -8 18 -2q4 12 -6 20q-10 2 -10 -8q-6 -4 -2 -10ZM20 52q8 -4 10 2q-2 6 -8 5Z') + path(lt('#3f7f9a', 0.36), 'M9 30Q13 16 25 12Q16 20 14 32Z');

const candles = () => rect(INK, 45, -4, 2, 30) + oval(GOLD, 46, 28, 5) + line(GOLD, 'M46 30Q8 34 10 52M46 30Q84 34 82 52M46 30V56M46 34Q28 40 28 56M46 34Q64 40 64 56', 3) + [10, 28, 46, 64, 82].map((x, i) => { const y = i % 4 === 0 ? 52 : 56; return drum(GOLD, x - 5, y, 10, 4, 2) + rect(CREAM, x - 2, y - 10, 4, 10, 1) + path('#ffd06a', `M${x} ${y - 19}q4.6 6 0 9q-4.6 -3 0 -9Z`); }).join('');

export default {
  shell: shell(wall, herringbone('#7d4b31', 570, 324, 30, 4), beams('#5b3a30', '#3f2a28')),
  items: {
    window: [150, 164, windowed(150, 164, OAK, '#3a5a55', { cols: 2, rows: 3, hills: ['#5b7a6a', '#40625c'] })],
    chandelier: [92, 64, candles()],
    bookcase: [160, 224, tall(), 12],
    ladder: [50, 210, ladder()],
    fireplace: [170, 130, fireplace(), 20],
    wing: [94, 112, wing()],
    desk: [150, 82, desk(), 18],
    globe: [62, 100, globe()],
    portrait: [84, 64, framed(84, 64, GOLD, landscape('#d9b98a', '#c0583a', '#3a4a3f', '#6f8a6a'), '#5b3a30', 6)],
    rug: [260, 170, rug(260, 170, '#a8433f', '#2f4a5c', '#e2ac48', 9)],
  },
};
