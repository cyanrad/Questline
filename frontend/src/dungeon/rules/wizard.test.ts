import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import { ITEMS, STARTS, topOf, type ItemId, type Rarity } from '../data/items.ts';
import type { NodeId } from '../data/nodes.ts';
import { PRACTICE, type Room } from '../data/rooms.ts';
import { ARCANE, BLINK, DEATH, FLASK, PRISM, RAY, SLASH, STEP, STUN, type Attack } from '../tuning.ts';
import type { Enemy } from './enemies.ts';
import { distance } from './geometry.ts';
import { makeKit } from './kit.ts';
import { hurtPlayer } from './player.ts';
import { WIZARD } from './wizard-traits.ts';
import { World, type Action, type Controls } from './world.ts';

const [X, Y] = [550, 380];
const still: Controls = { move: { x: 0, y: 0 }, aim: { x: 9999, y: Y }, run: false, sneak: false };
const tested = new Set<string>();

function wizard(wears: (ItemId | [ItemId, Rarity])[] = [], nodes: NodeId[] = [], room: Partial<Room> = {}, level = 10): World {
  const worn = { ...STARTS.wizard };
  const rarities: Partial<Record<ItemId, Rarity>> = {};
  for (const one of wears) {
    const [id, rarity] = Array.isArray(one) ? one : [one, topOf(ITEMS[one])];
    worn[ITEMS[id].slot] = id;
    rarities[id] = rarity;
  }
  return new World({ ...PRACTICE, start: { x: X, y: Y }, enemies: [], walls: [], fires: [], ...room }, 1, makeKit(level, worn, rarities, nodes, 'wizard'));
}
const run = (w: World, seconds: number, c: Partial<Controls> = {}): void => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) w.step({ ...still, ...c });
};
/** Somebody who does nothing. */
function dummy(w: World, kind: EnemyKind, dx: number, dy = 0, health = 9000): Enemy {
  return Object.assign(w.add(kind, X + dx, Y + dy, Math.PI), { act: 'flinch' as const, flinch: 999, mood: 'hunting' as const, noticed: true, health });
}
function attacker(w: World, kind: EnemyKind, dx: number, soon: number, dy = 0): Enemy {
  const attack = ENEMY[kind].attacks[0] as Attack;
  return Object.assign(w.add(kind, X + dx, Y + dy, Math.atan2(-dy, -dx)), { mood: 'hunting', noticed: true, act: 'attack', attack, turn: true, t: attack.windup - soon });
}
const press = (w: World, action: Action, seconds: number, c: Partial<Controls> = {}): void => {
  w.press(action);
  run(w, seconds, c);
};
/** Lights this many stars and lets go. */
function cast(w: World, stars = 5, c: Partial<Controls> = {}, late = 0.2): void {
  w.press('slash');
  for (let i = 0; i < 600 && !(w.player.act === 'cast' && w.player.light >= stars - 1e-6); i++) w.step({ ...still, hold: true, ...c });
  if (stars === 5) run(w, late, { hold: true, ...c });
  run(w, 2 * STEP, c);
}
const happened = (w: World, type: string): number => w.happenings.filter((h) => h.type === type).length;
const near = (got: number, want: number, by: number, what = ''): void => assert.ok(Math.abs(got - want) <= by, `${what} ${got} is not ${want}`);
const lost = (e: Enemy): number => 9000 - e.health;
const full = (w: World): number => (w.kit.damage[1] + w.kit.more) * SLASH.finisher * RAY.times[4];
const effect = (name: string, body: () => void): void => {
  for (const part of name.split(', ')) tested.add(part);
  void test(`wizard: ${name}`, body);
};

test('more stars make a stronger ray, and it stops at whoever comes first', () => {
  let before = 0;
  for (const stars of [1, 2, 3, 4]) {
    const w = wizard();
    const [a, b] = [dummy(w, 'ogre', 120), dummy(w, 'ogre', 260)];
    cast(w, stars);
    assert.ok(lost(a) > 0 && lost(a) >= before && !lost(b), `${stars}: ${lost(a)} ${lost(b)}`);
    near(w.player.stamina, 100 - RAY.cost[stars - 1], 1);
    before = lost(a);
  }
});

test('a ray is weaker from afar', () => {
  const [close, far] = [RAY.near - 10, RAY.reach - 5].map((x) => {
    const w = wizard([], [], {}, 0);
    w.kit.damage = [100, 100];
    const e = dummy(w, 'ogre', x);
    cast(w);
    return lost(e);
  });
  near(far / close, RAY.afar, 0.03);
});

