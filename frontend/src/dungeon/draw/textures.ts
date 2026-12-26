import { CanvasSource, Texture } from 'pixi.js';
import type { EnemyData } from '../data/enemies.ts';
import type { ItemId } from '../data/items.ts';
import { ARMORS, SWORDS, disc, type Stroke } from '../data/looks.ts';

const TAU = Math.PI * 2;

type Paint = (g: CanvasRenderingContext2D) => void;

/** Everything is painted once in white, larger than it is shown, and then only moved around and tinted. */
function texture(width: number, height: number, paint: Paint, fine = 1): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * fine);
  canvas.height = Math.ceil(height * fine);
  const g = canvas.getContext('2d')!;
  g.scale(fine, fine);
  paint(g);
  return new Texture({ source: new CanvasSource({ resource: canvas, resolution: fine, autoGenerateMipmaps: true }) });
}

/** A lamp that is on. */
export const dot = (): Texture => texture(128, 128, (g) => {
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(64, 64, 62, 0, TAU);
  g.fill();
});

/** What a lamp throws on the glass around it. */
export const glow = (): Texture => texture(128, 128, (g) => {
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, '#fff');
  light.addColorStop(0.22, '#ffffffa0');
  light.addColorStop(0.5, '#ffffff30');
  light.addColorStop(0.75, '#ffffff0c');
  light.addColorStop(1, '#fff0');
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
});

/** A thin circle, for waves. */
export const circle = (): Texture => texture(256, 256, (g) => {
  g.beginPath();
  g.arc(128, 128, 124, 0, TAU);
  g.lineWidth = 5;
  g.strokeStyle = '#fff';
  g.stroke();
});

/** Marks over somebody's head, made of the same dots as the lights of the app. */
const dots = (rows: string[]): Texture => texture(rows[0].length * 4, rows.length * 4, (g) => {
  g.fillStyle = '#fff';
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== '#') return;
    g.beginPath();
    g.arc(x * 4 + 2, y * 4 + 2, 1.6, 0, TAU);
    g.fill();
  }));
}, 4);
export const question = (): Texture => dots(['.##.', '#..#', '..#.', '.#..', '....', '.#..']);
export const alarm = (): Texture => dots(['#', '#', '#', '#', '.', '#']);

/** Figures are painted this many times larger than they are in the room. */
const FINE = 6;
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
/** The same color, closer to black. */
const dim = (color: number, part: number): string =>
  `rgb(${[16, 8, 0].map((shift) => Math.round(((color >> shift) & 255) * part)).join(' ')})`;

/** Somebody seen from above, who looks to the right. Lines are cut into the light. */
function figure(radius: number, color: string, behind: Paint, detail: Paint): Texture {
  const size = radius * 3.4;
  return texture(size, size, (g) => {
    g.translate(size / 2, size / 2);
    behind(g);
    g.beginPath();
    g.arc(0, 0, radius, 0, TAU);
    g.fillStyle = color;
    g.fill();
    g.clip();
    detail(g);
  }, FINE);
}

const ball = (g: CanvasRenderingContext2D, x: number, y: number, r: number): void => {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};

/** Paints the same strokes that the menu shows. */
function strokes(g: CanvasRenderingContext2D, all: Stroke[]): void {
  g.lineCap = 'round';
  for (const { d, fill, line, width } of all) {
    const path = new Path2D(d);
    if (fill) {
      g.fillStyle = fill;
      g.fill(path);
    }
    if (!line) continue;
    g.strokeStyle = line;
    g.lineWidth = width ?? 1;
    g.stroke(path);
  }
}

/** The player in one of their armors. */
export function warrior(radius: number, armor: ItemId): Texture {
  const { body, under, over } = ARMORS[armor] ?? ARMORS.chainmail!;
  const drawn = (all: Stroke[]): Paint => (g) => {
    g.scale(radius / 10, radius / 10);
    strokes(g, all);
    g.scale(10 / radius, 10 / radius);
  };
  return figure(radius, body, drawn(under ?? []), drawn(over));
}

