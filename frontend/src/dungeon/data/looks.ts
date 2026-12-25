import type { ItemId } from './items.ts';

/** One stroke of the brush, as an SVG path. The game and the menu paint the same ones. */
export interface Stroke {
  d: string;
  fill?: string;
  line?: string;
  width?: number;
}

const disc = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Swords lie along the x axis, with the hand at the left end. */
export const SWORDS: Partial<Record<ItemId, { long: number; strokes: Stroke[] }>> = {
  common: { long: 46, strokes: [
    { d: 'M1-1.3h9v2.6h-9Z', fill: '#8a5a35' },
    { d: `${disc(1.6, 0, 1.6)}M9-4.6h2.2v9.2H9Z`, fill: '#c9a45c' },
    { d: 'M11.2 0v-2.2L39-1.8 46 0Z', fill: '#ffffff' },
    { d: 'M11.2 0v2.2L39 1.8 46 0Z', fill: '#aeb0bd' },
    { d: 'M12-.35h22v.7H12Z', fill: '#5b5d6a' },
  ] },
  /** Broad and blunt, made to fall from above. */
  headsman: { long: 56, strokes: [
    { d: 'M1-1.5h14v3H1Z', fill: '#4c2a22' },
    { d: 'M4-1.5l2 3M8-1.5l2 3M12-1.5l2 3', line: '#b0503c', width: 0.9 },
    { d: `${disc(1.9, 0, 1.9)}M14.6-5.2h2.4V5.2h-2.4Z`, fill: '#7d7f88' },
    { d: 'M17-3.4 52-5.6Q56-4 56 0H17Z', fill: '#d6d8e0' },
    { d: 'M17 3.4 52 5.6Q56 4 56 0H17Z', fill: '#8b8d98' },
    { d: 'M17-3.4 52-5.6 52.6-4.4 17-2.2Z', fill: '#ffffff' },
    { d: 'M20-.5h22v1H20Z', fill: '#4d4f5a' },
    { d: disc(49.5, 0, 1.5), fill: '#18181b' },
  ] },
  /** Nothing but a point. */
  needle: { long: 56, strokes: [
    { d: 'M1-1.1h9v2.2H1Z', fill: '#33415c' },
    { d: disc(1.4, 0, 1.4), fill: '#cfe2ff' },
    { d: 'M10-4.2Q14.5-3.4 14.5 0T10 4.2', line: '#9fb8dd', width: 1.3 },
    { d: 'M10.4 0V-1.3L56 0Z', fill: '#ffffff' },
    { d: 'M10.4 0V1.3L56 0Z', fill: '#8fa9d4' },
  ] },
  /** The guard is as wide as a small shield. */
  warden: { long: 48, strokes: [
    { d: 'M1-1.3h9v2.6H1Z', fill: '#2f4a7a' },
    { d: disc(1.8, 0, 1.8), fill: '#f0d28a' },
    { d: 'M9.4-1.6 7.4-7.4 12.4-5.6 13.4 0 12.4 5.6 7.4 7.4 9.4 1.6Z', fill: '#e6c069' },
    { d: 'M13 0v-2.4L30-3.4 41-2.6 48 0Z', fill: '#ffffff' },
    { d: 'M13 0v2.4L30 3.4 41 2.6 48 0Z', fill: '#b6c4dc' },
    { d: 'M14.5-.8H37L40 0 37 .8H14.5Z', fill: '#5d8fe6' },
  ] },
  /** Blades on a chain, which bends when it is let go. */
  chain: { long: 56, strokes: [
    { d: 'M1-1.4h9v2.8H1Z', fill: '#3b3240' },
    { d: `${disc(1.6, 0, 1.6)}M9-3.8h2.4v7.6H9Z`, fill: '#b98a4a' },
    { d: 'M11 0H54', line: '#6a5b4a', width: 1.4 },
    ...[12, 20.5, 29, 37.5].flatMap((x) => [
      { d: `M${x} 0l2.4-3.2 4.9 1.4 1 1.8Z`, fill: '#fff4dc' },
      { d: `M${x} 0l2.4 3.2 4.9-1.4 1-1.8Z`, fill: '#c0a57c' },
    ]),
    { d: 'M46 0l2.4-3.4L56 0Z', fill: '#fff4dc' },
    { d: 'M46 0l2.4 3.4L56 0Z', fill: '#c0a57c' },
  ] },

  // The wizard's staffs are held the same way.
  /** A crooked branch with a crystal that somebody tied to it. */
  wand: { long: 50, strokes: [
    { d: 'M0 .6Q12-2.6 22 0T38-.6', line: '#5a3a5e', width: 3 },
    { d: 'M1-.2Q12-3.2 22-.8T37-1.2', line: '#9a6fa3', width: 0.9 },
    { d: 'M35-1Q37-6.4 42-5.6M35 0Q38 6 42 4.8', line: '#5a3a5e', width: 1.8 },
    { d: 'M37 0 42-3.6 50 0Z', fill: '#f4e6ff' },
    { d: 'M37 0 42 3.6 50 0Z', fill: '#b06bff' },
  ] },
  /** A piece of the tower. */
  monolith: { long: 58, strokes: [
    { d: 'M0-1.7H34V1.7H0Z', fill: '#4b525c' },
    { d: 'M0-1.7H34V-.6H0Z', fill: '#8b95a3' },
    { d: 'M30-3.4 38-7.6 50-7.8 44-3.6 42 0 44 3.6 50 7.8 38 7.6 30 3.4Z', fill: '#6d7683' },
    { d: 'M30-3.4 38-7.6 50-7.8 44.6-4.4 36-4Z', fill: '#aab3c0' },
    { d: 'M43 0 48-3.4 58 0Z', fill: '#f4e6ff' },
    { d: 'M43 0 48 3.4 58 0Z', fill: '#a552f5' },
    { d: 'M8 0h4M16 0h4M24 0h4', line: '#c793ff', width: 1.2 },
  ] },
  /** One long crystal, held by its thin end. */
  splinter: { long: 44, strokes: [
    { d: 'M0-1.2H8V1.2H0Z', fill: '#d9a94e' },
    { d: 'M7 0 13-3.8 30-2.8 44 0Z', fill: '#f4e6ff' },
    { d: 'M7 0 13 3.8 30 2.8 44 0Z', fill: '#9a5cf0' },
    { d: 'M13-3.8 17 0 13 3.8 7 0Z', fill: '#cda2ff' },
    { d: 'M20-5.6 25-2.4 19-2.6ZM24 5.6 29 2.2 22 2.6Z', fill: '#cda2ff' },
  ] },
};

