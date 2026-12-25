import type { Beam, Edge, Fire, Link, Low, Patch, Room, Wall } from '../data/rooms.ts';
import { BANDS, LAYERS, type BandName, type Floor, type Layer } from '../data/village.ts';
import { SQUARE } from '../tuning.ts';
import { place, type Ground } from './bands.ts';
import { digCave, digMaze } from './digs.ts';
import { clear, dice, distance, type Rect, type Vec } from './geometry.ts';
import { OUT, doorOf, layOut, squares, type Layout, type Side, type Spot } from './layout.ts';

/** The layers lie this many squares apart, so that nobody sees or hears one from another. */
const APART = 30;
/** What the squares of the map can be, besides nothing. Everything after the floor blocks the way. */
const FLOOR = 1;
const LOOKS: Wall['looks'][] = ['bricks', 'house', 'rock', 'basket', 'crates', 'grave', 'table', 'barrel', 'boulder', 'stump'];
const code = (looks: Wall['looks']): number => LOOKS.indexOf(looks) + FLOOR + 1;
const TALL = code('rock');
/** What a wall is on each floor, and what stands around there. */
const WALL_ON: Record<Floor, Wall['looks']> = { cobbles: 'house', soil: 'house', planks: 'bricks', slabs: 'bricks', rock: 'rock', hall: 'bricks' };
const LOW_ON: Record<Floor, Low> = { cobbles: 'crates', soil: 'grave', planks: 'table', slabs: 'barrel', rock: 'boulder', hall: 'table' };
/** What the numbers in a drawing can turn into. Below the ground hardly anything burns. */
const ABOVE = ['#', '#', '#', 'o', 'o', 'f', '.', '.'];
const BELOW = ['#', '#', '#', 'o', 'o', '.', '.'];
/** Nobody waits closer than this to where the player begins, or comes down. */
const [FROM_START, FROM_STAIRS] = [340, 270];

const middle = (x: number, y: number): Vec => ({ x: (x + 0.5) * SQUARE, y: (y + 0.5) * SQUARE });

/** One room with everything that was found out about it while it was put down. */
interface Built extends Spot { id: string; floor: Floor; marks: Vec[]; /** The door that leads back up. */ entry: Side }
interface Level { layer: Layer; layout: Layout; rooms: Built[]; area: Rect }

