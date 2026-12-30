/** Points of a fine skin that overtook one another settle again; what he bent sharply himself, and what may not move, stays. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openNewFolds } from '../measure/unfold.ts';

/** A sheet of points 1 m apart. */
const LONG = 60,
  ACROSS = 30;
const at = (row: number, column: number): number => row * ACROSS + column,
  triangles = Uint32Array.from(
    Array.from({ length: (LONG - 1) * (ACROSS - 1) }, (_, q) => {
      const [row, column] = [Math.floor(q / (ACROSS - 1)), q % (ACROSS - 1)],
        [a, b, c, d] = [at(row, column), at(row, column + 1), at(row + 1, column + 1), at(row + 1, column)];
      return [a, b, c, a, c, d];
    }).flat(),
  );
/** In the sculpture it is folded back along row 15, and lies over itself there at 30 degrees. */
const FOLD = 15,
  OPEN = Math.PI / 6,
  his = Float32Array.from({ length: LONG * ACROSS * 3 }, (_, i) => {
    const p = Math.floor(i / 3),
      row = Math.floor(p / ACROSS),
      back = Math.max(0, FOLD - row);
    return [Math.max(row, FOLD) + back * Math.cos(OPEN), back * Math.sin(OPEN), p % ACROSS][i % 3]!;
  }),
  /** Around row 40 a few rows are pushed past their neighbors. */
  pushed = his.map((x, i) => {
    const p = Math.floor(i / 3),
      [row, column] = [Math.floor(p / ACROSS), p % ACROSS];
    return i % 3 || column < 8 || column > 21 ? x : x + 5 * Math.exp(-(((row - 40) / 1.5) ** 2));
  });
const turnedOver = (places: Float32Array): number => {
  let count = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]! * 3, triangles[t + 1]! * 3, triangles[t + 2]! * 3],
      area = (q: Float32Array): number => (q[b + 2]! - q[a + 2]!) * (q[c]! - q[a]!) - (q[b]! - q[a]!) * (q[c + 2]! - q[a + 2]!);
    if (area(places) * area(his) < 0) count++;
  }
  return count;
};

test('where fine points overtook one another they settle; his own sharp fold and all far from there stay as they are', () => {
  const places = pushed.slice();
  assert.ok(turnedOver(places) > 20, 'at first it lies folded');
  const { moved, left } = openNewFolds(places, his, triangles, new Uint8Array(LONG * ACROSS).fill(1));
  assert.equal(left, 0);
  assert.equal(turnedOver(places), 0);
  assert.ok(moved > 0);
  for (let p = 0; p < LONG * ACROSS; p++)
    if (Math.abs(Math.floor(p / ACROSS) - 40) > 20) for (let c = 0; c < 3; c++) assert.equal(places[p * 3 + c], pushed[p * 3 + c]);
});

test('points that may not move do not', () => {
  const places = pushed.slice();
  assert.deepEqual(openNewFolds(places, his, triangles, new Uint8Array(LONG * ACROSS)), { moved: 0, left: 0 });
  assert.deepEqual(places, pushed);
});
