import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chance, drawn, rowOf } from '../src/chance.ts';

test('the same seed is the same curve, in whatever order it is read', () => {
  const a = new Chance(7, 'one', 2),
    b = new Chance(7, 'one', 2),
    times = [3.1, 0.2, 9.9, 3.1];
  assert.deepEqual(
    times.map((t) => a.at(t)),
    [...times]
      .reverse()
      .map((t) => b.at(t))
      .reverse(),
  );
  assert.notEqual(a.at(1), new Chance(8, 'one', 2).at(1));
});

test('it lies around 0 with spread 1 and has no steps', () => {
  const curve = new Chance(3, 'one', 1),
    n = 20000;
  let sum = 0,
    square = 0,
    jump = 0;
  for (let k = 0; k < n; k++) {
    const x = curve.at(k * 0.137);
    sum += x;
    square += x * x;
    jump = Math.max(jump, Math.abs(curve.at(k * 0.01 + 1e-4) - curve.at(k * 0.01)));
  }
  assert.ok(Math.abs(sum / n) < 0.1);
  assert.ok(Math.abs(Math.sqrt(square / n) - 1) < 0.1);
  assert.ok(jump < 2e-3);
});

test('rows of neighboring seeds and of other names have nothing to do with each other', () => {
  const rows = [rowOf(1, 'up'), rowOf(2, 'up'), rowOf(3, 'up'), rowOf(1, 'aside'), rowOf(1, 'pu')],
    n = 4000;
  rows.forEach((one, a) => {
    rows.slice(a + 1).forEach((other) => {
      let along = 0,
        sizes = 0,
        far = 0,
        up = 0;
      for (let k = 0; k < n; k++) {
        const [x, y] = [drawn(one, k), drawn(other, k)];
        along += x * y;
        sizes += (x * x - 1) * (y * y - 1);
        if (Math.abs(x) < 1.3) continue;
        far++;
        if (y > 0) up++;
      }
      assert.ok(Math.abs(along / n) < 0.06 && Math.abs(sizes / n) < 0.2, `${along / n}, ${sizes / n}`);
      assert.ok(Math.abs(up / far - 0.5) < 0.08, `${up} of ${far}`);
    });
  });
});