const WEARS: Record<EnemyData['look']['wears'], (radius: number, color: number) => Paint> = {
  skin: (radius, color) => (g) => {
    g.fillStyle = dim(color, 0.66);
    for (const [x, y, r] of [[-0.45, -0.4, 0.17], [-0.4, 0.42, 0.21], [-0.72, 0.02, 0.13]]) ball(g, x * radius, y * radius, r * radius);
  },
  /** One strap across the back, with a buckle. */
  leather: (radius) => (g) => {
    g.strokeStyle = '#5b3a20';
    g.lineWidth = radius * 0.4;
    g.beginPath();
    g.moveTo(-radius, -radius * 0.7);
    g.lineTo(radius * 0.25, radius);
    g.stroke();
    g.fillStyle = '#ffd89a';
    ball(g, -radius * 0.42, radius * 0.08, radius * 0.17);
  },
  /** Two plates that were never made for each other, with rivets. */
  scrap: (radius) => (g) => {
    for (const [x, y, w, h, turn, color] of [[-0.42, -0.52, 0.95, 0.8, 0.22, '#8f919b'], [-0.45, 0.5, 0.85, 0.72, -0.16, '#75777f']] as const) {
      g.save();
      g.translate(x * radius, y * radius);
      g.rotate(turn);
      g.fillStyle = '#3a2413';
      g.fillRect((-w / 2 - 0.06) * radius, (-h / 2 - 0.06) * radius, (w + 0.12) * radius, (h + 0.12) * radius);
      g.fillStyle = color;
      g.fillRect((-w / 2) * radius, (-h / 2) * radius, w * radius, h * radius);
      g.fillStyle = '#ffffff60';
      g.fillRect((-w / 2) * radius, (-h / 2) * radius, w * radius, 0.07 * radius);
      g.fillStyle = '#2b2b30';
      for (const [rx, ry] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ball(g, rx * (w / 2 - 0.13) * radius, ry * (h / 2 - 0.13) * radius, 0.055 * radius);
      g.restore();
    }
  },
};

/** Strokes that were drawn for a radius of 10. */
const sized = (g: CanvasRenderingContext2D, radius: number, all: Stroke[]): void => {
  g.save();
  g.scale(radius / 10, radius / 10);
  strokes(g, all);
  g.restore();
};

export const enemy = ({ radius, look }: EnemyData): Texture => figure(radius, css(look.color), (g) => {
  sized(g, radius, look.drawn?.under ?? []);
  if (!look.ears) return;
  g.fillStyle = dim(look.color, 0.8);
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(radius * 0.42, side * radius * 0.75);
    g.quadraticCurveTo(0, side * radius * 1.25, -radius * 0.55, side * radius * 1.62);
    g.quadraticCurveTo(-radius * 0.45, side * radius * 1.05, -radius * 0.35, side * radius * 0.8);
    g.fill();
  }
}, (g) => {
  if (look.drawn?.plain) return sized(g, radius, look.drawn.over);
  WEARS[look.wears](radius, look.color)(g);
  sized(g, radius, look.drawn?.over ?? []);
  // Two eyes, which is how to tell where it looks.
  for (const side of [-1, 1]) {
    g.fillStyle = dim(look.color, 0.16);
    ball(g, radius * 0.58, side * radius * 0.34, radius * 0.22);
    if (look.ears) continue;
    g.fillStyle = '#ff7a2e';
    ball(g, radius * 0.6, side * radius * 0.34, radius * 0.12);
  }
});

/** Weapons lie along the x axis with the hand at the left end, which is where they are held. */
export const LENGTH = { knife: 14, cleaver: 27, trunk: 56, club: 92, timber: 100 };

/** What somebody holds, and how long that is. */
export const lengthOf = ({ weapon, drawn }: EnemyData['look']): number => drawn?.long ?? LENGTH[weapon];
export const weaponOf = ({ weapon, drawn }: EnemyData['look']): Texture => drawn ? texture(Math.max(4, drawn.long), drawn.wide ?? Math.max(12, drawn.long * 0.7), (g) => {
  g.translate(0, (drawn.wide ?? Math.max(12, drawn.long * 0.7)) / 2);
  strokes(g, drawn.weapon);
}, FINE) : WEAPONS[weapon]();

/** Something small that lies around, drawn on a sheet of 24 by 24. */
export const thing = (all: Stroke[]): Texture => texture(26, 26, (g) => {
  g.translate(13, 13);
  strokes(g, all);
}, FINE);

/** What somebody carried on their back until a moment ago. */
export const keg = (): Texture => thing([
  { d: 'M-9-7Q-11 0-9 7Q0 10 9 7 11 0 9-7 0-10-9-7Z', fill: '#6b4527' },
  { d: 'M-8.600-2.600H8.600M-8.600 2.600H8.600', line: '#4a2f1c', width: 0.9 },
  { d: 'M-6.500-8.500Q-8 0-6.500 8.500H-4Q-5.500 0-4-8.500ZM6.500-8.500Q8 0 6.500 8.500H4Q5.500 0 4-8.500Z', fill: '#b9bcc6' },
  { d: disc(0, 0, 2.2), fill: '#1a120b' },
]);
export const flask = (): Texture => thing([
  { d: 'M-2-10H2V-4.500Q8-2 8 3.500 8 10 0 10T-8 3.500Q-8-2-2-4.500Z', fill: '#bfeee0' },
  { d: 'M-6.500 2.500H6.500Q6.500 8.500 0 8.500T-6.500 2.500Z', fill: '#ff8a3c' },
  { d: 'M-2.600-12H2.600V-9.500H-2.600Z', fill: '#8a5a35' },
]);

export const swordOf = (id: ItemId): { long: number; strokes: Stroke[] } => SWORDS[id] ?? SWORDS.common!;
export const sword = (id: ItemId): Texture => texture(swordOf(id).long, 18, (g) => {
  g.translate(0, 9);
  strokes(g, swordOf(id).strokes);
}, FINE);

