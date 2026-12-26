import { around, type Door, type Edge, type Room, type Stop, type Wall } from '../data/rooms.ts';
import type { EnemyKind } from '../data/enemies.ts';
import { HALL, LOOSE, PLANS, SHORTCUT, THINGS, WAYS, type District, type Floor, type PlanId } from '../data/village.ts';
import { ADDED, WORLDS, type Layout, type WorldId } from '../data/worlds.ts';
import { SQUARE } from '../tuning.ts';
import { dice, distance, type Rect, type Vec } from './geometry.ts';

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

/** A route is only a list of map positions and connections. Each room gets its own local space when entered. */
export function routeFor(seed: number): Stop[] {
  const random = dice(seed);
  function shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  const route: Stop[] = [];
  const put = (id: number, x: number, y: number, depth: number): void => {
    route[id] = { id, plan: id, x, y, depth, next: [] };
  };
  const join = (a: number, b: number): void => {
    route[a].next.push(b);
    route[b].next.push(a);
  };
  put(0, 0, 1, 0);
  let previous = 0;
  // Three districts. Leave a gap in a different row and grow branches from a guaranteed crossing.
  for (const [depth, first, last, others] of [
    [0, 1, 5, [2, 3, 4, 6, 7, 8]],
    [1, 9, 13, [10, 11, 12, 14, 15, 16]],
    [2, 17, 21, [18, 19, 20, 22, 23, 24]],
  ] as const) {
    const left = 1 + depth * 3;
    const gap = Math.floor(random() * 3);
    const row = shuffle([0, 1, 2].filter((y) => y !== gap))[0];
    put(first, left, 1, depth);
    put(last, left + 2, 1, depth);
    join(previous, first);
    previous = last;
    const slots = shuffle([...others]);
    const local = [first, last, ...others];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) {
      if (x === 1 ? y === gap : y === 1) continue;
      put(slots.pop()!, left + x, y, depth);
    }
    const across = local.filter((id) => route[id].y === row).sort((a, b) => route[a].x - route[b].x);
    const path = row === 1 ? across : [first, ...across, last];
    for (let i = 1; i < path.length; i++) join(path[i - 1], path[i]);
    const edges = shuffle(local.flatMap((a) => local.filter((b) => b > a && distance(route[a], route[b]) === 1 && !route[a].next.includes(b)).map((b) => [a, b])));
    const reached = new Set(path);
    while (reached.size < local.length) {
      const index = edges.findIndex(([a, b]) => reached.has(a) !== reached.has(b));
      const [a, b] = edges.splice(index, 1)[0];
      join(a, b);
      reached.add(a).add(b);
    }
    // A second way through, sometimes with an extra cross-connection.
    for (const [a, b] of edges.slice(0, random() < 0.4 ? 2 : 1)) join(a, b);
  }
  const side = random() < 0.5 ? 0 : 2;
  put(25, 10, 1, 3);
  put(26, 10, side, 3);
  put(27, 11, side, 3);
  put(28, 11, 1, 3);
  put(HALL, 12, 1, 3);
  join(previous, 25);
  join(25, 26);
  join(26, 27);
  join(27, 28);
  join(25, 28);
  join(28, HALL);
  return add(route, seed);
}

/** How many made rooms one district can have in one run, and how often somebody else stands where a guard would. */
const [MOST_ADDED, HAUNTED] = [2, 0.3];

/** Lets what was made into the village. It has dice of its own, so that the village itself stays as it is for each seed. */
function add(route: Stop[], seed: number): Stop[] {
  const random = dice(seed * 31 + 7);
  const pick = <T>(from: T[]): T => from.splice(Math.floor(random() * from.length), 1)[0];
  for (const stop of route) stop.plan = ADDED.instead[stop.id] ?? stop.plan;
  for (const district of Object.keys(LOOSE) as District[]) {
    const [rooms, slots] = [[...ADDED.rooms[district]], LOOSE[district].filter((id) => !(id in ADDED.instead))];
    for (let i = 0; i < MOST_ADDED && rooms.length && slots.length > 1; i++) route[pick(slots)].plan = pick(rooms);
  }
  const bosses: EnemyKind[] = ['king', ...ADDED.bosses];
  route[HALL].boss = bosses[Math.floor(random() * bosses.length)];
  return haunt(route, (stop) => PLANS[stop.plan].district, random);
}

