import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { ABILITIES, CLASSES, CLASS_IDS } from '../../data/abilities.ts';
import { ENEMY } from '../../data/enemies.ts';
import { ITEMS, STARTS } from '../../data/items.ts';
import { KINDS, formOf, type Content, type Effect, type MadeKind, type RuleData } from '../../data/made/schema.ts';
import { LINES, NODES, nodesOf } from '../../data/nodes.ts';
import { PRACTICE } from '../../data/rooms.ts';
import { PLANS, VILLAGE } from '../../data/village.ts';
import { ADDED, WORLDS } from '../../data/worlds.ts';
import { STAMINA, STEP } from '../../tuning.ts';
import { distance } from '../geometry.ts';
import { beltOf, brew, lacks, kitOf, newHero, settle, turnInto } from '../hero.ts';
import { makeKit } from '../kit.ts';
import { lesson } from '../lesson.ts';
import { build } from '../map.ts';
import { reap } from '../reap.ts';
import { routeFor } from '../route.ts';
import { World, type Controls } from '../world.ts';
import { check, shapeOf } from './check.ts';
import { compile } from './engine.ts';
import { factsOf, roomOf } from './facts.ts';
import { clear, install, type Piece } from './install.ts';
import { faultOf } from './svg.ts';

const FROM = new URL('../../../../../core/ideas/', import.meta.url);
/** The examples that the robot learns from. In them, each is called by its place in here. */
const NAMES = ['resource', 'consumable', 'enemy', 'boss', 'chamber', 'chamber-start', 'chamber-hall', 'item', 'node', 'class', 'world'];
const EXAMPLES = NAMES.map((name, i) => ({ id: i + 1, kind: name.split('-')[0] as MadeKind, content: JSON.parse(readFileSync(new URL(`skills/examples/${name}.json`, FROM), 'utf8')) }) as Piece);
const example = <K extends MadeKind>(kind: K): Content[K] => structuredClone(EXAMPLES.find((p) => p.kind === kind)!.content) as Content[K];
const complaints = <K extends MadeKind>(kind: K, change: (c: Content[K]) => void): string => {
  const content = example(kind);
  change(content);
  return check({ id: 99, kind, content: { ...content, name: `Another ${kind}` } }, EXAMPLES.filter((p) => p.kind !== kind || kind === 'chamber')).join('\n');
};

const still: Controls = { move: { x: 0, y: 0 }, aim: { x: 9999, y: 400 }, run: false, sneak: false };
const room = (who: Parameters<typeof makeKit>[4] = 'warrior', nodes: never[] = []): World => new World({ ...PRACTICE, walls: [], enemies: [], start: { x: 500, y: 400 } }, 1, makeKit(20, undefined, {}, nodes, who));
const run = (w: World, seconds: number, c = still): void => { for (let i = 0; i < seconds / STEP; i++) w.step(c); };

before(() => void assert.deepEqual(install(EXAMPLES), []));
after(clear);

test('the robot reads about the game as it is', () => {
  clear();
  const file = (name: string): string => readFileSync(new URL(`skills/${name}`, FROM), 'utf8').replaceAll('\r', '');
  for (const kind of Object.keys(KINDS) as MadeKind[]) {
    assert.equal(file(`forms/${kind}.txt`), formOf(kind), 'run: npm run forms');
    if (factsOf(kind)) assert.equal(file(`facts/${kind}.txt`), factsOf(kind), 'run: npm run forms');
  }
  assert.deepEqual(JSON.parse(file('facts/rooms.json')), JSON.parse(JSON.stringify(VILLAGE.map((_, id) => roomOf(id)))), 'run: npm run forms');
  install(EXAMPLES);
});

test('every example is good enough for the game', () => {
  for (const [i, piece] of EXAMPLES.entries()) assert.deepEqual(check(piece, EXAMPLES.slice(0, i), EXAMPLES), [], NAMES[i]);
});

test('taking everything out again leaves the game as it was', () => {
  const now = (): string => JSON.stringify([ITEMS, NODES, LINES, CLASSES, CLASS_IDS, STARTS, ABILITIES, ENEMY, PLANS, WORLDS, ADDED]);
  clear();
  const plain = now();
  assert.ok(!plain.includes('made-'));
  install(EXAMPLES);
  const full = now();
  assert.notEqual(full, plain);
  install(EXAMPLES);
  assert.equal(now(), full, 'twice is the same as once');
  clear();
  assert.equal(now(), plain);
  install(EXAMPLES);
});

test('whatever lacks something stays out, and the rest is there', () => {
  assert.deepEqual(install(EXAMPLES.filter((p) => p.kind !== 'resource')).map((p) => p.kind), ['consumable']);
  assert.deepEqual(install(EXAMPLES.filter((p) => p.kind !== 'boss')).map((p) => p.kind), ['world']);
  install(EXAMPLES);
});

