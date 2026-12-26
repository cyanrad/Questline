import type { EnemyKind } from '../data/enemies.ts';
import { ITEMS, STARTS, topOf, wearer, type ItemId, type Rarity } from '../data/items.ts';
import type { ClassId } from '../data/abilities.ts';
import type { NodeId } from '../data/nodes.ts';
import { HALL } from '../data/village.ts';
import { SQUARE, BLINK, DEATH, DEFLECT, EFFECTS, PRISM, RAY, PLAYER, RECKONING, SLASH, SLOTS, STEP, VAULT } from '../tuning.ts';
import { needs, stumbles } from './abilities.ts';
import { heavy, isBehind, marked } from './combat.ts';
import type { Enemy } from './enemies.ts';
import { TAU, angleTo, distance, inSlice, rad, type Vec } from './geometry.ts';
import { makeKit, type Kit } from './kit.ts';
import { buildVillage } from './map.ts';
import { shuts } from './tricks.ts';
import { canBlink, isFull, starsOf } from './wizard.ts';
import { World, type Action, type Controls } from './world.ts';

/**
 * Somebody who fights by themselves, for the tests. They measure whether one trick is enough to win, and whether the
 * legendary items are worth the same.
 */
export interface Fighter {
  /** What they use at all. */
  uses: Action[];
  /** Answers attacks with the sword where that works, instead of dodging. */
  deflects?: boolean;
  /** Goes for the back. */
  behind?: boolean;
  /** Does it again and again, whatever happens, and never dodges. */
  blindly?: boolean;
}

/** An empty room with some pillars' worth of space around. */
const ROOM = { width: 1500, height: 1100, walls: [], fires: [], beams: [], enemies: [], links: [], places: {} };

/** Everything that the village throws at somebody, one group after the other. */
export const GROUPS: EnemyKind[][] = [
  ['goblet', 'goblet', 'goblet', 'goblet'], ['goblin', 'goblet', 'goblet'], ['goblin', 'goblin'], ['ogre', 'goblet', 'goblet'],
  ['goblin', 'goblin', 'goblet', 'goblet', 'goblet'], ['ogre', 'goblin'], ['goblin', 'goblin', 'goblin'],
];

export interface Outcome { cleared: number; time: number; lost: number; dead: boolean }

/** Lets somebody fight all groups. What they lose is counted, but only `mortal` ones die of it. */
export function fight(kit: Kit, fighter: Fighter, seed: number, { mortal = true, groups = GROUPS, limit = 60 } = {}): Outcome {
  const w = new World({ ...ROOM, start: { x: 750, y: 550 } } as never, seed, kit);
  const p = w.player;
  let lost = 0;
  let cleared = 0;
  for (const group of groups) {
    const start = w.time;
    group.forEach((kind, i) => {
      const a = (i / group.length) * TAU * 0.4 + seed;
      const e = w.add(kind, Math.min(1400, Math.max(100, p.x + Math.cos(a) * 280)), Math.min(1000, Math.max(100, p.y + Math.sin(a) * 280)));
      e.angle = angleTo(e, p);
      e.group = cleared + 1;
    });
    while (w.enemies.length && w.time - start < limit) {
      w.step(think(w, fighter));
      for (const h of w.happenings) if (h.type === 'hurt') lost += h.damage;
      w.happenings = [];
      if (!mortal) p.health = Math.max(p.health, p.most * 0.5);
      if ((p.act as string) === 'dead') return { cleared, time: w.time, lost, dead: true };
    }
    if (w.enemies.length) return { cleared, time: w.time, lost, dead: false };
    cleared++;
  }
  return { cleared, time: w.time, lost, dead: false };
}

/** What will hit the player soon, and in how many seconds. */
function danger(w: World): { e: Enemy; left: number } | null {
  const p = w.player;
  let first: { e: Enemy; left: number } | null = null;
  for (const e of w.awake) {
    if (e.act !== 'attack' || e.part === 'recovery' || e.landed) continue;
    const { attack: a } = e;
    const left = e.part === 'windup' ? a.windup - e.t : 0;
    const far = distance(e, p);
    const hits = 'radius' in a.shape
      ? distance({ x: e.x + Math.cos(e.angle) * a.shape.ahead, y: e.y + Math.sin(e.angle) * a.shape.ahead }, p) < a.shape.radius + p.radius + 12
      : far < a.shape.reach + (a.leap ?? 0) + p.radius + 12 && inSlice(e, e.angle, -rad(a.shape.arc) / 2 - 0.2, rad(a.shape.arc) / 2 + 0.2, a.shape.reach + (a.leap ?? 0) + 12, p);
    if (hits && (!first || left < first.left)) first = { e, left };
  }
  return first;
}

