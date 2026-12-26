import { CanvasSource, Texture } from 'pixi.js';
import type { Low } from '../data/rooms.ts';
import type { Floor } from '../data/village.ts';
import { dice } from '../rules/geometry.ts';

const TAU = Math.PI * 2;
type Paint = (g: CanvasRenderingContext2D) => void;

function texture(width: number, height: number, fine: number, paint: Paint): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width * fine;
  canvas.height = height * fine;
  const g = canvas.getContext('2d')!;
  g.scale(fine, fine);
  paint(g);
  return new Texture({ source: new CanvasSource({ resource: canvas, resolution: fine, autoGenerateMipmaps: true }) });
}

const grey = (v: number, warm = 0): string => `rgb(${Math.round(v + warm)} ${Math.round(v)} ${Math.round(v - warm * 0.6 + 3)})`;

const TILE = 480;

/** Stones in rows that never quite line up. They repeat without a seam, and are only as bright as the light on them. */
function stones(seed: number, rows: number, across: number, round: number, light: number, warm: number, cracks: number): Texture {
  return texture(TILE, TILE, 2, (g) => {
    const next = dice(seed);
    g.fillStyle = '#09090b';
    g.fillRect(0, 0, TILE, TILE);
    const high = TILE / rows;
    for (let row = 0; row < rows; row++) {
      const widths = Array.from({ length: across }, () => 0.7 + next() * 0.7);
      const all = widths.reduce((a, b) => a + b);
      let x = next() * 60;
      for (const part of widths) {
        const w = (part / all) * TILE;
        const v = light + next() * 18;
        const [cracked, bend] = [next(), next() * 12 - 6];
        const spots = Array.from({ length: 3 }, () => [next() * (w - 10) + 5, next() * (high - 10) + 5, next() * 1.3 + 0.4]);
        for (const at of [x, x - TILE]) {
          g.beginPath();
          g.roundRect(at + 1.3, row * high + 1.3, w - 2.6, high - 2.6, round);
          g.fillStyle = grey(v, warm);
          g.fill();
          g.strokeStyle = grey(v + 22, warm);
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(at + 2.6, row * high + high - round - 2);
          g.lineTo(at + 2.6, row * high + round + 1);
          g.quadraticCurveTo(at + 2.6, row * high + 2.6, at + round + 1, row * high + 2.6);
          g.lineTo(at + w - round - 2, row * high + 2.6);
          g.stroke();
          g.fillStyle = grey(v - 16, warm);
          for (const [sx, sy, r] of spots) {
            g.beginPath();
            g.arc(at + sx, row * high + sy, r, 0, TAU);
            g.fill();
          }
          if (cracked >= cracks) continue;
          g.strokeStyle = '#0c0c0f';
          g.lineWidth = 1.3;
          g.beginPath();
          g.moveTo(at + w / 2, row * high + 2);
          g.lineTo(at + w / 2 + bend, row * high + high * 0.35);
          g.lineTo(at + w / 2 - bend * 0.4, row * high + high * 0.6);
          g.lineTo(at + w / 2 + bend * 1.2, row * high + high * 0.85);
          g.stroke();
        }
        x += w;
      }
    }
  });
}

/** Worn cloth. Its hem is drawn where it ends. */
const rug = (): Texture => texture(120, 120, 2, (g) => {
  const next = dice(61);
  g.fillStyle = '#6b1f20';
  g.fillRect(0, 0, 120, 120);
  for (let y = 0; y < 120; y += 3) {
    g.fillStyle = `rgb(${96 + next() * 22} ${26 + next() * 8} ${28 + next() * 8})`;
    g.fillRect(0, y, 120, 2.2);
  }
  g.fillStyle = '#a5723380';
  for (const [x, y] of [[30, 30], [90, 90]]) {
    g.beginPath();
    g.moveTo(x, y - 12);
    g.lineTo(x + 9, y);
    g.lineTo(x, y + 12);
    g.lineTo(x - 9, y);
    g.fill();
  }
});

