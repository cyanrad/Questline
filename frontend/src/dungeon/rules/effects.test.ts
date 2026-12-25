import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import { ITEMS, topOf, type ItemId, type Rarity } from '../data/items.ts';
import { NODE_IDS, type NodeId } from '../data/nodes.ts';
import { PRACTICE, type Room } from '../data/rooms.ts';
import { DASH, DEFLECT, EFFECTS, FLASK, HOOK, RECKONING, SLASH, STAMINA, STEP, STUN, VAULT, type Attack } from '../tuning.ts';
import type { Enemy } from './enemies.ts';
import { distance } from './geometry.ts';
import { makeKit } from './kit.ts';
import { hurtPlayer } from './player.ts';
import { TRAITS } from './traits.ts';
import { WIZARD } from './wizard-traits.ts';
import { World, type Action, type Controls } from './world.ts';

const [X, Y] = [550, 380];
const still: Controls = { move: { x: 0, y: 0 }, aim: { x: 9999, y: Y }, run: false, sneak: false };
const tested = new Set<string>();

/** An empty room and somebody at level 10 with some things on. Items are at their highest rarity unless it is given. */
function fighter(wears: (ItemId | [ItemId, Rarity])[] = [], nodes: NodeId[] = [], room: Partial<Room> = {}, level = 10): World {
  const worn = { sword: 'common', armor: 'chainmail', ring: 'steel' } as Record<string, ItemId>;
  const rarities: Partial<Record<ItemId, Rarity>> = {};
  for (const one of wears) {
    const [id, rarity] = Array.isArray(one) ? one : [one, topOf(ITEMS[one])];
    worn[ITEMS[id].slot] = id;
    rarities[id] = rarity;
  }
  return new World({ ...PRACTICE, start: { x: X, y: Y }, enemies: [], ...room }, 1, makeKit(level, worn as never, rarities, nodes));
}
const run = (w: World, seconds: number, c: Partial<Controls> = {}): void => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) w.step({ ...still, ...c });
};
/** Somebody who does nothing. */
function dummy(w: World, kind: EnemyKind, dx: number, dy = 0, facing = Math.PI): Enemy {
  const e = w.add(kind, X + dx, Y + dy, facing);
  return Object.assign(e, { act: 'flinch' as const, flinch: 999, mood: 'hunting' as const, noticed: true });
}
/** Somebody whose blow lands `soon` seconds from now. */
function attacker(w: World, kind: EnemyKind, dx: number, soon: number, dy = 0, name?: string): Enemy {
  const attack = ENEMY[kind].attacks.find((a) => !name || a.name === name) as Attack;
  const e = w.add(kind, X + dx, Y + dy, Math.atan2(-dy, -dx));
  return Object.assign(e, { mood: 'hunting', noticed: true, act: 'attack', attack, turn: true, t: attack.windup - soon });
}
const press = (w: World, action: Action, seconds: number, c: Partial<Controls> = {}): void => {
  w.press(action);
  run(w, seconds, c);
};
const happened = (w: World, type: string): number => w.happenings.filter((h) => h.type === type).length;
const near = (got: number, want: number, by: number, what = ''): void => assert.ok(Math.abs(got - want) <= by, `${what} ${got} is not ${want}`);
/** What a finisher deals with some kit. */
const finisher = (w: World): number => (w.kit.damage[1] + w.kit.more) * SLASH.finisher;
/** Lets the next slash be the last of a combo. */
const readyToFinish = (w: World): void => void Object.assign(w.player, { combo: w.kit.combo.length - 2, slash: w.kit.combo.at(-2), sinceSlash: 0.05 });
const effect = (name: string, body: () => void): void => {
  for (const part of name.split(', ')) tested.add(part);
  void test(name, body);
};

// Abilities

test('deflect stops an attack from the front, stuns, and gives stamina', () => {
  const w = fighter();
  w.player.stamina = 40;
  const e = attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  assert.equal(happened(w, 'deflect'), 1);
  assert.equal(w.player.health, w.player.most);
  near(w.player.stamina, 40 + DEFLECT.gives, 6);
  assert.ok(e.stunned > STUN.light - 0.2);
  assert.equal(w.player.act, 'free');
});

