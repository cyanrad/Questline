import { sortTasks, type SortKey, type Sortable } from '../lib/sort.ts';
import { groupBy } from '../lib/group.ts';

/** The parts of a task that decide where it lies. */
export interface Item extends Sortable {
  status: string;
}

export interface Section<T> {
  status: string;
  /** All of it together, in minutes. */
  minutes: number;
  tasks: T[];
}

/** What can't be worked on comes after everything that can. */
const ORDER = ['in_progress', 'todo', 'blocked', 'done'];

export const minutesOf = (t: Sortable): number => t.actualMinutes ?? t.expectedMinutes;

/** Lays tasks out by their status alone, each status in the order asked for. */
export function arrange<T extends Item>(tasks: T[], sortOf: (status: string) => SortKey): Section<T>[] {
  const all = groupBy(tasks, (t) => t.status);
  return ORDER.flatMap((status) => {
    const mine = sortTasks(all.get(status) ?? [], sortOf(status));
    return mine.length ? [{ status, tasks: mine, minutes: mine.reduce((n, t) => n + minutesOf(t), 0) }] : [];
  });
}
