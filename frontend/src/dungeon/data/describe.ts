import type { Item, Rarity, Tier } from './items.ts';

/** What the numbers of an item mean, one line for each. */
export function describe(tier: Omit<Tier, 'trait'>): string[] {
  const signed = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
  const range = ([low, high]: [number, number]): string => (low === high ? `${low}` : `${low} to ${high}`);
  return [
    tier.damage && `${range(tier.damage)} damage`,
    tier.more && `${signed(tier.more)} damage`,
    tier.health && `${tier.health} health`,
    tier.guard && `${range(tier.guard)}% less damage taken`,
    tier.dash && `Dash costs ${signed(tier.dash)} stamina`,
    tier.reach && `${signed(Math.round(tier.reach * 100))}% hook reach`,
    tier.hits && `${tier.hits} hits bring the hook back`,
    tier.charges && `${tier.charges} hook charges`,
  ].filter((line) => typeof line === 'string');
}

/** The color of each rarity, which its orb has too. */
export const RARITY_TONES: Record<Rarity, string> = { 0: '#a1a1aa', 1: '#5fd38a', 2: '#5fa8ff', 3: '#b486ff', 4: '#ffb04a' };
export const STYLE_NAMES: Record<Item['style'], string> = {
  'all-round': 'All-round', paladin: 'Paladin', berserker: 'Berserker', duelist: 'Duelist', fire: 'Fire', hook: 'Chain hook', timing: 'Timing', Reckoning: 'Reckoning',
};