/** Boards with their grain, and some nails. */
const planks = (): Texture => texture(TILE, TILE, 2, (g) => {
  const next = dice(31);
  g.fillStyle = '#0a0706';
  g.fillRect(0, 0, TILE, TILE);
  const high = TILE / 16;
  for (let row = 0; row < 16; row++) {
    const start = next() * TILE;
    const long = TILE / 2;
    for (let i = 0; i < 2; i++) {
      const v = 50 + next() * 22;
      const grain = Array.from({ length: 4 }, () => [next() * high, next() * 4 - 2]);
      for (const at of [start + i * long, start + i * long - TILE]) {
        g.fillStyle = `rgb(${v + 18} ${v} ${v - 16})`;
        g.fillRect(at + 0.8, row * high + 0.8, long - 1.6, high - 1.6);
        g.strokeStyle = `rgb(${v - 4} ${v - 18} ${v - 28})`;
        g.lineWidth = 0.8;
        for (const [y, bend] of grain) {
          g.beginPath();
          g.moveTo(at + 3, row * high + 2 + y * 0.85);
          g.quadraticCurveTo(at + long / 2, row * high + 2 + y * 0.85 + bend, at + long - 3, row * high + 2 + y * 0.85);
          g.stroke();
        }
        g.fillStyle = '#17110d';
        for (const x of [6, long - 6]) for (const y of [7, high - 7]) {
          g.beginPath();
          g.arc(at + x, row * high + y, 1.2, 0, TAU);
          g.fill();
        }
      }
    }
  }
});

/** Shingles in rows, which overlap downhill. Their color comes from the roof that they are on. */
export const roof = (): Texture => texture(240, 240, 2, (g) => {
  const next = dice(77);
  g.fillStyle = '#4a4a4a';
  g.fillRect(0, 0, 240, 240);
  for (let row = 0; row < 16; row++) {
    for (let i = 0; i < 10; i++) {
      const v = 168 + next() * 60;
      const x = i * 24 + (row % 2) * 12;
      for (const at of [x, x - 240]) {
        g.fillStyle = `rgb(${v} ${v} ${v})`;
        g.beginPath();
        g.roundRect(at + 0.6, row * 15 - 2, 22.8, 15.8, [0, 0, 5, 5]);
        g.fill();
        g.fillStyle = '#ffffff30';
        g.fillRect(at + 2, row * 15 + 10.4, 19, 1.2);
      }
    }
  }
});

/** The tops of firs, so close that nobody gets between them. It has no seam. */
export const trees = (): Texture => texture(TILE, TILE, 2, (g) => {
  const next = dice(23);
  g.fillStyle = '#0a1210';
  g.fillRect(0, 0, TILE, TILE);
  const all = Array.from({ length: 118 }, () => [next() * TILE, next() * TILE, 34 + next() * 20, next()] as const).sort((p, q) => p[2] - q[2]);
  for (const [x, y, r, tone] of all) for (const dx of [0, TILE, -TILE]) for (const dy of [0, TILE, -TILE]) {
    if (x + dx < -60 || x + dx > TILE + 60 || y + dy < -60 || y + dy > TILE + 60) continue;
    fir(g, x + dx, y + dy, r, tone);
  }
});

/** One fir from above: three rings of branches, each smaller and closer to the light. */
function fir(g: CanvasRenderingContext2D, x: number, y: number, r: number, tone: number): void {
  const burned = tone > 0.86;
  for (const [size, light] of [[1, 0.42], [0.74, 0.7], [0.44, 1]] as const) {
    g.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + tone * 6 + size;
      const far = r * size * (i % 2 ? 0.74 : 1);
      g.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
    }
    g.closePath();
    const [cr, cg, cb] = burned ? [112, 74, 50] : [58 + tone * 26, 104 + tone * 20, 76];
    g.fillStyle = `rgb(${cr * light} ${cg * light} ${cb * light})`;
    g.fill();
  }
}
/** The same, alone, for the edge of a wood. */
export const tree = (kind: number): Texture => texture(112, 112, 2, (g) => fir(g, 56, 56, 52, [0.1, 0.35, 0.6, 0.93][kind]));

