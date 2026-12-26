import { ARCANE, BANISH, BLINK, DEATH, NOISE, PRISM, RAY, SLASH, STEP, VAULT } from '../tuning.ts';
import { isBoss } from '../data/enemies.ts';
import { landing, needs, use } from './abilities.ts';
import { around, gather, heavy, recharge, resolve, strike, stun } from './combat.ts';
import type { Enemy } from './enemies.ts';
import { angleTo, clear, distance, rad, turnTo, type Rect, type Vec } from './geometry.ts';
import { become, push, spend } from './player.ts';
import type { Ray } from './wizard-traits.ts';
import type { Controls, World } from './world.ts';

export interface Prism extends Vec { left: number }

/** What the wizard has put into the world, and what waits for his next ray. */
export interface Arcane {
  prisms: Prism[];
  mirror: (Vec & { aim: Vec }) | null;
  rift: (Vec & { left: number }) | null;
  /** Where the last Blink began. */
  back: Vec;
  /** Stars that are lit before the next ray even begins. */
  kept: number;
  /** Seconds until a full ray comes again, and what it was. */
  echo: { left: number; ray: Ray } | null;
  /** Who was hit by the last full rays, and how many of them. */
  stare: { enemy: Enemy | null; count: number };
}
export const newArcane = (): Arcane => ({ prisms: [], mirror: null, rift: null, back: { x: 0, y: 0 }, kept: 0, echo: null, stare: { enemy: null, count: 0 } });

/** How many stars make a full ray. */
export const starsOf = (w: World): number => (w.has('splinter') ? ARCANE.splinter.stars : RAY.stars);
export const isFull = (w: World): boolean => w.player.light >= starsOf(w) - 1e-6;

/** Some stars of the next ray are already lit. */
export function keep(w: World, stars: number): void {
  const p = w.player;
  if (p.act === 'cast') p.light = Math.max(p.light, Math.min(stars, starsOf(w)));
  w.arcane.kept = Math.max(w.on('kept') ? w.arcane.kept : 0, stars);
  w.start('kept', RAY.keeps);
}

/** A hit puts some of them out. */
export function dim(w: World): void {
  const p = w.player;
  p.light = Math.max(0, p.light - ARCANE.composure);
  p.full = 0;
}

// The ray

export function startRay(w: World): void {
  const p = w.player;
  p.light = w.on('kept') ? Math.min(w.arcane.kept, starsOf(w)) : 0;
  p.full = 0;
  w.end('kept');
  if (w.has('primed') && w.on('dashed')) {
    p.light = Math.max(1, p.light);
    w.end('dashed');
  }
  become(p, 'cast');
}

/** What goes on while the wizard is busy. */
export function castWhile(w: World, c: Controls): void {
  const p = w.player;
  if (p.act === 'cast') {
    if (w.arcane.mirror) w.arcane.mirror.aim = { ...c.aim };
    p.angle = angleTo(p, c.aim);
    const most = starsOf(w);
    const before = Math.floor(p.light + 1e-6);
    const stands = !c.move.x && !c.move.y;
    const slower = w.has('monolith') && !(w.has('keystone') && stands) ? ARCANE.monolith.slower : 1;
    p.light = Math.min(most, p.light + (STEP / RAY.star / slower) * (w.on('slipstream') ? 2 : 1));
    const now = Math.floor(p.light + 1e-6);
    if (now > before) w.tell({ type: 'star', count: now, x: p.x, y: p.y });
    if (isFull(w)) p.full += STEP;
    if (now >= 1 && (!c.hold || p.full > RAY.holds)) fire(w);
  } else if (p.act === 'spent') {
    p.angle = angleTo(p, c.aim);
    if (p.t >= p.lands) become(p, 'free');
  } else if (p.act === 'doom') {
    // Right before the end the aim is fixed, like everybody else's.
    if (p.t < DEATH.windup * 0.85) p.angle = angleTo(p, c.aim);
    if (p.t >= DEATH.windup) die(w);
  }
}

