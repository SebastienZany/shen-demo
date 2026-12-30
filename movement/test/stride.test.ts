import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strideOf } from '../src/stride.ts';

const times = [0, 0.03, 0.05, 0.09, 0.1, 0.12, 0.155];

test('speeds of a place that speeds up evenly are exact, however long the steps are', () => {
  const place = (t: number): number => 0.3 + 0.2 * t + 0.7 * t * t;
  for (let k = 2; k < times.length; k++) {
    const { now, one, two } = strideOf(times[k]! - times[k - 1]!, times[k - 1]! - times[k - 2]!);
    const speed = now * place(times[k]!) + one * place(times[k - 1]!) + two * place(times[k - 2]!);
    assert.ok(Math.abs(speed - (0.2 + 1.4 * times[k]!)) < 1e-12, `${speed} at ${times[k]}`);
  }
});

test('who stood still until now starts with a simple backward step', () => {
  assert.deepEqual(strideOf(0.1), { h: 0.1, now: 10, one: -10, two: 0, on: 0 });
});

test('a step may not be more than twice as long as the one before', () => {
  assert.throws(() => strideOf(0.21, 0.1), RangeError);
  assert.throws(() => strideOf(0), RangeError);
});