test('a full ray goes through everyone, as far as a wall', () => {
  const w = wizard([], [], { walls: [{ x: X + 300, y: Y - 60, w: 40, h: 120, looks: 'bricks' }] });
  const [a, b, aside, behind] = [dummy(w, 'goblin', 90), dummy(w, 'ogre', 200), dummy(w, 'goblin', 150, 60), dummy(w, 'goblin', 400)];
  cast(w);
  near(lost(a), full(w), 1);
  near(lost(b), full(w), 1);
  assert.deepEqual([lost(aside), lost(behind)], [0, 0]);
});

test('a click alone is one star, a full ray does not wait forever, and a dash or a hit ends it', () => {
  const w = wizard();
  press(w, 'slash', 0.2);
  assert.deepEqual([happened(w, 'ray'), w.player.act], [1, 'spent']);
  const holder = wizard();
  press(holder, 'slash', RAY.star * 5 + RAY.holds + 0.1, { hold: true });
  assert.equal(happened(holder, 'ray'), 1);
  const dasher = wizard();
  press(dasher, 'slash', 0.5, { hold: true });
  press(dasher, 'dash', 0.4);
  assert.deepEqual([happened(dasher, 'ray'), dasher.player.act], [0, 'free']);
  const victim = wizard();
  press(victim, 'slash', 0.5, { hold: true });
  hurtPlayer(victim, 5, 0, 10);
  run(victim, 0.1, { hold: true });
  assert.deepEqual([happened(victim, 'ray'), victim.player.act], [0, 'hurt']);
});

test('Banish stops an attack from the front and puts the attacker elsewhere', () => {
  const w = wizard();
  const e = attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  assert.equal(w.player.health, w.player.most);
  assert.ok(distance(e, w.player) > 250 && e.stunned > STUN.light - 0.2);
  const big = wizard();
  const ogre = attacker(big, 'ogre', 80, 0.05);
  press(big, 'defend', 0.12);
  near(distance(ogre, { x: X + 80, y: Y }), 110, 8);
});

test('Blink goes to the pointer, over fire and through anyone, and the rift drags them together', () => {
  const w = wizard([], [], { fires: [{ x: X + 60, y: Y - 40, w: 60, h: 80, left: 99 }] });
  const [a, b] = [dummy(w, 'goblin', -70), dummy(w, 'goblin', 0, 80)];
  const before = distance(a, b);
  press(w, 'move', 0.02, { aim: { x: X + 200, y: Y } });
  near(w.player.x, X + 200, 1);
  assert.equal(w.player.burns, 0);
  run(w, BLINK.falls + 0.6);
  assert.ok(lost(a) && lost(b) && distance(a, b) < before * 0.7);
  press(w, 'move', 0.02, { aim: { x: X, y: Y } });
  near(w.player.x, X + 200, 1, 'it has to rest');
});

test('Blink never ends inside a wall or behind it, and keeps the stars', () => {
  const w = wizard([], [], { walls: [{ x: X + 100, y: 0, w: 40, h: 900, looks: 'bricks' }] });
  press(w, 'slash', RAY.star * 2.5, { hold: true });
  const { light } = w.player;
  press(w, 'move', 0.02, { aim: { x: X + 230, y: Y }, hold: true });
  assert.ok(w.player.x > X + 60 && w.player.x < X + 100);
  assert.ok(w.player.act === 'cast' && w.player.light >= light && light > 2);
});

test('a ray into a prism comes out as three', () => {
  const w = wizard();
  press(w, 'ranged', 0.2, { aim: { x: X + 150, y: Y } });
  assert.equal(w.arcane.prisms.length, 1);
  const all = [dummy(w, 'goblin', 200, 120), dummy(w, 'goblin', 200, -120), dummy(w, 'goblin', 90, 140), dummy(w, 'goblin', 330, 160)];
  cast(w, 2);
  assert.equal(all.filter(lost).length, PRISM.rays);
  run(w, PRISM.lasts);
  assert.equal(w.arcane.prisms.length, 0);
});

test('the Death Ray turns anyone to dust, but only the first', () => {
  const w = wizard();
  w.player.resolve = 100;
  const [a, b] = [dummy(w, 'ogre', 200), dummy(w, 'ogre', 320)];
  press(w, 'special', DEATH.windup + 0.05);
  assert.deepEqual([w.enemies.includes(a), w.enemies.includes(b), happened(w, 'dust')], [false, true, 1]);
  assert.ok(w.player.resolve < 10);
});

// Staffs