/** Lets go of all the stars that are lit. */
export function fire(w: World): void {
  const p = w.player;
  const full = isFull(w);
  const lit = Math.max(1, Math.floor(p.light + 1e-6));
  // A full ray is a full ray, however many stars it takes.
  const at = full ? RAY.stars - 1 : lit - 1;
  const ray: Ray = {
    full, stars: at + 1, times: RAY.times[at] * (full && w.has('splinter') ? ARCANE.splinter.times : 1),
    cost: RAY.cost[at] * (full && w.has('splinter') ? ARCANE.splinter.times : 1), push: RAY.push[at], half: w.has('monolith') ? ARCANE.monolith.half : RAY.half, held: p.full, again: false,
  };
  w.each('fires', ray);
  const { mirror } = w.arcane;
  w.arcane.mirror = null;
  p.paid = ray.cost + (mirror ? ARCANE.mirror.cost : 0);
  spend(w, p.paid);
  p.light = p.full = 0;
  if (p.health <= 0) return;
  p.lands = RAY.recovery;
  become(p, 'spent');
  w.swings++;
  shoot(w, p, p.angle, ray);
  if (mirror) {
    shoot(w, mirror, angleTo(mirror, mirror.aim), { ...ray, again: true, times: ray.times * ARCANE.mirror.times });
    if (full && w.has('looking glass')) place(w, mirror);
  }
  if (full) w.arcane.echo = w.has('echo') ? { left: ARCANE.echo.after, ray: { ...ray, times: ray.times * ARCANE.echo.times, again: true } } : null;
}

/** How far something flies before a wall stops it. */
export function flies(from: Vec, angle: number, reach: number, walls: Rect[]): number {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  let far = reach;
  for (const b of walls) {
    let [t0, t1] = [0, far];
    for (const [at, way, low, high] of [[from.x, dx, b.x, b.x + b.w], [from.y, dy, b.y, b.y + b.h]]) {
      if (Math.abs(way) < 1e-9) {
        if (at <= low || at >= high) t1 = -1;
        continue;
      }
      const [p, q] = [(low - at) / way, (high - at) / way];
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 < t1) far = Math.min(far, t0);
  }
  return far;
}

/** How far along a ray something is, or nothing if it isn't touched. */
function along(from: Vec, angle: number, far: number, half: number, c: Vec, radius: number): number | null {
  const [x, y] = [c.x - from.x, c.y - from.y];
  const d = x * Math.cos(angle) + y * Math.sin(angle);
  const off = Math.abs(y * Math.cos(angle) - x * Math.sin(angle));
  return d > -radius && d < far + radius && off < radius + half ? Math.max(0, d) : null;
}

/** Everybody in the way of a ray, and the prism that it goes into. The nearest come first. */
function meets(w: World, from: Vec, angle: number, reach: number, half: number, used: Prism[]): { far: number; all: { e: Enemy; d: number }[]; prism: Prism | null } {
  let far = flies(from, angle, reach, w.tall);
  let prism: Prism | null = null;
  for (const p of w.arcane.prisms) {
    const d = used.includes(p) ? null : along(from, angle, far, half, p, PRISM.radius);
    if (d !== null && d < far) [far, prism] = [d, p];
  }
  const all = w.awake.filter((e) => w.enemies.includes(e) && !e.under).flatMap((e) => {
    const d = along(from, angle, far, half, e, e.radius);
    return d === null || (prism && d > far) ? [] : [{ e, d }];
  });
  return { far, all: all.sort((a, b) => a.d - b.d), prism };
}

/** Sends a ray on its way. It can go into a prism, and come out of it in other directions. */
function shoot(w: World, from: Vec, angle: number, ray: Ray, used: Prism[] = [], struck = new Set<Enemy>()): void {
  const met = meets(w, from, angle, RAY.reach, ray.half, used);
  const all = met.all.filter(({ e }) => !struck.has(e));
  const first = ray.full ? undefined : all[0];
  const { rift } = w.arcane;
  w.tell({ type: 'ray', x: from.x, y: from.y, angle, reach: first ? first.d : met.far, stars: ray.stars, half: ray.half, split: used.length > 0 });
  (first ? [first] : all).forEach(({ e }, i) => {
    struck.add(e);
    hit(w, e, from, angle, ray, ray.times * (w.has('through and through') ? 1 + ARCANE.through * i : 1), ray.full && !ray.again);
  });
  if (rift && ray.full && w.has('singularity') && along(from, angle, met.far, ray.half, rift, 20) !== null) collapse(w, ARCANE.singularity);
  if (met.prism && !first) refract(w, met.prism, ray, used, struck);
}

function hit(w: World, e: Enemy, from: Vec, angle: number, ray: Ray, times: number, finisher: boolean): void {
  const behind = Math.abs(turnTo(e.angle, angleTo(e, from))) > Math.PI - rad(SLASH.back) / 2;
  const faded = Math.min(1, Math.max(0, (distance(from, e) - RAY.near) / (RAY.reach - RAY.near)));
  strike(w, e, { source: 'ray', finisher, best: ray.full, times: times * (1 - (1 - RAY.afar) * faded), push: ray.push, angle, behind });
}

