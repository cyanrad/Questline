import { ENEMY, isBoss, type EnemyKind } from '../data/enemies.ts';
import { DIG, FIRE, GROUP, HOOK, NOISE, ROUNDS, SENSES, STEADY, STEP, type Attack } from '../tuning.ts';
import { TAU, angleTo, approach, clear, distance, inSlice, rad, turnBy, turnTo, type Vec } from './geometry.ts';
import { shoot } from './boss.ts';
import { closed, type Hit } from './combat.ts';
import { fadeThrust, hurtPlayer, push, type Part } from './player.ts';
import { bless, choose, explode, leave, openers, posing, stops } from './tricks.ts';
import type { World } from './world.ts';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  px: number;
  py: number;
  radius: number;
  velocity: Vec;
  thrust: Vec;
  angle: number;
  health: number;
  /** What it knows: nothing, that something is there, where the player is, that it has lost it. */
  mood: 'calm' | 'wary' | 'hunting' | 'searching';
  /** From 0 to 1, how sure it is that somebody is there. */
  doubt: number;
  act: 'free' | 'attack' | 'flinch' | 'hop';
  part: Part;
  t: number;
  attack: Attack;
  /** Whether the blow has landed, or was dodged. */
  landed: boolean;
  /** Seconds that it can't act. */
  flinch: number;
  /** Seconds in which a slash can't throw it off again. */
  steady: number;
  /** It may attack now, as far as the group is concerned, and has waited this long to. */
  turn: boolean;
  waited: number;
  rest: number;
  /** Where it last saw or heard the player, and how long ago. */
  known: Vec;
  unseen: number;
  /** How long the player has stood right next to it. */
  hugged: number;
  /** Runs away for this long. Everybody does it once at most. */
  flee: number;
  /** Seconds until it can jump back from a slash again. */
  hopRest: number;
  fled: boolean;
  home: Vec & { angle: number };
  /** The points between which it walks to and fro, and at which it is. Home is always the next one. */
  rounds: Vec[] | null;
  leg: number;
  /** How long it has rested there. */
  rested: number;
  /** Seconds that it is still on fire. */
  burns: number;
  /** Seconds that it is stunned for. */
  stunned: number;
  /** Has noticed the player since it was last calm. */
  noticed: boolean;
  /** What else is on it, and for how many more seconds. */
  marks: Record<string, number>;
  /** How far into its step it is. */
  stride: number;
  /** Those who came together have the same one. */
  group: number;
  /** The next point on its way around walls, and how much longer it keeps to it. */
  via: Vec | null;
  viaFor: number;
  /** Makes each one circle and look around a little differently. */
  quirk: number;
  /** It is under the ground, where nothing reaches it. */
  under: boolean;
  /** Where it throws something. */
  spot: Vec | null;
}

export interface Blow {
  damage: number;
  angle: number;
  push: number;
  finisher: boolean;
  behind: boolean;
  quiet?: boolean;
}

export function newEnemy(id: number, kind: EnemyKind, x: number, y: number, angle: number, random: () => number): Enemy {
  const data = ENEMY[kind];
  return {
    id, kind, x, y, px: x, py: y, radius: data.radius, velocity: { x: 0, y: 0 }, thrust: { x: 0, y: 0 }, angle, health: data.health,
    mood: 'calm', doubt: 0, act: 'free', part: 'windup', t: 0, attack: data.attacks[0], landed: false, flinch: 0, steady: 0, turn: false, waited: 0,
    rest: 0.1 + random() * 0.4, known: { x, y }, unseen: 0, hugged: 0, flee: 0, hopRest: 0, fled: false, home: { x, y, angle }, rounds: null, leg: 0, rested: 0, quirk: random(), burns: 0, via: null, viaFor: 0,
    stunned: 0, noticed: false, marks: {}, stride: 0, group: 0, under: false, spot: null,
  };
}

