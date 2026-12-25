import { ENEMIES, type EnemyNumbers } from '../tuning.ts';

export type EnemyKind = keyof typeof ENEMIES;

/** How an enemy behaves and looks. Its numbers are in tuning.ts. */
export interface EnemyData extends EnemyNumbers {
  /** Prefers the back of the player, and runs for a moment once the others are dead. */
  sneaky?: boolean;
  look: { color: number; wears: 'skin' | 'leather' | 'scrap'; ears: boolean; weapon: 'knife' | 'cleaver' | 'trunk' | 'club' };
}

export const ENEMY: Record<EnemyKind, EnemyData> = {
  goblet: { ...ENEMIES.goblet, sneaky: true, look: { color: 0xc3ee62, wears: 'skin', ears: true, weapon: 'knife' } } as EnemyData,
  goblin: { ...ENEMIES.goblin, look: { color: 0x3ecf72, wears: 'leather', ears: true, weapon: 'cleaver' } } as EnemyData,
  ogre: { ...ENEMIES.ogre, look: { color: 0xe3a25c, wears: 'scrap', ears: false, weapon: 'trunk' } } as EnemyData,
  king: { ...ENEMIES.king, look: { color: 0xf0a040, wears: 'scrap', ears: false, weapon: 'club' } } as EnemyData,
};
