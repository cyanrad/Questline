import { SQUARE } from '../tuning.ts';
import { clamp, clear, distance, type Circle, type Rect, type Vec } from './geometry.ts';

/** This many squares in each direction around the player. */
const REACH = 21;
const SIDE = REACH * 2 + 1;
const FAR = 65535;

/** How far every square around the player is from it on foot. Whoever goes downhill gets there. */
export class Paths {
  #far = new Uint16Array(SIDE * SIDE);
  #left = 0;
  #top = 0;

  /** Works it out again. That takes a fraction of a millisecond, but not every step needs it. */
  renew(to: Vec, blocks: Rect[]): void {
    const far = this.#far.fill(0);
    this.#left = Math.floor(to.x / SQUARE) - REACH;
    this.#top = Math.floor(to.y / SQUARE) - REACH;
    // Squares in which not even the middle is free are marked first.
    const room = SQUARE * 0.38;
    for (const b of blocks) {
      const from = (v: number, start: number): number => clamp(Math.ceil((v - room) / SQUARE - 0.5) - start, 0, SIDE);
      const until = (v: number, start: number): number => clamp(Math.floor((v + room) / SQUARE - 0.5) - start, -1, SIDE - 1);
      const [x0, x1, y0, y1] = [from(b.x, this.#left), until(b.x + b.w, this.#left), from(b.y, this.#top), until(b.y + b.h, this.#top)];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) far[y * SIDE + x] = FAR;
    }
    const start = REACH * SIDE + REACH;
    far[start] = 1;
    const line = [start];
    for (let i = 0; i < line.length; i++) {
      const at = line[i];
      const x = at % SIDE;
      for (const next of [x > 0 ? at - 1 : -1, x < SIDE - 1 ? at + 1 : -1, at - SIDE, at + SIDE]) {
        if (next < 0 || next >= far.length || far[next]) continue;
        far[next] = far[at] + 1;
        line.push(next);
      }
    }
  }

  /** The furthest point on the way to the player that can be walked to in a straight line. */
  next(c: Circle, blocks: Rect[]): Vec | null {
    const [x, y] = [Math.floor(c.x / SQUARE) - this.#left, Math.floor(c.y / SQUARE) - this.#top];
    if (x < 1 || y < 1 || x >= SIDE - 1 || y >= SIDE - 1) return null;
    let at = y * SIDE + x;
    let best: Vec | null = null;
    let here = this.#far[at] || FAR;
    for (let i = 0; i < 7; i++) {
      let to = -1;
      for (const next of [at - 1, at + 1, at - SIDE, at + SIDE]) {
        const f = this.#far[next];
        if (f && f < here) [here, to] = [f, next];
      }
      if (to < 0) break;
      at = to;
      const point = { x: ((at % SIDE) + this.#left + 0.5) * SQUARE, y: (Math.floor(at / SIDE) + this.#top + 0.5) * SQUARE };
      if (!best) best = point;
      else if (clear(c, point, blocks, c.radius)) best = point;
      else break;
      if (distance(c, point) > 420) break;
    }
    return best;
  }
}
