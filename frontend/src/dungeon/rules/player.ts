import { BLOWS, COMBO, DASH, DEFLECT, EFFECTS, FIRE, FLASK, HIT_STOP, NOISE, PLAYER, RESOLVE, SLASH, STAMINA, STEP, type Slash } from '../tuning.ts';
import { deflected, inFront, pace, stepAbility, useAbilities, type Flight } from './abilities.ts';
import { gather, heal, heavy, resolve, strike } from './combat.ts';
import type { Enemy } from './enemies.ts';
import { angleTo, approach, clear, inSlice, rad, type Vec } from './geometry.ts';
import type { Kit } from './kit.ts';
import type { Missile } from './boss.ts';
import { release } from './made/bolts.ts';
import type { Casting } from './made/cast.ts';
import type { Made } from '../data/made.ts';
import type { Swing } from './traits.ts';
import { dim, startRay } from './wizard.ts';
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
  act: 'free' | 'dash' | 'slash' | 'hurt' | 'drink' | 'dead' | 'guard' | 'vault' | 'land' | 'throw' | 'reckon' | 'cast' | 'spent' | 'doom' | 'made';
  part: Part;
  /** Seconds in the current part, or in the current act. */
  t: number;
  /** Which slash of the combo this is, or was, and its numbers. */
  combo: number;
  slash: Slash;
  /** Rolls the highest damage, is held back to charge, and was let go at the right moment. */
  best: boolean;
  charging: boolean;
  glint: boolean;
  /** Whom it goes to instead of to the pointer. */
  at: Enemy | null;
  /** What the last slash or dash has cost, or will. */
  paid: number;
  free: boolean;
  /** Seconds since the last slash ended. */
  sinceSlash: number;
  sinceStamina: number;
  /** Which way the blade goes: 1 is clockwise. */
  side: 1 | -1;
  struck: Set<number>;
  dashAngle: number;
  dashFar: number;
  /** What was pressed during a dash and comes after it. */
  next: 'cut' | 'double' | null;
  /** Pressed the second dash too early, and has just done a double one. */
  hasty: boolean;
  doubled: boolean;
  sinceDash: number;
  /** Holds the key for it, even without moving. */
  sneaking: boolean;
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
  /** What pays for the special ability. */
  resolve: number;
  /** Seconds until the next Vault. */
  rest: number;
  vault: Flight | null;
  /** How long it takes to get up after a landing or a sweep. */
  lands: number;
  /** Attacks that this Deflect has stopped, and whether it costs half. */
  guarded: number;
  cheap: boolean;
  /** What this Reckoning costs, and the attacks that its wind-up has stopped. */
  costs: number;
  braced: number;
  /** Stars that the wizard has lit for the next ray, and for how long all of them have been. */
  light: number;
  full: number;
  /** An ability that was made, while it goes on, and for how long it still stops what comes from the front. */
  cast: Casting | null;
  guards: number;
  /** What is used up instead of a flask. */
  takes: Made | null;
}

/** How fast thrust fades. Something thrust at v ends up v / FADE away. */
const FADE = 12;

export function newPlayer(at: Vec, { health, flasks }: Kit): Player {
  return {
    x: at.x, y: at.y, px: at.x, py: at.y, radius: PLAYER.radius, velocity: { x: 0, y: 0 }, thrust: { x: 0, y: 0 }, angle: 0,
    health, most: health, stamina: STAMINA.most, act: 'free', part: 'windup', t: 0, combo: 0, slash: COMBO[0], best: false, charging: false, glint: false, at: null, paid: 0, free: false, sneaking: false, sinceSlash: 9, sinceStamina: 9, side: 1,
    struck: new Set(), dashAngle: 0, dashFar: DASH.length, next: null, hasty: false, doubled: false, sinceDash: 9, mercy: 0, tired: false, running: false, noise: 0, flasks, burns: 0,
    resolve: 0, rest: 0, vault: null, lands: 0, guarded: 0, cheap: false, costs: 0, braced: 0, light: 0, full: 0, cast: null, guards: 0, takes: null,
  };
}

/** Whether a slash is so far along that not even a dash gets out of it. */
export const uninterruptible = (p: Player): boolean =>
  p.act === 'slash' && (p.slash === BLOWS.overreach || p.part === 'active' || (p.part === 'windup' && p.t >= p.slash.windup * SLASH.cancel));

