import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import { PRACTICE, type Room, type Wall } from '../data/rooms.ts';
import { BLAST, FLAME, PLAYER, STEP, WARD } from '../tuning.ts';
import { strike } from './combat.ts';
import { hitEnemy, type Enemy } from './enemies.ts';
import { angleTo, distance } from './geometry.ts';
import { posing } from './tricks.ts';
import { World, type Controls } from './world.ts';

const EMPTY: Room = { ...PRACTICE, start: { x: 550, y: 380 }, enemies: [], walls: [], fires: [], beams: [] };
const still: Controls = { move: { x: 0, y: 0 }, aim: { x: 9999, y: 380 }, run: false, sneak: false };
const empty = (walls: Wall[] = []): World => new World({ ...EMPTY, walls }, 1);
const run = (w: World, seconds: number, c: Controls = still): void => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) w.step(c);
};
const until = (w: World, done: () => boolean, most = 8): void => {
  for (let i = 0; i < most / STEP; i++) {
    if (done()) return;
    w.step(still);
  }
  assert.fail('it never happened');
};
const happened = (w: World, type: string): number => w.happenings.filter((h) => h.type === type).length;
/** Puts somebody there who already knows about the player, and doesn't do anything by themselves yet. */
const foe = (w: World, kind: EnemyKind, x: number, y = 380, rest = 0): Enemy => {
  const e = w.add(kind, x, y);
  return Object.assign(e, { angle: angleTo(e, w.player), mood: 'hunting', noticed: true, rest, known: { x: w.player.x, y: w.player.y } });
};
const slash = { source: 'slash', push: 0 } as const;

test('a door stops what comes from the front, but no finisher, nothing from behind and nothing from above', () => {
  const w = empty();
  const e = foe(w, 'doorman', 600, 380, 9);
  const { health } = e;
  strike(w, e, slash);
  strike(w, e, { ...slash, source: 'ray' });
  assert.equal(e.health, health);
  assert.equal(happened(w, 'block'), 2);
  strike(w, e, { ...slash, source: 'plunge' });
  assert.ok(e.health < health);
  e.health = health;
  e.angle = 0;
  strike(w, e, slash);
  assert.ok(e.health < health);
  Object.assign(e, { health: 999, angle: Math.PI, act: 'free' });
  strike(w, e, { ...slash, finisher: true });
  assert.ok(e.health < 999);
  // Now it is open for a moment.
  const left = e.health;
  Object.assign(e, { act: 'free' });
  strike(w, e, slash);
  assert.ok(e.health < left);
  run(w, ENEMY.doorman.shield!.aside + 0.1);
  Object.assign(e, { act: 'free', angle: angleTo(e, w.player) });
  const then = e.health;
  strike(w, e, slash);
  assert.equal(e.health, then);
});

test('hammering at a door leads nowhere', () => {
  const w = empty();
  const e = foe(w, 'doorman', 600);
  w.player.health = w.player.most = 999;
  for (let i = 0; i < 2.5 / STEP; i++) {
    if (e.act !== 'attack' || e.part === 'windup') w.press('slash');
    else (w as unknown as { take(a: string): boolean }).take('slash');
    w.step({ ...still, aim: { x: e.x, y: e.y } });
    if (happened(w, 'hurt')) break;
  }
  assert.ok(happened(w, 'hurt') > 0);
  assert.equal(happened(w, 'hit'), 0);
});

test('a door is open after its own blow', () => {
  const w = empty();
  w.safe = true;
  const e = foe(w, 'doorman', 610);
  until(w, () => e.act === 'attack' && e.part === 'recovery');
  const { health } = e;
  strike(w, e, slash);
  assert.ok(e.health < health);
});

test('three cuts follow each other, and stopping one stops the rest', () => {
  const w = empty();
  w.player.health = w.player.most = 999;
  const e = foe(w, 'cutter', 610);
  const names: string[] = [];
  until(w, () => {
    if (e.act === 'attack' && names.at(-1) !== e.attack.name) names.push(e.attack.name);
    return e.act === 'attack' && e.part === 'recovery';
  });
  assert.deepEqual(names, ['first', 'second', 'third']);
  const o = foe(empty(), 'cutter', 610);
  assert.ok(ENEMY[o.kind].attacks.every((a) => a.name !== 'second' || o.attack !== a), 'nobody begins with the second');
});

test('a flask breaks where the player stood, and burns there for a while', () => {
  const w = empty();
  const e = foe(w, 'firebug', 750);
  e.quirk = 0;
  until(w, () => e.act === 'attack' && e.attack.name === 'flask' && e.part === 'windup' && e.t > e.attack.windup * 0.7, 30);
  const spot = { ...e.spot! };
  // Stepping aside after the aim is fixed is enough.
  w.player.y = w.player.py = 700;
  until(w, () => w.fires.length > 0);
  assert.ok(w.burning(spot));
  for (const f of w.fires) assert.ok(distance(spot, { x: f.x + f.w / 2, y: f.y + f.h / 2 }) <= FLAME.reach);
  assert.equal(happened(w, 'hurt'), 0);
  w.enemies = [];
  run(w, FLAME.lasts + 0.1);
  assert.equal(w.fires.length, 0);
});

