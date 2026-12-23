import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDuration, parseDuration } from './duration.ts';

test('parses the ways people write a duration', () => {
  const cases: [string, number | null][] = [
    ['90', 90], ['45m', 45], ['45 min', 45], ['1h', 60], ['1h 30m', 90], ['1h30', 90], ['1.5h', 90],
    ['.5h', 30], ['1:30', 90], [' 2 Hours ', 120],
    ['', null], ['0', null], ['0h', null], ['abc', null], ['-5', null], ['1:75', null], ['1.5', null],
  ];
  for (const [text, want] of cases) assert.equal(parseDuration(text), want, JSON.stringify(text));
});

test('formatted durations parse back to the same value', () => {
  assert.equal(formatDuration(90), '1h 30m');
  assert.equal(formatDuration(120), '2h');
  assert.equal(formatDuration(5), '5m');
  for (let n = 1; n < 600; n++) assert.equal(parseDuration(formatDuration(n)), n);
});
