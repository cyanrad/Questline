import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENEMY } from '../data/enemies.ts';
import { PRACTICE, type Room } from '../data/rooms.ts';
import { BEAM, FIRE, FLASK, KING, SQUARE, STEP } from '../tuning.ts';
import { angleTo, distance } from './geometry.ts';
import { HALL } from '../data/village.ts';
import { buildVillage, roomAlone } from './map.ts';
import { World, type Before, type Controls } from './world.ts';

const still: Controls = { move: { x: 0, y: 0 }, aim: { x: 9999, y: 380 }, run: false, sneak: false };
const plain = (more: Partial<Room> = {}): World => new World({ ...PRACTICE, start: { x: 550, y: 380 }, enemies: [], ...more }, 1);
const run = (w: World, seconds: number, c: Controls = still): void => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) w.step(c);
};
const near = (got: number, want: number, by: number): void => assert.ok(Math.abs(got - want) <= by, `${got} is not ${want}`);

test('fire burns whoever stands in it, and two seconds longer, but not in the middle of a dash', () => {
  const fires = [{ x: 500, y: 330, w: 100, h: 100, left: Infinity }];
  const w = plain({ fires });
  run(w, 1);
  near(w.player.health, 100 - FIRE.perSecond, 0.2);
  w.player.x = 700;
  run(w, FIRE.after + 1);
  near(w.player.health, 100 - FIRE.perSecond * (1 + FIRE.after), 0.3);

  const dashes = plain({ fires: [{ x: 570, y: 330, w: 60, h: 100, left: Infinity }] });
  dashes.press('dash');
  run(dashes, 0.6);
  assert.ok(dashes.player.x > 650);
  assert.equal(dashes.player.health, 100);
});

test('enemies walk around fire to get to the player, and burn when they are pushed into it', () => {
  const fires = [{ x: 700, y: 240, w: 60, h: 300, left: Infinity }];
  const w = plain({ fires });
  w.safe = true;
  const e = w.add('goblin', 860, 390, Math.PI);
  let touched = false;
  for (let i = 0; i < 6 / STEP && distance(e, w.player) > 110; i++) {
    w.step(still);
    if (w.burning(e)) touched = true;
  }
  assert.ok(distance(e, w.player) <= 110, `it stopped ${distance(e, w.player)} away`);
  assert.ok(!touched);
  Object.assign(e, { x: 730, y: 400 });
  const before = e.health;
  run(w, 0.5);
  assert.ok(e.health < before);
});

test('a beam falls when somebody comes close, leaves time to get away, and burns where it lies', () => {
  const beams = [{ x: 500, y: 350, w: 180, h: 60, state: 'hangs' as const, t: 0 }];
  const slow = plain({ beams });
  run(slow, BEAM.falls + 0.2);
  assert.ok(slow.player.health < 85);
  assert.ok(slow.burning({ x: 600, y: 380 }));
  const quick = plain({ beams });
  run(quick, 0.3);
  quick.press('dash');
  run(quick, 0.25, { ...still, move: { x: 0, y: -1 } });
  run(quick, 1, { ...still, move: { x: 0, y: -1 } });
  assert.equal(quick.player.health, 100);
});

test('a flask heals bit by bit, and what a hit interrupts is lost', () => {
  const w = plain();
  w.player.health = 40;
  w.press('heal');
  run(w, FLASK.time + 0.05);
  near(w.player.health, 40 + FLASK.heals, 0.7);
  assert.equal(w.player.flasks, FLASK.count - 1);
  w.player.health = 40;
  w.press('heal');
  run(w, FLASK.time / 2);
  w.player.act = 'hurt';
  run(w, 1);
  near(w.player.health, 40 + FLASK.heals / 2, 1);
  w.player.health = w.player.most;
  w.press('heal');
  run(w, 0.2);
  assert.equal(w.player.flasks, FLASK.count - 2, 'nothing is wasted on full health');
});

test('the grate only opens from below, and then stays open', () => {
  const use = (w: World): void => {
    Object.assign(w.player, w.room.chamber!.doors.find((d) => d.hatch)!);
    w.press('interact');
    run(w, 0.05);
  };
  const w = new World({ ...buildVillage(3), enemies: [] }, 3);
  use(w);
  assert.equal(w.room.chamber?.id, 0);
  assert.equal(w.shortcut, false);
  const below = new World({ ...buildVillage(3, 9), enemies: [] }, 3);
  use(below);
  assert.ok(below.shortcut);
  use(below);
  assert.equal(below.room.chamber?.id, 0);
  const later = new World({ ...buildVillage(4), enemies: [] }, 4, undefined, { shortcut: true });
  use(later);
  assert.equal(later.room.chamber?.id, 9);
});