/** The side of a wall that faces the room. It repeats from left to right. */
export const face = (what: 'bricks' | 'rock' | 'house'): Texture => texture(240, FACE[what], 3, (g) => {
  const next = dice(91);
  const high = FACE[what];
  if (what === 'bricks') {
    g.fillStyle = '#121216';
    g.fillRect(0, 0, 240, high);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 8; i++) for (const at of [0, -240]) {
      const v = 76 + next() * 22 - row * 9;
      g.fillStyle = grey(v, 4);
      g.beginPath();
      g.roundRect(at + i * 30 + (row % 2) * 15 + 0.8, 3 + row * 8.6, 28.4, 7.4, 1.4);
      g.fill();
    }
    g.fillStyle = '#c9c2ba';
    g.fillRect(0, 0, 240, 2.6);
  } else if (what === 'rock') {
    const down = g.createLinearGradient(0, 0, 0, high);
    down.addColorStop(0, '#8296a0');
    down.addColorStop(0.3, '#4c5b64');
    down.addColorStop(1, '#1c2429');
    g.fillStyle = down;
    g.fillRect(0, 0, 240, high);
    g.strokeStyle = '#12181c';
    g.lineWidth = 1.6;
    for (let i = 0; i < 15; i++) {
      const x = i * 16 + next() * 10;
      g.beginPath();
      g.moveTo(x, 3 + next() * 6);
      g.lineTo(x + next() * 8 - 4, high * 0.6);
      g.lineTo(x + next() * 10 - 5, high);
      g.stroke();
    }
  } else {
    // Plaster between timber, like the houses of the island.
    g.fillStyle = '#b98a5c';
    g.fillRect(0, 0, 240, high);
    g.fillStyle = '#8f6540';
    g.fillRect(0, high - 9, 240, 9);
    g.fillStyle = '#3f2a24';
    g.fillRect(0, 0, 240, 5);
    g.fillRect(0, high - 3.4, 240, 3.4);
    for (let i = 0; i < 4; i++) {
      g.fillRect(i * 60 - 3, 0, 6, high);
      g.fillRect(i * 60 + 237, 0, 6, high);
    }
    g.strokeStyle = '#3f2a24';
    g.lineWidth = 3.4;
    for (const x of [60, 180]) {
      g.beginPath();
      g.moveTo(x + 5, high - 4);
      g.lineTo(x + 55, 5);
      g.stroke();
    }
    g.fillStyle = '#00000038';
    g.fillRect(0, 5, 240, 5);
  }
});
/** How high each of them is on the screen. All of it lies on the wall and none on the floor. */
export const FACE = { bricks: 28, rock: 24, house: 30 };

/** A window with somebody's light still on. */
export const lattice = (): Texture => texture(20, 17, 4, (g) => {
  g.fillStyle = '#2f201c';
  g.fillRect(0, 0, 20, 17);
  g.fillStyle = '#ffb545';
  g.fillRect(2.4, 2.4, 15.2, 12.2);
  g.fillStyle = '#ffe08a';
  g.fillRect(2.4, 2.4, 6.6, 5.2);
  g.fillStyle = '#2f201c';
  g.fillRect(9.2, 2, 1.7, 13);
  g.fillRect(2, 7.7, 16, 1.7);
});

export const chimney = (): Texture => texture(34, 34, 3, (g) => {
  g.fillStyle = '#00000066';
  g.fillRect(3, 6, 31, 28);
  g.fillStyle = '#5a4a46';
  g.fillRect(0, 0, 30, 30);
  g.fillStyle = '#96817a';
  g.fillRect(0, 0, 30, 3);
  g.fillStyle = '#7a6862';
  g.fillRect(3, 3, 24, 24);
  g.fillStyle = '#0b0808';
  g.fillRect(8, 8, 14, 14);
});

