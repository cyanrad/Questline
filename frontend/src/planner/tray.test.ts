import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asSortKey } from '../lib/sort.ts';
import { arrange, type Item } from './tray.ts';

const task = (id: number, status: string, more: Partial<Item> = {}): Item => ({
  id, status, coins: id * 10, importance: 3, impedance: 3, expectedMinutes: 60, actualMinutes: null, createdAt: id, ...more,
});
const ids = (tasks: Item[], sort: Record<string, string> = {}) => arrange(tasks, (status) => asSortKey(sort[status])).map((s) => [s.status, s.tasks.map((t) => t.id)]);

test('blocked tasks come after the ones to do, however much they are worth', () => {
  const tasks = [task(9, 'blocked'), task(1, 'todo'), task(3, 'in_progress'), task(5, 'done'), task(2, 'todo')];
  assert.deepEqual(ids(tasks), [['in_progress', [3]], ['todo', [2, 1]], ['blocked', [9]], ['done', [5]]]);
  assert.deepEqual(ids([task(1, 'blocked')]), [['blocked', [1]]]);
});

test('every status has an order of its own', () => {
  const long = { expectedMinutes: 90 };
  const tasks = [task(1, 'todo'), task(2, 'todo', long), task(3, 'done'), task(4, 'done', long)];
  assert.deepEqual(ids(tasks, { todo: 'duration' }), [['todo', [1, 2]], ['done', [4, 3]]]);
  assert.deepEqual(ids(tasks, { done: 'duration' }), [['todo', [2, 1]], ['done', [3, 4]]]);
});

test('a section adds up its time, which is the real one once it is known', () => {
  const [open, done] = arrange([task(1, 'todo'), task(2, 'todo', { expectedMinutes: 45 }), task(3, 'done', { actualMinutes: 20 })], () => 'coins');
  assert.deepEqual([open.minutes, done.minutes], [105, 20]);
});
