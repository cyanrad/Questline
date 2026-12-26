import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, ITEM_IDS, wearer, type ItemId } from '../data/items.ts';
import { ALL, each, fight, legend, middle, type Fighter } from './arena.ts';

/** What each item is made for. */
const STYLES: Partial<Record<ItemId, Partial<Fighter>>> = { needle: { behind: true }, leathers: { behind: true }, warden: { deflects: true }, plate: { deflects: true } };

test('legendary items are about equally strong in the hands that they are made for', () => {
  const cost = (id: ItemId, style: Partial<Fighter>): number => {
    const kit = legend(id);
    const all = each(14, (seed) => fight(kit, { uses: ALL, ...style }, seed, { mortal: false }));
    // A whole life is worth as much as 40 seconds.
    return middle(all.map((o) => o.time)) + (middle(all.map((o) => o.lost)) / kit.health) * 40;
  };
  const plain = new Map<string, number>();
  const parts = ITEM_IDS.map((id): [ItemId, number] => {
    const style = STYLES[id] ?? {};
    const key = wearer(id) + JSON.stringify(style);
    if (!plain.has(key)) plain.set(key, cost(wearer(id) === 'wizard' ? 'wand' : 'common', style));
    return [id, cost(id, style) / plain.get(key)!];
  });
  console.log(parts.map(([id, part]) => `${id} ${part.toFixed(2)}`).join(', '));
  // With ten times as many fights they are within a tenth of each other, but that takes a minute.
  for (const [id, part] of parts) assert.ok(part > 0.8 && part < 1.2, `${ITEMS[id].name} takes ${part.toFixed(2)} times as much as plain gear`);
});
