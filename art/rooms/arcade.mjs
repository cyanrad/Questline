import { CREAM, INK, block, dice, dk, drum, leg, line, lt, mix, move, oval, path, rect } from '../ink.mjs';
import { WOOD, rug, windowed } from '../parts.mjs';
import { beams, cornice, papered, shell, skirting } from '../shell.mjs';

const WALL = '#4e3a78';
const PINK = '#e2608a';
const CYAN = '#4fb8c0';
const YELLOW = '#efb84c';
const shapes = [path(PINK, 'M-4 3L0 -4L4 3Z'), oval(CYAN, 0, 0, 3), path(YELLOW, 'M-4 -1H-1V-4H1V-1H4V1H1V4H-1V1H-4Z'), line(lt(WALL, 0.34), 'M-6 0l3 -4 3 4 3 -4 3 4', 1.8)];

const wall = (w, h) => papered(WALL, w, h, 54, move(0, 0, shapes[0]) + move(27, -4, shapes[3]) + move(14, 17, shapes[1]) + move(40, 14, shapes[2])) + rect(dk(WALL, 0.3), -4, 196, w + 8, 80) + rect(PINK, -4, 192, w + 8, 4) + rect(CYAN, -4, 198, w + 8, 2.6) + skirting(dk(WALL, 0.24), w, h) + cornice(dk(WALL, 0.1), w);

const carpet = () => {
  const roll = dice(77);
  const c = '#2f2a55';
  let art = rect(c, -4, -4, 578, 332);
  for (let x = 12; x < 570; x += 30) for (let y = 12; y < 324; y += 30) art += move(x + roll(-7, 7), y + roll(-7, 7), roll.pick([...shapes, line(CYAN, 'M-7 0Q-4 -7 0 0T7 0', 2), oval(lt(c, 0.2), 0, 0, 5) + oval(c, 0, 0, 3), path(YELLOW, 'M-5 0L0 -2L5 0L0 2Z')]), `rotate(${roll(0, 360).toFixed(0)}) scale(${roll(0.9, 1.6).toFixed(2)})`);
  return art;
};

const ghost = (c, x, y, s) => move(x, y, path(c, `M${-s} ${s}V0Q${-s} ${-s} 0 ${-s}Q${s} ${-s} ${s} 0V${s}l${-s / 2} ${-s * 0.4}l${-s / 2} ${s * 0.4}l${-s / 2} ${-s * 0.4}Z`) + oval(CREAM, -s * 0.36, -s * 0.1, s * 0.24) + oval(CREAM, s * 0.36, -s * 0.1, s * 0.24));

const cabinet = () => {
  const c = '#c2405c';
  return path(dk(c, 0.42), 'M66 6L80 12V172H66Z') + path(c, 'M2 0H68L72 26L62 34V74L74 88V172H0V88L8 74V34L0 26Z') + path(YELLOW, 'M4 4H66L68 23H2Z') + [12, 24, 36, 48].map((x, i) => rect(i % 2 ? PINK : dk(PINK, 0.2), x, 9, 8, 9, 1)).join('') + path('#241a38', 'M10 34H62V72H10Z') + rect('#33305e', 14, 38, 44, 30, 2) + ghost(CYAN, 26, 50, 5) + ghost(PINK, 42, 47, 5) + path(YELLOW, 'M30 62a5 5 0 1 0 8 -4l-5 2Z') + [18, 24, 30].map((x) => oval(CREAM, x + 28, 62, 1)).join('') + path(dk(c, 0.36), 'M8 74H62L74 88H0Z') + line(INK, 'M18 84V74', 2.4) + oval(CREAM, 18, 73, 4) + oval(YELLOW, 38, 81, 3.4) + oval(CYAN, 48, 81, 3.4) + oval(PINK, 58, 82, 3.4) + block('#3a2a48', 18, 100, 38, 26, 2) + rect(YELLOW, 26, 106, 4, 11, 1) + rect(YELLOW, 40, 106, 4, 11, 1) + path(dk(c, 0.28), 'M0 146H74V172H0Z') + path(YELLOW, 'M0 140L74 126V134L0 148Z') + path(CYAN, 'M0 152L74 138V142L0 156Z');
};

const pool = () => {
  const f = '#2f8a72';
  return [10, 168].map((x) => path(dk(WOOD, 0.3), `M${x} 40h20l-4 38h-12Z`)).join('') + path(dk(WOOD, 0.4), 'M2 30H196L190 48H8Z') + path(dk(WOOD, 0.1), 'M18 6H180L198 32H0Z') + path(f, 'M26 10H172L186 27H12Z') + path(lt(f, 0.16), 'M26 10H172L174 13H23Z') + [[25, 10], [99, 9], [173, 10], [12, 27], [99, 28.6], [186, 27]].map(([x, y]) => oval(INK, x, y, 4.4, 2.6)).join('') + [[58, 19, CREAM], [120, 17, PINK], [127, 20, YELLOW], [134, 17, CYAN], [127, 15, INK], [140, 21, '#c2405c'], [90, 22, '#7d4b98']].map(([x, y, c]) => oval(dk(f, 0.4), x + 1.4, y + 2.2, 3.4, 1.6) + oval(c, x, y, 3.2) + oval(CREAM, x - 1, y - 1.2, 0.9)).join('') + line('#edc383', 'M20 24L62 5', 2) + line('#edc383', 'M62 5L78 -3', 2.6);
};

