import { CREAM, INK, block, cushion, dice, dk, drum, leaf, leg, line, lt, mix, move, oval, path, rect } from '../ink.mjs';
import { WOOD } from '../parts.mjs';
import { cornice, shell, wainscot } from '../shell.mjs';

const NIGHT = '#28315f';
const GOLD = '#dfa740';
const star = (c, x, y, r) => move(x, y, path(c, `M0 ${-r}Q${r * 0.14} ${-r * 0.14} ${r} 0Q${r * 0.14} ${r * 0.14} 0 ${r}Q${-r * 0.14} ${r * 0.14} ${-r} 0Q${-r * 0.14} ${-r * 0.14} 0 ${-r}Z`));

const sky = (w, h, seed) => {
  const roll = dice(seed);
  let art = rect(NIGHT, -4, -4, w + 8, h + 8);
  for (let i = 0; i < (w * h) / 700; i++) art += oval(lt(NIGHT, roll(0.2, 0.6)), roll(0, w), roll(0, h), roll(0.5, 1.4));
  for (let i = 0; i < (w * h) / 9000; i++) art += star(roll() < 0.6 ? GOLD : CREAM, roll(6, w - 6), roll(16, h - 12), roll(2.4, 5));
  for (let i = 0; i < (w * h) / 22000; i++) {
    let [x, y] = [roll(30, w - 90), roll(30, h - 40)];
    let d = `M${x} ${y}`;
    const dots = [[x, y]];
    for (let k = 0; k < 4; k++) { x += roll(12, 28); y += roll(-20, 20); d += `L${x} ${y}`; dots.push([x, y]); }
    art += line(mix(GOLD, NIGHT, 0.45), d, 0.9) + dots.map(([a, b]) => oval(GOLD, a, b, 1.9)).join('');
  }
  return art;
};
const wall = (w, h) => sky(w, h, w) + wainscot('#3d3a5e', w, h, 74, 56) + rect(GOLD, -4, 194, w + 8, 2.2) + cornice(GOLD, w);
const floor = () => {
  const roll = dice(12);
  let art = rect('#1f2647', -4, -4, 578, 332);
  for (let y = 0; y < 324; y += 36) for (let x = 0; x < 570; x += 38) art += rect(mix((x / 38 + y / 36) % 2 ? '#39406f' : '#2f3560', roll() < 0.5 ? INK : CREAM, roll(0, 0.08)), x + 0.7, y + 0.7, 36.6, 34.6, 0.8);
  const [cx, cy] = [285, 176];
  art += oval(GOLD, cx, cy, 128) + oval('#28305a', cx, cy, 123) + oval(GOLD, cx, cy, 102) + oval('#323a68', cx, cy, 99);
  for (let i = 0; i < 16; i++) art += `<g transform="translate(${cx} ${cy}) rotate(${i * 22.5})">${path(i % 2 ? dk(GOLD, 0.2) : GOLD, i % 2 ? 'M0 -62L7 -20L0 0L-7 -20Z' : 'M0 -96L11 -24L0 0L-11 -24Z')}${path(CREAM, i % 2 ? '' : 'M0 -96L0 0L-11 -24Z')}${oval(CREAM, 0, -112, 2.4)}</g>`;
  return art + oval(GOLD, cx, cy, 15) + oval('#b23f3f', cx, cy, 9);
};

const porthole = () => { const [r, c] = [78, 82]; return `<mask id="hole"><rect x="-10" y="-10" width="190" height="190" fill="#fff"/><circle cx="${c}" cy="${c}" r="64" fill="#000"/></mask><g mask="url(#hole)">${oval(dk(GOLD, 0.36), c + 1.4, c + 2, r)}${oval(GOLD, c, c, r - 2)}${oval(lt(GOLD, 0.3), c - 2, c - 2, r - 6)}${oval(dk(GOLD, 0.14), c, c, r - 10)}</g>` + Array.from({ length: 12 }, (_, i) => oval(dk(GOLD, 0.42), c + Math.cos(i * 0.5236) * 71, c + Math.sin(i * 0.5236) * 71, 2.6)).join('') + rect(dk(GOLD, 0.2), c - 2, 18, 4.4, 128) + rect(dk(GOLD, 0.2), 18, c - 2, 128, 4.4) + path('#2f4a5e', `M24 ${c + 27}q30 -18 58 -6t60 -2Q130 146 ${c} 146Q36 146 24 ${c + 27}Z`); };