export function stepEnemies(w: World): void {
  for (const e of w.awake) {
    e.stunned = Math.max(0, e.stunned - STEP);
    e.stride = (e.stride + Math.hypot(e.velocity.x, e.velocity.y) * STEP) % HOOK.step;
    for (const mark in e.marks) if (e.marks[mark] > 0) e.marks[mark] = Math.max(0, e.marks[mark] - STEP);
  }
  const crowd = w.awake.filter((e) => !isBoss(e.kind));
  for (const e of crowd) sense(w, e);
  giveTurns(w);
  for (const e of crowd) {
    // Somebody else may have blown it up just now.
    if (!w.enemies.includes(e)) continue;
    e.t += STEP;
    fadeThrust(e);
    e.rest = Math.max(0, e.rest - STEP);
    e.steady = Math.max(0, e.steady - STEP);
    e.hopRest = Math.max(0, e.hopRest - STEP);
    hopBack(w, e);
    if (e.act === 'attack') fight(w, e);
    else if (e.act === 'flinch') {
      approach(e.velocity, 0, 0, 2500 * STEP);
      if (e.t >= e.flinch) e.act = 'free';
    } else if (e.act === 'hop') {
      if (e.t >= ENEMY[e.kind].hop!.time) e.act = 'free';
    } else if (e.mood === 'hunting') hunt(w, e);
    else wander(w, e);
    if (e.under && e.mood !== 'hunting') emerge(w, e);
    // Nobody walks into fire. But a push, or their own leap, still carries them there.
    if (e.act !== 'attack' && !e.under && !w.burning(e)) {
      const ahead = (x: number, y: number): boolean => w.burning({ x: e.x + x * 0.09, y: e.y + y * 0.09 });
      if (ahead(e.velocity.x, 0)) e.velocity.x = 0;
      if (ahead(0, e.velocity.y)) e.velocity.y = 0;
      if (ahead(e.velocity.x, e.velocity.y)) e.velocity.x = e.velocity.y = 0;
    }
    e.x += (e.velocity.x + e.thrust.x) * STEP;
    e.y += (e.velocity.y + e.thrust.y) * STEP;
    if (!e.under && w.burning(e)) e.burns = FIRE.after;
    if (!e.burns || !w.enemies.includes(e)) continue;
    e.burns = Math.max(0, e.burns - STEP);
    e.health -= FIRE.perSecond * STEP;
    if (e.health <= 0) fall(w, e, { damage: 0, angle: e.angle + Math.PI, push: 0, finisher: false, behind: false }, null);
  }
}

// What they notice

function sense(w: World, e: Enemy): void {
  const p = w.player;
  const d = distance(e, p);
  if (posing(e)) {
    if (p.act === 'dead' || d > ENEMY[e.kind].poses! || !clear(e, p, w.tall)) return;
    e.angle = angleTo(e, p);
    notice(w, e);
    // It has waited for this the whole time.
    [e.rest, e.waited] = [0, GROUP.patience / 2];
    return;
  }
  const hunting = e.mood === 'hunting';
  // Whoever can neither see nor hear that far doesn't have to look.
  const open = d < Math.max(SENSES.sight * 1.5, p.noise + e.radius) && clear(e, p, w.tall);
  // Whoever is already after the player looks all around.
  const sees = p.act !== 'dead' && open && d < SENSES.sight * (hunting ? 1.5 : 1) && (hunting || Math.abs(turnTo(e.angle, angleTo(e, p))) < rad(SENSES.cone) / 2);
  const hears = p.act !== 'dead' && p.noise * (open ? 1 : NOISE.throughWalls) >= d - e.radius;
  if (sees || hears) {
    e.known = { x: w.prey.x, y: w.prey.y };
    e.unseen = 0;
  } else {
    e.unseen += STEP;
  }
  if (hunting) {
    if (p.act === 'dead') calmDown(e);
    else if (e.unseen > SENSES.lose) {
      e.mood = 'searching';
      e.turn = false;
      e.t = 0;
    }
    return;
  }
  if (sees) e.doubt += STEP / (SENSES.near + (SENSES.far - SENSES.near) * (d / SENSES.sight));
  else if (hears) e.doubt += STEP / SENSES.heard;
  else e.doubt = Math.max(0, e.doubt - STEP / SENSES.calm);
  if (e.doubt >= 1) notice(w, e);
  else if (e.doubt > 0.15 && e.mood === 'calm') {
    e.mood = 'wary';
    w.tell({ type: 'suspect', id: e.id, kind: e.kind, x: e.x, y: e.y });
  } else if (e.doubt === 0 && e.mood === 'wary') e.mood = 'calm';
}