/** Small things that lie around and mean nothing. They show that somebody lived here. */
const LITTER: Record<string, (g: Pen, next: () => number) => void> = {
  rubble(g, next) {
    for (let i = 0; i < 9; i++) {
      const [x, y, r] = [10 + next() * 40, 12 + next() * 36, 2 + next() * 5];
      disc(g, x + 0.8, y + 1.6, r, '#00000090');
      g.fillStyle = grey(84 + next() * 40, 3);
      g.beginPath();
      for (let k = 0; k < 6; k++) g.lineTo(x + Math.cos(k * 1.05) * r * (0.7 + next() * 0.4), y + Math.sin(k * 1.05) * r * (0.7 + next() * 0.4));
      g.fill();
    }
  },
  bones(g) {
    g.lineCap = 'round';
    for (const [x, y, turn] of [[24, 34, 0.5], [34, 38, -0.7], [38, 26, 1.9]]) {
      g.save();
      g.translate(x, y);
      g.rotate(turn);
      g.strokeStyle = '#a49c8a';
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(-9, 0);
      g.lineTo(9, 0);
      g.stroke();
      for (const [dx, dy] of [[-9, -1.6], [-9, 1.6], [9, -1.6], [9, 1.6]]) disc(g, dx, dy, 2, '#a49c8a');
      g.restore();
    }
    disc(g, 22, 22, 6.4, '#b8b09d');
    slab(g, 18.6, 25, 7, 5, 1.6, '#b8b09d');
    disc(g, 19.6, 22.4, 1.7, '#1b1815');
    disc(g, 24.4, 22.4, 1.7, '#1b1815');
  },
  straw(g, next) {
    g.lineWidth = 1.5;
    for (let i = 0; i < 44; i++) {
      const [x, y, turn, long] = [30 + (next() - 0.5) * 38, 30 + (next() - 0.5) * 34, next() * 3, 5 + next() * 7];
      g.strokeStyle = ['#a8873f', '#8a6c30', '#c7a656'][i % 3];
      g.beginPath();
      g.moveTo(x - Math.cos(turn) * long, y - Math.sin(turn) * long);
      g.lineTo(x + Math.cos(turn) * long, y + Math.sin(turn) * long);
      g.stroke();
    }
  },
  ash(g, next) {
    for (let i = 0; i < 16; i++) disc(g, 30 + (next() - 0.5) * 36, 30 + (next() - 0.5) * 30, 4 + next() * 9, '#0b0908' + '38');
    for (let i = 0; i < 12; i++) disc(g, 30 + (next() - 0.5) * 38, 30 + (next() - 0.5) * 32, 0.8 + next() * 1.3, i % 3 ? '#4a403a' : '#d2551f');
  },
  grass(g, next) {
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const [x, y, lean] = [30 + (next() - 0.5) * 36, 38 + (next() - 0.5) * 24, (next() - 0.5) * 11];
      g.strokeStyle = ['#5f7a3c', '#7d9148', '#46602f'][i % 3];
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + lean * 0.2, y - 7, x + lean, y - 9 - next() * 6);
      g.stroke();
    }
  },
  mushrooms(g) {
    for (const [x, y, r] of [[22, 34, 6], [34, 28, 8], [40, 40, 5]]) {
      disc(g, x + 1, y + 2, r, '#00000080');
      disc(g, x, y, r, '#3f8f93');
      disc(g, x - r * 0.2, y - r * 0.25, r * 0.66, '#79d4d1');
      disc(g, x + r * 0.35, y - r * 0.1, r * 0.17, '#d9fffb');
      disc(g, x - r * 0.4, y + r * 0.1, r * 0.14, '#d9fffb');
    }
  },
  puddle(g, next) {
    for (const [size, color] of [[1, '#0c1114'], [0.86, '#26343c'], [0.6, '#33464f']] as const) {
      const roll = dice(14);
      g.beginPath();
      for (let i = 0; i < 14; i++) {
        const far = (0.72 + roll() * 0.3) * size;
        g.lineTo(30 + Math.cos((i / 14) * TAU) * 27 * far, 30 + Math.sin((i / 14) * TAU) * 19 * far);
      }
      g.fillStyle = color;
      g.fill();
    }
    g.fillStyle = '#ffffff40';
    g.fillRect(18 + next(), 22, 9, 1.4);
  },
};
export const litter = (what: string, kind: number): Texture => texture(60, 60, 3, (g) => LITTER[what](g, dice(kind * 31 + 7)));

/** Ground without any stones laid on it: trodden flat, with pebbles and what else lies around. It has no seam. */
function dirt(seed: number, color: (v: number) => string, light: number, pebbles: number, marks: (g: CanvasRenderingContext2D, next: () => number) => void): Texture {
  return texture(TILE, TILE, 2, (g) => {
    const next = dice(seed);
    g.fillStyle = color(light);
    g.fillRect(0, 0, TILE, TILE);
    const all = (x: number, y: number, far: number, draw: (x: number, y: number) => void): void => {
      for (const dx of [0, TILE, -TILE]) for (const dy of [0, TILE, -TILE]) if (x + dx > -far && x + dx < TILE + far && y + dy > -far && y + dy < TILE + far) draw(x + dx, y + dy);
    };
    // Large soft patches first, and then ever smaller and harder ones.
    for (const [count, size, change, alpha] of [[60, 60, 16, 0.3], [240, 16, 18, 0.35], [pebbles, 3.4, 56, 0.9]] as const) {
      for (let i = 0; i < count; i++) {
        const [x, y, r, turn] = [next() * TILE, next() * TILE, size * (0.5 + next()), next() * 3];
        const v = light + (next() - 0.42) * change;
        all(x, y, r, (px, py) => {
          g.globalAlpha = alpha;
          if (size < 5) {
            g.fillStyle = '#00000080';
            g.beginPath();
            g.ellipse(px + 0.6, py + 1.2, r, r * 0.75, turn, 0, TAU);
            g.fill();
          }
          g.fillStyle = color(v);
          g.beginPath();
          g.ellipse(px, py, r, r * 0.72, turn, 0, TAU);
          g.fill();
        });
      }
    }
    g.globalAlpha = 1;
    marks(g, next);
  });
}

