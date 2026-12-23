import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDuration, parseDuration } from './duration.ts';

const check = (cases: Record<string, number | null>) => {
  for (const [text, want] of Object.entries(cases)) assert.equal(parseDuration(text), want, JSON.stringify(text));
};

test('single units', () => {
  check({
    '90': 90, '45m': 45, '45 min': 45, '45 mins.': 45, '1 minute': 1, '5h': 300, '5 H': 300, '2 hrs': 120, '1 hour': 60,
    '1d': 1440, '2 days': 2880, '1w': 10080, '2-hour': 120, '1,440': 1440, "45'": 45,
  });
});

test('clock style', () => {
  check({ '5:30h': 330, '5:30': 330, '5:30 hours': 330, '0:45': 45, '1:30:59': 90, '1d 5:30': 1770, '5:30m': 5, '1:5': 65 });
});

test('combinations', () => {
  check({
    '1h 30m': 90, '1h30': 90, '1h30m': 90, '1 hour and 30 minutes': 90, '1h, 30m': 90, '1h & 30m': 90, '1d 2h 5m': 1565,
    '1d 4': 1680, '1w 1d': 11520, '30m 1h': 90, PT1H30M: 90, P1DT2H: 1560,
  });
});

test('fractions and words', () => {
  check({
    '1.5h': 90, '1,5h': 90, '.5h': 30, '1.5': 90, '1.5d': 2160, '½h': 30, '1½h': 90, '1 1/2 hours': 90, '1/2 h': 30,
    'half an hour': 30, 'half hour': 30, 'an hour': 60, 'a day': 1440, 'two hours': 120, 'an hour and a half': 90,
    '2 hours and a half': 150, 'one and a half hours': 90, 'quarter of an hour': 15, '1.25h': 75,
  });
});

test('seconds are ignored', () => {
  check({ '30s': 0, '90 seconds': 0, '5m 30s': 5, '1h 30m 20s': 90, '5m 30': 5, '0': 0, '0h': 0 });
});

test('nonsense is refused', () => {
  check({ '': null, ' ': null, abc: null, '-5': null, '1:75': null, '5x': null, '1:2:3:4': null, h: null, '5 5': null, '1h 2:30': null, '1e9': null });
});

test('formatted durations parse back to the same value', () => {
  assert.equal(formatDuration(90), '1h 30m');
  assert.equal(formatDuration(330), '5h 30m');
  assert.equal(formatDuration(1440), '1d');
  assert.equal(formatDuration(0), '0m');
  for (let n = 0; n < 10080; n++) assert.equal(parseDuration(formatDuration(n)), n);
});
