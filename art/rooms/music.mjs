import { CREAM, INK, block, books, dice, dk, drum, leaf, leg, line, lt, mix, move, oval, path, rect } from '../ink.mjs';
import { WOOD, rug, shade, windowed } from '../parts.mjs';
import { beams, cornice, herringbone, shell, wainscot } from '../shell.mjs';

const WALL = '#c4803c';
const TRIM = '#ecd9b2';
const GOLD = '#dfa33f';
const wall = (w, h) => { let art = rect(WALL, -4, -4, w + 8, h + 8); for (let x = 0; x < w; x += 24) art += rect(lt(WALL, 0.16), x, 0, 11, h) + line(dk(WALL, 0.2), `M${x + 17.5} 0V${h}`, 1.2); return art + wainscot('#5d3f4c', w, h, 78, 50) + cornice(TRIM, w); };

const piano = () => {
  const c = '#2d2634';
  return [26, 150].map((x) => leg(c, x, 62, 48, 8)).join('') + leg(c, 96, 66, 40, 5) + line(GOLD, 'M92 104h16', 2.4) + path(dk(c, 0.5), 'M150 -22L176 44H40L20 -20Q80 -46 150 -22Z') + path(lt(c, 0.1), 'M146 -20L170 42H44L26 -18Q82 -40 146 -20Z') + line(GOLD, 'M132 42L122 10', 1.6) + path(c, 'M0 40H182Q186 40 186 46V66H0Z') + path(lt(c, 0.24), 'M0 40H180V43.4H0Z') + rect('#a8433f', 8, 48, 168, 3) + rect(CREAM, 8, 51, 168, 9) + Array.from({ length: 27 }, (_, i) => (i % 7 === 2 || i % 7 === 6 ? '' : rect(INK, 12 + i * 6.1, 51, 3.4, 5.6))).join('') + Array.from({ length: 27 }, (_, i) => rect('#b9a88c', 8 + i * 6.2, 51, 0.6, 9)).join('') + path(CREAM, 'M70 40L74 20H112L116 40Z') + [26, 31, 36].map((y) => line('#8a7a68', `M78 ${y}h30`, 0.9)).join('') + [82, 90, 99, 104].map((x, i) => oval(INK, x, 27 + (i % 3) * 4, 1.5)).join('');
};

const cello = () => {
  const c = '#a8532e';
  return line(INK, 'M30 142V156', 2) + rect('#3a2430', 26.4, 14, 7, 66) + path(dk(c, 0.2), 'M23 4h14l-2 14h-10Z') + oval(dk(c, 0.3), 30, 3, 4) + [[20, 8], [20, 14], [38, 8], [38, 14]].map(([x, y]) => rect(INK, x, y, 4, 2, 1)).join('') + path(dk(c, 0.3), 'M30 58Q50 56 50 74Q50 84 44 90Q42 96 52 106Q64 124 52 136Q42 146 30 146Q16 146 8 136Q-4 124 8 106Q18 96 16 90Q10 84 10 74Q10 56 30 58Z') + path(c, 'M28 60Q46 59 46 74Q46 84 40 90Q38 97 47 107Q58 123 47 134Q38 143 28 143Q17 143 10 134Q0 123 11 107Q20 97 18 90Q13 84 13 74Q13 59 28 60Z') + line(INK, 'M16 98q-6 8 0 16M43 98q6 8 0 16', 2) + rect('#3a2430', 24, 72, 12, 26, 1) + rect(lt(c, 0.5), 18, 110, 24, 3.4, 1) + path('#3a2430', 'M25 118h10l-2 18h-6Z') + [26.6, 29, 31.4, 33.6].map((x) => line(CREAM, `M${x} 14V122`, 0.5)).join('') + line(lt(c, 0.4), 'M17 70Q18 63 26 63', 2);
};

const drums = () => {
  const c = '#b23f3f';
  const cymbal = (x, y, r, turn) => line('#8b95a0', `M${x} ${y}V96`, 1.8) + move(x, y, oval(dk(GOLD, 0.24), 0, 1, r, 3.4) + oval(GOLD, -1, 0, r * 0.94, 2.6) + oval(lt(GOLD, 0.5), -r * 0.3, -0.6, r * 0.4, 0.9), `rotate(${turn})`);
  return cymbal(12, 24, 20, -8) + cymbal(128, 18, 22, 9) + drum(c, 34, 22, 32, 22, 1) + oval(CREAM, 50, 22, 16, 4) + drum(c, 72, 22, 32, 22, 1) + oval(CREAM, 88, 22, 16, 4) + drum(c, 100, 52, 36, 40, 1) + oval(CREAM, 118, 52, 18, 4.6) + drum('#d9c39a', 2, 52, 32, 16, 1) + oval(CREAM, 18, 52, 16, 4) + line('#8b95a0', 'M18 68V84M18 84L6 97M18 84L30 97', 2) + oval(dk(c, 0.36), 70, 68, 31) + oval(c, 69, 67, 29) + oval(CREAM, 69, 67, 25) + move(69, 67, path(c, 'M0 -12L3.4 -4L12 -4L5.4 1.6L8 10L0 5L-8 10L-5.4 1.6L-12 -4L-3.4 -4Z')) + [104, 116, 130].map((x) => rect('#8b95a0', x, 60, 1.8, 26)).join('') + line('#8b95a0', 'M46 92L38 98M92 92L100 98', 2.6) + line('#edc383', 'M10 50L34 40M12 47L38 47', 2);
};

