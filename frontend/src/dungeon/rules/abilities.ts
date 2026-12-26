import type { AbilityId, AbilitySlot } from '../data/abilities.ts';
import { BLOWS, DEATH, DEFLECT, EFFECTS, HOOK, NOISE, RAY, RECKONING, RESOLVE, STEP, STUN, VAULT } from '../tuning.ts';
import { around, gather, heavy, recharge, resolve, strike, stun } from './combat.ts';
import type { Enemy } from './enemies.ts';
import { angleTo, clamp, clear, distance, rad, turnTo, type Vec } from './geometry.ts';
import { castOn } from './made/cast.ts';
import { slam } from './made/engine.ts';
import type { Missile } from './boss.ts';
import { become, push, spend } from './player.ts';
import { banish, castWhile, blink, canBlink, grow, startDeath } from './wizard.ts';
import type { Controls, World } from './world.ts';

export const SLOT_ORDER = ['defend', 'move', 'ranged', 'special'] as const satisfies AbilitySlot[];

/** The chain, while it is out. */
export interface Hook extends Vec {
  state: 'flies' | 'pulls' | 'sticks';
  px: number;
  py: number;
  angle: number;
  /** How far it has flown, or how long it has pulled or stuck. */
  gone: number;
  enemy: Enemy | null;
  /** Those who were knocked over on the way. */
  over: Set<number>;
}

export interface Ability {
  /** Whether it would do anything right now. */
  ready: (w: World) => boolean;
  start: (w: World, c: Controls) => void;
}

/** Only from standing, walking, or the end of a slash. */
export const loose = (w: World): boolean => {
  const p = w.player;
  return p.act === 'free' || p.act === 'cast' || p.act === 'spent' || (p.act === 'slash' && p.part === 'recovery' && p.slash !== BLOWS.overreach);
};

/** Tells whether this one follows a different one, and remembers it. */
export function use(w: World, id: AbilityId): boolean {
  const other = w.lastAbility !== null && w.lastAbility !== id;
  w.lastAbility = id;
  w.start('ability', EFFECTS.fluent + VAULT.time);
  return other && w.has('variety');
}

export const needs = (w: World): number =>
  w.has('hollow') ? EFFECTS.crown.needs : w.has('variety') && w.lastAbility !== null && w.lastAbility !== 'reckoning' ? EFFECTS.variety.resolve : RECKONING.needs;

/** Those that sit in a slot of their own. The first slot is about holding and clicking, and works differently. */
type Slotted = Exclude<AbilityId, 'slash' | 'ray'>;

const guard = (id: Slotted): Ability => ({
  ready: (w) => loose(w) && w.player.stamina > 0,
  start(w, c) {
    const p = w.player;
    p.angle = angleTo(p, c.aim);
    p.cheap = use(w, id);
    p.guarded = 0;
    become(p, 'guard');
    w.tell({ type: 'guard', x: p.x, y: p.y });
  },
});

export const RULES: Record<Slotted, Ability> = {
  deflect: guard('deflect'),
  vault: {
    ready: (w) => loose(w) && (w.on('second wind') || (w.player.rest <= 0 && w.player.stamina > 0)),
    start(w, c) {
      const p = w.player;
      const cheap = use(w, 'vault');
      if (w.on('second wind')) w.end('second wind');
      else {
        spend(w, VAULT.stamina * (cheap ? EFFECTS.variety.part : 1));
        p.rest = VAULT.rest * (cheap ? EFFECTS.variety.part : 1);
      }
      const { hook } = w;
      const caught = w.has('meet halfway') && hook.out?.state === 'pulls' ? hook.out.enemy : null;
      const to = caught ? { x: (p.x + caught.x) / 2, y: (p.y + caught.y) / 2 } : c.aim;
      vault(w, to, { wide: !!caught, plunge: false });
      if (!caught) return;
      hook.out = null;
      stun(w, caught, VAULT.time + HOOK.stun);
      caught.marks.pulled = EFFECTS.leash.lasts;
      p.vault!.meets = caught;
    },
  },
  hook: {
    ready: (w) => (w.hook.out?.state === 'sticks' && w.player.act !== 'hurt') || (loose(w) && !w.hook.out && w.hook.charges > 0),
    start(w, c) {
      const p = w.player;
      const { hook } = w;
      if (hook.out) return pull(w, hook.out);
      hook.charges--;
      hook.hits = 0;
      hook.needs = Math.ceil(w.kit.hook.hits * (use(w, 'hook') ? EFFECTS.variety.part : 1));
      p.angle = angleTo(p, c.aim);
      hook.out = { state: 'flies', x: p.x, y: p.y, px: p.x, py: p.y, angle: p.angle, gone: 0, enemy: null, over: new Set() };
      become(p, 'throw');
      w.tell({ type: 'throw', x: p.x, y: p.y });
    },
  },
  reckoning: {
    ready: (w) => loose(w) && w.player.resolve >= needs(w),
    start(w) {
      const p = w.player;
      p.costs = needs(w);
      p.braced = 0;
      use(w, 'reckoning');
      become(p, 'reckon');
    },
  },
  banish: {
    ready: (w) => loose(w) && w.player.stamina > 0 && !w.arcane.mirror,
    start(w, c) {
      const p = w.player;
      if (p.act !== 'cast') return guard('banish').start(w, c);
      use(w, 'banish');
      w.arcane.mirror = { x: p.x, y: p.y, aim: { ...c.aim } };
      w.tell({ type: 'prism', x: p.x, y: p.y });
    },
  },
  blink: { ready: (w) => loose(w) && canBlink(w), start: blink },
  prism: { ready: (w) => loose(w) && w.hook.charges > 0, start: grow },
  'death ray': { ready: (w) => loose(w) && w.player.resolve >= needs(w), start: startDeath },
};