/** Two rooms with a passage between them. */
const PASSAGE: Partial<Room> = {
  walls: ([[-60, -60, 2360, 60], [-60, 0, 60, 600], [-60, 600, 1360, 60], [900, 0, 400, 210], [900, 390, 400, 210], [1240, 660, 60, 400], [1300, 1000, 1000, 60], [2200, 0, 60, 1000]] as const)
    .map(([x, y, w, h]) => ({ x, y, w, h, looks: 'bricks' as const })),
};

test('enemies follow through doors, and whoever is left behind goes home', () => {
  const w = plain({ ...PASSAGE, start: { x: 860, y: 300 } });
  w.safe = true;
  const e = w.add('goblin', 640, 300, 0);
  run(w, 0.8);
  assert.equal(e.mood, 'hunting');
  // Through the passage, and around the corner behind it.
  const go = (x: number, y: number): void => {
    for (let i = 0; i < 9 / STEP && distance(w.player, { x, y }) > 8; i++) w.step({ ...still, move: { x: x - w.player.x, y: y - w.player.y } });
  };
  go(1390, 300);
  go(1360, 700);
  run(w, 3);
  assert.ok(distance(e, w.player) < 170, `it is ${Math.round(distance(e, w.player))} away`);
  Object.assign(w.player, { x: 5000, y: 300 });
  run(w, 0.3);
  assert.deepEqual([e.x, e.y, e.mood], [e.home.x, e.home.y, 'calm']);
});

test('those who walk their rounds stay together, and stop when they notice somebody', () => {
  const rounds = (y: number) => [{ x: 500, y }, { x: 700, y }, { x: 1500, y }];
  const w = plain({ ...PASSAGE, start: { x: 1400, y: 960 }, enemies: [{ kind: 'goblin', x: 500, y: 280, facing: 0, rounds: rounds(280) }, { kind: 'goblet', x: 500, y: 320, facing: 0, rounds: rounds(320) }] });
  const [a, b] = w.enemies;
  let [far, back] = [0, Infinity];
  for (let i = 0; i < 45 / STEP; i++) {
    w.step(still);
    assert.ok(distance(a, b) < 90, `${distance(a, b)} apart`);
    if (a.x > far) far = a.x;
    else if (far > 1450) back = Math.min(back, a.x);
  }
  assert.ok(far > 1450 && back < 540, `${far} ${back}`);
  Object.assign(w.player, { x: a.x + 150, y: 300 });
  w.safe = true;
  run(w, 2);
  assert.equal(a.mood, 'hunting');
});

test('getting deeper gives a flask back, once for each layer', () => {
  const w = new World({ ...buildVillage(6), enemies: [] }, 6);
  const { route } = w.room.chamber!;
  const take = (to: number): void => {
    const door = w.room.chamber!.doors.find((d) => d.to === to)!;
    Object.assign(w.player, { x: door.x, y: door.y });
    w.enemies = [];
    w.press('interact');
    run(w, 0.05);
    assert.equal(w.room.chamber?.id, to);
  };
  /** Walks there, and tells through which room it came. */
  const go = (to: (id: number) => boolean): number => {
    const from = w.room.chamber!.id;
    const before = new Map([[from, -1]]);
    for (const id of before.keys()) for (const next of route[id].next) if (!before.has(next) && next !== HALL) before.set(next, id);
    const steps = [[...before.keys()].find(to)!];
    while (before.get(steps[0])! >= 0) steps.unshift(before.get(steps[0])!);
    for (const id of steps.slice(1)) take(id);
    return steps.at(-2)!;
  };
  w.player.flasks = 1;
  const above = go((id) => route[id].depth === 1);
  assert.equal(w.player.flasks, 2);
  const here = w.room.chamber!.id;
  take(above);
  take(here);
  assert.equal(w.player.flasks, 2);
  w.player.flasks = FLASK.count;
  go((id) => route[id].depth === 2);
  assert.equal(w.player.flasks, FLASK.count, 'never more than there is room for');
});