function refract(w: World, prism: Prism, ray: Ray, used: Prism[], struck: Set<Enemy>): void {
  const seen = [...used, prism];
  const near = w.awake
    .filter((e) => w.enemies.includes(e) && !e.under && !struck.has(e) && distance(e, prism) < PRISM.leaps + e.radius && clear(prism, e, w.tall))
    .sort((a, b) => distance(a, prism) - distance(b, prism))
    .slice(0, PRISM.rays);
  const times = ray.times * PRISM.times;
  for (const e of near) {
    struck.add(e);
    const angle = angleTo(prism, e);
    w.tell({ type: 'ray', x: prism.x, y: prism.y, angle, reach: distance(prism, e), stars: Math.max(1, ray.stars - 1), half: ray.half, split: true });
    hit(w, e, prism, angle, ray, times, false);
  }
  w.each('refracts', near.length);
  if (ray.full && !ray.again && w.has('regrowth')) {
    prism.left += ARCANE.regrowth;
    keep(w, 1);
  }
  const other = w.has('second facet') ? w.arcane.prisms.find((o) => !seen.includes(o) && clear(prism, o, w.tall)) : undefined;
  if (other) shoot(w, prism, angleTo(prism, other), { ...ray, times }, seen, struck);
}

// Banish

/** Somebody who has just attacked is somewhere else now. */
export function banish(w: World, e: Enemy): void {
  const p = w.player;
  const from = { x: e.x, y: e.y };
  if (!isBoss(e.kind)) {
    const angle = angleTo(p, e);
    const far = heavy(e) ? BANISH.heavy : BANISH.far;
    const to = landing(w, e, { x: e.x + Math.cos(angle) * far, y: e.y + Math.sin(angle) * far }, far);
    [e.x, e.y] = [e.px, e.py] = [to.x, to.y];
    e.thrust = { x: 0, y: 0 };
  }
  w.each('banishes', e, from);
  w.tell({ type: 'banish', ...from, to: { x: e.x, y: e.y } });
}

// Blink

/** Whether the way back is still open. */
const returns = (w: World): boolean => w.has('return ticket') && w.on('way back');
export const canBlink = (w: World): boolean => returns(w) || (w.player.rest <= 0 && w.player.stamina > 0);

export function blink(w: World, c: Controls): void {
  const p = w.player;
  const from = { x: p.x, y: p.y };
  const back = returns(w);
  use(w, 'blink');
  // Whoever is about to hit the empty place counts as dodged.
  const { soon, near } = ARCANE.nowhere;
  const dodged = w.has('nowhere') ? w.awake.find((e) => e.act === 'attack' && !e.landed && distance(e, p) < near && (e.part === 'active' || (e.part === 'windup' && e.attack.windup - e.t <= soon))) : undefined;
  const swap = !back && w.arcane.prisms.find((o) => distance(o, c.aim) <= PRISM.radius * 1.6 && distance(o, p) <= BLINK.reach && clear(p, o, w.tall));
  const to = back ? w.arcane.back : landing(w, p, swap || c.aim, BLINK.reach);
  if (swap && distance(to, swap) < 1) {
    if (w.decoy && distance(w.decoy, swap) < 1) Object.assign(w.decoy, from);
    Object.assign(swap, from);
    w.tell({ type: 'prism', ...from });
  }
  [p.x, p.y] = [p.px, p.py] = [to.x, to.y];
  p.thrust = { x: 0, y: 0 };
  p.mercy = Math.max(p.mercy, BLINK.mercy);
  p.noise = Math.max(p.noise, NOISE.walk);
  w.tell({ type: 'blink', ...from, to: { ...to } });
  if (back) w.end('way back');
  else {
    spend(w, BLINK.stamina);
    p.rest = BLINK.rest;
    w.arcane.rift = { ...from, left: BLINK.falls };
    w.arcane.back = from;
    w.start('way back', ARCANE.back);
  }
  if (w.has('slipstream')) w.start('slipstream', ARCANE.slipstream);
  if (dodged) {
    p.rest = 0;
    w.tell({ type: 'dodge', x: p.x, y: p.y });
    resolve(w, 'dodge');
    w.each('dodges', dodged);
  }
}