const beanbag = (c = PINK) =>
  path(dk(c, 0.34), 'M6 62Q-6 48 8 30Q18 6 34 3Q44 0 50 6Q60 22 80 30Q100 42 90 60Q48 72 6 62Z') + path(c, 'M8 58Q-1 47 12 30Q21 9 35 6Q42 4 46 9Q56 26 74 33Q90 43 81 57Q46 66 8 58Z') + path(lt(c, 0.2), 'M34 26Q58 32 72 42Q74 50 60 52Q36 54 28 44Q24 32 34 26Z') + line(dk(c, 0.36), 'M42 7Q30 20 27 34Q22 46 26 60M46 9Q52 22 66 31', 1.5) + path(dk(c, 0.4), 'M33 4l4 -6h8l3 7Z') + line(lt(c, 0.5), 'M16 32Q22 17 32 11', 3);

const console_ = () => block('#5b4a68', 0, 58, 104, 30, 2) + rect(dk('#5b4a68', 0.4), 6, 64, 88, 16, 1) + block(INK, 14, 68, 34, 9, 2) + oval(CYAN, 20, 72, 1.2) + move(70, 77, path(CREAM, 'M-14 -2Q-14 -9 -6 -8H6Q14 -9 14 -2Q12 3 6 -2H-6Q-12 3 -14 -2Z') + oval(PINK, 7, -5, 1.4) + oval(CYAN, -7, -5, 1.4)) + leg('#5b4a68', 8, 88, 9, 6) + leg('#5b4a68', 88, 88, 9, 6) + block('#d9c39a', 10, 6, 84, 53, 7) + rect('#2a2438', 17, 12, 56, 40, 8) + rect('#5a7fd0', 20, 15, 50, 34, 6) + path('#7fc06a', 'M20 41h50v2q0 6 -6 6H26q-6 0 -6 -6Z') + rect('#b56a3a', 40, 33, 9, 8) + rect(YELLOW, 52, 24, 7, 7, 1) + path('#c2405c', 'M29 41v-7h6v7ZM28 34h8v-3h-7Z') + oval(CREAM, 30, 22, 5, 2.4) + [18, 30].map((y) => oval(dk('#d9c39a', 0.4), 84, y, 4)).join('') + [40, 44, 48].map((y) => line(dk('#d9c39a', 0.4), `M79 ${y}h10`, 1.2)).join('') + line(INK, 'M50 6L34 -14M54 6L72 -12', 1.6);

const neon = () => {
  const glow = (c, d, w = 3.4) => line(dk(c, 0.34), d, w + 3.4) + line(c, d, w) + line(lt(c, 0.8), d, 1.3);
  return glow(PINK, 'M8 52V20Q8 8 30 8H86Q108 8 108 20V52Q108 60 96 60H20Q8 60 8 52Z') + glow(CYAN, 'M34 26V44M25 35H43', 3) + glow(YELLOW, 'M74 40m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0', 2.4) + glow(CYAN, 'M88 28m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0', 2.4) + line(INK, 'M30 8V-2M86 8V-2', 1.2);
};

const darts = () => oval(dk(WOOD, 0.4), 28, 29, 28) + oval(INK, 27, 27.6, 26) + Array.from({ length: 20 }, (_, i) => { const [a, b] = [(i * Math.PI) / 10, ((i + 1) * Math.PI) / 10]; const at = (r, t) => `${(27 + Math.cos(t) * r).toFixed(1)} ${(27.6 + Math.sin(t) * r).toFixed(1)}`; return path(i % 2 ? CREAM : '#3a2a38', `M27 27.6L${at(21, a)}L${at(21, b)}Z`) + path(i % 2 ? '#c2405c' : '#2f8a72', `M${at(21, a)}L${at(18.6, a)}L${at(18.6, b)}L${at(21, b)}Z`); }).join('') + oval('#2f8a72', 27, 27.6, 4) + oval('#c2405c', 27, 27.6, 2) + line(YELLOW, 'M30 24L42 14', 1.8) + path(CYAN, 'M42 14l6 -1 -2 -5Z');

export default {
  shell: shell(wall, carpet(), beams('#3a2c5c', null)),
  items: {
    window: [150, 120, windowed(150, 120, '#7d6aa8', '#c2405c', { cols: 2, rows: 1, hills: ['#4a5a8f', '#3a4678'] })],
    neon: [116, 66, neon()],
    cabinet: [82, 174, cabinet()],
    pool: [200, 80, pool(), 6],
    beanbag: [96, 68, beanbag()],
    console: [106, 98, console_(), 16],
    darts: [56, 58, darts()],
    rug: [170, 130, rug(170, 130, '#2a2348', CYAN, PINK, 6, true)],
  },
};
