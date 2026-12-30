import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';

const { uv, position, index } = readCreature();

/** Sides of a triangle, m, and on the picture, whose sides are 1. */
function sidesOf(t: number): { readonly m: number; readonly onPicture: number }[] {
  return [0, 1, 2].map((e) => {
    const p = index[t + e]!,
      q = index[t + ((e + 1) % 3)]!,
      off = (list: ArrayLike<number>, c: number, wide: number): number => list[p * wide + c]! - list[q * wide + c]!;
    return {
      m: Math.hypot(off(position, 0, 3), off(position, 1, 3), off(position, 2, 3)),
      onPicture: Math.hypot(off(uv, 0, 2), off(uv, 1, 2)),
    };
  });
}

test("every point has its place on the sculptor's pictures, and no triangle reaches across a seam", () => {
  assert.equal(uv.length / 2, position.length / 3);
  assert.ok(uv.every((x) => x >= 0 && x <= 1));
  let longest = 0;
  for (let t = 0; t < index.length; t += 3) for (const { onPicture } of sidesOf(t)) longest = Math.max(longest, onPicture);
  assert.ok(longest < 0.04, `a side ${longest} long on the picture`);
});

test('the picture is about as fine everywhere but toward the tips of the longest limbs', () => {
  let all = 0,
    without = 0;
  const fine: (readonly [perM: number, area: number])[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const sides = sidesOf(t),
      half = sides.reduce((sum, one) => sum + one.m, 0) / 2,
      area = Math.sqrt(
        Math.max(
          0,
          sides.reduce((product, one) => product * (half - one.m), half),
        ),
      ),
      perM = sides.reduce((sum, one) => sum + one.onPicture, 0) / 2 / half;
    all += area;
    if (perM < 5e-5) without += area;
    else fine.push([perM, area]);
  }
  fine.sort(([a], [b]) => a - b);
  assert.ok(without < 0.12 * all, `${((100 * without) / all).toFixed(1)} % of the skin has no room on the picture`);
  /** So fine or less is the picture on this share of the skin that it reaches. */
  const at = (share: number): number => {
    let sum = 0;
    return fine.find(([, area]) => (sum += area) >= share * (all - without))![0];
  };
  const [least, middle, most] = [at(0.05), at(0.5), at(0.95)];
  // relaxed limbs are longer than he carved them: there the picture is drawn long
  assert.ok(least > middle / 5 && most < middle * 3, `${least} ${middle} ${most} of the picture a meter`);
});