const soil = (): Texture => dirt(41, (v) => `rgb(${v + 10} ${v} ${v - 14})`, 74, 170, (g, next) => {
  // Blades of grass, most of them burned.
  g.lineWidth = 1.3;
  for (let i = 0; i < 130; i++) {
    const [x, y] = [8 + next() * (TILE - 16), 12 + next() * (TILE - 20)];
    g.strokeStyle = next() < 0.3 ? '#85824a' : '#3a2e22';
    for (const lean of [-3, 0.5, 3.5]) {
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + lean * 0.3, y - 4, x + lean, y - 6 - next() * 3);
      g.stroke();
    }
  }
});

const rock = (): Texture => dirt(53, (v) => `rgb(${v - 7} ${v + 1} ${v + 6})`, 72, 190, (g, next) => {
  // Cracks that fork.
  g.strokeStyle = '#0b0e11';
  g.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    let [x, y, turn] = [40 + next() * (TILE - 80), 40 + next() * (TILE - 80), next() * TAU];
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      turn += next() * 1.6 - 0.8;
      x += Math.cos(turn) * 9;
      y += Math.sin(turn) * 9;
      g.lineTo(x, y);
    }
    g.stroke();
  }
});

/** The top of the rock around the caves, in broken plates. */
export const cliff = (): Texture => texture(240, 240, 2, (g) => {
  const next = dice(67);
  g.fillStyle = '#0d1013';
  g.fillRect(0, 0, 240, 240);
  const [N, S] = [6, 40];
  const jitter = Array.from({ length: N * N }, () => [next() * 24 - 12, next() * 24 - 12]);
  const corner = (x: number, y: number): [number, number] => {
    const [dx, dy] = jitter[(y % N) * N + (x % N)];
    return [x * S + dx, y * S + dy];
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = 82 + next() * 30;
    const points = [corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)];
    for (const dx of [0, 240, -240]) for (const dy of [0, 240, -240]) {
      g.beginPath();
      for (const [px, py] of points) g.lineTo(px + dx, py + dy);
      g.closePath();
      g.fillStyle = `rgb(${v - 8} ${v + 2} ${v + 8})`;
      g.fill();
      g.strokeStyle = '#0d1013';
      g.lineWidth = 2.4;
      g.stroke();
      g.beginPath();
      g.moveTo(points[3][0] + dx + 3, points[3][1] + dy - 4);
      g.lineTo(points[0][0] + dx + 3, points[0][1] + dy + 3);
      g.lineTo(points[1][0] + dx - 4, points[1][1] + dy + 3);
      g.strokeStyle = '#ffffff1a';
      g.lineWidth = 1.3;
      g.stroke();
    }
  }
});

type Pen = CanvasRenderingContext2D;
const disc = (g: Pen, x: number, y: number, r: number, color: string): void => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};
const slab = (g: Pen, x: number, y: number, w: number, h: number, round: number, color: string): void => {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, round);
  g.fill();
};

