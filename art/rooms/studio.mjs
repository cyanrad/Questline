import { CREAM, INK, block, books, cushion, dk, drops, drum, leaf, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD, framed, landscape, rug, shade, windowed } from '../parts.mjs';
import { beams, cornice, papered, planks, shell, skirting, wainscot } from '../shell.mjs';

const WALL = '#6f9587';
const TRIM = '#e9d6b0';

const wall = (w, h) =>
  papered(WALL, w, h, 34, leaf(dk(WALL, 0.13), 9, 2.6, -28) + leaf(dk(WALL, 0.13), 9, 2.6, 28) + oval(lt(WALL, 0.22), 0, 1, 1)) + wainscot(TRIM, w, h) + cornice(TRIM, w);

const RUST = '#c0583a';

const sofa = () => {
  const c = RUST;
  const back = (x) => path(dk(c, 0.16), `M${x} 14q2 -11 14 -12h56q13 1 14 12v36h-84Z`) + path(lt(c, 0.06), `M${x + 2} 15q3 -9 13 -10h52q8 1 9 10v32h-74Z`) + line(lt(c, 0.34), `M${x + 12} 8.5q28 -3 48 0`, 2);
  const seat = (x) => rect(dk(c, 0.3), x, 44, 84, 21, 5) + rect(c, x, 43, 81, 17, 5) + rect(lt(c, 0.24), x + 3, 43.5, 74, 4.4, 2);
  const arm = (x, flip) => rect(dk(c, 0.34), x, 25, 24, 52, 8) + rect(c, x, 25, flip ? 19 : 21, 48, 8) + rect(lt(c, 0.26), x + 3, 25.5, 15, 5, 2.4);
  return leg(WOOD, 14, 76, 11, 5, -2) + leg(WOOD, 193, 76, 11, 5, 2) + leg(dk(WOOD), 100, 76, 9, 4) + back(20) + back(106) + rect(dk(c, 0.36), 16, 60, 178, 18, 3) + rect(dk(c, 0.1), 16, 60, 172, 13, 3) + seat(20) + seat(106) + arm(0) + arm(186, true) +
    cushion('#e2ac48', 26, 17, 32, 30, -9) + cushion(CREAM, 51, 24, 25, 23, 10) + cushion('#3f7f7a', 150, 17, 33, 31, 8) + path(dk('#e9d6b0', 0.12), 'M92 38q12 -6 26 0l4 40q-16 6 -32 0Z') + [46, 52, 58, 64].map((y) => line('#c98b5a', `M91 ${y}q14 4 29 0`, 1.6)).join('');
};

const armchair = () => {
  const c = '#3f7f7a';
  return leg(WOOD, 10, 78, 14, 5, -4) + leg(WOOD, 66, 78, 14, 5, 4) + path(dk(c, 0.24), 'M12 62V18Q14 1 41 0Q68 1 70 18V62Z') + path(c, 'M14 62V19Q17 4 39 3Q60 4 62 19V62Z') + [28, 40, 52].map((x) => [18, 32].map((y) => oval(dk(c, 0.4), x - (y > 20 ? 6 : 0), y, 1.5)).join('')).join('') + line(lt(c, 0.36), 'M22 11q16 -8 32 -1', 2.2) +
    rect(dk(c, 0.36), 9, 62, 64, 19, 4) + rect(dk(c, 0.08), 9, 62, 60, 14, 4) + rect(dk(c, 0.3), 14, 48, 54, 18, 6) + rect(lt(c, 0.06), 14, 47, 51, 14, 6) + rect(lt(c, 0.32), 18, 47.6, 42, 3.6, 2) +
    [[0, 0], [66, 1]].map(([x, f]) => path(dk(c, 0.34), `M${x} 44q1 -10 8 -10t8 10v36h-16Z`) + path(c, `M${x} 44q1 -9 ${f ? 6 : 7} -9t${f ? 6 : 7} 9v32h-${f ? 12 : 14}Z`) + line(lt(c, 0.36), `M${x + 4} 38q3 -2 6 0`, 2)).join('') + cushion('#e2ac48', 26, 26, 28, 25, 6);
};

