import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyAt, fresh, layout, monday, place, plus, range, remove, suggested, weekDays, weekly } from './calendar.ts';

const day = '2026-12-28';

test('calendar dates cross months and years on the local Monday boundary', () => {
  assert.equal(monday('2027-01-03'),day);
  assert.equal(plus(day,7),'2027-01-04');
  assert.equal(monday('2028-03-01'),'2028-02-28');
  assert.equal(plus('2026-03-08',1),'2026-03-09');
  assert.equal(range(fresh(day,1435,30)),'23:55–24:00');
});

test('overlaps share lanes only within a connected group and count once', () => {
  const slots = [fresh(day,30,30), fresh(day,0,45), fresh(day,45,25), fresh(day,70,10)];
  const { items, occupied } = layout(slots);
  assert.equal(occupied,80);
  assert.deepEqual(items.map(i => [i.lane,i.count]), [[0,2],[1,2],[0,2],[0,1]]);
  assert.deepEqual(layout([fresh(day,0,90),fresh(day,5,20),fresh(day,10,5)]).items.map(i => i.count),[3,3,3]);
});

test('move and resize keep a single-day range with a five minute minimum', () => {
  const b = fresh(day,60,30);
  assert.equal(range(place(b,'top',day,40)),'01:25–01:30');
  assert.equal(range(place(b,'bottom',day,-65)),'01:00–01:05');
  assert.equal(range(place(b,'move',day,7)),'01:05–01:35');
  assert.equal(range(place(b,'move',day,1500)),'23:30–24:00');
  assert.equal(range(place(b,'top',day,-1500)),'00:00–01:30');
});

test('paste detaches occurrences and preserves relative days, task identity and midnight bounds', () => {
  const b = { ...fresh(day,420,30), series:'r', origin:day, checked:true, checkable:true };
  const s = fresh('2026-12-30',480,60,42);
  const [a,c] = copyAt([s,b],'2027-01-02',1430);
  assert.equal(a.checked,false);
  assert.equal(a.series,'');
  assert.notEqual(a.id,b.id);
  assert.equal(c.taskId,42);
  assert.equal(c.day,'2027-01-04');
  assert.equal(c.start-a.start,60);
  assert.equal(c.start+c.minutes,1440);
  assert.equal(remove(b).block.skipped,true);
  assert.equal(remove(c).action,'remove');
});

test('session suggestions discount time already measured and still reserved, not missed time', () => {
  const slots = [fresh(day,240,20),fresh(day,300,30),fresh('2026-12-29',400,20)];
  assert.equal(suggested(90,15,slots,day,310),35);
  assert.equal(suggested(48,0,[],day,310),50);
  assert.equal(suggested(2400,0,[],day,310),1440);
});

test('weekday controls use cron Sunday 0 and preserve complex schedules in the advanced editor', () => {
  assert.equal(weekly(545,[0,6]),'5 9 * * 1,0');
  assert.deepEqual(weekDays(weekly(545,[0,6])),[0,6]);
  assert.equal(weekDays('0 9,18 * * MON-FRI'),null);
  assert.equal(weekDays('0 9 1 * *'),null);
});
