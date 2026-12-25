import type { AbilityId } from './abilities.ts';
import type { NodeId } from './nodes.ts';

/** A small picture in one color, 24 wide and high around the middle. Lines and shapes, and the same fainter ones behind them. */
export interface Glyph { line?: string; fill?: string; faintLine?: string; faintFill?: string }

const dot = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

export const NODE_GLYPHS: Record<NodeId, Glyph> = {
  // A dash that ends in a wide cut.
  'first step': { fill: `${dot(-3, 3, 3)}M-1-11Q11-8 9.5 9 6.5-3-1-11Z`, faintLine: 'M-12 1h4M-12 5h4M-11 9h7' },
  // An eye with a blade in it.
  'read the swing': { line: 'M-10.5 0Q0-10.5 10.5 0 0 10.5-10.5 0Z', fill: 'M0-5.4 2 0 0 5.4-2 0Z' },
  // Somebody flies into bricks, and they crack.
  'into the wall': { fill: dot(-3.6, 0, 3.4), faintFill: 'M4.6-11h7v5h-7ZM7-5h4.6v4H7ZM7 1h4.6v4H7ZM4.6 6h7v5h-7Z', line: 'M5.4 0 1.6-5M5.4 0 1.6 5', faintLine: 'M-11.6-3h3M-12 0h2.6M-11.6 3h3' },
  // A flask that flies along.
  'field drinker': { line: 'M0-10.5h5.4M1-10.5v5.2L-3.4 4.6A4 4 0 0 0 .2 10.4h5A4 4 0 0 0 8.8 4.6L4.4-5.3v-5.2', fill: 'M-1.6 3H7L8 6.4Q8 9.4 5 9.4H.4Q-2.6 9.4-2.6 6.4Z', faintLine: 'M-11-4h5M-12 1h4.6M-11 6h3' },
  // The moon, and a knife under it.
  'quiet work': { fill: 'M-3-11A9 9 0 1 0 8.4 2 8.4 8.4 0 0 1-3-11Z', faintLine: 'M3-8.6 9.6-2M9.4-6.2 7.4-4.2' },
  // Straight through whoever has just struck.
  riposte: { line: 'M-11 7 6.4-4', fill: 'M11.4-7.2 7.4-1.2 4.2-6.2Z', faintLine: 'M-7-10 4.8 10M1.8 10.6 7.4 7.6' },
  // A step toward the shield.
  'step in': { line: 'M-11.4-5.4-6 0l-5.4 5.4M-5.4-5.4 0 0l-5.4 5.4', fill: 'M3-8Q7-6.8 11.6-8.6V.6Q11.4 6.6 7.3 9.4 3 6.6 3 .6Z' },
  // A shout.
  provoke: { fill: `M-9.6-9.6h5l-1.2 11h-2.6Z${dot(-7.1, 6.4, 2.1)}`, line: 'M.4-4.4A6.4 6.4 0 0 1 .4 4.4', faintLine: 'M4.4-8.2A12 12 0 0 1 4.4 8.2' },
  // Nothing moves this shield.
  'stand fast': { line: 'M0-10.6Q4.4-7.6 9.4-7.8V.4Q9.4 6.8 0 11-9.4 6.8-9.4.4V-7.8Q-4.4-7.6 0-10.6Z', fill: 'M-1.4-5.8h2.8v3.4h3.6v2.8H1.4V6h-2.8V.4H-5v-2.8h3.6Z' },
  // Scales.
  judged: { line: 'M0-11V9.6M-5.4 10h10.8M-8-6.6H8', fill: 'M-12 2h8Q-4.6 6-8 6T-12 2ZM4 2h8Q11.4 6 8 6T4 2Z', faintLine: 'M-8-6.6-11.2 1.4M-8-6.6-4.8 1.4M8-6.6 4.8 1.4M8-6.6 11.2 1.4' },
  // Almost all the way around.
  overreach: { fill: `M-5-10.6A11.6 11.6 0 1 1-5 10.6 10.8 10.8 0 0 0 4.4 0 10.8 10.8 0 0 0-5-10.6Z${dot(-4.6, 0, 2.3)}`, faintLine: 'M-9-8.4-11-5.4M-9 8.4-11 5.4' },
  // An arrow in the heart, that doesn't matter.
  'through the pain': { line: 'M0 10.4-8.8 1.2A5 5 0 0 1 0-5 5 5 0 0 1 8.8 1.2Z', faintLine: 'M-11.6 7.4-6 3.6M6.4-4.6 9-6.4', fill: 'M12-8.4 9.6-3.4 6.6-7.6Z' },
  // One after the other, and each larger.
  rampage: { fill: 'M-1-9.4Q6.6 0-1 9.4 2 0-1-9.4ZM5-11.4Q14.4 0 5 11.4 9 0 5-11.4Z', faintFill: 'M-6.4-7Q-.8 0-6.4 7-4.2 0-6.4-7ZM-11-4.6Q-7.4 0-11 4.6-9.6 0-11-4.6Z' },
  // Blood with a spark in it.
  'blood price': { line: 'M0-11Q8.4-.4 8.4 3.6A8.4 7.6 0 0 1-8.4 3.6Q-8.4-.4 0-11Z', fill: 'M1.6-4.4-4 3.4h3.2L-1.8 8.4 4 1H.6Z' },
  // Two thirds are gone.
  'last third': { line: 'M9.3 5.2A10.6 10.6 0 0 1-9.3 5.2', faintLine: 'M-10.6 1A10.6 10.6 0 0 1-1.6-10.5M1.6-10.5A10.6 10.6 0 0 1 10.6 1', fill: 'M-1.7-6h3.4V.8L0 5.4-1.7.8Z' },
  // It looks the other way.
  'behind you': { fill: `${dot(4.6, 0, 5)}M-6.6-3-1.8 0-6.6 3Z`, line: 'M-11.6 0h5', faintLine: 'M1-8.6A9.4 9.4 0 0 0-7-7.4M1 8.6A9.4 9.4 0 0 1-7 7.4' },
  // Around, over somebody.
  'heel turn': { line: 'M-8 9V-1.6A8 8 0 0 1 8-1.6V3', fill: `M3.6 2.4h8.8L8 9.4Z${dot(0, 4.4, 2.8)}`, faintLine: 'M-11 10.6h6' },
  // A hop, and a longer one.
  'double step': { line: 'M-10.4 3.4A3.6 4 0 0 1-4 3.4M-3 3.4A6.4 9.6 0 0 1 8.4 2.6', fill: dot(9, 6, 2.7), faintFill: `${dot(-10.6, 6.4, 1.7)}${dot(-3.4, 6.4, 1.7)}` },
  // Two that meet in the air.
  'meet halfway': { fill: 'M0-12 1.7-6.8 6.6-5.2 1.7-3.6 0 1.6-1.7-3.6-6.6-5.2-1.7-6.8Z', line: 'M-9 6.4Q-8.4.8-5 -1.2M9 6.4Q8.4.8 5-1.2', faintFill: `${dot(-9, 9, 2.2)}${dot(9, 9, 2.2)}` },
  // Cuts through all of them, and none of them touch it.
  untouched: { fill: 'M-12 3.4Q-1-4.4 12-1.4 0-1-12 3.4Z', faintLine: 'M-6-10.4v7M-6 5.4v5M.4-10.4v5M.4 2.6v7.8M6.8-10.4v5.4M6.8 2v8.4' },
};

