import { around, type Door, type Edge, type Room, type Stop, type Turn, type Wall } from '../data/rooms.ts';
import type { EnemyKind } from '../data/enemies.ts';
import { PLANS, SHORTCUT, THINGS, WAYS, type Floor, type Plan, type PlanId } from '../data/village.ts';
import { WORLDS, type WorldId } from '../data/worlds.ts';
import { SQUARE } from '../tuning.ts';
import { distance, type Rect, type Vec } from './geometry.ts';
import { layOut, routeFor } from './route.ts';

/** What is around a room, by its floor. */
const AROUND: Record<Floor, Wall['looks']> = { cobbles: 'house', soil: 'trees', planks: 'bricks', slabs: 'bricks', rock: 'rock', hall: 'bricks', rug: 'bricks' };
/** How far that goes on, so that no screen shows an end of it. */
const BEYOND = 1500;
const tile = (x: number, y: number): Vec => ({ x: (x + 0.5) * SQUARE, y: (y + 0.5) * SQUARE });
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * SQUARE, y: y * SQUARE, w: w * SQUARE, h: h * SQUARE });
const SIDES: [letter: string, dx: number, dy: number][] = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];

/** Squares with the same letter, put together to as few rectangles as it takes. */
function blocks(rows: string[], letters: string): (Rect & { letter: string })[] {
  const found: (Rect & { letter: string })[] = [];
  const done = new Set<string>();
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (!letters.includes(letter) || done.has(`${x} ${y}`)) return;
    const same = (cx: number, cy: number): boolean => rows[cy]?.[cx] === letter && !done.has(`${cx} ${cy}`);
    let [w, h] = [1, 1];
    while (same(x + w, y)) w++;
    while (Array.from({ length: w }, (_, i) => x + i).every((cx) => same(cx, y + h))) h++;
    for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) done.add(`${cx} ${cy}`);
    found.push({ ...rect(x, y, w, h), letter });
  }));
  return found;
}

/** The lines between walls and floor, each as long as it can be. */
function rims(rows: string[], looks: (letter: string) => Wall['looks'] | null): Edge[] {
  const all: Edge[] = [];
  const at = (x: number, y: number): Wall['looks'] | null => (rows[y]?.[x] === undefined ? null : looks(rows[y][x]));
  const floor = (x: number, y: number): boolean => rows[y]?.[x] !== undefined && looks(rows[y][x]) === null;
  for (const [, dx, dy] of SIDES) {
    const [long, wide] = dx ? [rows.length, rows[0].length] : [rows[0].length, rows.length];
    for (let across = 0; across < wide; across++) {
      let start = -1;
      for (let i = 0; i <= long; i++) {
        const [x, y] = dx ? [across, i] : [i, across];
        const wall = at(x, y);
        const here = wall !== null && floor(x + dx, y + dy);
        if (start >= 0 && (!here || wall !== all.at(-1)!.looks)) start = -1;
        if (!here) continue;
        const [fx, fy] = [(x + Math.max(0, dx)) * SQUARE, (y + Math.max(0, dy)) * SQUARE];
        if (start < 0) {
          start = i;
          all.push({ x0: fx, y0: fy, x1: fx, y1: fy, looks: wall, dx, dy });
        }
        const last = all.at(-1)!;
        if (dx) last.y1 = fy + SQUARE;
        else last.x1 = fx + SQUARE;
      }
    }
  }
  return all;
}

