import { ENEMY } from '../data/enemies.ts';
import { COMBO, DASH, FIRE, FLASK, HIT_STOP, NOISE, PLAYER, SLASH, STAMINA, STEP, type Slash } from '../tuning.ts';
import { hitEnemy, type Enemy } from './enemies.ts';
import { angleTo, approach, clear, inSlice, rad, turnTo, type Vec } from './geometry.ts';
import type { Controls, World } from './world.ts';

export type Part = 'windup' | 'active' | 'recovery';

export interface Player {
  x: number;
  y: number;
  /** Where it was one step ago, for drawing in between. */
  px: number;
  py: number;
  radius: number;
  velocity: Vec;
  /** What a push or a step into a slash adds. It fades by itself. */
  thrust: Vec;
  angle: number;
  health: number;
  most: number;
  stamina: number;
  act: 'free' | 'dash' | 'slash' | 'hurt' | 'drink' | 'dead';
  part: Part;
  /** Seconds in the current part, or in the current act. */
  t: number;
  /** Which slash of the combo this is, or was. */
  combo: number;
  /** Seconds since the last slash ended. */
  sinceSlash: number;
  sinceStamina: number;
  /** Which way the blade goes: 1 is clockwise. */
  side: 1 | -1;
  struck: Set<number>;
  dashAngle: number;
  /** Nothing hurts for this long. */
  mercy: number;
  /** Ran dry with the key still held. */
  tired: boolean;
  running: boolean;
  /** How far away it can be heard right now. */
  noise: number;
  flasks: number;
  /** Seconds that it is still on fire. */
  burns: number;
}

/** How fast thrust fades. Something thrust at v ends up v / FADE away. */
const FADE = 12;

export function newPlayer(at: Vec, health: number): Player {
  return {
    x: at.x, y: at.y, px: at.x, py: at.y, radius: PLAYER.radius, velocity: { x: 0, y: 0 }, thrust: { x: 0, y: 0 }, angle: 0,
    health, most: health, stamina: STAMINA.most, act: 'free', part: 'windup', t: 0, combo: 0, sinceSlash: 9, sinceStamina: 9, side: 1,
    struck: new Set(), dashAngle: 0, mercy: 0, tired: false, running: false, noise: 0, flasks: FLASK.count, burns: 0,
  };
}

/** Whether a slash is so far along that not even a dash gets out of it. */
export const uninterruptible = (p: Player): boolean =>
  p.act === 'slash' && (p.part === 'active' || (p.part === 'windup' && p.t >= COMBO[p.combo].windup * SLASH.cancel));

/** Pushes something so that it ends up some way further. */
export function push(thing: { thrust: Vec }, angle: number, far: number): void {
  thing.thrust.x += Math.cos(angle) * far * FADE;
  thing.thrust.y += Math.sin(angle) * far * FADE;
}

export function fadeThrust(thing: { thrust: Vec }): void {
  const left = Math.exp(-FADE * STEP);
  thing.thrust.x *= left;
  thing.thrust.y *= left;
}

export function stepPlayer(w: World, c: Controls): void {
  const p = w.player;
  p.t += STEP;
  p.sinceSlash += STEP;
  p.mercy = Math.max(0, p.mercy - STEP);
  fadeThrust(p);
  // A loud moment is still heard a little later.
  p.noise = Math.max(0, p.noise - NOISE.fades * STEP);
  if (p.act === 'dead') {
    approach(p.velocity, 0, 0, (PLAYER.run / PLAYER.stop) * STEP);
    move(p);
    return;
  }

  const length = Math.hypot(c.move.x, c.move.y);
  const way = length ? { x: c.move.x / length, y: c.move.y / length } : null;

  if (w.wants('dash') && p.stamina > 0 && !uninterruptible(p) && p.act !== 'hurt' && p.act !== 'dash') {
    w.take('dash');
    dash(w, way ? Math.atan2(way.y, way.x) : angleTo(p, c.aim));
  } else if (w.wants('heal') && p.act === 'free' && p.flasks > 0 && p.health < p.most) {
    w.take('heal');
    p.flasks--;
    become(p, 'drink');
    w.tell({ type: 'drink', x: p.x, y: p.y });
  } else if (w.wants('slash') && p.stamina > 0 && (p.act === 'free' || chains(p))) {
    w.take('slash');
    slash(w);
  }

  if (p.act === 'dash') stepDash(p, way);
  else walk(p, way, c);
  if (p.act === 'slash') stepSlash(w, c);
  else if (p.act === 'hurt' && p.t >= PLAYER.hurt) become(p, 'free');
  if (p.act === 'drink') {
    p.health = Math.min(p.most, p.health + (FLASK.heals / FLASK.time) * STEP);
    if (p.t >= FLASK.time) become(p, 'free');
  }
  if (p.act === 'free' || p.act === 'drink') p.angle = angleTo(p, c.aim);
  burn(w);

  p.sinceStamina += STEP;
  if (p.sinceStamina >= STAMINA.delay) p.stamina = Math.min(STAMINA.most, p.stamina + STAMINA.perSecond * STEP);
}

