import { STEP } from '../../tuning.ts';
import { strike, type Source } from '../combat.ts';
import { distance, rad, type Vec } from '../geometry.ts';
import type { World } from '../world.ts';

/** How fast whatever the player lets fly is, and how large. */
const [SPEED, RADIUS] = [760, 6];

export interface Bolt extends Vec {
  px: number;
  py: number;
  angle: number;
  /** How much further it gets. */
  left: number;
  radius: number;
  how: Volley;
  struck: Set<number>;
}

export interface Volley { count: number; spread: number; far: number; pierces: boolean; times: number; finisher: boolean; best: boolean; push: number; source: Source; /** Sets on fire for this long. */ burns?: number }

/** Lets some of them go at once, spread evenly around a direction. */
export function release(w: World, angle: number, how: Volley, from: Vec = w.player): void {
  for (let i = 0; i < how.count; i++) {
    const a = angle + (how.count > 1 ? rad(how.spread) * (i / (how.count - 1) - 0.5) : 0);
    const [x, y] = [from.x + Math.cos(a) * 14, from.y + Math.sin(a) * 14];
    w.bolts.push({ x, y, px: x, py: y, angle: a, left: how.far, radius: how.finisher ? RADIUS * 1.5 : RADIUS, how, struck: new Set() });
  }
}

export function stepBolts(w: World): void {
  w.bolts = w.bolts.filter((b) => {
    [b.px, b.py] = [b.x, b.y];
    b.x += Math.cos(b.angle) * SPEED * STEP;
    b.y += Math.sin(b.angle) * SPEED * STEP;
    b.left -= SPEED * STEP;
    const e = w.awake.find((o) => w.enemies.includes(o) && !o.under && !b.struck.has(o.id) && distance(o, b) < o.radius + b.radius);
    if (e) {
      b.struck.add(e.id);
      const { times, finisher, best, push, source, burns, pierces } = b.how;
      if (burns) e.burns = Math.max(e.burns, burns);
      strike(w, e, { source, times, finisher, best, push, quiet: false });
      if (!pierces) return false;
    }
    return b.left > 0 && !w.tall.some((o) => b.x > o.x && b.x < o.x + o.w && b.y > o.y && b.y < o.y + o.h);
  });
}
