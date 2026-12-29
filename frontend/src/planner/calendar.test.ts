import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  carry, copyAt, firstGap, foresee, forget, fresh, layers, layout, monday, named, occurrence, outlook, parseClock, plus, put, range, remove, repeat, revise,
  room, spent, spoken, stretch, suggested, upcoming, weekDays, weekly, worked, type Block,
} from './calendar.ts';

const day = '2026-12-28';
const session = (day: string, start: number, minutes: number) => ({ taskId: 1, day, start, minutes });

test('days cross months and years on the local Monday', () => {
  assert.equal(monday('2027-01-03'), day);
  assert.equal(plus(day, 7), '2027-01-04');
  assert.equal(monday('2028-03-01'), '2028-02-28');
  assert.equal(plus('2026-03-08', 1), '2026-03-09');
  assert.equal(range(fresh(day, 1435, 30)), '23:55-24:00');
  assert.deepEqual([day, plus(day, 1), plus(day, 3), plus(day, 7), plus(day, -1)].map((d) => spoken(d, day)), ['Today', 'Tomorrow', 'Thu', '4 Jan', '27 Dec']);
});

test('a time is read the way people write one', () => {
  for (const [text, want] of [['9', 540], ['930', 570], ['9:30', 570], ['14.05', 845], ['2pm', 840], ['12:30 am', 30], ['12 pm', 720], ['24:00', 1440], ['9:32', 570]] as const) {
    assert.equal(parseClock(text), want, text);
  }
  for (const text of ['', 'noon', '25', '13pm', '9:75', '24:30']) assert.equal(parseClock(text), null, text);
});

test('a plan shows what comes and what leaves', () => {
  const [stays, moves, goes, renamed] = [fresh(day, 0, 60), fresh(day, 60, 60), fresh(day, 120, 60), fresh(day, 180, 60)];
  const added = fresh(day, 90, 30);
  const before = [stays, moves, goes, renamed];
  const plans = outlook(before, [stays, { ...moves, start: 75 }, { ...renamed, title: 'Walk' }, added]);
  assert.deepEqual(plans.proposed.map((b) => [b.id, b.start]), [[`plan:${moves.id}`, 75], [`plan:${renamed.id}`, 180], [`plan:${added.id}`, 90]]);
  assert.deepEqual(plans.leaving, new Set([moves.id, goes.id, renamed.id]));
  // What leaves takes no room from what comes, and is gone where something new has exactly its place.
  const drawn = layers(before, plans, day).map((i) => [i.block.id, i.count]);
  assert.deepEqual(drawn, [
    [moves.id, 1], [goes.id, 1], [stays.id, 1], [`plan:${moves.id}`, 2], [`plan:${added.id}`, 2], [`plan:${renamed.id}`, 1],
  ]);
  assert.deepEqual(layers(before, plans, plus(day, 1)), []);
  assert.deepEqual(outlook(before, before), { proposed: [], leaving: new Set() });
});