/** Fire doesn't care about armor. Only a dash gets through it unharmed. */
function burn(w: World): void {
  const p = w.player;
  if (p.act !== 'dash' && w.burning(p)) p.burns = FIRE.after;
  if (!p.burns) return;
  p.burns = Math.max(0, p.burns - STEP);
  if (!w.safe) p.health = Math.max(0, p.health - FIRE.perSecond * STEP);
  if (p.health > 0) return;
  become(p, 'dead');
  w.tell({ type: 'dead', x: p.x, y: p.y });
}

function become(p: Player, act: Player['act']): void {
  p.act = act;
  p.t = 0;
}

function spend(p: Player, amount: number): void {
  p.stamina = Math.max(0, p.stamina - amount);
  p.sinceStamina = 0;
}

function move(p: Player): void {
  p.x += (p.velocity.x + p.thrust.x) * STEP;
  p.y += (p.velocity.y + p.thrust.y) * STEP;
}

function walk(p: Player, way: Vec | null, c: Controls): void {
  if (!c.run || p.stamina >= STAMINA.runAgain) p.tired = false;
  p.running = p.act === 'free' && !!way && c.run && !c.sneak && !p.tired && p.stamina > 0;
  let speed = p.running ? PLAYER.run : c.sneak ? PLAYER.sneak : PLAYER.walk;
  if (p.act === 'slash') speed = Math.min(speed, PLAYER.walk) * SLASH.pace[p.part];
  if (p.act === 'hurt') speed = 0;
  if (p.act === 'drink') speed *= FLASK.pace;
  if (p.running) {
    spend(p, STAMINA.run * STEP);
    p.tired = p.stamina === 0;
  }
  if (way) {
    p.noise = Math.max(p.noise, p.running ? NOISE.run : c.sneak ? NOISE.sneak : NOISE.walk);
    // Turning around is stopping first, and stopping is quicker.
    const against = p.velocity.x * way.x + p.velocity.y * way.y < 0;
    approach(p.velocity, way.x * speed, way.y * speed, (against ? PLAYER.run / PLAYER.stop : PLAYER.run / PLAYER.start) * STEP);
  } else {
    approach(p.velocity, 0, 0, (PLAYER.run / PLAYER.stop) * STEP);
  }
  move(p);
}

function dash(w: World, angle: number): void {
  const p = w.player;
  spend(p, STAMINA.dash);
  become(p, 'dash');
  p.t = STEP;
  p.dashAngle = angle;
  p.thrust = { x: 0, y: 0 };
  w.tell({ type: 'dash', x: p.x, y: p.y });
}

/** Whether a dash is still at the point where nothing can touch the player. */
export const untouchable = (p: Player): boolean => p.act === 'dash' && p.t <= DASH.time + STEP / 2;

function stepDash(p: Player, way: Vec | null): void {
  p.noise = Math.max(p.noise, NOISE.dash);
  const [x, y] = [Math.cos(p.dashAngle), Math.sin(p.dashAngle)];
  if (p.t <= DASH.time + STEP / 2) {
    // It starts at one and a half times its average speed and ends at half of it.
    const speed = (DASH.length / DASH.time) * (1.5 - (p.t - STEP / 2) / DASH.time);
    p.x += x * speed * STEP;
    p.y += y * speed * STEP;
    p.velocity = way ? { x: x * PLAYER.walk, y: y * PLAYER.walk } : { x: 0, y: 0 };
    return;
  }
  approach(p.velocity, (way?.x ?? 0) * PLAYER.walk * 0.5, (way?.y ?? 0) * PLAYER.walk * 0.5, (PLAYER.run / PLAYER.stop) * STEP);
  move(p);
  if (p.t >= DASH.time + DASH.recovery) become(p, 'free');
}

