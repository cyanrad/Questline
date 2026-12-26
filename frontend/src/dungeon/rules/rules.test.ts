import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import { PRACTICE, type Room } from '../data/rooms.ts';
import { BUFFER, COMBO, DASH, GROUP, PLAYER, STAMINA, STEP } from '../tuning.ts';
import { angleTo, distance, turnTo } from './geometry.ts';
import { World, type Controls } from './world.ts';

/** Everybody but the king, who has his own tests. */
const CROWD: EnemyKind[] = ['goblet', 'goblin', 'ogre', 'slinger', 'doorman', 'cutter', 'firebug', 'mimic', 'fuse', 'burrower', 'acolyte'];
const EMPTY: Room = { ...PRACTICE, start: { x: 550, y: 380 }, enemies: [] };
const still: Controls = { move: { x: 0, y: 0 }, aim: { x: 9999, y: 380 }, run: false, sneak: false };
const right: Controls = { ...still, move: { x: 1, y: 0 } };

const empty = (seed = 1): World => new World(EMPTY, seed);
const run = (w: World, seconds: number, c: Controls = still): void => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) w.step(c);
};
const near = (got: number, want: number, by: number): void => assert.ok(Math.abs(got - want) <= by, `${got} is not ${want}`);
const happened = (w: World, type: string): number => w.happenings.filter((h) => h.type === type).length;

test('walking is quick to start and stop, and no faster diagonally', () => {
  const w = empty();
  run(w, PLAYER.start, right);
  near(w.player.velocity.x, PLAYER.walk, 1);
  run(w, 0.3, { ...still, move: { x: 1, y: 1 } });
  near(Math.hypot(w.player.velocity.x, w.player.velocity.y), PLAYER.walk, 1);
  run(w, PLAYER.stop + STEP);
  assert.equal(Math.hypot(w.player.velocity.x, w.player.velocity.y), 0);
});

test('walls are slid along', () => {
  const w = empty();
  [w.player.x, w.player.y] = [800, PRACTICE.height - 20];
  const before = w.player.x;
  run(w, 1, { ...still, move: { x: 1, y: 1 } });
  near(w.player.y, PRACTICE.height - PLAYER.radius, 0.01);
  near(w.player.x - before, PLAYER.walk * Math.SQRT1_2, 8);
});

test('a dash goes its length in its time, toward the pointer when standing', () => {
  for (const c of [right, still]) {
    const w = empty();
    w.press('dash');
    const before = w.player.x;
    run(w, DASH.time, c);
    near(w.player.x - before, DASH.length, 0.5);
  }
});

test('nothing gets through a wall, not even a dash', () => {
  const w = empty();
  [w.player.x, w.player.y] = [PRACTICE.width - 20, 380];
  for (let i = 0; i < 4; i++) {
    w.press('dash');
    run(w, 0.4, right);
  }
  near(w.player.x, PRACTICE.width - PLAYER.radius, 0.01);
});

test('stamina comes back just the same while walking and sneaking, but not while running', () => {
  const after = (c: Controls): number => {
    const w = empty();
    w.player.stamina = 20;
    w.player.sinceStamina = 0;
    run(w, 1, c);
    return w.player.stamina;
  };
  near(after(still), 20 + STAMINA.perSecond * (1 - STAMINA.delay), 1);
  assert.equal(after(right), after(still));
  assert.equal(after({ ...right, sneak: true }), after(still));
  assert.ok(after({ ...right, run: true }) < 20);
});

test('running dry is not punished', () => {
  const w = empty();
  w.player.stamina = 1;
  w.press('dash');
  run(w, 0.1);
  assert.equal(w.player.act, 'dash');
  assert.equal(w.player.stamina, 0);
  run(w, STAMINA.delay + 0.02);
  w.press('dash');
  w.step(still);
  assert.equal(w.player.act, 'dash');
});

