import type { EnemyKind } from '../data/enemies.ts';
import type { Stop, Turn } from '../data/rooms.ts';
import { GENTLE, HALL, HALLS, LOOSE, PLANS, VILLAGE, type District, type PlanId } from '../data/village.ts';
import { ADDED, type Layout, type WorldId } from '../data/worlds.ts';
import { dice } from './geometry.ts';

type Random = () => number;
type Dir = readonly [number, number];
const DIRS: Dir[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/**
 * How a way grows. It leans somewhere (`lean`) and bends by up to `bends` from one district to the next, squeezes in
 * between other rooms only rarely (`crowd`), and sometimes goes on from the newest room instead of any (`winds`).
 * The hall is at least `deep` of the longest way in, and otherwise anywhere in the last two districts.
 */
const GROWS = { lean: 0.9, bends: Math.PI * 1.3, crowd: 0.22, winds: 3, loops: 2, loop: 0.65, deep: 0.6 };

const shuffle = <T>(from: readonly T[], random: Random): T[] => {
  const items = [...from];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};

/** One of them, by how much each of them weighs. */
function draw<T extends { weight: number }>(from: T[], random: Random): T | null {
  let left = random() * from.reduce((sum, o) => sum + o.weight, 0);
  return from.find((o) => (left -= o.weight) < 0) ?? from.at(-1) ?? null;
}

/** How many doors away from one room all the others are. */
export function stepsFrom(route: Stop[], id: number): Map<number, number> {
  const steps = new Map([[id, 0]]);
  for (const [at, n] of steps) for (const to of route[at].next) if (!steps.has(to)) steps.set(to, n + 1);
  return steps;
}

/**
 * Puts rooms next to each other, one district after the other, in whatever shape chance gives them. Nobody can tell
 * from outside where the hall is: it is the only room that is never on the way to another one, but not the only dead end.
 */
function grow(stops: Omit<Stop, 'x' | 'y' | 'next' | 'depth'>[], start: number, districts: number[][], hall: number, random: Random): Stop[] | null {
  const route: Stop[] = [];
  const taken = new Set<string>();
  const free = (x: number, y: number): boolean => !taken.has(`${x} ${y}`);
  const put = (id: number, x: number, y: number, depth: number): void => {
    route[id] = { ...stops[id], x, y, depth, next: [] };
    taken.add(`${x} ${y}`);
  };
  const join = (a: number, b: number): void => {
    route[a].next.push(b);
    route[b].next.push(a);
  };
  let lean = random() * 2 * Math.PI;
  /** The next room, at one of those that are there. */
  const add = (id: number, from: number[], depth: number, winds = 0): boolean => {
    const at = draw(from.flatMap((host) => DIRS.map(([dx, dy]) => ({ host, x: route[host].x + dx, y: route[host].y + dy, dx, dy }))
      .filter(({ x, y }) => free(x, y))
      .map((o) => ({
        ...o,
        weight: Math.exp(GROWS.lean * (o.dx * Math.cos(lean) + o.dy * Math.sin(lean))) * GROWS.crowd ** (DIRS.filter(([dx, dy]) => !free(o.x + dx, o.y + dy)).length - 1) *
          (host === from.at(-1) ? 1 + winds : 1),
      }))), random);
    if (!at) return false;
    put(id, at.x, at.y, depth);
    join(at.host, id);
    return true;
  };

  put(start, 0, 0, 0);
  let exits = [start];
  for (const [depth, rooms] of districts.entries()) {
    const winds = random() * GROWS.winds;
    for (const [i, id] of rooms.entries()) if (!add(id, i ? rooms.slice(0, i) : exits, depth, i ? winds : 0)) return null;
    const near = shuffle(rooms.flatMap((a) => rooms.filter((b) => b > a && Math.abs(route[a].x - route[b].x) + Math.abs(route[a].y - route[b].y) === 1 && !route[a].next.includes(b)).map((b) => [a, b])), random);
    for (const [a, b] of near.slice(0, GROWS.loops)) if (random() < GROWS.loop) join(a, b);
    // The way on can be anywhere but right where this part began.
    const steps = stepsFrom(route, rooms[0]);
    exits = rooms.filter((id) => steps.get(id)! >= Math.min(2, rooms.length - 1));
    if (!exits.length) exits = rooms.slice(-1);
    lean += (random() - 0.5) * GROWS.bends;
  }
  const steps = stepsFrom(route, start);
  const far = Math.max(...steps.values());
  const hosts = districts.slice(-2).flat().filter((id) => steps.get(id)! >= far * GROWS.deep);
  lean = random() * 2 * Math.PI;
  return add(hall, hosts, districts.length - 1) ? route : null;
}

/** Every way to look at a room: as it is, in a mirror, and lying on its side. */
const TURNS: Turn[] = [false, true].flatMap((across) => [false, true].flatMap((x) => [false, true].map((y) => ({ x, y, across }))));
const after = ([dx, dy]: Dir, { x, y, across }: Turn): Dir => {
  const [nx, ny] = [x ? -dx : dx, y ? -dy : dy];
  return across ? [ny, nx] : [nx, ny];
};

/** Turns every room some way. One with a single door has to turn it to where the way goes. */
function turn(route: Stop[], random: Random): void {
  for (const stop of route) {
    const { hall, rows } = PLANS[stop.plan];
    const only: Dir | null = hall ? [-1, 0] : rows.some((row) => row.includes('@')) ? [1, 0] : null;
    const to = route[stop.next[0]];
    const fit = TURNS.filter((t) => {
      if (!only) return !t.across;
      const [dx, dy] = after(only, t);
      return dx === to.x - stop.x && dy === to.y - stop.y;
    });
    stop.turn = fit[Math.floor(random() * fit.length)];
    if (hall) stop.seat = random();
  }
}

function layDown(stops: Omit<Stop, 'x' | 'y' | 'next' | 'depth'>[], start: number, districts: number[][], hall: number, random: Random): Stop[] {
  // Rarely a way winds itself into a corner that nothing leads out of.
  for (;;) {
    const route = grow(stops, start, districts.map((rooms) => shuffle(rooms, random)), hall, random);
    if (route) return route;
  }
}

/** A route is only a list of map positions and connections. Each room gets its own local space when entered. */
export function routeFor(seed: number): Stop[] {
  const random = dice(seed);
  const of = (district: District): number[] => VILLAGE.flatMap((p, id) => (p.district === district && !p.hall && id ? [id] : []));
  const first = GENTLE[Math.floor(random() * GENTLE.length)];
  const stops = Array.from({ length: HALL + 1 }, (_, id) => ({ id, plan: id as PlanId }));
  stops[HALL].plan = HALLS[Math.floor(random() * HALLS.length)];
  // The first one is a part of its own while everything is laid down, so that nothing else can be there.
  const route = layDown(stops, 0, [[first], of('village').filter((id) => id !== first), of('cellars'), of('caves'), of('depths')], HALL, random);
  for (const stop of route) stop.depth = Math.max(0, stop.depth - 1);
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
    // What comes right after the gate stays gentle.
    const [rooms, slots] = [[...ADDED.rooms[district]], LOOSE[district].filter((id) => !(id in ADDED.instead) && !route[0].next.includes(id))];
    for (let i = 0; i < MOST_ADDED && rooms.length && slots.length > 1; i++) route[pick(slots)].plan = pick(rooms);
  }
  const bosses: EnemyKind[] = ['king', ...ADDED.bosses];
  route[HALL].boss = bosses[Math.floor(random() * bosses.length)];
  turn(route, random);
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

/** Lays out any other world in the same way. */
export function layOut({ start, hall, boss, districts }: Layout, world: WorldId, seed: number): Stop[] {
  const random = dice(seed);
  const stops: Omit<Stop, 'x' | 'y' | 'next' | 'depth'>[] = [{ id: 0, plan: start, dark: districts[0].dark }];
  const add = (plan: PlanId, dark: number): number => stops.push({ id: stops.length, plan, dark }) - 1;
  const parts = districts.map(({ rooms, dark }) => rooms.map((plan) => add(plan, dark)));
  const end = add(hall, districts.at(-1)!.dark);
  const route = layDown(stops, 0, parts, end, random);
  route[end].boss = boss;
  turn(route, random);
  return haunt(route, () => world, random);
}
