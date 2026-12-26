import { around, type Door, type Edge, type Room, type Stop, type Wall } from '../data/rooms.ts';
import { HALL, SHORTCUT, THINGS, VILLAGE, WAYS, type Floor } from '../data/village.ts';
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
    route[id] = { id, x, y, depth, next: [] };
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
  return route;
}

export function buildVillage(seed: number, id = 0): Room {
  return chamber(routeFor(seed), id);
}

export function chamber(route: Stop[], id: number): Room {
  const { floor, rows: drawing, who, patches = [] } = VILLAGE[id];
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

  const king = id === HALL;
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
    chamber: { route, doors, id }, width, height, walls, edges: rims(bare, wall),
    floors: [{ ...area, floor }, ...patches.map(([f, x, y, w, h]) => ({ ...rect(x, y, w, h), floor: f }))],
    fires: blocks(bare, 'F').map(({ x, y, w, h }) => ({ x, y, w, h, left: Infinity })),
    beams: blocks(bare, '=').map(({ x, y, w, h }) => ({ x, y, w, h, state: 'hangs', t: 0 })),
    torches: [...torches, ...all('*')], crystals: all('K'), links: [],
    start: tile(start.x, start.y),
    enemies: Object.entries(who).map(([letter, { kind, looks, walks }]) => {
      const at = marker(letter);
      return { kind, ...at, facing: WAYS[looks], group: id + 1, rounds: walks ? [at, marker(walks)] : undefined };
    }),
    places: king ? { hall } : {},
    gate: king ? doors[0].gate : undefined,
  };
}
