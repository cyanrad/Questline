import { CREAM, INK, block, dice, dk, drum, leg, line, lt, mix, move, oval, path, rect, tuft } from '../ink.mjs';
import { WOOD, rug, windowed } from '../parts.mjs';
import { beams, bricks, planks, shell, skirting } from '../shell.mjs';

const STEEL = '#8b95a0';
const RED = '#c2473a';
const YELLOW = '#e2ac48';
const wall = (w, h) => bricks('#a65a44', w, h, w) + rect('#5a4038', -4, 0, w + 8, 9) + skirting('#6b4a3c', w, h, 18);

const gear = (c, x, y, r, teeth = 10) => move(x, y, Array.from({ length: teeth }, (_, i) => `<g transform="rotate(${(i * 360) / teeth})">${rect(c, -r * 0.16, -r * 1.2, r * 0.32, r * 0.5, 0.5)}</g>`).join('') + oval(dk(c, 0.1), 0, 0, r) + oval(lt(c, 0.2), -r * 0.06, -r * 0.06, r * 0.74) + oval(dk(c, 0.5), 0, 0, r * 0.28));

const bench = () => leg(WOOD, 8, 30, 58, 10) + leg(WOOD, 152, 30, 58, 10) + block(dk(WOOD, 0.24), 12, 66, 148, 7, 1) + block(RED, 24, 46, 40, 20, 1.5) + rect(dk(RED, 0.4), 34, 42, 20, 3, 1) + move(96, 66, drum('#5f8a6a', -14, -18, 28, 18, 1, 2) + line(INK, 'M-14 -16q14 -14 28 0', 1.6)) + move(132, 66, block('#c99a62', -12, -15, 26, 15, 0.6)) + block(lt(WOOD, 0.06), -2, 20, 176, 11, 1.4) +
  move(20, 20, rect(dk(STEEL, 0.3), -6, -5, 26, 5, 1) + block(STEEL, -4, -17, 9, 13, 1) + block(STEEL, 9, -17, 9, 13, 1) + line(dk(STEEL, 0.4), 'M18 -11h12M30 -16v10', 2.4)) + move(72, 20, gear('#d08a45', 0, -10, 9) + gear(STEEL, 16, -7, 6.4, 8) + path(CREAM, 'M-22 0l6 -3 16 1 20 -1 6 3Z')) + move(122, 20, drum('#4f7fa0', -5, -13, 11, 13, 1) + line(YELLOW, 'M-2 -13l-3 -12M1 -13v-14M4 -13l3 -11', 2)) + move(150, 20, rect(INK, -9, -3, 18, 3, 1) + line(INK, 'M0 -3L-7 -20L8 -34', 2.4) + path(YELLOW, 'M2 -40L18 -34L10 -24L0 -32Z') + oval('#fff3cf', 13, -28, 4));

const tools = () => {
  const handle = (c) => rect(dk(c, 0.1), -2.4, 0, 5, 20, 2) + rect(lt(c, 0.2), -1.6, 1, 1.6, 17, 1);
  let holes = '';
  for (let x = 9; x < 126; x += 9) for (let y = 9; y < 84; y += 9) holes += oval('#7a4f38', x, y, 0.8);
  return block('#c08a5c', 0, 0, 132, 90, 1) + holes + move(20, 24, handle(RED) + rect(STEEL, -9, -9, 19, 9, 1.6) + rect(dk(STEEL, 0.3), -9, -3, 19, 3, 1)) + move(42, 14, rect(STEEL, -2, 0, 4, 26) + handle(YELLOW).replace('<rect', '<rect transform="translate(0 25)"').replace(/<rect(?! transform)/g, '<rect transform="translate(0 25)"')) + move(62, 18, line(STEEL, 'M0 6V44', 5) + oval(STEEL, 0, 3, 7) + oval('#c08a5c', 0, 0, 3.6) + oval(STEEL, 0, 46, 6) + oval('#c08a5c', 0, 49, 3)) + move(96, 24, path(STEEL, 'M-22 0H20V6L-22 16Z') + path(dk(STEEL, 0.3), 'M-22 16l4 -1 0 3 4 -4 0 3 4 -4 0 3 4 -4 0 3 4 -4 0 3 4 -4 0 3 4 -4 0 2Z') + block(WOOD, 16, -4, 14, 14, 3)) + move(94, 66, line(dk(STEEL, 0.1), 'M-14 -12L10 12M10 -12L-14 12', 3.4) + line(RED, 'M4 6L12 14M-8 6L-16 14', 5)) + move(24, 72, oval('#4f7fa0', 0, 0, 10) + oval('#c08a5c', 0, 0, 5.4) + line('#4f7fa0', 'M9 4q6 6 14 2', 3));
};

