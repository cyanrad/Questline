import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elapsed, formatClock, parseTimer, timerMinutes } from './timer.ts';

test('a timer counts only while it runs, and never backward', () => {
  assert.equal(elapsed({ timerMs: 5000, runningSince: null }, 99_000), 5000);
  assert.equal(elapsed({ timerMs: 5000, runningSince: 90_000 }, 99_000), 14_000);
  assert.equal(elapsed({ timerMs: 5000, runningSince: 120_000 }, 99_000), 5000);
});

test('rounds to the nearest minute', () => {
  for (const [ms, want] of [[0, 0], [29_999, 0], [30_000, 1], [89_999, 1], [90_000, 2]]) {
    assert.equal(timerMinutes({ timerMs: ms, runningSince: null }, 0), want);
  }
});

test('reads like a clock', () => {
  for (const [ms, want] of [[0, '0:00'], [7999, '0:07'], [760_000, '12:40'], [3_600_000, '1:00:00'], [93_909_000, '26:05:09']] as const) {
    assert.equal(formatClock(ms), want);
  }
});

test('reads what it shows', () => {
  for (const [text, want] of [['12:40', 13], ['12:29', 12], ['15:00', 15], ['1:30:00', 90], ['90:00', 90], ['25', 25], ['1h 30m', 90], ['2h', 120], ['0', 0], ['', null], ['12:99', null], ['soon', null]] as const) {
    assert.equal(parseTimer(text), want, text);
  }
});