/** What stands around and can be looked over. Each fills its square, for that is what it blocks. */
const THINGS: Record<Exclude<Low, 'basket' | 'table'>, (g: Pen) => void> = {
  crates(g) {
    slab(g, 2, 2, 56, 56, 3, '#5a4029');
    for (let i = 0; i < 4; i++) slab(g, 5, 5 + i * 12.8, 50, 11.4, 1, i % 2 ? '#8a6440' : '#7d5a39');
    slab(g, 5, 5, 7, 50, 1, '#a07850');
    slab(g, 48, 5, 7, 50, 1, '#a07850');
    for (const [x, y] of [[8.5, 9], [51.5, 9], [8.5, 51], [51.5, 51]]) disc(g, x, y, 1.6, '#2a1c10');
  },
  barrel(g) {
    disc(g, 30, 30, 27, '#3b2a1b');
    disc(g, 30, 30, 24.5, '#84603c');
    g.save();
    g.beginPath();
    g.arc(30, 30, 21, 0, TAU);
    g.clip();
    for (let i = 0; i < 5; i++) slab(g, 9 + i * 8.6, 8, 7.4, 44, 0, i % 2 ? '#6d4e31' : '#76553a');
    g.restore();
    g.strokeStyle = '#8f8f99';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(30, 30, 25.5, 0, TAU);
    g.stroke();
    disc(g, 39, 24, 2.6, '#1a120b');
  },
  grave(g) {
    slab(g, 7, 5, 46, 50, 6, '#2b2b31');
    slab(g, 9, 6, 42, 46, 5, '#7c7c86');
    slab(g, 12, 9, 36, 40, 3, '#686872');
    g.fillStyle = '#34343b';
    g.fillRect(27.5, 15, 5, 27);
    g.fillRect(20, 22, 20, 5);
  },
  boulder(g) {
    const next = dice(3);
    const shape = (size: number, dy: number, color: string): void => {
      const roll = dice(8);
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < 9; i++) {
        const far = (24 + roll() * 6) * size;
        g.lineTo(30 + Math.cos((i / 9) * TAU) * far, 30 + dy + Math.sin((i / 9) * TAU) * far);
      }
      g.fill();
    };
    shape(1, 1, '#14181b');
    shape(0.92, 0, '#76878f');
    shape(0.62, -4, '#95a8b1');
    for (let i = 0; i < 6; i++) disc(g, 16 + next() * 28, 16 + next() * 28, 1.2, '#39454b');
  },
  stump(g) {
    disc(g, 30, 30, 26, '#1d1410');
    for (let i = 0; i < 7; i++) disc(g, 30 + Math.cos(i * 0.9) * 21, 30 + Math.sin(i * 0.9) * 21, 7.5, '#4d3728');
    disc(g, 30, 30, 20, '#96714f');
    g.strokeStyle = '#2f2118';
    g.lineWidth = 1.6;
    for (const r of [4, 9, 14]) {
      g.beginPath();
      g.arc(31, 29, r, 0, TAU);
      g.stroke();
    }
  },
};
export const thing = (what: keyof typeof THINGS): Texture => texture(60, 60, 3, THINGS[what]);

/** What looks out of a crate that isn't one. */
export const peek = (): Texture => texture(60, 60, 3, (g) => {
  slab(g, 13, 27.5, 34, 5.4, 2.6, '#120a05');
  for (const x of [23, 37]) {
    disc(g, x, 30.2, 2.5, '#ffd35c');
    disc(g, x, 30.2, 1, '#120a05');
  }
});

/** One table, however long it is, with what was left on it. */
export const table = (w: number, h: number): Texture => texture(w, h, 3, (g) => {
  const next = dice(w * 7 + h);
  slab(g, 1, 3, w - 2, h - 4, 4, '#2c1c12');
  const long = w >= h;
  const count = Math.max(4, Math.round((long ? h : w) / 14));
  for (let i = 0; i < count; i++) {
    const v = 1 + (next() - 0.5) * 0.16;
    const color = `rgb(${146 * v} ${103 * v} ${65 * v})`;
    if (long) slab(g, 2.5, 3.5 + (i * (h - 7)) / count, w - 5, (h - 7) / count - 1, 1, color);
    else slab(g, 2.5 + (i * (w - 5)) / count, 3.5, (w - 5) / count - 1, h - 7, 1, color);
  }
  g.fillStyle = '#5a3c26';
  for (const at of [9, (long ? w : h) - 15]) long ? g.fillRect(at, 3.5, 6, h - 7) : g.fillRect(2.5, at, w - 5, 6);
  // Plates, mugs, a candle and some bread. It was a good evening.
  for (let at = 38; at < (long ? w : h) - 26; at += 34 + next() * 22) {
    const side = (long ? h : w) * (0.3 + next() * 0.4);
    const [x, y] = long ? [at, side] : [side, at];
    const what = Math.floor(next() * 4);
    disc(g, x + 1, y + 2, 7, '#00000050');
    if (what === 0) { disc(g, x, y, 7.4, '#b9bac4'); disc(g, x, y, 5, '#8b8c97'); disc(g, x + 1, y, 2.6, '#8a5a35'); }
    else if (what === 1) { disc(g, x, y, 5, '#6a4a2e'); disc(g, x, y, 3.5, '#e0ac52'); slab(g, x + 4, y - 1.4, 4, 2.8, 1, '#6a4a2e'); }
    else if (what === 2) { slab(g, x - 8, y - 4.5, 16, 9, 4.5, '#b57c3f'); g.fillStyle = '#e0b173'; for (const dx of [-4, 0, 4]) g.fillRect(x + dx - 0.7, y - 3, 1.5, 6); }
    else { disc(g, x, y, 5, '#8f7a4a'); disc(g, x, y, 3.2, '#efe6cf'); disc(g, x, y, 1.7, '#ffb545'); }
  }
});