const gramophone = () => path(dk(GOLD, 0.36), 'M34 60Q30 36 48 30L82 0Q96 16 88 44L52 42Q42 46 44 60Z') + path(GOLD, 'M36 60Q33 38 50 32L80 4Q88 20 82 40L50 40Q40 44 41 60Z') + oval(dk(GOLD, 0.5), 84, 22, 8, 23) + oval(lt(GOLD, 0.36), 83, 22, 5.4, 19) + oval('#7a4a30', 84.6, 23, 2.6, 9) + block('#8a4f30', 2, 62, 66, 22, 2) + rect(lt('#8a4f30', 0.2), 9, 68, 48, 9, 1) + rect(dk('#8a4f30', 0.2), -2, 82, 74, 6, 2) + oval(INK, 32, 61, 26, 4.4) + oval('#b23f3f', 32, 60.6, 7, 1.6) + line(INK, 'M68 72h8v-7', 2) + leg('#6b3f2c', 4, 88, 42, 6, -3) + leg('#6b3f2c', 60, 88, 42, 6, 3) + block('#6b3f2c', 0, 86, 70, 7, 1);

const guitar = () => {
  const c = '#d9843a';
  return line('#5a3a30', 'M8 128L20 96M48 128L36 96', 3) + rect('#3a2430', 24.6, 12, 7, 56) + path('#7a4a30', 'M22 0h12l-1.6 14h-8.8Z') + [[18.4, 3], [18.8, 8], [34, 3], [33.6, 8]].map(([x, y]) => rect(CREAM, x, y, 3.6, 2, 1)).join('') + path(dk(c, 0.34), 'M28 56Q46 54 46 70Q45 80 48 86Q62 96 56 112Q48 126 28 126Q8 126 1 112Q-6 96 8 86Q12 80 11 70Q11 54 28 56Z') + path(c, 'M27 58Q42 57 42 70Q41 81 45 88Q56 98 51 111Q44 122 27 122Q10 122 4 111Q-1 98 11 88Q15 81 14 70Q14 57 27 58Z') + oval('#3a2430', 28, 84, 8.6) + rect('#5a2f28', 18, 104, 20, 4, 1) + [26, 28, 30].map((x) => line(CREAM, `M${x} 12V104`, 0.5)).join('') + path('#5a2f28', 'M40 90q8 6 6 16q-6 -2 -9 -8Z') + line(lt(c, 0.5), 'M17 70Q18 62 25 61.6', 2);
};

const records = () => [[0, 0, '#3f7f7a'], [42, 0, '#b23f3f'], [84, 0, '#4a5a8f'], [0, 42, '#7d4b78'], [42, 42, GOLD], [84, 42, '#5f8a55']].map(([x, y, c], i) => move(x, y, i % 2 ? oval(dk(INK, 0), 18, 18.6, 18) + oval('#3a3048', 17.4, 17.6, 15) + oval(INK, 17.4, 17.6, 12) + oval('#3a3048', 17.4, 17.6, 10) + oval(c, 17.6, 17.6, 6) + oval(CREAM, 17.6, 17.6, 1.4) + line('#8a7f98', 'M7 12Q9 7 13 5', 1.6) : block(c, 0, 0, 36, 36, 1) + (i === 0 ? oval(GOLD, 17, 17, 9) + path(dk(c, 0.3), 'M2 25q14 -8 30 0v8h-30Z') : i === 2 ? path('#e2608a', 'M5 28L17 6L29 28Z') + oval(CREAM, 17, 20, 4) : [0, 72, 144, 216, 288].map((a) => move(17, 17, leaf(CREAM, 12, 4, a))).join('') + oval('#b23f3f', 17, 17, 3)))).join('');

export default {
  shell: shell(wall, herringbone('#a0683c', 570, 324, 34, 12), beams(TRIM, null)),
  items: {
    window: [180, 150, windowed(180, 150, TRIM, '#7a2f45', { cols: 2, rows: 2 })],
    piano: [188, 112, piano(), 36],
    cello: [62, 158, cello()],
    drums: [150, 100, move(0, 0, drums())],
    gramophone: [96, 132, gramophone()],
    guitar: [58, 130, guitar()],
    records: [122, 80, records()],
    lamp: [54, 57, rect(INK, 26, -4, 1.6, 34) + shade(GOLD, 0, 26, 54, 28, 0.2) + oval('#fff3cf', 27, 55, 7, 3.4)],
    rug: [230, 150, rug(230, 150, '#7a2f45', '#2f4a5c', GOLD, 17)],
  },
};
