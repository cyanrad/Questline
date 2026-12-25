import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ABILITY_GLYPHS, NODE_GLYPHS } from './glyphs.ts';
import { ITEMS, ITEM_IDS } from './items.ts';
import { ARMORS, RINGS, SWORDS } from './looks.ts';

test('every item has a look, and every node and ability a picture of its own', () => {
  for (const id of ITEM_IDS) assert.ok({ sword: SWORDS, armor: ARMORS, ring: RINGS }[ITEMS[id].slot][id], id);
  const all = [...Object.values(NODE_GLYPHS), ...Object.values(ABILITY_GLYPHS)].map((g) => JSON.stringify(g));
  assert.equal(new Set(all).size, 47);
});
