/** What can be worn. Ranges are rolled for every hit. */
export interface Sword { name: string; damage: [number, number] }
export interface Armor { name: string; health: number; /** Percent of the damage it keeps away. */ guard: [number, number] }
export interface Ring { name: string; damage: number }
export interface Gear { sword: Sword; armor: Armor; ring: Ring }

export const STARTING_GEAR: Gear = {
  sword: { name: 'Common Sword', damage: [1, 5] },
  armor: { name: 'Chainmail', health: 100, guard: [10, 12] },
  ring: { name: 'Steel Ring', damage: 1 },
};
