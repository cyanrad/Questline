/** A place to go to. What it looks like from far away is in world/. */
export interface WorldData {
  id: string;
  name: string;
  /** Who should go there. */
  level: number;
}

export const WORLDS: WorldData[] = [{ id: 'village', name: 'Burning Village', level: 1 }];
