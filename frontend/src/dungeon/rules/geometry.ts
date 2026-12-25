export interface Vec { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Circle extends Vec { radius: number }

export const TAU = Math.PI * 2;
export const rad = (degrees: number): number => (degrees * Math.PI) / 180;
export const clamp = (v: number, low: number, high: number): number => Math.min(Math.max(v, low), high);
export const distance = (a: Vec, b: Vec): number => Math.hypot(b.x - a.x, b.y - a.y);
export const angleTo = (a: Vec, b: Vec): number => Math.atan2(b.y - a.y, b.x - a.x);

/** The shortest way from one angle to another, between -PI and PI. */
export function turnTo(from: number, to: number): number {
  const d = (to - from) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
}

/** Turns toward an angle by at most some amount. */
export const turnBy = (from: number, to: number, most: number): number => from + clamp(turnTo(from, to), -most, most);

/** Moves v toward a target by at most some amount, in place. */
export function approach(v: Vec, x: number, y: number, most: number): void {
  const [dx, dy] = [x - v.x, y - v.y];
  const d = Math.hypot(dx, dy);
  const part = d <= most ? 1 : most / d;
  v.x += dx * part;
  v.y += dy * part;
}

/** Pushes a circle out of every wall along the shortest way, which lets it slide along them. */
export function pushOut(c: Circle, walls: Rect[]): boolean {
  let touched = false;
  for (const w of walls) {
    const nx = clamp(c.x, w.x, w.x + w.w);
    const ny = clamp(c.y, w.y, w.y + w.h);
    const [dx, dy] = [c.x - nx, c.y - ny];
    const d = Math.hypot(dx, dy);
    if (d >= c.radius) continue;
    touched = true;
    if (d > 0) {
      c.x = nx + (dx / d) * c.radius;
      c.y = ny + (dy / d) * c.radius;
      continue;
    }
    // Its middle is inside, so it leaves through the nearest side.
    const sides = [c.x - w.x, w.x + w.w - c.x, c.y - w.y, w.y + w.h - c.y];
    const nearest = sides.indexOf(Math.min(...sides));
    if (nearest === 0) c.x = w.x - c.radius;
    else if (nearest === 1) c.x = w.x + w.w + c.radius;
    else if (nearest === 2) c.y = w.y - c.radius;
    else c.y = w.y + w.h + c.radius;
  }
  return touched;
}

/** Whether nothing stands between two points. Room can be left on both sides of the line. */
export function clear(a: Vec, b: Vec, walls: Rect[], room = 0): boolean {
  // This runs thousands of times in every frame of a crowded fight, so it creates nothing and gives up early.
  const [ax, ay, dx, dy] = [a.x, a.y, b.x - a.x, b.y - a.y];
  const [left, right] = [Math.min(ax, b.x) - room, Math.max(ax, b.x) + room];
  const [top, bottom] = [Math.min(ay, b.y) - room, Math.max(ay, b.y) + room];
  for (const w of walls) {
    if (w.x >= right || w.x + w.w <= left || w.y >= bottom || w.y + w.h <= top) continue;
    let t0 = 0;
    let t1 = 1;
    if (dx !== 0) {
      const p = (w.x - room - ax) / dx;
      const q = (w.x + w.w + room - ax) / dx;
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (dy !== 0) {
      const p = (w.y - room - ay) / dy;
      const q = (w.y + w.h + room - ay) / dy;
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 < t1) return false;
  }
  return true;
}

/** Whether a circle touches a slice of a disc. The slice goes from one angle to another, counted from the middle. */
export function inSlice(center: Vec, middle: number, from: number, to: number, reach: number, c: Circle): boolean {
  const d = distance(center, c);
  if (d > reach + c.radius) return false;
  if (d <= c.radius) return true;
  const slack = Math.asin(Math.min(1, c.radius / d));
  const at = turnTo(middle, angleTo(center, c));
  return at >= from - slack && at <= to + slack;
}

/** Random numbers that come out the same for the same seed. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