const telescope = () => [[62, 80, 26, 160], [66, 80, 70, 162], [68, 80, 108, 160]].map(([a, b, x, y], i) => line(i === 1 ? dk(WOOD, 0.24) : WOOD, `M${a} ${b}L${x} ${y}`, 5.4)).join('') + line(dk(WOOD, 0.3), 'M42 126L95 128', 2.6) + drum(dk(GOLD, 0.1), 56, 68, 20, 14, 2) + `<g transform="translate(66 62) rotate(-32)">${rect(dk('#b23f3f', 0.3), -46, -11, 92, 23, 3)}${rect('#b23f3f', -46, -11, 92, 17, 3)}${rect(lt('#b23f3f', 0.34), -46, -9, 92, 4, 2)}${rect(dk(GOLD, 0.24), 42, -15, 18, 31, 3)}${rect(GOLD, 42, -15, 18, 24, 3)}${rect(GOLD, -14, -13, 8, 27, 1)}${rect(dk(GOLD, 0.1), -62, -7, 18, 15, 2)}${rect(INK, -70, -5, 9, 11, 2)}${rect(GOLD, -24, -20, 34, 6, 3)}</g>`;

const orrery = () => { const c = GOLD; const planet = (x, y, r, k, ring) => line(dk(c, 0.3), `M${x} ${y + r}V${y + r + 9}`, 1.6) + (ring ? path(CREAM, `M${x - r * 1.9} ${y + 3}Q${x} ${y - 7} ${x + r * 1.9} ${y - 3}Q${x} ${y + 9} ${x - r * 1.9} ${y + 3}Z`) : '') + oval(dk(k, 0.3), x, y, r) + oval(k, x - r * 0.1, y - r * 0.1, r * 0.86) + oval(lt(k, 0.4), x - r * 0.34, y - r * 0.36, r * 0.26) + (ring ? line(CREAM, `M${x - r * 1.8} ${y + 3}Q${x} ${y + 10} ${x + r * 1.9} ${y - 3}`, 2.4) : ''); return leg(WOOD, 42, 78, 40, 6, -12) + leg(WOOD, 84, 78, 40, 6, 12) + leg(dk(WOOD, 0.2), 63, 78, 36, 6) + drum(WOOD, 38, 70, 56, 12, 6, 3) + rect(dk(c, 0.1), 63, 36, 5, 36) + [[64, 9], [48, 6.6], [30, 4]].map(([rx, ry], i) => `<ellipse cx="66" cy="${58 - i * 5}" rx="${rx}" ry="${ry}" fill="none" stroke="${i % 2 ? dk(c, 0.2) : c}" stroke-width="2.4"/>`).join('') + oval(dk('#f0b53a', 0.16), 66, 30, 15) + oval('#f0b53a', 65, 29, 13) + oval('#ffe0a0', 61, 25, 5) + planet(6, 40, 8, '#c2574a') + planet(126, 36, 11, '#d9a066', true) + planet(102, 58, 5.4, '#4f9ab0') + planet(30, 58, 6, '#7fa86a') + planet(88, 30, 3.4, '#b9a5d0'); };

