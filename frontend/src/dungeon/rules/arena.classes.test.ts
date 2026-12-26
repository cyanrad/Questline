import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL, EARLY, GROUPS, LATE, MAGIC, MAGIC_LATE, dethrone, each, fight, legend, middle } from './arena.ts';
import { makeKit, type Kit } from './kit.ts';

test('whoever uses everything they have gets through', () => {
  for (const kit of [EARLY, LATE, legend(null), MAGIC, MAGIC_LATE, legend(null, 20, [], 'wizard')]) {
    const all = each(6, (seed) => fight(kit, { uses: ALL }, seed));
    const kings = each(6, (seed) => dethrone(kit, { uses: ALL }, seed)).filter(Boolean).length;
    console.log(`${kit.class.name}, level ${kit.level}: ${all.map((o) => o.cleared).join(' ')} of ${GROUPS.length}, king ${kings}/6`);
    // At the start there is nothing but the sword, and nobody plays this badly for long.
    if (kit === EARLY || kit === MAGIC) continue;
    assert.ok(middle(all.map((o) => o.cleared)) >= 5);
    assert.ok(kings >= 5);
  }
});

test('a wizard is about as strong as a warrior of the same level', () => {
  const cost = (kit: Kit): number => {
    const all = each(16, (seed) => fight(kit, { uses: ALL }, seed, { mortal: false }));
    return middle(all.map((o) => o.time)) + (middle(all.map((o) => o.lost)) / kit.health) * 40;
  };
  const parts = [
    [makeKit(0), MAGIC], [makeKit(10, undefined, { common: 1, chainmail: 1, steel: 1 }), makeKit(10, undefined, { wand: 1, robe: 1, band: 1 }, [], 'wizard')],
    [legend(null), legend(null, 20, [], 'wizard')],
  ].map(([warrior, wizard]) => cost(wizard) / cost(warrior));
  console.log(`a wizard takes ${parts.map((p) => p.toFixed(2)).join(', ')} times as much as a warrior`);
  // The wizard of these fights never misses, which nobody else can say.
  for (const part of parts) assert.ok(part > 0.65 && part < 1.25);
});
