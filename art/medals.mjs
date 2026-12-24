import { CREAM, INK, block, dk, drum, line, lt, mix, move, oval, path, rect, splat } from './ink.mjs';
import { EMBLEMS } from './emblems.mjs';

export const METAL = { iron: '#8d93a3', bronze: '#c47d48', silver: '#c5cedb', gold: '#e3ad42', crystal: '#55b4d4', amethyst: '#9a63cf', rose: '#d9788a', jade: '#4fae86' };
const [W, H] = [110, 140];

/** An emblem raised out of the metal: its shadow, itself, and the light along its upper edge. */
const struck = (name, x, y, size, c) => {
  const at = (dx, dy, fill) => `<g transform="translate(${x - size / 2 + dx} ${y - size / 2 + dy}) scale(${size / 512})">${path(fill, EMBLEMS[name])}</g>`;
  return at(1.1, 1.4, dk(c, 0.62)) + at(-0.7, -0.8, lt(c, 0.75)) + at(0, 0, lt(c, 0.42));
};

const around = (count, r, draw) => Array.from({ length: count }, (_, i) => `<g transform="rotate(${(i * 360) / count})">${draw(r, i)}</g>`).join('');

const RIMS = {
  round: (c) => oval(dk(c, 0.36), 1.4, 2, 33) + oval(c, 0, 0, 32) + around(20, 29, (r) => oval(lt(c, 0.3), 0, -r, 1.5)),
  scallop: (c) => around(12, 29, (r) => oval(dk(c, 0.34), 1.2, -r + 1.4, 7.6)) + around(12, 29, (r) => oval(c, 0, -r, 7)) + oval(c, 0, 0, 29),
  star: (c) => around(8, 0, () => path(dk(c, 0.34), 'M-12 -20L1 -41L14 -20Z')) + around(8, 0, () => path(c, 'M-12 -20L0 -39L6 -20Z') + path(dk(c, 0.16), 'M0 -39L12 -20H4Z')) + oval(dk(c, 0.2), 0.8, 1, 27) + oval(c, 0, 0, 26),
  cross: (c) => around(4, 0, () => path(dk(c, 0.36), 'M-3 -8L-17 -38Q1 -32 19 -38L5 -8Z')) + around(4, 0, () => path(c, 'M-4 -8L-17 -39Q0 -33 17 -39L4 -8Z')) + around(4, 0, () => `<g transform="rotate(45)">${path(lt(c, 0.2), 'M-3 -18L0 -34L3 -18Z')}</g>`) + oval(dk(c, 0.26), 1, 1.2, 25) + oval(c, 0, 0, 24),
  shield: (c) => path(dk(c, 0.36), 'M-29 -29Q1 -40 32 -29Q34 14 1 40Q-31 14 -29 -29Z') + path(c, 'M-30 -31Q0 -41 30 -31Q32 12 0 37Q-32 12 -30 -31Z') + path(lt(c, 0.22), 'M-27 -28.6Q0 -37 20 -31Q-4 -32 -23 -24Q-24 -4 -18 8Q-28 -6 -27 -28.6Z'),
  hex: (c) => path(dk(c, 0.36), 'M1 -34L33 -16V20L1 38L-29 20V-16Z') + path(c, 'M0 -36L31 -18V17L0 35L-31 17V-18Z') + path(lt(c, 0.24), 'M0 -36L31 -18L26 -15L0 -30L-26 -15L-31 -18Z'),
};

/** A medal on its ribbon. */
export function medal({ form, metal, ribbon, emblem }, seed) {
  const c = METAL[metal];
  const [a, b] = ribbon;
  const band = path(dk(a, 0.26), 'M55 58L82 -2H104L68 62Z') + path(a, 'M55 58L28 -2H6L42 62Z') + path(b, 'M55 56L22.6 -2H11.4L46 60Z', 'opacity=".999"') + path(dk(b, 0.26), 'M55 56L87.4 -2H98.6L64 60Z') + path(a, 'M52 57L18.6 -2H15.4L48.6 59Z') + path(dk(a, 0.26), 'M58 57L91.4 -2H94.6L61.4 59Z');
  return splat(mix(c, INK, 0.62), 55, 92, 43, seed) + band + oval(dk(METAL.gold, 0.3), 56, 57, 6.4) + oval(METAL.gold, 55, 56, 5.6) + oval(INK, 55, 56, 2.6) +
    move(55, 95, RIMS[form](c) + oval(dk(c, 0.42), 0, 0, 23.4) + oval(dk(c, 0.12), 0.8, 1, 22.2) + struck(emblem, 0, 0, 38, c) + path(lt(c, 0.7), 'M-20 -9Q-16 -19 -6 -21Q-14 -16 -17 -8Z'));
}

