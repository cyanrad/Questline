/** Walls, floors and ceilings. Every room has the same measurements. */
import { INK, dice, dk, line, lt, mix, oval, path, rect } from './ink.mjs';

export const WIDE = 570;
export const HIGH = 270;
export const DEEP = 324;

/** Boards that run toward the visitor. */
export function planks(c, w = WIDE, h = DEEP, board = 19, seed = 1) {
  const roll = dice(seed);
  let art = rect(dk(c, 0.4), -4, -4, w + 8, h + 8);
  for (let x = 0; x < w; x += board) {
    for (let y = -roll(0, 120); y < h; ) {
      const long = roll(90, 170);
      const tone = mix(c, roll() < 0.5 ? INK : '#ffcf8a', roll(0, 0.16));
      art += rect(tone, x + 0.5, y + 0.6, board - 1, long - 1.2, 0.8);
      for (let k = 0; k < 3; k++) art += line(dk(tone, 0.13), `M${x + roll(3, board - 3)} ${y + roll(6, long * 0.5)}q${roll(-1.5, 1.5)} ${long * 0.2} 0 ${long * roll(0.2, 0.42)}`, 0.7);
      y += long;
    }
  }
  return art;
}

/** Square tiles, in two colors or shades of one. */
export function tiles(a, b, w, h, size, grout, seed = 1, wander = 0.08) {
  const roll = dice(seed);
  let art = rect(grout, -4, -4, w + 8, h + 8);
  for (let y = 0, j = 0; y < h; y += size, j++)
    for (let x = 0, i = 0; x < w; x += size, i++) art += rect(mix((i + j) % 2 ? a : b, roll() < 0.5 ? INK : '#ffedcf', roll(0, wander)), x + 0.6, y + 0.6, size - 1.2, size - 1.2, 0.8);
  return art;
}

export function herringbone(c, w, h, size = 26, seed = 1) {
  const roll = dice(seed);
  let art = rect(dk(c, 0.42), -4, -4, w + 8, h + 8);
  const wide = size / 3;
  for (let x = -size; x < w + size; x += size * 1.42)
    for (let y = -size; y < h + size; y += wide * 1.42) {
      for (const side of [1, -1]) {
        const tone = mix(c, roll() < 0.5 ? INK : '#ffcf8a', roll(0, 0.2));
        art += `<g transform="translate(${x + (side < 0 ? size * 0.71 : 0)} ${y}) rotate(${side * 45})">${rect(tone, side > 0 ? 0 : -0, side > 0 ? 0 : 0, side > 0 ? size : wide, side > 0 ? wide - 0.8 : size, 0.5)}</g>`;
      }
    }
  return art;
}

/** A wall in one color with a pattern scattered in rows over it. The motif is drawn around 0,0. */
export function papered(c, w, h, step, motif) {
  let art = rect(c, -4, -4, w + 8, h + 8);
  if (motif) for (let y = step * 0.5, j = 0; y < h; y += step * 0.8, j++) for (let x = (j % 2) * step * 0.5; x < w + step; x += step) art += `<g transform="translate(${x} ${y})">${motif}</g>`;
  return art;
}

/** Panels along the foot of a wall, with a rail on top and a skirting board below. */
export function wainscot(c, w, h, tall = 82, panel = 47) {
  const top = h - tall;
  let art = rect(c, -4, top, w + 8, tall + 4) + rect(lt(c, 0.35), -4, top - 3, w + 8, 4.5) + rect(dk(c, 0.3), -4, top + 1.6, w + 8, 2.6);
  const count = Math.round(w / panel);
  for (let i = 0; i < count; i++) {
    const x = (i * w) / count + 6;
    const wide = w / count - 12;
    art += rect(dk(c, 0.2), x, top + 14, wide, tall - 40, 1) + rect(lt(c, 0.1), x + 1.8, top + 16.4, wide - 2.4, tall - 43, 1);
  }
  return art + skirting(c, w, h);
}

export const skirting = (c, w, h, tall = 14) =>
  rect(dk(c, 0.12), -4, h - tall, w + 8, tall + 4) + rect(lt(c, 0.3), -4, h - tall, w + 8, 2.4) + rect(dk(c, 0.38), -4, h - 3, w + 8, 7);

/** The molding where a wall meets the ceiling. */
export const cornice = (c, w) => rect(c, -4, -4, w + 8, 13) + rect(lt(c, 0.35), -4, 4, w + 8, 2.6) + rect(dk(c, 0.32), -4, 9, w + 8, 2.4);

export function beams(c, wood, w = WIDE, h = DEEP, count = 4) {
  let art = rect(c, -4, -4, w + 8, h + 8);
  if (wood) for (let i = 0; i < count; i++) {
    const y = ((i + 0.5) * h) / count;
    art += rect(dk(wood, 0.35), -4, y - 7, w + 8, 18) + rect(wood, -4, y - 7, w + 8, 12) + rect(lt(wood, 0.2), -4, y - 7, w + 8, 2.5);
  }
  return art;
}

/** Bricks, a few of them darker or lighter than the rest. */
export function bricks(c, w, h, seed = 1) {
  const roll = dice(seed);
  let art = rect(mix(c, '#d9c3a5', 0.45), -4, -4, w + 8, h + 8);
  for (let y = 0, j = 0; y < h; y += 9, j++)
    for (let x = -(j % 2) * 11; x < w; x += 22) art += rect(mix(c, roll() < 0.6 ? INK : '#f0b48a', roll(0, 0.24)), x + 0.7, y + 0.7, 20.6, 7.6, 0.8);
  return art;
}

/** Four sheets make a room: the wall ahead, the one on the left, the floor and the ceiling. The right wall is the left one mirrored. */
export const shell = (wall, floor, ceiling) => ({
  wall: [WIDE, HIGH, wall(WIDE, HIGH)],
  side: [DEEP, HIGH, wall(DEEP, HIGH)],
  floor: [WIDE, DEEP, floor],
  ceiling: [WIDE, DEEP, ceiling],
});

export { oval, path, line };
