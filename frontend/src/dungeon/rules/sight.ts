import { angleTo, clamp, turnTo, type Rect, type Vec } from './geometry.ts';

/** Every few degrees is enough, because corners and wherever a wall ends get their own. */
const STEPS = 30;
/** Just past a corner on both sides of it. */
const BESIDE = 0.0004;

/** How far it is to the nearest wall in one direction. */
function reach(from: Vec, angle: number, most: number, walls: Rect[]): number {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  let far = most;
  for (const b of walls) {
    const [x0, x1] = [(b.x - from.x) / dx, (b.x + b.w - from.x) / dx];
    const [y0, y1] = [(b.y - from.y) / dy, (b.y + b.h - from.y) / dy];
    const enters = Math.max(Math.min(x0, x1), Math.min(y0, y1));
    const leaves = Math.min(Math.max(x0, x1), Math.max(y0, y1));
    if (enters <= leaves && enters >= 0) far = Math.min(far, enters);
  }
  return far;
}

/** Everything that can be seen from one point, as an arc from one side to the other. Turns are relative to `angle`. */
export function fan(from: Vec, angle: number, half: number, most: number, walls: Rect[]): { turn: number; far: number }[] {
  const near = walls.filter((b) => Math.hypot(from.x - clamp(from.x, b.x, b.x + b.w), from.y - clamp(from.y, b.y, b.y + b.h)) < most);
  const turns = Array.from({ length: STEPS + 1 }, (_, i) => -half + (2 * half * i) / STEPS);
  const look = (x: number, y: number): void => {
    const turn = turnTo(angle, angleTo(from, { x, y }));
    for (const t of [turn - BESIDE, turn + BESIDE]) if (Math.abs(t) < half) turns.push(t);
  };
  for (const { x, y, w, h } of near) {
    for (const cx of [x, x + w]) for (const cy of [y, y + h]) if (Math.hypot(cx - from.x, cy - from.y) < most) look(cx, cy);
    // Where a side gets too far away to be seen.
    for (const cx of [x, x + w]) {
      const up = Math.sqrt(most ** 2 - (cx - from.x) ** 2);
      for (const cy of [from.y - up, from.y + up]) if (cy > y && cy < y + h) look(cx, cy);
    }
    for (const cy of [y, y + h]) {
      const along = Math.sqrt(most ** 2 - (cy - from.y) ** 2);
      for (const cx of [from.x - along, from.x + along]) if (cx > x && cx < x + w) look(cx, cy);
    }
  }
  return turns.sort((a, b) => a - b).map((turn) => ({ turn, far: reach(from, angle + turn, most, near) }));
}
