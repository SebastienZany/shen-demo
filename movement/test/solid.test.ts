import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureSolid } from '../measure/measure-solid.ts';
import { valueAt } from '../src/field.ts';

/** A ball of radius 100 m of flat faces, with a hole of 12 degrees at its top. */
function openBall(): { position: number[]; list: Uint32Array } {
  const rings = 40,
    round = 60,
    position: number[] = [],
    list: number[] = [],
    first = (12 * Math.PI) / 180;
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j < round; j++) {
      const a = first + ((Math.PI - first) * i) / rings,
        b = (2 * Math.PI * j) / round;
      position.push(100 * Math.sin(a) * Math.cos(b), 100 * Math.cos(a), 100 * Math.sin(a) * Math.sin(b));
    }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < round; j++) {
      const a = i * round + j,
        b = i * round + ((j + 1) % round);
      list.push(a, b, a + round, b, b + round, a + round);
    }
  return { position, list: Uint32Array.from(list) };
}

test('a ball with a hole is closed: distances are right on both sides, and the way out is the way out', () => {
  const { position, list } = openBall(),
    solid = measureSolid(position, list, 5, 40, 1),
    out = new Float64Array(3);
  for (const [r, a] of [
    [85, 1.2],
    [95, 2],
    [110, 2.8],
    [125, 0.9],
  ] as const) {
    const at = [r * Math.sin(a), r * Math.cos(a), 0] as const,
      far = valueAt(solid, ...at, out);
    assert.ok(Math.abs(far - (r - 100)) < 1, `${far} at ${r}`);
    assert.ok((out[0]! * at[0]) / r + (out[1]! * at[1]) / r > 0.95);
  }
  assert.ok(valueAt(solid, 0, 80, 0, out) < 0, 'below the hole is inside');
  assert.ok(valueAt(solid, 0, 130, 0, out) > 0, 'above the hole is outside');
});
