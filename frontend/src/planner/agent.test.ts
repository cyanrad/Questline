import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exactRequest, organizeToday, plainTime, planToday } from './agent.ts';
import { fresh } from './calendar.ts';

const day = '2026-12-28';

test('a literal time box can be booked immediately without rounding or changing the day', () => {
  const box = plainTime('put a time box on 12:05', day)!;
  assert.equal(box.start, 725);
  assert.equal(box.day, day);
  assert.equal(box.minutes, 30);
  assert.equal(plainTime('Add a block at 2pm tomorrow', day)?.day, '2026-12-29');
  assert.equal(plainTime('Create a time block at 23:55', day)?.minutes, 5);
  assert.equal(plainTime('put a time box on 12:03', day), null);
  assert.equal(plainTime('add a block if I am free at 12:05', day), null);
});

test('only a single block matching a clear user instruction skips approval', () => {
  const b = fresh(day, 725);
  assert.ok(exactRequest('Schedule lunch at 12:05', day, [b]));
  assert.ok(exactRequest('Block 12:05 to 12:35 for lunch', day, [b]));
  assert.ok(!exactRequest('Block 12:05 to 12:50 for lunch', day, [b]));
  assert.ok(!exactRequest('Schedule lunch at 12:05 for 45 minutes', day, [b]));
  assert.ok(!exactRequest('Schedule lunch at 12:05 tomorrow', day, [b]));
  assert.ok(!exactRequest('Schedule lunch at 12:05', day, [b, b]));
  for (const text of ['Book lunch at 12:03', 'Schedule lunch at 12:15', 'Plan my tasks by 12:05', 'Lunch at 12:05?',
    'Schedule it at 12:05', 'Add a meeting at 12:05 or 2pm', 'Book lunch at 12:05 if free', 'Book lunch at 12:05 for preview']) {
    assert.equal(exactRequest(text, day, [b]), false, text);
  }
});

test('delegated planning respects importance, worked minutes, future sessions, occupied time and the end of the day', () => {
  assert.ok(organizeToday('please organize my todo tasks  for today'));
  assert.ok(organizeToday('Organize my to-dos for today'));
  assert.ok(!organizeToday('Organize my tasks before lunch'));
  const task = { importance: 2, worked: 0, expectedMinutes: 30, sessions: [] };
  const booked = [fresh(day, 1200, 30)];
  const plan = planToday([
    { ...task, id: 1 },
    { ...task, id: 2, importance: 5, worked: 7 },
    { ...task, id: 3, sessions: [{ taskId: 3, day: '2026-12-29', start: 540, minutes: 30 }] },
    { ...task, id: 4, expectedMinutes: 240 },
  ], booked, day, 1171);
  assert.deepEqual(plan.blocks.map((b) => [b.taskId, b.start, b.minutes]), [[2, 1175, 25], [1, 1230, 30]]);
  assert.equal(booked.length, 1);
  assert.match(plan.text, /fit today/);
  assert.deepEqual(planToday([{ ...task, id: 1 }], [], day, 1320).blocks, []);
});
