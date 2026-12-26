import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRACTICE } from '../data/rooms.ts';
import { ENEMIES, STEP } from '../tuning.ts';
import { kitOf, newHero } from './hero.ts';
import { reap } from './reap.ts';
import { World } from './world.ts';

const still = { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, run: false, sneak: false };

test('killing gives XP once, and a new level counts from that moment', () => {
  const hero = newHero('a');
  hero.level = 2;
  hero.xp = 130;
  const w = new World({ ...PRACTICE, enemies: [] }, 1, kitOf(hero));
  const p = w.player;
  const e = w.add('goblin', p.x + 40, p.y, 0);
  e.health = 1;
  assert.equal(p.flasks, 3);
  w.press('slash');
  for (let t = 0; t < 0.4; t += STEP) w.step({ ...still, aim: e });
  const died = w.happenings.filter((h) => h.type === 'die');
  assert.equal(died.length, 1);
  const got = reap(w, hero, 'run 1');
  assert.deepEqual([got.xp, got.levels, got.changed, hero.level], [ENEMIES.goblin.xp, 1, true, 3]);
  assert.deepEqual([w.kit.level, p.flasks, w.kit.flasks], [3, 4, 4]);
  w.happenings = died;
  assert.deepEqual([reap(w, hero, 'run 1').xp, hero.meters[1]], [0, 4]);
  w.happenings = [];
  assert.equal(reap(w, hero, 'run 1').changed, false);
});

test('a deed gives its item once, and a finished world is remembered', () => {
  const hero = newHero('a');
  const w = new World(PRACTICE, 1);
  w.happenings = [{ type: 'feat', item: 'headsman', x: 0, y: 0 }];
  assert.deepEqual(reap(w, hero, 'r').items, ['headsman']);
  assert.deepEqual(reap(w, hero, 'r').items, []);
  assert.equal(hero.items.headsman, 1);
  [w.won, w.met] = [true, 'king'];
  assert.ok(reap(w, hero, 'r').changed);
  assert.deepEqual([hero.done, hero.king], [['village'], true]);
  assert.equal(reap(w, hero, 'r').changed, false);
});
