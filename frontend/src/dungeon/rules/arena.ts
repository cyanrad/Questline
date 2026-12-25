import type { EnemyKind } from '../data/enemies.ts';
import { ITEMS, topOf, STARTING_GEAR, type ItemId, type Rarity } from '../data/items.ts';
import type { NodeId } from '../data/nodes.ts';
import { DEFLECT, EFFECTS, PLAYER, RECKONING, SLASH, SLOTS, STEP, VAULT } from '../tuning.ts';
import { needs, stumbles } from './abilities.ts';
import { heavy, isBehind, marked } from './combat.ts';
import type { Enemy } from './enemies.ts';
import { TAU, angleTo, distance, inSlice, rad, type Vec } from './geometry.ts';
import { makeKit, type Kit } from './kit.ts';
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
  const p = w.player;
  const near = [...w.enemies].sort((a, b) => distance(a, p) - distance(b, p));
  const uses = (action: Action): boolean => f.uses.includes(action) && (!(action in SLOTS) || w.kit.level >= SLOTS[action as keyof typeof SLOTS]);
  const stunned = near.find((e) => e.stunned > 0.25 && distance(e, p) < 150);
  const marks = near.find((e) => (marked(e, 'judged') || marked(e, 'threaded') || marked(e, 'pulled')) && distance(e, p) < 130);
  const target = w.grudge && w.enemies.includes(w.grudge) && w.has('grudge') ? w.grudge : (marks ?? stunned ?? near[0]);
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
  if (uses('special') && !busy && p.resolve >= needs(w) && w.kit.level >= SLOTS.special) {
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
  if (far < reach && uses('slash')) {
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

/** Everything else is plain, but as good as it gets. */
export function legend(item: ItemId | null, level = 20, nodes: NodeId[] = []): Kit {
  const worn = { ...STARTING_GEAR };
  if (item) worn[ITEMS[item].slot] = item;
  return makeKit(level, worn, Object.fromEntries(Object.values(worn).map((id) => [id, topOf(ITEMS[id])])) as Partial<Record<ItemId, Rarity>>, nodes);
}