const anvil = () => path(dk('#59606c', 0.4), 'M22 34H62L66 46H18Z') + path('#59606c', 'M4 4H72L82 8Q70 18 58 20L56 34H28L26 22Q8 20 0 6Z') + path(lt('#59606c', 0.36), 'M4 4H72L77 6.4L6 9Z') + path(dk('#59606c', 0.3), 'M46 20L58 20L56 34H42Z') + drum(dk(WOOD, 0.1), 12, 45, 60, 32, -2, 3) + oval(lt(WOOD, 0.2), 42, 46, 30, 3.4) + rect(STEEL, 11, 54, 62, 4) + move(58, 4, line(WOOD, 'M0 0L20 -12', 3.4) + path(STEEL, 'M-6 -3L2 -9L7 -1L-1 5Z'));

const chest = () => {
  const c = '#3f6f8e';
  return block(c, 0, 0, 76, 84, 2) + [6, 20, 34, 52].map((y, i) => rect(dk(c, 0.36), 5, y, 62, i > 2 ? 26 : 12, 1) + rect(lt(c, 0.14), 7, y + 2, 56, i > 2 ? 20 : 7, 1) + rect(YELLOW, 24, y + 4, 22, 2.8, 1)).join('') + [14, 60].map((x) => oval(INK, x, 88, 6) + oval(STEEL, x, 88, 2.6)).join('') + move(18, 0, drum(RED, -7, -13, 14, 13, 1) + rect(CREAM, -6, -9, 11, 4)) + move(48, 0, block('#c99a62', -13, -10, 28, 10, 1) + rect(dk('#c99a62', 0.4), -3, -7, 8, 2));
};

const robot = () => {
  const c = '#6fa39a';
  return rect(dk(c, 0.4), 18, 96, 10, 16) + rect(dk(c, 0.4), 42, 96, 10, 16) + block(INK, 12, 110, 20, 8, 3) + block(INK, 38, 110, 20, 8, 3) + block(c, 9, 46, 52, 52, 5) + rect(dk(c, 0.36), 16, 56, 36, 22, 2) + oval(RED, 24, 64, 3) + oval(YELLOW, 34, 64, 3) + oval(CREAM, 44, 64, 3) + line(CREAM, 'M20 72h28', 1.6) + move(34, 88, gear(YELLOW, 0, 0, 5, 8)) + line(dk(c, 0.3), 'M8 54Q-6 62 -4 80', 6) + line(dk(c, 0.3), 'M62 54Q78 46 74 30', 6) + path(YELLOW, 'M-9 80a5 5 0 1 0 10 0l-3 0 0 4 -4 0 0 -4ZM69 30a5 5 0 1 1 10 0l-3 0 0 -5 -4 0 0 5Z') + rect(dk(c, 0.4), 28, 38, 14, 10) + block(c, 14, 8, 42, 32, 7) + rect('#26222e', 19, 15, 30, 15, 6) + oval('#ffd06a', 27, 22, 4) + oval('#ffd06a', 41, 22, 4) + line(dk(c, 0.4), 'M26 34h16', 2) + line(dk(c, 0.3), 'M35 8V-3', 2.4) + oval(RED, 35, -5, 4);
};

const lamp = () => rect(INK, 26, -4, 2, 26) + path(dk('#3f5a52', 0.2), 'M20 20H34L54 40H0Z') + path('#3f5a52', 'M20 20H30L44 40H0Z') + oval('#fff3cf', 27, 41, 8, 4);
const stool = () => leg(WOOD, 6, 8, 52, 4.6, -5) + leg(WOOD, 30, 8, 52, 4.6, 5) + leg(dk(WOOD, 0.2), 18, 8, 46, 4) + line(dk(WOOD, 0.3), 'M5 38h31', 2.4) + path(dk(RED, 0.3), 'M0 4H41Q41 12 34 12H7Q0 12 0 4Z') + oval(RED, 20, 4.4, 20, 4.6) + oval(lt(RED, 0.3), 16, 3.4, 12, 1.8);

export default {
  shell: shell(wall, planks('#8f6a4c', 570, 324, 28, 14), beams('#6b4b40', '#4a3230', 570, 324, 5)),
  items: {
    window: [200, 116, windowed(200, 116, '#4b5560', null, { cols: 5, rows: 3 })],
    lamp: [56, 46, lamp()],
    bench: [176, 90, bench(), 42],
    pegboard: [132, 90, tools()],
    anvil: [86, 80, anvil(), 10],
    toolchest: [80, 95, chest(), 14],
    robot: [92, 120, move(8, 0, robot()), 12],
    stool: [42, 64, stool()],
    mat: [180, 96, rug(180, 96, '#c99a62', '#4b5560', RED, 31)],
  },
};