/** Who and what else is in the rooms this time. `where` is the place that a room counts as. */
function haunt(route: Stop[], where: (stop: Stop) => string, random: () => number): Stop[] {
  for (const stop of route) {
    for (const [letter, { kind }] of Object.entries(PLANS[stop.plan].who)) {
      const others = ADDED.haunts.filter((h) => h.insteadOf === kind && h.places.includes(where(stop)));
      if (others.length && random() < HAUNTED) (stop.others ??= {})[letter] = others[Math.floor(random() * others.length)].kind;
    }
  }
  for (const { what, count, places } of ADDED.finds) {
    const rooms = route.filter((stop) => stop.id && !PLANS[stop.plan].hall && places.includes(where(stop)));
    for (let i = 0; i < count && rooms.length; i++) (rooms.splice(Math.floor(random() * rooms.length), 1)[0].finds ??= []).push({ what, roll: random() });
  }
  return route;
}

/** Lays out any other world: one district after the other, each grown room by room in three rows. */
export function layOut({ start, hall, boss, districts }: Layout, world: WorldId, seed: number): Stop[] {
  const random = dice(seed);
  const one = <T>(from: T[]): T => from[Math.floor(random() * from.length)];
  const route: Stop[] = [];
  const put = (plan: Stop['plan'], x: number, y: number, depth: number, dark?: number): Stop => {
    const stop: Stop = { id: route.length, plan, x, y, depth, next: [], dark };
    route.push(stop);
    return stop;
  };
  const join = (a: Stop, b: Stop): void => {
    a.next.push(b.id);
    b.next.push(a.id);
  };
  const near = (a: Stop, b: Stop): boolean => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  let last = put(start, 0, 1, 0, districts[0].dark);
  districts.forEach(({ rooms, dark }, depth) => {
    const left = last.x + 1;
    const plans = [...rooms];
    const next = (): Stop['plan'] => plans.splice(Math.floor(random() * plans.length), 1)[0];
    const first = put(next(), left, last.y, depth, dark);
    join(last, first);
    const here = [first];
    // It is about as wide as it takes to fill two of the three rows.
    const wide = Math.max(1, Math.ceil(rooms.length / 2.2));
    while (plans.length) {
      const free = here.flatMap((from) => ([[1, 0], [0, 1], [0, -1], [-1, 0]] as const)
        .map(([dx, dy]) => ({ from, x: from.x + dx, y: from.y + dy }))
        .filter(({ x, y }) => x >= left && x < left + wide && y >= 0 && y <= 2 && !here.some((s) => s.x === x && s.y === y)));
      // The last ones have to reach the other end.
      const far = Math.max(...here.map((s) => s.x));
      const onward = free.filter((f) => f.x > far);
      const { from, x, y } = one(onward.length && plans.length <= left + wide - 1 - far ? onward : free);
      const stop = put(next(), x, y, depth, dark);
      join(from, stop);
      here.push(stop);
    }
    const loops = here.flatMap((a) => here.filter((b) => b.id > a.id && near(a, b) && !a.next.includes(b.id)).map((b) => [a, b]));
    for (let i = 0; i < 2 && loops.length; i++) {
      const [a, b] = loops.splice(Math.floor(random() * loops.length), 1)[0];
      join(a, b);
    }
    const end = Math.max(...here.map((s) => s.x));
    last = one(here.filter((s) => s.x === end));
  });
  const end = put(hall, last.x + 1, last.y, districts.length - 1, districts.at(-1)!.dark);
  end.boss = boss;
  join(last, end);
  return haunt(route, () => world, random);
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
  const { floor, rows: drawing, who, patches = [], hall: isHall, district } = PLANS[route[id].plan];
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
  const stop = route[id];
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
  const start = find('@') ?? { x: 1, y: find('W')!.y };
  return {
    chamber: { world, route, doors, id, district }, width, height, walls, edges: rims(bare, wall),
    floors: [{ ...area, floor }, ...patches.map(([f, x, y, w, h]) => ({ ...rect(x, y, w, h), floor: f }))],
    fires: blocks(bare, 'F').map(({ x, y, w, h }) => ({ x, y, w, h, left: Infinity })),
    beams: blocks(bare, '=').map(({ x, y, w, h }) => ({ x, y, w, h, state: 'hangs', t: 0 })),
    torches: [...torches, ...all('*')], crystals: all('K'), links: [],
    start: tile(start.x, start.y),
    enemies: Object.entries(who).map(([letter, { kind, looks, walks }]) => {
      const at = marker(letter);
      return { kind: stop.others?.[letter] ?? kind, ...at, facing: WAYS[looks], group: id + 1, rounds: walks ? [at, marker(walks)] : undefined };
    }),
    places: isHall ? { hall } : {},
    boss: stop.boss,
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