test('a dash breaks off the first half of a wind-up, and later waits for the recovery', () => {
  const early = empty();
  early.press('slash');
  run(early, COMBO[0].windup * 0.4);
  early.press('dash');
  run(early, STEP * 2);
  assert.equal(early.player.act, 'dash');
  assert.equal(happened(early, 'swing'), 0);
  assert.equal(early.player.stamina, STAMINA.most - STAMINA.dash, 'a slash that never came costs nothing');

  const late = empty();
  late.press('slash');
  run(late, COMBO[0].windup * 0.6);
  late.press('dash');
  run(late, STEP * 2);
  assert.equal(late.player.act, 'slash');
  run(late, COMBO[0].windup * 0.4 + COMBO[0].active + 3 * STEP);
  assert.equal(late.player.act, 'dash');
  assert.equal(happened(late, 'swing'), 1);
});

test('early clicks chain into a finisher, and late ones start over', () => {
  const w = empty();
  for (let i = 0; i < 3; i++) {
    w.press('slash');
    run(w, COMBO[i].windup + COMBO[i].active + COMBO[i].recovery - BUFFER / 2);
  }
  assert.deepEqual(w.happenings.flatMap((h) => (h.type === 'swing' ? [h.combo] : [])), [0, 1, 2]);
  run(w, 1);
  w.press('slash');
  run(w, 0.2);
  assert.equal(w.player.combo, 0);
});

test('a slash hits what the arc shows, and nothing behind a wall', () => {
  const hit = (x: number, y: number, room = EMPTY): boolean => {
    const w = new World(room);
    const e = w.add('goblin', x, y);
    w.press('slash');
    run(w, 0.3);
    return e.health < ENEMY.goblin.health;
  };
  assert.ok(hit(550 + COMBO[0].reach + 10, 380));
  assert.ok(!hit(550 + COMBO[0].reach + 40, 380));
  assert.ok(hit(568, 412));
  assert.ok(!hit(510, 380));
  assert.ok(!hit(607, 380, { ...EMPTY, walls: [...EMPTY.walls, { x: 575, y: 300, w: 6, h: 160, looks: 'bricks' }] }));
});

test('hits from behind hurt more', () => {
  const lost = (facing: number): number => {
    const w = new World(EMPTY, 5);
    const e = w.add('ogre', 610, 380, facing);
    w.press('slash');
    run(w, 0.25);
    return ENEMY.ogre.health - e.health;
  };
  assert.ok(lost(0) > lost(Math.PI));
});

test('every attack hits someone who just stands there, and a dash through it does not hurt', () => {
  for (const kind of CROWD) {
    for (const attack of ENEMY[kind].attacks) {
      // What flies, blows up or only helps the others has tests of its own.
      if (attack.shoots || attack.bursts || attack.wards) continue;
      for (const dodges of [false, true]) {
        const w = empty();
        const e = w.add(kind, 550 + Math.max(attack.from + 5, ENEMY[kind].radius + 20), 380, Math.PI);
        Object.assign(e, { mood: 'hunting', act: 'attack', attack, turn: true });
        run(w, attack.windup - 0.025);
        if (dodges) w.press('dash');
        // Straight at the attacker, which only works because nothing can touch a dash.
        run(w, attack.active + 0.1);
        assert.equal(happened(w, 'hurt'), dodges ? 0 : 1, `${kind} ${attack.name}`);
        // Some are so slow that the dash is past them before the blow.
        if (dodges && attack.leap && attack.leap > 60) assert.equal(happened(w, 'dodge'), 1, `${kind} ${attack.name}`);
      }
    }
  }
});

test('an ogre takes 40 to 50 percent with one slam', () => {
  for (let seed = 0; seed < 20; seed++) {
    const w = empty(seed);
    const e = w.add('ogre', 610, 380, Math.PI);
    Object.assign(e, { mood: 'hunting', act: 'attack', turn: true });
    run(w, 1.15);
    assert.ok(w.player.health >= 50 && w.player.health <= 60, String(w.player.health));
  }
});

