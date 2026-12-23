/** Where everything stands. Distances are meters, and rooms follow one another along x. */

export interface Spot {
  /** Place in the whole collection, counted from the first room. */
  index: number;
  room: number;
  x: number;
  z: number;
  /** Height of the pedestal's top. */
  top: number;
}

export interface Room {
  index: number;
  /** Middle of the room. */
  x: number;
  width: number;
  spots: Spot[];
}

const SPACING = 2.05;
const MARGIN = 1.75;
export const PILLAR = 0.7;

/** Two staggered rows. The back one stands higher, so nothing hides behind anything. */
export function layoutRooms(sizes: number[]): Room[] {
  const rooms: Room[] = [];
  let edge = 0;
  let index = 0;
  for (const [room, size] of sizes.entries()) {
    const back = Math.floor(size / 2);
    const front = size - back;
    const width = (front - 1) * SPACING + MARGIN * 2;
    const x = edge + width / 2;
    const row = (count: number, z: number, top: number): Spot[] =>
      Array.from({ length: count }, (_, i) => ({
        index: 0, room, z, top,
        x: x + (i - (count - 1) / 2) * SPACING,
      }));
    // Filled from the middle outward, so a half-empty room still looks composed.
    const spots = [...row(back, -1.35, 1.38), ...row(front, 0.55, 0.7)]
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x) || a.z - b.z || a.x - b.x)
      .map((spot) => ({ ...spot, index: index++ }));
    rooms.push({ index: room, x, width, spots });
    edge += width + PILLAR;
  }
  return rooms;
}
