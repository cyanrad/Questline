import { CLASSES, type ClassId } from './data/abilities.ts';
import { CONSUMABLES } from './data/goods.ts';
import { ITEMS, STARTS, topOf, wearer, type ItemId, type Rarity, type Worn } from './data/items.ts';
import { NODES, TREES, type NodeId } from './data/nodes.ts';
import { PRACTICE, type Room } from './data/rooms.ts';
import { HALL } from './data/village.ts';
import { makeKit } from './rules/kit.ts';
import { build, roomAlone } from './rules/map.ts';
import { keyOf, type Piece } from './rules/made/install.ts';
import { World, type Before } from './rules/world.ts';

/** Somebody who has every ability. */
const LEVEL = 20;

/** A run with something that isn't in the game yet, where it can be felt best. Nothing in it is ever kept. */
export function trialOf(piece: Piece, who: ClassId, seed: number): World {
  const key = keyOf(piece.id);
  const kit = (id = who, worn?: Worn, rarities: Partial<Record<ItemId, Rarity>> = {}, nodes: NodeId[] = []) => makeKit(LEVEL, worn, rarities, nodes, id);
  const go = (room: Room, by = kit(), before: Before = {}): World => new World(room, seed, by, before);
  switch (piece.kind) {
    case 'class': return go(PRACTICE, kit(key));
    case 'item': {
      const item = ITEMS[key];
      return go(PRACTICE, kit(wearer(key), { ...STARTS[wearer(key)], [item.slot]: key }, { [key]: topOf(item) }));
    }
    case 'node': return go(PRACTICE, kit((Object.keys(CLASSES) as ClassId[]).find((c) => TREES[c].includes(NODES[key].division)), undefined, {}, [key]));
    case 'enemy': return go({ ...PRACTICE, enemies: [[860, 480], [1080, 720], [1500, 640]].map(([x, y]) => ({ kind: key, x, y, facing: 180 })) });
    case 'boss': return go(roomAlone(HALL, key));
    case 'chamber': return go(roomAlone(key));
    case 'consumable': return go(PRACTICE, kit(), { belt: { what: key, left: CONSUMABLES[key].carries } });
    case 'world': return go(build(key, seed));
    case 'resource': return go(PRACTICE);
  }
}
