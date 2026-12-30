/** His fine original comes out of its file as it went in, and rides on the coarse skin: at rest it lies where it lay, and turned and drawn long it goes along (fine-skin.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { framesOf, LISTENS, packFine, unpackFine } from '../src/fine-skin.ts';

/** Repeatable numbers between 0 and 1. */
const some = (k: number): number => Math.abs(Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1;

test('what is packed comes out again, as finely as it is told', () => {
  const points = 5000,
    place = Float32Array.from({ length: points * 3 }, (_, k) => 2000 * some(k) - 900),
    triangle = Uint32Array.from({ length: points }, (_, k) => Math.floor(250_000 * some(k + 7))),
    share = Float32Array.from({ length: points * 2 }, (_, k) => some(k + 3) / 2),
    normal = new Float32Array(points * 3),
    quads = Uint32Array.from({ length: points * 4 }, (_, k) => Math.floor(points * some(k + 11)));
  for (let p = 0; p < points; p++) {
    const [z, a] = [2 * some(p + 5) - 1, 2 * Math.PI * some(p + 9)],
      r = Math.sqrt(1 - z * z);
    normal.set([r * Math.cos(a), r * Math.sin(a), z], p * 3);
  }
  const { low, size, ...out } = unpackFine(packFine({ place, triangle, share, normal, quads }));
  assert.equal(out.points, points);
  assert.deepEqual(out.triangle, triangle);
  place.forEach((x, k) => assert.ok(Math.abs(low[k % 3]! + (out.place[k]! / 65535) * size - x) < 0.03, 'a place'));
  share.forEach((x, k) => assert.ok(Math.abs(out.share[k]! / 65535 - x) < 1e-4, 'a share'));
  for (let q = 0; q < points; q++) {
    const [a, b, c, d] = quads.subarray(q * 4, q * 4 + 4) as unknown as [number, number, number, number];
    assert.deepEqual([...out.faces.subarray(q * 6, q * 6 + 6)], [a, b, c, a, c, d]);
  }
});

test('the frames of a bent sheet tell its own directions, and how they turn and stretch', () => {
  const side = 12,
    at = (i: number, j: number): [number, number, number] => [i * 3, 4 * Math.sin(i / 4) + 2 * Math.cos(j / 5), j * 2.5],
    places = new Float32Array(side * side * 3),
    triangles: number[] = [];
  for (let i = 0; i < side; i++)
    for (let j = 0; j < side; j++) {
      places.set(at(i, j), (i * side + j) * 3);
      if (i + 1 < side && j + 1 < side)
        triangles.push(i * side + j, (i + 1) * side + j, (i + 1) * side + j + 1, i * side + j, (i + 1) * side + j + 1, i * side + j + 1);
    }
  const { neighbor, share, rest } = framesOf(places, triangles),
    [c, s] = [Math.cos(0.7), Math.sin(0.7)],
    // turned about the third axis, and drawn half as long again along it
    turned = Float32Array.from(places, (_, k) => {
      const p = k - (k % 3),
        [x, y, z] = [places[p]!, places[p + 1]!, places[p + 2]!];
      return [c * x - s * y, s * x + c * y, 1.5 * z][k % 3]!;
    });
  for (let p = 0; p < side * side; p++) {
    const directions = [0, 3].map((from) => [0, 1, 2].map((k) => rest[p * 6 + from + k]!));
    for (const one of directions) assert.ok(Math.abs(Math.hypot(...one) - 1) < 1e-3, `a direction is ${Math.hypot(...one)} long`);
    assert.ok(Math.abs(directions[0]!.reduce((sum, x, k) => sum + x * directions[1]![k]!, 0)) < 1e-3, 'they stand square on each other');
    [0, 1].forEach((which) => {
      const now = [0, 0, 0];
      for (let n = 0; n < LISTENS; n++) {
        const q = neighbor[p * LISTENS + n]!,
          w = share[(p * LISTENS + n) * 2 + which]!;
        for (let k = 0; k < 3; k++) now[k]! += w * (turned[q * 3 + k]! - turned[p * 3 + k]!);
      }
      const [x, y, z] = directions[which] as [number, number, number];
      [c * x - s * y, s * x + c * y, 1.5 * z].forEach((goal, k) => assert.ok(Math.abs(now[k]! - goal) < 2e-3, `${now[k]} and not ${goal}`));
    });
  }
});
