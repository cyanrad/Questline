import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HALL, VILLAGE } from '../data/village.ts';
import { SQUARE } from '../tuning.ts';
import { distance, type Rect, type Vec } from './geometry.ts';
import { chamber, routeFor, buildVillage } from './map.ts';
import { World } from './world.ts';

const still = { aim: { x: 500, y: 200 }, move: { x: 0, y: 0 }, sneak: false, run: false };

test('every seed has 30 distinct connected rooms, a single throne entrance and matching doors', () => {
  assert.deepEqual(routeFor(1), routeFor(1));
  assert.equal(new Set(VILLAGE.map((p) => p.name)).size, 30);
  const layouts = new Set<string>();
  for (let seed = 1; seed <= 500; seed++) {
    const route = routeFor(seed);
    assert.equal(route.length, 30);
    assert.equal(new Set(route.map((r) => r.x + ',' + r.y)).size, 30);
    layouts.add(JSON.stringify(route));
    const seen = new Set([0]);
    for (const id of seen) {
      const room = route[id];
      assert.equal(room.next.length, new Set(room.next).size);
      for (const to of room.next) {
        assert.ok(route[to].next.includes(id));
        assert.equal(distance(room, route[to]), 1);
        assert.ok(Math.abs(room.depth - route[to].depth) <= 1);
        seen.add(to);
      }
    }
    assert.equal(seen.size, 30);
    assert.deepEqual(route[HALL].next, [28]);
  }
  assert.ok(layouts.size > 490);
});

test('all doorways, patrols and enemies are reachable on cool ground even with the beams down', () => {
  for (const [id, plan] of VILLAGE.entries()) {
    // With every door that it can have.
    const route = VILLAGE.map((_, n) => ({ id: n, plan: n, x: 9 * n, y: 9, depth: 0, next: [] as number[] }));
    const others = route.filter((r) => r.id !== id).slice(0, 4);
    [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) => Object.assign(others[i], { x: route[id].x + dx, y: 9 + dy }));
    route[id].next = others.map((o) => o.id);
    const room = chamber(route, id);
    const { doors } = room.chamber!;
    assert.equal(doors.filter((d) => d.gate).length, id === 0 || id === HALL ? 1 : 4, plan.name);
    const label = (p: Vec) => plan.name + ' at ' + p.x + ', ' + p.y;
    const blocked = new Set<number>();
    const key = (p: Vec): number => Math.floor(p.x / SQUARE) + 100 * Math.floor(p.y / SQUARE);
    const block = (b: Rect): void => {
      for (let x = b.x; x < b.x + b.w; x += SQUARE) for (let y = b.y; y < b.y + b.h; y += SQUARE) {
        if (x < 0 || x >= room.width || y < 0 || y >= room.height) continue;
        assert.ok(!blocked.has(key({ x, y })), label({ x, y }));
        blocked.add(key({ x, y }));
      }
    };
    [...room.walls, ...room.fires, ...room.beams].forEach(block);
    const reached = new Set([key(doors[0])]);
    for (const n of reached) {
      for (const to of [n + 1, n - 1, n + 100, n - 100]) {
        if (to >= 0 && to % 100 < plan.rows[0].length && Math.floor(to / 100) < plan.rows.length && !blocked.has(to)) reached.add(to);
      }
    }
    for (const door of doors) {
      assert.ok(!blocked.has(key(door)) && reached.has(key(door)), label(door));
      for (const e of room.enemies) assert.ok(distance(e, door.inside) >= 200, label(e) + ' unsafe arrival');
    }
    const spawns = new Set<number>();
    for (const e of room.enemies) {
      assert.ok(!spawns.has(key(e)), label(e));
      spawns.add(key(e));
      for (const p of e.rounds ?? [e]) assert.ok(reached.has(key(p)), label(p));
    }
    if (!id) assert.ok(reached.has(key(room.start)));
  }
});

test('walking through a threshold changes only the active encounter, with no duplicate kills on return', () => {
  const w = new World(buildVillage(15), 15);
  const entry = w.room.chamber!.doors.find((d) => !d.hatch)!;
  const place = (p: Vec): void => { w.player.x = p.x; w.player.y = p.y; };
  place(entry);
  w.press('interact');
  w.step(still);
  assert.equal(w.room.chamber!.id, 0);
  const ids = w.enemies.map((e) => e.id);
  w.enemies = [];
  w.player.health -= 10;
  const health = w.player.health;
  w.start('way back', 4);
  w.arcane.prisms.push({ x: 0, y: 0, left: 2 });
  for (let i = 0; i < 60 && w.room.chamber!.id === 0; i++) w.step({ ...still, move: { x: 1, y: 0 } });
  assert.equal(w.room.chamber!.id, 1);
  assert.equal(w.on('way back'), false);
  assert.equal(w.arcane.prisms.length, 0);
  assert.equal(w.enemies.length, Object.keys(VILLAGE[1].who).length);
  assert.ok(w.enemies.every((e) => !ids.includes(e.id)));
  assert.equal(w.player.health, health);
  assert.equal(w.player.x, SQUARE * 1.5);
  w.enemies = [];
  w.press('interact');
  w.step(still);
  assert.equal(w.room.chamber!.id, 0);
  assert.equal(w.enemies.length, 0);
  assert.equal(w.awake.length, 0);
  assert.equal(w.visited.size, 2);
});

test('every room can be entered and left in a single run without simulating distant actors', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const w = new World(buildVillage(seed), seed);
    const cross = (to: number): void => {
      const d = w.room.chamber!.doors.find((d) => d.to === to)!;
      w.player.x = d.x;
      w.player.y = d.y;
      w.enemies = [];
      w.press('interact');
      w.step(still);
      assert.equal(w.room.chamber!.id, to);
    };
    const visit = (): void => {
      const { route, id } = w.room.chamber!;
      assert.equal(w.enemies.length, Object.keys(VILLAGE[id].who).length);
      for (const to of route[id].next) {
        if (w.visited.has(to) || to === HALL) continue;
        cross(to);
        visit();
        cross(id);
        assert.equal(w.enemies.length, 0);
      }
    };
    visit();
    assert.equal(w.visited.size, 29);
    const path = new Map([[0, -1]]);
    for (const id of path.keys()) for (const to of w.room.chamber!.route[id].next) if (!path.has(to)) path.set(to, id);
    const steps = [];
    for (let i = HALL; i !== 0; i = path.get(i)!) steps.unshift(i);
    for (const to of steps) cross(to);
    assert.ok(w.boss);
    assert.equal(w.visited.size, 30);
  }
});