/** Abilities are never broken off by a dash, except for the throw of the hook. */
const engaged = (p: Player): boolean => p.act === 'guard' || p.act === 'vault' || p.act === 'land' || p.act === 'reckon' || p.act === 'doom' || (p.act === 'made' && p.cast!.slot !== 'ranged');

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
  // For some, a dash doesn't count.
  if (!(p.act === 'dash' && w.has('unbroken'))) p.sinceSlash += STEP;
  if (p.act !== 'dash') p.sinceDash += STEP;
  p.mercy = Math.max(0, p.mercy - STEP);
  p.guards = Math.max(0, p.guards - STEP);
  p.sneaking = c.sneak && p.act !== 'dead';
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

  const ahead = (): number => (way ? Math.atan2(way.y, way.x) : angleTo(p, c.aim));
  if (p.act === 'dash') plan(w);
  if (p.act === 'dash' && p.next === 'double' && p.t >= DASH.time) dash(w, ahead());
  else if (w.wants('dash') && canPay(w) && !uninterruptible(p) && !engaged(p) && p.act !== 'hurt' && p.act !== 'dash' && (p.act !== 'drink' || w.has('field drinker'))) {
    w.take('dash');
    if (w.has('double step') && !p.doubled && !p.hasty && p.sinceDash <= EFFECTS.doubleStep.late) p.next = 'double';
    dash(w, ahead());
  } else if (w.wants('heal') && p.act === 'free' && p.flasks > 0 && p.health < w.brim()) {
    w.take('heal');
    p.flasks--;
    become(p, 'drink');
    p.takes = null;
    w.each('drinks');
    w.tell({ type: 'drink', x: p.x, y: p.y });
  } else if (w.wants('use') && p.act === 'free' && w.belt?.left) {
    w.take('use');
    become(p, 'drink');
    p.takes = w.belt.what;
  } else if (w.kit.class.abilities.slash === 'ray' && (w.wants('slash') || c.hold) && canPay(w) && (p.act === 'free' || p.act === 'throw')) {
    w.take('slash');
    startRay(w);
  } else if (w.kit.class.abilities.slash !== 'ray' && w.wants('slash') && canPay(w) && (p.act === 'free' || p.act === 'throw' || chains(w))) {
    const early = w.age('slash');
    w.take('slash');
    slash(w, early);
  } else useAbilities(w, c);

  if (p.act === 'dash') stepDash(w, way);
  else if (p.act !== 'vault') walk(w, way, c);
  if (p.act === 'slash') stepSlash(w, c);
  else if (p.act === 'hurt' && p.t >= PLAYER.hurt) become(p, 'free');
  if (p.act === 'drink' && p.takes) w.useBelt();
  else if (p.act === 'drink') {
    heal(w, w.sip(), w.brim());
    if (p.t >= FLASK.time) {
      become(p, 'free');
      w.each('drank');
    }
  }
  if (p.act === 'free' || p.act === 'drink') p.angle = angleTo(p, c.aim);
  stepAbility(w, c);
  burn(w);

  p.sinceStamina += STEP;
  if (p.sinceStamina >= STAMINA.delay) p.stamina = Math.min(STAMINA.most, p.stamina + STAMINA.perSecond * STEP);
}

/** Fire doesn't care about armor. Only a dash gets through it unharmed. */
function burn(w: World): void {
  const p = w.player;
  if (p.act !== 'dash' && p.act !== 'vault' && w.burning(p)) p.burns = FIRE.after;
  if (!p.burns) return;
  p.burns = Math.max(0, p.burns - STEP);
  lose(w, FIRE.perSecond * STEP * (w.has('fireproof') ? EFFECTS.fireproof : 1));
}

/** Loses some health, for whatever reason, and dies without any. */
function lose(w: World, lost: number): void {
  const p = w.player;
  if (!w.safe) p.health = Math.max(0, p.health - lost);
  w.each('loses', lost);
  if (p.health > 0) return;
  become(p, 'dead');
  w.tell({ type: 'dead', x: p.x, y: p.y });
}

export function become(p: Player, act: Player['act']): void {
  p.act = act;
  p.t = 0;
}

/** Whether there is anything left to pay with. */
export const canPay = (w: World): boolean => w.player.stamina > 0 || (w.has('blood price') && w.player.health > EFFECTS.bloodPrice);

export function spend(w: World, amount: number): void {
  const p = w.player;
  // Someone who fights on without any breath pays with blood.
  if (amount) p.sinceStamina = 0;
  if (p.stamina <= 0 && amount && w.has('blood price')) return lose(w, Math.min(EFFECTS.bloodPrice, Math.max(0, p.health - 1)));
  p.stamina = Math.max(0, p.stamina - amount);
}

function move(p: Player): void {
  p.x += (p.velocity.x + p.thrust.x) * STEP;
  p.y += (p.velocity.y + p.thrust.y) * STEP;
}

