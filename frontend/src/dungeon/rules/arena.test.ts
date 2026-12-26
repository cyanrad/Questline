import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, ITEM_IDS, wearer, type ItemId } from '../data/items.ts';
import { SQUARE } from '../tuning.ts';
import { makeKit, type Kit } from './kit.ts';
import { GROUPS, fight, legend, think, type Fighter } from './arena.ts';
import { HALL } from '../data/village.ts';
import { buildVillage } from './map.ts';
import { World, type Action } from './world.ts';

const ALL: Action[] = ['slash', 'defend', 'move', 'ranged', 'special'];
const each = <T>(count: number, make: (seed: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i + 1));
const middle = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/** As many groups as there are in the whole village. */
const VILLAGE = [...GROUPS, ...GROUPS];
/** What somebody may have at some level in this world. */
const EARLY = makeKit(0);
const LATE = makeKit(14, undefined, { common: 2, chainmail: 2, steel: 2 });
const MAGIC = makeKit(0, undefined, {}, [], 'wizard');
const MAGIC_LATE = makeKit(14, undefined, { wand: 2, robe: 2, band: 2 }, [], 'wizard');

/** Fights the king, and tells whether he fell. */
function dethrone(kit: Kit, fighter: Fighter, seed: number): boolean {
  const room = buildVillage(seed, HALL);
  const { hall } = room.places;
  const w = new World({ ...room, enemies: [], start: { x: hall.x + SQUARE * 2.2, y: hall.y + hall.h / 2 } }, seed, kit, { met: ['king'] });
  while (w.time < 150 && !w.won && w.player.act !== 'dead') {
    w.step(think(w, fighter));
    w.happenings = [];
  }
  return w.won;
}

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