export function notice(w: World, e: Enemy): void {
  if (e.mood === 'hunting' || isBoss(e.kind)) return;
  if (posing(e)) w.tell({ type: 'unfold', x: e.x, y: e.y, radius: e.radius });
  e.mood = 'hunting';
  e.noticed = true;
  e.doubt = 1;
  e.unseen = 0;
  e.known = { x: w.player.x, y: w.player.y };
  w.tell({ type: 'notice', id: e.id, kind: e.kind, x: e.x, y: e.y });
  for (const other of w.enemies) if (other !== e && !posing(other) && distance(e, other) < SENSES.call) notice(w, other);
}

function calmDown(e: Enemy): void {
  e.mood = 'calm';
  e.noticed = false;
  e.doubt = 0;
  e.turn = false;
}

// Moving

/** The corner of a wall or fire that leads around it the shortest way. */
function detour(w: World, e: Enemy, to: Vec): Vec | null {
  const room = e.radius + 2;
  const gap = room + 3;
  let best = Infinity;
  let found: Vec | null = null;
  for (const wall of w.blocks) {
    for (let i = 0; i < 4; i++) {
      const corner = { x: i % 2 ? wall.x + wall.w + gap : wall.x - gap, y: i < 2 ? wall.y - gap : wall.y + wall.h + gap };
      const first = distance(e, corner);
      const far = first + distance(corner, to);
      if (far < best && first > 6 && clear(e, corner, w.blocks, room)) [best, found] = [far, corner];
    }
  }
  return found;
}

/** Walks toward a point, and around walls and fire if some are in between. */
function go(w: World, e: Enemy, to: Vec, speed: number): void {
  e.viaFor -= STEP;
  if (e.viaFor <= 0) {
    if (clear(e, to, w.blocks, e.radius + 2)) e.via = null;
    else {
      const after = e.mood === 'hunting' && (to === e.known || (to === w.prey && !w.decoy));
      e.via = (after ? w.wayToPlayer(e) : null) ?? detour(w, e, to);
      // Looking for a way takes long, so everybody keeps to theirs for a moment, and not all of them look at once.
      e.viaFor = 0.1 + 0.05 * e.quirk;
    }
  }
  const target = e.via ?? to;
  const d = distance(e, target);
  const pace = Math.min(e.marks.slowed ? speed * 0.45 : speed, d * 8);
  approach(e.velocity, ((target.x - e.x) / (d || 1)) * pace, ((target.y - e.y) / (d || 1)) * pace, ENEMY[e.kind].speed * 9 * STEP);
}

export const face = (e: Enemy, angle: number, part = 1): void => {
  // Whoever was leapt over still looks for the player where they were.
  if (e.marks.dazzled) part *= 0.12;
  e.angle = turnBy(e.angle, angle, rad(ENEMY[e.kind].turn) * part * STEP);
};

/** Without the player: looks around, looks closer, searches where it last was, and goes back. */
function wander(w: World, e: Enemy): void {
  const { speed } = ENEMY[e.kind];
  if (e.mood === 'wary') {
    approach(e.velocity, 0, 0, speed * 9 * STEP);
    face(e, angleTo(e, e.known), 0.6);
    return;
  }
  if (e.mood === 'searching') {
    if (distance(e, e.known) > 24 && e.t < 5) {
      go(w, e, e.known, speed * 0.6);
      face(e, Math.atan2(e.velocity.y, e.velocity.x));
    } else {
      approach(e.velocity, 0, 0, speed * 9 * STEP);
      face(e, e.angle + Math.sin(w.time * 2 + e.quirk * TAU) * 2, 0.4);
      if (e.t > 7) calmDown(e);
    }
    return;
  }
  if (distance(e, e.home) > (ENEMY[e.kind].poses ? 1 : 12)) {
    // Those who walk together keep the same pace.
    go(w, e, e.home, e.rounds ? Math.min(ROUNDS.pace, speed * 0.7) : speed * 0.5);
    face(e, Math.atan2(e.velocity.y, e.velocity.x));
    e.rested = 0;
  } else {
    if (e.rounds && (e.rested += STEP) > ROUNDS.rest) {
      e.leg = (e.leg + 1) % (e.rounds.length * 2 - 2);
      const to = e.rounds[Math.min(e.leg, e.rounds.length * 2 - 2 - e.leg)];
      e.home = { ...to, angle: angleTo(e, to) };
    }
    approach(e.velocity, 0, 0, speed * 9 * STEP);
    if (posing(e)) return;
    face(e, e.home.angle + Math.sin(w.time * 0.7 + e.quirk * TAU) * 0.6, 0.25);
  }
}