const chains = (p: Player): boolean =>
  p.act === 'slash' && p.part === 'recovery' && !COMBO[p.combo].finisher && p.t >= COMBO[p.combo].recovery * SLASH.chain;

function slash(w: World): void {
  const p = w.player;
  const goesOn = p.act === 'slash' || p.sinceSlash <= SLASH.window;
  p.combo = goesOn && !COMBO[p.combo].finisher ? p.combo + 1 : 0;
  p.side = p.combo % 2 ? -1 : 1;
  p.part = 'windup';
  p.struck.clear();
  become(p, 'slash');
}

/** How far the blade has come, from the start of its arc to the end. */
export const swept = (p: Player, s: Slash = COMBO[p.combo]): number => (p.part === 'windup' ? 0 : p.part === 'active' ? Math.min(1, p.t / s.active) : 1);

function stepSlash(w: World, c: Controls): void {
  const p = w.player;
  const s = COMBO[p.combo];
  if (p.part === 'windup') {
    p.angle = angleTo(p, c.aim);
    if (p.t < s.windup) return;
    p.part = 'active';
    p.t = 0;
    spend(p, s.stamina);
    push(p, p.angle, c.move.x || c.move.y ? s.step : s.step * 0.4);
    w.tell({ type: 'swing', combo: p.combo, x: p.x, y: p.y });
  } else if (p.part === 'active') {
    cut(w, s);
    if (p.t < s.active) return;
    p.part = 'recovery';
    p.t = 0;
  } else if (p.t >= s.recovery) {
    p.sinceSlash = 0;
    become(p, 'free');
  }
}

/** Hits whatever the blade has passed so far. That is exactly the arc on the screen. */
function cut(w: World, s: Slash): void {
  const p = w.player;
  const half = rad(s.arc) / 2;
  const at = -half + 2 * half * swept(p, s);
  const [from, to] = p.side === 1 ? [-half, at] : [-at, half];
  for (const e of [...w.enemies]) {
    if (p.struck.has(e.id) || !inSlice(p, p.angle, from, to, s.reach, e) || !clear(p, e, w.walls)) continue;
    p.struck.add(e.id);
    strike(w, e, s);
  }
}

function strike(w: World, e: Enemy, s: Slash): void {
  const p = w.player;
  const { damage: [low, high] } = w.gear.sword;
  const more = w.gear.ring.damage;
  const angle = angleTo(p, e);
  // Seen from the enemy, the player stands behind it.
  const behind = Math.abs(turnTo(e.angle, angle + Math.PI)) > Math.PI - rad(SLASH.back) / 2;
  let damage = s.finisher ? (high + more) * SLASH.finisher : low + Math.floor(w.random() * (high - low + 1)) + more;
  if (behind) damage *= SLASH.behind;
  p.noise = Math.max(p.noise, NOISE.hit);
  const heavy = ENEMY[e.kind].light < 0.5;
  const dead = hitEnemy(w, e, { damage: Math.round(damage), angle, push: s.push, finisher: s.finisher, behind });
  w.stop(dead && heavy ? HIT_STOP.heavyKill : s.finisher ? HIT_STOP.finisher : HIT_STOP.slash);
}

/** An attack reaches the player. Tells whether it is over, because it hit or was dodged. */
export function hurtPlayer(w: World, damage: number, angle: number, far: number): boolean {
  const p = w.player;
  if (p.act === 'dead') return true;
  if (untouchable(p)) {
    if (p.t <= DASH.perfect) w.tell({ type: 'dodge', x: p.x, y: p.y });
    return true;
  }
  if (p.mercy > 0) return false;
  const [low, high] = w.gear.armor.guard;
  const lost = Math.round(damage * (1 - (low + w.random() * (high - low)) / 100));
  if (!w.safe) p.health = Math.max(0, p.health - lost);
  p.mercy = PLAYER.mercy;
  p.velocity = { x: 0, y: 0 };
  p.thrust = { x: 0, y: 0 };
  push(p, angle, far);
  p.sinceSlash = 9;
  const dead = p.health === 0;
  become(p, dead ? 'dead' : 'hurt');
  w.stop(HIT_STOP.hurt);
  w.tell({ type: 'hurt', x: p.x, y: p.y, angle, damage: lost });
  if (dead) w.tell({ type: 'dead', x: p.x, y: p.y });
  return true;
}