const coffee = () =>
  leg(WOOD, 14, 16, 31, 5.4, -4) + leg(WOOD, 86, 16, 31, 5.4, 4) + leg(dk(WOOD), 36, 18, 24, 4) + leg(dk(WOOD), 66, 18, 24, 4) + rect(dk(WOOD, 0.36), 18, 33, 70, 4, 2) + rect(dk(WOOD, 0.1), 18, 32, 66, 2.8, 2) +
  path(dk(WOOD, 0.36), 'M1 11Q0 21 14 22H92Q106 21 105 11Z') + path(WOOD, 'M1 9Q53 1 105 9Q106 17 92 17.6H14Q0 17 1 9Z') + path(lt(WOOD, 0.26), 'M6 9.4Q50 3 92 8.4Q50 7.6 14 13Z') +
  move(22, 10, block('#4a5a8f', 0, -5, 27, 5, 1) + block('#b5473c', 3, -9.4, 22, 4.6, 1) + drum(CREAM, 9, -17, 9, 7.6, 1, 2) + line(CREAM, 'M18 -15q4 1.5 0 5', 1.6)) +
  move(74, 8, tuft('#6a9a5a', 0, -13, 15, 3, 7, 42, 5) + [[-8, -26], [0, -31], [8, -26], [-3, -22], [5, -21]].map(([x, y]) => oval('#f3b7a0', x, y, 4) + oval('#e2734f', x, y, 1.7)).join('') + drum('#8fb8b5', -6, -15, 12, 15, 1.6, 2)) + rect(dk(WOOD), 36, 30, 28, 3.4, 1);

const lamp = () =>
  oval(dk('#4b3a3a', 0.3), 28, 159, 17, 4) + oval('#4b3a3a', 27, 157.4, 16, 3.4) + rect('#4b3a3a', 25.6, 36, 3.6, 121) + rect(lt('#4b3a3a', 0.3), 25.8, 40, 1.2, 114) + shade('#f0b65a', 0, 0, 54, 40) + line('#4b3a3a', 'M41 41v13', 0.9) + oval('#e2ac48', 41, 55, 1.8);

const monstera = () => {
  const G = '#4b8f5e';
  const big = (x, y, s, turn, c) => {
    const half = (k) => `M0 0C${k * s * 0.72} ${-s * 0.1} ${k * s * 0.72} ${-s * 0.72} 0 ${-s}Z`;
    const cuts = [0.3, 0.5, 0.7].map((t) => [1, -1].map((k) => path(dk(c, 0.5), `M${k * s * 0.16} ${-s * t}L${k * s * 0.6} ${-s * (t - 0.1)}L${k * s * 0.6} ${-s * (t + 0.02)}Z`)).join('')).join('');
    return `<g transform="translate(${x} ${y}) rotate(${turn})">${path(dk(c, 0.2), half(1))}${path(c, half(-1))}${line(lt(c, 0.4), `M0 0V${-s * 0.92}`, 1.2)}${cuts}</g>`;
  };
  const stems = [[46, 98, 10, 48], [46, 98, 28, 20], [46, 98, 58, 6], [46, 98, 82, 30], [46, 98, 78, 62], [46, 98, 14, 78]];
  return stems.map(([a, b, x, y]) => line(dk(G, 0.25), `M${a} ${b}Q${(a + x) / 2 + 3} ${b - 34} ${x} ${y}`, 2)).join('') +
    big(12, 56, 38, -58, dk(G, 0.2)) + big(80, 66, 34, 66, dk(G, 0.12)) + big(16, 88, 28, -84, mix(G, '#1f4a45', 0.3)) + big(30, 30, 42, -26, G) + big(80, 38, 42, 44, mix(G, '#d6c65a', 0.18)) + big(56, 16 + 24, 46, 8, lt(G, 0.1)) + big(50, 78, 38, -6, mix(G, '#d6c65a', 0.28)) +
    drum('#d9835a', 25, 96, 42, 42, 6, 3) + rect(dk('#d9835a', 0.1), 22, 94, 48, 9, 2) + rect(lt('#d9835a', 0.3), 22, 94, 40, 3, 1.5) + path(lt('#d9835a', 0.5), 'M29 116l6 -6 6 6 6 -6 6 6 5 -5v5l-5 5 -6 -6 -6 6 -6 -6 -6 6Z');
};