export function think(w: World, f: Fighter): Controls {
  if (w.kit.class.id === 'wizard') return conjure(w, f);
  const p = w.player;
  const near = [...w.enemies].sort((a, b) => distance(a, p) - distance(b, p));
  const uses = (action: Action): boolean => f.uses.includes(action) && (!(action in SLOTS) || w.kit.level >= w.kit.class.levels[action as keyof typeof SLOTS]);
  const stunned = near.find((e) => e.stunned > 0.25 && distance(e, p) < 150);
  const marks = near.find((e) => (marked(e, 'judged') || marked(e, 'threaded') || marked(e, 'pulled')) && distance(e, p) < 130);
  const target = w.grudge && w.enemies.includes(w.grudge) && w.has('grudge') ? w.grudge : (marks ?? stunned ?? near.find((e) => distance(e, p) < 170 && !shuts(e, angleTo(e, p))) ?? near[0]);
  const controls: Controls = { move: { x: 0, y: 0 }, aim: target ?? { x: p.x + 1, y: p.y }, run: false, sneak: false };
  if (!target) return controls;
  const far = distance(target, p);
  const at = angleTo(p, target);
  const go = (angle: number): void => void (controls.move = { x: Math.cos(angle), y: Math.sin(angle) });

  if (f.blindly) {
    // Walks up to the next one and does the one thing.
    if (far > PLAYER.radius + target.radius + 18) go(at);
    // In the air there is nothing else to do but to come down on somebody.
    if (p.act === 'vault') w.press('slash');
    for (const action of f.uses) if (action !== 'slash' || Math.round(w.time / STEP) % 18 === 0) w.press(action);
    if (p.health < p.most * 0.45) w.press('heal');
    return controls;
  }

  const threat = danger(w);
  const react = 0.11;
  if (threat && threat.left < react) {
    const { e, left } = threat;
    const strong = !!e.attack.heavy;
    if (f.deflects && uses('defend') && p.act !== 'dash' && left < DEFLECT.window - 0.08 && (!strong || w.has('ledger')) && p.stamina > 5) {
      controls.aim = e;
      w.press('defend');
      return controls;
    }
    if (left < 0.09 && p.act !== 'guard' && p.act !== 'dash') {
      w.press('dash');
      go(f.behind ? angleTo(p, e) + 0.35 : angleTo(p, e) + (e.id % 2 ? 1.4 : -1.4));
      return controls;
    }
  }

  const busy = p.act !== 'free' && !(p.act === 'slash' && p.part === 'recovery');
  const close = (reach: number): Enemy[] => near.filter((e) => distance(e, p) < reach + e.radius);
  if (uses('special') && !busy && p.resolve >= needs(w) && w.kit.level >= w.kit.class.levels.special) {
    const all = close(RECKONING.reach - 15);
    if (all.length >= Math.min(3, near.length) || all.some((e) => e.stunned > RECKONING.windup || (heavy(e) && e.health > 30))) w.press('special');
  }
  const { out } = w.hook;
  if (uses('ranged')) {
    if (out?.state === 'sticks' && out.enemy && stumbles(out.enemy) && (!threat || threat.left > 0.3)) w.press('ranged');
    else if (!busy && !out && w.hook.charges > 0) {
      const prey = near.find((e) => distance(e, p) < w.kit.hook.reach - 15 && (distance(e, p) > 70 || heavy(e)) && e.stunned <= 0);
      if (prey) {
        controls.aim = prey;
        w.press('ranged');
        return controls;
      }
    }
  }
  if (p.act === 'vault') {
    if (near.some((e) => distance(e, p.vault!.to) < VAULT.plunge + e.radius)) w.press('slash');
    return controls;
  }
  if (uses('move') && !busy && p.stamina > VAULT.stamina && (p.rest <= 0 || w.on('second wind'))) {
    const where = near.map((e): Vec => (f.behind ? { x: e.x + Math.cos(at) * (e.radius + 22), y: e.y + Math.sin(at) * (e.radius + 22) } : e)).filter((to) => distance(to, p) < VAULT.reach);
    const hits = (to: Vec): number => near.filter((e) => distance(e, to) < VAULT.plunge + e.radius).length;
    const best = where.sort((a, b) => hits(b) - hits(a))[0];
    if (best && (hits(best) > 1 || (stunned && f.behind) || w.on('second wind') || near.length === 1)) {
      controls.aim = best;
      w.press('move');
      return controls;
    }
  }
  if (p.health < p.most * 0.4 && p.flasks && !threat && far > 150) w.press('heal');

  // Behind somebody who can't turn, or around the one who swings.
  const next = w.kit.combo[p.act === 'slash' ? Math.min(w.kit.combo.length - 1, p.combo + 1) : 0];
  const reach = next.reach + target.radius - 10;
  const s = p.slash;
  if (p.act === 'slash' && s.finisher && p.part === 'windup' && w.has('drop')) {
    controls.hold = p.t < EFFECTS.drop.glint && (!threat || threat.left > 0.25 || w.has('committed'));
    return controls;
  }
  const beats = w.has('beat') && p.act === 'slash' && p.part === 'recovery' && p.combo < w.kit.combo.length - 1;
  if (far < reach + 10 && shuts(target, angleTo(target, p)) && !next.finisher && !w.has('drop')) {
    // Around the door, or until it opens.
    go(at + 1.45);
  } else if (far < reach && uses('slash')) {
    const breath = p.stamina > (p.act === 'slash' ? 8 : 30) || target.stunned > 0.3 || marked(target, 'judged');
    // There has to be time to get out of it again, and a hit that throws the attacker off is an answer too.
    const safe = !threat || threat.left > next.windup + next.active + 0.08 || (threat.e === target && !heavy(target) && threat.e.attack.windup < 0.4 && threat.left > next.windup + 0.05);
    if (breath && safe && (!beats || p.t >= s.recovery * SLASH.chain - STEP)) w.press('slash');
    if (f.behind && !isBehind(w, target)) go(at + 1.5);
    else if (threat) go(at + 1.6);
  } else {
    go(f.behind && far < 110 ? at + 0.7 : at);
    controls.run = far > 160 && p.stamina > 55;
  }
  // Out of breath, or in the middle of a pack: some distance.
  if (p.stamina < 22 && target.stunned <= 0 && far < 130 && !threat) go(at + Math.PI * 0.8);
  return controls;
}

