import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Shaker, tremble } from './shake.ts';

const FRAME = 1 / 60;

test('a shake starts at full strength, flows, and comes to rest', () => {
  const shaker = new Shaker();
  assert.deepEqual(shaker.step(FRAME), [0, 0]);
  shaker.kick(30);
  let [x, y] = shaker.step(FRAME);
  assert.ok(Math.hypot(x, y) > 15, 'the blow lands at once');
  let turns = 0;
  let before = [0, 0];
  for (let i = 0; i < 120; i++) {
    const [nx, ny] = shaker.step(FRAME);
    const move = [nx - x, ny - y];
    if (move[0] * before[0] + move[1] * before[1] < 0) turns++;
    [x, y, before] = [nx, ny, move];
  }
  assert.deepEqual([x, y], [0, 0]);
  assert.ok(turns < 45, `random jitter would turn back every other frame, this did ${turns} times in 120`);
});

test('a tremble is smooth and stays in range', () => {
  for (let ms = 0; ms < 2000; ms += 1000 / 60) {
    assert.ok(Math.abs(tremble(ms, 7)) <= 1);
    assert.ok(Math.abs(tremble(ms, 7) - tremble(ms + 1000 / 60, 7)) < 1.1);
  }
  assert.notEqual(tremble(100, 1), tremble(100, 2));
});
