import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asSortKey, sortTasks, type SortKey, type Sortable } from './sort.ts';

const task = (id: number, over: Partial<Sortable>): Sortable => ({
  id, coins: 0, importance: 1, impedance: 1, expectedMinutes: 60, actualMinutes: null, createdAt: id, ...over,
});

const tasks = [
  task(1, { coins: 10, importance: 5, expectedMinutes: 30 }),
  task(2, { coins: 30, impedance: 4, expectedMinutes: 5, actualMinutes: 90 }),
  task(3, { coins: 10, importance: 5, impedance: 2 }),
];

test('sorts each way, newest first on ties', () => {
  const want: Record<SortKey, number[]> = {
    coins: [2, 3, 1],
    importance: [3, 1, 2],
    impedance: [2, 3, 1],
    duration: [1, 3, 2],
    created: [3, 2, 1],
  };
  for (const [key, ids] of Object.entries(want)) {
    assert.deepEqual(sortTasks(tasks, key as SortKey).map((t) => t.id), ids, key);
  }
});

test('falls back when a saved sort is unknown', () => {
  assert.equal(asSortKey('duration'), 'duration');
  assert.equal(asSortKey('nope'), 'coins');
  assert.equal(asSortKey(undefined), 'coins');
});