const chart = () => rect(dk(WOOD, 0.2), -2, 0, 104, 6, 3) + rect(dk(WOOD, 0.2), -2, 116, 104, 6, 3) + rect('#e6d2a2', 4, 5, 92, 112) + oval('#28315f', 50, 60, 41) + `<circle cx="50" cy="60" r="33" fill="none" stroke="${GOLD}" stroke-width="1.2"/><circle cx="50" cy="60" r="20" fill="none" stroke="${GOLD}" stroke-width="1.2"/>` + [0, 45, 90, 135].map((a) => `<g transform="translate(50 60) rotate(${a})">${line(mix(GOLD, '#28315f', 0.5), 'M0 -41V41', 0.8)}</g>`).join('') + [[34, 42, 4], [66, 50, 3], [58, 78, 4], [30, 70, 3], [70, 72, 2.4], [48, 34, 2.4]].map(([x, y, r]) => star(CREAM, x, y, r)).join('') + line(CREAM, 'M34 42L48 34L66 50L58 78L30 70', 0.9) + path(GOLD, 'M50 50a10 10 0 1 0 8 16a8 8 0 1 1 -8 -16Z');

const daybed = () => { const c = '#6b4a8f'; return leg(GOLD, 14, 56, 14, 6, -3) + leg(GOLD, 158, 56, 14, 6, 3) + path(dk(c, 0.3), 'M0 58V14Q0 0 12 0Q26 0 32 18Q36 32 60 32H176Q184 32 184 42V58Z') + path(c, 'M2 54V14Q3 3 12 3Q22 4 28 20Q34 35 60 35H172Q178 36 178 43V54Z') + path(lt(c, 0.12), 'M36 32Q46 27 62 28H168Q180 28 180 37Q178 42 168 42H60Q40 42 36 32Z') + line(GOLD, 'M4 55H178', 2.4) + [10, 18].map((x) => oval(dk(c, 0.5), x, 14 + x * 0.6, 1.7)).join('') + cushion(GOLD, 34, 8, 28, 26, 14) + path('#c2574a', 'M112 27h40l6 32h-42Z') + [120, 130, 140].map((x) => line(CREAM, `M${x} 28l3 30`, 1.4)).join(''); };

const moon = () => oval('#e9d6a4', 34, 34, 34) + oval('#f6e8c0', 32, 32, 30) + [[22, 24, 6], [42, 18, 4], [44, 40, 7], [24, 46, 4], [34, 32, 3]].map(([x, y, r]) => oval('#dcc288', x, y, r) + oval('#efdcaa', x + r * 0.16, y + r * 0.2, r * 0.7)).join('') + path(dk(WOOD, 0.2), 'M14 62L6 82M54 62L62 82M12 72H56', '') + line(WOOD, 'M16 60L8 82M52 60L60 82', 4) + line(WOOD, 'M12 70H56', 3.4);

const rocket = () => { const c = '#e9e0cc'; return path(dk('#c2473a', 0.24), 'M10 118Q-2 110 0 84L18 72V112ZM58 118Q70 110 68 84L50 72V112Z') + path('#c2473a', 'M8 114Q0 106 3 86L18 76V110Z') + path(dk(c, 0.24), 'M34 0Q58 30 56 74Q55 100 48 114H20Q13 100 12 74Q10 30 34 0Z') + path(c, 'M34 3Q51 32 49 74Q48 98 43 112H20Q14 98 13 74Q12 32 34 3Z') + path('#c2473a', 'M34 0Q46 14 51 32H17Q22 14 34 0Z') + path(lt('#c2473a', 0.3), 'M33 5Q24 16 21 30H27Q28 16 33 5Z') + oval(dk(GOLD, 0.2), 33, 54, 11) + oval('#4f86a0', 33, 54, 8) + oval('#bfe0e0', 30, 51, 2.8) + rect(GOLD, 14, 84, 40, 4) + path(dk('#c2473a', 0.1), 'M30 78h7v44h-7Z') + drum(INK, 22, 113, 24, 9, 3) + block(WOOD, 4, 124, 60, 8, 2); };

export default {
  shell: shell(wall, floor(), sky(570, 324, 99)),
  items: {
    window: [164, 164, porthole()],
    telescope: [134, 166, telescope()],
    orrery: [142, 122, orrery(), 0],
    chart: [100, 122, chart()],
    daybed: [186, 74, daybed()],
    moon: [68, 86, moon()],
    rocket: [68, 134, rocket()],
  },
};
