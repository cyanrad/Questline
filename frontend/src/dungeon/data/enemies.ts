import { ENEMIES, KING, ORBS, type BossNumbers, type EnemyNumbers } from '../tuning.ts';
import { disc, type Stroke } from './looks.ts';
import type { Made } from './made.ts';

export type EnemyKind = keyof typeof ENEMIES | Made;

/** How an enemy behaves and looks. Its numbers are in tuning.ts. */
export interface EnemyData extends EnemyNumbers {
  name: string;
  /** What it adds to the meters that orbs drop from. */
  worth: number;
  boss?: BossNumbers;
  /** Prefers the back of the player, and runs for a moment once the others are dead. */
  sneaky?: boolean;
  look: {
    color: number; wears: 'skin' | 'leather' | 'scrap'; ears: boolean; weapon: 'knife' | 'cleaver' | 'trunk' | 'club';
    /** Drawn for it alone instead: the figure in a circle of radius 10, and what it holds along the x axis. */
    drawn?: { /** Nothing else is painted on it, not even eyes. */ plain: boolean; under: Stroke[]; over: Stroke[]; weapon: Stroke[]; long: number; /** How wide what it holds is. */ wide?: number };
  };
}

type Drawn = NonNullable<EnemyData['look']['drawn']>;
const drawn = (color: number, look: Omit<Drawn, 'plain'>, ears = false): EnemyData['look'] => ({ color, wears: 'skin', ears, weapon: 'knife', drawn: { plain: true, ...look } });

