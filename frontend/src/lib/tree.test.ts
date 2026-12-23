import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineage, ringPoints } from './tree.ts';

test('lineage runs from a skill to its root', () => {
  const tags = [{ id: 1, parentId: null }, { id: 2, parentId: 1 }, { id: 3, parentId: 2 }, { id: 4, parentId: 1 }];
  assert.deepEqual(lineage(tags, 3).map((t) => t.id), [3, 2, 1]);
  assert.deepEqual(lineage(tags, 1).map((t) => t.id), [1]);
  assert.deepEqual(lineage(tags, 9), []);
});

test('both ring shapes start at the top and stay within the radius', () => {
  for (const hexagon of [false, true]) {
    const points = ringPoints(24, 30, hexagon);
    assert.equal(points.length, 24);
    assert.ok(Math.abs(points[0].x) < 1e-9 && Math.abs(points[0].y + 30) < 1e-9);
    for (const p of points) assert.ok(Math.hypot(p.x, p.y) <= 30.001);
  }
});