/** In front of the hall, with the king alone. */
function atTheHall(seed: number, before: Before = { met: ['king'] }): World {
  const room = buildVillage(seed, HALL);
  const [door] = room.chamber!.doors;
  return new World({ ...room, start: { x: door.x - door.dx * SQUARE * 2.8, y: door.y - door.dy * SQUARE * 2.8 } }, seed, undefined, before);
}

/** The oldest of the halls, as it was drawn. */
const throne = (seed: number): World => new World({ ...roomAlone(HALL), start: { x: SQUARE * 3.2, y: SQUARE * 11.5 } }, seed, undefined, { met: ['king'] });

test('the king takes his time once, then less, and nothing hurts him before', () => {
  for (const [before, rises] of [[{}, KING.rises], [{ met: ['king'] }, KING.risesAgain]] as const) {
    const w = atTheHall(1, before);
    run(w, rises - 0.1);
    assert.equal(w.boss!.open, false);
    run(w, 0.2);
    assert.equal(w.boss!.open, true);
    // And there is no way back.
    const [door] = w.room.chamber!.doors;
    run(w, 3, { ...still, move: { x: door.dx, y: door.dy }, run: true });
    assert.ok((w.player.x - door.x) * door.dx + (w.player.y - door.y) * door.dy < 0);
  }
});

test('each attack of the king hits somebody who stands there, and a dash at the right time avoids it', () => {
  for (const attack of ENEMY.king.attacks) {
    for (const dodges of [false, true]) {
      const w = throne(2);
      run(w, KING.risesAgain + 0.1);
      const e = w.boss!.enemy;
      const d = attack.from ? attack.from + 60 : attack.name === 'stomp' ? 80 : 105;
      const at = { x: w.boss!.hall.x + 720, y: w.boss!.hall.y + w.boss!.hall.h / 2 };
      Object.assign(w.player, { x: at.x - d, y: at.y, health: 100, mercy: 0 });
      Object.assign(e, { ...at, angle: Math.PI, act: 'attack', attack, part: 'windup', t: 0, landed: false, velocity: { x: 0, y: 0 } });
      w.happenings = [];
      const until = attack.windup + (d - 60) / (attack.charges ?? attack.shoots?.speed ?? Infinity);
      run(w, until - 0.05);
      if (dodges) w.press('dash');
      run(w, attack.next ? 0.18 : 0.4, { ...still, move: dodges ? { x: 0, y: 1 } : { x: 0, y: 0 } });
      const hurt = w.happenings.filter((h) => h.type === 'hurt').length;
      assert.equal(hurt, dodges ? 0 : 1, `${attack.name}${dodges ? ' dodged' : ''}`);
    }
  }
});

/** Fights the king like somebody who knows him: dodges what comes, hits when he is open, and keeps out of the fire. */
function knight(w: World, slips = 0): Controls {
  const p = w.player;
  const e = w.boss!.enemy;
  const d = distance(e, p);
  const at = angleTo(p, e);
  const a = e.attack;
  const coming = e.act === 'attack' && ((e.part === 'windup' && e.t > a.windup - 0.1) || (e.part === 'active' && a.name === 'charge' && d < 150));
  const missile = w.missiles.some((m) => distance(m, p) < 90 && !m.landed);
  const burns = (angle: number, far: number): boolean => w.fires.some((f) => {
    const [x, y] = [p.x + Math.cos(angle) * far, p.y + Math.sin(angle) * far];
    return x > f.x - 14 && x < f.x + f.w + 14 && y > f.y - 14 && y < f.y + f.h + 14;
  });
  const best = (wish: number, far: number): number => [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI].map((t) => wish + t).find((t) => !burns(t, far)) ?? wish;
  // Whoever slips doesn't react to every other blow at all.
  const slip = ((e.id * 7 + Math.floor(w.lastAttack * 10) + Math.round((w.time - e.t) * 10)) * 13) % 100 < slips;
  if (((coming && d < 260) || missile) && !slip) w.press('dash');
  const open = e.act === 'flinch' || (e.act === 'attack' && e.part === 'recovery') || (e.act === 'free' && e.rest > 0.25);
  if (!coming && open && d < e.radius + 58 && p.stamina > 34) w.press('slash');
  if (p.health < 50 && p.flasks && (open || d > 300)) w.press('heal');
  let wish = coming ? at + 1.25 : d > e.radius + 50 ? at : at + Math.PI / 2;
  if (e.act === 'attack' && e.part === 'windup' && !coming && d < 200) wish = at + Math.PI / 2;
  const way = best(wish, coming ? 120 : 45);
  return { move: { x: Math.cos(way), y: Math.sin(way) }, aim: e, run: open && d > 120 && p.stamina > 50, sneak: false };
}