/** Starts whatever was pressed and is ready. */
export function useAbilities(w: World, c: Controls): void {
  for (const slot of SLOT_ORDER) {
    const id = w.kit.class.abilities[slot] as Slotted;
    if (!w.wants(slot) || w.kit.level < w.kit.class.levels[slot] || !RULES[id].ready(w)) continue;
    w.take(slot);
    RULES[id].start(w, c);
    w.each('uses', slot);
    return;
  }
}

/** What goes on while the player is busy with one of them. */
export function stepAbility(w: World, c: Controls): void {
  const p = w.player;
  if (p.act === 'guard') {
    if (p.t <= DEFLECT.window) p.angle = angleTo(p, c.aim);
    else if (p.guarded) become(p, 'free');
    else if (p.t - STEP <= DEFLECT.window) {
      p.stamina = Math.max(0, p.stamina - DEFLECT.misses * (p.cheap ? EFFECTS.variety.part : 1));
      w.each('misses');
    } else if (p.t >= DEFLECT.window + DEFLECT.open) become(p, 'free');
  } else if (p.act === 'throw') {
    if (p.t >= HOOK.throw) become(p, 'free');
  } else if (p.act === 'vault') fly(w, c);
  else if (p.act === 'land') {
    if (p.t >= p.lands) become(p, 'free');
  } else if (p.act === 'reckon') {
    p.angle = angleTo(p, c.aim);
    if (p.t >= RECKONING.windup) sweep(w);
  } else if (p.act === 'made') castOn(w, c);
  else castWhile(w, c);
}

// Deflect

/** Whether something from this direction would be stopped by the sword. `angle` is where it pushes. */
export const inFront = (w: World, angle: number): boolean => Math.abs(turnTo(w.player.angle, angle + Math.PI)) <= rad(DEFLECT.arc) / 2;

export function deflected(w: World, by: Enemy | Missile, damage: number, angle: number, strong: boolean): void {
  const p = w.player;
  p.stamina = Math.min(w.kit.stamina, p.stamina + DEFLECT.gives);
  if ('speed' in by) {
    // It goes back to where it came from.
    const from = w.enemies.includes(by.from) ? by.from : null;
    Object.assign(by, { angle: from ? angleTo(by, from) : by.angle + Math.PI, back: true, landed: false, speed: by.speed * 1.25 });
  } else {
    stun(w, by, (heavy(by) ? STUN.heavy : STUN.light) * (strong ? 0.5 : 1));
    by.marks.deflected = 1;
    if (w.kit.class.abilities.defend === 'banish') banish(w, by);
  }
  if (strong) push(p, angle, DEFLECT.back);
  p.sinceSlash = 9;
  p.guarded++;
  w.start('riposte', EFFECTS.riposte);
  w.start('ability', EFFECTS.fluent);
  resolve(w, 'deflect');
  if (p.act === 'guard' && !w.has('full guard')) become(p, 'free');
  w.tell({ type: 'deflect', x: p.x + Math.cos(angle + Math.PI) * p.radius, y: p.y + Math.sin(angle + Math.PI) * p.radius, angle });
  w.each('deflects', 'speed' in by ? null : by, damage);
}

// Vault

