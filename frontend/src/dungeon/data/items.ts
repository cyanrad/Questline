import type { Trait } from '../rules/traits.ts';
import { COMBOS } from '../tuning.ts';

export type Rarity = 0 | 1 | 2 | 3 | 4;
export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'] as const;
export type Slot = 'sword' | 'armor' | 'ring';
export type Style = 'all-round' | 'paladin' | 'berserker' | 'duelist' | 'fire' | 'hook' | 'timing' | 'Reckoning';

/** What one rarity changes. Everything that it doesn't mention stays as it was in the one before. */
export interface Tier {
  /** Rolled for every slash. */
  damage?: [number, number];
  /** Added to every slash. */
  more?: number;
  health?: number;
  /** Percent of the damage that it keeps away, rolled for every hit. */
  guard?: [number, number];
  /** What a dash costs more or less. */
  dash?: number;
  /** How much further the hook reaches, and how many hits bring it back. */
  reach?: number;
  hits?: number;
  charges?: number;
  /** What it does, which is one of the traits in rules/traits.ts. Its name can be empty. */
  trait?: { id: Trait; name: string; text: string };
}

export interface Item {
  name: string;
  slot: Slot;
  style: Style;
  /** The rarity of the first tier. */
  from: Rarity;
  tiers: Tier[];
  combo?: keyof typeof COMBOS;
  /** What has to be done to get it. Without one it is there from the start. */
  feat?: string;
  /** Not before this level. */
  level?: number;
}

