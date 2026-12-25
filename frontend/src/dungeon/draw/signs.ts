import type { Graphics } from 'pixi.js';
import { marked } from '../rules/combat.ts';
import { stumbles } from '../rules/abilities.ts';
import type { Enemy } from '../rules/enemies.ts';
import { TAU, rad, type Vec } from '../rules/geometry.ts';
import { DEFLECT, EFFECTS, PLAYER, RECKONING, SLASH, VAULT } from '../tuning.ts';
import type { World } from '../rules/world.ts';

const WHITE = 0xffffff;
const GOLD = 0xffd08a;
const EMBER = 0xff7a45;
const BLUE = 0x7fb0ff;
const TEAL = 0x7fe8dc;

/** The chain from the hand to its hook, one lamp for each link. It turns gold when a pull would work. */
export function chain(g: Graphics, w: World, at: Vec, part: number): void {
  const h = w.hook.out;
  if (!h) return;
  const [x, y] = [h.px + (h.x - h.px) * part, h.py + (h.y - h.py) * part];
  const [dx, dy] = [x - at.x, y - at.y];
  const far = Math.hypot(dx, dy) || 1;
  const taut = h.state !== 'sticks';
  const now = h.state === 'sticks' && !!h.enemy && stumbles(h.enemy);
  const color = now ? GOLD : 0xc4c6d2;
  for (let d = PLAYER.radius + 3; d < far - 5; d += 8) {
    // Slack, it hangs to one side.
    const bow = taut ? 0 : Math.sin((d / far) * Math.PI) * Math.min(22, far * 0.12);
    g.circle(at.x + (dx * d - dy * bow) / far, at.y + (dy * d + dx * bow) / far, now ? 2.5 : 2).fill({ color, alpha: now ? 1 : 0.8 });
  }
  const angle = Math.atan2(dy, dx);
  const side = (turn: number, r: number): Vec => ({ x: x + Math.cos(angle + turn) * r, y: y + Math.sin(angle + turn) * r });
  const [tip, left, right] = [side(0, 6), side(2.4, 8), side(-2.4, 8)];
  g.moveTo(left.x, left.y).lineTo(tip.x, tip.y).lineTo(right.x, right.y).stroke({ color: now ? GOLD : WHITE, width: 2.6, cap: 'round', join: 'round' });
}

/** What the player is about to do, on the floor around them. */
export function stance(g: Graphics, w: World, at: Vec): void {
  const p = w.player;
  if (p.act === 'guard') {
    // Bright as long as it stops something, and gone right after.
    const open = p.t <= DEFLECT.window;
    const half = w.has('full guard') ? Math.PI : rad(DEFLECT.arc) / 2;
    const r = PLAYER.radius + 12;
    g.moveTo(at.x + Math.cos(p.angle - half) * r, at.y + Math.sin(p.angle - half) * r).arc(at.x, at.y, r, p.angle - half, p.angle + half);
    g.stroke({ color: WHITE, width: open ? 2.6 : 1, alpha: open ? 0.9 : 0.18, cap: 'round' });
  } else if (p.act === 'reckon') {
    const t = Math.min(1, p.t / RECKONING.windup);
    g.circle(at.x, at.y, RECKONING.reach).fill({ color: GOLD, alpha: 0.03 + 0.05 * t }).stroke({ color: GOLD, width: 1.4, alpha: 0.25 + 0.5 * t });
    g.circle(at.x, at.y, RECKONING.reach * (1 - t) + 8).stroke({ color: WHITE, width: 1.6, alpha: 0.7 * t });
  } else if (p.act === 'vault' && p.vault) {
    const { to, plunge, sweep, wide } = p.vault;
    const r = sweep ? RECKONING.reach : plunge ? VAULT.plunge * (wide ? EFFECTS.meet : 1) : PLAYER.radius + 5;
    g.circle(to.x, to.y, r).fill({ color: sweep ? GOLD : WHITE, alpha: plunge || sweep ? 0.06 : 0 }).stroke({ color: sweep ? GOLD : WHITE, width: 1.4, alpha: 0.55 });
  }
}

/** Where the blade shines to say that now is the time. */
export function glints(w: World): boolean {
  const p = w.player;
  if (p.act !== 'slash') return false;
  if (p.charging) return Math.abs(p.t - EFFECTS.drop.glint) <= EFFECTS.drop.slack;
  const next = p.slash.recovery * SLASH.chain;
  return w.has('beat') && p.part === 'recovery' && p.combo < w.kit.combo.length - 1 && p.t >= next - EFFECTS.beat.slack && p.t <= next + EFFECTS.beat.slack;
}

/** What is on somebody: that they are stunned, and what an item or a node has marked them with. */
export function marks(g: Graphics, w: World, e: Enemy, x: number, y: number): void {
  const r = e.radius;
  if (e.stunned > 0) {
    const fade = Math.min(1, e.stunned / 0.2);
    for (let i = 0; i < 3; i++) {
      const a = w.time * 6.5 + (i * TAU) / 3;
      g.circle(x + Math.cos(a) * (r + 6), y - r * 0.55 + Math.sin(a) * (r + 6) * 0.42, 2.5).fill({ color: GOLD, alpha: fade });
    }
  }
  if (marked(e, 'judged')) g.circle(x, y, r + 9).stroke({ color: BLUE, width: 2, alpha: Math.min(1, e.marks.judged) });
  if (w.grudge === e) {
    const [d, top] = [4.5, y - r - 15];
    g.poly([x, top - d, x + d, top, x, top + d, x - d, top]).fill(EMBER);
  }
  if (!marked(e, 'threaded') && !marked(e, 'exposed')) return;
  // Both are about the back.
  const [back, half] = [e.angle + Math.PI, rad(SLASH.back) / 2 - 0.25];
  g.moveTo(x + Math.cos(back - half) * (r + 9), y + Math.sin(back - half) * (r + 9)).arc(x, y, r + 9, back - half, back + half);
  g.stroke({ color: TEAL, width: 2.6, alpha: Math.min(1, 3 * Math.max(e.marks.threaded ?? 0, e.marks.exposed ?? 0)), cap: 'round' });
}