/** After the player: waits around it for a turn, or gets into position and attacks. */
function hunt(w: World, e: Enemy): void {
  const p = w.prey;
  const data = ENEMY[e.kind];
  const d = distance(e, p);
  if (data.digs && !e.under && !e.rest) dig(w, e);
  e.hugged = d < e.radius + p.radius + 16 ? e.hugged + STEP : Math.max(0, e.hugged - 2 * STEP);
  if (e.flee > 0) {
    e.flee -= STEP;
    const away = angleTo(p, e);
    go(w, e, { x: e.x + Math.cos(away) * 90, y: e.y + Math.sin(away) * 90 }, data.speed);
    face(e, away);
    return;
  }
  if (e.unseen > 0.4) {
    go(w, e, e.known, data.speed);
    if (e.velocity.x || e.velocity.y) face(e, Math.atan2(e.velocity.y, e.velocity.x));
    return;
  }
  face(e, angleTo(e, p));
  if (!e.turn) {
    e.waited += STEP;
    surround(w, e, d);
    return;
  }
  e.waited += STEP;
  if (e.waited > GROUP.patience) {
    e.turn = false;
    e.waited = 0;
    e.rest = 0.3;
    return;
  }
  // Whoever wanted to throw something and has the player in front of them does something else, if they can.
  if (e.attack.shoots && d < e.attack.from) e.attack = openers(e.kind).find((a) => d >= a.from && d <= a.to && !a.wards) ?? e.attack;
  const attack = data.attacks.find((a) => a.hugged && e.hugged >= a.hugged) ?? e.attack;
  const inReach = d <= attack.to && d >= attack.from;
  const aims = Math.abs(turnTo(e.angle, angleTo(e, p))) < 0.35 || !!attack.hugged;
  if (inReach && aims && clear(e, p, attack.shoots ? w.tall : w.walls) && w.time - w.lastAttack >= GROUP.apart) begin(w, e, attack);
  else if (d < attack.from) go(w, e, { x: e.x * 2 - p.x, y: e.y * 2 - p.y }, data.speed * 0.8);
  else if (d > attack.to * 0.92) go(w, e, p, data.speed);
  else approach(e.velocity, 0, 0, data.speed * 9 * STEP);
}

/** Keeps its distance and moves to where nobody else is, so a group closes in from all sides. */
function surround(w: World, e: Enemy, d: number): void {
  const p = w.prey;
  const data = ENEMY[e.kind];
  // Whoever is still on the way, with something in between, just comes closer.
  if (d > data.hold + 30 && !clear(e, p, w.blocks, e.radius + 2)) return go(w, e, p, data.speed);
  const at = angleTo(p, e);
  // Everybody circles a little by themselves, one way or the other.
  let around = (e.quirk < 0.5 ? -1 : 1) * 0.2;
  for (const other of w.awake) {
    if (other === e || other.mood !== 'hunting' || distance(other, p) > GROUP.range) continue;
    const gap = turnTo(angleTo(p, other), at);
    if (Math.abs(gap) < 2) around += Math.sign(gap || e.quirk - 0.5) * (1 - Math.abs(gap) / 2) * 1.5;
  }
  const outward = Math.max(-1, Math.min(1, (data.hold - d) / 30));
  around = Math.max(-1, Math.min(1, around)) * (1 - Math.abs(outward) * 0.5);
  const length = Math.hypot(outward, around) || 1;
  const reach = 60 / length;
  const to = { x: e.x + (Math.cos(at) * outward - Math.sin(at) * around) * reach, y: e.y + (Math.sin(at) * outward + Math.cos(at) * around) * reach };
  // Backing off from someone who comes closer is quicker than circling, so they have to be cornered or baited.
  go(w, e, to, data.speed * (d > data.hold + 60 ? 1 : d < data.hold - 25 ? data.shy : 0.7 * Math.min(1, length)));
}

/** The quick ones jump out of a slash that comes from the front. After their own attack they can't. */
function hopBack(w: World, e: Enemy): void {
  const p = w.player;
  const { hop } = ENEMY[e.kind];
  if (!hop || e.hopRest || e.mood !== 'hunting' || e.act !== 'free' || p.act !== 'slash' || p.part !== 'windup' || p.t > STEP * 1.5) return;
  const away = angleTo(p, e);
  if (distance(e, p) > 100 || Math.abs(turnTo(p.angle, away)) > 1) return;
  // One roll for each slash, whether it jumps or not.
  if (w.random() >= hop.chance) return;
  e.act = 'hop';
  e.t = 0;
  e.turn = false;
  e.hopRest = hop.again;
  e.velocity = { x: (Math.cos(away) * hop.far) / hop.time, y: (Math.sin(away) * hop.far) / hop.time };
}