test('the lessons of a made class show something for each ability and node', () => {
  const id = 'made-10';
  for (const what of [...Object.values(CLASSES[id].abilities), ...nodesOf(id)]) {
    const demo = lesson(what, id);
    demo.advance(demo.duration);
    const seen = new Set(demo.events.map((e) => e.event.type));
    assert.ok(demo.damage.length || demo.w.fires.length || ['deflect', 'found', 'used', 'burst', 'sweep', 'dodge'].some((t) => seen.has(t as never)) || demo.w.decoy, `${what}: ${[...seen].join()}`);
  }
  const demo = lesson('made-9', 'warrior');
  demo.advance(demo.duration);
});

test('a made class fights, defends, moves and spends like everybody else', () => {
  const w = room('made-10');
  const p = w.player;
  const e = w.add('ogre', 575, 400, Math.PI);
  Object.assign(e, { rest: 9, mood: 'hunting', noticed: true });
  w.press('slash');
  run(w, 0.4);
  assert.ok(e.health < ENEMY.ogre.health);
  assert.ok(p.stamina < 100);

  // Whoever is hit in time stops it, and it costs nothing.
  Object.assign(e, { act: 'attack', attack: ENEMY.ogre.attacks[1], t: 0.4, part: 'windup', turn: true, x: 540, landed: false });
  Object.assign(p, { stamina: 60, health: p.most });
  run(w, 0.02);
  w.press('defend');
  run(w, 0.14);
  assert.equal(p.health, p.most);
  assert.ok(p.stamina >= 60);

  run(w, 0.6);
  w.press('special');
  assert.equal(p.act, 'free', 'not without Resolve');
  run(w, 0.3);
  p.resolve = 100;
  w.press('special');
  const had = e.health;
  run(w, 1);
  assert.ok(e.health < had && p.resolve < 40);

  const x = p.x;
  w.press('move');
  run(w, 0.5);
  assert.ok(p.x > x + 90, 'it gets somewhere');
  assert.ok(p.rest > 3);
  assert.equal(p.health, p.most, 'and its own fire does nothing to it');
});

test('rules listen to their moment, their conditions, and how often they may', () => {
  const E = (what: Effect['what'], o: Partial<Effect> = {}): Effect => ({ what, after: 0, times: 0, count: 0, seconds: 0, reach: 0, wide: 0, name: '', ...o });
  const rule = (o: Partial<RuleData>): RuleData => ({ when: 'hit', if: [], do: [], every: 1, rest: 0, ...o });
  const w = room();
  w.player.stamina = 0;
  const every = compile('made-50', [rule({ when: 'drank', do: [E('stamina', { count: 10 })], every: 3 })]);
  for (let i = 0; i < 7; i++) every.drank!(w);
  assert.equal(w.player.stamina, 20);
  const rests = compile('made-51', [rule({ when: 'drank', do: [E('stamina', { count: 10 })], rest: 5 })]);
  rests.drank!(w);
  rests.drank!(w);
  assert.equal(w.player.stamina, 30);
  const asks = compile('made-52', [rule({ when: 'dash', do: [E('flag', { name: 'on', seconds: 1 })] }), rule({ when: 'drank', if: [{ what: 'flag', amount: 0, name: 'on' }], do: [E('stamina', { count: 5 })] })]);
  asks.drank!(w);
  assert.equal(w.player.stamina, 30);
  asks.dashes!(w);
  asks.drank!(w);
  assert.equal(w.player.stamina, 35);
});

test('a world of its own can be walked through from the first room to its boss, whatever the seed', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const { route } = build('made-11', seed).chamber!;
    assert.equal(route.length, 10);
    assert.equal(new Set(route.map((r) => `${r.x},${r.y}`)).size, route.length);
    const seen = new Set([0]);
    for (const id of seen) for (const to of route[id].next) {
      assert.equal(distance(route[id], route[to]), 1);
      assert.ok(route[to].next.includes(id));
      seen.add(to);
    }
    assert.equal(seen.size, route.length);
    const end = route.at(-1)!;
    assert.equal(end.boss, 'made-4');
    assert.equal(end.next.length, 1);
    const doors = build('made-11', seed, end.id).chamber!.doors;
    assert.deepEqual(doors.map((d) => d.to), end.next, 'a hall turns its only door to where the way comes from');
  }
});

test('made rooms, enemies, bosses and resources turn up in the village', () => {
  const seen = { room: 0, toad: 0, abbot: 0, moss: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const route = routeFor(seed);
    if (route.some((s) => s.plan === 'made-5')) seen.room++;
    if (route.some((s) => Object.values(s.others ?? {}).includes('made-3'))) seen.toad++;
    if (route.some((s) => s.boss === 'made-4')) seen.abbot++;
    seen.moss += route.reduce((sum, s) => sum + (s.finds?.length ?? 0), 0);
  }
  assert.equal(seen.room, 60);
  assert.ok(seen.toad > 40, String(seen.toad));
  assert.ok(seen.abbot > 15 && seen.abbot < 45, String(seen.abbot));
  assert.equal(seen.moss, 60 * 3);
});