const plinth = (c) => block('#4a3340', 28, 118, 54, 17, 1.5) + rect(dk('#4a3340', 0.4), 24, 132, 62, 7, 1.5) + rect(METAL.gold, 41, 122, 28, 8, 1) + rect(dk(METAL.gold, 0.4), 45, 125.4, 20, 1.4) + drum(dk(c, 0.1), 40, 110, 30, 9, -2, 1);

const BODIES = {
  cup: (c, emblem) => line(dk(c, 0.3), 'M29 40Q5 36 11 58Q17 74 37 74', 6.4) + line(c, 'M29 38.6Q7 35 12 56Q18 71 37 72', 3.4) + line(dk(c, 0.34), 'M81 40Q105 36 99 58Q93 74 73 74', 6.4) + rect(dk(c, 0.2), 51, 84, 9, 28) + oval(dk(c, 0.1), 55.6, 95, 8.4, 4.4) + path(dk(c, 0.34), 'M25 26H87Q88 78 56 88Q24 78 25 26Z') + path(c, 'M25 26H77Q78 74 51 86Q25 76 25 26Z') + path(lt(c, 0.36), 'M29 32H38Q37 60 47 77Q29 64 29 32Z') + oval(dk(c, 0.2), 56, 26, 31.4, 6.4) + oval(dk(c, 0.56), 56, 26.4, 26, 3.8) + struck(emblem, 57, 53, 34, c),
  winged: (c, emblem) => [1, -1].map((s) => `<g transform="translate(55 60) scale(${s} 1)">${[[52, -40, 13], [49, -26, 12], [43, -13, 11], [35, -1, 10]].map(([x, y, w], i) => path(dk(c, 0.1 + i * 0.07 + (s < 0 ? 0 : 0.14)), `M16 ${i * 5}Q${x * 0.7} ${y - 8} ${x} ${y}Q${x * 0.72} ${y + w} 16 ${i * 5 + 12}Z`)).join('')}</g>`).join('') + rect(dk(c, 0.2), 51, 84, 9, 28) + path(dk(c, 0.34), 'M30 30H81Q84 74 56 88Q28 74 30 30Z') + path(c, 'M30 30H72Q74 70 52 86Q30 72 30 30Z') + oval(dk(c, 0.2), 55.6, 30, 26, 5.6) + oval(dk(c, 0.56), 55.6, 30.4, 21, 3.2) + struck(emblem, 56, 56, 27, c),
  spire: (c, emblem) => path(dk(c, 0.42), 'M55 -4L79 30L70 112H41L31 30Z') + path(c, 'M55 -4L31 30L41 112H52L57 34Z') + path(lt(c, 0.42), 'M55 -4L31 30L57 34Z') + path(dk(c, 0.2), 'M55 -4L79 30L57 34Z') + path(lt(c, 0.2), 'M20 74L33 58L38 112H27ZM90 80L78 64L74 112H84Z') + path(dk(c, 0.3), 'M33 58L38 112H33L29 74Z') + struck(emblem, 55, 62, 27, c),
  orb: (c, emblem) => path(dk(METAL.gold, 0.26), 'M36 112Q38 92 26 78L34 74Q46 86 55 88Q66 86 78 74L86 78Q72 94 75 112Z') + path(METAL.gold, 'M36 112Q40 92 28 78L34 75Q46 88 55 90Q50 100 52 112Z') + oval(dk(c, 0.38), 56, 46, 37) + oval(c, 54.4, 44.4, 34.6) + path(lt(c, 0.5), 'M27 38Q31 20 49 14Q36 23 33 42Z') + struck(emblem, 56, 47, 38, c) + around(0, 0, () => ''),
};

/** A trophy on its plinth, for what hardly anybody ever does. */
export const trophy = ({ form, metal, emblem }, seed) => splat(mix(METAL[metal], INK, 0.58), 55, 64, 50, seed, 17, 12) + plinth(METAL[metal]) + BODIES[form](METAL[metal], emblem);