test('the king can be beaten by someone who knows him, and not by clicking', () => {
  const fight = (seed: number, play: (w: World) => Controls): { won: boolean; time: number; second: boolean; left: number } => {
    const w = atTheHall(seed);
    let second = false;
    while (w.time < 300 && !w.won && w.player.act !== 'dead') {
      w.step(play(w));
      second ||= w.boss?.phase === 2;
      w.happenings = [];
    }
    return { won: w.won, time: w.time, second, left: w.player.health };
  };
  const good = Array.from({ length: 8 }, (_, i) => fight(i + 1, (w) => knight(w)));
  const clumsy = Array.from({ length: 8 }, (_, i) => fight(i + 1, (w) => knight(w, 45)));
  const clicks = Array.from({ length: 8 }, (_, i) => fight(i + 1, (w) => {
    if (Math.round(w.time / STEP) % 20 === 0) w.press('slash');
    if (w.player.health < 50) w.press('heal');
    const e = w.boss!.enemy;
    return { ...still, move: { x: e.x - w.player.x, y: e.y - w.player.y }, aim: e };
  }));
  const wins = good.filter((g) => g.won);
  const middle = (list: number[]): string => [...list].sort((a, b) => a - b)[list.length >> 1]?.toFixed(0) ?? '-';
  const told = (name: string, all: typeof good): string => `${name} ${all.filter((g) => g.won).length}/${all.length}, ${middle(all.map((g) => g.time))} s, second phase ${all.filter((g) => g.second).length}, left ${middle(all.map((g) => g.left))}`;
  console.log([told('knows him', good), told('clumsy', clumsy), told('clicks', clicks)].join(' | '));
  assert.ok(wins.length >= 6);
  assert.ok(clumsy.some((g) => g.won) && clumsy.some((g) => !g.won), 'mistakes count, but one is not the end');
  assert.equal(clicks.filter((c) => c.won).length, 0);
});

test('running into a pillar leaves him open, and after half of his health nothing stands there anymore', () => {
  const w = throne(3);
  w.safe = true;
  run(w, KING.risesAgain + 0.1);
  const king = w.boss!;
  const { wall } = king.pillars[0];
  const y = wall.y + 30;
  Object.assign(w.player, { x: wall.x - 200, y });
  Object.assign(king.enemy, { x: wall.x + 420, y, angle: Math.PI, act: 'attack', attack: ENEMY.king.attacks.find((a) => a.name === 'charge'), part: 'windup', t: 0 });
  run(w, 1.6);
  assert.equal(king.enemy.act, 'flinch');
  assert.equal(king.pillars[0].cracks, 1);
  king.enemy.health = 100;
  Object.assign(king.enemy, { act: 'free' });
  run(w, KING.turns + 3);
  assert.equal(king.phase, 2);
  assert.equal(king.pillars.length, 0);
  assert.ok(!w.walls.includes(wall));
  const burnt = (): number => w.fires.filter((f) => f.x >= king.hall.x && f.y >= king.hall.y).length;
  assert.ok(burnt() > 80);
  Object.assign(king.enemy, { x: -9000 });
  run(w, 150);
  const all = (king.hall.w / SQUARE) * (king.hall.h / SQUARE);
  assert.ok(burnt() <= all * (1 - KING.free) + 1 && burnt() > all * 0.6, `${burnt()} of ${all}`);
});

test('everybody looks over a fire basket or a barrel, but not over a wall, and both block the way', () => {
  for (const looks of ['basket', 'barrel', 'bricks', 'rock'] as const) {
    const w = plain({ walls: [{ x: 640, y: 350, w: 60, h: 60, looks }] });
    w.safe = true;
    const e = w.add('goblin', 800, 380, Math.PI);
    w.step(still);
    assert.equal(e.mood !== 'calm' || e.doubt > 0, looks === 'basket' || looks === 'barrel', looks);
    run(w, 1, { ...still, move: { x: 1, y: 0 } });
    assert.ok(w.player.x < 640);
  }
});
