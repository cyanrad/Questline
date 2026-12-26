import { CLASSES, CLASS_IDS, type ClassId } from '../data/abilities.ts';
import { ITEMS, ITEM_IDS, STARTS, topOf, wearer, type ItemId, type Rarity, type Slot, type Worn } from '../data/items.ts';
import { ENEMY, isBoss, type EnemyKind } from '../data/enemies.ts';
import { NODES, ROOTS, TREES, beside, connected, type NodeId } from '../data/nodes.ts';
import { LEVELS, ORBS } from '../tuning.ts';
import { CONSUMABLES } from '../data/goods.ts';
import { isMade, type Made } from '../data/made.ts';
import { makeKit, type Kit } from './kit.ts';

/** Goes up when an older app couldn't make sense of a save anymore. */
const FORMAT = 2;
export type Orb = 1 | 2 | 3 | 4;
export const ORB_KINDS: Orb[] = [1, 2, 3, 4];

/** Everything that lasts between runs. It is saved as it is. */
export interface Hero {
  format: number;
  /** The same for as long as this hero exists, on every device. */
  origin: string;
  /** Who goes into the next run. The orbs and what was found belong to all of them. */
  class: ClassId;
  /** Each other class’s progression, until it is their turn again. */
  others: Partial<Record<ClassId, Pick<Hero, 'worn' | 'nodes' | 'level' | 'xp'>>>;
  level: number;
  /** Since that level. */
  xp: number;
  /** What was already given XP for, so that nothing counts twice. */
  counted: string[];
  /** What was found, and how rare it is by now. */
  items: Partial<Record<ItemId, Rarity>>;
  worn: Worn;
  orbs: Record<Orb, number>;
  /** How far the next orb of each kind is. */
  meters: Record<Orb, number>;
  nodes: NodeId[];
  /** Enemies killed with fire so far. */
  burnt: number;
  /** The worlds that were finished. */
  done: string[];
  shortcut: boolean;
  king: boolean;
  /** The other bosses who have stood up before. */
  met: EnemyKind[];
  /** What was picked up and brewed, and what hangs at the belt. */
  goods: Record<Made, number>;
  belt: Made | null;
  /** Seconds spent in runs, and when the last one was. */
  played: number;
  lastPlayed: number;
}

export function newHero(origin: string): Hero {
  return {
    format: FORMAT, origin, class: 'warrior', others: {}, level: 0, xp: 0, counted: [],
    items: Object.fromEntries(Object.values(STARTS).flatMap((worn) => Object.values(worn)).map((id) => [id, 0])), worn: { ...STARTS.warrior },
    orbs: { 1: 0, 2: 0, 3: 0, 4: 0 }, meters: { 1: 0, 2: 0, 3: 0, 4: 0 }, nodes: [], burnt: 0, done: [], shortcut: false, king: false, met: [], goods: {}, belt: null, played: 0, lastPlayed: 0,
  };
}

/** Somebody who has everything, to try things out with. No points are spent, so that each node can be looked at alone. */
export function readyHero(origin: string): Hero {
  const hero = newHero(origin);
  return {
    ...hero, level: LEVELS.most, others: Object.fromEntries(CLASS_IDS.filter((id) => id !== hero.class).map((id) => [id, { worn: { ...STARTS[id] }, level: LEVELS.most, xp: 0, nodes: [] }])), orbs: { 1: 99, 2: 99, 3: 99, 4: 99 }, shortcut: true, king: true,
    items: Object.fromEntries(ITEM_IDS.map((id) => [id, topOf(ITEMS[id])])),
  };
}