effect('residue', () => {
  const w = wizard([['wand', 2]]);
  cast(w);
  run(w, 0.5);
  const before = w.player.stamina;
  cast(w, 1);
  assert.ok(w.player.stamina >= before);
});
effect('echo', () => {
  const w = wizard(['wand']);
  const [a, b] = [dummy(w, 'ogre', 150), dummy(w, 'ogre', 0, 150)];
  cast(w);
  run(w, 0.5, { aim: { x: X, y: 9999 } });
  near(lost(a), full(w), 1);
  near(lost(b), full(w) / SLASH.finisher / 2, 1);
});
effect('monolith, keystone', () => {
  const time = (rarity: Rarity, move: number): number => {
    const w = wizard([['monolith', rarity]]);
    w.press('slash');
    let t = 0;
    for (; w.player.light < 5 - 1e-6 && t < 3; t += STEP) w.step({ ...still, hold: true, move: { x: move, y: 0 } });
    return t;
  };
  near(time(1, 0), RAY.star * 5 * ARCANE.monolith.slower, 0.03);
  near(time(4, 0), RAY.star * 5, 0.03);
  near(time(4, 1), RAY.star * 5 * ARCANE.monolith.slower, 0.03);
  const w = wizard([['monolith', 1]]);
  const e = dummy(w, 'goblin', 150, 22);
  cast(w);
  assert.ok(lost(e), 'it is wider');
});
effect('splinter', () => {
  const w = wizard([['splinter', 2]]);
  const [a, b] = [dummy(w, 'ogre', 120), dummy(w, 'ogre', 260)];
  cast(w, 3);
  near(lost(a), full(w) * ARCANE.splinter.times, 1);
  assert.ok(lost(b));
});
effect('regrowth', () => {
  const w = wizard(['splinter']);
  press(w, 'ranged', 0.2, { aim: { x: X + 150, y: Y } });
  cast(w, 3);
  assert.ok(w.arcane.prisms[0].left > PRISM.lasts);
  run(w, 0.4);
  press(w, 'slash', STEP * 2, { hold: true });
  assert.ok(w.player.light >= 1);
});

// Robes

effect('composure', () => {
  for (const [kind, act] of [['goblin', 'cast'], ['ogre', 'hurt']] as const) {
    const w = wizard([['robe', 2]]);
    press(w, 'slash', 0.5, { hold: true });
    const { light } = w.player;
    hurtPlayer(w, 5, Math.PI, 10, dummy(w, kind, 60));
    assert.equal(w.player.act, act);
    near(w.player.light, kind === 'goblin' ? light - 2 : 0, 0.01);
  }
});
effect('backlash', () => {
  const w = wizard(['robe']);
  const e = dummy(w, 'ogre', 0, 90);
  press(w, 'slash', RAY.star * 5 + 0.1, { hold: true });
  hurtPlayer(w, 5, -Math.PI / 2, 10, e);
  near(lost(e), full(w), 1);
});
effect('anchor', () => {
  const w = wizard([['mantle', 2]]);
  attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  near(w.arcane.prisms[0].x, X + 45, 12);
});
effect('collision', () => {
  const w = wizard(['mantle']);
  const other = dummy(w, 'goblin', 200, 200);
  const e = attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  assert.ok(distance(e, other) < 40 && e.stunned > 0 && other.stunned > 0);
});

// Rings

effect('primed', () => {
  const w = wizard([['band', 2]]);
  press(w, 'dash', 0.35);
  press(w, 'slash', STEP * 2, { hold: true });
  assert.ok(w.player.light >= 1);
});
effect('cascade', () => {
  const w = wizard(['band']);
  w.player.rest = 4;
  dummy(w, 'goblet', 100, 0, 1);
  cast(w, 1);
  assert.ok(w.player.rest < 4 - ARCANE.cascade);
});
effect('horizon', () => {
  for (const [ring, hits] of [['band', false], ['horizon', true]] as const) {
    const w = wizard([ring]);
    const e = dummy(w, 'ogre', -170);
    press(w, 'move', BLINK.falls + 0.1, { aim: { x: X + 200, y: Y } });
    assert.equal(lost(e) > 0, hits);
  }
});
effect('singularity', () => {
  const w = wizard(['horizon']);
  const e = dummy(w, 'ogre', 0, 60);
  press(w, 'slash', RAY.star * 5 + 0.1, { hold: true });
  press(w, 'move', STEP * 2, { aim: { x: X + 200, y: Y }, hold: true });
  run(w, STEP * 3, { aim: { x: 0, y: Y } });
  assert.equal(w.arcane.rift, null);
  assert.ok(lost(e) > 0);
});

// Nodes

