/** The neck bends the space around him, turns the head at the cost of the body, and lets him look where he goes or is told to. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Animal } from '../src/animal.ts';
import { valueAt } from '../src/field.ts';
import { FARTHEST } from '../src/gaze.ts';
import { readCreature } from '../src/read-creature.ts';
import { bendSkin, distanceBent, placeBefore } from '../src/neck.ts';
import { restingPose, turnBy, type Pose } from '../src/pose.ts';
import { Shen, type Vec } from '../src/shen.ts';
import { NECK_ENDS, Trunk } from '../src/trunk.ts';
import { STILL } from '../src/water.ts';

const creature = readCreature(),
  { neck, solid } = creature,
  L = creature.lengthM,
  DEG = Math.PI / 180;
let lot = 3;
const draw = (): number => ((lot = (lot * 48271) % 2147483647) / 2147483647) * 2 - 1;
for (let k = 0; k < 9; k++) draw();
/** A turn of the head as far as his neck lets it go. */
function limit(): Float64Array {
  const way = [draw(), draw(), draw()],
    size = Math.hypot(...way);
  return Float64Array.from(FARTHEST, (far, c) => (far * way[c]!) / size);
}

test('the neck folds the space nowhere, as far as his limbs reach and his neck can go: every place finds back to where it was', () => {
  const back = new Float64Array(3),
    turn = new Float64Array(3),
    R = new Float64Array(9),
    REACH = 0.7;
  for (let round = 0; round < 4000; round++) {
    // the ends of the neck, and places all around it, as many near it as far away
    const way = [draw(), draw(), draw()],
      out = [draw(), draw(), draw()],
      far = (REACH * Math.abs(draw())) / Math.hypot(...out);
    NECK_ENDS.forEach((end, c) => {
      turn[c] = (end * way[c]!) / Math.hypot(...way);
    });
    const from = out.map((x) => x * far),
      share = valueAt(neck.share, neck.at[0]! + from[0]!, neck.at[1]! + from[1]!, neck.at[2]! + from[2]!, back);
    turnBy(share * turn[0]!, share * turn[1]!, share * turn[2]!, R);
    const [x, y, z] = [0, 1, 2].map((r) => neck.at[r]! + R[r * 3]! * from[0]! + R[r * 3 + 1]! * from[1]! + R[r * 3 + 2]! * from[2]!) as [
      number,
      number,
      number,
    ];
    placeBefore(neck, turn, x, y, z, back);
    const off = Math.hypot(...from.map((v, c) => neck.at[c]! + v - back[c]!)) * L;
    assert.ok(off < 0.01, `a place ${(Math.hypot(...from) * L).toFixed(0)} m away finds another one, ${off} m beside it`);
  }
});

test('the skin of the neck becomes nowhere much longer than half again and nowhere much shorter than half', () => {
  const { index } = creature,
    along = new Float32Array(creature.position.length / 3);
  neck.point.forEach((p, k) => {
    along[p] = neck.along[k]!;
  });
  for (let round = 0; round < 6; round++) {
    const skin = creature.position.slice();
    bendSkin(neck, limit(), L, skin);
    const between = (from: Float32Array, a: number, b: number): number =>
      Math.hypot(from[a]! - from[b]!, from[a + 1]! - from[b + 1]!, from[a + 2]! - from[b + 2]!);
    for (let t = 0; t < index.length; t++) {
      const p = index[t]!,
        q = index[t % 3 === 2 ? t - 2 : t + 1]!,
        carved = between(creature.position, p * 3, q * 3);
      if (carved < 0.5 || along[p]! % 1 === 0 || along[q]! % 1 === 0) continue;
      const now = between(skin, p * 3, q * 3) / carved;
      assert.ok(now > 0.4 && now < 1.65, `from ${p} to ${q}: ${now}`);
    }
  }
});

test('what is felt at the bent skin is the slope of its distance, by the place and by the turn of the head', () => {
  const slope = new Float64Array(3),
    byTurn = new Float64Array(3),
    none = new Float64Array(3);
  let felt = 0;
  for (let round = 0; round < 300; round++) {
    const turn = limit().map((x) => x * Math.abs(draw())),
      k = Math.floor(Math.abs(draw()) * neck.point.length),
      p = neck.point[k]! * 3,
      at = [0, 1, 2].map((c) => creature.position[p + c]! / L + 0.004 * draw());
    distanceBent(neck, solid, turn, at[0]!, at[1]!, at[2]!, slope, byTurn);
    const said = [...slope, ...byTurn];
    for (let c = 0; c < 6; c++) {
      const d = 1e-6,
        [low, high] = [-d, d].map((step) => {
          const place = at.slice(),
            turned = turn.slice();
          if (c < 3) place[c]! += step;
          else turned[c - 3]! += step;
          return distanceBent(neck, solid, turned, place[0]!, place[1]!, place[2]!, none, new Float64Array(3));
        }) as [number, number];
      assert.ok(Math.abs((high - low) / (2 * d) - said[c]!) < 1e-4, `${c}: ${(high - low) / (2 * d)} and ${said[c]}`);
    }
    felt = Math.max(felt, Math.hypot(...byTurn));
  }
  assert.ok(felt > 0.05, 'some of them turn the head');
  assert.equal(valueAt(neck.share, 0, neck.at[1]!, 0.1, none), 1, 'the face goes all the way');
  assert.equal(valueAt(neck.share, 0, neck.at[1]!, -0.2, none), 0, 'the mantle not at all');
});