test('deflect does nothing too early, too late or against the back, and a miss costs stamina', () => {
  for (const [dx, wait] of [[45, 0.3], [-45, 0.05]]) {
    const w = fighter();
    attacker(w, 'goblin', dx, wait);
    press(w, 'defend', 0.36);
    assert.equal(happened(w, 'hurt'), 1);
  }
  const w = fighter();
  press(w, 'defend', DEFLECT.window + 0.05);
  near(w.player.stamina, STAMINA.most - DEFLECT.misses, 3);
  assert.equal(w.player.act, 'guard');
  run(w, DEFLECT.open);
  assert.equal(w.player.act, 'free');
});

test('the heaviest attacks push back even when deflected', () => {
  const w = fighter();
  const e = attacker(w, 'ogre', 70, 0.05);
  press(w, 'defend', 0.45);
  assert.equal(happened(w, 'deflect'), 1);
  near(X - w.player.x, DEFLECT.back, 12);
  assert.equal(w.player.health, w.player.most);
  assert.ok(e.stunned < STUN.heavy / 2);
});

test('vault goes over enemies, fire and low walls, but not through a house', () => {
  const fires = [{ x: X + 60, y: Y - 60, w: 60, h: 120, left: Infinity }];
  const w = fighter([], [], { fires, walls: [...PRACTICE.walls, { x: X + 130, y: Y - 30, w: 40, h: 60, looks: 'basket' }] });
  dummy(w, 'ogre', 60);
  press(w, 'move', VAULT.time + 0.2);
  near(w.player.x, X + VAULT.reach, 2);
  assert.equal(w.player.health, w.player.most);
  assert.ok(w.player.rest > VAULT.rest - 1);
  near(w.player.stamina, STAMINA.most - VAULT.stamina, 8);

  const wall = fighter([], [], { walls: [...PRACTICE.walls, { x: X + 100, y: Y - 60, w: 60, h: 120, looks: 'bricks' }] });
  press(wall, 'move', VAULT.time + 0.2);
  assert.ok(wall.player.x < X + 100);
});

test('in the air a slam misses, and a shove does not', () => {
  for (const [name, hurts] of [['slam', 0], ['shove', 1]] as const) {
    const w = fighter();
    attacker(w, 'ogre', 55, 0.12, 0, name);
    press(w, 'move', 0.3, { aim: { x: X - 40, y: Y } });
    assert.equal(happened(w, 'hurt'), hurts, name);
  }
});

test('a plunge hits like a finisher, and is ready again if it hits somebody stunned', () => {
  for (const stunned of [0, 1]) {
    const w = fighter();
    const e = dummy(w, 'ogre', 150);
    e.stunned = stunned;
    w.press('move');
    run(w, 0.2, { aim: { x: X + 110, y: Y } });
    press(w, 'slash', 0.3, { aim: { x: X + 110, y: Y } });
    near(ENEMY.ogre.health - e.health, finisher(w), 1);
    assert.equal(w.player.rest === 0, !!stunned);
  }
});

test('the hook pulls the small ones in, and only hits bring it back', () => {
  const w = fighter();
  const e = dummy(w, 'goblin', 200);
  press(w, 'ranged', 0.55);
  assert.ok(distance(e, w.player) < 40);
  assert.ok(e.stunned > 0.2);
  assert.equal(w.hook.charges, 0);
  press(w, 'ranged', 0.4);
  assert.equal(happened(w, 'throw'), 1);
  w.enemies = [];
  run(w, 10);
  assert.equal(w.hook.charges, 0);
  const o = dummy(w, 'ogre', 40);
  for (let i = 0; i < HOOK.hits; i++) press(w, 'slash', 0.75);
  assert.equal(w.hook.charges, 1);
  assert.ok(o.health < ENEMY.ogre.health);
});

test('the hook sticks in an ogre, who only stumbles in the middle of a step or after a miss', () => {
  for (const good of [true, false]) {
    const w = fighter();
    const e = dummy(w, 'ogre', 200);
    press(w, 'ranged', 0.4);
    assert.equal(w.hook.out?.state, 'sticks');
    Object.assign(e, { act: 'attack', attack: ENEMY.ogre.attacks[0], part: good ? 'recovery' : 'windup', t: 0.1, landed: false });
    press(w, 'ranged', 0.05);
    assert.equal(e.stunned > 0, good);
    assert.equal(w.hook.out, null);
  }
});

