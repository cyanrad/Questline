import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, ITEM_IDS, topOf } from '../data/items.ts';
import { NODE_IDS, ROOT, ROOTS, beside, nodesOf } from '../data/nodes.ts';
import { ENEMIES, ORBS } from '../tuning.ts';
import { PRACTICE } from '../data/rooms.ts';
import type { ClassId } from '../data/abilities.ts';
import { canOpen, close, closing, collect, find, forget, gainXP, kitOf, needed, newHero, open, orbFor, pointsLeft, raise, readHero, readyHero, turnInto, wear, xpOf } from './hero.ts';
import { buildVillage } from './map.ts';
import { World } from './world.ts';

test('XP counts once for each id, whatever it is from', () => {
  const h = newHero('a');
  assert.equal(gainXP(h, 30, 'run 1', '7'), 0);
  assert.equal(gainXP(h, 30, 'run 1', '7'), 0);
  assert.equal(h.xp, 30);
  gainXP(h, 30, 'task', '7');
  assert.equal(h.xp, 60);
  gainXP(h, 0, 'task', '8');
  gainXP(h, NaN, 'task', '9');
  assert.equal(h.xp, 60);
  forget(h, 'run 1');
  assert.deepEqual(h.counted, ['task:7']);
});

test('a lot of XP gives several levels at once, and the last one is 100', () => {
  const h = newHero('a');
  assert.equal(gainXP(h, needed(0) + needed(1) + 5, 'task', '1'), 2);
  assert.deepEqual([h.level, h.xp, pointsLeft(h)], [2, 5, 2]);
  gainXP(h, 1e12, 'task', '2');
  assert.deepEqual([h.level, h.xp], [100, 0]);
  assert.equal(gainXP(h, 1e12, 'task', '3'), 0);
  assert.equal(h.level, 100);
});

test('the first levels take as long as they should', () => {
  const run = buildVillage(1).enemies.reduce((sum, e) => sum + xpOf(e.kind), ENEMIES.king.xp);
  const total = (level: number): number => Array.from({ length: level }, (_, i) => needed(i)).reduce((a, b) => a + b, 0);
  console.log(`a full clear gives ${run} XP: level 5 after ${(total(5) / run).toFixed(1)} of them, level 10 after ${(total(10) / run).toFixed(1)}, level 20 after ${(total(20) / run).toFixed(1)}`);
  // A full clear is long, and the first levels come quickly.
  assert.ok(total(5) / run > 0.8 && total(5) / run < 1.6);
  assert.ok(total(20) / run > 13 && total(20) / run < 23);
});

test('orbs drop about as often as they should, and never by luck', () => {
  const h = newHero('a');
  const kinds = [...buildVillage(1).enemies.map((e) => e.kind), 'king' as const];
  const dropped = Array.from({ length: 10 }, () => kinds.flatMap((kind) => collect(h, kind)));
  const count = (orb: number): number => dropped.flat().filter((o) => o === orb).length;
  console.log(`ten full runs drop ${count(1)} uncommon, ${count(2)} rare and ${count(3)} epic orbs`);
  assert.ok(count(1) >= 18 && count(1) <= 26);
  assert.ok(count(2) >= 4 && count(2) <= 6);
  assert.equal(count(3), 1);
  assert.deepEqual(dropped[ORBS.epic - 1].at(-1), 3);
  assert.equal(h.orbs[4], 0);
});

test('an orb raises an item by one rarity, up to where it ends', () => {
  const h = newHero('a');
  assert.equal(raise(h, 'common'), false);
  h.orbs = { 1: 1, 2: 1, 3: 1, 4: 1 };
  for (const rarity of [1, 2, 3, 4]) {
    assert.equal(orbFor(h, 'common'), rarity);
    assert.ok(raise(h, 'common'));
    assert.equal(h.items.common, rarity);
  }
  assert.equal(orbFor(h, 'common'), null);
  assert.deepEqual(h.orbs, { 1: 0, 2: 0, 3: 0, 4: 0 });
  assert.equal(orbFor(h, 'needle'), null, 'nothing that was not found yet');
  assert.ok(find(h, 'needle'));
  assert.equal(find(h, 'needle'), false);
  assert.equal(h.items.needle, ITEMS.needle.from);
});