/** The same for a wizard, who keeps away from everybody. */
function conjure(w: World, f: Fighter): Controls {
  const p = w.player;
  const near = [...w.enemies].sort((a, b) => distance(a, p) - distance(b, p));
  const uses = (action: Action): boolean => f.uses.includes(action) && (!(action in SLOTS) || w.kit.level >= w.kit.class.levels[action as keyof typeof SLOTS]);
  const target = near[0];
  const controls: Controls = { move: { x: 0, y: 0 }, aim: target ?? { x: p.x + 1, y: p.y }, run: false, sneak: false, hold: false };
  if (!target) return controls;
  const far = distance(target, p);
  const at = angleTo(p, target);
  const go = (angle: number): void => void (controls.move = { x: Math.cos(angle), y: Math.sin(angle) });

  if (f.blindly) {
    if (far > (f.uses.includes('slash') ? 300 : 40)) go(at);
    for (const action of f.uses) if (action !== 'slash') w.press(action);
    controls.hold = f.uses.includes('slash') && !isFull(w);
    if (p.health < p.most * 0.45 && p.act === 'free') w.press('heal');
    return controls;
  }

  const threat = danger(w);
  if (threat && threat.left < 0.11) {
    const { e, left } = threat;
    if (f.deflects && uses('defend') && p.act !== 'dash' && left < DEFLECT.window - 0.08 && !e.attack.heavy && p.stamina > 5) {
      controls.aim = e;
      w.press('defend');
      return controls;
    }
    if (left < 0.09 && p.act !== 'guard' && p.act !== 'dash') {
      w.press('dash');
      go(angleTo(p, e) + (e.id % 2 ? 1.9 : -1.9));
      return controls;
    }
  }

  // Away from the edges of the room, and from everybody close.
  const away = { x: 0, y: 0 };
  for (const e of near) if (distance(e, p) < 210) [away.x, away.y] = [away.x + (p.x - e.x) / distance(e, p) ** 2, away.y + (p.y - e.y) / distance(e, p) ** 2];
  const middle = { x: w.room.width / 2, y: w.room.height / 2 };
  const pull = Math.max(0, distance(p, middle) - 260) / 26000;
  const out = { x: away.x + (middle.x - p.x) * pull, y: away.y + (middle.y - p.y) * pull };

  const busy = p.act !== 'free' && p.act !== 'cast';
  if (uses('move') && !busy && canBlink(w) && p.stamina > BLINK.stamina && near.filter((e) => distance(e, p) < 105).length >= Math.min(2, near.length)) {
    const angle = Math.atan2(out.y, out.x);
    controls.aim = { x: p.x + Math.cos(angle) * BLINK.reach, y: p.y + Math.sin(angle) * BLINK.reach };
    controls.hold = p.act === 'cast';
    w.press('move');
    return controls;
  }
  if (uses('special') && !busy && p.resolve >= needs(w) && (!threat || threat.left > DEATH.windup)) {
    const prey = near.find((e) => heavy(e) && e.health > 30) ?? near.find((e) => e.health > 15);
    if (prey && far > 120) {
      controls.aim = prey;
      w.press('special');
      return controls;
    }
  }
  if (p.act === 'doom') controls.aim = near.find((e) => heavy(e)) ?? target;
  const [prism] = w.arcane.prisms;
  if (uses('ranged') && !busy && !prism && w.hook.charges > 0 && near.length > 1 && far < PRISM.reach) {
    controls.aim = { x: p.x + Math.cos(at) * (far - 45), y: p.y + Math.sin(at) * (far - 45) };
    w.press('ranged');
    return controls;
  }
  if (p.health < p.most * 0.4 && p.flasks && !threat && far > 190) w.press('heal');
  if (prism && near.filter((e) => distance(e, prism) < PRISM.leaps).length > 1 && distance(prism, p) < RAY.reach) controls.aim = prism;

  if (uses('slash') && p.act !== 'doom') {
    // Enough for whoever it is, or whatever there is time for.
    const [low] = w.kit.damage;
    const enough = Array.from({ length: starsOf(w) - 1 }, (_, i) => i + 1).find((n) => (low + w.kit.more) * RAY.times[n - 1] >= target.health);
    const stars = controls.aim === prism ? starsOf(w) : (enough ?? starsOf(w));
    const hurry = threat && threat.left < 0.2 && p.light >= 1;
    controls.hold = p.act === 'cast' ? p.light < stars - 1e-6 && !hurry : p.stamina > 34 && far < RAY.reach + 60 && (!threat || threat.left > 0.35);
  }
  const stands = w.has('keystone') && p.act === 'cast' && far > 130 && !threat;
  if ((out.x || out.y) && !stands) go(Math.atan2(out.y, out.x));
  if (far > RAY.reach - 60) go(at);
  controls.run = p.act === 'free' && far < 150 && p.stamina > 45;
  return controls;
}