/** The same room seen in a mirror, or lying on its side. Which way everybody looks turns along with it. */
function turned({ rows, who, patches = [], seats = [] }: Plan, { x, y, across }: Turn): { rows: string[]; patches: NonNullable<Plan['patches']>; seats: [number, number][]; facing: (letter: string) => number } {
  const [wide, high] = [rows[0].length, rows.length];
  const swap = (all: string[][], pairs: Record<string, string>): string[][] => all.map((row) => row.map((letter) => pairs[letter] ?? letter));
  let all = rows.map((row) => [...row]);
  if (x) all = swap(all.map((row) => row.reverse()), { E: 'W', W: 'E' });
  if (y) all = swap(all.reverse(), { N: 'S', S: 'N' });
  if (across) all = swap(all[0].map((_, i) => all.map((row) => row[i])), { N: 'W', W: 'N', E: 'S', S: 'E' });
  /** The corner that is up and to the left afterwards. */
  const place = (px: number, py: number, w = 0, h = 0): [number, number] => {
    const [nx, ny] = [x ? wide - px - w : px, y ? high - py - h : py];
    return across ? [ny, nx] : [nx, ny];
  };
  return {
    rows: all.map((row) => row.join('')),
    patches: patches.map(([floor, px, py, w, h]) => [floor, ...place(px, py, w, h), ...(across ? [h, w] : [w, h])] as [Floor, number, number, number, number]),
    seats: seats.map(([px, py]) => place(px, py)),
    facing: (letter) => {
      let angle = WAYS[who[letter].looks];
      if (x) angle = 180 - angle;
      if (y) angle = -angle;
      if (across) angle = 90 - angle;
      return ((angle + 540) % 360) - 180;
    },
  };
}

/** A room of some world, as the seed lays it out. It begins in the first one. */
export function build(world: WorldId, seed: number, id = 0): Room {
  const layout = WORLDS.find((w) => w.id === world)?.layout;
  return chamber(layout ? layOut(layout, world, seed) : routeFor(seed), id, world);
}
export const buildVillage = (seed: number, id = 0): Room => build('village', seed, id);

/** One room by itself, with all of its doors. Behind each is the same room again. */
export function roomAlone(plan: PlanId, boss?: EnemyKind): Room {
  const at = [[0, 0], [1, 0], [0, -1], [-1, 0], [0, 1]];
  return chamber(at.map(([x, y], id): Stop => ({ id, plan, x, y, depth: 0, next: id ? [0] : [1, 2, 3, 4], boss })), 0);
}

