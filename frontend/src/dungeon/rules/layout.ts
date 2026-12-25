import { PLANS, type Layer, type Plan, type Pool } from '../data/village.ts';
import type { Rect } from './geometry.ts';

/** Right, down, left, up. */
export type Side = 0 | 1 | 2 | 3;
export const SIDES: Side[] = [0, 1, 2, 3];
export const OUT: [x: number, y: number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const back = (side: Side): Side => ((side + 2) % 4) as Side;

/** A room in its place, counted in squares. */
export interface Spot extends Rect {
  plan: Plan;
  /** Mirrored left to right, mirrored top to bottom, and with rows and columns swapped. */
  turned: [flipX: boolean, flipY: boolean, swap: boolean];
  doors: Set<Side>;
  /** The rooms that a way leads to. */
  next: Set<number>;
}
type Point = [x: number, y: number];
export interface Way { points: Point[]; from: number; to: number }
export interface Layout { spots: Spot[]; ways: Way[]; /** Where the way down is. */ last: number; /** How many ways each room is from the first. */ far: number[] }

/** No layer gets larger than this in either direction. */
const MOST = { x: 150, y: 100 };
const SIZE = 340;
/** Rooms keep this far from each other, unless a way joins them. */
const APART = 2;

/** The first square outside of a door. */
export function doorOf({ x, y, w, h }: Rect, side: Side): Point {
  if (side === 0) return [x + w, y + (h - 1) / 2];
  if (side === 1) return [x + (w - 1) / 2, y + h];
  return side === 2 ? [x - 1, y + (h - 1) / 2] : [x + (w - 1) / 2, y - 1];
}

/** Every square of a way that is three wide. */
export function* squares(points: Point[]): Generator<Point> {
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    const [wide, high] = [x0 === x1 ? 1 : 0, x0 === x1 ? 0 : 1];
    for (let y = Math.min(y0, y1) - high; y <= Math.max(y0, y1) + high; y++) for (let x = Math.min(x0, x1) - wide; x <= Math.max(x0, x1) + wide; x++) yield [x, y];
    if (i < points.length - 1) for (let y = y1 - 1; y <= y1 + 1; y++) for (let x = x1 - 1; x <= x1 + 1; x++) yield [x, y];
  }
}

/** A way from one door to another with as few bends as possible, or none if they don't face each other. */
function route(a: Rect, from: Side, b: Rect, to: Side): Point[] | null {
  const [[ax, ay], [bx, by]] = [doorOf(a, from), doorOf(b, to)];
  const [dx, dy] = OUT[from];
  const ahead = (bx - ax) * dx + (by - ay) * dy;
  if (to === back(from)) {
    if (ahead < 0) return null;
    if (dx ? ay === by : ax === bx) return ahead ? [[ax, ay], [bx, by]] : null;
    // A bend needs a wall on both sides, and a step to the side at least the width of the way.
    if (ahead < 4 || Math.abs(dx ? by - ay : bx - ax) < 4) return null;
    const half = Math.floor(ahead / 2);
    return dx ? [[ax, ay], [ax + half * dx, ay], [ax + half * dx, by], [bx, by]] : [[ax, ay], [ax, ay + half * dy], [bx, ay + half * dy], [bx, by]];
  }
  if (to === from) return null;
  const [ex, ey] = OUT[to];
  if (ahead < 2 || (ax - bx) * ex + (ay - by) * ey < 2) return null;
  return dx ? [[ax, ay], [bx, ay], [bx, by]] : [[ax, ay], [ax, by], [bx, by]];
}

const long = (points: Point[]): number => points.slice(1).reduce((sum, [x, y], i) => sum + Math.abs(x - points[i][0]) + Math.abs(y - points[i][1]), 0);

/** Puts the rooms of a layer next to each other as they come, and joins them. No two are alike. */
export function layOut(layer: Layer, random: () => number, used: Set<string>): Layout {
  for (let tries = 0; tries < 60; tries++) {
    const before = new Set(used);
    const layout = attempt(layer, random, before);
    if (!layout) continue;
    for (const name of before) used.add(name);
    return layout;
  }
  throw new Error(`No room for the ${layer.id}`);
}