/** The rift falls in, and takes everybody near it along. */
function collapse(w: World, strong: number): void {
  const { rift } = w.arcane;
  if (!rift) return;
  w.arcane.rift = null;
  const fuel = w.has('supernova') && w.arcane.prisms.find((o) => distance(o, rift) < PRISM.radius);
  if (fuel) {
    w.arcane.prisms = w.arcane.prisms.filter((o) => o !== fuel);
    if (w.decoy && distance(w.decoy, fuel) < 1) w.decoy = null;
    strong *= 2;
  }
  const reach = BLINK.pulls * (w.has('horizon') ? ARCANE.horizon : 1);
  const all = around(w, rift, reach);
  w.tell({ type: 'rift', x: rift.x, y: rift.y, reach });
  for (const e of all) {
    if (strike(w, e, { source: 'rift', times: BLINK.times * strong, push: 0, behind: false })) continue;
    const part = w.has('undertow') ? ARCANE.undertow : BLINK.drags;
    if (!isBoss(e.kind)) push(e, angleTo(e, rift), distance(e, rift) * (heavy(e) ? part * 0.3 : part));
    if (fuel || w.has('undertow')) stun(w, e);
  }
  w.each('collapses', all.length);
}

// Prism

export function grow(w: World, c: Controls): void {
  const p = w.player;
  w.hook.charges--;
  w.hook.hits = 0;
  w.hook.needs = w.kit.hook.hits;
  use(w, 'prism');
  p.angle = angleTo(p, c.aim);
  place(w, landing(w, { x: p.x, y: p.y, radius: PRISM.radius }, c.aim, PRISM.reach));
  become(p, 'throw');
}

export function place(w: World, { x, y }: Vec): void {
  const { prisms } = w.arcane;
  prisms.push({ x, y, left: PRISM.lasts });
  if (prisms.length > (w.has('second facet') ? 2 : 1)) prisms.shift();
  if (w.has('false idol')) w.decoy = { x, y, radius: PRISM.radius, left: ARCANE.idol };
  w.tell({ type: 'prism', x, y });
}

// Death Ray

export function startDeath(w: World): void {
  const p = w.player;
  p.costs = needs(w);
  p.braced = 0;
  use(w, 'death ray');
  become(p, 'doom');
}

function die(w: World): void {
  const p = w.player;
  gather(w, -p.costs);
  p.lands = DEATH.recovery;
  become(p, 'land');
  const { far, all, prism } = meets(w, p, p.angle, DEATH.reach, DEATH.half, []);
  const first = w.has('dust to dust') ? undefined : all[0];
  w.tell({ type: 'ray', x: p.x, y: p.y, angle: p.angle, reach: first ? first.d : far, stars: 6, half: DEATH.half, split: false });
  for (const { e } of first ? [first] : all) dust(w, e, p.angle);
  if (!prism || first || !w.has('white light')) return;
  const near = w.awake.filter((e) => w.enemies.includes(e) && !e.under && distance(e, prism) < PRISM.leaps + e.radius && clear(prism, e, w.tall)).sort((a, b) => distance(a, prism) - distance(b, prism));
  for (const e of near.slice(0, PRISM.rays)) {
    w.tell({ type: 'ray', x: prism.x, y: prism.y, angle: angleTo(prism, e), reach: distance(prism, e), stars: 6, half: DEATH.half, split: true });
    dust(w, e, angleTo(prism, e));
  }
}

function dust(w: World, e: Enemy, angle: number): void {
  const { id, x, y, radius } = e;
  const dead = strike(w, e, { source: 'doom', finisher: true, exactly: isBoss(e.kind) ? DEATH.boss : e.health, push: 0, angle, behind: false });
  if (!dead) return;
  w.tell({ type: 'dust', id, x, y, radius });
  recharge(w);
  if (w.has('dust to dust')) gather(w, ARCANE.dust);
}

/** Whatever goes on by itself. */
export function stepArcane(w: World): void {
  const a = w.arcane;
  const p = w.player;
  if (p.act !== 'cast') a.mirror = null;
  for (const prism of a.prisms) prism.left -= STEP;
  if (a.prisms.some((o) => o.left <= 0)) a.prisms = a.prisms.filter((o) => o.left > 0);
  if (a.rift && (a.rift.left -= STEP) <= 0) collapse(w, 1);
  if (a.echo && (a.echo.left -= STEP) <= 0) {
    const { ray } = a.echo;
    a.echo = null;
    if (p.act !== 'dead') shoot(w, p, p.angle, ray);
  }
}
