/**
 * Carves an outline as if by a chisel: the surface climbs away from every edge and meets in ridges
 * along the middle. Crystals are cut into flat facets as well.
 */
export function carveNormals(outline: string, faceted: boolean, size: number): Uint8Array<ArrayBuffer> {
  const canvas = new OffscreenCanvas(size, size);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.scale(size / 512, size / 512);
  g.fill(new Path2D(outline));
  const alpha = g.getImageData(0, 0, size, size).data;
  const inside = new Float32Array(size * size);
  for (let i = 0; i < inside.length; i++) inside[i] = alpha[i * 4 + 3] / 255;
  const height = carve(distances(inside, size), size, faceted);

  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[clampTo(y, size) * size + clampTo(x, size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) / 2;
      const dy = (at(x, y + 1) - at(x, y - 1)) / 2;
      const length = Math.hypot(dx, dy, 1);
      // Rows of a texture run upward, and rows of a canvas downward.
      const o = ((size - 1 - y) * size + x) * 4;
      data[o] = (-dx / length) * 127.5 + 127.5;
      data[o + 1] = (dy / length) * 127.5 + 127.5;
      data[o + 2] = (1 / length) * 127.5 + 127.5;
      data[o + 3] = 255;
    }
  }
  return data;
}

const clampTo = (value: number, size: number) => Math.min(Math.max(value, 0), size - 1);

function carve(distance: Float32Array, size: number, faceted: boolean): Float32Array {
  const reach = size * 0.09;
  const height = new Float32Array(size * size);
  for (let i = 0; i < height.length; i++) {
    const t = Math.min(distance[i] / reach, 1);
    // Steep at the edge, nearly level on top.
    height[i] = reach * 0.62 * Math.sin((t * Math.PI) / 2);
  }
  if (faceted) {
    // Every facet belongs to its nearest seed and leans its own way.
    const seeds = Array.from({ length: 34 }, (_, i) => {
      const spin = (n: number) => ((Math.sin((i + 1) * n) * 43758.5453) % 1 + 1) % 1;
      return { x: spin(12.9898) * size, y: spin(78.233) * size, dx: (spin(39.425) - 0.5) * 1.1, dy: (spin(93.989) - 0.5) * 1.1 };
    });
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (distance[y * size + x] <= 0) continue;
        let near = Infinity;
        let tilt = 0;
        for (const s of seeds) {
          const d = (x - s.x) ** 2 + (y - s.y) ** 2;
          if (d < near) [near, tilt] = [d, (x - s.x) * s.dx + (y - s.y) * s.dy];
        }
        height[y * size + x] += tilt;
      }
    }
  }
  return soften(height, size, Math.round((faceted ? 1 : 3) * (size / 512)));
}

/** How far each covered pixel is from the nearest edge, in two sweeps. */
function distances(inside: Float32Array, size: number): Float32Array {
  const d = new Float32Array(size * size);
  for (let i = 0; i < d.length; i++) d[i] = inside[i] > 0.5 ? 1e6 : 0;
  const relax = (i: number, x: number, y: number, dx: number, dy: number, cost: number) => {
    const [nx, ny] = [x + dx, y + dy];
    const other = nx < 0 || ny < 0 || nx >= size || ny >= size ? 0 : d[ny * size + nx];
    if (other + cost < d[i]) d[i] = other + cost;
  };
  const steps = [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-2, -1, 2.236], [-1, -2, 2.236], [1, -2, 2.236], [2, -1, 2.236]];
  for (const sign of [1, -1]) {
    for (let n = 0; n < d.length; n++) {
      const i = sign > 0 ? n : d.length - 1 - n;
      if (d[i] === 0) continue;
      for (const [dx, dy, cost] of steps) relax(i, i % size, Math.floor(i / size), dx * sign, dy * sign, cost);
    }
  }
  return d;
}

/** Rounds hard creases a little, as polishing would. */
function soften(source: Float32Array, size: number, radius: number): Float32Array {
  let from = source;
  for (const step of [1, size]) {
    const to = new Float32Array(from.length);
    for (let i = 0; i < from.length; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += from[Math.min(Math.max(i + k * step, 0), from.length - 1)];
      to[i] = sum / (radius * 2 + 1);
    }
    from = to;
  }
  return from;
}
