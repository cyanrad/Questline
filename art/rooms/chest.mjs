/** The mystery chest, in two parts so that its lid can fly open. Both are drawn on the same field. */
import { INK, block, dk, line, lt, oval, path, rect, splat } from '../ink.mjs';

const WOOD = '#8a4f34';
const BRASS = '#dfa740';
const strap = (x, y, h) => rect(dk(BRASS, 0.34), x, y, 14, h) + rect(BRASS, x, y, 11, h) + rect(lt(BRASS, 0.4), x, y, 3, h) + [0.2, 0.5, 0.8].map((t) => oval(dk(BRASS, 0.4), x + 6, y + h * t, 2)).join('');
const boards = (y, h, count) => Array.from({ length: count }, (_, i) => rect(i % 2 ? WOOD : lt(WOOD, 0.07), 12, y + (i * h) / count, 150, h / count - 1.4) + line(dk(WOOD, 0.2), `M${24 + i * 13} ${y + (i + 0.5) * (h / count)}q30 ${i % 2 ? 2 : -2} 62 0`, 0.9)).join('');

const body = () => rect(dk(WOOD, 0.42), 8, 78, 164, 82, 3) + boards(82, 72, 4) + rect(dk(WOOD, 0.3), 162, 80, 8, 76) + strap(22, 78, 80) + strap(144, 78, 80) + rect(dk(BRASS, 0.3), 6, 76, 168, 9, 1) + rect(BRASS, 6, 76, 164, 6, 1) + rect(lt(BRASS, 0.4), 6, 76, 164, 2, 1) + rect(dk(BRASS, 0.34), 5, 152, 170, 10, 1.5) + rect(BRASS, 5, 152, 166, 6.6, 1.5) + rect(dk(WOOD, 0.5), 12, 160, 20, 7, 1) + rect(dk(WOOD, 0.5), 148, 160, 20, 7, 1);
const lid = () => path(dk(WOOD, 0.42), 'M8 78V46Q10 12 44 10H136Q170 12 172 46V78Z') + `<clipPath id="lid"><path d="M12 76V47Q14 15 45 14H133Q162 16 163 47V76Z"/></clipPath><g clip-path="url(#lid)">${boards(12, 66, 4)}${path(lt(WOOD, 0.26), 'M14 44Q18 18 46 16H130Q50 20 30 30T14 60Z')}</g>` + strap(22, 14, 64) + strap(144, 14, 64) + rect(dk(BRASS, 0.3), 6, 70, 168, 9, 1) + rect(BRASS, 6, 70, 164, 6, 1) + block(BRASS, 74, 60, 32, 36, 4) + oval(INK, 89, 74, 5) + path(INK, 'M86.6 75h5l2 12h-9Z');

export default {
  shell: {},
  items: {
    body: [180, 170, body()],
    lid: [180, 170, lid()],
    glow: [180, 170, splat('#ffd873', 90, 85, 58, 44, 19, 12)],
  },
};
