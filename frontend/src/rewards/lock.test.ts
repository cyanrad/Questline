import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lockedFor } from './lock.ts';

test('says how long a lock lasts', () => {
  const minute = 60_000;
  const at = (minutes: number) => lockedFor(1000 + minutes * minute, 1000);
  assert.equal(at(7 * 24 * 60), '7d');
  assert.equal(at(6 * 24 * 60 + 61), '6d 2h');
  assert.equal(at(59), '59m');
  assert.equal(at(0.1), '1m');
  assert.equal(at(0), '');
  assert.equal(at(-5), '');
});
