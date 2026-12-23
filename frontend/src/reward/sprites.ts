/** Pictures drawn once and stamped many times. Anything blurred, clipped or curved belongs here. */

/** Draws into a new canvas whose coordinates are CSS pixels, sharp on dense screens. */
export function paint(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const ratio = window.devicePixelRatio;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(Math.ceil(width * ratio), 1);
  canvas.height = Math.max(Math.ceil(height * ratio), 1);
  const g = canvas.getContext('2d')!;
  g.scale(ratio, ratio);
  draw(g);
  return canvas;
}

/**
 * Turns a vector drawing into a bitmap. Boss art has an ink filter that takes many milliseconds,
 * and a browser runs it again every time the vector version is drawn.
 */
export async function bitmap(source: string, size: number): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return paint(size, size, (g) => g.drawImage(image, 0, 0, size, size));
}

export const COIN_FRAMES = 12;
export const COIN_CELL = 32;
const coins = new Map<string, HTMLCanvasElement>();

/** Every angle of a spinning coin, side by side. */
export function coinStrip(color: string): HTMLCanvasElement {
  let strip = coins.get(color);
  if (!strip) {
    const radius = COIN_CELL / 2 - 1;
    strip = document.createElement('canvas');
    strip.width = COIN_CELL * COIN_FRAMES;
    strip.height = COIN_CELL;
    const g = strip.getContext('2d')!;
    for (let i = 0; i < COIN_FRAMES; i++) {
      const turn = i / (COIN_FRAMES - 1);
      const [x, y] = [COIN_CELL * (i + 0.5), COIN_CELL / 2];
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, y, Math.max(turn * radius, 1.5), radius, 0, 0, Math.PI * 2);
      g.fill();
      if (turn > 0.35) {
        g.fillStyle = '#ffffff8c';
        g.fillRect(x - radius * 0.12, y - radius * 0.5, radius * 0.24, radius);
      }
    }
    coins.set(color, strip);
  }
  return strip;
}

export interface Shard {
  picture: HTMLCanvasElement;
  /** Middle of the shard within the art, 0 to 1. */
  u: number;
  v: number;
  size: number;
}

/** Breaks a square picture into straight-edged shards that fit together exactly. */
export function shatter(image: CanvasImageSource, size: number, count: number): Shard[] {
  const seeds = Array.from({ length: count }, () => ({ x: Math.random() * size, y: Math.random() * size }));
  return seeds.flatMap((seed) => {
    // Each shard is the area nearer to its own seed than to any other.
    let shape = [
      { x: 0, y: 0 },
      { x: size, y: 0 },
      { x: size, y: size },
      { x: 0, y: size },
    ];
    for (const other of seeds) {
      if (other === seed) continue;
      const [nx, ny] = [other.x - seed.x, other.y - seed.y];
      const edge = (nx * (seed.x + other.x) + ny * (seed.y + other.y)) / 2;
      const side = (p: { x: number; y: number }) => p.x * nx + p.y * ny - edge;
      shape = shape.flatMap((p, i) => {
        const next = shape[(i + 1) % shape.length];
        const [a, b] = [side(p), side(next)];
        const cut = { x: p.x + ((next.x - p.x) * a) / (a - b), y: p.y + ((next.y - p.y) * a) / (a - b) };
        if (a <= 0) return b <= 0 ? [p] : [p, cut];
        return b <= 0 ? [cut] : [];
      });
    }
    if (shape.length < 3) return [];
    const reach = Math.ceil(Math.max(...shape.map((p) => Math.hypot(p.x - seed.x, p.y - seed.y)))) + 1;
    const picture = paint(reach * 2, reach * 2, (g) => {
      g.translate(reach - seed.x, reach - seed.y);
      g.beginPath();
      shape.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.clip();
      g.drawImage(image, 0, 0, size, size);
    });
    return [{ picture, u: seed.x / size, v: seed.y / size, size: reach * 2 }];
  });
}