const shelf = () => {
  const c = '#8a5a3a';
  const rows = [6, 46, 86, 126];
  return rect(dk(c, 0.55), 4, 4, 92, 178) + rows.map((y, i) => books(8 + (i % 2) * 22, y + 36, i % 2 ? 58 : 50, 29, 11 + i * 7)).join('') +
    move(70, 42, tuft('#5f9a5a', 0, -11, 15, 3, 9, 74, 3) + drum(CREAM, -8, -12, 17, 12, 2, 2)) + move(18, 82, drum('#d99a3d', -7, -18, 15, 18, 3, 3) + oval(dk('#d99a3d', 0.4), 0, -18, 6, 1.5)) + move(75, 122, oval('#4a7fa0', 0, -15, 10) + path('#6aa06a', 'M-6 -20q6 -5 9 0t-3 7q-6 1 -6 -7Z') + rect(dk(WOOD), -7, -4, 14, 4, 1) + line('#d99a3d', 'M-9 -23Q-17 -7 0 -3', 1.6)) + move(18, 162, block('#3f7f7a', -9, -22, 19, 22, 1) + oval(CREAM, 0, -11, 5)) +
    rows.map((y) => rect(dk(c, 0.3), 2, y + 36, 96, 5) + rect(lt(c, 0.08), 2, y + 36, 96, 2.6)).join('') + rect(c, 0, 0, 7, 190, 1) + rect(dk(c, 0.25), 93, 0, 7, 190, 1) + block(c, -2, 0, 104, 8, 1) + block(dk(c, 0.12), 0, 168, 100, 18, 1) + [28, 72].map((x) => oval('#d99a3d', x, 177, 2)).join('') + rect(dk(c, 0.4), 6, 186, 8, 6) + rect(dk(c, 0.4), 86, 186, 8, 6);
};

const record = () => {
  const c = '#a8663a';
  return leg(c, 12, 58, 22, 5, -5) + leg(c, 103, 58, 22, 5, 5) + block(c, 0, 18, 120, 42, 2) + rect(dk(c, 0.36), 6, 24, 34, 30, 1) + books(8, 53, 32, 26, 5) + rect(dk(c, 0.2), 44, 24, 68, 30, 1) + rect('#d9c08e', 47, 27, 62, 24, 1) + Array.from({ length: 9 }, (_, i) => rect('#b99a63', 50 + i * 6.4, 28, 2, 22)).join('') +
    block('#3f7f7a', 58, 8, 48, 11, 1.5) + path(INK, 'M64 9q18 -6 36 0Z') + path('#b5473c', 'M77 7.6q5 -1.6 10 0Z') + line(CREAM, 'M101 8l-9 -4', 1.6) + path(dk('#8fb8b5', 0.1), 'M58 8L52 -20H96L106 8Z', 'opacity=".42"') + move(22, 18, block('#d99a3d', -12, -20, 24, 20, 2) + oval(INK, -2, -10, 6.4) + oval('#b5473c', -2, -10, 2) + oval(CREAM, 8, -14, 1.6) + oval(CREAM, 8, -8, 1.6));
};

