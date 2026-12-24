import { Rarity } from '../../bindings/questline/core/config/models.js';

/** From the most ordinary to the luckiest. */
export const RARITIES: { rarity: Rarity; name: string; color: string }[] = [
  { rarity: Rarity.Common, name: 'Common', color: '#cfd6e4' },
  { rarity: Rarity.Rare, name: 'Rare', color: '#4fa8ff' },
  { rarity: Rarity.Epic, name: 'Epic', color: '#b86bff' },
  { rarity: Rarity.Legendary, name: 'Legendary', color: '#ffb02e' },
];
