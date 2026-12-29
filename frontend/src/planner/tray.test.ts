import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrange, type Item } from './tray.ts';

const task = (id: number, status: string, more: Partial<Item> = {}): Item => ({
  id, status, coins: id * 10, importance: 3, impedance: 3, expectedMinutes: 60, actualMinutes: null, createdAt: id, updatedAt: id, ...more,
});
const ids = (tasks: Item[], sort: Parameters<typeof arrange>[1] = 'coins') => arrange(tasks, sort).map((s) => [s.status, s.tasks.map((t) => t.id)]);

test('blocked tasks come after the ones to do, however much they are worth', () => {
  const tasks = [task(9, 'blocked'), task(1, 'todo'), task(3, 'in_progress'), task(5, 'done'), task(2, 'todo')];
  assert.deepEqual(ids(tasks), [['in_progress', [3]], ['todo', [2, 1]], ['blocked', [9]], ['done', [5]]]);
  assert.deepEqual(ids([task(1, 'blocked')]), [['blocked', [1]]]);
});

test('the chosen order counts within a status, and what was finished last comes first', () => {
  assert.deepEqual(ids([task(1, 'todo'), task(2, 'todo', { expectedMinutes: 90 })], 'duration'), [['todo', [1, 2]]]);
  assert.deepEqual(ids([task(1, 'done', { updatedAt: 9 }), task(2, 'done')]), [['done', [1, 2]]]);
});

test('a section adds up its time, which is the real one once it is known', () => {
  const [open, done] = arrange([task(1, 'todo'), task(2, 'todo', { expectedMinutes: 45 }), task(3, 'done', { actualMinutes: 20 })], 'coins');
  assert.deepEqual([open.minutes, done.minutes], [105, 20]);
});