/** Everything else is plain, but as good as it gets. */
export function legend(item: ItemId | null, level = 20, nodes: NodeId[] = [], id: ClassId = item ? wearer(item) : 'warrior'): Kit {
  const worn = { ...STARTS[id] };
  if (item) worn[ITEMS[item].slot] = item;
  return makeKit(level, worn, Object.fromEntries(Object.values(worn).map((id) => [id, topOf(ITEMS[id])])) as Partial<Record<ItemId, Rarity>>, nodes, id);
}

export const ALL: Action[] = ['slash', 'defend', 'move', 'ranged', 'special'];
export const each = <T>(count: number, make: (seed: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i + 1));
export const middle = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/** As many groups as there are in the whole village. */
export const VILLAGE = [...GROUPS, ...GROUPS];
/** What somebody may have at some level in this world. */
export const EARLY = makeKit(0);
export const LATE = makeKit(14, undefined, { common: 2, chainmail: 2, steel: 2 });
export const MAGIC = makeKit(0, undefined, {}, [], 'wizard');
export const MAGIC_LATE = makeKit(14, undefined, { wand: 2, robe: 2, band: 2 }, [], 'wizard');

/** Fights the king, and tells whether he fell. */
export function dethrone(kit: Kit, fighter: Fighter, seed: number): boolean {
  const room = buildVillage(seed, HALL);
  const [door] = room.chamber!.doors;
  const w = new World({ ...room, start: { x: door.x - door.dx * SQUARE * 2.8, y: door.y - door.dy * SQUARE * 2.8 } }, seed, kit, { met: ['king'] });
  while (w.time < 150 && !w.won && w.player.act !== 'dead') {
    w.step(think(w, fighter));
    w.happenings = [];
  }
  return w.won;
}
