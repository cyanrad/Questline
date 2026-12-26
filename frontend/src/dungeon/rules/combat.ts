import { ENEMY, isBoss } from '../data/enemies.ts';
import { HEAVY, HIT_STOP, NOISE, RESOLVE, SLASH, STUN } from '../tuning.ts';
import { hitEnemy, notice, type Enemy } from './enemies.ts';
import { angleTo, clear, distance, rad, turnTo, type Vec } from './geometry.ts';
import { posing, stops } from './tricks.ts';
import type { World } from './world.ts';

export type Source = 'slash' | 'dash' | 'plunge' | 'reckoning' | 'hook' | 'fire' | 'other' | 'ray' | 'rift' | 'doom' | 'ability';

/** One blow against one enemy. Traits can change it before it lands. */
export interface Hit {
  enemy: Enemy;
  source: Source;
  finisher: boolean;
  /** Rolls the highest damage. */
  best: boolean;
  behind: boolean;
  /** What the back multiplies. */
  back: number;
  times: number;
  /** Comes on top of everything else. */
  extra: number;
  /** Does exactly this much, whatever is worn. */
  exactly: number;
  push: number;
  /** Seconds that it stuns for. */
  stuns: number;
  /** Nobody hears it. */
  quiet: boolean;
  readonly angle: number;
  readonly stunned: boolean;
  readonly unaware: boolean;
  /** Worked out in the end. */
  damage: number;
}

export const heavy = (e: Enemy): boolean => ENEMY[e.kind].light < HEAVY;
/** A boss who isn't fighting yet, or is busy with something else, and whoever is under the ground. Nothing touches them. */
export const closed = (w: World, e: Enemy): boolean => e.under || (isBoss(e.kind) && !w.boss?.open);
export const marked = (e: Enemy, what: string): boolean => (e.marks[what] ?? 0) > 0;
/** Everybody that something around a point reaches, without going through walls. */
export const around = (w: World, at: Vec, reach: number): Enemy[] =>
  w.awake.filter((e) => w.enemies.includes(e) && !e.under && distance(e, at) < reach + e.radius && clear(at, e, w.tall));

export function stun(w: World, e: Enemy, seconds = heavy(e) ? STUN.heavy : STUN.light): void {
  if (!w.enemies.includes(e) || closed(w, e)) return;
  if (posing(e)) notice(w, e);
  const left = Math.max(seconds, e.stunned);
  Object.assign(e, { act: 'flinch', flinch: left, stunned: left, t: 0, turn: false, rest: Math.max(e.rest, left) });
  e.velocity = { x: 0, y: 0 };
}

/** Good fighting fills the bar, and the same deed over and over fills it slower. */
export function resolve(w: World, deed: 'deflect' | 'dodge' | 'stunned' | 'finisher' | 'behind'): void {
  if (w.kit.level < w.kit.class.levels.special) return;
  gather(w, RESOLVE[deed] * (w.on(`did ${deed}`) ? 0.5 : 1));
  w.start(`did ${deed}`, RESOLVE.again);
}
export const gather = (w: World, amount: number): void => {
  w.player.resolve = Math.min(RESOLVE.most, Math.max(0, w.player.resolve + amount));
};

/** Whether the player stands behind somebody. */
export const isBehind = (w: World, e: Enemy): boolean => Math.abs(turnTo(e.angle, angleTo(e, w.player))) > Math.PI - rad(SLASH.back) / 2;

/** Hits somebody with what the player holds. Tells whether they died. */
export function strike(w: World, e: Enemy, how: { source: Source; finisher?: boolean; push: number } & Partial<Hit>): boolean {
  const p = w.player;
  const [low, high] = w.kit.damage;
  if (closed(w, e)) return false;
  const hit: Hit = {
    enemy: e, best: false, behind: isBehind(w, e), back: SLASH.behind, times: 1, extra: 0, exactly: 0, stuns: 0, quiet: false,
    finisher: false, angle: angleTo(p, e), stunned: e.stunned > 0, unaware: !e.noticed, damage: 0, ...how,
  };
  w.each('deals', hit);
  if (stops(w, e, hit)) return false;
  const roll = hit.finisher || hit.best ? high : low + Math.floor(w.random() * (high - low + 1));
  const full = (roll + w.kit.more) * (hit.finisher ? SLASH.finisher : 1) * hit.times * (hit.behind ? hit.back : 1);
  hit.damage = hit.exactly || Math.max(1, Math.round(full + hit.extra));
  if (!hit.quiet) p.noise = Math.max(p.noise, NOISE.hit);
  const dead = hitEnemy(w, e, hit);
  if (hit.stuns && !dead) stun(w, e, hit.stuns);
  if (hit.finisher) resolve(w, 'finisher');
  if (hit.behind) resolve(w, 'behind');
  // Only what is done from close by brings the hook back.
  if (hit.source !== 'hook' && w.hook.charges < w.kit.hook.charges && ++w.hook.hits >= w.hook.needs) recharge(w);
  w.each('hits', hit);
  w.stop(dead && heavy(e) ? HIT_STOP.heavyKill : hit.finisher ? HIT_STOP.finisher : HIT_STOP.slash);
  return dead;
}

export function recharge(w: World): void {
  w.hook.charges = Math.min(w.kit.hook.charges, w.hook.charges + 1);
  w.hook.hits = 0;
  w.hook.needs = w.kit.hook.hits;
}

export function heal(w: World, amount: number, most = w.player.most): void {
  const p = w.player;
  if (p.act !== 'dead' && p.health < most) p.health = Math.min(most, p.health + amount);
}
