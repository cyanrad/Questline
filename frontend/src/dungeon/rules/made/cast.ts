import type { AbilitySlot } from '../../data/abilities.ts';
import type { Made } from '../../data/made.ts';
import type { AbilityData } from '../../data/made/schema.ts';
import { VAULT } from '../../tuning.ts';
import { loose, needs, use, type Ability } from '../abilities.ts';
import { gather } from '../combat.ts';
import { angleTo } from '../geometry.ts';
import { become, spend } from '../player.ts';
import type { Controls, World } from '../world.ts';
import { happen } from './engine.ts';

/** What a defense costs that nothing came to. */
const MISSED = 15;

/** An ability that somebody made, while it goes on. */
export interface Casting { id: Made; data: AbilityData; slot: Exclude<AbilitySlot, 'slash'>; /** How many of its effects have happened. */ done: number }

/** What each slot costs is the same for everybody, so no ability can be cheap. */
export function ability(id: Made, slot: Casting['slot'], data: AbilityData): Ability {
  const effects = [...data.do].sort((a, b) => a.after - b.after);
  return {
    ready: (w) => loose(w) && (slot === 'special' ? w.player.resolve >= needs(w) : slot === 'ranged' ? w.hook.charges > 0 : w.player.stamina > 0 && (slot !== 'move' || w.player.rest <= 0)),
    start(w, c) {
      const p = w.player;
      use(w, id);
      p.angle = angleTo(p, c.aim);
      p.guarded = 0;
      if (slot === 'special') p.costs = needs(w);
      else if (slot === 'ranged') {
        w.hook.charges--;
        w.hook.hits = 0;
        w.hook.needs = w.kit.hook.hits;
      } else if (slot === 'move') {
        spend(w, VAULT.stamina);
        p.rest = VAULT.rest;
      }
      p.cast = { id, slot, done: 0, data: { ...data, do: effects } };
      become(p, 'made');
      w.tell({ type: slot === 'defend' ? 'guard' : 'charge', x: p.x, y: p.y });
    },
  };
}

/** What goes on while the player is busy with it. */
export function castOn(w: World, c: Controls): void {
  const p = w.player;
  const cast = p.cast!;
  const { data, slot } = cast;
  if (p.t <= data.windup) p.angle = angleTo(p, c.aim);
  for (let f = data.do[cast.done]; f && p.t >= data.windup + f.after; f = data.do[cast.done]) {
    // From here on there is no way back.
    if (!cast.done && slot === 'special') gather(w, -p.costs);
    cast.done++;
    happen(w, cast.id, { ...f, after: 0 }, {}, 'ability');
    // A leap goes on by itself, and somebody may have died or been stopped.
    if (p.act !== 'made') return;
  }
  const over = data.windup + (data.do.at(-1)?.after ?? 0) + data.recovery;
  if (p.t < Math.max(over, data.do.reduce((most, f) => (f.what === 'guard' ? Math.max(most, data.windup + f.after + f.seconds) : most), 0)) && !(slot === 'defend' && p.guarded)) return;
  if (slot === 'defend' && !p.guarded) {
    p.stamina = Math.max(0, p.stamina - MISSED);
    p.sinceStamina = 0;
    w.each('misses');
  }
  become(p, 'free');
}
