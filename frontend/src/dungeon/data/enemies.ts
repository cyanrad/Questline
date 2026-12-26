import { ENEMIES, KING, ORBS, type BossNumbers, type EnemyNumbers } from '../tuning.ts';
import type { Stroke } from './looks.ts';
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
    drawn?: { /** Nothing else is painted on it, not even eyes. */ plain: boolean; under: Stroke[]; over: Stroke[]; weapon: Stroke[]; long: number };
  };
}

export const ENEMY: Record<EnemyKind, EnemyData> = {
  goblet: { name: 'Goblet', worth: ORBS.worth.goblet, ...ENEMIES.goblet, sneaky: true, look: { color: 0xc3ee62, wears: 'skin', ears: true, weapon: 'knife' } } as EnemyData,
  goblin: { name: 'Goblin', worth: ORBS.worth.goblin, ...ENEMIES.goblin, look: { color: 0x3ecf72, wears: 'leather', ears: true, weapon: 'cleaver' } } as EnemyData,
  ogre: { name: 'Ogre', worth: ORBS.worth.ogre, ...ENEMIES.ogre, look: { color: 0xe3a25c, wears: 'scrap', ears: false, weapon: 'trunk' } } as EnemyData,
  king: { name: 'Ogre King', worth: ORBS.worth.king, boss: KING, ...ENEMIES.king, look: { color: 0xf0a040, wears: 'scrap', ears: false, weapon: 'club' } } as EnemyData,
};
export const isBoss = (kind: EnemyKind): boolean => !!ENEMY[kind].boss;
