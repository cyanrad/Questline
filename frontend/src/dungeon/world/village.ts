/**
 * The Burning Village from far away, as a floating island. Flat shapes in a few close tones with a rough edge,
 * like the bosses and the emblems of the skill tree. The light comes from the fires.
 */

export const WIDTH = 960;
export const HEIGHT = 700;
/** The tip of the flag is a little above zero. */
export const TOP = -30;

type Point = [x: number, y: number];

/** Always the same numbers for the same seed, so that the island never changes. */
function dice(seed: number): (min?: number, max?: number) => number {
  let s = seed;
  return (min = 0, max = 1) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return min + (s / 4294967296) * (max - min);
  };
}

const n = (v: number): string => v.toFixed(1).replace('.0', '');
const path = (fill: string, d: string): string => `<path fill="${fill}" d="${d}"/>`;
const poly = (fill: string, points: Point[]): string => path(fill, `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`);
const rect = (fill: string, x: number, y: number, w: number, h: number): string => path(fill, `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`);
const oval = (fill: string, x: number, y: number, rx: number, ry = rx): string => `<ellipse fill="${fill}" cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}"/>`;
const line = (stroke: string, d: string, width: number): string => `<path fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const at = (x: number, y: number, art: string, more = ''): string => `<g transform="translate(${n(x)} ${n(y)}) ${more}">${art}</g>`;

const DARK = '#1c1216';
const STONE = ['#3a2f3c', '#4a3c49', '#5c4a55'];
const BEAM = '#3a2018';
const PLASTER = ['#8f5f45', '#c98d5c', '#efbd7c'];
const ROOF = ['#541f1d', '#7d2c22', '#a8412a'];
const DIRT = ['#2c1b18', '#43281f', '#5d3828', '#7a4b32'];
const GRASS = ['#26391f', '#3c5a2a', '#5a8236', '#86ad48'];

/** The ground: grass on top, and dirt that gets narrower on its way down. */
function ground(): string {
  const roll = dice(5);
  const top = 432;
  const left = 96;
  const right = 864;
  const under = (shrink: number, deep: number, seed: number): Point[] => {
    const wild = dice(seed);
    const points: Point[] = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const x = left + shrink + (right - left - shrink * 2) * t;
      // Two tips, one of them longer.
      const drop = Math.max(Math.exp(-(((t - 0.44) / 0.2) ** 2)), 0.62 * Math.exp(-(((t - 0.76) / 0.12) ** 2)), 0.5 * Math.sin(Math.PI * t) ** 0.7);
      points.push([x, top + 18 + deep * drop * wild(0.86, 1.1) + (i % 2 ? wild(4, 22) : 0)]);
    }
    return points;
  };
  let art = poly(DIRT[1], [[left, top], ...under(0, 196, 3), [right, top]]);
  // The side that no fire reaches.
  art += poly(DIRT[0], [[right, top + 6], ...under(0, 196, 3).slice(12).reverse(), [560, top + 60], [700, top + 40]]);
  art += poly(DIRT[2], [[left + 18, top + 10], ...under(46, 128, 9).slice(0, 17), [620, top + 14]]);
  for (let i = 0; i < 26; i++) {
    const x = roll(left + 60, right - 90);
    const deep = 150 * Math.sin((Math.PI * (x - left)) / (right - left));
    const y = top + roll(34, 40 + deep);
    const size = roll(5, 17);
    art += at(x, y, poly(DIRT[x > 560 ? 1 : 3], [[-size, 0], [-size * 0.5, -size * 0.7], [size * 0.6, -size * 0.6], [size, size * 0.1], [size * 0.3, size * 0.6], [-size * 0.6, size * 0.5]]) + poly(DIRT[0], [[-size * 0.6, size * 0.5], [size * 0.3, size * 0.6], [size, size * 0.1], [size * 0.5, size * 0.95], [-size * 0.3, size * 0.9]]));
  }
  for (const [x, y, dx, dy] of [[210, 474, -16, 62], [344, 560, 12, 70], [590, 540, -10, 66], [742, 508, 20, 54], [470, 628, 6, 48]]) art += line(DIRT[0], `M${x} ${y}q${dx} ${dy * 0.4} ${dx * 0.3} ${dy}m${-dx * 0.4} ${-dy * 0.5}q${-dx} 8 ${-dx * 1.2} 26`, 4);
  // Pieces that broke off and float along.
  for (const [x, y, s] of [[158, 556, 15], [262, 632, 10], [700, 622, 18], [826, 536, 12]]) art += at(x, y, poly(DIRT[1], [[-s, -s * 0.5], [s, -s * 0.6], [s * 0.7, s * 0.5], [0, s * 1.2], [-s * 0.6, s * 0.5]]) + poly(DIRT[2], [[-s, -s * 0.5], [s * 0.2, -s * 0.55], [-s * 0.1, s * 0.5], [-s * 0.6, s * 0.5]]));
  // Grass, which hangs over the edge.
  const fringe = (color: string, from: number, to: number, y: number, long: number, seed: number): string => {
    const wild = dice(seed);
    let d = `M${from} ${y}`;
    for (let x = from; x < to; ) {
      const w = wild(9, 20);
      const h = wild(long * 0.35, long);
      d += `L${n(x + w * 0.5)} ${n(y + h)}L${n(x + w)} ${n(y + h * 0.2)}`;
      x += w;
    }
    return path(color, `${d}L${to + 4} ${y - 22}Q${(from + to) / 2} ${y - 62} ${from - 4} ${y - 22}Z`);
  };
  art += fringe(GRASS[0], left - 10, right + 4, top + 10, 44, 4);
  art += fringe(GRASS[1], left - 12, right - 6, top + 2, 30, 6);
  art += path(GRASS[2], `M${left - 10} ${top - 6}Q${left + 30} ${top - 34} 300 ${top - 40}Q560 ${top - 50} 720 ${top - 36}Q600 ${top - 14} 470 ${top - 8}T${left - 10} ${top - 6}Z`);
  // The street, trodden bare.
  art += path('#5b4330', `M400 ${top + 8}Q420 ${top - 14} 470 ${top - 26}T500 ${top - 60}h52Q548 ${top - 34} 552 ${top - 20}T600 ${top + 8}Z`);
  art += path('#7d5b3c', `M416 ${top + 6}Q438 ${top - 12} 484 ${top - 24}T512 ${top - 58}h18Q524 ${top - 32} 512 ${top - 18}T520 ${top + 6}Z`);
  for (let i = 0; i < 46; i++) {
    const x = roll(left + 6, right - 20);
    if (x > 390 && x < 610) continue;
    const y = top + roll(-26, 2);
    const h = roll(9, 20);
    art += path(x < 640 && roll() < 0.6 ? GRASS[3] : GRASS[1], `M${n(x)} ${n(y)}l${n(roll(-6, -1))} ${n(-h)}l${n(4)} ${n(h * 0.5)}l${n(roll(1, 5))} ${n(-h * 0.7)}l3 ${n(h * 1.2)}Z`);
  }
  return art;
}

/** The town hall, behind everything and almost dark, with somebody at home. */
function hall(): string {
  const [dark, mid, light] = STONE;
  let art = '';
  art += rect(mid, 372, 236, 236, 160) + rect(dark, 500, 236, 108, 160);
  art += poly('#2b2029', [[352, 242], [404, 150], [580, 150], [628, 242]]) + poly('#42303a', [[352, 242], [404, 150], [488, 150], [462, 242]]);
  // The tower with its bell.
  art += rect(mid, 446, 92, 86, 160) + rect(dark, 496, 92, 36, 160) + rect(light, 446, 92, 12, 148);
  art += poly('#2b2029', [[432, 98], [489, 6], [546, 98]]) + poly('#4a343d', [[432, 98], [489, 6], [484, 98]]);
  art += line('#5c4a55', 'M489 10V-12', 4) + poly('#8d2f26', [[491, -12], [524, -4], [491, 6]]);
  art += path(DARK, 'M470 150v-24a19 19 0 0 1 38 0v24Z') + path('#8a6a3a', 'M480 144q1-20 9-20t9 20Z') + oval('#c79a4c', 489, 146, 3.4);
  // Lit windows, all from inside.
  const window = (x: number, y: number, w: number, h: number): string => path(DARK, `M${x - 3} ${y + h + 3}v${-h}a${w / 2 + 3} ${w / 2 + 3} 0 0 1 ${w + 6} 0v${h}Z`) + path('#ff9a3c', `M${x} ${y + h}v${-h + 3}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - 3}Z`) + path('#ffd68a', `M${x + 3} ${y + h}v${-h * 0.5}h${w * 0.45}v${h * 0.5}Z`) + rect(DARK, x + w / 2 - 1.5, y - w / 2 + 2, 3, h + w / 2) + rect(DARK, x, y + h * 0.35, w, 3);
  for (const x of [392, 426, 536, 570]) art += window(x, 268, 18, 34);
  art += window(480, 186, 18, 26);
  art += path(DARK, 'M462 396v-54a28 28 0 0 1 56 0v54Z') + path('#4a2c20', 'M467 396v-52a23 23 0 0 1 46 0v52Z') + rect(DARK, 488.5, 322, 3, 74) + oval('#c79a4c', 484, 366, 2.6) + oval('#c79a4c', 496, 366, 2.6);
  // Banners of whoever lives there now.
  for (const x of [450, 520]) art += poly('#6d211f', [[x, 262], [x + 17, 262], [x + 17, 322], [x + 8.5, 312], [x, 322]]) + poly('#a2352a', [[x, 262], [x + 8, 262], [x + 8, 312], [x, 322]]) + poly('#e0a848', [[x + 3, 290], [x + 2, 278], [x + 6, 283], [x + 8.5, 275], [x + 11, 283], [x + 15, 278], [x + 14, 290]]);
  return art;
}

/** A timbered house from the front, with a hole in the roof where the fire comes out. */
function house(w: number, h: number, seed: number, mirrored: boolean): string {
  const roll = dice(seed);
  const [shade, wall, bright] = PLASTER;
  const roof = h * 0.92;
  let art = rect(wall, 0, -h, w, h) + rect(shade, w * 0.7, -h, w * 0.3, h) + poly(bright, [[0, -h], [w * 0.34, -h], [w * 0.16, 0], [0, 0]]);
  art += rect(STONE[1], -5, -15, w + 10, 17);
  for (let x = -5; x < w; x += 23) art += rect(STONE[x < w * 0.5 ? 2 : 0], x + 1, -14 + roll(0, 4), 20, 11);
  for (const x of [0, w * 0.34, w * 0.66, w - 9]) art += rect(BEAM, x, -h, 9, h - 12);
  art += rect(BEAM, 0, -h * 0.52, w, 8) + rect(BEAM, 0, -h, w, 8) + line(BEAM, `M8 ${-h * 0.5}L${w * 0.34} -16M${w * 0.7} ${-h + 8}L${w - 6} ${-h * 0.52}`, 7);
  // The windows burn from inside, and the soot above them shows it.
  const hole = (x: number, y: number, ww: number, hh: number): string => path('#2a1713', `M${x - 6} ${y}q-4 -26 ${ww * 0.4} -34q${ww * 0.3} 16 ${ww * 0.8} -4q2 20 -4 38Z`) + rect(DARK, x - 4, y - 4, ww + 8, hh + 8) + rect('#ff7a2c', x, y, ww, hh) + poly('#ffc65c', [[x + 2, y + hh], [x + ww * 0.3, y + hh * 0.2], [x + ww * 0.5, y + hh * 0.6], [x + ww * 0.75, y + hh * 0.1], [x + ww - 2, y + hh]]) + rect(BEAM, x + ww / 2 - 2, y, 4, hh) + rect(BEAM, x, y + hh / 2 - 2, ww, 4);
  art += hole(w * 0.42, -h * 0.9, w * 0.2, h * 0.27) + hole(w * 0.76, -h * 0.4, w * 0.14, h * 0.22);
  art += rect(DARK, w * 0.42, -h * 0.44, w * 0.2, h * 0.44) + poly('#6b3c26', [[w * 0.42, -h * 0.44], [w * 0.52, -h * 0.4], [w * 0.52, -2], [w * 0.42, 0]]) + rect('#e8622a', w * 0.53, -h * 0.4, w * 0.085, h * 0.4) + poly('#ffb24a', [[w * 0.53, 0], [w * 0.56, -h * 0.26], [w * 0.58, -h * 0.1], [w * 0.6, -h * 0.2], [w * 0.615, 0]]);
  // Shingles in rows, and black around the hole.
  const [low, mid, high] = ROOF;
  const slope = (t: number): [number, number] => [-24 + (w * 0.3 + 24) * t, w + 24 - (w * 0.3 + 24) * t];
  const rows = 7;
  for (let i = 0; i < rows; i++) {
    const [l, r] = slope(i / rows);
    const [l2, r2] = slope((i + 1) / rows);
    const y = -h + 10 - (roof * i) / rows;
    const y2 = y - roof / rows - 3;
    art += poly(i % 2 ? mid : low, [[l, y], [l2, y2], [r2, y2], [r, y]]);
    for (let x = l + (i % 2) * 9; x < r - 14; x += 19) {
      const lit = x < l + (r - l) * 0.5;
      art += path(roll() < 0.3 ? (lit ? mid : low) : lit ? high : mid, `M${n(x)} ${n(y2 + 2)}h17v${n(roof / rows - 3)}q-8 ${n(roll(3, 7))} -17 0Z`);
    }
  }
  const [cl, cr] = slope(1);
  art += rect(DARK, cl - 4, -h - roof + 1, cr - cl + 8, 9) + rect(BEAM, cl - 6, -h - roof, (cr - cl) * 0.6, 6);
  const hx = w * 0.56;
  const hy = -h - roof * 0.42;
  art += poly(DARK, [[hx - 44, hy + 26], [hx - 34, hy - 8], [hx - 22, hy - 2], [hx - 14, hy - 40], [hx + 4, hy - 26], [hx + 18, hy - 46], [hx + 28, hy - 8], [hx + 44, hy], [hx + 38, hy + 28], [hx + 10, hy + 20], [hx - 12, hy + 32]]);
  art += poly('#d9481f', [[hx - 32, hy + 18], [hx - 22, hy + 4], [hx - 8, hy - 20], [hx + 8, hy - 14], [hx + 20, hy - 20], [hx + 30, hy + 16], [hx, hy + 14]]);
  art += line(DARK, `M${hx - 20} ${hy + 26}L${hx - 8} ${hy - 34}M${hx + 16} ${hy + 20}L${hx + 8} ${hy - 44}`, 5);
  // The chimney is the last thing that falls.
  art += at(w * 0.16, -h - roof * 0.5, rect(STONE[1], 0, -46, 26, 66) + rect(STONE[2], 0, -46, 10, 62) + rect(STONE[0], -4, -52, 34, 9));
  return mirrored ? `<g transform="translate(${w} 0) scale(-1 1)">${art}</g>` : art;
}

/** A goblin, as round as in the game, but from the side. */
function goblin(size: number, look: 'knife' | 'torch', tones: [string, string, string]): string {
  const [low, mid, high] = tones;
  const s = size;
  let art = oval('#0d0a0c66', 0, s * 0.96, s * 1.05, s * 0.2);
  art += path(low, `M${-s * 0.5} ${-s * 0.3}L${-s * 2} ${-s * 0.95}L${-s * 0.74} ${s * 0.42}ZM${s * 0.5} ${-s * 0.3}L${s * 2} ${-s * 0.95}L${s * 0.74} ${s * 0.42}Z`);
  art += path('#8a4a3c', `M${-s * 0.8} ${-s * 0.2}L${-s * 1.6} ${-s * 0.68}L${-s * 0.84} ${s * 0.16}ZM${s * 0.8} ${-s * 0.2}L${s * 1.6} ${-s * 0.68}L${s * 0.84} ${s * 0.16}Z`);
  art += oval(mid, 0, 0, s) + path(low, `M${s * 0.2} ${-s * 0.98}A${s} ${s} 0 0 1 ${-s * 0.3} ${s * 0.95}Q${s * 0.7} ${s * 0.5} ${s * 0.2} ${-s * 0.98}Z`) + path(high, `M${-s * 0.86} ${-s * 0.3}A${s * 0.92} ${s * 0.92} 0 0 1 ${s * 0.1} ${-s * 0.92}Q${-s * 0.5} ${-s * 0.66} ${-s * 0.86} ${-s * 0.3}Z`);
  art += path('#fff1b8', `M${-s * 0.62} ${-s * 0.22}L${-s * 0.08} ${-s * 0.02}Q${-s * 0.36} ${s * 0.24} ${-s * 0.62} ${-s * 0.22}ZM${s * 0.62} ${-s * 0.22}L${s * 0.08} ${-s * 0.02}Q${s * 0.36} ${s * 0.24} ${s * 0.62} ${-s * 0.22}Z`) + oval(DARK, -s * 0.3, s * 0.01, s * 0.09) + oval(DARK, s * 0.3, s * 0.01, s * 0.09);
  art += path(DARK, `M${-s * 0.5} ${s * 0.38}Q0 ${s * 0.62} ${s * 0.5} ${s * 0.34}Q${s * 0.2} ${s * 0.84} ${-s * 0.2} ${s * 0.78}T${-s * 0.5} ${s * 0.38}Z`) + poly('#f6ead0', [[-s * 0.3, s * 0.46], [-s * 0.14, s * 0.5], [-s * 0.22, s * 0.68]]) + poly('#f6ead0', [[s * 0.16, s * 0.5], [s * 0.32, s * 0.44], [s * 0.26, s * 0.66]]);
  if (look === 'knife') art += at(s * 1.2, s * 0.5, rect('#6b4128', -s * 0.12, 0, s * 0.24, s * 0.5) + path('#d9dbe4', `M${-s * 0.2} 0L${-s * 0.1} ${-s * 1.2}Q${s * 0.42} ${-s * 0.6} ${s * 0.2} 0Z`) + path('#8d909e', `M${s * 0.04} 0L${-s * 0.1} ${-s * 1.2}Q${s * 0.42} ${-s * 0.6} ${s * 0.2} 0Z`), 'rotate(14)');
  else art += line('#5a3522', `M${-s * 1.2} ${s * 0.9}L${-s * 1.5} ${-s * 0.9}`, s * 0.22) + rect('#2a1a16', -s * 1.72, -s * 1.12, s * 0.44, s * 0.34);
  return art;
}

/** Everything that stands still. */
export function village(): string {
  return hall() + ground() + at(150, 414, house(196, 104, 7, false)) + at(622, 418, house(178, 96, 12, true))
    + at(118, 420, line(BEAM, 'M0 0V-34M22 2V-30M-6 -24H30M-6 -12H30', 6)) + at(822, 418, line(BEAM, 'M0 0V-30M20 2V-34M-6 -22H26M-6 -10H26', 6))
    + at(388, 408, oval(DARK, 0, 0, 20, 6) + path('#6b4128', 'M-16 -34h32l-3 34h-26Z') + path('#945c36', 'M-16 -34h16l-2 34h-11Z') + rect('#33292f', -17, -26, 34, 5) + rect('#33292f', -16, -10, 32, 5));
}

export interface Body { x: number; y: number; /** How they hop, in frames of the fire. */ beat: number; art: string }
const LIME: [string, string, string] = ['#4f7a26', '#93bf3c', '#d2ee72'];
const GREEN: [string, string, string] = ['#1f6a3c', '#3aa35c', '#7fd98f'];
export const GOBLINS: Body[] = [
  { x: 372, y: 416, beat: 0, art: goblin(14, 'knife', LIME) },
  { x: 470, y: 408, beat: 5, art: goblin(19, 'torch', GREEN) },
  { x: 566, y: 420, beat: 9, art: goblin(13, 'knife', LIME) },
  { x: 604, y: 412, beat: 3, art: goblin(12, 'knife', LIME) },
];

/** Where it burns: the middle of the bottom of each fire, and how wide and high it gets. */
export const FIRES: [x: number, y: number, w: number, h: number][] = [
  [260, 292, 96, 168], [213, 246, 40, 66], [298, 326, 30, 52], [700, 306, 90, 150], [748, 262, 34, 58], [655, 336, 28, 46], [244, 322, 26, 40], [441, 392, 15, 34],
];
export const FRAMES = 12;

/** One picture of all fires. The last one leads back to the first. */
export function flames(frame: number): string {
  const turn = (frame / FRAMES) * Math.PI * 2;
  let art = '';
  for (const [size, tone] of [[1, '#c8371a'], [0.76, '#f2701f'], [0.5, '#ffb53c'], [0.27, '#fff0b4']] as const)
    FIRES.forEach(([x, y, w, h], which) => {
      const roll = dice(which * 31 + 7);
      const tongues = w > 60 ? 5 : w > 25 ? 3 : 1;
      for (let i = 0; i < tongues; i++) {
        const side = tongues === 1 ? 0 : (i / (tongues - 1)) * 2 - 1;
        const phase = roll(0, Math.PI * 2);
        const sway = Math.sin(turn + phase) * 0.7 + Math.sin(turn * 2 + phase * 1.7) * 0.3;
        const grow = 0.84 + 0.2 * Math.sin(turn * 2 + phase * 2.3);
        const high = h * size ** 1.15 * grow * (1 - 0.46 * Math.abs(side)) * roll(0.86, 1.08);
        const wide = (w / tongues) * size * 1.25;
        const cx = x + side * w * 0.36 * (0.55 + size * 0.45);
        const tip = cx + sway * w * 0.13 + side * -4;
        const base = y + 6;
        art += path(tone, `M${n(cx - wide * 0.6)} ${n(base)}Q${n(cx - wide * 0.95)} ${n(base - high * 0.36)} ${n(cx - wide * 0.24 + sway * 5)} ${n(base - high * 0.56)}Q${n(tip - wide * 0.05)} ${n(base - high * 0.74)} ${n(tip)} ${n(base - high)}Q${n(tip + wide * 0.36)} ${n(base - high * 0.66)} ${n(cx + wide * 0.42 + sway * 3)} ${n(base - high * 0.5)}Q${n(cx + wide * 0.95)} ${n(base - high * 0.3)} ${n(cx + wide * 0.6)} ${n(base)}Q${n(cx)} ${n(base + 8)} ${n(cx - wide * 0.6)} ${n(base)}Z`);
      }
      // A flake that has come loose.
      if (w > 60 && size > 0.7 && size < 1) for (let i = 0; i < 2; i++) {
        const t = (frame / FRAMES + i / 2 + which * 0.13) % 1;
        const r = (1 - t) * 8 + 1;
        art += at(x + Math.sin(t * 5 + i * 2 + which) * w * 0.3, y - h * (0.7 + t * 0.55), path(tone, `M0 ${n(-r * 1.6)}Q${n(r)} 0 0 ${n(r)}Q${n(-r)} 0 0 ${n(-r * 1.6)}Z`));
      }
    });
  return art;
}

/** Cuts a drawing out with a rough edge. A new seed for every frame makes it seem drawn anew. */
export const cut = (art: string, seed: number, rough = 6): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 ${TOP} ${WIDTH} ${HEIGHT}">
<filter id="ink" x="0" y="${TOP}" width="${WIDTH}" height="${HEIGHT}" filterUnits="userSpaceOnUse"><feTurbulence baseFrequency=".045" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${rough}"/></filter>
<g filter="url(#ink)">${art}</g></svg>`;
