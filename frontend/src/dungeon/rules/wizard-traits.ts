import { ARCANE, PLAYER, PRISM } from '../tuning.ts';
import { isBoss } from '../data/enemies.ts';
import { around, heavy, stun } from './combat.ts';
import { angleTo, distance } from './geometry.ts';
import { push } from './player.ts';
import type { Hooks } from './traits.ts';
import { fire, isFull, keep, place } from './wizard.ts';

/** A ray that is about to leave. Traits can change it. */
export interface Ray {
  full: boolean;
  stars: number;
  times: number;
  cost: number;
  push: number;
  /** Half of how wide it is. */
  half: number;
  /** For how long all of its stars were lit. */
  held: number;
  /** It is only the echo of another one. */
  again: boolean;
}

const hooks = <T extends Record<string, Hooks>>(all: T): T => all;
const dodged = { dodges: (w) => keep(w, ARCANE.afterglow), banishes: (w) => keep(w, ARCANE.afterglow) } satisfies Hooks;

/** Everything that the wizard's items and nodes can do. Whatever is empty is asked for where it matters. */
export const WIZARD = hooks({
  // Staffs
  residue: {
    fires(w, ray) {
      if (ray.full) w.start('residue', ARCANE.residue);
      else if (ray.stars <= 2 && w.on('residue')) ray.cost = 0;
    },
  },
  echo: {},
  monolith: {},
  keystone: {},
  splinter: {},
  regrowth: {},

  // Robes
  composure: {},
  backlash: {
    hurt(w, _lost, by) {
      const p = w.player;
      if (!by || p.act !== 'cast' || !isFull(w)) return;
      p.angle = angleTo(p, by);
      fire(w);
    },
  },
  anchor: { banishes: (w, _e, from) => place(w, from) },
  collision: {
    banishes(w, e) {
      if (isBoss(e.kind)) return;
      const other = w.awake
        .filter((o) => o !== e && !o.under && w.enemies.includes(o) && distance(o, e) < ARCANE.collision)
        .sort((a, b) => distance(a, e) - distance(b, e))[0];
      if (!other) return;
      const angle = angleTo(other, e);
      const far = other.radius + e.radius;
      [e.x, e.y] = [e.px, e.py] = [other.x + Math.cos(angle) * far, other.y + Math.sin(angle) * far];
      stun(w, other);
    },
  },

  // Rings
  primed: {},
  cascade: {
    kills(w, _e, hit) {
      if (hit?.source === 'ray') w.player.rest = Math.max(0, w.player.rest - ARCANE.cascade);
    },
  },
  horizon: {},
  singularity: {},

  // Nodes
  'looking glass': {},
  supernova: {},
  'first light': {
    dashes(w) {
      if (w.player.act === 'cast') keep(w, w.player.light);
    },
  },
  afterglow: dodged,
  recoil: {
    fires(w, ray) {
      if (!ray.full) return;
      push(w.player, w.player.angle + Math.PI, ARCANE.recoil.far);
      w.player.mercy = Math.max(w.player.mercy, ARCANE.recoil.mercy);
    },
  },
  'liquid light': { drank: (w) => keep(w, Infinity) },
  'borrowed time': {
    kills(w, _e, hit) {
      const p = w.player;
      if (hit?.source !== 'ray' || !hit.finisher) return;
      p.stamina = Math.min(w.kit.stamina, p.stamina + p.paid);
      // One ray gives it back once, however many it kills.
      p.paid = 0;
    },
  },

  slipstream: {},
  undertow: {},
  'return ticket': {},
  nowhere: {},

  'second facet': {},
  shatter: {
    step(w) {
      const p = w.player;
      if (p.act !== 'dash') return;
      const prism = w.arcane.prisms.find((o) => distance(o, p) < PRISM.radius + PLAYER.radius);
      if (!prism) return;
      w.arcane.prisms = w.arcane.prisms.filter((o) => o !== prism);
      w.tell({ type: 'shatter', x: prism.x, y: prism.y, reach: ARCANE.shatter });
      for (const e of around(w, prism, ARCANE.shatter)) stun(w, e, heavy(e) ? undefined : 1.4);
    },
  },
  'false idol': {},
  'white light': {},

  lens: {
    fires(_w, ray) {
      if (ray.full && ray.held <= ARCANE.lens.slack) ray.times *= ARCANE.lens.times;
    },
  },
  staredown: {
    deals(w, hit) {
      if (hit.source !== 'ray' || !hit.finisher) return;
      const { stare } = w.arcane;
      if (stare.enemy !== hit.enemy) [stare.enemy, stare.count] = [hit.enemy, 0];
      hit.times *= Math.min(ARCANE.stare.most, 1 + ARCANE.stare.more * stare.count);
      stare.count++;
    },
  },
  'through and through': {},
  'dust to dust': {},
});
