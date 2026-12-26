import type { AbilitySlot } from '../../data/abilities.ts';
import type { Made } from '../../data/made.ts';
import type { AbilityData, Effect, RuleData } from '../../data/made/schema.ts';
import type { Enemy } from '../enemies.ts';
import type { World } from '../world.ts';
import { named } from './engine.ts';

/** What the lesson about something that was made is acted out from: its first rule, or the ability that it is. */
export interface Scene { rule?: RuleData; slot?: AbilitySlot; data?: AbilityData }
export const SCENES: Record<Made, Scene> = {};

const effectsOf = (scene: Scene): Effect[] => scene.rule?.do ?? scene.data?.do ?? [];
/** Whether the numbers are the point of it. */
export const isCounted = (id: Made): boolean => effectsOf(SCENES[id]).some((f) => ['times', 'extra', 'finish', 'as-behind', 'best'].includes(f.what));
export const metersOf = (id: Made): ('health' | 'stamina' | 'resolve')[] => {
  const all = effectsOf(SCENES[id]);
  return [...(all.some((f) => f.what === 'heal') ? ['health' as const] : []), ...(all.some((f) => f.what === 'stamina') ? ['stamina' as const] : []), ...(all.some((f) => f.what === 'resolve') ? ['resolve' as const] : [])];
};

/** Which slot a rule needs to be used first, if it cares about any. */
export const slotOf = (rule: RuleData): AbilitySlot | null =>
  (['defend', 'move', 'ranged', 'special'] as const).find((s) => rule.if.some((c) => c.what === 'slot' && c.name === s)) ?? (rule.if.some((c) => c.what === 'by-ability') ? 'ranged' : null);

/** Makes everything true that a rule asks for, so that it can be seen at once. */
export function prepare(w: World, id: Made, rule: RuleData, e: Enemy | null): void {
  const p = w.player;
  if (rule.every > 1) w.kept[`${id} 0`] = rule.every - 1;
  for (const { what, amount, name } of rule.if) {
    switch (what) {
      case 'behind': if (e) e.angle = 0; break;
      case 'unaware': if (e) Object.assign(e, { angle: 0, noticed: false }); break;
      case 'stunned': if (e) e.stunned = 5; break;
      case 'burning': if (e) e.burns = 5; break;
      case 'marked': if (e) e.marks[named(id, name)] = 9; break;
      case 'flag': w.start(named(id, name), 9); break;
      case 'count': w.kept[named(id, name)] = amount; break;
      case 'health-below': p.health = Math.max(8, p.most * amount * 0.8); break;
      case 'stamina-below': Object.assign(p, { stamina: w.kit.stamina * amount * 0.8, sinceStamina: 0 }); break;
      case 'after-ability': w.start('ability', 9); break;
      case 'after-deflect': w.start('riposte', 9); break;
      case 'untouched': w.lastHurt = -999; break;
      default: break;
    }
  }
}
