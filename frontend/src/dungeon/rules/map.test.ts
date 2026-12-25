import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAYERS, PLANS } from '../data/village.ts';
import type { Room } from '../data/rooms.ts';
import { AWAKE, SQUARE } from '../tuning.ts';
import { distance, type Rect, type Vec } from './geometry.ts';
import { buildVillage } from './map.ts';

const inside = (r: Rect, x: number, y: number): boolean => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
const key = (v: Vec): number => Math.floor(v.y / SQUARE) * 1000 + Math.floor(v.x / SQUARE);

/** Every square that can be walked to without touching fire, going through links as the rules allow. */
function walk(room: Room, from: Vec): Set<number> {
  const free = new Set<number>();
  const cover = (r: Rect, set: Set<number>, add: boolean): void => {
    for (let y = r.y + SQUARE / 2; y < r.y + r.h; y += SQUARE) for (let x = r.x + SQUARE / 2; x < r.x + r.w; x += SQUARE) add ? set.add(key({ x, y })) : set.delete(key({ x, y }));
  };
  for (const f of room.floors) cover(f, free, true);
  for (const solid of [...room.walls, ...room.fires, ...room.beams]) cover(solid, free, false);
  const seen = new Set<number>([key(from)]);
  const next = [key(from)];
  while (next.length) {
    const at = next.pop()!;
    const to = [at + 1, at - 1, at + 1000, at - 1000];
    for (const { kind, a, b } of room.links) {
      if (at === key(a) && kind !== 'grate') to.push(key(b));
      if (at === key(b) && kind !== 'hole') to.push(key(a));
    }
    for (const t of to) if (free.has(t) && !seen.has(t)) {
      seen.add(t);
      next.push(t);
    }
  }
  return seen;
}

test('every plan has straight sides, and can be walked through in each of its forms', () => {
  for (const plan of Object.values(PLANS).flat()) {
    if (!('rows' in plan)) {
      for (const [w, h] of plan.sizes) assert.ok(plan.digs === 'maze' ? (w + 1) % 4 === 0 && (h + 1) % 4 === 0 && ((w + 1) / 4) % 2 && ((h + 1) / 4) % 2 : w % 2 && h % 2, `${plan.name} ${w} ${h}`);
      continue;
    }
    const { name, rows } = plan;
    const [w, h] = [rows[0].length, rows.length];
    assert.ok(rows.every((r) => r.length === w && /^[.#*fgbos1-4]+$/.test(r)), name);
    assert.ok(w % 2 && h % 2, `${name} has a middle`);
    const [mx, my] = [(w - 1) / 2, (h - 1) / 2];
    // Nobody leaves the hall but by the way they came.
    if (name === PLANS.hall[0].name) continue;
    const doors = [-1, 0, 1].flatMap((i) => [[0, my + i], [w - 1, my + i], [mx + i, 0], [mx + i, h - 1]]);
    const goals = [...doors, ...rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === 'g' || c === 's' ? [[x, y]] : [])))];
    const seen = new Set([`${doors[0]}`]);
    for (const at of seen) {
      const [x, y] = at.split(',').map(Number);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ('gs.'.includes(rows[y + dy]?.[x + dx] || '#')) seen.add(`${[x + dx, y + dy]}`);
    }
    for (const goal of goals) assert.ok(seen.has(`${goal}`), `${name} at ${goal}`);
    assert.ok(rows.join('').includes('g'), `${name} has a place for a band`);
  }
});

const COUNT = 400;
const ROOMS = Array.from({ length: COUNT }, (_, i) => buildVillage(i + 1));