/** A few shards that glow by themselves. */
export const crystal = (): Texture => texture(44, 40, 4, (g) => {
  for (const [x, y, turn, long, wide] of [[14, 25, -0.5, 20, 7], [30, 26, 0.55, 18, 6.5], [22, 22, 0.02, 30, 9]]) {
    g.save();
    g.translate(x, y + 8);
    g.rotate(turn);
    for (const [part, color] of [[-1, '#7fd6d8'], [1, '#c9fbf7']] as const) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo((part * wide) / 2, -long * 0.12);
      g.lineTo((part * wide) / 2, -long * 0.68);
      g.lineTo(0, -long);
      g.fill();
    }
    g.restore();
  }
});

export const FLOORS: Record<Floor, () => Texture> = {
  cobbles: () => stones(11, 16, 13, 8, 50, 5, 0.03),
  slabs: () => stones(7, 8, 6, 5, 48, 0, 0.3),
  hall: () => stones(19, 6, 5, 3, 66, 3, 0.12),
  planks, soil, rock, rug,
};

/** Wood that has burned for a long time. */
export const charred = (): Texture => texture(132, 26, 3, (g) => {
  const next = dice(17);
  const ragged = (from: number, to: number, y: number): [number, number][] => Array.from({ length: 12 }, (_, i) => [from + ((to - from) * i) / 11, y + (next() - 0.5) * 3]);
  const shape = [...ragged(5, 127, 5), [131, 10], [124, 14], [129, 19], ...ragged(125, 7, 22), [2, 17], [9, 12], [3, 8]] as [number, number][];
  g.beginPath();
  shape.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  const round = g.createLinearGradient(0, 3, 0, 24);
  round.addColorStop(0, '#4b3a31');
  round.addColorStop(0.3, '#271c17');
  round.addColorStop(1, '#0c0807');
  g.fillStyle = round;
  g.fill();
  g.clip();
  // It splits across the grain, and only a few of the cracks still glow.
  for (let i = 0; i < 17; i++) {
    const x = 8 + i * 7.3 + next() * 3;
    const glows = next() < 0.35;
    g.strokeStyle = glows ? '#d9541c' : '#060403';
    g.lineWidth = glows ? 1.3 : 1.7;
    g.beginPath();
    g.moveTo(x, 4 + next() * 5);
    g.lineTo(x + next() * 4 - 2, 12 + next() * 3);
    g.lineTo(x + next() * 5 - 2, 18 + next() * 5);
    g.stroke();
  }
  g.strokeStyle = '#8f7c7038';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(8, 7);
  g.lineTo(122, 7.5);
  g.stroke();
});

/** Steps that go down into the dark, or up out of it. */
export const stairs = (): Texture => texture(96, 84, 3, (g) => {
  g.fillStyle = '#050506';
  g.fillRect(0, 0, 96, 84);
  for (let i = 0; i < 6; i++) {
    const v = 150 - i * 24;
    g.fillStyle = grey(v);
    g.fillRect(4 + i * 15, 4, 13.5, 76);
    g.fillStyle = '#ffffff30';
    g.fillRect(4 + i * 15, 4, 1.5, 76);
  }
  g.strokeStyle = '#a1a1aa';
  g.lineWidth = 3;
  g.strokeRect(2, 2, 92, 80);
});

export const hole = (): Texture => texture(110, 100, 3, (g) => {
  const next = dice(12);
  g.translate(55, 50);
  for (const [size, color] of [[1, '#ff6a2a70'], [0.93, '#140b07'], [0.84, '#020203']] as const) {
    const roll = dice(4);
    g.beginPath();
    for (let i = 0; i < 18; i++) {
      const far = (0.8 + roll() * 0.25) * size;
      g.lineTo(Math.cos((i / 18) * TAU) * 52 * far, Math.sin((i / 18) * TAU) * 46 * far);
    }
    g.fillStyle = color;
    g.fill();
  }
  g.fillStyle = '#4a3222';
  for (let i = 0; i < 7; i++) {
    g.save();
    g.rotate(next() * TAU);
    g.fillRect(30, -3, 16 + next() * 6, 6);
    g.restore();
  }
});

export const grate = (): Texture => texture(88, 88, 3, (g) => {
  g.fillStyle = '#020203';
  g.fillRect(0, 0, 88, 88);
  g.fillStyle = '#9a9aa6';
  for (let i = 0; i < 5; i++) {
    g.fillRect(12 + i * 14.5, 4, 5, 80);
    g.fillRect(4, 14 + i * 14.5, 80, 3);
  }
  g.strokeStyle = '#b9bac4';
  g.lineWidth = 5;
  g.strokeRect(2.5, 2.5, 83, 83);
});

