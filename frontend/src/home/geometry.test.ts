import assert from 'node:assert/strict';
import { test } from 'node:test';
import { project, shrink, unproject } from './geometry.ts';

const frame = { width: 1300, height: 620, eye: { x: 640, y: 200 } };
const none = { x: 0, y: 0, z: 0 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('the front of the room fills the view exactly', () => {
  assert.deepEqual(project(frame, { x: 0, y: 0, z: 0 }), { x: 0, y: 0 });
  assert.deepEqual(project(frame, { x: 1, y: 1, z: 0 }), { x: 1300, y: 620 });
  assert.ok(shrink(1) < shrink(0.5) && shrink(0) === 1);
});

test('a point on the screen leads back to the spot it shows', () => {
  for (const [on, spot] of [
    ['floor', { x: 0.3, y: 1, z: 0.4 }], ['rug', { x: 0.7, y: 1, z: 0.8 }], ['wall', { x: 0.2, y: 0.4, z: 1 }],
    ['left', { x: 0, y: 0.5, z: 0.6 }], ['right', { x: 1, y: 0.3, z: 0.2 }], ['ceiling', { x: 0.5, y: 0, z: 0.5 }],
  ] as const) {
    const back = unproject(frame, on, project(frame, spot), none);
    for (const axis of ['x', 'y', 'z'] as const) close(back[axis], spot[axis]);
  }
});

test('nothing leaves the room, however far it is dragged', () => {
  for (const on of ['floor', 'rug', 'wall', 'left', 'right', 'ceiling']) {
    for (const at of [{ x: -5000, y: -5000 }, { x: 5000, y: 5000 }, { x: 640, y: 200 }, { x: 640, y: 199 }]) {
      const spot = unproject(frame, on, at, { x: 0.3, y: 0.3, z: 0.3 });
      for (const v of Object.values(spot)) assert.ok(v >= 0 && v <= 1, `${on} ${JSON.stringify(spot)}`);
    }
  }
});