test('what is found can be brewed, taken along and used up', () => {
  const hero = newHero('somebody');
  const w = new World({ ...PRACTICE, walls: [], enemies: [], start: { x: 500, y: 400 }, finds: [{ x: 500, y: 400, what: 'made-1' }] }, 1, kitOf(hero));
  run(w, 0.1);
  reap(w, hero, 'run');
  assert.equal(hero.goods['made-1'], 1);
  assert.equal(brew(hero, 'made-2'), false);
  hero.goods['made-1'] = 5;
  assert.ok(brew(hero, 'made-2') && brew(hero, 'made-2') && !brew(hero, 'made-2'));
  assert.deepEqual(beltOf(hero), { what: 'made-2', left: 2 });
  const next = new World({ ...PRACTICE, walls: [], enemies: [], start: { x: 500, y: 400 } }, 1, kitOf(hero), { belt: beltOf(hero) });
  next.press('use');
  run(next, 1);
  assert.ok(next.decoy);
  reap(next, hero, 'another');
  assert.equal(hero.goods['made-2'], 1);
  assert.equal(next.belt!.left, 1);
});

test('a hero goes on without what was taken out again', () => {
  const hero = newHero('somebody');
  hero.items['made-8'] = 1;
  hero.worn.sword = 'made-8';
  hero.belt = 'made-2';
  turnInto(hero, 'made-10');
  hero.nodes = ['made-10-node-long-reach'];
  kitOf(hero);
  assert.deepEqual(lacks(hero), []);
  clear();
  assert.ok(lacks(hero).length);
  assert.ok(settle(hero));
  kitOf(hero);
  assert.equal(hero.class, 'warrior');
  assert.equal(hero.worn.sword, STARTS.warrior.sword);
  assert.equal(hero.belt, null);
  install(EXAMPLES);
});

test('what is too strong, does nothing, or happens by itself is refused', () => {
  const cases: [string, RegExp][] = [
    [complaints('node', (c) => { c.rules = [{ when: 'hit', if: [], do: [c.rules[0].do[0]], every: 1, rest: 0 }]; }), /without anybody doing anything/],
    [complaints('node', (c) => { c.at = [6.9, 0.2]; }), /apart, but need/],
    [complaints('node', (c) => { c.beside = ['lens']; }), /no node of the Warrior/],
    [complaints('node', (c) => { c.text += ' \u2014 always'; }), /long dash/],
    [complaints('node', (c) => { c.text = 'A finisher bursts for 1.5x around them.'; }), /"1\.5x" reads like a formula/],
    [complaints('item', (c) => { c.tiers[0].damage = [9, 20]; }), /what exists goes from/],
    [complaints('item', (c) => { c.tiers[2].trait = c.tiers[1].trait; }), /only raise numbers/],
    [complaints('item', (c) => { c.tiers[3].trait = { name: '', text: '', rules: [] }; }), /add something to do/],
    [complaints('item', (c) => { c.deed.if = []; }), /just happens/],
    [complaints('enemy', (c) => { c.attacks[0].windup = 0.3; }), /see it coming/],
    [complaints('enemy', (c) => { c.attacks[1].reach = 14; c.attacks[1].leap = 0; }), /doesn't even hit/],
    [complaints('boss', (c) => { c.near[1] = c.near[0]; c.afar[1] = c.afar[0]; }), /second half/],
    [complaints('chamber', (c) => { c.rows[8] = 'W.....a...MMM...b.....#'; }), /doors/],
    [complaints('class', (c) => { c.special.do[0].times = 0.5; }), /full bar of Resolve/],
    [complaints('class', (c) => { c.lines = c.lines.filter(([, b]) => b !== 'lamp out'); }), /nobody can ever get to/],
    [complaints('world', (c) => { c.boss = 'ogre'; }), /no boss ogre/],
    [complaints('world', (c) => { c.island += '<image href="x"/>'; }), /not allowed/],
    [complaints('consumable', (c) => { c.needs[0].what = 'made-77'; }), /no made-77/],
  ];
  for (const [i, [said, wanted]] of cases.entries()) assert.match(said, wanted, `case ${i}`);
});

test('what was made before armor had stamina still works', () => {
  for (const kind of ['class', 'item'] as const) {
    const old = JSON.parse(JSON.stringify(EXAMPLES.find((e) => e.kind === kind)!.content, (k, v) => (k === 'stamina' && v === 0 ? undefined : v)));
    assert.deepEqual(shapeOf(kind, old), []);
  }
  assert.equal(makeKit(0).stamina, STAMINA.most);
  assert.ok(makeKit(0, { ...STARTS.warrior, armor: 'plate' }).stamina < STAMINA.most && makeKit(0, { ...STARTS.warrior, armor: 'leathers' }).stamina > STAMINA.most);
});

test('drawings can hold nothing but shapes', () => {
  assert.equal(faultOf('<g fill="#fff"><path d="M0 0H3"/></g>'), null);
  for (const bad of ['<script>alert(1)</script>', '<path onclick="x" d="M0 0"/>', '<path fill="url(http://a.b/c)"/>', '<g>', '<style>*{}</style>', '<path d="M0 0"', 'text', '<rect fill="url(#a);x:y"/>']) assert.ok(faultOf(bad), bad);
});
