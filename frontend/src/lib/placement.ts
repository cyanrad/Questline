export interface Point {
  x: number;
  y: number;
}

/** How far apart the dots of the canvas are. Every skill sits on one. */
export const DOT = 24;

/** The dot nearest to a point. */
export const snap = ({ x, y }: Point): Point => ({ x: Math.round(x / DOT) * DOT || 0, y: Math.round(y / DOT) * DOT || 0 });

const DISTANCE = 7 * DOT;
const ANGLES = 24;
/** Closer than this, two skills and their names start to collide. */
const CROWDED = 140;
/** Wider rings are only worth it once the ones inside them are crowded. */
const RINGS = [1, 1.6, 2.2, 2.8];

/**
 * Finds a spot for a new branch: one step from its parent, in open space, and preferably
 * continuing away from the grandparent so that branches grow outward.
 */
export function placeBranch(parent: Point, grandparent: Point | null, others: Point[]): Point {
  // Roots grow upward first.
  const outward = grandparent ? Math.atan2(parent.y - grandparent.y, parent.x - grandparent.x) : -Math.PI / 2;
  let best: Point = parent;
  let bestScore = -Infinity;
  for (const ring of RINGS) {
    for (let i = 0; i < ANGLES; i++) {
      const turn = (i / ANGLES) * Math.PI * 2;
      const spot = snap({
        x: parent.x + Math.cos(outward + turn) * DISTANCE * ring,
        y: parent.y + Math.sin(outward + turn) * DISTANCE * ring,
      });
      const room = Math.min(DISTANCE, ...others.map((o) => Math.hypot(o.x - spot.x, o.y - spot.y)));
      const score = room + (Math.cos(turn) * 0.3 - (ring - 1) * 0.6) * DISTANCE - Math.max(CROWDED - room, 0) * 8;
      if (score > bestScore + 1e-6) {
        best = spot;
        bestScore = score;
      }
    }
  }
  return best;
}

/** Finds the open space nearest to a spot, for a skill of its own. */
export function placeRoot(at: Point, others: Point[]): Point {
  // A sunflower's spiral visits every direction evenly while moving outward.
  for (let i = 0; ; i++) {
    const [turn, reach] = [i * 2.39996, Math.sqrt(i) * (CROWDED / 3)];
    const spot = snap({ x: at.x + Math.cos(turn) * reach, y: at.y + Math.sin(turn) * reach });
    if (others.every((o) => Math.hypot(o.x - spot.x, o.y - spot.y) >= CROWDED)) return spot;
  }
}