function walk(w: World, way: Vec | null, c: Controls): void {
  const p = w.player;
  if (!c.run || p.stamina >= STAMINA.runAgain) p.tired = false;
  p.running = p.act === 'free' && !!way && c.run && !c.sneak && !p.tired && p.stamina > 0;
  let speed = p.running ? PLAYER.run : c.sneak ? PLAYER.sneak : PLAYER.walk;
  if (p.act === 'slash') speed = Math.min(speed, PLAYER.walk) * SLASH.pace[p.part] * (p.charging ? 0.6 : 1);
  speed *= pace(w);
  if (p.act === 'hurt') speed = 0;
  if (p.act === 'drink') speed *= FLASK.pace;
  if (p.running) {
    spend(w, STAMINA.run * STEP);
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
  const { doubleStep } = EFFECTS;
  const double = p.next === 'double';
  w.each('dashes');
  // Where the combo stands, for those who can go on with it after the dash. A slash that never came doesn't count.
  if (p.act === 'slash') [p.sinceSlash, p.combo] = [0, p.part === 'windup' ? p.combo - 1 : p.combo];
  become(p, 'dash');
  p.paid = (STAMINA.dash + w.kit.dash) * (double ? doubleStep.cost : p.hasty ? doubleStep.hasty : 1);
  spend(w, p.paid);
  if (p.health <= 0) return;
  Object.assign(p, { dashFar: DASH.length * (double ? doubleStep.far : 1), doubled: double, hasty: false, next: null });
  p.struck.clear();
  if (!w.has('unbroken')) p.sinceSlash = 9;
  w.start('dashed', DASH.time + DASH.recovery + EFFECTS.whetted);
  p.t = STEP;
  p.dashAngle = angle;
  p.thrust = { x: 0, y: 0 };
  w.tell({ type: 'dash', x: p.x, y: p.y });
}

/** Whether a dash is still at the point where nothing can touch the player. */
export const untouchable = (p: Player): boolean => p.act === 'dash' && p.t <= DASH.time + STEP / 2;

/** What is pressed during a dash can mean something else than usual. */
function plan(w: World): void {
  const p = w.player;
  if (w.has('first step') && w.wants('slash') && canPay(w)) {
    w.take('slash');
    p.next = 'cut';
  }
  if (!w.has('double step') || p.doubled || !w.wants('dash') || !canPay(w)) return;
  if (p.hasty || p.t < DASH.time - EFFECTS.doubleStep.early) {
    // Too early still dashes again, only for a lot more.
    p.hasty = true;
    w.press('dash');
    return;
  }
  w.take('dash');
  p.next = 'double';
}

function stepDash(w: World, way: Vec | null): void {
  const p = w.player;
  p.noise = Math.max(p.noise, NOISE.dash);
  const [x, y] = [Math.cos(p.dashAngle), Math.sin(p.dashAngle)];
  if (p.t <= DASH.time + STEP / 2) {
    // It starts at one and a half times its average speed and ends at half of it.
    const speed = (p.dashFar / DASH.time) * (1.5 - (p.t - STEP / 2) / DASH.time);
    p.x += x * speed * STEP;
    p.y += y * speed * STEP;
    p.velocity = way ? { x: x * PLAYER.walk, y: y * PLAYER.walk } : { x: 0, y: 0 };
    return;
  }
  if (p.next === 'cut') {
    p.next = null;
    p.sinceDash = 0;
    slash(w, 0, true);
    return;
  }
  approach(p.velocity, (way?.x ?? 0) * PLAYER.walk * 0.5, (way?.y ?? 0) * PLAYER.walk * 0.5, (PLAYER.run / PLAYER.stop) * STEP);
  move(p);
  if (p.t < DASH.time + DASH.recovery) return;
  p.sinceDash = 0;
  become(p, 'free');
}

/** The place of the last slash that a combo can have. */
const last = (w: World): number => w.kit.combo.length - (w.has('overreach') ? 0 : 1);

/** Whether the next slash of the combo can start before this one is over. */
const chains = (w: World): boolean => {
  const p = w.player;
  return p.act === 'slash' && p.part === 'recovery' && p.combo < last(w) && p.t >= p.slash.recovery * SLASH.chain;
};

/** `early` is how long ago it was clicked. */
function slash(w: World, early: number, cut = false): void {
  const p = w.player;
  const { combo } = w.kit;
  const chained = p.act === 'slash';
  const goesOn = (chained || p.sinceSlash <= SLASH.window) && p.combo < last(w);
  const index = cut ? Math.max(0, Math.min(1, combo.length - 2)) : goesOn ? p.combo + 1 : 0;
  // The glint comes when the next one can start.
  const off = (chained ? p.t - p.slash.recovery * SLASH.chain : p.sinceSlash + p.slash.recovery * (1 - SLASH.chain)) - early;
  const swing: Swing = { slash: cut ? BLOWS.cut : (combo[index] ?? BLOWS.overreach), index, goesOn, off, free: false, best: false, at: null };
  w.each('swings', swing);
  Object.assign(p, { slash: swing.slash, combo: swing.index, best: swing.best, free: swing.free, at: swing.at, charging: false, glint: false, part: 'windup' });
  p.side = p.combo % 2 ? -1 : 1;
  p.struck.clear();
  w.swings++;
  become(p, 'slash');
}

/** How far the blade has come, from the start of its arc to the end. */
export const swept = (p: Player, s: Slash = p.slash): number => (p.part === 'windup' ? 0 : p.part === 'active' ? Math.min(1, p.t / s.active) : 1);

function stepSlash(w: World, c: Controls): void {
  const p = w.player;
  const s = p.slash;
  const { drop } = EFFECTS;
  if (p.part === 'windup') {
    p.angle = angleTo(p, p.at ?? c.aim);
    if (p.t < s.windup) return;
    // Held back, it waits for the right moment.
    if (s.finisher && w.has('drop') && c.hold && p.t < drop.longest) {
      if (!p.charging) w.tell({ type: 'charge', x: p.x, y: p.y });
      p.charging = true;
      return;
    }
    p.glint = p.charging && Math.abs(p.t - drop.glint) <= drop.slack;
    p.charging = false;
    p.part = 'active';
    p.t = 0;
    p.paid = p.free ? 0 : s.stamina;
    spend(w, p.paid);
    if (p.health <= 0) return;
    push(p, p.angle, c.move.x || c.move.y || s === BLOWS.riposte ? s.step : s.step * 0.4);
    w.tell({ type: 'swing', combo: p.combo, x: p.x, y: p.y });
    if (s.shots) release(w, p.angle, { ...s.shots, times: 1, finisher: s.finisher, best: p.best, push: s.push, source: 'slash' });
    w.each('cuts', s);
  } else if (p.part === 'active') {
    if (!s.shots) cut(w, s);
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
    strike(w, e, { source: 'slash', finisher: s.finisher, best: p.best, push: s.push });
  }
}

/** How somebody's attack can be answered. */
interface Kind { low?: boolean; heavy?: boolean }

/** An attack reaches the player. Tells whether it is over, because it hit, was dodged or was stopped. */
export function hurtPlayer(w: World, damage: number, angle: number, far: number, by: Enemy | Missile | null = null, kind: Kind = {}): boolean {
  const p = w.player;
  if (p.act === 'dead') return true;
  if (p.act === 'vault' && kind.low) return true;
  const enemy = by && 'kind' in by && !('speed' in by) ? (by as Enemy) : null;
  if (untouchable(p)) {
    if (p.t <= DASH.perfect) {
      w.tell({ type: 'dodge', x: p.x, y: p.y });
      if (by) resolve(w, 'dodge');
      if (by) w.each('dodges', enemy);
    }
    return true;
  }
  if (by) {
    const front = inFront(w, angle);
    const guards = (p.act === 'guard' && p.t <= DEFLECT.window && (front || w.has('full guard'))) || (p.guards > 0 && front);
    if (guards || (p.act === 'reckon' && front && w.has('stand fast'))) {
      if (p.act === 'reckon') p.braced++;
      deflected(w, by, damage, angle, !!kind.heavy);
      return true;
    }
  }
  if (p.mercy > 0) return false;
  const [low, high] = w.kit.guard;
  const windup = p.act === 'slash' && p.part === 'windup';
  const pain = windup && w.has('through the pain');
  const lost = Math.round(damage * (1 - (low + w.random() * (high - low)) / 100) * (pain ? EFFECTS.pain : 1));
  p.mercy = PLAYER.mercy;
  w.lastHurt = w.time;
  if (p.act === 'reckon' || p.act === 'doom' || (p.act === 'made' && p.cast!.slot === 'special')) gather(w, -p.costs / 2);
  gather(w, -RESOLVE.hurt);
  w.stop(HIT_STOP.hurt);
  w.tell({ type: 'hurt', x: p.x, y: p.y, angle, damage: lost });
  const composed = p.act === 'cast' && w.has('composure') && !!enemy && !heavy(enemy);
  if (composed) dim(w);
  const holds = pain || composed || (p.charging && w.has('committed') && !!enemy && !heavy(enemy));
  lose(w, lost);
  w.each('hurt', lost, enemy);
  if ((p as Player).act === 'dead') return true;
  if (holds) return true;
  p.light = p.guards = 0;
  p.velocity = { x: 0, y: 0 };
  p.thrust = { x: 0, y: 0 };
  push(p, angle, far);
  p.sinceSlash = 9;
  p.vault = null;
  p.next = null;
  become(p, 'hurt');
  return true;
}