test('reckoning needs a full bar, hits everyone around, and twice as hard if they are stunned', () => {
  const w = fighter();
  const [a, b] = [dummy(w, 'ogre', 90), dummy(w, 'ogre', -90, 0, 0)];
  b.stunned = 5;
  w.player.resolve = 90;
  press(w, 'special', 0.6);
  assert.equal(a.health, ENEMY.ogre.health);
  w.player.resolve = 100;
  press(w, 'special', RECKONING.windup + 0.05);
  near(ENEMY.ogre.health - a.health, finisher(w) * 3, 1);
  near(ENEMY.ogre.health - b.health, finisher(w) * 6, 1);
  assert.ok(w.player.resolve < 30);
});

test('being hit breaks reckoning off, for half of the bar', () => {
  const w = fighter();
  w.player.resolve = 100;
  attacker(w, 'goblin', -45, 0.2);
  press(w, 'special', 0.5);
  assert.equal(happened(w, 'reckoning'), 0);
  near(w.player.resolve, 100 - 50 - 20, 1);
});

test('the bar fills with deeds, less with the same one again, and drains without a fight', () => {
  const w = fighter();
  const e = dummy(w, 'ogre', 45, 0, Math.PI);
  readyToFinish(w);
  press(w, 'slash', 0.75);
  near(w.player.resolve, 6, 0.1);
  readyToFinish(w);
  press(w, 'slash', 0.75);
  near(w.player.resolve, 9, 0.1);
  w.enemies = w.enemies.filter((o) => o !== e);
  run(w, 14);
  assert.equal(w.player.resolve, 0);
});

test('slots open with their levels', () => {
  for (const [action, level] of [['defend', 2], ['move', 5], ['ranged', 7], ['special', 10]] as const) {
    for (const at of [level - 1, level]) {
      const w = fighter([], [], {}, at);
      w.player.resolve = 100;
      press(w, action, 0.03);
      assert.equal(w.player.act !== 'free', at === level, `${action} at ${at}`);
    }
  }
});

// Swords

effect('unbroken', () => {
  for (const [rarity, combo] of [[1, 0], [2, 2]] as [Rarity, number][]) {
    const w = fighter([['common', rarity]]);
    press(w, 'slash', 0.3);
    press(w, 'slash', 0.3);
    press(w, 'dash', DASH.time + DASH.recovery + 0.05);
    press(w, 'slash', 0.1);
    assert.equal(w.player.combo, combo);
  }
});
effect('fluent', () => {
  const w = fighter(['common']);
  press(w, 'move', VAULT.time + 0.2);
  press(w, 'slash', 0.1);
  assert.ok(w.player.slash.finisher);
  const late = fighter(['common']);
  press(late, 'move', VAULT.time + 1.8);
  press(late, 'slash', 0.1);
  assert.ok(!late.player.slash.finisher);
});
effect('heavy', () => {
  const w = fighter(['headsman']);
  assert.equal(w.kit.combo.length, 2);
  assert.ok(w.kit.combo[1].finisher && w.kit.combo[0].reach > 75);
});
effect('drop, committed', () => {
  const dealt = (held: number): number => {
    const w = fighter(['headsman']);
    const e = dummy(w, 'ogre', 60);
    readyToFinish(w);
    press(w, 'slash', held, { hold: true });
    run(w, 0.4);
    return Math.round((ENEMY.ogre.health - e.health) / finisher(w));
  };
  assert.deepEqual([dealt(0.1), dealt(0.55), dealt(0.8), dealt(1.05)], [1, 1, 2, 1]);
  const w = fighter(['headsman']);
  attacker(w, 'goblin', 45, 0.6);
  readyToFinish(w);
  press(w, 'slash', 0.87, { hold: true });
  assert.equal(happened(w, 'hurt'), 1);
  assert.equal(w.player.act, 'slash');
  Object.assign(w.player, { stamina: 30 });
  dummy(w, 'goblet', 60);
  run(w, 0.3);
  assert.ok(w.player.stamina > 80, String(w.player.stamina));
});
effect('point', () => {
  const dealt = (facing: number): number => {
    const w = fighter(['needle']);
    const e = dummy(w, 'ogre', 60, 0, facing);
    readyToFinish(w);
    press(w, 'slash', 0.4);
    return (ENEMY.ogre.health - e.health) / finisher(w);
  };
  near(dealt(0), 2, 0.1);
  near(dealt(Math.PI), 0.75, 0.1);
});
effect('threaded', () => {
  const w = fighter(['needle']);
  const e = dummy(w, 'ogre', 80, 0, Math.PI);
  press(w, 'move', VAULT.time + 0.15, { aim: { x: X + 160, y: Y } });
  assert.ok(e.marks.threaded > 0 && w.player.rest > 0);
  press(w, 'slash', 0.3, { aim: e });
  assert.equal(w.player.rest, 0);
});
effect('ledger', () => {
  const w = fighter([['warden', 2]]);
  attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  assert.equal(w.kept.ledger, 15);
  w.enemies = [];
  const e = dummy(w, 'ogre', 60);
  readyToFinish(w);
  press(w, 'slash', 0.4);
  near(ENEMY.ogre.health - e.health, finisher(w) + 15, 1);
  assert.equal(w.kept.ledger, 0);
});
effect('paid', () => {
  const w = fighter(['warden']);
  w.kept.ledger = 20;
  w.start('ledger', 3);
  const far = dummy(w, 'ogre', -90);
  attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  assert.equal(ENEMY.ogre.health - far.health, 20);
  assert.ok(far.stunned > 0);
});
effect('leash', () => {
  const dealt = (pulled: boolean): number => {
    const w = fighter(['chain']);
    assert.equal(w.hook.charges, 3);
    const e = dummy(w, 'ogre', 60);
    if (pulled) e.marks.pulled = 2;
    readyToFinish(w);
    press(w, 'slash', 0.4);
    return (ENEMY.ogre.health - e.health) / finisher(w);
  };
  near(dealt(true), EFFECTS.leash.more, 0.1);
  near(dealt(false), EFFECTS.leash.others, 0.1);
});