/** Seen from above, looking to the right. Each has one thing about it that tells what it does. */
const LOOKS = {
  /** A small one in a hood, with a stone in its sling. */
  slinger: drawn(0x8fc7f0, {
    under: [{ d: 'M-6-6Q-13-5-16.500 1-12 3.500-6 6Z', fill: '#4f82ab' }],
    over: [
      { d: 'M3.500-10Q6.500-5 5 0 6.500 5 3.500 10H-10V-10Z', fill: '#6aa3cd' },
      { d: 'M3.500-9.500Q6.500-5 5 0 6.500 5 3.500 9.500M-10 0H1', line: '#3f6f96', width: 1.3 },
      { d: `${disc(7, -3.2, 1.7)}${disc(7, 3.2, 1.7)}`, fill: '#12222f' },
    ],
    weapon: [{ d: 'M0 0Q6-3.500 13-1M0 0Q6 3.500 13 1', line: '#b98a5a', width: 1 }, { d: disc(14, 0, 2.6), fill: '#eef4fa' }], long: 17,
  }, true),
  /** A pot on the head, and a door that was once somebody's. */
  doorman: drawn(0xc98a6a, {
    under: [],
    over: [
      { d: 'M-10-5Q-3-8 3-6M-10 5Q-3 8 3 6', line: '#8c5539', width: 1.6 },
      { d: disc(-0.6, 0, 6.4), fill: '#5b5e68' },
      { d: disc(-0.6, 0, 5), fill: '#8b8f9b' },
      { d: 'M-4.200-2.600A4.200 4.200 0 0 1 1.200-3.600', line: '#d7dbe4', width: 1.1 },
      { d: `${disc(7, -3.4, 1.5)}${disc(7, 3.4, 1.5)}`, fill: '#ffcf8a' },
    ],
    weapon: [
      { d: 'M0-23H8V23H0Z', fill: '#4a2f1c' },
      { d: 'M1.200-21.800H6.800V-8H1.200ZM1.200-7.200H6.800V7.200H1.200ZM1.200 8H6.800V21.800H1.200Z', fill: '#b5804f' },
      { d: 'M4-21.800H6.800V21.800H4Z', fill: '#c9945f' },
      { d: 'M0-17.500H8V-14.500H0ZM0 14.500H8V17.500H0Z', fill: '#a4a7b3' },
      { d: disc(6, 4.2, 1.5), fill: '#ffe2a0' },
    ], long: 8, wide: 48,
  }),
  /** A band over the eyes, whose ends fly behind it, and a blade that is too long. */
  cutter: drawn(0xc77dc9, {
    under: [{ d: 'M-8-3Q-13-8-17-6.500-14-3-9 0Z', fill: '#7c3a80' }, { d: 'M-9-1Q-14 1-16.500 5-11 4.500-8 2Z', fill: '#944a98' }],
    over: [
      { d: 'M1.500-10Q5.500 0 1.500 10L7 10Q10.500 0 7-10Z', fill: '#4a1f50' },
      { d: 'M-8.500-2.500Q-3-4 2.500-5M-8.500 2.500Q-3 4 2.500 5', line: '#8d4791', width: 1.6 },
      { d: 'M5-5.200L8.400-2.200 5.600-2.600ZM5 5.200L8.400 2.200 5.600 2.600Z', fill: '#ffe3ff' },
    ],
    weapon: [
      { d: 'M0-1.200H9V1.200H0Z', fill: '#4a1f50' },
      { d: 'M8.600-3.400H10.400V3.400H8.600Z', fill: '#d9b36a' },
      { d: 'M10.400-1.800Q27-4.500 39 3 25 .800 10.400 1.800Z', fill: '#f6ecf8' },
      { d: 'M10.400 1.800Q25 .800 39 3 24 3.800 10.400 1.800Z', fill: '#b79dba' },
    ], long: 39, wide: 14,
  }),
  /** Goggles, soot, and more bottles than anybody should carry. */
  firebug: drawn(0xf08a5d, {
    under: [
      { d: `${disc(-10.5, -4.6, 3.4)}${disc(-11.6, 2.6, 3.4)}${disc(-7.4, 9, 3)}`, fill: '#5d8f7c' },
      { d: `${disc(-11.2, -5.4, 1.1)}${disc(-12.3, 1.8, 1.1)}${disc(-8, 8.300, 1)}`, fill: '#d8fff0' },
    ],
    over: [
      { d: 'M-10-6.500Q0-9.500 7-8M-10 6.500Q0 9.500 7 8', line: '#8a3f22', width: 1.800 },
      { d: `${disc(-3.6, -1.8, 2.2)}${disc(-5.6, 3, 1.4)}${disc(-.6, 3.6, 1.1)}`, fill: '#a85230' },
      { d: 'M4-10V10', line: '#33180e', width: 2.200 },
      { d: `${disc(5.6, -3.5, 3)}${disc(5.6, 3.5, 3)}`, fill: '#33180e' },
      { d: `${disc(5.9, -3.5, 1.8)}${disc(5.9, 3.5, 1.8)}`, fill: '#ffe9a0' },
    ],
    weapon: [{ d: 'M0-1.100H15V1.100H0Z', fill: '#6b4a2f' }, { d: 'M13-3.200Q21-4.600 25 0 21 4.600 13 3.200Z', fill: '#ff9a3c' }, { d: 'M14.500-1.700Q19-2.400 21.500 0 19 2.400 14.500 1.700Z', fill: '#fff3c4' }], long: 25, wide: 12,
  }),
  /** Two halves of a crate with a light inside, and teeth where they meet. */
  mimic: drawn(0xd9b36a, {
    under: [
      { d: 'M-14-13.500H1V13.500H-14ZM5-12.500H14V12.500H5Z', fill: '#4a3320' },
      { d: 'M-13-12.500H0V-4.500H-13ZM-13-3.900H0V3.900H-13ZM-13 4.500H0V12.500H-13ZM6-11.500H13V-4.200H6ZM6-3.600H13V3.600H6ZM6 4.200H13V11.500H6Z', fill: '#8a6440' },
      { d: 'M-13-12.500H-9.500V12.500H-13ZM10.500-11.500H13V11.500H10.500Z', fill: '#b58a58' },
    ],
    over: [
      { d: 'M-10-10H-1V10H-10Z', fill: '#8a6440' },
      { d: 'M-10-4.200H-1M-10 4.200H-1', line: '#4a3320', width: 0.7 },
      { d: 'M-1.500-10H1.200V10H-1.500Z', fill: '#4a3320' },
      { d: 'M1.200-9L5-7.200 1.200-5.400 5-3.600 1.200-1.800 5 0 1.200 1.800 5 3.600 1.200 5.400 5 7.200 1.200 9Z', fill: '#fff8e6' },
      { d: 'M9.500-7.500L6-5.800 9.500-4 6-2.200 9.500-.4 6 1.400 9.500 3.200 6 5 9.500 6.800V10H12V-10H9.500Z', fill: '#e9d9b8' },
      { d: `${disc(-4, -4.6, 2)}${disc(-4, 4.6, 2)}`, fill: '#1d120a' },
      { d: `${disc(-3.6, -4.6, 1.1)}${disc(-3.6, 4.6, 1.1)}`, fill: '#ffd35c' },
    ],
    weapon: [], long: 4,
  }),
  /** All keg, and two eyes that know about it. */
  fuse: drawn(0xe8c95a, {
    under: [
      { d: 'M-16-6.500Q-17 0-16 6.500L-4 9.500V-9.500Z', fill: '#6b4527' },
      { d: 'M-14.300-7H-12.300V7H-14.300ZM-8-9H-6V9H-8Z', fill: '#b9bcc6' },
    ],
    over: [
      { d: 'M-10-9Q-2-10-1 0-2 10-10 9Z', fill: '#7d5432' },
      { d: 'M-8-9.500H-6V9.500H-8Z', fill: '#b9bcc6' },
      { d: 'M-10-3.200H-2M-10 3.200H-2', line: '#55361d', width: 0.8 },
      { d: `${disc(5, -3.7, 2.7)}${disc(5, 3.7, 2.7)}`, fill: '#fffbe8' },
      { d: `${disc(5.8, -3.5, 1.2)}${disc(5.8, 3.5, 1.2)}`, fill: '#241a06' },
    ],
    weapon: [], long: 4,
  }),
  /** Dark fur, and a nose like a star, because it has no use for eyes. */
  burrower: drawn(0xd88fa0, {
    under: [
      { d: 'M9-1.500L16.500-5 13.500-1.200 17 0 13.500 1.200 16.500 5 9 1.500 14 7.500 8 4V-4L14-7.500Z', fill: '#ffb9c6' },
      { d: 'M-8-5Q-14-4-16 0-14 4-8 5Z', fill: '#57323f' },
    ],
    over: [
      { d: 'M5-10Q1-4 6.500-3V3Q1 4 5 10H-10V-10Z', fill: '#6d4150' },
      { d: 'M-8-3.500L-4-4.500M-8 0H-3.500M-8 3.500L-4 4.500M-1.500-7L2-7M-1.500 7L2 7', line: '#8f5a6b', width: 1.3 },
      { d: disc(9.4, 0, 2), fill: '#ffd9e0' },
      { d: `${disc(4.4, -4.8, 0.9)}${disc(4.4, 4.8, 0.9)}`, fill: '#1d0f14' },
    ],
    weapon: [], long: 4,
  }),
  /** Nobody has seen a face in there. */
  acolyte: drawn(0xa9b4ff, {
    under: [{ d: 'M-5-9Q-14-8-16.500 0-14 8-5 9Z', fill: '#4a5199' }],
    over: [
      { d: 'M4.500-10Q0-6 0 0T4.500 10H-10V-10Z', fill: '#6a74c4' },
      { d: 'M-9-5Q-4-3-4 0T-9 5', line: '#cfd6ff', width: 1.200 },
      { d: 'M2.500-5.600Q9.500-5 9.500 0T2.500 5.600Q.5 0 2.500-5.600Z', fill: '#12142b' },
      { d: `${disc(6, -2, 1)}${disc(6, 2, 1)}`, fill: '#ffffff' },
    ],
    weapon: [
      { d: 'M0-1H24V1H0Z', fill: '#5a5f96' },
      { d: disc(29, 0, 4.4), line: '#e6eaff', width: 1.700 },
      { d: disc(29, 0, 1.6), fill: '#ffffff' },
    ], long: 35, wide: 14,
  }),
};