export const ABILITY_GLYPHS: Record<AbilityId, Glyph> = {
  slash: { fill: 'M-9-9.6Q9.6-8.4 9.4 10.4 6-3.4-9-9.6Z', line: 'M-9.6 9.6-1.4 1.4', faintLine: 'M-10.6 4.4-4.4 10.6' },
  deflect: { line: 'M-4.6 11V-8.6', fill: 'M-6.4-6.6-4.6-11.6-2.8-6.6ZM-8.8 5.4h8.4v2.4h-8.4Z', faintLine: 'M11.4-7.4 1.4-1.8 11.4 4.8M7.8 5.6l3.6-.8-.6-3.6' },
  vault: { line: 'M-10.4 8.4Q-8.6-9 1-9T9.6 3.4', fill: 'M5.4 2.4h8L9.8 9Z', faintFill: 'M-3.4 2.4h7V10.6h-7Z' },
  hook: { line: 'M3-3.4V3.8A4.2 4.2 0 0 0 11.2 3.8L11.8.4 8.2 2.8', faintLine: 'M-11.6-11.4l3 1.8M-6-8l3 1.8', fill: dot(1.6, -5, 2.2) },
  reckoning: { line: 'M-7.4 0A7.4 7.4 0 1 0 7.4 0 7.4 7.4 0 1 0-7.4 0', fill: dot(0, 0, 2.8), faintLine: 'M0-12v1.6M0 10.4V12M-12 0h1.6M10.4 0H12M-8.5-8.5l1.1 1.1M7.4 7.4l1.1 1.1M8.5-8.5 7.4-7.4M-7.4 7.4l-1.1 1.1' },
};