/** A tree that somebody pulled out, with nails in it that still glow. */
const tree = (long: number): Texture => texture(long, (22 * long) / 56, (g) => {
  g.scale(long / 56, long / 56);
  g.translate(0, 11);
  g.beginPath();
  g.moveTo(0, -2.6);
  g.lineTo(34, -5.4);
  g.lineTo(51, -7);
  g.lineTo(55.5, -3);
  g.lineTo(56, 4);
  g.lineTo(50, 7);
  g.lineTo(33, 5.2);
  g.lineTo(0, 2.6);
  g.fillStyle = '#a06f42';
  g.fill();
  g.strokeStyle = '#4b2f1a';
  g.lineWidth = 0.9;
  for (const [y, from, to] of [[-2.6, 14, 48], [0.4, 6, 40], [3, 20, 50]]) {
    g.beginPath();
    g.moveTo(from, y * 0.7);
    g.lineTo(to, y);
    g.stroke();
  }
  g.fillStyle = '#5d6068';
  g.fillRect(36, -6.2, 3.4, 12);
  g.fillStyle = '#ffc074';
  for (const [x, y] of [[43, -7.4], [49, -7.8], [44, 7], [54.5, 0], [50.5, 7.4]]) ball(g, x, y, 1.3);
}, FINE);

export const WEAPONS: Record<EnemyData['look']['weapon'] | 'timber', () => Texture> = {
  knife: () => texture(LENGTH.knife, 8, (g) => {
    g.translate(0, 4);
    g.fillStyle = '#6b4a2f';
    g.fillRect(0, -1, 5, 2);
    g.beginPath();
    g.moveTo(5, -1.5);
    g.quadraticCurveTo(10.5, -3, 14, 1.6);
    g.quadraticCurveTo(8.5, 1.1, 5, 1.5);
    g.fillStyle = '#eef2dc';
    g.fill();
  }, FINE),
  cleaver: () => texture(LENGTH.cleaver, 14, (g) => {
    g.translate(0, 7);
    g.fillStyle = '#6b4a2f';
    g.fillRect(0, -1.4, 10, 2.8);
    g.beginPath();
    g.moveTo(9, -2.8);
    g.lineTo(25.5, -4.6);
    g.lineTo(27, 5.6);
    g.lineTo(9, 3.2);
    g.fillStyle = '#8f98a0';
    g.fill();
    g.beginPath();
    g.moveTo(9, 1.8);
    g.lineTo(26.7, 3.5);
    g.lineTo(27, 5.6);
    g.lineTo(9, 3.2);
    g.fillStyle = '#f0fff4';
    g.fill();
    g.fillStyle = '#16161a';
    ball(g, 22.5, -2, 1.1);
  }, FINE),
  trunk: () => tree(LENGTH.trunk),
  club: () => tree(LENGTH.club),
  /** Out of the burning roof, and still hot. */
  timber: () => texture(LENGTH.timber, 26, (g) => {
    g.translate(0, 13);
    g.fillStyle = '#3a2417';
    g.fillRect(0, -4, 26, 8);
    g.fillStyle = '#ff8a35';
    g.fillRect(24, -10, 76, 20);
    g.fillStyle = '#ffd98a';
    g.fillRect(44, -6, 56, 12);
    g.strokeStyle = '#7a2c10';
    g.lineWidth = 1.8;
    for (const [x, y] of [[30, -7], [46, 3], [62, -5], [78, 5], [36, 6]]) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 9, y + 2);
      g.lineTo(x + 19, y - 1);
      g.stroke();
    }
  }, FINE),
};

/** Numbers that look random but are the same each time. */
const dice = (seed: number) => (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** The top of a wall. */
export const BRICKS = 96;
export const bricks = (): Texture => texture(BRICKS, BRICKS, (g) => {
  const next = dice(23);
  g.fillStyle = '#141416';
  g.fillRect(0, 0, BRICKS, BRICKS);
  for (let row = 0; row < 6; row++) {
    for (let i = 0; i < 3; i++) {
      const grey = 84 + next() * 34;
      const x = i * 32 + (row % 2) * 16;
      for (const at of [x, x - BRICKS]) {
        g.fillStyle = `rgb(${grey + 6} ${grey} ${grey - 2})`;
        g.fillRect(at + 0.8, row * 16 + 0.8, 30.4, 14.4);
        g.fillStyle = '#ffffff1c';
        g.fillRect(at + 0.8, row * 16 + 0.8, 30.4, 1.4);
      }
    }
  }
}, 3);

/** What is left on the floor of whoever fell. */
export const splash = (seed: number): Texture => texture(100, 100, (g) => {
  const next = dice(seed * 91 + 5);
  g.fillStyle = '#fff';
  for (let i = 0; i < 26; i++) {
    const [a, far] = [next() * TAU, next() ** 1.6 * 44];
    ball(g, 50 + Math.cos(a) * far, 50 + Math.sin(a) * far, (1 - far / 50) * 9 * next() + 1);
  }
}, 2);
