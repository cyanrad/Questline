import type { EnemyKind } from '../data/enemies.ts';
import type { Beam, Edge, Fire, Link, Patch, Room, Wall } from '../data/rooms.ts';
import { GROUPS, LINKS, PLACES, PLANS, WAYS, type Floor, type Place } from '../data/village.ts';
import { SQUARE } from '../tuning.ts';
import { dice, type Rect, type Vec } from './geometry.ts';

const [WIDTH, HEIGHT] = [182, 84];
/** What the squares of the map can be, besides nothing. Everything from WALL on blocks the way. */
const [FLOOR, WALL, HOUSE, BASKET] = [1, 2, 3, 4];
const SOLID: Record<string, number> = { '#': WALL, '*': BASKET };

const middle = (x: number, y: number): Vec => ({ x: (x + 0.5) * SQUARE, y: (y + 0.5) * SQUARE });

/** Draws a new village: which rooms stand where, which way around, and who waits in them. */
export function buildVillage(seed: number): Room {
  const random = dice(seed);
  const any = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
  const grid = new Uint8Array(WIDTH * HEIGHT);
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? 0 : grid[y * WIDTH + x]);
  const put = (x: number, y: number, what: number): void => void (grid[y * WIDTH + x] = what);

  const floors: Patch[] = [];
  const fires: Fire[] = [];
  const beams: Beam[] = [];
  const torches: Vec[] = [];
  const enemies: Room['enemies'] = [];
  const spots = new Map<string, Vec>();
  const places: Room['places'] = {};
  let start: Vec = { x: 0, y: 0 };
  /** The same room never comes twice in one village. */
  const used = new Set<string>();
  let groups = 0;

  for (const place of PLACES) {
    const plan = any(PLANS[place.pool].filter((p) => !used.has(p.name)));
    used.add(plan.name);
    const [flipX, flipY] = place.pool === 'outskirts' || place.pool === 'hall' ? [false, random() < 0.5] : [random() < 0.5, random() < 0.5];
    const [w, h] = [plan.rows[0].length, plan.rows.length];
    const [left, top] = [place.x - (w - 1) / 2, place.y - (h - 1) / 2];
    const area = { x: left * SQUARE, y: top * SQUARE, w: w * SQUARE, h: h * SQUARE };
    floors.push({ ...area, floor: plan.floor });
    places[place.id] = area;
    const waiting: Vec[] = [];
    const burning: boolean[][] = [];
    const falling: boolean[][] = [];
    for (let y = 0; y < h; y++) {
      burning.push([]);
      falling.push([]);
      for (let x = 0; x < w; x++) {
        const letter = plan.rows[flipY ? h - 1 - y : y][flipX ? w - 1 - x : x];
        const [gx, gy] = [left + x, top + y];
        put(gx, gy, letter === '#' && plan.floor === 'cobbles' ? HOUSE : (SOLID[letter] ?? FLOOR));
        burning[y].push(letter === 'f');
        falling[y].push(letter === 'b');
        if (letter === '*') torches.push(middle(gx, gy));
        if (letter === 'g') waiting.push(middle(gx, gy));
        if (letter === 'x') spots.set(place.id, middle(gx, gy));
        if (letter === 's') start = middle(gx, gy);
      }
    }
    const back = (r: Rect): Rect => ({ x: (left + r.x) * SQUARE, y: (top + r.y) * SQUARE, w: r.w * SQUARE, h: r.h * SQUARE });
    fires.push(...merge(w, h, (x, y) => (burning[y][x] ? 1 : 0)).map((r) => ({ ...back(r), left: Infinity })));
    beams.push(...merge(w, h, (x, y) => (falling[y][x] ? 1 : 0)).map((r) => ({ ...back(r), state: 'hangs' as const, t: 0 })));
    fill(place, waiting);
  }

  /** Lets a list of groups take some of the places that are marked for them. */
  function fill(place: Place, waiting: Vec[]): void {
    for (const name of any(place.groups)) {
      if (!waiting.length) throw new Error(`No place for ${name} in the ${place.id}`);
      const [spot] = waiting.splice(Math.floor(random() * waiting.length), 1);
      const group: EnemyKind[] = GROUPS[name];
      const turn = random() * 6.28;
      groups++;
      group.forEach((kind, i) => {
        const around = turn + (i / group.length) * 6.28;
        const far = group.length === 1 ? 0 : 26;
        // Most of them stand around and look at each other, and one keeps watch.
        const facing = i === 0 ? around : around + Math.PI;
        enemies.push({ kind, x: spot.x + Math.cos(around) * far, y: spot.y + Math.sin(around) * far, facing: (facing * 180) / Math.PI, group: groups });
      });
    }
  }

  for (const { floor, points } of WAYS) {
    for (let i = 1; i < points.length; i++) {
      const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
      const [left, right, top, bottom] = [Math.min(x0, x1) - (x0 === x1 ? 1 : 0), Math.max(x0, x1) + (x0 === x1 ? 1 : 0), Math.min(y0, y1) - (y0 === y1 ? 1 : 0), Math.max(y0, y1) + (y0 === y1 ? 1 : 0)];
      // Only outside of the rooms, which keep their own ground.
      const fresh = merge(right - left + 1, bottom - top + 1, (x, y) => (at(left + x, top + y) === 0 ? 1 : 0));
      floors.push(...fresh.map((r) => ({ ...scaled({ ...r, x: left + r.x, y: top + r.y }), floor })));
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) if (at(x, y) === 0) put(x, y, FLOOR);
      if (points.length > 2 && i < points.length - 1) for (let y = y1 - 1; y <= y1 + 1; y++) for (let x = x1 - 1; x <= x1 + 1; x++) if (at(x, y) === 0) {
        put(x, y, FLOOR);
        floors.push({ ...scaled({ x, y, w: 1, h: 1 }), floor });
      }
    }
  }

  // Whatever touches the ground without being any is a wall.
  const open = (x: number, y: number): boolean => at(x, y) === FLOOR || at(x, y) === BASKET;
  for (let y = 1; y < HEIGHT - 1; y++) {
    for (let x = 1; x < WIDTH - 1; x++) {
      if (!open(x, y)) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!at(x + dx, y + dy)) put(x + dx, y + dy, WALL);
    }
  }
  const looks: Wall['looks'][] = ['bricks', 'house', 'basket'];
  const walls: Wall[] = merge(WIDTH, HEIGHT, (x, y) => Math.max(0, at(x, y) - FLOOR)).map((r) => ({ ...scaled(r), looks: looks[r.what - 1] }));

  const links: Link[] = LINKS.map(({ kind, from, to }) => {
    const [a, b] = [spots.get(from)!, spots.get(to)!];
    return { kind, a, b: kind === 'hole' ? { x: b.x + SQUARE * 1.5, y: b.y } : b };
  });
  const hall = places.hall;
  return {
    width: WIDTH * SQUARE, height: HEIGHT * SQUARE, walls, floors, fires, beams, torches, enemies, start, links, places,
    edges: edges(at, open),
    gate: { x: hall.x - SQUARE * 0.75, y: hall.y + hall.h / 2 - SQUARE * 1.5, w: SQUARE * 0.5, h: SQUARE * 3 },
  };
}

