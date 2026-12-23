import type { BossName } from '../bosses/art.js';

/** How each of the five celebrations behaves. Times are milliseconds, distances are pixels. */
export interface Tier {
  /** Size of one pixel of the number. */
  pitch: number;
  /** How long the number stays before it flies to the balance. */
  hold: number;
  /** The number crashes in instead of lighting up. */
  slam: boolean;
  sparks: number;
  rings: number;
  coins: number;
  shake: number;
  /** Strength of the beams behind the number, 0 to 1. */
  rays: number;
  flash: number;
  bolts: number;
  fireworks: number;
}

export const TIERS: Tier[] = [
  { pitch: 20, hold: 420, slam: false, sparks: 0, rings: 0, coins: 0, shake: 0, rays: 0, flash: 0, bolts: 0, fireworks: 0 },
  { pitch: 21, hold: 560, slam: false, sparks: 46, rings: 1, coins: 0, shake: 0, rays: 0, flash: 0, bolts: 0, fireworks: 0 },
  { pitch: 23, hold: 800, slam: true, sparks: 110, rings: 2, coins: 36, shake: 7, rays: 0.25, flash: 0.15, bolts: 0, fireworks: 0 },
  { pitch: 26, hold: 1150, slam: true, sparks: 190, rings: 3, coins: 110, shake: 14, rays: 0.6, flash: 0.38, bolts: 3, fireworks: 0 },
  { pitch: 30, hold: 2500, slam: true, sparks: 340, rings: 5, coins: 300, shake: 26, rays: 1, flash: 0.62, bolts: 9, fireworks: 7 },
];

export const LIGHT = 380;
export const FLY = 620;
export const STAGGER = 380;
/** Each point of impedance above 1 makes the number fight a little longer before it breaks through. */
const STRAIN = 110;
const BOSS_TIME = 2300;
/** The king takes longer to fall than anyone. */
const KING_TIME = 5000;

export interface Timing {
  /** When the boss is gone and the number begins. */
  number: number;
  /** When the number is fully in, and everything else goes off. */
  impact: number;
  leave: number;
  end: number;
}

export function timing(tier: number, impedance: number, boss: BossName | null): Timing {
  const t = TIERS[tier - 1];
  const number = !boss ? 0 : boss === 'king' ? KING_TIME : BOSS_TIME;
  const impact = number + LIGHT + (t.slam ? (impedance - 1) * STRAIN : 0);
  const leave = impact + t.hold;
  return { number, impact, leave, end: leave + STAGGER + 90 + FLY };
}
