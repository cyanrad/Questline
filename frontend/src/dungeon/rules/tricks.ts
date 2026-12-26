import { ENEMY, isBoss, type EnemyKind } from '../data/enemies.ts';
import { BLAST, FLAME, HIT_STOP, NOISE, STEP, WARD, type Attack } from '../tuning.ts';
import { marked, type Hit, type Source } from './combat.ts';
import { hitEnemy, notice, type Blow, type Enemy } from './enemies.ts';
import { angleTo, clear, distance, rad, turnTo, type Vec } from './geometry.ts';
import { hurtPlayer } from './player.ts';
import type { World } from './world.ts';

// What only some of the enemies can do. All of it follows from their numbers, so that it could be anybody.

/** Something that is about to blow up, and how long that took from the start. */
export interface Keg extends Vec { left: number; whole: number }

const first = new WeakMap<Attack[], Attack[]>();
/** The attacks that somebody begins with, without those that only follow another one. */
export function openers(kind: EnemyKind): Attack[] {
  const { attacks } = ENEMY[kind];
  let all = first.get(attacks);
  if (!all) first.set(attacks, (all = attacks.filter((a) => !a.hugged && !attacks.some((b) => b.next === a.name))));
  return all;
}

/** Whether somebody still looks like a crate. */
export const posing = (e: Enemy): boolean => !!ENEMY[e.kind].poses && e.mood === 'calm' && distance(e, e.home) < 12;

/** Whether nothing gets past what somebody holds in front of them. Not while they are open anyway. */
export const guarded = (e: Enemy): boolean =>
  !!ENEMY[e.kind].shield && !marked(e, 'aside') && e.act !== 'flinch' && !(e.act === 'attack' && e.part !== 'windup');

/** What a shield is good against. The rest comes from above, from behind, or doesn't care. */
const STOPPED: Source[] = ['slash', 'ray', 'dash'];

/** Whether what comes from there meets the shield. */
export const shuts = (e: Enemy, from: number): boolean => guarded(e) && Math.abs(turnTo(e.angle, from)) <= rad(ENEMY[e.kind].shield!.arc) / 2;

/** Whether a blow does nothing, because of a blessing or a shield. A finisher knocks the shield aside. */
export function stops(w: World, e: Enemy, blow: Blow | Hit): boolean {
  const source = 'source' in blow ? blow.source : null;
  if (marked(e, 'warded') && source !== 'doom') {
    e.marks.warded = 0;
    w.tell({ type: 'ward', x: e.x, y: e.y, radius: e.radius, gone: true });
    notice(w, e);
    return true;
  }
  const { shield } = ENEMY[e.kind];
  if (!shield || !source || !STOPPED.includes(source)) return false;
  // From where the blow comes, and not from where the player stands: a ray can come out of a prism.
  const from = blow.angle + Math.PI;
  if (!shuts(e, from)) return false;
  const edge = { x: e.x + Math.cos(from) * e.radius, y: e.y + Math.sin(from) * e.radius };
  w.tell({ type: 'block', ...edge, angle: from, broken: blow.finisher });
  if (blow.finisher) {
    e.marks.aside = shield.aside;
    return false;
  }
  w.player.noise = Math.max(w.player.noise, NOISE.hit);
  w.stop(HIT_STOP.slash);
  // The sword bounces off, so the next slash is a first one again. Otherwise it would be enough to go on and on.
  if (source === 'slash') w.player.combo = w.kit.combo.length + 1;
  notice(w, e);
  // Whoever hammers at a door is about to get it in the face.
  e.rest = 0;
  return true;
}

const wards = (kind: EnemyKind): boolean => ENEMY[kind].attacks.some((a) => a.wards);

/** Which attack fits right now, for those who don't only care about the distance. */
export function choose(w: World, e: Enemy): Attack | null {
  const all = openers(e.kind);
  const chant = all.find((a) => a.wards);
  if (!chant) return null;
  const needs = !marked(e, 'chanted') && w.awake.some((o) => o !== e && !isBoss(o.kind) && !wards(o.kind) && o.mood === 'hunting' && !marked(o, 'warded') && distance(o, e) < chant.wards!);
  return needs ? chant : all.find((a) => !a.wards) ?? null;
}

/** Everybody around is safe from the next blow. */
export function bless(w: World, e: Enemy, reach: number): void {
  e.marks.chanted = WARD.again;
  for (const o of w.awake) {
    if (o === e || isBoss(o.kind) || wards(o.kind) || !w.enemies.includes(o) || distance(o, e) > reach) continue;
    o.marks.warded = WARD.lasts;
    w.tell({ type: 'ward', x: o.x, y: o.y, radius: o.radius, gone: false });
  }
}

/** What is left when somebody is gone: their keg, and no blessing if nobody speaks it anymore. */
export function leave(w: World, e: Enemy): void {
  const { leaves } = ENEMY[e.kind];
  if (leaves && !e.marks.burst) {
    const left = e.act === 'attack' && e.part === 'windup' ? Math.max(0.3, e.attack.windup - e.t) : leaves;
    w.kegs.push({ x: e.x, y: e.y, left, whole: Math.max(left, leaves) });
  }
  if (wards(e.kind) && !w.enemies.some((o) => wards(o.kind))) for (const o of w.enemies) o.marks.warded = 0;
}

/** It doesn't care who is there. Whatever else can blow up does so a moment later. */
export function explode(w: World, at: Vec, by: Enemy | null): void {
  const p = w.player;
  const reached = (o: Vec & { radius: number }): boolean => distance(at, o) < BLAST.reach + o.radius && clear(at, o, w.tall);
  w.tell({ type: 'blast', x: at.x, y: at.y, reach: BLAST.reach });
  p.noise = Math.max(p.noise, NOISE.hit);
  if (reached(p)) hurtPlayer(w, BLAST.damage, angleTo(at, p), BLAST.push, by);
  for (const e of [...w.awake]) {
    if (e === by || e.under || !w.enemies.includes(e) || !reached(e)) continue;
    hitEnemy(w, e, { damage: BLAST.damage, angle: angleTo(at, e), push: BLAST.push, finisher: true, behind: false });
  }
  for (const k of w.kegs) if (distance(at, k) < BLAST.reach) k.left = Math.min(k.left, BLAST.next);
}

export function stepKegs(w: World): void {
  for (const k of w.kegs) k.left -= STEP;
  const ready = w.kegs.filter((k) => k.left <= 0);
  if (!ready.length) return;
  w.kegs = w.kegs.filter((k) => k.left > 0);
  for (const k of ready) explode(w, k, null);
}

/** A flask breaks, and the ground around it burns for a while. It burns everybody. */
export function spill(w: World, at: Vec): void {
  const { reach, lasts, square } = FLAME;
  const steps = Math.floor(reach / square);
  for (let x = -steps; x <= steps; x++) for (let y = -steps; y <= steps; y++) {
    const middle = { x: at.x + x * square, y: at.y + y * square };
    if (Math.hypot(x, y) * square > reach || w.walls.some((b) => middle.x > b.x && middle.x < b.x + b.w && middle.y > b.y && middle.y < b.y + b.h)) continue;
    w.fires.push({ x: middle.x - square / 2, y: middle.y - square / 2, w: square, h: square, left: lasts });
  }
  w.tell({ type: 'smash', x: at.x, y: at.y, reach });
}
