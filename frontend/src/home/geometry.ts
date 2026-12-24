import type { Spot } from '../../bindings/questline/core/home/models.js';

/**
 * A room seen straight on. The front of it is exactly the size of the view, and everything behind
 * shrinks toward one point. Spots are shares of the room's width, height and depth.
 */
export interface Frame {
  width: number;
  height: number;
  /** The point everything shrinks toward, in pixels. */
  eye: { x: number; y: number };
}

/** Every room is this high. The pictures are drawn to the same scale. */
export const ROOM_CM = 270;
/** How far the visitor stands from the front of the room, and how deep the room is, in room heights. */
export const DISTANCE = 1.3;
export const DEPTH = 1.2;
export const EYE_LEVEL = 0.32;
/** A narrower view than this shows the middle of the room instead of squeezing it. */
export const NARROWEST = 1.45;

const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), Math.max(low, high));

/** How much smaller something looks that far back, from 0 at the front to 1 at the far wall. */
export const shrink = (z: number) => DISTANCE / (DISTANCE + z * DEPTH);

export function project(frame: Frame, spot: Pick<Spot, 'x' | 'y' | 'z'>): { x: number; y: number } {
  const s = shrink(spot.z);
  return {
    x: frame.eye.x + (spot.x * frame.width - frame.eye.x) * s,
    y: frame.eye.y + (spot.y * frame.height - frame.eye.y) * s,
  };
}

/** The spot under a point of the view, on the surface something is fixed to. Size is in shares of the room, and keeps it inside. */
export function unproject(frame: Frame, on: string, at: { x: number; y: number }, size: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const { width, height, eye } = frame;
  // Which plane it is on fixes one coordinate, and with that how far back the point must be.
  const depth = (s: number) => (s > 0 ? DISTANCE / s - DISTANCE : Infinity) / DEPTH;
  const across = (z: number) => clamp((eye.x + (at.x - eye.x) / shrink(z)) / width, size.x / 2, 1 - size.x / 2);
  const up = (z: number) => clamp((eye.y + (at.y - eye.y) / shrink(z)) / height, size.y / 2 + 0.03, 1 - size.y / 2 - 0.03);
  if (on === 'wall') return { x: across(1), y: up(1), z: 1 };
  if (on === 'left' || on === 'right') {
    const side = on === 'left' ? 0 : 1;
    const z = clamp(depth((at.x - eye.x) / (side * width - eye.x)), size.z / 2 + 0.02, 1 - size.z / 2 - 0.02);
    return { x: side, y: up(z), z };
  }
  const y = on === 'ceiling' ? 0 : 1;
  const z = clamp(depth((at.y - eye.y) / (y * height - eye.y)), on === 'rug' ? size.z / 2 : 0.08, on === 'rug' ? 1 - size.z / 2 : 0.96);
  return { x: across(z), y, z };
}
