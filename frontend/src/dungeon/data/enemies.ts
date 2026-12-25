import { ENEMIES, type EnemyNumbers } from '../tuning.ts';

export type EnemyKind = keyof typeof ENEMIES;

/** How an enemy behaves and looks. Its numbers are in tuning.ts. */
export interface EnemyData extends EnemyNumbers {
  /** Prefers the back of the player, and runs for a moment once the others are dead. */
  sneaky?: boolean;
  /** Barely anything: a color, and how long the line in its hand is. */
  look: { color: number; weapon: 'knife' | 'cleaver' | 'trunk' };
}

export const ENEMY: Record<EnemyKind, EnemyData> = {
  goblet: { ...ENEMIES.goblet, sneaky: true, look: { color: 0xc3ee62, weapon: 'knife' } } as EnemyData,
  goblin: { ...ENEMIES.goblin, look: { color: 0x3ecf72, weapon: 'cleaver' } } as EnemyData,
  ogre: { ...ENEMIES.ogre, look: { color: 0xe3a25c, weapon: 'trunk' } } as EnemyData,
};