/** The warrior from above, who looks to the right. The circle has a radius of 10, and `under` may stick out of it. */
export interface Figure { body: string; under?: Stroke[]; over: Stroke[] }

const rings = (): string => {
  let d = '';
  for (let row = 0, y = -10; y < 10; row++, y += 3.6) for (let x = -10 + (row % 2) * 3; x < 10; x += 6) d += `M${x + 2.85} ${(y + 0.93).toFixed(2)}A3 3 0 0 1 ${x - 2.85} ${(y + 0.93).toFixed(2)}`;
  return d;
};

export const ARMORS: Partial<Record<ItemId, Figure>> = {
  chainmail: { body: '#f4f4f5', over: [
    { d: rings(), line: '#a5a5b0', width: 0.9 },
    { d: disc(1.4, 0, 6.6), fill: '#ffffff' },
    { d: 'M4.6-3.3A4.6 4.6 0 0 1 4.6 3.3', line: '#27272a', width: 2 },
  ] },
  /** Shoulders that stick out, and a crest. */
  plate: { body: '#c6cfe0', under: [
    { d: `${disc(-1, -9.6, 4.6)}${disc(-1, 9.6, 4.6)}`, fill: '#93a0b8' },
    { d: 'M-4.8-10.6A4.6 4.6 0 0 1 2.6-12.4M-4.8 8.6A4.6 4.6 0 0 1 2.6 6.8', line: '#f2f6ff', width: 0.9 },
  ], over: [
    { d: 'M-10-3.4Q-3-6.4 10-4.4M-10 3.4Q-3 6.4 10 4.4', line: '#77839c', width: 0.9 },
    { d: disc(1, 0, 6.4), fill: '#f4f7ff' },
    { d: 'M-9.6-1.5H1.4L4 0 1.4 1.5H-9.6Z', fill: '#4f83e0' },
    { d: 'M4.4-3.9V3.9M4.4 0H8', line: '#22252e', width: 1.8 },
  ] },
  /** A hood with a long tip. */
  leathers: { body: '#b98d62', under: [{ d: 'M-6-6.5Q-10.5-3-15.5.6-10.5 3.4-6 6.5Z', fill: '#8d653f' }], over: [
    { d: 'M-9.5-6 7 9M-9.5 6 7-9', line: '#6d4a2c', width: 1.7 },
    { d: 'M-8 0Q-3-7.4 3.4-6.4 7.4-5 7.6 0 7.4 5 3.4 6.4-3 7.4-8 0Z', fill: '#efd9b8' },
    { d: 'M3.6-4.4Q7.2-3.6 7.2 0T3.6 4.4Q5-2.4 3.6-4.4Z', fill: '#2a2018' },
    { d: 'M-7 0H1.6', line: '#a98358', width: 0.9 },
  ] },
  /** Not much, and a mask full of holes. */
  straps: { body: '#f0cdb4', over: [
    { d: 'M-10-7.5 5 10M-10 7.5 5-10', line: '#8c2f2a', width: 2.6 },
    { d: disc(-3, 0, 2), fill: '#d9b36a' },
    { d: 'M2.6-5.8Q9.4-5 9.4 0T2.6 5.8Q.4 0 2.6-5.8Z', fill: '#dfe1e8' },
    { d: `${disc(5.4, -2.6, 0.95)}${disc(5.4, 2.6, 0.95)}${disc(7.4, 0, 0.6)}${disc(4.2, 0, 0.6)}`, fill: '#241518' },
  ] },
  /** Thick leather with burnt edges, and glasses against the sparks. */
  apron: { body: '#6f655f', over: [
    { d: 'M-1-10 10-8V8L-1 10Q-3.4 0-1-10Z', fill: '#4a423e' },
    { d: 'M-1-10Q-3.4 0-1 10', line: '#ff8a45', width: 1.1 },
    { d: disc(-0.6, 0, 6), fill: '#f0dccb' },
    { d: 'M2.4-5.2Q.6 0 2.4 5.2', line: '#3a2a20', width: 1.5 },
    { d: `${disc(3.6, -2.5, 1.9)}${disc(3.6, 2.5, 1.9)}`, fill: '#ffb066' },
  ] },

  // The wizard's.
  /** Purple cloth, and a face deep inside of the hood. */
  robe: { body: '#8a4bb8', under: [
    { d: 'M-4-9.4Q-12-7-15.4 0-12 7-4 9.4Z', fill: '#5b2a80' },
    { d: `${disc(1.6, -9.4, 3)}${disc(1.6, 9.4, 3)}`, fill: '#6d3796' },
  ], over: [
    { d: 'M-10-5Q-3-2.6-1-10M-10 5Q-3 2.6-1 10', line: '#5b2a80', width: 1.2 },
    { d: 'M-7.4 0Q-4.6-7.4 2.6-7.2 8.6-5.4 8.8 0 8.6 5.4 2.6 7.2-4.6 7.4-7.4 0Z', fill: '#b57de0' },
    { d: 'M3-5Q8.6-4.4 8.8 0 8.6 4.4 3 5 6-0 3-5Z', fill: '#2a1238' },
    { d: `${disc(6.2, -1.9, 1.05)}${disc(6.2, 1.9, 1.05)}`, fill: '#ffffff' },
    { d: 'M-7 0H1', line: '#7b43a6', width: 0.9 },
  ] },
  /** Gray stone with crystals that grow out of it, like the towers of the Citadel. */
  mantle: { body: '#7b8491', under: [
    { d: 'M-2-8-7.4-15 4.4-10.4ZM-2 8-7.4 15 4.4 10.4Z', fill: '#b06bff' },
    { d: 'M-2-8-7.4-15-1-11ZM-2 8-7.4 15-1 11Z', fill: '#ead4ff' },
    { d: 'M-8-4-14.6-5.4-9.6 0-14.6 5.4-8 4Z', fill: '#9a5cf0' },
  ], over: [
    { d: 'M-10-6-3-4.4 0-10M-10 6-3 4.4 0 10', line: '#4b525c', width: 1.2 },
    { d: 'M-6-3.6-1.6-7 5-6 8.4-2V2L5 6-1.6 7-6 3.6Z', fill: '#c3cad4' },
    { d: 'M4-4.4 8-1.8V1.8L4 4.4Q5.6 0 4-4.4Z', fill: '#24142e' },
    { d: `${disc(5.9, -1.5, 0.9)}${disc(5.9, 1.5, 0.9)}`, fill: '#e3c6ff' },
    { d: 'M-4 0 .6-2.4 1.8 0 .6 2.4Z', fill: '#b06bff' },
  ] },
};