/** Draws a new village with everything below it: which rooms there are, how they hang together, and who waits where. */
export function buildVillage(seed: number): Room {
  const random = dice(seed);
  const roll = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
  const any = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const shuffled = <T>(list: readonly T[]): T[] => {
    const all = [...list];
    for (let i = all.length - 1; i > 0; i--) {
      const j = roll(0, i);
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all;
  };

  // First all layers are laid out, one below the other.
  const used = new Set<string>();
  const levels: Level[] = [];
  let [WIDTH, HEIGHT] = [0, 1];
  for (const layer of LAYERS) {
    const layout = layOut(layer, random, used);
    const [xs, ys] = [layout.ways.flatMap((w) => w.points.map(([x]) => x + 2)), layout.ways.flatMap((w) => w.points.map(([, y]) => y + 2))];
    const [w, h] = [Math.max(...xs, ...layout.spots.map((s) => s.x + s.w)) + 1, Math.max(...ys, ...layout.spots.map((s) => s.y + s.h)) + 1];
    const top = HEIGHT;
    const rooms = layout.spots.map((s, i): Built => {
      const up = [...s.doors].map((side) => ({ side, to: layout.ways.find((way) => (way.from === i && same(way.points[0], doorOf(s, side))) || (way.to === i && same(way.points[way.points.length - 1], doorOf(s, side))))! }));
      const nearest = up.map(({ side, to }) => ({ side, far: layout.far[to.from === i ? to.to : to.from] })).sort((a, b) => a.far - b.far)[0];
      return { ...s, y: s.y + top, id: layer.last && i === layout.last ? layer.last : `${layer.id} ${i}`, floor: s.plan.floor, marks: [], entry: nearest.side };
    });
    for (const way of layout.ways) for (const p of way.points) p[1] += top;
    levels.push({ layer, layout, rooms, area: scaled({ x: 0, y: top - 1, w, h: h + 2 }) });
    WIDTH = Math.max(WIDTH, w);
    HEIGHT += h + APART;
  }
  HEIGHT += 2 - APART;

  const grid = new Uint8Array(WIDTH * HEIGHT);
  const hot = new Uint8Array(WIDTH * HEIGHT);
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? 0 : grid[y * WIDTH + x]);
  const put = (x: number, y: number, what: number): void => void (grid[y * WIDTH + x] = what);
  /** Whether somebody can stand on a square without burning. */
  const cool = (x: number, y: number): boolean => at(x, y) === FLOOR && !hot[y * WIDTH + x];
  const roomy = (x: number, y: number, reach: number): boolean => {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (!cool(x + dx, y + dy)) return false;
    return true;
  };

  const floors: Patch[] = [];
  const fires: Fire[] = [];
  const beams: Beam[] = [];
  const torches: Vec[] = [];
  const crystals: Vec[] = [];
  const enemies: Room['enemies'] = [];
  const links: Link[] = [];
  const places: Room['places'] = {};
  let start: Vec = { x: 0, y: 0 };

  for (const { rooms } of levels) for (const room of rooms) stamp(room);
  for (const { layer, layout } of levels) {
    for (const { points } of layout.ways) {
      const fresh = [...squares(points)].filter(([x, y]) => {
        if (at(x, y)) return false;
        put(x, y, FLOOR);
        return true;
      });
      const mine = new Set(fresh.map(([x, y]) => y * WIDTH + x));
      const [left, top] = [Math.min(...fresh.map(([x]) => x)), Math.min(...fresh.map(([, y]) => y))];
      const [right, bottom] = [Math.max(...fresh.map(([x]) => x)), Math.max(...fresh.map(([, y]) => y))];
      floors.push(...merge(right - left + 1, bottom - top + 1, (x, y) => (mine.has((top + y) * WIDTH + left + x) ? 1 : 0)).map((r) => ({ ...scaled({ ...r, x: left + r.x, y: top + r.y }), floor: layer.ways })));
    }
  }

  /** Writes a room into the grid, turned the way it is. */
  function stamp(room: Built): void {
    const { plan, turned: [flipX, flipY, swap], x: left, y: top, w, h } = room;
    const rows = 'rows' in plan ? plan.rows : (plan.digs === 'cave' ? digCave : digMaze)(w, h, room.doors, random);
    const letterAt = (x: number, y: number): string => {
      if (!('rows' in plan)) return rows[y][x];
      const [c, r] = swap ? [y, x] : [x, y];
      return rows[flipY ? rows.length - 1 - r : r][flipX ? rows[0].length - 1 - c : c];
    };
    const turns = new Map(['1', '2', '3', '4'].map((digit) => [digit, any(room.floor === 'cobbles' || room.floor === 'soil' || room.floor === 'planks' ? ABOVE : BELOW)]));
    const letters = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => turns.get(letterAt(x, y)) ?? letterAt(x, y)));
    const area = scaled(room);
    floors.push({ ...area, floor: room.floor });
    places[room.id] = area;
    letters.forEach((row, y) => row.forEach((letter, x) => {
      const [gx, gy] = [left + x, top + y];
      const low = ('low' in plan && plan.low) || LOW_ON[room.floor];
      put(gx, gy, letter === '#' ? code(WALL_ON[room.floor]) : letter === '*' ? code('basket') : letter === 'o' ? code(low) : FLOOR);
      if (letter === 'f' || letter === 'b') hot[gy * WIDTH + gx] = 1;
      if (letter === '*') torches.push(middle(gx, gy));
      if (letter === 'g') room.marks.push(middle(gx, gy));
      if (letter === 's') start = middle(gx, gy);
    }));
    const found = (letter: string): Rect[] => merge(w, h, (x, y) => (letters[y][x] === letter ? 1 : 0)).map((r) => scaled({ ...r, x: left + r.x, y: top + r.y }));
    fires.push(...found('f').map((r) => ({ ...r, left: Infinity })));
    beams.push(...found('b').map((r) => ({ ...r, state: 'hangs' as const, t: 0 })));
  }

  // Whatever touches the ground without being any is a wall.
  const open = (x: number, y: number): boolean => at(x, y) === FLOOR || at(x, y) > TALL;
  for (const { layer, area } of levels) {
    const [top, bottom] = [area.y / SQUARE, (area.y + area.h) / SQUARE];
    for (let y = Math.max(1, top); y < Math.min(HEIGHT - 1, bottom); y++) for (let x = 1; x < WIDTH - 1; x++) {
      if (!open(x, y)) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!at(x + dx, y + dy)) put(x + dx, y + dy, code(layer.rim));
    }
  }

  const arrivals = [{ at: start, far: FROM_START }];
  /** A place for stairs: off the lanes between the doors, and away from others like it. */
  function nook(room: Built, wish: (at: Vec) => number = () => random()): Vec {
    const doors = [...room.doors].map((side) => inner(room, side).at);
    const found: { at: Vec; good: number }[] = [];
    // In a cave there may be no place with room on all sides.
    for (const reach of [1, 0]) if (!found.length) for (let y = room.y + 1; y < room.y + room.h - 1; y++) for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      const here = middle(x, y);
      if (!roomy(x, y, reach) || [...links.flatMap((l) => [l.a, l.b]), start].some((v) => distance(v, here) < SQUARE * 4)) continue;
      const inTheWay = doors.some((d) => distance(d, here) < SQUARE * 2.6) ? 1 : 0;
      found.push({ at: here, good: wish(here) - inTheWay * 1e5 });
    }
    if (!found.length) throw new Error(`No place for stairs in ${room.id}`);
    return found.reduce((a, b) => (b.good > a.good ? b : a)).at;
  }
  const between = ({ rooms, layout }: Level): Built[] => rooms.filter((_, i) => i && i !== layout.last);
  levels.slice(1).forEach((below, i) => {
    const above = levels[i];
    const last = above.rooms[above.layout.last];
    const entry = inner(last, last.entry).at;
    // The stairs are at the far end of the last room.
    links.push({ kind: 'stairs', a: nook(last, (v) => distance(v, entry) + random() * 250), b: nook(below.rooms[0]) });
    arrivals.push({ at: links[links.length - 1].b, far: FROM_STAIRS });
    if (below.layer.last) return;
    // A floor that gave way is quicker, and leads to somewhere in the middle.
    const from = between(above);
    const houses = from.filter((r) => r.floor === 'planks');
    const hole: Link = { kind: 'hole', a: nook(any(houses.length ? houses : from)), b: { x: 0, y: 0 } };
    links.push(hole);
    hole.b = nook(any(between(below)));
    arrivals.push({ at: hole.b, far: FROM_STAIRS });
  });
  // The way back up from the caves to where it all begins. Once opened, it is a way down.
  const caves = levels[levels.length - 2];
  const side = shuffled(between(caves)).sort((a, b) => a.doors.size - b.doors.size)[0];
  const grate: Link = { kind: 'grate', a: nook(levels[0].rooms[0]), b: nook(side) };
  links.push(grate);
  arrivals.push({ at: grate.b, far: FROM_STAIRS });

  /** Whether somebody stands at a point already, or walks past it. */
  const crossed = (v: Vec): boolean => {
    const near = { x: v.x - SQUARE * 1.3, y: v.y - SQUARE * 1.3, w: SQUARE * 2.6, h: SQUARE * 2.6 };
    return enemies.some((e) => !clear(e, e, [near]) || e.rounds?.some((p, i, all) => i && !clear(all[i - 1], p, [near])));
  };

  let groups = 0;
  for (const level of levels) fill(level);
  for (const { layer, layout, rooms } of levels) if (layer.id !== 'village') light(rooms, layout);

  /** Lets the bands of a layer spread over its rooms. */
  function fill({ layer, layout, rooms }: Level): void {
    const marks = new Map(rooms.map((room) => [room, shuffled(room.marks.filter((m) => arrivals.every((a) => distance(a.at, m) > a.far + 40)))]));
    const settle = (name: BandName, room: Built, spot: Vec): void => {
      const band = BANDS[name];
      const stairs = links.flatMap((l) => [l.a, l.b]);
      const ground: Ground = {
        free: (x, y, r) => [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].every(([dx, dy]) => cool(Math.floor((x + dx * (r + 3)) / SQUARE), Math.floor((y + dy * (r + 3)) / SQUARE)))
          && arrivals.every((a) => distance(a.at, { x, y }) > a.far),
        open: (v) => roomy(Math.floor(v.x / SQUARE), Math.floor(v.y / SQUARE), 2) && stairs.every((l) => distance(l, v) > SQUARE * 2.5) && !crossed(v) && [...room.doors].every((s) => distance(inner(room, s).at, v) > SQUARE * 3.5),
        doors: [room.entry, ...[...room.doors].filter((s) => s !== room.entry)].map((s) => inner(room, s)),
        goals: [...room.marks, ...[...room.doors].map((s) => outer(room, s))],
        random,
      };
      const { members, stands } = place(band, spot, ground);
      groups++;
      if (stands === 'camp') {
        put(Math.floor(spot.x / SQUARE), Math.floor(spot.y / SQUARE), code('basket'));
        torches.push(spot);
      }
      enemies.push(...members.map(({ kind, x, y, angle, rounds }) => ({ kind, x, y, facing: (angle * 180) / Math.PI, group: groups, rounds })));
    };

    if (layer.guards.length) {
      const last = rooms[layout.last];
      const down = links.find((l) => l.kind === 'stairs' && distance(l.a, { x: (last.x + last.w / 2) * SQUARE, y: (last.y + last.h / 2) * SQUARE }) < Math.max(last.w, last.h) * SQUARE)!.a;
      const spots = marks.get(last)!.sort((a, b) => distance(a, down) - distance(b, down));
      if (spots.length) settle(any(layer.guards), last, spots.shift()!);
    }
    let bag: BandName[] = [];
    const next = (): BandName => (bag.length ? bag : (bag = shuffled(layer.bands))).pop()!;
    if (layer === LAYERS[0]) {
      const [spot] = marks.get(rooms[0])!;
      if (spot) settle('scouts', rooms[0], spot);
    }
    const taken = shuffled(rooms.filter((r, i) => i && r.id !== layer.last && marks.get(r)!.length));
    // One room lies still, which makes the others louder.
    if (taken.length > 5) taken.shift();
    let left = Math.round((rooms.length - 1) * layer.crowd);
    for (let round = 0; left > 0 && round < 3; round++) {
      for (const room of shuffled(taken)) {
        const spot = left > 0 && marks.get(room)!.pop();
        if (!spot) continue;
        settle(next(), room, spot);
        left--;
      }
    }
  }

  /** Below the ground torches hang on the walls, and in the caves something else glows. */
  function light(rooms: Built[], { ways }: Layout): void {
    const hang = (x: number, y: number, list: Vec[]): boolean => {
      if (!cool(x, y)) return false;
      const [side] = shuffled(OUT.filter(([dx, dy]) => at(x + dx, y + dy) > FLOOR && at(x + dx, y + dy) <= TALL));
      const spot = side && { x: (x + 0.5 + side[0] * 0.44) * SQUARE, y: (y + 0.5 + side[1] * 0.44) * SQUARE };
      if (!spot || [...torches, ...crystals].some((t) => distance(t, spot) < SQUARE * 5.5)) return false;
      list.push(spot);
      return true;
    };
    for (const room of rooms) {
      if (room.id === 'hall') continue;
      const [list, count] = room.floor === 'rock' ? [crystals, (room.w * room.h) / 75] : [torches, (room.w * room.h) / 110];
      for (let tries = 0, hung = 0; tries < 90 && hung < count; tries++) if (hang(roll(room.x, room.x + room.w - 1), roll(room.y, room.y + room.h - 1), list)) hung++;
    }
    const rocky = rooms[1].floor === 'rock';
    for (const { points } of ways) {
      const all = [...squares(points)];
      for (let tries = 0; tries < 12; tries++) if (hang(...any(all), rocky ? crystals : torches)) break;
    }
  }

  const walls: Wall[] = merge(WIDTH, HEIGHT, (x, y) => Math.max(0, at(x, y) - FLOOR)).map((r) => ({ ...scaled(r), looks: LOOKS[r.what - 1] }));
  const { hall } = places;
  return {
    width: WIDTH * SQUARE, height: HEIGHT * SQUARE, walls, floors, fires, beams, torches, crystals, enemies, start, links, places,
    layers: levels.map(({ layer, area }) => ({ id: layer.id, area })),
    edges: edges(WIDTH, HEIGHT, (x, y) => at(x, y) > FLOOR && at(x, y) <= TALL, open),
    gate: { x: hall.x - SQUARE * 0.75, y: hall.y + hall.h / 2 - SQUARE * 1.5, w: SQUARE * 0.5, h: SQUARE * 3 },
  };
}

const same = (a: [number, number], b: [number, number]): boolean => a[0] === b[0] && a[1] === b[1];

/** The square just inside of a door, and which way leads in. */
function inner(room: Rect, side: Side): { at: Vec; inward: number } {
  const [x, y] = doorOf(room, side);
  const [dx, dy] = OUT[side];
  return { at: middle(x - dx, y - dy), inward: Math.atan2(-dy, -dx) };
}

/** A few steps outside of a door. */
function outer(room: Rect, side: Side): Vec {
  const [x, y] = doorOf(room, side);
  return middle(x + OUT[side][0] * 2, y + OUT[side][1] * 2);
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
function edges(width: number, height: number, solid: (x: number, y: number) => boolean, open: (x: number, y: number) => boolean): Edge[] {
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
  line(width, height, solid, open, (from, to, y) => ({ x0: from, y0: y, x1: to, y1: y }));
  line(height, width, (y, x) => solid(x, y), (y, x) => open(x, y), (from, to, x) => ({ x0: x, y0: from, x1: x, y1: to }));
  return found;
}