const M = (key, form, metal, ribbon, emblem) => [key, { form, metal, ribbon, emblem }];
const T = (key, form, metal, emblem) => [key, { form, metal, emblem }];
const [RED, BLUE, GREEN, PLUM, SAND, SEA, NIGHT, PINK, ORANGE] = ['#b8433a', '#3f6fa3', '#4c8a5a', '#6f4a86', '#e9cf98', '#3f8f92', '#2f3866', '#d9788a', '#d98236'];

export const MEDALS = Object.fromEntries([
  M('first-step', 'round', 'iron', [SEA, SAND], 'quill-ink'), M('apprentice', 'hex', 'iron', [GREEN, SAND], 'skeleton-key'), M('ten-down', 'round', 'iron', [RED, SAND], 'anvil'), M('shipped', 'shield', 'iron', [BLUE, SAND], 'anchor'),
  M('lucky', 'round', 'iron', [GREEN, ORANGE], 'horseshoe'), M('seahorse', 'scallop', 'jade', [SEA, PINK], 'seahorse'), M('lantern', 'hex', 'bronze', [ORANGE, NIGHT], 'old-lantern'), M('early-bird', 'scallop', 'bronze', [ORANGE, SAND], 'hummingbird'),
  M('night-owl', 'round', 'bronze', [NIGHT, PLUM], 'owl'), M('explorer', 'star', 'bronze', [GREEN, SAND], 'compass'), M('bomb-squad', 'cross', 'bronze', [RED, NIGHT], 'hourglass'), M('golem-breaker', 'hex', 'bronze', [PLUM, SAND], 'thor-hammer'),
  M('steadfast', 'shield', 'bronze', [BLUE, RED], 'checked-shield'), M('tidy-sum', 'round', 'bronze', [SAND, RED], 'scales'), M('butterfly', 'scallop', 'rose', [PINK, SAND], 'butterfly'), M('snowflake', 'star', 'crystal', [BLUE, SAND], 'snowflake-2'),
  M('demon-slayer', 'cross', 'silver', [RED, SAND], 'winged-sword'), M('adept', 'star', 'silver', [BLUE, SAND], 'beveled-star'), M('jack', 'hex', 'silver', [PLUM, ORANGE], 'card-joker'), M('duelist', 'cross', 'silver', [RED, BLUE], 'crossed-swords'),
  M('centurion', 'round', 'silver', [RED, NIGHT], 'spartan-helmet'), M('builder', 'hex', 'silver', [ORANGE, BLUE], 'gears'), M('gem-cutter', 'star', 'crystal', [SEA, SAND], 'crystal-growth'), M('hundred-hours', 'scallop', 'silver', [NIGHT, SAND], 'ringing-bell'),
  M('homeowner', 'shield', 'silver', [GREEN, RED], 'key'), M('decorator', 'scallop', 'jade', [PLUM, SAND], 'amphora'), M('scarab', 'round', 'jade', [NIGHT, ORANGE], 'scarab-beetle'), M('swan', 'scallop', 'silver', [BLUE, PINK], 'swan'), M('lotus', 'star', 'rose', [GREEN, PINK], 'lotus'), M('harp', 'round', 'gold', [SEA, NIGHT], 'harp'),
  M('voyager', 'star', 'gold', [BLUE, SAND], 'drakkar'), M('expert', 'shield', 'gold', [RED, SAND], 'eagle-head'), M('ranger', 'cross', 'gold', [GREEN, SAND], 'bow-arrow'), M('elders-bane', 'hex', 'gold', [SEA, RED], 'mammoth'), M('samurai', 'cross', 'gold', [NIGHT, RED], 'samurai-helmet'), M('sage', 'star', 'jade', [GREEN, SAND], 'oak'),
  T('kingslayer', 'cup', 'gold', 'crown'), T('master', 'winged', 'gold', 'trophy-cup'), T('architect', 'cup', 'bronze', 'atlas'), T('dragons-hoard', 'cup', 'rose', 'spiked-dragon-head'),
  T('polymath', 'orb', 'amethyst', 'orbital'), T('warlord', 'winged', 'silver', 'castle'), T('ascendant', 'spire', 'crystal', 'feathered-wing'), T('hundred-days', 'cup', 'amethyst', 'lion'),
  T('thousand', 'winged', 'gold', 'eagle-emblem'), T('event-horizon', 'orb', 'crystal', 'black-hole-bolas'), T('landlord', 'spire', 'jade', 'greek-sphinx'), T('legend', 'spire', 'amethyst', 'infinity'),
]);

export const size = [W, H];
export const draw = (key, seed) => (MEDALS[key].ribbon ? medal : trophy)(MEDALS[key], seed);