test('overlaps stand side by side only as long as they last', () => {
  const items = layout([fresh(day, 30, 30), fresh(day, 0, 45), fresh(day, 45, 25), fresh(day, 70, 10)]);
  assert.deepEqual(items.map((i) => [i.lane, i.count]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
  assert.deepEqual(layout([fresh(day, 0, 90), fresh(day, 5, 20), fresh(day, 10, 5)]).map((i) => i.count), [3, 3, 3]);
});

test('blocks stay within their day and keep five minutes', () => {
  const b = fresh(day, 60, 30);
  assert.equal(range(stretch(b, 'top', 40)), '01:25-01:30');
  assert.equal(range(stretch(b, 'bottom', -65)), '01:00-01:05');
  assert.equal(range(stretch(b, 'top', -1500)), '00:00-01:30');
  assert.equal(range(carry([b], b, day, 7)[0]), '01:05-01:35');
  assert.equal(range(carry([b], b, day, 1500)[0]), '23:30-24:00');
  // Together they stop where the first of them has to.
  const late = fresh(plus(day, 1), 1380, 30);
  assert.deepEqual(carry([b, late], b, plus(day, 2), 100).map((c) => [c.day, range(c)]), [['2026-12-30', '01:30-02:00'], ['2026-12-31', '23:30-24:00']]);
});

test('a copy is free of its repeat and keeps its days apart', () => {
  const b = { ...fresh(day, 420, 30), series: 'r', origin: day, checked: true, checkable: true };
  const s = fresh('2026-12-30', 480, 60, 42);
  const [a, c] = copyAt([s, b], '2027-01-02', 1430);
  assert.deepEqual([a.checked, a.series, c.taskId, c.day, c.start - a.start, c.start + c.minutes], [false, '', 42, '2027-01-04', 60, 1440]);
  assert.notEqual(a.id, b.id);
  assert.equal(remove(b).block.skipped, true);
  assert.equal(remove(c).action, 'remove');
});

test('the next session is as long as what is left', () => {
  const slots = [session(day, 240, 20), session(day, 300, 30), session('2026-12-29', 400, 20)];
  assert.equal(suggested(90, 15, slots, day, 310), 35);
  assert.equal(suggested(48, 0, [], day, 310), 50);
  assert.equal(suggested(2400, 0, [], day, 310), 1440);
});

test('what went by of the sessions is what a task took', () => {
  const all = [session('2026-12-27', 540, 60), session(day, 600, 60), session(day, 900, 30), session('2026-12-29', 540, 45)];
  assert.deepEqual([540, 625, 700, 1440].map((now) => spent(all, day, now)), [60, 85, 120, 150]);
  assert.equal(spent(undefined, day, 0), 0);
  // It was missed if nobody is working on it, and the user always knows better.
  assert.equal(worked({ status: 'in_progress', spentMinutes: null }, all, day, 625), 85);
  assert.equal(worked({ status: 'todo', spentMinutes: null }, all, day, 625), 0);
  assert.equal(worked({ status: 'todo', spentMinutes: 20 }, all, day, 625), 20);
});

test('a session is only missed once all of them are over', () => {
  const both = [session(day, 540, 60), session('2026-12-29', 540, 60)];
  assert.deepEqual(upcoming(both, day, 599), { session: both[0], missed: false });
  assert.deepEqual(upcoming(both, day, 600), { session: both[1], missed: false });
  assert.deepEqual(upcoming(both, '2026-12-30', 0), { session: both[1], missed: true });
  assert.equal(upcoming(undefined, day, 0), null);
});

test('a task finds the first gap that is long enough', () => {
  const week = [day, plus(day, 1)];
  const blocks = [fresh(day, 0, 480), fresh(day, 600, 60), fresh(day, 540, 30), fresh(day, 690, 600)];
  assert.deepEqual(firstGap(blocks, week, day, 0, 60), { day, start: 480 });
  assert.deepEqual(firstGap(blocks, week, day, 482, 30), { day, start: 485 });
  assert.deepEqual(firstGap(blocks, week, day, 541, 30), { day, start: 570 });
  assert.deepEqual(firstGap(blocks, week, day, 541, 60), { day: plus(day, 1), start: 480 });
  assert.equal(firstGap(blocks, [day], day, 541, 60), null);
  assert.equal(room(blocks, day, 570), 30);
  assert.equal(room(blocks, day, 1300), 140);
});

test('weekdays use the Sunday 0 of cron, and anything else is left alone', () => {
  assert.equal(weekly(545, [0, 6]), '5 9 * * 1,0');
  assert.deepEqual(weekDays(weekly(545, [0, 6])), [0, 6]);
  assert.equal(weekDays('0 9,18 * * MON-FRI'), null);
  assert.equal(weekDays('0 9 1 * *'), null);
});

test('an occurrence is the example for its repeat', () => {
  const [gone, made] = repeat({ ...fresh(day, 540, 30), title: 'Read' }, [0, 2]);
  assert.equal(gone.action, 'remove');
  assert.equal(made.block.cron, '0 9 * * 1,3');
  const rule = { ...made.block, minimum: 20, checkable: true };
  const b: Block = { ...rule, cron: '', minimum: 0, id: occurrence(rule.id, '2026-12-30'), day: '2026-12-30', origin: '2026-12-30', start: 600 };
  const [change, reset] = revise(b, rule, day, { title: 'Read more' });
  assert.deepEqual([change.action, change.block.day, change.block.cron, change.block.title, change.block.minimum, change.block.checkable], ['revise', '2026-12-30', '0 10 * * 1,3', 'Read more', 20, true]);
  assert.deepEqual(reset, forget(b));
  // One that already happened keeps its place, and the others only change from today on.
  const [later, kept] = revise({ ...b, checked: true }, rule, '2027-01-02', { minimum: 0 });
  assert.deepEqual([later.block.day, later.block.checkable, kept.action, kept.block.checked, kept.block.start], ['2027-01-02', false, 'put', true, 600]);
});

test('a change shows before the server has answered', () => {
  const [a, b] = [fresh(day, 0), fresh(day, 60)];
  assert.deepEqual(foresee([a, b], [put({ ...a, start: 5 }), forget(b)]), [{ ...a, start: 5 }]);
  const o = { ...a, origin: day, series: 's' };
  assert.deepEqual(foresee([o], [remove(o)]), []);
  assert.deepEqual(foresee([o], [{ action: 'stop', block: o }, forget(o)]), [o]);
});

test('a name with a project in front of it goes there', () => {
  const projects = [{ title: 'Dynamic Pricing' }];
  assert.deepEqual(named('dynamic pricing - Slides - v2', projects), { project: projects[0], prefix: 'dynamic pricing', title: 'Slides - v2' });
  assert.deepEqual(named('Garden - Water it', projects), { project: null, prefix: 'Garden', title: 'Water it' });
  assert.deepEqual(named('Read-only mode', projects), { project: null, prefix: '', title: 'Read-only mode' });
});