/** An iron bowl on a stone, with a low light in it. It is round and pale, so that nobody takes it for a fire on the ground. */
export const basket = (): Texture => texture(60, 60, 3, (g) => {
  g.fillStyle = '#4a4a54';
  g.beginPath();
  g.roundRect(0, 0, 60, 60, 5);
  g.fill();
  g.fillStyle = '#ffffff22';
  g.fillRect(4, 1, 52, 2);
  g.fillStyle = '#00000050';
  g.beginPath();
  g.arc(30, 32, 27, 0, TAU);
  g.fill();
  const heat = g.createRadialGradient(30, 32, 2, 30, 30, 24);
  heat.addColorStop(0, '#e8b878');
  heat.addColorStop(0.45, '#7a5230');
  heat.addColorStop(1, '#1b1512');
  g.fillStyle = heat;
  g.beginPath();
  g.arc(30, 30, 24, 0, TAU);
  g.fill();
});

/** The iron around that light, in front of its flame. */
export const cage = (): Texture => texture(60, 60, 3, (g) => {
  const iron = (width: number, color: string): void => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(30, 30, 24, 0, TAU);
    for (const turn of [0.25, 0.75]) {
      const [x, y] = [Math.cos(turn * Math.PI) * 24, Math.sin(turn * Math.PI) * 24];
      g.moveTo(30 - x, 30 - y);
      g.lineTo(30 + x, 30 + y);
    }
    g.stroke();
  };
  iron(4.5, '#15151a');
  iron(1.6, '#77777f');
});

/** A beam of a roof, burned black with fire in its cracks. */
export const timber = (): Texture => texture(120, 40, 3, (g) => {
  g.fillStyle = '#3a2417';
  g.fillRect(0, 3, 120, 34);
  g.fillStyle = '#ffffff14';
  g.fillRect(0, 3, 120, 3);
  g.strokeStyle = '#ff7a2e';
  g.lineWidth = 1.6;
  const next = dice(9);
  for (let i = 0; i < 9; i++) {
    const [x, y] = [next() * 100, 8 + next() * 24];
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 10, y + next() * 5 - 2);
    g.lineTo(x + 20, y + next() * 5 - 2);
    g.stroke();
  }
});

export const bench = (): Texture => texture(56, 26, 4, (g) => {
  g.fillStyle = '#8a5a35';
  g.fillRect(0, 2, 56, 9);
  g.fillRect(0, 14, 56, 9);
  g.fillStyle = '#5a3a22';
  g.fillRect(6, 0, 6, 26);
  g.fillRect(44, 0, 6, 26);
});

export const bars = (): Texture => texture(30, 180, 3, (g) => {
  for (let i = 0; i < 9; i++) {
    g.fillStyle = '#8c8c98';
    g.beginPath();
    g.arc(15, 10 + i * 20, 6.5, 0, TAU);
    g.fill();
    g.fillStyle = '#d4d4d8';
    g.beginPath();
    g.arc(13.5, 8.5 + i * 20, 2.6, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#5b5b66';
  g.fillRect(12.5, 0, 5, 180);
});

export const crown = (): Texture => texture(44, 44, 4, (g) => {
  g.translate(22, 22);
  g.fillStyle = '#ffd35c';
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const far = i % 2 ? 13 : 21;
    g.lineTo(Math.cos((i / 16) * TAU) * far, Math.sin((i / 16) * TAU) * far);
  }
  g.closePath();
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(0, 0, 9.5, 0, TAU);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#ff5533';
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.arc(Math.cos((i / 8) * TAU) * 13.5, Math.sin((i / 8) * TAU) * 13.5, 1.8, 0, TAU);
    g.fill();
  }
});

/** The key that uses something. The usual one is in the letters of the app. */
export const key = (name: string): Texture => {
  const wide = name.length > 1 ? 18 + name.length * 8 : 30;
  return texture(wide, 30, 5, (g) => {
    g.fillStyle = '#18181bf0';
    g.beginPath();
    g.roundRect(1, 1, wide - 2, 28, 7);
    g.fill();
    g.strokeStyle = '#52525b';
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = '#fff';
    if (name !== 'F') {
      g.font = `600 14px ${getComputedStyle(document.body).fontFamily}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, wide / 2, 15.5);
      return;
    }
    ['#####', '#', '#', '####', '#', '#', '#'].forEach((row, y) => [...row].forEach((_, x) => {
      g.beginPath();
      g.arc(9 + x * 3, 6 + y * 3, 1.2, 0, TAU);
      g.fill();
    }));
  });
};