// Armor

effect('strike back, get even', () => {
  const w = fighter(['chainmail', 'common']);
  hurtPlayer(w, 60, Math.PI, 0, null);
  const [after, lost] = [w.player.health, w.player.most - w.player.health];
  dummy(w, 'ogre', 60);
  run(w, 0.25);
  w.player.stamina = 40;
  for (let i = 0; i < 4; i++) press(w, 'slash', 0.32);
  near(w.player.health, after + lost * EFFECTS.strikeBack.part, 0.1);
  assert.ok(w.player.stamina > 60, 'all of it refills the stamina');
});
effect('full guard', () => {
  for (const [rarity, hurts] of [[1, 1], [2, 0]] as [Rarity, number][]) {
    const w = fighter([['plate', rarity]]);
    attacker(w, 'goblin', -45, 0.05);
    attacker(w, 'goblin', 45, 0.08);
    press(w, 'defend', 0.15);
    assert.equal(happened(w, 'hurt'), hurts);
    assert.equal(happened(w, 'deflect'), hurts ? 0 : 2);
  }
});
effect('iron', () => {
  const w = fighter(['plate']);
  w.lately.deflects = [w.time, w.time, w.time];
  const e = dummy(w, 'ogre', -140);
  attacker(w, 'goblin', 45, 0.05);
  press(w, 'defend', 0.12);
  assert.ok(e.stunned > 0);
});
/** Dashes through a blow at the last moment. */
function dodge(w: World): Enemy {
  const e = attacker(w, 'goblin', 45, 0.03);
  press(w, 'dash', DASH.time);
  assert.equal(happened(w, 'dodge'), 1);
  return e;
}
effect('left behind', () => {
  const w = fighter(['leathers']);
  const e = dodge(w);
  assert.ok(w.decoy && w.prey !== w.player);
  run(w, 0.5);
  assert.ok(distance(e, w.prey) < distance(e, w.player));
  run(w, 0.6);
  assert.equal(w.decoy, null);
});
effect('second wind', () => {
  const w = fighter(['leathers']);
  w.player.rest = 4;
  dodge(w);
  run(w, 0.1);
  const { stamina } = w.player;
  press(w, 'move', 0.05);
  assert.equal(w.player.act, 'vault');
  assert.ok(w.player.stamina >= stamina);
});
effect('wounds, bloodburst', () => {
  const w = fighter(['straps']);
  hurtPlayer(w, 60, Math.PI, 0, null);
  const lost = w.player.most - w.player.health;
  assert.ok(lost >= 40);
  const [front, back] = [dummy(w, 'ogre', 60), dummy(w, 'ogre', -90, 0, 0)];
  run(w, 0.25);
  readyToFinish(w);
  press(w, 'slash', 0.4);
  near(ENEMY.ogre.health - front.health, finisher(w) + lost, 1);
  near(ENEMY.ogre.health - back.health, finisher(w) + lost, 1);
  assert.ok(back.stunned > 0);
  run(w, 0.4);
  const e = dummy(w, 'ogre', 40, 40);
  readyToFinish(w);
  press(w, 'slash', 0.4, { aim: e });
  near(ENEMY.ogre.health - e.health, finisher(w), 1);
});
const onFire = { fires: [{ x: X - 30, y: Y - 30, w: 60, h: 60, left: Infinity }] };
effect('fireproof', () => {
  const lost = (id: ItemId): number => {
    const w = fighter([id], [], onFire);
    run(w, 1);
    return w.player.most - w.player.health;
  };
  near(lost('apron') * 2, lost('chainmail'), 0.2);
});
effect('quench', () => {
  const w = fighter(['apron'], [], onFire);
  run(w, 0.1);
  const e = dummy(w, 'ogre', 60);
  readyToFinish(w);
  press(w, 'slash', 0.35);
  assert.ok(e.burns > 2);
});
effect('forge', () => {
  const w = fighter(['apron']);
  w.press('move');
  run(w, 0.2);
  press(w, 'slash', 0.35);
  assert.equal(w.fires.filter((f) => f.mine).length, EFFECTS.forge.pieces);
  const f = w.fires[0];
  Object.assign(w.player, { x: f.x + f.w / 2, y: f.y + f.h / 2 });
  run(w, 0.3);
  assert.equal(w.player.burns, 0);
  assert.ok(w.on('alight') && w.burning({ x: f.x + 5, y: f.y + 5 }));
});

