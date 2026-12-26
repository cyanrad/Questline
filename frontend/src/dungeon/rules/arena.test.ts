import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL, EARLY, LATE, MAGIC, MAGIC_LATE, VILLAGE, dethrone, each, fight, middle, type Fighter } from './arena.ts';
import type { Action } from './world.ts';

for (const [name, kit] of [['at the start', EARLY], ['with rare gear', LATE], ['as a wizard', MAGIC], ['as a wizard with rare gear', MAGIC_LATE]] as const) test(`no single action clears the dungeon ${name}`, () => {
  const tricks: Action[] = ['slash', 'dash', 'defend', 'move', 'ranged', 'special'];
  const said: string[] = [];
  for (const trick of tricks) {
    const fighter: Fighter = { uses: [trick], blindly: true };
    const all = each(8, (seed) => fight(kit, fighter, seed, { groups: VILLAGE }));
    // And the king, for whoever ran past everybody else.
    const kings = each(3, (seed) => dethrone(kit, fighter, seed));
    said.push(`${trick} ${middle(all.map((o) => o.cleared)).toFixed(1)} of ${VILLAGE.length}, king ${kings.filter(Boolean).length}/3`);
    assert.ok(all.every((o) => o.cleared < VILLAGE.length), `${trick} is enough for all groups`);
    // Gear that is far ahead of him may well be.
    if (kit === EARLY || kit === MAGIC) assert.ok(!kings.some(Boolean), `${trick} is enough for the king`);
  }
  console.log(said.join(' | '));
});