effect('first light', () => {
  const w = wizard([], ['first light']);
  press(w, 'slash', RAY.star * 3.5, { hold: true });
  const { light } = w.player;
  press(w, 'dash', 0.3, { hold: true });
  assert.ok(w.player.act === 'cast' && w.player.light >= light && light > 3);
});
effect('afterglow', () => {
  const w = wizard([], ['afterglow']);
  attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.2);
  press(w, 'slash', STEP * 2, { hold: true });
  assert.ok(w.player.light >= 2 && w.player.light < 3);
});
effect('recoil', () => {
  const w = wizard([], ['recoil']);
  cast(w);
  assert.equal(hurtPlayer(w, 20, 0, 10), false);
  run(w, 0.4);
  assert.ok(w.player.x < X - 50);
});
effect('liquid light', () => {
  const w = wizard([], ['liquid light']);
  w.player.health = 20;
  press(w, 'heal', FLASK.time + 0.05);
  press(w, 'slash', STEP * 2, { hold: true });
  assert.equal(w.player.light, 5);
});
effect('borrowed time', () => {
  const w = wizard([], ['borrowed time']);
  dummy(w, 'goblet', 100, 0, 1);
  dummy(w, 'goblet', 160, 0, 1);
  cast(w);
  assert.equal(w.player.stamina, 100);
});
effect('slipstream', () => {
  const w = wizard([], ['slipstream']);
  press(w, 'move', STEP, { aim: { x: X + 100, y: Y } });
  press(w, 'slash', RAY.star * 2, { hold: true });
  near(w.player.light, 4, 0.2);
});
effect('undertow', () => {
  const w = wizard([], ['undertow']);
  const e = dummy(w, 'goblin', -100);
  press(w, 'move', BLINK.falls + 0.7, { aim: { x: X + 200, y: Y } });
  assert.ok(distance(e, { x: X, y: Y }) < 35 && e.stunned > 0);
});
effect('return ticket', () => {
  const w = wizard([], ['return ticket']);
  press(w, 'move', 0.3, { aim: { x: X + 200, y: Y } });
  const { stamina } = w.player;
  press(w, 'move', STEP * 2);
  near(w.player.x, X, 1);
  assert.ok(w.player.stamina >= stamina);
  press(w, 'move', STEP * 2, { aim: { x: X + 200, y: Y } });
  near(w.player.x, X, 1, 'only once');
});
effect('nowhere', () => {
  const w = wizard([], ['nowhere']);
  attacker(w, 'goblin', 45, 0.1);
  press(w, 'move', STEP * 2, { aim: { x: X - 200, y: Y } });
  assert.deepEqual([happened(w, 'dodge'), w.player.rest], [1, 0]);
});
effect('second facet', () => {
  const w = wizard([], ['second facet']);
  for (const [x, y] of [[X + 120, Y], [X + 120, Y + 200]]) {
    w.hook.charges = 1;
    press(w, 'ranged', 0.2, { aim: { x, y } });
  }
  assert.equal(w.arcane.prisms.length, 2);
  // Too far from the first one, but not from the second.
  const e = dummy(w, 'goblin', 120, 380);
  cast(w);
  assert.ok(lost(e));
});
effect('shatter', () => {
  const w = wizard([], ['shatter']);
  press(w, 'ranged', 0.2, { aim: { x: X + 80, y: Y } });
  const e = dummy(w, 'ogre', 110, 60);
  press(w, 'dash', 0.3, { move: { x: 1, y: 0 } });
  assert.ok(e.stunned > 0 && !w.arcane.prisms.length);
});
effect('false idol', () => {
  const w = wizard([], ['false idol']);
  press(w, 'ranged', 0.2, { aim: { x: X + 80, y: Y } });
  near(w.prey.x, X + 80, 1);
  run(w, ARCANE.idol);
  assert.equal(w.prey, w.player);
});
effect('white light', () => {
  const w = wizard([], ['white light']);
  press(w, 'ranged', 0.2, { aim: { x: X + 80, y: Y } });
  for (const [x, y] of [[150, 100], [150, -100], [60, 150], [220, 160]]) dummy(w, 'ogre', x, y);
  w.player.resolve = 100;
  press(w, 'special', DEATH.windup + 0.05);
  assert.equal(happened(w, 'dust'), 3);
});
effect('lens', () => {
  const [early, late] = [0.05, 0.4].map((wait) => {
    const w = wizard([], ['lens']);
    const e = dummy(w, 'ogre', 100);
    cast(w, 5, {}, wait);
    return lost(e);
  });
  near(early, late * ARCANE.lens.times, 1);
});
effect('staredown', () => {
  const w = wizard([], ['staredown']);
  const e = dummy(w, 'ogre', 200);
  const dealt = Array.from({ length: 6 }, () => {
    const before = e.health;
    w.player.stamina = 100;
    cast(w);
    run(w, 0.4);
    return before - e.health;
  });
  near(dealt[1], dealt[0] * 1.25, 1);
  near(dealt[4], dealt[0] * 2, 2);
  assert.equal(dealt[5], dealt[4]);
});
effect('through and through', () => {
  const w = wizard([], ['through and through']);
  const [a, b] = [dummy(w, 'ogre', 100), dummy(w, 'ogre', 200)];
  cast(w);
  near(lost(b), lost(a) * 1.25, 1);
});
effect('dust to dust', () => {
  const w = wizard([], ['dust to dust']);
  w.player.resolve = 100;
  for (const x of [100, 200, 300]) dummy(w, 'ogre', x);
  press(w, 'special', DEATH.windup + 0.05);
  assert.equal(happened(w, 'dust'), 3);
  assert.ok(w.player.resolve >= ARCANE.dust * 3);
});