// Attacking

/** Lets some of them attack. All attacks at one moment share a budget, so that a fight stays readable. */
function giveTurns(w: World): void {
  let used = 0;
  for (const e of w.enemies) if (e.turn) used += ENEMY[e.kind].cost;
  const p = w.player;
  if (p.act === 'dead') return;
  const keen = (e: Enemy): number => {
    const fromBehind = ENEMY[e.kind].sneaky && Math.abs(turnTo(p.angle, angleTo(p, e))) > 1.7 ? 0.8 : 0;
    return e.waited + fromBehind - distance(e, p) / GROUP.range;
  };
  const ready = w.enemies
    .filter((e) => e.mood === 'hunting' && !isBoss(e.kind) && e.act === 'free' && !e.turn && !e.rest && e.flee <= 0 && e.unseen < 0.2 && distance(e, p) < ENEMY[e.kind].hold + 60)
    .sort((a, b) => keen(b) - keen(a));
  for (const e of ready) {
    // Nobody jumps the line, or the big ones would never get their turn.
    if (used + ENEMY[e.kind].cost > GROUP.budget) return;
    used += ENEMY[e.kind].cost;
    e.turn = true;
    e.waited = 0;
    const choices = openers(e.kind);
    e.attack = choose(w, e) ?? (distance(e, p) > 90 ? choices[Math.floor(w.random() * choices.length)] : choices[0]);
  }
}

function dig(w: World, e: Enemy): void {
  e.under = true;
  w.tell({ type: 'dig', x: e.x, y: e.y, radius: e.radius });
}

function emerge(w: World, e: Enemy): void {
  e.under = false;
  w.tell({ type: 'emerge', x: e.x, y: e.y, radius: e.radius });
}

function begin(w: World, e: Enemy, attack: Attack): void {
  e.act = 'attack';
  e.attack = attack;
  e.part = 'windup';
  e.t = 0;
  e.landed = false;
  e.hugged = 0;
  e.spot = null;
  if (ENEMY[e.kind].digs && !e.under) dig(w, e);
  w.lastAttack = w.time;
  w.tell({ type: 'tell', kind: e.kind, attack: attack.name, time: attack.windup, x: e.x, y: e.y });
}

/** Until this part of the wind-up it still follows the player. After that, stepping aside is safe. */
export const AIMS_UNTIL = 0.6;

function fight(w: World, e: Enemy): void {
  const p = w.player;
  const { prey } = w;
  const a = e.attack;
  e.velocity.x = e.velocity.y = 0;
  const walk = (speed: number): void => {
    e.velocity.x = Math.cos(e.angle) * speed;
    e.velocity.y = Math.sin(e.angle) * speed;
  };
  if (e.part === 'windup') {
    if (e.t < a.windup * AIMS_UNTIL) {
      face(e, angleTo(e, prey), 0.6);
      if (a.shoots) e.spot = { x: prey.x, y: prey.y };
      if (e.under) {
        const d = distance(e, prey) || 1;
        const pace = Math.min(DIG.follows, d * 8) / d;
        e.velocity = { x: (prey.x - e.x) * pace, y: (prey.y - e.y) * pace };
      }
    }
    if (a.back && e.t < a.windup * 0.5) walk(-a.back / (a.windup * 0.5));
    if (e.t < a.windup) return;
    e.part = 'active';
    e.t = 0;
    w.tell({ type: 'strike', kind: e.kind, attack: a.name, time: a.active, x: e.x, y: e.y });
    if (e.under) emerge(w, e);
    if (a.shoots) shoot(w, e, a);
    if (a.wards) bless(w, e, a.wards);
    if (a.bursts) {
      e.marks.burst = 1;
      explode(w, e, e);
      fall(w, e, { damage: 0, angle: e.angle + Math.PI, push: 0, finisher: true, behind: false }, null);
    }
  } else if (e.part === 'active') {
    if (a.leap && !a.shoots) walk(a.leap / a.active);
    if (!e.landed && a.damage && !a.shoots && reaches(e, a, p) && clear(e, p, w.walls)) e.landed = hurtPlayer(w, a.damage, angleTo(e, p), a.push, e, a);
    // It may have been stopped by that.
    if (e.act !== 'attack') return;
    if (e.t < a.active) return;
    const next = a.next && ENEMY[e.kind].attacks.find((o) => o.name === a.next);
    if (next) return begin(w, e, next);
    e.part = 'recovery';
    e.t = 0;
    e.turn = false;
    const [least, most] = ENEMY[e.kind].rest;
    e.rest = a.recovery + least + w.random() * (most - least);
  } else if (e.t >= a.recovery) e.act = 'free';
}