// Rings

effect('whetted', () => {
  const w = fighter(['steel']);
  press(w, 'dash', 0.35, { aim: { x: 0, y: Y } });
  const e = dummy(w, 'ogre', 60 + w.player.x - X);
  press(w, 'slash', 0.3);
  assert.equal(ENEMY.ogre.health - e.health, w.kit.damage[1] + w.kit.more);
});
effect('variety', () => {
  const w = fighter(['steel']);
  w.player.resolve = 80;
  press(w, 'special', 0.1);
  assert.equal(w.player.act, 'free');
  press(w, 'defend', 0.6);
  run(w, 1);
  const { stamina } = w.player;
  press(w, 'move', 0.05);
  near(stamina - w.player.stamina, VAULT.stamina / 2, 0.1);
  run(w, 1);
  press(w, 'special', 0.1);
  assert.equal(w.player.act, 'reckon');
});
effect('bowling', () => {
  const w = fighter(['fisher']);
  const [far, between] = [dummy(w, 'goblin', 240), dummy(w, 'goblin', 130, 20)];
  press(w, 'ranged', 0.05, { aim: { x: X + 240, y: Y } });
  run(w, 0.5);
  assert.ok(far.stunned > 0 && between.stunned > 0);
  assert.ok(w.kit.hook.hits === 3 && w.kit.hook.reach > HOOK.reach * 1.25);
});
effect('reel in', () => {
  const w = fighter(['fisher']);
  const e = dummy(w, 'ogre', 220);
  press(w, 'ranged', 0.4);
  e.stunned = 3;
  press(w, 'ranged', 0.05);
  assert.equal(w.player.act, 'vault');
  run(w, VAULT.time + 0.1);
  assert.ok(e.health < ENEMY.ogre.health - 5);
});
effect('grudge, settled', () => {
  const w = fighter(['signet']);
  const e = dummy(w, 'goblet', 45);
  hurtPlayer(w, 50, Math.PI, 0, e);
  const { health } = w.player;
  assert.equal(w.grudge, e);
  run(w, 0.25);
  press(w, 'slash', 0.3);
  near(w.player.health, health + 12, 0.1);
  near(w.player.resolve, 40, 1);
  // Somebody else first, and it is forgotten.
  const [a, b] = [dummy(w, 'ogre', 60), dummy(w, 'ogre', -200)];
  w.player.mercy = 0;
  hurtPlayer(w, 5, Math.PI, 0, b);
  run(w, 0.25);
  press(w, 'slash', 0.3);
  assert.equal(w.grudge, null);
  w.player.mercy = 0;
  hurtPlayer(w, 5, Math.PI, 0, a);
  run(w, 0.25);
  w.player.resolve = 0;
  for (let i = 0; i < 3; i++) {
    readyToFinish(w);
    press(w, 'slash', 0.7);
  }
  assert.ok(w.player.resolve >= 40);
});
effect('beat, three in time', () => {
  const play = (off: number): World => {
    const w = fighter(['metronome']);
    dummy(w, 'ogre', 60);
    dummy(w, 'ogre', 170);
    w.press('slash');
    for (let i = 0; i < 2; i++) {
      const s = w.kit.combo[i];
      let waits = s.windup + s.active + s.recovery * SLASH.chain + off;
      for (; waits > 0 || w.stopped > 0; waits -= w.stopped > 0 ? 0 : STEP) run(w, STEP);
      w.press('slash');
    }
    run(w, 0.5);
    return w;
  };
  const good = play(0.02);
  assert.equal(happened(good, 'beat'), 2);
  assert.equal(happened(good, 'lane'), 1);
  assert.ok(good.enemies[1].health < ENEMY.ogre.health);
  const bad = play(0.13);
  assert.equal(happened(bad, 'beat') + happened(bad, 'lane'), 0);
  assert.ok(good.player.stamina > bad.player.stamina + 20);
});
effect('hollow', () => {
  const w = fighter(['crown']);
  w.player.resolve = 55;
  press(w, 'special', 0.05);
  assert.equal(w.player.act, 'reckon');
  hurtPlayer(w, 60, 0, 0, null);
  assert.equal(w.player.resolve, 0);
  const { health } = w.player;
  run(w, 0.3);
  press(w, 'heal', FLASK.time + 0.1);
  near(w.player.health, health + FLASK.heals / 2, 1);
});

