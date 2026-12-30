/** He begins as he was carved, and comes to life from there. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { readParts, readSculpture } from '../measure/sculpture.ts';
import { Shen } from '../src/shen.ts';
import { measureTwist, twisted } from '../measure/untwist.ts';

const creature = readCreature(),
  { lengthM } = creature,
  twist = measureTwist(readSculpture('body')),
  { sculpted } = readSculpture(),
  /** Every point of the skin where he carved it, m. */
  carved = sculpted.slice();
for (let p = 0; p < carved.length; p += 3) carved.set(twisted(twist, [sculpted[p]!, sculpted[p + 1]!, sculpted[p + 2]!]), p);
/** How far the points of one skin lie from the same ones of another, in order. */
function apart(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const far = new Float64Array(Math.min(a.length, b.length) / 3);
  far.forEach((_, p) => {
    far[p] = Math.hypot(a[p * 3]! - b[p * 3]!, a[p * 3 + 1]! - b[p * 3 + 1]!, a[p * 3 + 2]! - b[p * 3 + 2]!);
  });
  return far.sort();
}

test('at the beginning every point lies where Huang put it', () => {
  const skin = new Shen(creature, { begins: 'sculpture' }).skin(),
    far = apart(skin, carved);
  assert.ok(far.at(-1)! < 0.01, `one lies ${far.at(-1)} m off`);
  // his coarser file: only its roughest corners are evened out, and its tips led out to where they end in the fine one
  const file = apart(skin, readParts('body').position);
  assert.ok(file[Math.floor(file.length * 0.95)]! < 0.5, `one in twenty lies ${file[Math.floor(file.length * 0.95)]} m off his file`);
});

test('nothing presses and nothing pulls in that moment: he starts from rest, whether as carved or relaxed, and then swims', () => {
  for (const begins of ['sculpture', 'relaxed'] as const) {
    const shen = new Shen(creature, { begins, seed: 3 });
    shen.wishes.pace = 0.8 * shen.fullPace;
    let last = shen.skin(),
      before = 0;
    for (let k = 0; k < 64; k++) {
      shen.advance(shen.scaledS / 32);
      const skin = shen.skin(),
        fastest = (apart(skin, last).at(-1)! / lengthM) * 32;
      assert.ok(fastest - before < 0.03, `${begins}: from ${before} to ${fastest} lengths a scaled second within step ${k}`);
      [last, before] = [skin, fastest];
    }
    shen.advance(9 * shen.scaledS);
    assert.equal(shen.swimmer.animal.unfinished, 0);
    assert.ok(shen.pace > 0.5 * shen.fullPace, `${begins}: he goes at ${shen.pace / shen.fullPace} of his full pace`);
  }
});

test('he can stand so again at any time and place, looking where he looks, and is saved and restored on the way', () => {
  const shen = new Shen(creature, { lengthM: 4, seed: 9 });
  shen.wishes.pace = 0.7 * shen.fullPace;
  shen.wishes.turn = 8;
  shen.advance(5);
  const [x, y, z] = shen.place,
    { heading } = shen,
    [s, c] = [Math.sin((heading * Math.PI) / 180), Math.cos((heading * Math.PI) / 180)];
  assert.ok(heading > 5, `he looks along ${heading} degrees`);
  shen.standAsSculpture();
  const far = apart(
    shen.skin([x, y, z]),
    carved.map((_, k) => {
      const [u, v, w] = carved.subarray(k - (k % 3), k - (k % 3) + 3) as unknown as [number, number, number];
      return ([c * u + s * w, v, c * w - s * u][k % 3]! * 4) / lengthM;
    }),
  );
  assert.ok(far.at(-1)! < 1e-4, `one lies ${far.at(-1)} m off`);
  assert.ok(Math.hypot(...shen.place.map((v, c) => v - [x, y, z][c]!)) < 1e-9, 'he stays where he is');
  assert.ok(Math.abs(shen.heading - heading) < 1e-4, `he looks along ${shen.heading} and not ${heading} degrees`);
  shen.advance(1); // he is about to let go
  const row = shen.save(),
    other = new Shen(creature, { lengthM: 4, seed: 9 });
  other.wishes.pace = shen.wishes.pace;
  other.wishes.turn = 8;
  other.restore(row);
  shen.advance(1.5);
  other.advance(1.5);
  assert.deepEqual(other.skin(), shen.skin());
});