/** Rings are too small to be seen in the game, so only the menu has them. They are 24 wide and high, around the middle. */
export const RINGS: Partial<Record<ItemId, Stroke[]>> = {
  steel: [
    { d: 'M-8.4 0A8.4 8.4 0 1 0 8.4 0 8.4 8.4 0 1 0-8.4 0ZM-5.4 0A5.4 5.4 0 1 1 5.4 0 5.4 5.4 0 1 1-5.4 0Z', fill: '#a9acb8' },
    { d: 'M-7-3.4A7.8 7.8 0 0 1 2-7.6', line: '#ffffff', width: 1.6 },
  ],
  fisher: [
    { d: 'M-7 3A7 7 0 1 0 7 3 7 7 0 1 0-7 3ZM-4.6 3A4.6 4.6 0 1 1 4.6 3 4.6 4.6 0 1 1-4.6 3Z', fill: '#5fa8a0' },
    { d: 'M0-4.4V-8.6M0-11A1.3 1.3 0 1 0 0-8.4 1.3 1.3 0 1 0 0-11', line: '#c8f2ea', width: 1.4 },
    { d: 'M0-4.4V1.6A3.4 3.4 0 0 0 6.6 1.6L7.6-2.4 3.8.2', line: '#ffffff', width: 1.7 },
  ],
  signet: [
    { d: 'M-7 4A7 7 0 1 0 7 4 7 7 0 1 0-7 4ZM-4.6 4A4.6 4.6 0 1 1 4.6 4 4.6 4.6 0 1 1-4.6 4Z', fill: '#a07a3c' },
    { d: 'M-6.4-10.4H6.4L8-1.6 0 1.6-8-1.6Z', fill: '#d9a94e' },
    { d: 'M-3.2-8.2 3.2-2.4M3.2-8.2-3.2-2.4', line: '#7c1f1f', width: 2 },
  ],
  metronome: [
    { d: 'M-7 5A7 7 0 1 0 7 5 7 7 0 1 0-7 5ZM-4.8 5A4.8 4.8 0 1 1 4.8 5 4.8 4.8 0 1 1-4.8 5Z', fill: '#8d7bd8' },
    { d: 'M-7.4-4.6A9 9 0 0 1 7.4-4.6', line: '#5a4e92', width: 1.4 },
    { d: 'M-8.6-6.8l1.6 1.2M0-10.8v2M8.6-6.8 7-5.6', line: '#cfc4ff', width: 1.3 },
    { d: 'M0 5 4.4-5.4', line: '#ffffff', width: 1.6 },
    { d: disc(4.4, -5.4, 2), fill: '#ffffff' },
  ],
  crown: [
    { d: 'M-9.4 6.6-10.6-5.4-5.2-.4 0-9.6 5.2-.4 10.6-5.4 9.4 6.6Q0 9.8-9.4 6.6Z', fill: '#e8b64c' },
    { d: 'M-9.4 6.6Q0 9.8 9.4 6.6L9.8 3Q0 6-9.8 3Z', fill: '#a8752a' },
    { d: `${disc(0, 0.4, 2.2)}${disc(-5.8, 1.4, 1.2)}${disc(5.8, 1.4, 1.2)}`, fill: '#4ade80' },
    { d: `${disc(0, -9.8, 1.5)}${disc(-10.6, -5.8, 1.3)}${disc(10.6, -5.8, 1.3)}`, fill: '#fff0c4' },
  ],
  band: [
    { d: 'M-7.4 3A7.4 7.4 0 1 0 7.4 3 7.4 7.4 0 1 0-7.4 3ZM-5 3A5 5 0 1 1 5 3 5 5 0 1 1-5 3Z', fill: '#d9a94e' },
    { d: 'M0-11 4.4-5.4 0-1-4.4-5.4Z', fill: '#b06bff' },
    { d: 'M0-11 4.4-5.4 0-5.8-4.4-5.4Z', fill: '#f0dcff' },
  ],
  horizon: [
    { d: disc(0, 0, 5.4), fill: '#0b0710' },
    { d: 'M-5.6 0A5.6 5.6 0 1 0 5.6 0 5.6 5.6 0 1 0-5.6 0', line: '#f4e6ff', width: 1.5 },
    { d: 'M-11.4 3Q-6 7.4 3 4.6 11 1.6 11.4-3', line: '#7fe8dc', width: 2 },
    { d: 'M-11.4 3Q-12-.6-6.4-3.6M11.4-3Q9.6-5.6 5-5', line: '#3f8f88', width: 1.5 },
  ],
};