/** Reads what was saved. Fails if that was by a newer app, because writing it again would lose what this one doesn't know. */
export function readHero(text: string): Hero {
  const raw = JSON.parse(text) as Partial<Hero> | null;
  if (typeof raw?.format !== 'number' || typeof raw.origin !== 'string') throw new Error('This is not a save of the dungeon.');
  if (raw.format > FORMAT) throw new Error('This save is from a newer version of Questline. Update the app to play on.');
  const fresh = newHero(raw.origin);
  // A class that came later brings what it starts with.
  const hero = { ...fresh, ...raw, format: FORMAT, items: { ...fresh.items, ...raw.items } };
  // Before v2 the active class and every previously equipped class shared one XP pool.
  if (raw.format === 1) {
    for (const other of Object.values(hero.others).filter((o) => !!o)) {
      other.level = hero.level;
      other.xp = hero.xp;
    }
    // Refund disconnected nodes when the map changes, preserving unknown future nodes.
    for (const build of [hero, ...Object.values(hero.others)].filter((o) => !!o)) {
      const reachable = connected(build.nodes);
      build.nodes = build.nodes.filter((id) => !NODES[id] || reachable.includes(id));
    }
  }
  return hero;
}

/** What it takes to get from this level to the next. */
export const needed = (level: number): number => Math.round(LEVELS.first * LEVELS.grows ** level);

/** The only way to get XP, wherever it is from. The same id of the same source never counts twice. Returns how many levels it gave. */
export function gainXP(hero: Hero, amount: number, source: string, id: string): number {
  const name = `${source}:${id}`;
  if (!(amount > 0) || hero.counted.includes(name)) return 0;
  hero.counted.push(name);
  const before = hero.level;
  hero.xp += amount;
  while (hero.level < LEVELS.most && hero.xp >= needed(hero.level)) {
    hero.xp -= needed(hero.level);
    hero.level++;
  }
  if (hero.level === LEVELS.most) hero.xp = 0;
  return hero.level - before;
}

/** A source that can't give anything anymore, like a run that is over, doesn't have to be remembered. */
export function forget(hero: Hero, source: string): void {
  hero.counted = hero.counted.filter((name) => !name.startsWith(`${source}:`));
}

/** What a kill gives, apart from XP. Returns the orbs that it dropped. */
export function collect(hero: Hero, kind: EnemyKind): Orb[] {
  const fill = (orb: Orb, worth: number, full: number): Orb[] => {
    hero.meters[orb] += worth;
    if (hero.meters[orb] < full) return [];
    hero.meters[orb] -= full;
    hero.orbs[orb]++;
    return [orb];
  };
  const worth = ENEMY[kind].worth;
  return [...fill(1, worth, ORBS.uncommon), ...fill(2, worth, ORBS.rare), ...fill(3, Number(isBoss(kind)), ORBS.epic)];
}

export const xpOf = (kind: EnemyKind): number => ENEMY[kind].xp;

// Items

export function find(hero: Hero, item: ItemId): boolean {
  if (hero.items[item] !== undefined) return false;
  hero.items[item] = ITEMS[item].from;
  return true;
}

export function wear(hero: Hero, item: ItemId): void {
  if (hero.items[item] !== undefined && wearer(item) === hero.class) hero.worn[ITEMS[item].slot] = item;
}

/** The orb that would make an item rarer, if it can become any rarer. */
export function orbFor(hero: Hero, item: ItemId): Orb | null {
  const rarity = hero.items[item];
  return rarity === undefined || rarity >= topOf(ITEMS[item]) ? null : ((rarity + 1) as Orb);
}

export function raise(hero: Hero, item: ItemId): boolean {
  const orb = orbFor(hero, item);
  if (!orb || !hero.orbs[orb]) return false;
  hero.orbs[orb]--;
  hero.items[item] = orb;
  return true;
}

/** Lets somebody of another class go on. Everybody keeps what they wear and what they have learnt. */
export function turnInto(hero: Hero, id: ClassId): void {
  if (id === hero.class) return;
  hero.others[hero.class] = { worn: hero.worn, nodes: hero.nodes, level: hero.level, xp: hero.xp };
  // A class that was made brings what it starts with.
  for (const item of Object.values(STARTS[id])) hero.items[item] ??= ITEMS[item].from;
  const build = hero.others[id] ?? { worn: { ...STARTS[id] }, nodes: [], level: 0, xp: 0 };
  delete hero.others[id];
  Object.assign(hero, { class: id, ...build });
}