export function reaches(e: Enemy, a: Attack, c: Vec & { radius: number }): boolean {
  if ('arc' in a.shape) return inSlice(e, e.angle, -rad(a.shape.arc) / 2, rad(a.shape.arc) / 2, a.shape.reach, c);
  const { ahead, radius } = a.shape;
  return distance({ x: e.x + Math.cos(e.angle) * ahead, y: e.y + Math.sin(e.angle) * ahead }, c) < radius + c.radius;
}

/** Somebody dies, and those around take notice. */
function fall(w: World, e: Enemy, blow: Blow, hit: Hit | null): void {
  w.tell({ type: 'die', id: e.id, kind: e.kind, x: e.x, y: e.y, angle: blow.angle, finisher: blow.finisher, behind: blow.behind });
  w.enemies = w.enemies.filter((other) => other !== e);
  if (!blow.quiet) for (const other of w.enemies) if (!posing(other) && distance(e, other) < SENSES.call) notice(w, other);
  leave(w, e);
  w.each('kills', e, hit);
  // The last of a group loses heart for a moment.
  const left = w.enemies.filter((other) => other.kind === e.kind && distance(e, other) < GROUP.range);
  if (ENEMY[e.kind].sneaky && left.length === 1 && !left[0].fled) [left[0].flee, left[0].fled] = [1.2, true];
}

/** Tells whether it died. */
export function hitEnemy(w: World, e: Enemy, blow: Blow | Hit): boolean {
  const data = ENEMY[e.kind];
  if (closed(w, e)) return false;
  // A strike has asked this already.
  if (!('source' in blow) && stops(w, e, blow)) return false;
  e.health -= blow.damage;
  if (e.health <= 0) {
    fall(w, e, blow, 'source' in blow ? blow : null);
    return true;
  }
  w.tell({ type: 'hit', id: e.id, kind: e.kind, x: e.x, y: e.y, angle: blow.angle, finisher: blow.finisher, behind: blow.behind });
  if (isBoss(e.kind)) return false;
  notice(w, e);
  push(e, blow.angle, blow.push * data.light);
  // Nobody stops in the middle of a blow, and the stubborn ones not even before it.
  const past = e.steady > 0 || (e.act === 'attack' && (e.part === 'active' || (data.stubborn && e.part === 'windup')));
  const flinch = blow.finisher ? data.flinch.finisher : past ? 0 : data.flinch.slash;
  // Nothing shortens a stun.
  if (flinch && !e.stunned) {
    e.act = 'flinch';
    e.flinch = flinch;
    e.steady = flinch + STEADY;
    e.t = 0;
    e.turn = false;
    e.rest = Math.max(e.rest, flinch);
  }
  return false;
}

/** Makes the nearest one that it can attack right away, whether it was its turn or not. */
export function provoke(w: World, reach: number): void {
  const p = w.player;
  const e = w.awake
    .filter((o) => !isBoss(o.kind) && !posing(o) && (o.act === 'free' || o.act === 'hop') && distance(o, p) < reach && clear(o, p, w.tall))
    .sort((a, b) => distance(a, p) - distance(b, p))[0];
  const he = w.boss?.open ? w.boss.enemy : null;
  if (he && he.act === 'free' && distance(he, p) < reach + he.radius && (!e || distance(he, p) < distance(e, p))) {
    he.rest = 0;
    return;
  }
  if (!e) return;
  notice(w, e);
  e.angle = angleTo(e, p);
  Object.assign(e, { turn: true, waited: 0, rest: 0, flee: 0 });
  const d = distance(e, p);
  const all = openers(e.kind).filter((a) => !a.wards);
  // Between two of them, the longer one still gets there.
  const fits = all.find((a) => d >= a.from && d <= a.to) ?? all.find((a) => d <= a.to);
  if (fits) begin(w, e, fits);
  else e.attack = all[0];
}