test('attacks of a group never cost more than the budget, and never start together', () => {
  const w = empty(3);
  w.safe = true;
  for (let i = 0; i < 9; i++) w.add(i % 3 ? 'goblet' : 'goblin', 550 + Math.cos(i) * 200, 380 + Math.sin(i) * 200, i + Math.PI);
  w.add('ogre', 800, 380, Math.PI);
  const starts: number[] = [];
  for (let i = 0; i < 30 / STEP; i++) {
    w.step({ ...still, move: { x: Math.cos(i / 300), y: Math.sin(i / 300) } });
    const cost = w.enemies.filter((e) => e.turn).reduce((sum, e) => sum + ENEMY[e.kind].cost, 0);
    assert.ok(cost <= GROUP.budget);
    if (w.happenings.some((h) => h.type === 'tell')) starts.push(w.time);
    w.happenings = [];
  }
  assert.ok(starts.length > 15, `${starts.length} attacks in 30 seconds`);
  assert.ok(starts.every((t, i) => !i || t - starts[i - 1] >= GROUP.apart - STEP));
});

test('a group surrounds whoever stands still', () => {
  const w = empty();
  w.safe = true;
  for (let i = 0; i < 6; i++) w.add('goblet', 800, 330 + i * 20, Math.PI);
  for (let i = 0; i < 5 / STEP; i++) {
    w.step(still);
    // Hits push the player around, which is not standing still.
    [w.player.x, w.player.y] = [550, 380];
  }
  const angles = w.enemies.map((e) => angleTo(w.player, e)).sort((a, b) => a - b);
  const gaps = angles.map((a, i) => (i ? a - angles[i - 1] : a + 2 * Math.PI - angles.at(-1)!));
  assert.ok(Math.max(...gaps) < 2.4, `there is a gap of ${Math.max(...gaps)}`);
});

test('sneaking gets close to a back, and running does not', () => {
  const reaches = (c: Partial<Controls>): boolean => {
    const w = empty();
    const e = w.add('goblin', 850, 380, 0);
    for (let i = 0; i < 6 / STEP && distance(w.player, e) > 60 && e.mood !== 'hunting'; i++) w.step({ ...right, ...c });
    return e.mood !== 'hunting';
  };
  assert.ok(reaches({ sneak: true }));
  assert.ok(!reaches({ run: true }));
});

test('they lose track in the end, and go home', () => {
  const w = new World({ ...PRACTICE, enemies: [] });
  const e = w.add('goblin', 230, 100, 1.5);
  w.player.x = 230;
  w.player.y = 240;
  run(w, 1);
  assert.equal(e.mood, 'hunting');
  [w.player.x, w.player.y] = [1080, 740];
  run(w, 25);
  assert.equal(e.mood, 'calm');
  assert.ok(distance(e, e.home) < 20);
});

/** Plays a fight until one side is dead, or for a minute. */
function duel(kinds: EnemyKind[], seed: number, play: (w: World, i: number) => Controls): { won: boolean; health: number; swings: number; time: number } {
  const w = empty(seed);
  kinds.forEach((kind, i) => w.add(kind, 550 + Math.cos(i * 0.5) * 230, 380 + Math.sin(i * 0.5) * 230, Math.PI + i * 0.5));
  let i = 0;
  let swings = 0;
  while (w.time < 60 && w.player.health > 0 && w.enemies.length) {
    w.step(play(w, i++));
    swings += happened(w, 'swing');
    w.happenings = [];
  }
  return { won: !w.enemies.length, health: w.player.health, swings, time: w.time };
}

const nearest = (w: World) => [...w.enemies].sort((a, b) => distance(a, w.player) - distance(b, w.player))[0];

/** Clicks all the time like a person would: it turns to somebody else only now and then, and aims a little off. */
const masher = () => {
  let aim = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  return (w: World, i: number): Controls => {
    const p = w.player;
    if (i % 42 === 0) {
      const e = nearest(w);
      to = { x: e.x - p.x, y: e.y - p.y };
      const at = angleTo(p, e) + (w.random() - 0.5) * 0.7;
      aim = { x: Math.cos(at), y: Math.sin(at) };
    }
    if (i % 17 === 0) w.press('slash');
    return { ...still, move: to, aim: { x: p.x + aim.x * 99, y: p.y + aim.y * 99 } };
  };
};

