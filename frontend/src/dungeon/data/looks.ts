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
};