export function chamber(route: Stop[], id: number, world: WorldId = 'village'): Room {
  const stop = route[id];
  const { floor, who, hall: isHall, district } = PLANS[stop.plan];
  const { rows: drawing, patches, seats, facing } = turned(PLANS[stop.plan], stop.turn ?? {});
  const [cols, count] = [drawing[0].length, drawing.length];
  const [width, height] = [cols * SQUARE, count * SQUARE];
  const area = { x: 0, y: 0, w: width, h: height };
  const outer = AROUND[floor];
  const find = (letter: string): Vec | undefined => {
    const y = drawing.findIndex((row) => row.includes(letter));
    return y < 0 ? undefined : { x: drawing[y].indexOf(letter), y };
  };

  // A door is only there if the route leads that way. Then it is a gap in the wall.
  const rows = drawing.map((row) => [...row]);
  const doors: Door[] = [];
  for (const [letter, dx, dy] of SIDES) {
    const at = find(letter);
    if (!at) continue;
    const to = stop.next.find((n) => route[n].x - stop.x === dx && route[n].y - stop.y === dy);
    for (const i of [-1, 0, 1]) rows[at.y + (dx ? i : 0)][at.x + (dy ? i : 0)] = to === undefined ? '#' : '.';
    if (to === undefined) continue;
    doors.push({ to, dx, dy, ...tile(at.x, at.y), inside: tile(at.x - dx, at.y - dy), gate: dx ? rect(at.x, at.y - 1, 1, 3) : rect(at.x - 1, at.y, 3, 1) });
  }
  const grate = find('D');
  if (grate) doors.push({ to: SHORTCUT.find((n) => n !== id)!, dx: 0, dy: 0, hatch: true, ...tile(grate.x, grate.y), inside: tile(grate.x, grate.y) });

  const lines = rows.map((row) => row.join(''));
  const wall = (letter: string): Wall['looks'] | null => (letter === '#' ? outer : letter === 'H' || letter === 'A' ? 'house' : letter === 'M' ? 'bricks' : null);
  // A torch hangs on a wall, so whatever is next to it goes on behind it.
  const torches: Vec[] = [];
  const bare = lines.map((row, y) => [...row].map((letter, x) => {
    if (letter !== '^') return letter;
    const [, dx, dy] = [SIDES[2], SIDES[1], SIDES[3], SIDES[0]].find(([, sx, sy]) => lines[y + sy]?.[x + sx] !== undefined && !'#M^HA'.includes(lines[y + sy][x + sx]))!;
    const at = tile(x, y);
    torches.push({ x: at.x + dx * (SQUARE / 2 - 4), y: at.y + dy * (SQUARE / 2 - (dy > 0 ? 14 : 4)) });
    return [lines[y][x - 1], lines[y][x + 1], lines[y - 1]?.[x], lines[y + 1]?.[x]].includes('M') ? 'M' : '#';
  }).join(''));
  const all = (letter: string): Vec[] => bare.flatMap((row, y) => [...row].flatMap((l, x) => (l === letter ? [tile(x, y)] : [])));

  const hall = { x: SQUARE, y: SQUARE, w: width - 2 * SQUARE, h: height - 2 * SQUARE };
  const walls: Wall[] = [
    ...around(width, height, BEYOND, outer),
    ...blocks(bare, '#HAM').map(({ letter, ...b }): Wall => ({ ...b, looks: wall(letter)!, alight: letter === 'A' || undefined, outer: letter === '#' || undefined })),
    ...blocks(bare, Object.keys(THINGS).join('')).map(({ letter, ...b }): Wall => ({ ...b, looks: THINGS[letter] })),
  ];
  const marker = (letter: string): Vec => {
    const at = find(letter)!;
    return tile(at.x, at.y);
  };
  const start = find('@');
  // Without anything else said, a boss waits across from the door.
  const [inward] = doors;
  const seat = seats.length ? seats[Math.floor((stop.seat ?? 0) * seats.length)]
    : isHall ? [cols / 2 - inward.dx * (cols / 2 - 5.5), count / 2 - inward.dy * (count / 2 - 5.5)] : null;
  return {
    chamber: { world, route, doors, id, district }, width, height, walls, edges: rims(bare, wall),
    floors: [{ ...area, floor }, ...patches.map(([f, x, y, w, h]) => ({ ...rect(x, y, w, h), floor: f }))],
    fires: blocks(bare, 'F').map(({ x, y, w, h }) => ({ x, y, w, h, left: Infinity })),
    beams: blocks(bare, '=').map(({ x, y, w, h }) => ({ x, y, w, h, state: 'hangs', t: 0 })),
    torches: [...torches, ...all('*')], crystals: all('K'), links: [],
    start: start ? tile(start.x, start.y) : (doors.find((d) => d.dx < 0) ?? inward).inside,
    enemies: Object.entries(who).map(([letter, { kind, walks }]) => {
      const at = marker(letter);
      return { kind: stop.others?.[letter] ?? kind, ...at, facing: facing(letter), group: id + 1, rounds: walks ? [at, marker(walks)] : undefined };
    }),
    places: isHall ? { hall } : {},
    boss: stop.boss,
    seat: seat ? { x: seat[0] * SQUARE, y: seat[1] * SQUARE } : undefined,
    ambient: stop.dark,
    gate: isHall ? doors[0].gate : undefined,
    finds: stop.finds?.map(({ what, roll }) => ({ what, ...lies(bare, doors, roll) })),
  };
}

/** A quiet place for something to lie in: on free ground that can be walked to, and away from the doors. */
function lies(rows: string[], doors: Door[], roll: number): Vec {
  const free = (x: number, y: number): boolean => rows[y]?.[x] !== undefined && !'#^HAM*KF=CBGTRU'.includes(rows[y][x]);
  const at = doors[0].inside;
  const reached = [{ x: Math.floor(at.x / SQUARE), y: Math.floor(at.y / SQUARE) }];
  const seen = new Set([`${reached[0].x} ${reached[0].y}`]);
  for (const { x, y } of reached) for (const [, dx, dy] of SIDES) {
    const key = `${x + dx} ${y + dy}`;
    if (seen.has(key) || !free(x + dx, y + dy)) continue;
    seen.add(key);
    reached.push({ x: x + dx, y: y + dy });
  }
  const places = reached.map(({ x, y }) => tile(x, y)).filter((p) => doors.every((d) => distance(d, p) > SQUARE * 4));
  return (places.length ? places : [at])[Math.floor(roll * Math.max(1, places.length))];
}
