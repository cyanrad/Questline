import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOT, placeBranch, type Point, placeRoot, snap } from './placement.ts';

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

test('the first branch of a root grows straight up', () => {
  assert.deepEqual(placeBranch({ x: 0, y: 0 }, null, [{ x: 0, y: 0 }]), { x: 0, y: -168 });
});

test('branches continue away from the grandparent', () => {
  assert.deepEqual(placeBranch({ x: 168, y: 0 }, { x: 0, y: 0 }, [{ x: 0, y: 0 }, { x: 168, y: 0 }]), { x: 336, y: 0 });
});

test('siblings never land on each other', () => {
  const root = { x: 0, y: 0 };
  const placed: Point[] = [root];
  for (let i = 0; i < 14; i++) {
    const next = placeBranch(root, null, placed);
    for (const other of placed) assert.ok(gap(next, other) > 100, `branch ${i} is ${gap(next, other)} from another`);
    placed.push(next);
  }
});

test('new roots take the nearest open space, one after another', () => {
  const taken: { x: number; y: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const spot = placeRoot({ x: 40, y: -10 }, taken);
    for (const o of taken) assert.ok(Math.hypot(o.x - spot.x, o.y - spot.y) >= 140);
    taken.push(spot);
  }
  assert.deepEqual(taken[0], { x: 48, y: 0 }, 'the first one takes the nearest dot');
  assert.ok(taken.every((s) => s.x % DOT === 0 && s.y % DOT === 0), 'and all of them sit on dots');
  assert.ok(taken.every((s) => Math.hypot(s.x - 40, s.y + 10) < 900), 'and they stay together');
});

test('everything snaps to the nearest dot', () => {
  assert.deepEqual(snap({ x: 11, y: -13 }), { x: 0, y: -24 });
  assert.deepEqual(snap({ x: 250.4, y: 36 }), { x: 240, y: 48 });
});
