import type { ItemId } from '../data/items.ts';
import type { Made } from '../data/made.ts';
import { find, collect, has, gainXP, kitOf, xpOf, type Hero, type Orb } from './hero.ts';
import type { World } from './world.ts';

/** What the last moments of a run have given. */
export interface Harvest {
  /** Whether anything about the hero is different now. */
  changed: boolean;
  xp: number;
  levels: number;
  items: ItemId[];
  orbs: { orb: Orb; x: number; y: number }[];
  /** What was picked up. */
  goods: Made[];
}

/** Takes in what happened in the world since the last time, before the screen forgets it. `run` has to be another name for every run. */
export function reap(w: World, hero: Hero, run: string): Harvest {
  const got: Harvest = { changed: false, xp: 0, levels: 0, items: [], orbs: [], goods: [] };
  for (const h of w.happenings) {
    if (h.type === 'feat') {
      if (find(hero, h.item)) got.items.push(h.item);
    } else if (h.type === 'found' || h.type === 'used') {
      hero.goods[h.what] = Math.max(0, has(hero, h.what) + (h.type === 'found' ? 1 : -1));
      if (h.type === 'found') got.goods.push(h.what);
      got.changed = true;
    } else if (h.type === 'die') {
      const before = hero.counted.length;
      got.levels += gainXP(hero, xpOf(h.kind), run, String(h.id));
      if (hero.counted.length === before) continue;
      got.xp += xpOf(h.kind);
      got.orbs.push(...collect(hero, h.kind).map((orb) => ({ orb, x: h.x, y: h.y })));
    }
  }
  got.changed ||= got.xp > 0 || got.items.length > 0;
  const note = <K extends 'burnt' | 'shortcut' | 'king'>(what: K, now: Hero[K]): void => {
    if (hero[what] === now) return;
    hero[what] = now;
    got.changed = true;
  };
  note('burnt', w.burnt);
  if (w.shortcut) note('shortcut', true);
  // He has stood up, or is dead already.
  const who = w.met;
  if (who === 'king') note('king', true);
  else if (who && !hero.met.includes(who)) {
    hero.met.push(who);
    got.changed = true;
  }
  const world = w.room.chamber?.world ?? 'village';
  if (w.won && !hero.done.includes(world)) {
    hero.done.push(world);
    got.changed = true;
  }
  if (got.levels) w.learn(kitOf(hero));
  return got;
}