export interface Flight {
  from: Vec;
  to: Vec;
  plunge: boolean;
  sweep: boolean;
  wide: boolean;
  over: Set<number>;
  /** Who is met in the air. */
  meets: Enemy | null;
  /** What comes down with whoever lands, if that is a made one. */
  strikes?: { times: number; wide: number };
}

/** As far as it goes toward some point without a house in the way, and not into a basket. */
export function landing(w: World, from: Vec & { radius: number }, aim: Vec, reach: number): Vec {
  const angle = angleTo(from, aim);
  const at = (d: number): Vec => ({ x: from.x + Math.cos(angle) * d, y: from.y + Math.sin(angle) * d });
  const free = (d: number): boolean => clear(from, at(d), w.tall, from.radius) && !w.walls.some((b) => {
    const to = at(d);
    return Math.hypot(to.x - clamp(to.x, b.x, b.x + b.w), to.y - clamp(to.y, b.y, b.y + b.h)) < from.radius;
  });
  let far = Math.min(reach, distance(from, aim));
  while (far > 0 && !free(far)) far -= 6;
  return at(Math.max(0, far));
}

export function vault(w: World, aim: Vec, how: { wide: boolean; plunge: boolean; strikes?: Flight['strikes'] }, reach = VAULT.reach): void {
  const p = w.player;
  p.vault = { from: { x: p.x, y: p.y }, to: landing(w, p, aim, reach), sweep: false, over: new Set(), meets: null, ...how };
  p.velocity = { x: 0, y: 0 };
  p.thrust = { x: 0, y: 0 };
  p.sinceSlash = 9;
  become(p, 'vault');
  w.tell({ type: 'vault', x: p.x, y: p.y });
}

function fly(w: World, c: Controls): void {
  const p = w.player;
  const v = p.vault!;
  const t = Math.min(1, p.t / VAULT.time);
  p.x = v.from.x + (v.to.x - v.from.x) * t;
  p.y = v.from.y + (v.to.y - v.from.y) * t;
  p.angle = angleTo(p, c.aim);
  if (v.meets) Object.assign(v.meets, { x: v.meets.x + (v.to.x - v.meets.x) * 0.06, y: v.meets.y + (v.to.y + 16 - v.meets.y) * 0.06 });
  for (const e of w.awake) {
    if (e.under || v.over.has(e.id) || distance(e, p) > e.radius + p.radius) continue;
    v.over.add(e.id);
    e.marks.dazzled = VAULT.time - p.t + VAULT.dazzles;
    w.each('over', e);
  }
  if (w.take('slash')) v.plunge = true;
  if (w.kit.class.abilities.special === 'reckoning' && w.kit.level >= w.kit.class.levels.special && p.resolve >= needs(w) && w.take('special')) v.sweep = true;
  if (t < 1) return;
  p.lands = VAULT.lands;
  p.noise = Math.max(p.noise, NOISE.walk);
  p.vault = null;
  become(p, 'land');
  w.start('ability', EFFECTS.fluent);
  w.tell({ type: 'land', x: p.x, y: p.y, hard: v.plunge || v.sweep });
  if (v.strikes?.times) slam(w, p, v.strikes.wide, v.strikes.times, 'ability', true);
  if (v.sweep) {
    p.costs = needs(w);
    p.braced = 0;
    w.lastAbility = 'reckoning';
    sweep(w);
  } else if (v.plunge) {
    const all = around(w, p, VAULT.plunge * (v.wide ? EFFECTS.meet : 1));
    const stunned = all.some((e) => e.stunned > 0);
    for (const e of all) strike(w, e, { source: 'plunge', finisher: true, push: VAULT.push });
    if (stunned) p.rest = 0;
    w.tell({ type: 'plunge', x: p.x, y: p.y, reach: VAULT.plunge * (v.wide ? EFFECTS.meet : 1) });
    w.each('plunges');
  }
}

// Chain hook