effect('looking glass', () => {
  const w = wizard([], ['looking glass']);
  press(w, 'slash', 0.4, { hold: true });
  press(w, 'defend', 0.7, { hold: true, move: { x: 0, y: 1 } });
  run(w, STEP);
  assert.equal(w.arcane.prisms.length, 1);
  near(w.arcane.prisms[0].y, Y, 1);
});

effect('supernova', () => {
  const hits = [false, true].map((on) => {
    const w = wizard([], on ? ['supernova'] : []);
    const e = dummy(w, 'goblin', -60);
    const aim = { x: X + 145, y: Y };
    press(w, 'ranged', 0.4, { aim });
    press(w, 'move', BLINK.falls + 0.12, { aim });
    assert.equal(w.arcane.prisms.length, on ? 0 : 1);
    assert.equal(e.stunned > 0, on);
    return lost(e);
  });
  near(hits[1], 2 * hits[0], 1);
});

test('every effect of the wizard was tried', () => assert.deepEqual(Object.keys(WIZARD).filter((id) => !tested.has(id)), []));

test('the wizard earns his gear with what he does', () => {
  const earns = (item: ItemId, w: World): void => assert.ok(w.earned.has(item), item);
  const hunter = wizard();
  dummy(hunter, 'ogre', 100, 0, 1);
  cast(hunter);
  earns('monolith', hunter);
  assert.ok(!hunter.earned.has('headsman'), 'nothing that he could not wear');
  const splitter = wizard();
  press(splitter, 'ranged', 0.2, { aim: { x: X + 100, y: Y } });
  for (const y of [-90, 90, 140]) dummy(splitter, 'goblin', 140, y);
  cast(splitter, 1);
  earns('splinter', splitter);
  const guard = wizard();
  attacker(guard, 'ogre', 80, 0.05);
  press(guard, 'defend', 0.12);
  earns('mantle', guard);
  const crowd = wizard();
  for (const y of [-60, -30, 30, 60]) dummy(crowd, 'goblet', -40, y);
  press(crowd, 'move', BLINK.falls + 0.1, { aim: { x: X + 200, y: Y } });
  earns('horizon', crowd);
});

test('prism comes before crosscast, and the mirror keeps the original firing position', () => {
  const early = wizard([], [], {}, 2);
  press(early, 'ranged', 0.4, { aim: { x: X + 100, y: Y } });
  assert.equal(early.arcane.prisms.length, 1);
  press(early, 'defend', STEP);
  assert.notEqual(early.player.act, 'guard');
  const w = wizard([], [], {}, 3);
  const e = dummy(w, 'ogre', 160);
  press(w, 'slash', 0.4, { hold: true });
  press(w, 'defend', 0.7, { hold: true, aim: e, move: { x: 0, y: 1 } });
  run(w, STEP, { aim: e });
  assert.equal(w.arcane.mirror, null);
  const rays = w.happenings.filter((h) => h.type === 'ray');
  assert.equal(rays.length, 2);
  assert.ok(rays[0].y > Y + 20 && rays[1].y === Y);
  assert.ok(lost(e) > full(w));
});

test('blink swaps a real prism into the collapsing rift', () => {
  const w = wizard();
  const aim = { x: X + 150, y: Y };
  press(w, 'ranged', 0.5, { aim });
  press(w, 'move', STEP, { aim });
  assert.equal(w.player.x, aim.x);
  assert.equal(w.arcane.prisms[0].x, X);
  assert.equal(w.arcane.rift?.x, X);
});