/** Attacks when it is safe, and dodges what it sees coming. */
const careful = (w: World): Controls => {
  const p = w.player;
  // Whoever just missed is open.
  const open = w.enemies.filter((o) => o.act !== 'free' && (o.act === 'flinch' || o.part === 'recovery') && distance(o, p) < 150);
  const e = open.sort((a, b) => distance(a, p) - distance(b, p))[0] ?? nearest(w);
  const danger = w.enemies.find((o) => o.act === 'attack' && ((o.part === 'windup' && o.t > o.attack.windup - 0.07) || o.part === 'active') && distance(o, p) < 190);
  if (danger && p.act !== 'dash') w.press('dash');
  const busy = w.enemies.some((o) => o.act === 'attack' && o.part === 'windup' && o.t > o.attack.windup - 0.24 && distance(o, p) < 130);
  const d = distance(e, p);
  if (!busy && d < e.radius + 55 && p.stamina > 25) w.press('slash');
  const at = angleTo(p, danger ?? e);
  // Dodges go past the attacker, where its back is.
  const way = danger ? at + 0.5 : d > e.radius + 45 ? at : at + Math.PI / 2;
  return { ...still, move: { x: Math.cos(way), y: Math.sin(way) }, aim: e, run: !danger && d > 90 && p.stamina > 60 };
};

type Play = (w: World, i: number) => Controls;
/** How many of 30 fights are won, and how much health the average one costs. */
function results(kinds: EnemyKind[], play: () => Play): { won: number; lost: number } {
  const all = Array.from({ length: 30 }, (_, s) => duel(kinds, s + 1, play()));
  return { won: all.filter((d) => d.won).length, lost: 100 - all.reduce((sum, d) => sum + d.health, 0) / 30 };
}
const many = (kind: EnemyKind, n: number): EnemyKind[] => Array<EnemyKind>(n).fill(kind);

test('one enemy of each kind can be beaten by dodging and slashing', () => {
  for (const kind of CROWD) {
    const { won, lost } = results([kind], () => careful);
    assert.ok(won >= 27 && lost < 50, `${kind}: ${won} of 30, ${lost} lost`);
  }
});

test('clicking all the time is fine against a goblet, costly against groups, and hopeless against an ogre', () => {
  assert.ok(results(many('goblet', 1), masher).lost < 5);
  const [three, seven, goblins, ogre] = [results(many('goblet', 3), masher), results(many('goblet', 7), masher), results(many('goblin', 3), masher), results(many('ogre', 1), masher)];
  assert.ok(seven.lost > 20 && seven.lost > three.lost * 1.8, `${three.lost} to three and ${seven.lost} to seven`);
  assert.ok(goblins.lost > 33, `${goblins.lost} to goblins`);
  assert.ok(ogre.won <= 3, `${ogre.won} of 30 ogres`);
});

test('it takes as many slashes as it should', () => {
  // Against a target that never fights back.
  const slashes = (kind: EnemyKind): number => {
    let total = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = empty(seed);
      const e = w.add(kind, 550 + ENEMY[kind].radius + 25, 380, Math.PI);
      let swings = 0;
      for (let i = 0; i < 60 / STEP && w.enemies.length; i++) {
        Object.assign(e, { act: 'flinch', flinch: 9, t: 0, thrust: { x: 0, y: 0 }, angle: Math.PI, x: 550 + ENEMY[kind].radius + 25, y: 380 });
        [w.player.x, w.player.y, w.player.stamina] = [550, 380, 100];
        if (i % 6 === 0) w.press('slash');
        w.step(still);
        swings += happened(w, 'swing');
        w.happenings = [];
      }
      total += swings;
    }
    return total / 40;
  };
  assert.ok(slashes('goblet') <= 2);
  near(slashes('goblin'), 5, 1);
  near(slashes('ogre'), 17.5, 2.5);
});

test('the same presses give the same fight', () => {
  const play = () => duel(['goblin', 'goblet', 'goblet'], 7, careful);
  assert.deepEqual(play(), play());
});

test('turning takes the short way', () => {
  near(turnTo(3, -3), 2 * Math.PI - 6, 1e-9);
});
