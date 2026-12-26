import { Container, Graphics } from 'pixi.js';
import { TAU, type Vec } from '../rules/geometry.ts';
import type { World } from '../rules/world.ts';
import { flies, starsOf } from '../rules/wizard.ts';
import { ARCANE, BLINK, DEATH, PRISM, RAY } from '../tuning.ts';

export const VIOLET = 0xb06bff;
export const PALE = 0xead4ff;
const DEEP = 0x6a2bd9;
const WHITE = 0xffffff;
const TEAL = 0x7fe8dc;

/** A ray that has just been fired. It is only light by now. */
interface Beam { x: number; y: number; angle: number; reach: number; stars: number; half: number; split: boolean; t: number; lasts: number; seed: number }

/** A star with four points, like the crystals above the tower. */
function star(g: Graphics, x: number, y: number, r: number, turn = 0): Graphics {
  const points: number[] = [];
  for (let i = 0; i < 8; i++) {
    const [a, far] = [turn + (i * TAU) / 8, i % 2 ? r * 0.36 : r];
    points.push(x + Math.cos(a) * far, y + Math.sin(a) * far);
  }
  return g.poly(points);
}

const noise = (seed: number): number => {
  const s = Math.sin(seed * 127.1) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/** Everything that the wizard puts into the world. All of it is light, so it only ever adds to what is there. */
export class Arcane {
  /** Lies on the floor, below everybody. */
  readonly under = new Container();
  readonly over = new Container();
  #floor = new Graphics();
  #light = new Graphics({ blendMode: 'add' });
  #crystals = new Graphics();
  #beams: Beam[] = [];
  #time = 0;
  /** How bright each star over his head is. */
  #lit: number[] = [];
  /** How large each prism has grown. */
  #grown = new WeakMap<object, number>();

  constructor() {
    this.under.addChild(this.#floor);
    this.over.addChild(this.#crystals, this.#light);
  }

  clear(): void {
    this.#beams = [];
    this.#lit = [];
    for (const g of [this.#floor, this.#light, this.#crystals]) g.clear();
  }

  ray(b: Omit<Beam, 't' | 'lasts' | 'seed'>): void {
    this.#beams.push({ ...b, t: 0, lasts: b.stars > 5 ? 0.62 : b.stars === 5 ? 0.3 : 0.16, seed: Math.random() * 99 });
  }

  draw(w: World, at: Vec, dt: number): void {
    if (w.kit.class.abilities.slash !== 'ray' && w.kit.class.abilities.move !== 'blink') return;
    this.#time += dt;
    for (const g of [this.#floor, this.#light, this.#crystals]) g.clear();
    this.#prisms(w, dt);
    this.#rift(w);
    this.#aim(w, at);
    const mirror = w.arcane.mirror;
    if (mirror) {
      const angle = Math.atan2(mirror.aim.y - mirror.y, mirror.aim.x - mirror.x);
      const reach = flies(mirror, angle, RAY.reach, w.tall);
      this.#light.circle(mirror.x, mirror.y, 15).stroke({ color: TEAL, width: 2 });
      star(this.#light, mirror.x, mirror.y, 11, this.#time).fill(TEAL);
      this.#light.moveTo(mirror.x, mirror.y).lineTo(mirror.x + Math.cos(angle) * reach, mirror.y + Math.sin(angle) * reach).stroke({ width: 1.5, color: TEAL, alpha: 0.6 });
    }
    this.#stars(w, at, dt);
    this.#beams = this.#beams.filter((b) => {
      b.t += dt;
      if (b.t < b.lasts) this.#beam(b);
      return b.t < b.lasts;
    });
  }

  /** A line that jumps from side to side, like lightning. */
  #bolt(from: Vec, to: Vec, wide: number, seed: number, color: number, width: number, alpha: number): void {
    const far = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const steps = Math.max(2, Math.round(far / 22));
    const [nx, ny] = [-(to.y - from.y) / far, (to.x - from.x) / far];
    this.#light.moveTo(from.x, from.y);
    for (let i = 1; i <= steps; i++) {
      const off = i === steps ? 0 : noise(seed + i) * wide;
      this.#light.lineTo(from.x + ((to.x - from.x) * i) / steps + nx * off, from.y + ((to.y - from.y) * i) / steps + ny * off);
    }
    this.#light.stroke({ color, width, alpha, cap: 'round', join: 'round' });
  }

  #beam(b: Beam): void {
    const fade = 1 - b.t / b.lasts;
    const death = b.stars > 5;
    const [cos, sin] = [Math.cos(b.angle), Math.sin(b.angle)];
    // It begins at the crystal of the staff, or in the middle of a prism.
    const start = b.split ? 0 : Math.min(40, b.reach * 0.6);
    const [from, to] = [{ x: b.x + cos * start, y: b.y + sin * start }, { x: b.x + cos * b.reach, y: b.y + sin * b.reach }];
    // Full at first, and then thinner and thinner.
    const thick = b.half * (0.35 + b.stars * 0.13) * (death ? 1.5 + 0.25 * Math.sin(b.t * 90) : 1) * fade ** 0.6;
    const line = (width: number, color: number, alpha: number): void => void this.#light.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color, width, alpha: alpha * fade, cap: 'round' });
    line(thick * 7, DEEP, 0.16);
    line(thick * 3.6, VIOLET, 0.42);
    line(thick * 1.9, PALE, 0.8);
    line(Math.max(1.2, thick * 0.8), WHITE, 1);
    const flicker = Math.floor(b.t * 30);
    for (let i = 0; i < (death ? 4 : b.stars === 5 ? 2 : 0); i++) this.#bolt(from, to, thick * (death ? 2.4 : 2.1), b.seed + i * 40 + flicker * 7, i % 2 ? PALE : VIOLET, 1.6, 0.8 * fade);
    this.#light.circle(to.x, to.y, thick * 2.2).fill({ color: PALE, alpha: 0.6 * fade });
    if (!b.split) star(this.#light, from.x, from.y, thick * 3.4, b.t * 9).fill({ color: WHITE, alpha: fade });
  }

  /** Five stars over his head, with lightning from one to the next, like on top of his tower. */
  #stars(w: World, at: Vec, dt: number): void {
    const p = w.player;
    const most = starsOf(w);
    const doom = p.act === 'doom' ? Math.min(1, p.t / DEATH.windup) : 0;
    const light = p.act === 'cast' ? p.light : doom ? doom * most * 1.4 : w.on('kept') && p.act !== 'dead' ? Math.min(most, w.arcane.kept) : 0;
    const waits = p.act !== 'cast' && !doom;
    const full = p.act === 'cast' && light >= most - 1e-6;
    const places = Array.from({ length: most }, (_, i): Vec => {
      const a = -TAU / 4 + (i - (most - 1) / 2) * 0.52;
      const r = 33 + (full ? Math.sin(this.#time * 40 + i) * 0.8 : 0);
      return { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r };
    });
    places.forEach(({ x, y }, i) => {
      const want = Math.min(1, Math.max(0, light - i));
      const lit = (this.#lit[i] = want > (this.#lit[i] ?? 0) ? want : Math.max(want, (this.#lit[i] ?? 0) - dt * 7));
      if (lit <= 0) return;
      const done = lit >= 1;
      const alpha = waits ? 0.45 + 0.2 * Math.sin(this.#time * 8) : 1;
      this.#light.circle(x, y, done ? 10 : 6).fill({ color: VIOLET, alpha: 0.28 * lit * alpha });
      star(this.#light, x, y, (done ? 6.4 : 1.5 + 3.4 * lit) * (full ? 1.12 : 1), full ? this.#time * 3 : 0).fill({ color: done ? PALE : VIOLET, alpha: (0.35 + 0.65 * lit) * alpha });
      if (done && i && !waits) this.#bolt(places[i - 1], { x, y }, 3.4, Math.floor(this.#time * 24) * 13 + i * 5, full ? WHITE : VIOLET, 1.5, 0.85);
    });
    // Right now it would be at its strongest.
    if (full && w.has('lens') && p.full <= ARCANE.lens.slack) for (const { x, y } of places) star(this.#light, x, y, 12).fill({ color: WHITE, alpha: 0.7 });
  }

  /** Where the ray would go. */
  #aim(w: World, at: Vec): void {
    const p = w.player;
    if (p.act !== 'cast' && p.act !== 'doom') return;
    const doom = p.act === 'doom';
    const t = doom ? Math.min(1, p.t / DEATH.windup) : p.light / starsOf(w);
    const far = flies(p, p.angle, doom ? DEATH.reach : RAY.reach, w.tall);
    const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
    for (let d = 52; d < far; d += doom ? 13 : 17) this.#floor.circle(at.x + cos * d, at.y + sin * d, doom ? 1.2 + 1.8 * t : 1.3).fill({ color: VIOLET, alpha: (0.12 + 0.5 * t) * (1 - (d / far) * 0.55) });
    if (!doom) return;
    // Everything around is drawn into the staff.
    const tip = { x: at.x + cos * 44, y: at.y + sin * 44 };
    this.#light.circle(tip.x, tip.y, 5 + 11 * t).fill({ color: VIOLET, alpha: 0.5 });
    this.#light.circle(tip.x, tip.y, 2 + 7 * t).fill({ color: WHITE, alpha: 0.9 });
    for (let i = 0; i < 7; i++) {
      const [a, r] = [(i * TAU) / 7 + this.#time * 2, 66 * (1 - ((this.#time * 2.4 + i * 0.37) % 1))];
      this.#light.moveTo(tip.x + Math.cos(a) * r, tip.y + Math.sin(a) * r).lineTo(tip.x + Math.cos(a) * r * 0.72, tip.y + Math.sin(a) * r * 0.72).stroke({ color: PALE, width: 1.6, alpha: 0.75 * t, cap: 'round' });
    }
  }

  #prisms(w: World, dt: number): void {
    const g = this.#crystals;
    for (const p of w.arcane.prisms) {
      const grown = Math.min(1, (this.#grown.get(p) ?? 0) + dt * 6);
      this.#grown.set(p, grown);
      // It springs out of the ground, and trembles before it goes.
      const size = grown * (1 + 0.35 * Math.sin(grown * Math.PI)) * Math.min(1, p.left * 3);
      const x = p.x + (p.left < 1.2 ? Math.sin(this.#time * 60) : 0);
      const y = p.y;
      const [a, b] = [9.5 * size, 21 * size];
      this.#floor.circle(x, y, 46).fill({ color: VIOLET, alpha: 0.05 + 0.02 * Math.sin(this.#time * 5) });
      this.#floor.ellipse(x, y + b * 0.62, a * 1.5, a * 0.55).fill({ color: 0x000000, alpha: 0.5 });
      for (const [side, tall] of [[-1, 0.5], [1, 0.62]]) g.poly([x + side * a * 1.05, y + b * 0.72 - b * tall * 1.3, x + side * a * 1.6, y + b * 0.3, x + side * a * 1.1, y + b * 0.74, x + side * a * 0.5, y + b * 0.3]).fill(side < 0 ? 0x8d53d9 : 0x5a2f9c);
      g.poly([x, y - b, x + a, y - b * 0.4, x + a, y + b * 0.42, x, y + b * 0.8]).fill(0x6d36c2);
      g.poly([x, y - b, x - a, y - b * 0.4, x - a, y + b * 0.42, x, y + b * 0.8]).fill(0xb47af2);
      g.poly([x, y - b, x + a, y - b * 0.4, x, y - b * 0.16, x - a, y - b * 0.4]).fill(0xf0deff);
      this.#light.circle(x, y, 24 * size).fill({ color: VIOLET, alpha: 0.16 });
    }
  }

  /** A hole in the air that gets smaller, and a ring as wide as it will reach. */
  #rift(w: World): void {
    const r = w.arcane.rift;
    if (!r) return;
    const t = 1 - r.left / BLINK.falls;
    const reach = BLINK.pulls * (w.has('horizon') ? ARCANE.horizon : 1);
    this.#floor.circle(r.x, r.y, reach).fill({ color: TEAL, alpha: 0.03 + 0.04 * t }).stroke({ color: TEAL, width: 1.2, alpha: 0.2 + 0.4 * t });
    this.#floor.circle(r.x, r.y, 17 * (1 - t * 0.5)).fill(0x050208);
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i <= 14; i++) {
        const far = (i / 14) * reach * 0.75 * (1 - t * 0.6);
        const a = (arm * TAU) / 3 - this.#time * 7 + i * 0.28;
        const [x, y] = [r.x + Math.cos(a) * (15 + far), r.y + Math.sin(a) * (15 + far)];
        if (i) this.#light.lineTo(x, y);
        else this.#light.moveTo(x, y);
      }
      this.#light.stroke({ color: arm ? VIOLET : TEAL, width: 2, alpha: 0.6, cap: 'round' });
    }
    this.#light.circle(r.x, r.y, 17 * (1 - t * 0.5)).stroke({ color: PALE, width: 2, alpha: 0.9 });
  }
}