// Skill tree

export const pointsLeft = (hero: Hero): number => Math.max(0, hero.level - hero.nodes.length);
export const canOpen = (hero: Hero, id: NodeId): boolean =>
  !hero.nodes.includes(id) && pointsLeft(hero) > 0 && TREES[hero.class].includes(NODES[id].division) && (ROOTS[hero.class].includes(id) || beside(id).some((other) => hero.nodes.includes(other)));

export function open(hero: Hero, id: NodeId): boolean {
  if (!canOpen(hero, id)) return false;
  hero.nodes.push(id);
  return true;
}

/** What closes along with a node, because nothing else holds it. The node itself is one of them. */
export function closing(hero: Hero, id: NodeId): NodeId[] {
  if (!hero.nodes.includes(id)) return [];
  const left = connected(hero.nodes.filter((other) => other !== id));
  return hero.nodes.filter((other) => !left.includes(other));
}

export function close(hero: Hero, id: NodeId): void {
  const gone = closing(hero, id);
  hero.nodes = hero.nodes.filter((other) => !gone.includes(other));
}

/** What this hero goes into a run with. */
export function kitOf(hero: Hero): Kit {
  // Something that another version of the app knew stays in the save, but can't do anything here.
  const start = STARTS[hero.class];
  const worn = Object.fromEntries((Object.keys(start) as Slot[]).map((slot) => [slot, ITEMS[hero.worn[slot]] ? hero.worn[slot] : start[slot]])) as Worn;
  return makeKit(hero.level, worn, hero.items, hero.nodes.filter((id) => NODES[id]), hero.class);
}

// Goods

export const has = (hero: Hero, what: Made): number => hero.goods[what] ?? 0;
export const canBrew = (hero: Hero, what: Made): boolean => CONSUMABLES[what].needs.every((n) => has(hero, n.what) >= n.count);

/** Turns what was found into something to take along, and hangs the first one at the belt. */
export function brew(hero: Hero, what: Made): boolean {
  if (!canBrew(hero, what)) return false;
  for (const n of CONSUMABLES[what].needs) hero.goods[n.what] = has(hero, n.what) - n.count;
  hero.goods[what] = has(hero, what) + 1;
  if (!hero.belt || !has(hero, hero.belt)) hero.belt = what;
  return true;
}
/** What goes along into a run. */
export const beltOf = (hero: Hero): { what: Made; left: number } | null =>
  hero.belt && CONSUMABLES[hero.belt] && has(hero, hero.belt) ? { what: hero.belt, left: Math.min(has(hero, hero.belt), CONSUMABLES[hero.belt].carries) } : null;

// What isn't there anymore

/** What this hero uses, but doesn't exist here. */
export const lacks = (hero: Hero): string[] => [
  ...(CLASSES[hero.class] ? [] : [hero.class]), ...Object.values(hero.worn).filter((id) => !ITEMS[id]), ...hero.nodes.filter((id) => isMade(id) && !NODES[id]), ...(hero.belt && !CONSUMABLES[hero.belt] ? [hero.belt] : []),
];

/** Lets a hero go on without what was taken out of the game again. Points that were spent on it come back. */
export function settle(hero: Hero): boolean {
  if (!lacks(hero).length) return false;
  if (!CLASSES[hero.class]) turnInto(hero, 'warrior');
  for (const slot of Object.keys(hero.worn) as Slot[]) if (!ITEMS[hero.worn[slot]]) hero.worn[slot] = STARTS[hero.class][slot];
  hero.nodes = connected(hero.nodes.filter((id) => !isMade(id) || NODES[id]));
  if (hero.belt && !CONSUMABLES[hero.belt]) hero.belt = null;
  return true;
}
