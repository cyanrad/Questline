import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SENSES } from '../tuning.ts';
import { angleTo, clear, dice, distance, rad, turnTo } from './geometry.ts';
import { buildVillage } from './map.ts';
import { fan } from './sight.ts';
import { World } from './world.ts';

test('the light on the ground is exactly what an enemy can see', () => {
  const random = dice(3);
  const half = rad(SENSES.cone) / 2;
  let [inside, outside] = [0, 0];
  for (let id = 0; id < 29; id++) {
    const w = new World(buildVillage(3, id), 3);
    for (const e of w.enemies) {
      const points = fan(e, e.angle, half, SENSES.sight, w.tall);
      assert.ok(points.length <= 120, `${points.length} points in room ${id}`);
      for (let i = 0; i < 60; i++) {
        const [turn, far] = [(random() * 2 - 1) * half, random() * SENSES.sight];
        const at = { x: e.x + Math.cos(e.angle + turn) * far, y: e.y + Math.sin(e.angle + turn) * far };
        const next = points.findIndex((p) => p.turn >= turn);
        if (next < 1) continue;
        const [a, b] = [points[next - 1], points[next]];
        // Where the triangle between two of its lines ends in this direction.
        const [ax, ay, bx, by] = [Math.cos(a.turn) * a.far, Math.sin(a.turn) * a.far, Math.cos(b.turn) * b.far, Math.sin(b.turn) * b.far];
        const ends = (ax * by - ay * bx) / (Math.cos(turn) * (by - ay) - Math.sin(turn) * (bx - ax));
        // Right at the edge both may be a little off.
        if (Math.abs(far - ends) < 3) continue;
        const sees = clear(e, at, w.tall);
        assert.equal(far < ends, sees, `room ${id}, ${Math.round(at.x)} ${Math.round(at.y)}`);
        assert.ok(Math.abs(turnTo(e.angle, angleTo(e, at))) <= half + 1e-6 && distance(e, at) <= SENSES.sight);
        if (sees) inside++;
        else outside++;
      }
    }
  }
  assert.ok(inside > 1000 && outside > 200, `${inside} inside, ${outside} outside`);
});
