import { CanvasSource, Texture } from 'pixi.js';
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

/** Shingles, some of which have burned away. */
export const roof = (): Texture => texture(240, 240, 2, (g) => {
  const next = dice(77);
  g.fillStyle = '#0c0807';
  g.fillRect(0, 0, 240, 240);
  for (let row = 0; row < 12; row++) {
    for (let i = 0; i < 10; i++) {
      const v = 62 + next() * 26;
      const burned = next() < 0.12;
      const x = i * 24 + (row % 2) * 12;
      for (const at of [x, x - 240]) {
        g.fillStyle = burned ? '#2e1c15' : `rgb(${v + 26} ${v * 0.78} ${v * 0.66})`;
        g.beginPath();
        g.roundRect(at + 0.7, row * 20 - 2, 22.6, 21, [0, 0, 6, 6]);
        g.fill();
        g.fillStyle = '#ffffff12';
        g.fillRect(at + 2, row * 20 + 14, 19, 1.5);
      }
    }
  }
});

export const FLOORS: Record<Floor, () => Texture> = {
  cobbles: () => stones(11, 16, 13, 8, 50, 5, 0.03),
  slabs: () => stones(7, 8, 6, 5, 48, 0, 0.3),
  hall: () => stones(19, 6, 5, 3, 66, 3, 0.12),
  planks,
};

/** What glows under a fire: mostly burned black, with some of it still red. */
export const coals = (): Texture => texture(120, 120, 2, (g) => {
  const next = dice(5);
  g.fillStyle = '#b8380f';
  g.fillRect(0, 0, 120, 120);
  for (let i = 0; i < 150; i++) {
    const [x, y, r, turn] = [next() * 120, next() * 120, 5 + next() * 8, next() * 3];
    g.fillStyle = next() < 0.86 ? grey(15 + next() * 14, 6) : '#5e1d0b';
    for (const dx of [0, 120, -120]) for (const dy of [0, 120, -120]) {
      g.beginPath();
      g.ellipse(x + dx, y + dy, r, r * 0.62, turn, 0, TAU);
      g.fill();
    }
  }
});

/** One tongue of fire, with its foot at the bottom. It fades out where it is thin. */
export const flame = (): Texture => texture(48, 84, 2, (g) => {
  const tongue = (wide: number, high: number, foot: string, tip: string, blur: number): void => {
    const light = g.createLinearGradient(0, 80, 0, 80 - high);
    light.addColorStop(0, foot);
    light.addColorStop(0.35, foot);
    light.addColorStop(1, tip);
    g.filter = `blur(${blur}px)`;
    g.fillStyle = light;
    g.beginPath();
    g.moveTo(24, 80);
    g.bezierCurveTo(24 - wide * 1.4, 80, 24 - wide * 0.9, 80 - high * 0.45, 24 - wide * 0.15, 80 - high);
    g.bezierCurveTo(24 + wide * 0.35, 80 - high * 0.6, 24 + wide * 1.45, 78, 24, 80);
    g.fill();
  };
  tongue(17, 74, '#e0480ccc', '#c02a0600', 5);
  tongue(11, 56, '#ff8a26d0', '#ff6a1000', 3);
  tongue(5, 26, '#ffd98ab0', '#ffb84a00', 2.5);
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

/** An iron bowl on a stone. */
export const basket = (): Texture => texture(60, 60, 3, (g) => {
  g.fillStyle = '#4a4a54';
  g.beginPath();
  g.roundRect(0, 0, 60, 60, 5);
  g.fill();
  g.fillStyle = '#ffffff22';
  g.fillRect(4, 1, 52, 2);
  // Coals up to the brim, brightest in the middle.
  const heat = g.createRadialGradient(30, 30, 2, 30, 30, 36);
  heat.addColorStop(0, '#ffb347');
  heat.addColorStop(0.5, '#e8551c');
  heat.addColorStop(1, '#6e1c08');
  g.fillStyle = heat;
  g.fillRect(6, 6, 48, 48);
  const next = dice(11);
  g.save();
  g.beginPath();
  g.rect(6, 6, 48, 48);
  g.clip();
  for (let i = 0; i < 26; i++) {
    g.fillStyle = grey(16 + next() * 16, 6);
    g.beginPath();
    g.ellipse(6 + next() * 48, 6 + next() * 48, 3.5 + next() * 3.5, 2.5 + next() * 2.5, next() * 3, 0, TAU);
    g.fill();
  }
  g.restore();
  g.strokeStyle = '#17120f';
  g.lineWidth = 2;
  g.strokeRect(6, 6, 48, 48);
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