test('in hundreds of villages everything can be reached, and nobody stands in a wall or in fire', () => {
  const totals: Record<string, number> = { goblet: 0, goblin: 0, ogre: 0 };
  ROOMS.forEach((room, i) => {
    const seed = i + 1;
    const reached = walk(room, room.start);
    for (const [id, p] of Object.entries(room.places)) {
      let some = 0;
      for (let y = p.y + SQUARE / 2; y < p.y + p.h; y += SQUARE) for (let x = p.x + SQUARE / 2; x < p.x + p.w; x += SQUARE) if (reached.has(key({ x, y }))) some++;
      assert.ok(some > 40, `${id} of ${seed}`);
    }
    for (const { a, b, kind } of room.links) assert.ok(reached.has(key(a)) && reached.has(key(b)), `${kind} of ${seed}`);
    for (const e of room.enemies) {
      totals[e.kind]++;
      assert.ok(reached.has(key(e)), `a ${e.kind} of ${seed}`);
      assert.ok(distance(e, room.start) > 320, `a ${e.kind} of ${seed} at the start`);
      for (const { b } of room.links) assert.ok(distance(e, b) > 240, `a ${e.kind} of ${seed} where somebody comes down`);
      for (const stop of e.rounds ?? []) assert.ok(reached.has(key(stop)), `the rounds of a ${e.kind} of ${seed}`);
    }
  });
  const { goblet, goblin, ogre } = Object.fromEntries(Object.entries(totals).map(([k, n]) => [k, n / COUNT]));
  assert.ok(goblet > 75 && goblet < 100 && goblin > 25 && goblin < 37 && ogre > 3 && ogre < 5, `${goblet} goblets, ${goblin} goblins, ${ogre} ogres`);
});

test('the way leads from the streets down to the king, layer by layer', () => {
  for (const { layers, start, links, places } of ROOMS) {
    const layer = (at: Vec): number => layers!.findIndex(({ area }) => inside(area, at.x, at.y));
    assert.deepEqual(layers!.map((l) => l.id), LAYERS.map((l) => l.id));
    assert.equal(layer(start), 0);
    assert.equal(layer({ x: places.hall.x + 100, y: places.hall.y + 100 }), LAYERS.length - 1);
    assert.deepEqual(links.filter((l) => l.kind === 'stairs').map((l) => [layer(l.a), layer(l.b)]), [[0, 1], [1, 2], [2, 3]]);
    assert.deepEqual(links.filter((l) => l.kind === 'hole').map((l) => [layer(l.a), layer(l.b)]), [[0, 1], [1, 2]]);
    assert.deepEqual(links.filter((l) => l.kind === 'grate').map((l) => [layer(l.a), layer(l.b)]), [[0, 2]]);
    for (const [i, { area }] of layers!.entries()) if (i) assert.ok(area.y - layers![i - 1].area.y - layers![i - 1].area.h > AWAKE, 'nobody hears what happens above');
  }
});

test('no two villages are alike, in where the rooms are and in who waits there', () => {
  const alike = (what: (room: Room) => unknown): number => new Set(ROOMS.map((r) => JSON.stringify(what(r)))).size;
  assert.equal(alike((r) => r.places), COUNT);
  assert.equal(alike((r) => r.enemies.map((e) => e.kind)), COUNT);
  assert.ok(ROOMS.every((r) => r.enemies.some((e) => e.rounds)), 'somebody walks around in each');
  assert.deepEqual(buildVillage(7), buildVillage(7), 'but the same number always gives the same one');
});

test('the walls close every room, so that nobody gets out of the world', () => {
  for (const room of ROOMS.slice(0, 12)) {
    const covered = new Set<number>();
    for (const r of [...room.walls, ...room.floors]) for (let y = r.y + SQUARE / 2; y < r.y + r.h; y += SQUARE) for (let x = r.x + SQUARE / 2; x < r.x + r.w; x += SQUARE) covered.add(key({ x, y }));
    for (const at of walk(room, room.start)) for (const d of [1, -1, 1000, -1000, 1001, 999, -999, -1001]) assert.ok(covered.has(at + d));
    assert.ok(room.walls.length < 750, `${room.walls.length} walls`);
  }
});
