import { sortTasks, type SortKey, type Sortable } from '../lib/sort.ts';

/** The parts of a task that decide where it lies. */
export interface Item extends Sortable {
  status: string;
  updatedAt: number;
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

/** Lays tasks out by their status alone, in the order asked for. What was finished last comes first. */
export function arrange<T extends Item>(tasks: T[], sort: SortKey): Section<T>[] {
  const sorted = Map.groupBy(sortTasks(tasks, sort), (t) => t.status);
  sorted.get('done')?.sort((a, b) => b.updatedAt - a.updatedAt);
  return ORDER.flatMap((status) => {
    const mine = sorted.get(status);
    return mine ? [{ status, tasks: mine, minutes: mine.reduce((n, t) => n + minutesOf(t), 0) }] : [];
  });
}
