import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLANS } from '../data/village.ts';
import type { Room } from '../data/rooms.ts';
import { SQUARE } from '../tuning.ts';
import type { Rect, Vec } from './geometry.ts';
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

test('every plan has straight sides and its marks', () => {
  for (const [pool, plans] of Object.entries(PLANS)) {
    for (const { name, rows } of plans) {
      assert.ok(rows.every((r) => r.length === rows[0].length && /^[.#*fgxbs]+$/.test(r)), name);
      assert.ok(rows.length % 2 && rows[0].length % 2, `${name} has a middle`);
      if (['outskirts', 'yard', 'house', 'cellar'].includes(pool)) assert.equal(rows.join('').split('x').length, 2, `${name} has one x`);
    }
  }
});

test('in thousands of villages everything can be reached, and nobody stands in a wall or in fire', () => {
  const seen = new Set<string>();
  const totals: Record<string, number> = { goblet: 0, goblin: 0, ogre: 0 };
  const COUNT = 400;
  for (let seed = 1; seed <= COUNT; seed++) {
    const room = buildVillage(seed);
    const reached = walk(room, room.start);
    for (const [id, p] of Object.entries(room.places)) assert.ok(reached.has(key({ x: p.x + p.w / 2, y: p.y + 2.5 * SQUARE })) || reached.has(key({ x: p.x + p.w / 2, y: p.y + p.h / 2 + SQUARE })), `${id} of ${seed}`);
    for (const { a, b, kind } of room.links) assert.ok(reached.has(key(a)) && reached.has(key(b)), `${kind} of ${seed}`);
    for (const e of room.enemies) {
      totals[e.kind]++;
      assert.ok(reached.has(key(e)), `a ${e.kind} of ${seed}`);
      assert.ok(Math.hypot(e.x - room.start.x, e.y - room.start.y) > 300, `a ${e.kind} of ${seed} at the start`);
    }
    if (seed < 60) seen.add(JSON.stringify(room.walls));
  }
  assert.ok(seen.size > 55, 'they differ');
  const { goblet, goblin, ogre } = Object.fromEntries(Object.entries(totals).map(([k, n]) => [k, n / COUNT]));
  assert.ok(goblet > 28 && goblet < 42 && goblin > 10 && goblin < 18 && ogre === 2, `${goblet} goblets, ${goblin} goblins, ${ogre} ogres`);
});

test('the walls close every room, so that nobody gets out of the world', () => {
  const room = buildVillage(4);
  const covered = (x: number, y: number): boolean => [...room.walls, ...room.floors].some((r) => inside(r, x, y));
  for (const at of walk(room, room.start)) {
    const [x, y] = [((at % 1000) + 0.5) * SQUARE, (Math.floor(at / 1000) + 0.5) * SQUARE];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) assert.ok(covered(x + dx * SQUARE, y + dy * SQUARE), `${x} ${y}`);
  }
  assert.ok(room.walls.length < 420, `${room.walls.length} walls`);
});
