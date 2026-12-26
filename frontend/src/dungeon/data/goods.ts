import type { Hooks } from '../rules/traits.ts';
import type { Stroke } from './looks.ts';
import type { Made } from './made.ts';
import type { Effect } from './made/schema.ts';

/** Something that lies around in the dungeon, and what can be brewed from it. There are only made ones so far. */
export interface Resource { name: string; text: string; look: Stroke[] }
export interface Consumable {
  name: string;
  text: string;
  look: Stroke[];
  needs: { what: Made; count: number }[];
  /** How long it takes to use, and how many can be taken along. */
  time: number;
  carries: number;
  now: Effect[];
  lasts: number;
  hooks: Hooks;
}
export const RESOURCES: Record<Made, Resource> = {};
export const CONSUMABLES: Record<Made, Consumable> = {};
