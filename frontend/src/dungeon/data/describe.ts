import type { Rarity, Tier } from './items.ts';

/** What the numbers of an item mean, one line for each. */
export function describe(tier: Omit<Tier, 'trait'>): string[] {
  const signed = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
  const range = ([low, high]: [number, number]): string => (low === high ? `${low}` : `${low} to ${high}`);
  return [
    tier.damage && `${range(tier.damage)} damage`,
    tier.more && `${signed(tier.more)} damage`,
    tier.health && `${tier.health} health`,
    tier.stamina && `${tier.stamina} stamina`,
    tier.guard && `${range(tier.guard)}% less damage`,
    tier.dash && `Dash costs ${signed(tier.dash)} stamina`,
    tier.reach && `${signed(Math.round(tier.reach * 100))}% hook reach`,
    tier.hits && `${tier.hits} hits bring the hook back`,
    tier.charges && `${tier.charges} hook charges`,
  ].filter((line) => typeof line === 'string');
}

/** The numbers that matter most, to be shown large. The first and the last of a range are apart. */
export interface Figure { sign?: string; range: number[]; unit: string }
export const figures = ({ damage, more, health, stamina, guard }: Omit<Tier, 'trait'>): Figure[] => [
  ...(damage ? [{ range: damage, unit: 'damage' }] : []),
  ...(more ? [{ sign: '+', range: [more], unit: 'damage' }] : []),
  ...(health ? [{ range: [health], unit: 'health' }] : []),
  ...(stamina ? [{ range: [stamina], unit: 'stamina' }] : []),
  ...(guard?.[1] ? [{ range: guard, unit: '% less damage' }] : []),
];

/** The color of each rarity, which its orb has too. */
export const RARITY_TONES: Record<Rarity, string> = { 0: '#a1a1aa', 1: '#5fd38a', 2: '#5fa8ff', 3: '#b486ff', 4: '#ffb04a' };
