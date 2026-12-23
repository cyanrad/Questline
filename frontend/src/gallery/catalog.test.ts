import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EMBLEMS } from './emblems.ts';
import { layoutRooms } from './layout.ts';
import { OUTLINES } from './outlines.ts';

const catalog = readFileSync(new URL('../../../core/gallery/catalog.go', import.meta.url), 'utf8');

test('everything in the catalog can be drawn, and nothing else is shipped', () => {
  const artifacts = [...catalog.matchAll(/\{"([\w-]+)", "[^"]+", config\.\w+\}/g)].map((m) => m[1]);
  const icons = [...catalog.matchAll(/\{"[\w-]+", "[^"]+", "([\w-]+)", \d+/g)].map((m) => m[1]);
  assert.ok(artifacts.length > 40 && icons.length > 10);
  assert.deepEqual(artifacts.toSorted(), Object.keys(OUTLINES).toSorted());
  assert.deepEqual(icons.toSorted(), Object.keys(EMBLEMS).toSorted());
});

test('every theme in the catalog has a stylesheet', () => {
  const themes = [...catalog.matchAll(/\{"([\w-]+)", "[^"]+", \d+\}/g)].map((m) => m[1]);
  assert.ok(themes.length >= 6);
  for (const theme of themes) {
    const css = readFileSync(new URL(`../themes/${theme}.css`, import.meta.url), 'utf8');
    assert.match(css, new RegExp(`\\[data-theme='${theme}'\\]`));
  }
});

test('stands are numbered across rooms and never overlap', () => {
  const rooms = layoutRooms([3, 5, 7, 9]);
  const spots = rooms.flatMap((r) => r.spots);
  assert.deepEqual(spots.map((s) => s.index), [...spots.keys()]);
  for (const a of spots) {
    for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.1);
  }
  for (const [i, room] of rooms.entries()) {
    if (i) assert.ok(room.x - room.width / 2 > rooms[i - 1].x + rooms[i - 1].width / 2);
    for (const s of room.spots) assert.ok(Math.abs(s.x - room.x) < room.width / 2 - 0.5);
  }
});