const scaled = (r: Rect): Rect => ({ x: r.x * SQUARE, y: r.y * SQUARE, w: r.w * SQUARE, h: r.h * SQUARE });

/** Puts squares of the same sort together into as few rectangles as is easy. */
function merge(width: number, height: number, what: (x: number, y: number) => number): (Rect & { what: number })[] {
  const taken = new Uint8Array(width * height);
  const found: (Rect & { what: number })[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sort = what(x, y);
      if (!sort || taken[y * width + x]) continue;
      const same = (cx: number, cy: number): boolean => cx < width && cy < height && !taken[cy * width + cx] && what(cx, cy) === sort;
      let w = 1;
      while (same(x + w, y)) w++;
      let h = 1;
      const whole = (cy: number): boolean => {
        for (let i = 0; i < w; i++) if (!same(x + i, cy)) return false;
        return true;
      };
      while (whole(y + h)) h++;
      for (let cy = y; cy < y + h; cy++) taken.fill(1, cy * width + x, cy * width + x + w);
      found.push({ x, y, w, h, what: sort });
    }
  }
  return found;
}

/** The lines between the ground and whatever blocks the way, as long as they go. */
function edges(at: (x: number, y: number) => number, open: (x: number, y: number) => boolean): Edge[] {
  const found: Edge[] = [];
  const line = (long: number, wide: number, solid: (i: number, j: number) => boolean, free: (i: number, j: number) => boolean, make: (from: number, to: number, j: number) => Edge): void => {
    for (let j = 1; j < wide; j++) {
      let from = -1;
      for (let i = 0; i <= long; i++) {
        const here = i < long && ((solid(i, j) && free(i, j - 1)) || (free(i, j) && solid(i, j - 1)));
        if (here && from < 0) from = i;
        if (!here && from >= 0) {
          found.push(make(from * SQUARE, i * SQUARE, j * SQUARE));
          from = -1;
        }
      }
    }
  };
  const solid = (x: number, y: number): boolean => at(x, y) === WALL || at(x, y) === HOUSE;
  line(WIDTH, HEIGHT, solid, open, (from, to, y) => ({ x0: from, y0: y, x1: to, y1: y }));
  line(HEIGHT, WIDTH, (y, x) => solid(x, y), (y, x) => open(x, y), (from, to, x) => ({ x0: x, y0: from, x1: x, y1: to }));
  return found;
}