export function stepHook(w: World): void {
  const h = w.hook.out;
  if (!h) return;
  const p = w.player;
  [h.px, h.py] = [h.x, h.y];
  if (p.act === 'dead' || (h.enemy && !w.enemies.includes(h.enemy))) {
    w.hook.out = null;
    return;
  }
  if (h.state === 'flies') {
    h.gone += HOOK.speed * STEP;
    h.x += Math.cos(h.angle) * HOOK.speed * STEP;
    h.y += Math.sin(h.angle) * HOOK.speed * STEP;
    const e = w.awake.find((o) => w.enemies.includes(o) && !o.under && distance(o, h) < o.radius + 8);
    if (e) return caught(w, h, e);
    const stopped = w.tall.some((b) => h.x > b.x && h.x < b.x + b.w && h.y > b.y && h.y < b.y + b.h);
    if (stopped || h.gone > w.kit.hook.reach) w.hook.out = null;
    return;
  }
  const e = h.enemy!;
  h.gone += STEP;
  if (h.state === 'sticks') {
    [h.x, h.y] = [e.x, e.y];
    if (h.gone > HOOK.stays) w.hook.out = null;
    return;
  }
  // It comes to the feet of the player, wherever they are by then.
  const angle = angleTo(p, e);
  const end = { x: p.x + Math.cos(angle) * (p.radius + e.radius + 6), y: p.y + Math.sin(angle) * (p.radius + e.radius + 6) };
  const left = Math.max(STEP, HOOK.pull - h.gone);
  e.x += (end.x - e.x) * Math.min(1, STEP / left);
  e.y += (end.y - e.y) * Math.min(1, STEP / left);
  [h.x, h.y] = [e.x, e.y];
  w.each('pulling', e, h);
  if (h.gone < HOOK.pull) return;
  w.hook.out = null;
  e.marks.pulled = EFFECTS.leash.lasts;
}

function caught(w: World, h: Hook, e: Enemy): void {
  if (strike(w, e, { source: 'hook', exactly: HOOK.damage, push: 0, behind: false })) {
    w.hook.out = null;
    return;
  }
  [h.x, h.y, h.enemy, h.gone] = [e.x, e.y, e, 0];
  h.state = heavy(e) ? 'sticks' : 'pulls';
  if (h.state === 'pulls') {
    stun(w, e, HOOK.pull + HOOK.stun);
    e.marks.hooked = 60;
  }
  w.tell({ type: 'caught', x: e.x, y: e.y });
}

/** Whether a pull would make somebody heavy stumble right now. */
export const stumbles = (e: Enemy): boolean =>
  e.stunned > 0 || e.act === 'flinch' || (e.act === 'attack' && e.part === 'recovery' && !e.landed) || lifted(e);
/** Whether one of his feet is in the air. */
export const lifted = (e: Enemy): boolean => e.act === 'free' && Math.hypot(e.velocity.x, e.velocity.y) > 30 && e.stride < HOOK.lifted;

function pull(w: World, h: Hook): void {
  const p = w.player;
  const e = h.enemy!;
  const good = stumbles(e);
  w.hook.out = null;
  w.tell({ type: 'pull', x: e.x, y: e.y, good });
  if (!good) return;
  w.count.pulls = (w.count.pulls ?? 0) + 1;
  stun(w, e);
  e.marks.pulled = EFFECTS.leash.lasts;
  w.start('ability', EFFECTS.fluent);
  if (!w.has('reel in') || p.act === 'dead') return;
  const far = Math.max(0, distance(p, e) - e.radius - p.radius - EFFECTS.reelIn / 2);
  const angle = angleTo(p, e);
  vault(w, { x: p.x + Math.cos(angle) * far, y: p.y + Math.sin(angle) * far }, { wide: false, plunge: true });
}

// Reckoning

function sweep(w: World): void {
  const p = w.player;
  gather(w, -p.costs);
  p.lands = RECKONING.recovery;
  become(p, 'land');
  w.tell({ type: 'reckoning', x: p.x, y: p.y, reach: RECKONING.reach });
  const finishers = RECKONING.finishers + EFFECTS.standFast * p.braced;
  for (const e of around(w, p, RECKONING.reach)) {
    const dead = strike(w, e, { source: 'reckoning', finisher: true, times: finishers * (e.stunned > 0 ? RECKONING.stunned : 1), push: RECKONING.push });
    if (dead) recharge(w);
  }
}

/** Slows the player down while they get ready, or doesn't let them walk at all. */
export function pace(w: World): number {
  const { act } = w.player;
  if (act === 'cast' || act === 'spent') return RAY.pace;
  if (act === 'doom') return DEATH.pace;
  if (act === 'made') return w.player.cast!.data.pace;
  return act === 'reckon' ? RECKONING.pace : act === 'guard' ? 0.35 : act === 'throw' ? 0.5 : act === 'land' ? 0 : 1;
}

/** The bar drains once nobody has been after the player for a while. */
export function calmDown(w: World): void {
  const p = w.player;
  if (w.awake.some((e) => e.mood === 'hunting')) w.sinceFight = 0;
  else w.sinceFight += STEP;
  if (w.sinceFight > RESOLVE.calm) gather(w, -RESOLVE.drains * STEP);
  if (p.rest > 0) p.rest = Math.max(0, p.rest - STEP);
}

