import type { EnemyKind } from './enemies.ts';
import type { Made } from './made.ts';
import type { District, PlanId } from './village.ts';

export type WorldId = 'village' | Made;

/** A place to go to. What it looks like from far away is in world/. */
export interface WorldData {
  id: WorldId;
  name: string;
  /** Who should go there. */
  level: number;
  /** Everything but the village is laid out from this. */
  layout?: Layout;
  /** Its island, as shapes on a sheet of 700 by 570. */
  island?: string;
}

export interface Layout {
  start: PlanId;
  hall: PlanId;
  boss: EnemyKind;
  /** From the entrance to the boss. Each looks like one of the village's, in a darkness of its own. */
  districts: { like: District; dark: number; rooms: PlanId[] }[];
}

export const WORLDS: WorldData[] = [{ id: 'village', name: 'Burning Village', level: 1 }];

/** What was added to the village, which every run draws from. The rooms and the boss that were built in are still there. */
export const ADDED = {
  rooms: { village: [], cellars: [], caves: [], depths: [] } as Record<District, PlanId[]>,
  /** Rooms that take the place of another one for good. */
  instead: {} as Record<number, PlanId>,
  /** Others who sometimes stand where a guard of that kind would. */
  haunts: [] as { kind: EnemyKind; insteadOf: EnemyKind; places: string[] }[],
  bosses: [] as EnemyKind[],
  /** What lies around, how much of it in one run, and in which districts or worlds. */
  finds: [] as { what: Made; count: number; places: string[] }[],
};