function attempt(layer: Layer, random: () => number, used: Set<string>): Layout | null {
  const roll = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
  const any = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const spots: Spot[] = [];
  const ways: Way[] = [];
  /** Which room each square belongs to, counted from one, and -1 for ways. */
  const owner = new Int16Array(SIZE * SIZE);
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? -1 : owner[y * SIZE + x]);

  function draw(pool: Pool): Omit<Spot, 'x' | 'y'> | null {
    // What is dug looks different each time, so it may come again.
    const fresh = PLANS[pool].filter((p) => 'digs' in p || !used.has(p.name));
    if (!fresh.length) return null;
    const plan = any(fresh);
    const hall = pool === 'hall';
    const turned: Spot['turned'] = [!hall && random() < 0.5, random() < 0.5, !hall && random() < 0.5];
    const [w, h] = 'digs' in plan ? any(plan.sizes) : [plan.rows[0].length, plan.rows.length];
    return { plan, turned, w: turned[2] ? h : w, h: turned[2] ? w : h, doors: new Set(), next: new Set() };
  }

  const fits = (r: Rect): boolean => {
    for (let y = r.y - APART; y < r.y + r.h + APART; y++) for (let x = r.x - APART; x < r.x + r.w + APART; x++) if (at(x, y)) return false;
    const all = [...spots, r];
    const span = (low: (s: Rect) => number, high: (s: Rect) => number): number => Math.max(...all.map(high)) - Math.min(...all.map(low));
    return span((s) => s.x, (s) => s.x + s.w) <= MOST.x && span((s) => s.y, (s) => s.y + s.h) <= MOST.y;
  };

  /** Whether a way touches nothing but its two doors. */
  const free = (points: Point[], a: number, b: number, coming?: Rect): boolean => {
    const ends = [points[0], points[points.length - 1]];
    for (const [x, y] of squares(points)) {
      if (at(x, y)) return false;
      const door = ends.some(([ex, ey]) => Math.abs(x - ex) <= 1 && Math.abs(y - ey) <= 1);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const who = at(x + dx, y + dy);
        if (who && (!door || (who !== a + 1 && who !== b + 1))) return false;
        if (!door && coming && x + dx >= coming.x && x + dx < coming.x + coming.w && y + dy >= coming.y && y + dy < coming.y + coming.h) return false;
      }
    }
    return true;
  };

  function put(spot: Spot): number {
    spots.push(spot);
    for (let y = spot.y; y < spot.y + spot.h; y++) owner.fill(spots.length, y * SIZE + spot.x, y * SIZE + spot.x + spot.w);
    return spots.length - 1;
  }

  function join(points: Point[], a: number, from: Side, b: number, to: Side): void {
    for (const [x, y] of squares(points)) owner[y * SIZE + x] = -1;
    ways.push({ points, from: a, to: b });
    spots[a].doors.add(from);
    spots[b].doors.add(to);
    spots[a].next.add(b);
    spots[b].next.add(a);
  }

  /** Finds a place next to some room that is already there. */
  function attach(pool: Pool): boolean {
    for (let tries = 0; tries < 120; tries++) {
      const room = draw(pool);
      if (!room) return false;
      // Mostly it goes on from the newest one, which makes the way through long, and sometimes it branches off.
      const host = random() < 0.55 ? spots.length - 1 : roll(0, spots.length - 1);
      const side = pool === 'hall' ? 0 : any(SIDES);
      if (spots[host].doors.has(side)) continue;
      const aside = random() < 0.4 ? 0 : any([-1, 1]) * roll(4, 10);
      const gap = pool === 'hall' ? 6 : roll(aside ? 5 : 3, 9);
      const [dx, dy] = OUT[side];
      const [x, y] = doorOf(spots[host], side);
      const spot: Spot = {
        ...room,
        x: dx ? (dx > 0 ? x + gap : x - gap - room.w + 1) : x + aside - (room.w - 1) / 2,
        y: dy ? (dy > 0 ? y + gap : y - gap - room.h + 1) : y + aside - (room.h - 1) / 2,
      };
      const points = route(spots[host], side, spot, back(side));
      if (!points || !fits(spot) || !free(points, host, spots.length, spot)) continue;
      join(points, host, side, put(spot), back(side));
      used.add(spot.plan.name);
      return true;
    }
    return false;
  }

  const first = draw(layer.first);
  if (!first) return null;
  used.add(first.plan.name);
  put({ ...first, x: Math.floor((SIZE - first.w) / 2), y: Math.floor((SIZE - first.h) / 2) });
  const pools = [...layer.has];
  const count = roll(...layer.rooms);
  while (pools.length < count) pools.push(any(layer.draws));
  for (let i = pools.length - 1; i > 0; i--) {
    const j = roll(0, i);
    [pools[i], pools[j]] = [pools[j], pools[i]];
  }
  for (const pool of pools) if (!attach(pool)) return null;
  if (layer.last && !attach(layer.last)) return null;

  // Some ways around, so that not every room has to be left through the door that led in.
  const chances: { points: Point[]; a: number; from: Side; b: number; to: Side }[] = [];
  for (let a = 0; a < spots.length; a++) for (let b = a + 1; b < spots.length; b++) for (const from of SIDES) for (const to of SIDES) {
    const points = spots[a].next.has(b) ? null : route(spots[a], from, spots[b], to);
    if (points && long(points) < 34) chances.push({ points, a, from, b, to });
  }
  for (let left = layer.loops; left && chances.length;) {
    const [{ points, a, from, b, to }] = chances.splice(roll(0, chances.length - 1), 1);
    if (spots[a].next.has(b) || spots[a].doors.has(from) || spots[b].doors.has(to) || !free(points, a, b)) continue;
    join(points, a, from, b, to);
    left--;
  }

  const far = spots.map((_, i) => (i ? Infinity : 0));
  for (const line = [0]; line.length;) {
    const i = line.shift()!;
    for (const n of spots[i].next) if (far[n] === Infinity) {
      far[n] = far[i] + 1;
      line.push(n);
    }
  }
  const last = layer.last ? spots.length - 1 : far.indexOf(Math.max(...far));
  // Whoever goes down has seen something of each layer.
  if (!layer.last && far[last] < 3) return null;

  // It starts in the corner, with a square around it for the walls.
  const [left, top] = [Math.min(...spots.map((s) => s.x), ...ways.flatMap((w) => w.points.map(([x]) => x - 1))) - 1, Math.min(...spots.map((s) => s.y), ...ways.flatMap((w) => w.points.map(([, y]) => y - 1))) - 1];
  return {
    spots: spots.map((s) => ({ ...s, x: s.x - left, y: s.y - top })),
    ways: ways.map((w) => ({ ...w, points: w.points.map(([x, y]): Point => [x - left, y - top]) })),
    last, far,
  };
}