test('a crate that is none hears nothing and nobody, until somebody comes close or hits it', () => {
  const w = empty();
  const e = w.add('mimic', 700, 380);
  const o = foe(w, 'goblet', 760, 380, 99);
  w.player.noise = 900;
  hitEnemy(w, o, { damage: 99, angle: 0, push: 0, finisher: false, behind: false });
  run(w, 2);
  assert.ok(posing(e));
  assert.deepEqual([e.x, e.y], [700, 380]);
  w.player.x = w.player.px = e.x - ENEMY.mimic.poses! + 5;
  run(w, STEP);
  assert.ok(!posing(e) && e.mood === 'hunting');
  assert.equal(happened(w, 'unfold'), 1);

  const v = empty();
  const crate = v.add('mimic', 700, 380);
  strike(v, crate, slash);
  assert.ok(!posing(crate));
});

test('a crate gives way to nobody', () => {
  const w = empty();
  const e = w.add('mimic', 700, 380);
  // Nobody is there to wake it.
  w.player.act = 'dead';
  w.add('ogre', 725, 380);
  run(w, 0.3);
  assert.deepEqual([e.x, e.y], [700, 380]);
});

test('a fuse takes everybody with it, and its keg goes off without it', () => {
  const w = empty();
  const e = foe(w, 'fuse', 600);
  const near = foe(w, 'goblet', 600, 430, 99);
  const far = foe(w, 'goblet', 600 + BLAST.reach + 220, 380, 99);
  until(w, () => {
    // It would rather keep its distance.
    Object.assign(near, { x: 600, y: 430 });
    return !w.enemies.includes(e);
  });
  assert.equal(happened(w, 'blast'), 1);
  assert.ok(w.player.health < w.player.most);
  assert.ok(!w.enemies.includes(near) || near.health < ENEMY.goblet.health);
  assert.ok(w.enemies.includes(far));
  assert.equal(w.kegs.length, 0);

  const v = empty();
  const [a, b] = [foe(v, 'fuse', 640, 380, 99), foe(v, 'fuse', 690, 380, 99)];
  hitEnemy(v, a, { damage: 99, angle: 0, push: 0, finisher: false, behind: false });
  assert.equal(v.kegs.length, 1);
  assert.equal(happened(v, 'blast'), 0);
  // The keg kills the second one, whose own keg goes off as well.
  until(v, () => happened(v, 'blast') === 2, 3);
  assert.ok(!v.enemies.includes(b));
  run(v, 1);
  assert.equal(happened(v, 'blast'), 2);
});

test('a keg spares whoever is behind a wall', () => {
  const w = empty([{ x: 590, y: 300, w: 20, h: 160, looks: 'bricks' }]);
  w.kegs.push({ x: 630, y: 380, left: 0.1, whole: 0.8 });
  run(w, 0.2);
  assert.equal(happened(w, 'blast'), 1);
  assert.equal(w.player.health, w.player.most);
});

test('nothing reaches somebody under the ground, and they have to come up to strike', () => {
  const w = empty();
  w.safe = true;
  const e = foe(w, 'burrower', 760);
  until(w, () => e.under);
  const { health } = e;
  strike(w, e, slash);
  hitEnemy(w, e, { damage: 9, angle: 0, push: 0, finisher: true, behind: false });
  assert.equal(e.health, health);
  until(w, () => e.act === 'attack' && e.part === 'active');
  assert.ok(!e.under);
  until(w, () => e.act === 'attack' && e.part === 'recovery');
  run(w, e.attack.recovery * 0.8);
  assert.ok(!e.under, 'it stays up long enough to be hit');
  strike(w, e, slash);
  assert.ok(e.health < health);
});

test('whoever is under the ground comes up once they have lost the player', () => {
  const w = empty();
  const e = foe(w, 'burrower', 760);
  until(w, () => e.under);
  w.player.act = 'dead';
  run(w, 0.1);
  assert.ok(!e.under);
});

test('a blessing stops one blow, and all of them end with whoever spoke them', () => {
  const w = empty();
  w.safe = true;
  const e = foe(w, 'acolyte', 760);
  const o = foe(w, 'goblin', 650, 480, 99);
  until(w, () => !!o.marks.warded);
  assert.ok(!e.marks.warded);
  const { health } = o;
  strike(w, o, { ...slash, finisher: true });
  assert.equal(o.health, health);
  strike(w, o, slash);
  assert.ok(o.health < health);
  o.marks.warded = WARD.lasts;
  hitEnemy(w, e, { damage: 99, angle: 0, push: 0, finisher: false, behind: false });
  assert.equal(o.marks.warded, 0);
});

test('stones fly over what is low, and not through walls', () => {
  for (const [looks, hits] of [['table', true], ['bricks', false]] as const) {
    const w = empty([{ x: 640, y: 300, w: 30, h: 160, looks }]);
    const e = foe(w, 'slinger', 760);
    for (let i = 0; i < 6 / STEP && !happened(w, 'hurt'); i++) {
      w.step(still);
      // It would walk around the wall.
      Object.assign(e, { x: 760, y: 380 });
    }
    assert.equal(happened(w, 'hurt') > 0, hits, looks);
  }
});

test('every attack of the newcomers leaves enough time to answer it', () => {
  for (const kind of ['slinger', 'doorman', 'cutter', 'firebug', 'mimic', 'fuse', 'burrower', 'acolyte'] as const) {
    assert.ok(ENEMY[kind].speed < PLAYER.run * 1.5);
    for (const a of ENEMY[kind].attacks) assert.ok(a.windup >= 0.24 + a.damage * 0.011, `${kind} ${a.name}`);
  }
});
