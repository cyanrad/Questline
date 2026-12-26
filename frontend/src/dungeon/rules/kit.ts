import { ITEMS, STARTS, statsAt, tiersAt, type ItemId, type Rarity, type Slot, type Worn } from '../data/items.ts';
import type { NodeId } from '../data/nodes.ts';
import { CLASSES, type ClassData, type ClassId } from '../data/abilities.ts';
import { COMBOS, FLASK, HOOK, STAMINA, type Slash } from '../tuning.ts';
import type { Trait } from './traits.ts';

/** What somebody goes into a run with, worked out from their level, gear and skill points. */
export interface Kit {
  level: number;
  class: ClassData;
  worn: Worn;
  damage: [number, number];
  more: number;
  health: number;
  stamina: number;
  guard: [number, number];
  /** What a dash costs more or less than usual. */
  dash: number;
  combo: Slash[];
  hook: { reach: number; hits: number; charges: number };
  flasks: number;
  traits: Set<Trait>;
}

export const flasksAt = (level: number): number => Math.min(FLASK.most, FLASK.count + Math.floor(level / FLASK.every));

export function makeKit(level = 0, worn?: Worn, rarities: Partial<Record<ItemId, Rarity>> = {}, nodes: readonly NodeId[] = [], id: ClassId = 'warrior'): Kit {
  worn ??= STARTS[id];
  const rarity = (id: ItemId): Rarity => Math.max(ITEMS[id].from, rarities[id] ?? 0) as Rarity;
  const all = (['sword', 'armor', 'ring'] as Slot[]).map((slot) => worn![slot]);
  const stats = Object.assign({}, ...all.map((id) => statsAt(ITEMS[id], rarity(id))));
  const more = all.reduce((sum, id) => sum + (statsAt(ITEMS[id], rarity(id)).more ?? 0), 0);
  return {
    level, class: CLASSES[id], worn, more,
    damage: stats.damage, health: stats.health, stamina: stats.stamina ?? STAMINA.most, guard: stats.guard, dash: stats.dash ?? 0,
    combo: CLASSES[id].combo ?? COMBOS[ITEMS[worn.sword].combo ?? 'plain'],
    hook: { reach: HOOK.reach * (1 + (stats.reach ?? 0)), hits: stats.hits ?? HOOK.hits, charges: stats.charges ?? HOOK.charges },
    flasks: flasksAt(level),
    traits: new Set<Trait>([...all.flatMap((id) => tiersAt(ITEMS[id], rarity(id)).flatMap((t) => (t.trait ? [t.trait.id] : []))), ...nodes]),
  };
}