// General nodes

effect('first step', () => {
  const w = fighter([], ['first step']);
  w.press('dash');
  run(w, 0.05);
  press(w, 'slash', DASH.time);
  assert.equal(w.player.act, 'slash');
  assert.equal(w.player.combo, 1);
  run(w, 0.1);
  press(w, 'slash', 0.25);
  assert.ok(w.player.slash.finisher);
});
effect('read the swing', () => {
  const w = fighter([], ['read the swing']);
  dodge(w);
  assert.equal(w.player.stamina, STAMINA.most);
});
effect('into the wall', () => {
  const w = fighter([], ['into the wall'], { walls: [...PRACTICE.walls, { x: X + 110, y: Y - 60, w: 60, h: 120, looks: 'bricks' }] });
  const e = dummy(w, 'goblin', 55);
  readyToFinish(w);
  press(w, 'slash', 0.6);
  assert.ok(e.stunned > 0);
});
effect('field drinker', () => {
  for (const nodes of [[], ['field drinker']] as NodeId[][]) {
    const w = fighter([], nodes);
    w.player.health = 40;
    w.press('heal');
    run(w, 0.3);
    press(w, 'dash', 0.05);
    assert.equal(w.player.act === 'dash', !!nodes.length);
  }
  const w = fighter([], ['field drinker'], { fires: [{ x: X + 100, y: Y, w: 60, h: 60, left: 9 }] });
  w.player.health = 40;
  w.add('goblet', X + 130, Y + 30).health = 1;
  press(w, 'heal', 0.5);
  near(w.player.health, 40 + FLASK.heals, 0.5);
});
effect('quiet work', () => {
  const w = fighter([], ['quiet work']);
  const [e, other] = [w.add('goblin', X + 50, Y, Math.PI / 2), w.add('goblin', X + 160, Y, 0)];
  press(w, 'slash', 0.2);
  near(ENEMY.goblin.health - e.health, finisher(w) * 1.5, 1);
  const again = fighter([], ['quiet work']);
  const [weak, hears] = [again.add('goblet', X + 50, Y, 0), again.add('goblin', X + 160, Y, 0)];
  press(again, 'slash', 0.4);
  assert.ok(!again.enemies.includes(weak) && !hears.noticed && hears.doubt < 0.2);
  assert.ok(other);
});

// Paladin