test('only what was found can be worn, and it counts', () => {
  const h = newHero('a');
  wear(h, 'plate');
  assert.equal(h.worn.armor, 'chainmail');
  find(h, 'plate');
  wear(h, 'plate');
  assert.equal(kitOf(h).health, 120);
  assert.deepEqual(h.worn, { sword: 'common', armor: 'plate', ring: 'steel' });
});

test('nodes open next to each other, one for each level', () => {
  const h = newHero('a');
  assert.equal(open(h, ROOT), false);
  h.level = 3;
  assert.equal(open(h, 'riposte'), false);
  assert.ok(open(h, ROOT) && open(h, 'read the swing') && open(h, 'riposte'));
  assert.equal(canOpen(h, 'step in'), false, 'no points are left');
  assert.deepEqual(closing(h, 'read the swing').sort(), ['read the swing', 'riposte']);
  close(h, 'read the swing');
  assert.deepEqual(h.nodes, [ROOT]);
  assert.equal(pointsLeft(h), 2);
  h.level = 20;
  // Every node can be reached, and closing the first one closes everything.
  while (NODE_IDS.some((id) => open(h, id)));
  assert.deepEqual([...h.nodes].sort(), nodesOf('warrior').sort());
  assert.ok(NODE_IDS.every((id) => beside(id).length > 1), 'no node hangs on a single other one');
  assert.deepEqual(closing(h, 'riposte'), ['riposte'], 'there is another way around');
  close(h, ROOT);
  assert.deepEqual(h.nodes, []);
});

test('a save comes back as it was, and one from a newer version is left alone', () => {
  const h = readyHero('a');
  assert.deepEqual(readHero(JSON.stringify(h)), h);
  assert.throws(() => readHero(JSON.stringify({ ...h, format: 99 })), /newer/);
  assert.throws(() => readHero('null'));
  assert.throws(() => readHero('{}'));
  const { burnt: _, ...older } = h;
  assert.equal(readHero(JSON.stringify(older)).burnt, 0);
});

test('what this version does not know is kept, and does nothing', () => {
  const h = { ...newHero('a'), nodes: [ROOT, 'later'] } as unknown as ReturnType<typeof newHero>;
  h.worn.ring = 'later' as never;
  const kit = kitOf(h);
  assert.deepEqual([kit.worn.ring, [...kit.traits]], ['steel', [ROOT]]);
  new World(PRACTICE, 1, kit);
  assert.ok(readHero(JSON.stringify(h)).nodes.includes('later' as never));
});

test('somebody with everything unlocked has everything at its best', () => {
  const h = readyHero('a');
  assert.ok(ITEM_IDS.every((id) => h.items[id] === topOf(ITEMS[id])));
  assert.equal(pointsLeft(h), 100);
  assert.equal(kitOf(h).flasks, 7);
});

test('every class keeps its own gear and tree, and all share the level', () => {
  const h = newHero('a');
  h.level = 20;
  open(h, ROOT);
  turnInto(h, 'wizard');
  assert.deepEqual([h.nodes, kitOf(h).class.id, h.worn.sword, pointsLeft(h)], [[], 'wizard', 'wand', 20]);
  assert.equal(open(h, ROOT), false, 'the trees have nothing to do with each other');
  wear(h, 'common');
  assert.equal(h.worn.sword, 'wand');
  while (NODE_IDS.some((id) => open(h, id)));
  assert.deepEqual([...h.nodes].sort(), nodesOf('wizard').sort());
  close(h, ROOTS.wizard);
  assert.deepEqual(h.nodes, []);
  open(h, ROOTS.wizard);
  for (const [id, nodes] of [['warrior', [ROOT]], ['wizard', [ROOTS.wizard]]] as [ClassId, string[]][]) {
    turnInto(h, id);
    assert.deepEqual([h.class, h.nodes, Object.keys(h.others).length], [id, nodes, 1]);
  }
});

test('a save from before the wizard gets what he starts with', () => {
  const { class: _, others: __, ...older } = { ...newHero('a'), items: { common: 2 } };
  const h = readHero(JSON.stringify(older));
  assert.deepEqual([h.class, h.items.common, h.items.wand], ['warrior', 2, 0]);
  turnInto(h, 'wizard');
  assert.equal(kitOf(h).health, 80);
});