test('when he only turns his head the body turns the other way, and all momentum stays nothing', () => {
  const faces = creature.trunk.faces.slice();
  for (let f = 0; f < faces.length; f += 8) faces[f + 6] = 0; // no drag
  const trunk = new Trunk(
      { ...creature.trunk, faces, sheds: new Float64Array(creature.trunk.sheds.length), righting: 0 },
      creature.neck.at,
    ),
    animal = new Animal([trunk]),
    inside = trunk as unknown as { readonly speed: Float64Array; readonly through: Float64Array; readonly points: number };
  trunk.settle(restingPose());
  animal.settle(restingPose());
  trunk.gaze.set([0.05, 0.25, 0.1]);
  let most = 0,
    left = 0;
  for (let k = 0; k < 96; k++) {
    animal.step(1 / 32, STILL);
    const sum = [0, 0, 0];
    let moved = 0;
    for (let p = 0; p < inside.points; p++) {
      const m = creature.trunk.weights[p * 4 + 3]!;
      moved += m * Math.hypot(...inside.speed.subarray(p * 3, p * 3 + 3));
      for (let c = 0; c < 3; c++) sum[c]! += m * inside.speed[p * 3 + c]!;
    }
    for (let f = 0; f < faces.length / 8; f++) for (let c = 0; c < 3; c++) sum[c]! += faces[f * 8 + 7]! * inside.through[f * 3 + c]!;
    most = Math.max(most, moved);
    left = Math.max(left, Math.hypot(...sum));
  }
  assert.ok(left < 0.01 * most, `${left} of ${most}`); // as far as the search goes; a stricter one leaves a hundredth of that
  const { pose } = animal,
    heading = Math.atan2(pose.turn[2]!, pose.turn[8]!);
  assert.ok(Math.abs(pose.neck[1]! - 0.25) < 0.005, `the head has come to ${pose.neck[1]}`);
  assert.ok(heading < -0.002 && heading > -0.1, `the body has gone to ${heading}`);
});

/** Which way his head points in the world. */
function looks({ turn, head }: Pose): Vec {
  const ahead = [head[2]!, head[5]!, head[8]!];
  return [0, 1, 2].map((r) => turn[r * 3]! * ahead[0]! + turn[r * 3 + 1]! * ahead[1]! + turn[r * 3 + 2]! * ahead[2]!) as unknown as Vec;
}

test('he looks at the place he is told to, as far as his neck goes', () => {
  const shen = new Shen(creature),
    { pose } = shen.swimmer.animal,
    far = 20 * L;
  for (const [aside, up] of [
    [10, 4],
    [-9, -5],
    [70, 0],
  ] as const) {
    const [x, y, z] = shen.place,
      heading = Math.atan2(pose.turn[2]!, pose.turn[8]!) + aside * DEG;
    shen.wishes.look = [
      x + far * Math.sin(heading) * Math.cos(up * DEG),
      y + far * Math.sin(up * DEG),
      z + far * Math.cos(heading) * Math.cos(up * DEG),
    ];
    if (aside === 70) shen.wishes.pace = shen.fullPace / 2;
    shen.advance(5 * shen.scaledS);
    if (aside === 70) {
      // he swims, so his body keeps its course
      assert.ok(Math.abs(pose.neck[1]! / FARTHEST[1] - 1) < 0.05, `turned by ${pose.neck[1]! / DEG}`);
      continue;
    }
    // his arms rock him a little: the mean of two scaled s counts
    let off = 0;
    for (let k = 0; k < 16; k++) {
      shen.advance(shen.scaledS / 8);
      const way = shen.wishes.look.map((v, c) => v - shen.place[c]!),
        size = Math.hypot(...way);
      off += Math.acos(looks(pose).reduce((sum, v, c) => sum + (v * way[c]!) / size, 0)) / 16;
    }
    assert.ok(off < 1.2 * DEG, `told ${aside} aside and ${up} up, he looks ${off / DEG} degrees beside it`);
  }
});

test('he looks into a turn before his body turns, and up before he rises', () => {
  const shen = new Shen(creature, { seed: 4 }),
    { pose } = shen.swimmer.animal,
    heading = (): number => Math.atan2(pose.turn[2]!, pose.turn[8]!);
  shen.wishes.pace = shen.fullPace * 0.7;
  shen.advance(8 * shen.scaledS);
  const [was, looked, nodded] = [heading(), pose.neck[1]!, pose.neck[0]!];
  shen.wishes.turn = shen.fullTurn * 0.8;
  shen.wishes.climb = shen.fullPace * 0.2;
  shen.advance(1.5 * shen.scaledS);
  assert.ok(pose.neck[1]! - looked > 5 * DEG, `head by ${(pose.neck[1]! - looked) / DEG}`);
  assert.ok(nodded - pose.neck[0]! > 5 * DEG, `up by ${(nodded - pose.neck[0]!) / DEG}`);
  assert.ok(Math.abs(heading() - was) < 2 * DEG, `body by ${(heading() - was) / DEG}`);
});
