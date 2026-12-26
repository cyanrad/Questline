import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Room } from '../data/rooms.ts';
import { GENTLE, HALL, HALLS, VILLAGE } from '../data/village.ts';
import { SQUARE } from '../tuning.ts';
import { distance, type Vec } from './geometry.ts';
import { buildVillage } from './map.ts';
import { routeFor, stepsFrom } from './route.ts';
import { faultsOf } from './made/rooms.ts';
import { World } from './world.ts';

const still = { aim: { x: 500, y: 200 }, move: { x: 0, y: 0 }, sneak: false, run: false };

test('every seed has 30 distinct connected rooms, a single entrance to the hall and matching doors', () => {
  assert.deepEqual(routeFor(1), routeFor(1));
  assert.equal(new Set(VILLAGE.map((p) => p.name)).size, 29 + HALLS.length);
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
    assert.equal(route[HALL].next.length, 1);
    assert.ok(route[0].next.length === 1 && GENTLE.includes(route[0].next[0]));
  }
  assert.equal(layouts.size, 500);
});

test('no two maps have the same shape, and nothing about one says where the boss is', () => {
  const N = 400;
  const seen: Record<string, number> = {};
  const count = (what: string): void => void (seen[what] = (seen[what] ?? 0) + 1);
  const far: number[] = [];
  for (let seed = 1; seed <= N; seed++) {
    const route = routeFor(seed);
    const [xs, ys] = [route.map((r) => r.x), route.map((r) => r.y)];
    const [wide, high] = [Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1];
    if (route.length / (wide * high) > 0.6) count('block');
    count(wide > high ? 'wide' : 'high');
    const hall = route[HALL];
    count(Math.abs(hall.x) > Math.abs(hall.y) ? (hall.x > 0 ? 'east' : 'west') : hall.y > 0 ? 'south' : 'north');
    count(`from ${route[hall.next[0]].depth}`);
    if (route.filter((r) => r.id && r.next.length === 1).length < 3) count('plain');
    count(`hall ${hall.plan}`);
    count(`seat ${Math.floor(hall.seat! * 3)}`);
    far.push(stepsFrom(route, 0).get(HALL)!);
  }
  for (const side of ['east', 'west', 'south', 'north', 'from 2', 'from 3', ...HALLS.map((id) => `hall ${id}`)]) assert.ok(seen[side] > N * 0.15, `${side} ${seen[side]}`);
  assert.ok(Math.min(seen.wide, seen.high) > N * 0.35);
  assert.ok((seen.block ?? 0) < N * 0.05, `${seen.block} look like a block`);
  assert.ok((seen.plain ?? 0) < N * 0.05, `in ${seen.plain} the hall is almost the only dead end`);
  assert.ok(Math.min(...far) >= 8 && Math.max(...far) <= 29, `${Math.min(...far)} to ${Math.max(...far)} rooms`);
});

test('a room in a mirror or on its side is still the same room', () => {
  const spots = (room: Room, x: boolean, y: boolean): string[] => room.enemies.map((e) => [e.kind, x ? room.width - e.x : e.x, y ? room.height - e.y : e.y, Math.round(Math.cos((e.facing * Math.PI) / 180) * (x ? -1 : 1) * 10) + 0, Math.round(Math.sin((e.facing * Math.PI) / 180) * (y ? -1 : 1) * 10) + 0].join(' '));
  const known = new Map<number, string>();
  let turned = 0;
  for (let seed = 1; seed <= 30; seed++) for (const { id, turn } of routeFor(seed)) {
    if (!id || id === HALL) continue;
    const now = JSON.stringify(spots(buildVillage(seed, id), !!turn!.x, !!turn!.y));
    assert.equal(now, known.get(id) ?? now, VILLAGE[id].name);
    known.set(id, now);
    if (turn!.x || turn!.y) turned++;
  }
  assert.ok(turned > 500);
});

test('the boss has room around him wherever he waits, and is never right behind the door', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { seat, walls, chamber, places } = buildVillage(seed, HALL);
    const { hall } = places;
    assert.ok(seat!.x > hall.x + 120 && seat!.x < hall.x + hall.w - 120 && seat!.y > hall.y + 120 && seat!.y < hall.y + hall.h - 120);
    assert.ok(distance(seat!, chamber!.doors[0]) > SQUARE * 9, `${distance(seat!, chamber!.doors[0])}`);
    for (const b of walls) assert.ok(Math.hypot(seat!.x - Math.max(b.x, Math.min(b.x + b.w, seat!.x)), seat!.y - Math.max(b.y, Math.min(b.y + b.h, seat!.y))) > 90);
  }
});

test('all doorways, patrols and enemies are reachable on cool ground even with the beams down', () => {
  for (const [id, plan] of VILLAGE.entries()) assert.deepEqual(faultsOf(id), [], plan.name);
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
  for (let i = 0; i < 60 && w.room.chamber!.id === 0; i++) w.step({ ...still, move: { x: entry.dx, y: entry.dy } });
  assert.equal(w.room.chamber!.id, entry.to);
  assert.equal(w.on('way back'), false);
  assert.equal(w.arcane.prisms.length, 0);
  assert.equal(w.enemies.length, Object.keys(VILLAGE[entry.to].who).length);
  assert.ok(w.enemies.every((e) => !ids.includes(e.id)));
  assert.equal(w.player.health, health);
  assert.ok(distance(w.player, w.room.chamber!.doors.find((d) => d.to === 0)!.inside) < 1);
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