export const ENEMY: Record<EnemyKind, EnemyData> = {
  goblet: { name: 'Goblet', worth: ORBS.worth.goblet, ...ENEMIES.goblet, sneaky: true, look: { color: 0xc3ee62, wears: 'skin', ears: true, weapon: 'knife' } } as EnemyData,
  goblin: { name: 'Goblin', worth: ORBS.worth.goblin, ...ENEMIES.goblin, look: { color: 0x3ecf72, wears: 'leather', ears: true, weapon: 'cleaver' } } as EnemyData,
  ogre: { name: 'Ogre', worth: ORBS.worth.ogre, ...ENEMIES.ogre, look: { color: 0xe3a25c, wears: 'scrap', ears: false, weapon: 'trunk' } } as EnemyData,
  slinger: { name: 'Slinger', worth: ORBS.worth.slinger, ...ENEMIES.slinger, look: LOOKS.slinger } as EnemyData,
  doorman: { name: 'Doorman', worth: ORBS.worth.doorman, ...ENEMIES.doorman, look: LOOKS.doorman } as EnemyData,
  cutter: { name: 'Cutter', worth: ORBS.worth.cutter, ...ENEMIES.cutter, look: LOOKS.cutter } as EnemyData,
  firebug: { name: 'Firebug', worth: ORBS.worth.firebug, ...ENEMIES.firebug, look: LOOKS.firebug } as EnemyData,
  mimic: { name: 'Mimic', worth: ORBS.worth.mimic, ...ENEMIES.mimic, look: LOOKS.mimic } as EnemyData,
  fuse: { name: 'Fuse', worth: ORBS.worth.fuse, ...ENEMIES.fuse, look: LOOKS.fuse } as EnemyData,
  burrower: { name: 'Burrower', worth: ORBS.worth.burrower, ...ENEMIES.burrower, look: LOOKS.burrower } as EnemyData,
  acolyte: { name: 'Acolyte', worth: ORBS.worth.acolyte, ...ENEMIES.acolyte, look: LOOKS.acolyte } as EnemyData,
  king: { name: 'Ogre King', worth: ORBS.worth.king, boss: KING, ...ENEMIES.king, look: { color: 0xf0a040, wears: 'scrap', ears: false, weapon: 'club' } } as EnemyData,
};
export const isBoss = (kind: EnemyKind): boolean => !!ENEMY[kind].boss;