const cat = () => {
  const c = '#d98a45';
  return path(dk('#7d4b78', 0.3), 'M2 27Q0 40 14 41H72Q86 40 84 27Z') + path('#7d4b78', 'M2 24Q0 36 12 36H72Q84 36 84 24Q43 14 2 24Z') + path(lt('#7d4b78', 0.3), 'M8 23Q43 15 76 23Q43 20 8 26Z') +
    path(dk(c, 0.2), 'M12 26Q12 4 42 5Q74 5 75 25Q60 32 42 31Q22 32 12 26Z') + path(c, 'M13 24Q14 6 40 6Q66 6 69 22Q56 28 40 27Q22 28 13 24Z') + [[30, 7], [40, 6], [50, 7], [59, 10]].map(([x, y]) => line(dk(c, 0.42), `M${x} ${y}q3 5 1 10`, 2.6)).join('') +
    path(c, 'M8 20L7 6L15 11Q20 9 25 11L32 6L32 20Q31 31 20 31Q9 31 8 20Z') + path('#f3b7a0', 'M9.6 13l0 -4 4 3ZM30 13l0 -4 -4 3Z') + line(INK, 'M12.6 20q2.6 2.2 5 0M22.6 20q2.6 2.2 5 0', 1.3) + path('#b5473c', 'M18.4 23.4h3.6l-1.8 2.2Z') + line(CREAM, 'M8 24l-7 -1M8.6 26.6l-6 2M32 24l7 -1M31.4 26.6l6 2', 0.7) + path(dk(c, 0.08), 'M74 24Q80 30 66 33Q48 36 36 31Q52 32 62 27Z') + path(CREAM, 'M36 31q6 3 11 2.6q-4 -3.4 -8 -4Z');
};

const boxes = () => {
  const c = '#c99a62';
  const box = (x, y, w, h) => block(c, x, y, w, h, 0.6) + rect(lt('#e9d6b0', 0.2), x + w * 0.42, y, w * 0.13, h * 0.9) + rect(dk(c, 0.45), x + w * 0.1, y + h * 0.62, w * 0.2, 1.6) + rect(dk(c, 0.45), x + w * 0.1, y + h * 0.72, w * 0.14, 1.6);
  return box(0, 34, 62, 46) + box(56, 48, 44, 32) + box(10, 4, 44, 31) + path(lt(c, 0.2), 'M10 4L2 -4L28 -2L32 4ZM54 4L62 -5L38 -2L32 4Z') + tuft('#5f9a5a', 78, 48, 17, 3.4, 9, 60, 8);
};

const pendant = () => rect(INK, 21, -4, 1.6, 30) + rect(dk(WOOD, 0.3), 14, -4, 16, 5, 1) + shade('#f3dcae', 0, 22, 44, 23, 0.14) + oval('#fff3cf', 22, 46, 6, 3.4);
const clock = () => oval(dk(WOOD, 0.35), 20, 20.6, 20) + oval(WOOD, 19.4, 19.4, 18.6) + oval(CREAM, 19.6, 19.6, 14.6) + [0, 90, 180, 270].map((a) => move(19.6, 19.6, rect(INK, -0.8, -13, 1.6, 3.4), `rotate(${a})`)).join('') + line(INK, 'M19.6 19.6V10M19.6 19.6l6.4 4', 1.8) + oval('#b5473c', 19.6, 19.6, 1.8);

export default {
  shell: shell(wall, planks('#b67a45'), beams('#e6d3ae', '#9a6a42')),
  items: {
    window: [232, 158, windowed(232, 158, TRIM, '#c98a63')],
    bulb: [44, 50, pendant()],
    boxes: [100, 80, boxes()],
    sofa: [210, 88, sofa()],
    armchair: [82, 92, armchair()],
    coffee: [106, 48, move(0, 0, coffee()), 24],
    lamp: [56, 163, lamp()],
    monstera: [96, 138, monstera(), 8],
    bookshelf: [104, 192, shelf()],
    record: [120, 82, record(), 22],
    rug: [250, 160, rug(250, 160, '#e2c891', '#8f3f3a', '#3f7f7a', 4)],
    clock: [40, 41, clock()],
    print: [70, 92, framed(70, 92, WOOD, landscape('#e9b27a', '#c0583a', '#2f5a5a', '#5f8f86'))],
    cat: [86, 42, cat()],
  },
};
