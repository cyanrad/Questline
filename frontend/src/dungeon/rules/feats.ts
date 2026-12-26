import type { ItemId } from '../data/items.ts';
import { ITEMS, wearer } from '../data/items.ts';
import type { Hooks } from './traits.ts';
import type { World } from './world.ts';

const DODGES = 5;
const DEFLECTS = 10;
const FIRES = 5;
const HOOKED = 3;
const SILENT = 5;
const FINISHERS = 10;
const PULLS = 5;
const NARROW = 20;
const REFRACTED = 3;
const CAUGHT = 4;

const add = (w: World, what: string): number => (w.count[what] = (w.count[what] ?? 0) + 1);

export function earn(w: World, item: ItemId): void {
  if (w.earned.has(item) || wearer(item) !== w.kit.class.id || w.kit.level < (ITEMS[item].level ?? 0)) return;
  w.earned.add(item);
  w.tell({ type: 'feat', item, x: w.player.x, y: w.player.y });
}

/** Watches for the deeds that items are given for. */
export const FEATS: Hooks = {
  dodges: (w) => void (add(w, 'dodges') >= DODGES && earn(w, 'leathers')),
  deflects(w, by) {
    if (add(w, 'deflects') >= DEFLECTS) earn(w, 'warden');
    if (by?.kind === 'ogre' && by.attack.name === 'slam') earn(w, 'plate');
  },
  banishes: (w, e) => void (e.kind === 'ogre' && earn(w, 'mantle')),
  refracts: (w, count) => void (count >= REFRACTED && earn(w, 'splinter')),
  collapses: (w, count) => void (count >= CAUGHT && earn(w, 'horizon')),
  drinks: (w) => void add(w, 'drinks'),
  hurt(w) {
    w.count.finishers = 0;
    if (w.boss?.phase === 2) add(w, 'hurt by a tired king');
  },
  hits(w, { finisher, source }) {
    // One slash counts once, however many it hits.
    if (!finisher || source !== 'slash' || w.lastFinisher === w.swings) return;
    w.lastFinisher = w.swings;
    if (add(w, 'finishers') >= FINISHERS) earn(w, 'metronome');
  },
  kills(w, e, hit) {
    if (e.kind === 'ogre') earn(w, 'headsman');
    if (e.kind === 'ogre' && hit?.source === 'ray' && hit.finisher) earn(w, 'monolith');
    if (!hit && add(w, 'fires') && ++w.burnt >= FIRES) earn(w, 'apron');
    if (hit?.behind && hit.unaware && add(w, 'silent') >= SILENT) earn(w, 'needle');
    if (e.marks.hooked && e.group && add(w, `hooked from ${e.group}`) >= HOOKED) earn(w, 'fisher');
    if (e.kind !== 'king') return;
    if (w.player.health < NARROW) earn(w, 'signet');
    if (!w.count.drinks) earn(w, 'straps');
    if ((w.count.pulls ?? 0) >= PULLS) earn(w, 'chain');
    if (!w.count['hurt by a tired king']) earn(w, 'crown');
  },
};

/** The deeds of the items that were made, which every world watches for as well. */
export const DEEDS: Hooks[] = [];