effect('riposte', () => {
  const w = fighter([], ['riposte']);
  attacker(w, 'goblin', 45, 0.05);
  const behind = dummy(w, 'ogre', 100);
  press(w, 'defend', 0.12);
  const { x } = w.player;
  press(w, 'slash', 0.5);
  assert.ok(w.player.x - x > 70, String(w.player.x - x));
  assert.ok(behind.health < ENEMY.ogre.health);
});
effect('step in', () => {
  for (const way of [1, -1]) {
    const w = fighter([], ['step in']);
    press(w, 'slash', 0.45);
    const e = attacker(w, 'goblin', 58, 0.05);
    run(w, 0.02, { move: { x: way, y: 0 } });
    press(w, 'defend', 0.2, { move: { x: way, y: 0 } });
    assert.equal(happened(w, 'deflect'), 1);
    assert.equal(distance(e, w.player) < 48, way === 1);
    press(w, 'slash', 0.05);
    assert.equal(w.player.combo, way === 1 ? 1 : 0);
  }
});
effect('provoke', () => {
  const w = fighter([], ['provoke']);
  const e = w.add('goblin', X + 60, Y, Math.PI);
  Object.assign(e, { mood: 'hunting', rest: 9 });
  press(w, 'defend', 0.25);
  assert.equal(e.act, 'attack');
});
effect('stand fast', () => {
  const w = fighter([], ['stand fast']);
  w.player.resolve = 100;
  const e = attacker(w, 'goblin', 45, 0.2);
  e.health = 900;
  press(w, 'special', RECKONING.windup + 0.05);
  assert.equal(happened(w, 'hurt'), 0);
  near(900 - e.health, finisher(w) * 3.5 * 2, 2);
});
effect('judged', () => {
  const w = fighter([], ['judged']);
  const e = attacker(w, 'goblin', 45, 0.05);
  const next = dummy(w, 'ogre', 120);
  press(w, 'defend', 0.12);
  assert.ok(e.marks.judged > 0);
  const { stamina } = w.player;
  press(w, 'slash', 0.25);
  assert.ok(w.player.stamina >= stamina);
  e.health = 1;
  press(w, 'slash', 0.4);
  assert.ok(next.marks.judged > 0);
});

// Berserker

effect('overreach', () => {
  const w = fighter([], ['overreach']);
  readyToFinish(w);
  press(w, 'slash', 0.53);
  press(w, 'slash', 0.2);
  assert.equal(w.player.combo, 3);
  press(w, 'dash', 0.1);
  assert.equal(w.player.act, 'slash');
  run(w, 0.8);
  near(w.player.stamina, STAMINA.most - 18 - 36 - 22, 25);
});
effect('through the pain', () => {
  for (const nodes of [[], ['through the pain']] as NodeId[][]) {
    const w = fighter([], nodes);
    readyToFinish(w);
    press(w, 'slash', 0.05);
    hurtPlayer(w, 40, Math.PI, 0, null);
    assert.equal(w.player.act, nodes.length ? 'slash' : 'hurt');
    near(w.player.most - w.player.health, nodes.length ? 45 : 36, 2);
  }
});
effect('rampage', () => {
  const w = fighter([], ['rampage']);
  dummy(w, 'goblet', 45).health = 1;
  press(w, 'slash', 0.6);
  assert.ok(w.on('rampage'));
  run(w, 0.5);
  press(w, 'slash', 0.1);
  assert.ok(w.player.slash.finisher && !w.on('rampage'));
});
effect('blood price', () => {
  for (const nodes of [[], ['blood price']] as NodeId[][]) {
    const w = fighter([], nodes);
    Object.assign(w.player, { stamina: 0, sinceStamina: 0 });
    press(w, 'slash', 0.12);
    assert.equal(happened(w, 'swing'), nodes.length);
    assert.equal(w.player.most - w.player.health, nodes.length * 4);
  }
  const w = fighter([], ['blood price']);
  Object.assign(w.player, { stamina: 0, sinceStamina: 0, health: 3 });
  press(w, 'dash', 0.1);
  assert.equal(w.player.health, 3);
});
effect('last third', () => {
  const w = fighter([], ['last third']);
  w.player.health = 30;
  const e = dummy(w, 'goblin', 50);
  e.stunned = 5;
  readyToFinish(w);
  press(w, 'slash', 0.9);
  assert.ok(!w.enemies.includes(e));
  assert.equal(w.player.health, 36);
  w.player.health = 20;
  press(w, 'heal', 1.2);
  near(w.player.health, 35, 0.5);
});

// Duelist

