/** The parts of a task that sorting looks at. */
export interface Sortable {
  id: number;
  coins: number;
  importance: number;
  impedance: number;
  expectedMinutes: number;
  actualMinutes: number | null;
  createdAt: number;
}

export type SortKey = 'coins' | 'importance' | 'impedance' | 'duration' | 'created';

export const SORT_KEYS: SortKey[] = ['coins', 'importance', 'impedance', 'duration', 'created'];

export const DEFAULT_SORT: SortKey = 'coins';

const newest = (a: Sortable, b: Sortable) => b.createdAt - a.createdAt || b.id - a.id;
const minutes = (t: Sortable) => t.actualMinutes ?? t.expectedMinutes;

const order: Record<SortKey, (a: Sortable, b: Sortable) => number> = {
  coins: (a, b) => b.coins - a.coins,
  importance: (a, b) => b.importance - a.importance,
  impedance: (a, b) => b.impedance - a.impedance,
  duration: (a, b) => minutes(a) - minutes(b),
  created: newest,
};

export function sortTasks<T extends Sortable>(tasks: T[], key: SortKey): T[] {
  return [...tasks].sort((a, b) => order[key](a, b) || newest(a, b));
}

export function asSortKey(value: string | undefined): SortKey {
  return SORT_KEYS.includes(value as SortKey) ? (value as SortKey) : DEFAULT_SORT;
}