const items = {
  // Swords
  common: {
    name: 'Common Sword', slot: 'sword', style: 'all-round', from: 0, tiers: [
      { damage: [1, 5] },
      { damage: [2, 6] },
      { damage: [3, 7], trait: { id: 'unbroken', name: 'Unbroken', text: 'A dash no longer ends your combo.' } },
      { damage: [4, 10] },
      { damage: [5, 12], trait: { id: 'fluent', name: 'Fluent', text: 'The first slash within 1.5 s of any ability is a finisher.' } },
    ],
  },
  headsman: {
    name: 'Headsman', slot: 'sword', style: 'berserker', from: 1, combo: 'heavy', feat: 'Kill an ogre', tiers: [
      { damage: [4, 9], trait: { id: 'heavy', name: '', text: 'Two slashes to a combo. They take 40% longer and reach 25% further.' } },
      { damage: [5, 11], trait: { id: 'drop', name: 'The drop', text: 'Hold the finisher to charge it. Let go on the glint for double damage.' } },
      { damage: [6, 13] },
      { damage: [8, 15], trait: { id: 'committed', name: 'Committed', text: 'Goblets and goblins can’t interrupt a charge. A kill on the glint gives all stamina back.' } },
    ],
  },
  needle: {
    name: 'Needle', slot: 'sword', style: 'duelist', from: 2, combo: 'thrust', feat: 'Kill 5 enemies from behind that never noticed you, in one run', tiers: [
      { damage: [3, 5], trait: { id: 'point', name: 'Point', text: 'Long, narrow thrusts. From behind they deal double, from the front a quarter less.' } },
      { damage: [4, 7] },
      { damage: [7, 11], trait: { id: 'threaded', name: 'Threaded', text: 'Vaulting over an enemy marks its back for 3 s. Hitting the mark readies Vault again.' } },
    ],
  },
  warden: {
    name: 'Warden’s Edge', slot: 'sword', style: 'paladin', from: 1, feat: 'Deflect 10 attacks in one run', tiers: [
      { damage: [2, 5] },
      { damage: [3, 6], trait: { id: 'ledger', name: 'Ledger', text: 'A deflect stores the damage of the attack, up to 25. A finisher within 4 s deals it on top.' } },
      { damage: [4, 8] },
      { damage: [5, 10], trait: { id: 'paid', name: 'Paid in full', text: 'Deflecting again with something stored releases it around you, and stuns.' } },
    ],
  },
  chain: {
    name: 'Long Chain', slot: 'sword', style: 'hook', from: 4, level: 20, feat: 'Kill the king with 5 good pulls in the fight', tiers: [
      { damage: [5, 11], charges: 3, trait: { id: 'leash', name: 'Leash', text: 'The hook holds 3 charges. For 2 s after a pull, slashes deal 75% more to that enemy. All others take 25% less.' } },
    ],
  },

  // Armor
  chainmail: {
    name: 'Chainmail', slot: 'armor', style: 'all-round', from: 0, tiers: [
      { health: 100, guard: [10, 12] },
      { health: 110, guard: [13, 15] },
      { health: 120, guard: [16, 18], trait: { id: 'strike back', name: 'Strike back', text: 'For 2 s after being hit, your slashes win back up to 40% of what you lost.' } },
      { health: 135, guard: [21, 23] },
      { health: 150, guard: [25, 27], trait: { id: 'get even', name: 'Get even', text: 'Abilities win health back too. Winning back all of it refills your stamina.' } },
    ],
  },
  plate: {
    name: 'Town Guard Plate', slot: 'armor', style: 'paladin', from: 1, feat: 'Deflect an ogre’s slam', tiers: [
      { health: 120, guard: [17, 19], dash: 5 },
      { health: 130, guard: [20, 22], trait: { id: 'full guard', name: 'Full guard', text: 'Deflect works in every direction, and stops every attack that lands in its window.' } },
      { health: 145, guard: [26, 28] },
      { health: 160, guard: [30, 32], trait: { id: 'iron', name: 'Wall of iron', text: 'After three deflects within 6 s, the next one stuns everything near you.' } },
    ],
  },
  leathers: {
    name: 'Runner’s Leathers', slot: 'armor', style: 'duelist', from: 0, feat: '5 perfect dodges in one run', tiers: [
      { health: 85, guard: [4, 6], dash: -4 },
      { health: 90, guard: [6, 8] },
      { health: 95, guard: [8, 10], trait: { id: 'left behind', name: 'Left behind', text: 'A perfect dodge leaves an afterimage that enemies attack for 1 s.' } },
      { health: 105, guard: [11, 13] },
      { health: 115, guard: [13, 15], trait: { id: 'second wind', name: 'Second wind', text: 'A perfect dodge makes the next Vault within 3 s free and ready.' } },
    ],
  },
  straps: {
    name: 'Butcher’s Straps', slot: 'armor', style: 'berserker', from: 2, feat: 'Kill the king without drinking a flask', tiers: [
      { health: 140, guard: [0, 0], trait: { id: 'wounds', name: 'Open wounds', text: 'Health lost in the last 5 s becomes damage on your next finisher that hits, one for one.' } },
      { health: 155, guard: [5, 7] },
      { health: 170, guard: [8, 10], trait: { id: 'bloodburst', name: 'Bloodburst', text: 'With 40 or more of it, that finisher hits all around you and stuns.' } },
    ],
  },
  apron: {
    name: 'Smith’s Apron', slot: 'armor', style: 'fire', from: 1, feat: 'Kill 5 enemies with fire', tiers: [
      { health: 105, guard: [9, 11], trait: { id: 'fireproof', name: '', text: 'Fire hurts you half as much.' } },
      { health: 115, guard: [12, 14], trait: { id: 'quench', name: 'Quench', text: 'Crossing fire sets your sword alight for 4 s. Its finishers set enemies on fire.' } },
      { health: 130, guard: [16, 18] },
      { health: 135, guard: [18, 20], trait: { id: 'forge', name: 'Forge', text: 'A Plunge leaves a burning ring for 3 s. It hurts everyone but you, and lights your sword.' } },
    ],
  },

  // Rings
  steel: {
    name: 'Steel Ring', slot: 'ring', style: 'all-round', from: 0, tiers: [
      { more: 1 },
      { more: 2 },
      { more: 2, trait: { id: 'whetted', name: 'Whetted', text: 'The first slash after a dash rolls its highest damage.' } },
      { more: 3 },
      { more: 3, trait: { id: 'variety', name: 'Variety', text: 'An ability costs half if the one before it was a different one. Reckoning then needs 75 Resolve.' } },
    ],
  },
  fisher: {
    name: 'Fisher’s Ring', slot: 'ring', style: 'hook', from: 1, feat: 'Hook 3 enemies out of one group and kill them', tiers: [
      { more: 1, reach: 0.15 },
      { trait: { id: 'bowling', name: 'Bowling', text: 'Whoever is being pulled knocks over those in the way, which stuns them.' } },
      { more: 2, reach: 0.3, hits: 3 },
      { more: 4, trait: { id: 'reel in', name: 'Reel in', text: 'A pull that makes a heavy enemy stumble carries you to him, straight into a Plunge.' } },
    ],
  },
  signet: {
    name: 'Signet of Grudges', slot: 'ring', style: 'berserker', from: 2, feat: 'Kill the king with less than 20 health', tiers: [
      { more: 1, trait: { id: 'grudge', name: 'Grudge', text: 'Whoever hit you last is marked. Kill it before hitting anyone else to win back 12 health.' } },
      { more: 3 },
      { more: 7, trait: { id: 'settled', name: 'Settled', text: 'A settled grudge fills 40 Resolve. Heavy enemies are settled by three finishers in a row without being hit.' } },
    ],
  },
  metronome: {
    name: 'Metronome', slot: 'ring', style: 'timing', from: 2, feat: 'Land 10 finishers without being hit', tiers: [
      { more: 1, trait: { id: 'beat', name: 'On the beat', text: 'The sword glints when the next slash can start. Clicking right then costs no stamina.' } },
      { more: 3 },
      { more: 5, trait: { id: 'three in time', name: 'Three in time', text: 'A combo entirely on the beat ends in a finisher that cuts 100 units through everything ahead.' } },
    ],
  },
  crown: {
    name: 'The Goblin Crown', slot: 'ring', style: 'Reckoning', from: 4, level: 20, feat: 'Kill the king without being hit in his second phase', tiers: [
      { more: 5, trait: { id: 'hollow', name: 'Hollow crown', text: 'Reckoning needs half a bar. Being hit empties it, and flasks heal half as much.' } },
    ],
  },
} satisfies Record<string, Item>;

export type ItemId = keyof typeof items;
export const ITEMS: Record<ItemId, Item> = items;
export const ITEM_IDS = Object.keys(items) as ItemId[];
export const topOf = (item: Item): Rarity => (item.from + item.tiers.length - 1) as Rarity;

/** The tiers that count at some rarity. */
export const tiersAt = (item: Item, rarity: Rarity): Tier[] => item.tiers.slice(0, rarity - item.from + 1);
export const statsAt = (item: Item, rarity: Rarity): Omit<Tier, 'trait'> => Object.assign({}, ...tiersAt(item, rarity), { trait: undefined });

export type Worn = Record<Slot, ItemId>;
export const STARTING_GEAR: Worn = { sword: 'common', armor: 'chainmail', ring: 'steel' };