effect('behind you', () => {
  const w = fighter([], ['behind you']);
  const e = dodge(w);
  assert.ok(e.marks.exposed > 0);
  Object.assign(e, { act: 'flinch', flinch: 9, health: 500, x: w.player.x + 45, y: Y, angle: Math.PI });
  run(w, 0.1);
  readyToFinish(w);
  press(w, 'slash', 0.35);
  near(500 - e.health, finisher(w) * 1.5, 1);
});
effect('double step', () => {
  const w = fighter([], ['double step']);
  press(w, 'dash', DASH.time - 0.01);
  press(w, 'dash', DASH.time);
  near(w.player.x - X, DASH.length * 3, 12);
  near(w.player.stamina, STAMINA.most - 33, 0.5);
  const early = fighter([], ['double step']);
  press(early, 'dash', 0.05);
  press(early, 'dash', DASH.time * 2 + 0.05);
  near(early.player.stamina, STAMINA.most - 66, 0.5);
});
effect('heel turn', () => {
  const w = fighter([], ['heel turn']);
  const e = dummy(w, 'ogre', 80, 0, Math.PI);
  press(w, 'move', VAULT.time + 0.15, { aim: { x: X + 140, y: Y } });
  // The pointer is still on the other side.
  press(w, 'slash', 0.3);
  assert.ok(e.stunned > 0);
});
effect('meet halfway', () => {
  const w = fighter([], ['meet halfway']);
  const e = dummy(w, 'goblin', 220);
  e.health = 90;
  const wide = dummy(w, 'ogre', 110, 120);
  press(w, 'ranged', 0.25);
  assert.equal(w.hook.out?.state, 'pulls');
  press(w, 'move', 0.05);
  assert.equal(w.player.act, 'vault');
  press(w, 'slash', 0.5);
  assert.ok(e.health < 85 && wide.health < ENEMY.ogre.health);
});
effect('untouched', () => {
  for (const clean of [2, 3]) {
    const w = fighter([], ['untouched']);
    w.kept.clean = clean;
    const e = dummy(w, 'ogre', 80);
    press(w, 'dash', DASH.time);
    assert.equal(e.health < ENEMY.ogre.health, clean === 3);
  }
  const w = fighter([], ['untouched']);
  w.kept.clean = 5;
  hurtPlayer(w, 5, 0, 0, null);
  assert.equal(w.kept.clean, 0);
});

test('every effect of an item and every node has a test, and is given by something', () => {
  assert.deepEqual(Object.keys(TRAITS).filter((id) => !tested.has(id) && !(id in WIZARD)), []);
  const given = new Set<string>([...NODE_IDS, ...Object.values(ITEMS).flatMap((i) => i.tiers.flatMap((t) => (t.trait ? [t.trait.id] : [])))]);
  assert.deepEqual(Object.keys(TRAITS).filter((id) => !given.has(id)), []);
});

// Feats

test('items are earned by their feats', () => {
  const earns = (item: ItemId, w: World): void => {
    assert.ok(w.earned.has(item), item);
    assert.equal(w.happenings.filter((h) => h.type === 'feat' && h.item === item).length, 1, item);
  };
  const dodger = fighter();
  for (let i = 0; i < 5; i++) {
    dodger.enemies = [];
    Object.assign(dodger.player, { x: X, y: Y, stamina: 100 });
    attacker(dodger, 'goblin', 45, 0.03);
    press(dodger, 'dash', 0.5);
  }
  earns('leathers', dodger);

  const guard = fighter();
  for (let i = 0; i < 10; i++) {
    guard.enemies = [];
    Object.assign(guard.player, { x: X, y: Y });
    attacker(guard, i ? 'goblin' : 'ogre', i ? 45 : 70, 0.05);
    press(guard, 'defend', 0.5);
  }
  earns('plate', guard);
  earns('warden', guard);

  const hunter = fighter();
  dummy(hunter, 'ogre', 60).health = 1;
  press(hunter, 'slash', 0.3);
  earns('headsman', hunter);

  const burner = fighter([], [], { fires: [{ x: X + 200, y: Y, w: 60, h: 60, left: 99 }] });
  for (let i = 0; i < 5; i++) burner.add('goblet', X + 210 + i * 8, Y + 30).health = 1;
  run(burner, 1);
  earns('apron', burner);

  const fisher = fighter();
  for (const id of [1, 2, 3]) dummy(fisher, 'goblet', 120 + id * 30).group = 4;
  for (let i = 0; i < 3; i++) {
    [fisher.hook.charges, fisher.player.x] = [1, X];
    press(fisher, 'ranged', 0.45);
    for (let n = 0; n < 2; n++) press(fisher, 'slash', 0.45);
  }
  assert.equal(fisher.enemies.length, 0);
  earns('fisher', fisher);

  const shadow = fighter();
  for (let i = 0; i < 5; i++) {
    shadow.add('goblet', X + 50, Y, 0).health = 1;
    shadow.player.x = X;
    press(shadow, 'slash', 0.9);
  }
  earns('needle', shadow);

  const drummer = fighter();
  dummy(drummer, 'ogre', 60).health = 9000;
  for (let i = 0; i < 10; i++) {
    drummer.player.stamina = 100;
    drummer.player.x = X;
    readyToFinish(drummer);
    press(drummer, 'slash', 0.8);
  }
  earns('metronome', drummer);
});
