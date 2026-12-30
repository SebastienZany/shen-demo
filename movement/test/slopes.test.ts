/** Every force of the animal has to be the slope of the one function that a step makes least, and what coasts has to keep its momentum. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Animal } from '../src/animal.ts';
import { SHARED, type Part } from '../src/part.ts';
import { readCreature } from '../src/read-creature.ts';
import { restingPose, type Pose } from '../src/pose.ts';
import { strideOf, type Stride } from '../src/stride.ts';
import { Swimmer } from '../src/swimmer.ts';
import type { Touch } from '../src/touch.ts';
import { Trunk } from '../src/trunk.ts';
import { Around, STILL, type FlowAt } from '../src/water.ts';
import type { Thing } from '../src/world.ts';

const creature = readCreature();
/** What only a test may look into. */
interface Inside {
  readonly parts: readonly Part[];
  readonly ahead: Pose;
  readonly end: Pose;
  readonly way: Float64Array;
  readonly slope: Float64Array;
  readonly touch: Touch;
  gather(): Float64Array;
  scatter(all: Float64Array): void;
  lay(): void;
  sum(stride: Stride, withSlope?: boolean): number;
}

/** What stands in his way: a post and a ball between his arms, a tapering branch at his cheek, a rail under his left fin. */
const THINGS: readonly Thing[] = [
  { id: 0, line: [0.06, -1, 0.3, 0.06, 1, 0.3], radius: [0.01, 0.01] },
  { id: 1, line: [-0.05, 0.1, 0.25], radius: [0.02] },
  { id: 2, line: [-0.16, -0.3, 0.02, -0.12, 0.1, 0.05, -0.15, 0.5, 0], radius: [0.03, 0.02, 0.01] },
  { id: 3, line: [0.2, -0.1, -0.6, 0.2, -0.06, 0.1], radius: [0.015, 0.015] },
  // the thick place swallows the thin one beside it
  { id: 4, line: [0.008, 0.31, -0.25, 0.008, 0.28, -0.25], radius: [0.08, 0.02] },
];
test('every slope is what differences say, near the balance and far from it, for steps of unequal length', () => {
  compare([], [0, 0.3, 1], 1 / 4);
});
test('so it is when things press on his limbs, his cheek and a fin', () => {
  compare(THINGS, [0, 0.03], 1 / 3);
});

/** `wides`: how far all numbers are taken from the balance; `least`: this share of it has to be free of things in the way. */
function compare(things: readonly Thing[], wides: readonly number[], least: number): void {
  const h = 1 / 32,
    stride = strideOf(h, h * 0.7),
    shen = new Swimmer(creature),
    flow: FlowAt = (x, _y, _z, time, f) => {
      f[0] = 0.01 * time;
      f[1] = 0.05 * x;
      f[2] = -0.02;
    };
  for (let k = 0; k < 40; k++) shen.step(h, { drives: [1, 0.6], gas: 0.002, trim: [0.2, -0.3], neck: [0.1, 0.2, -0.1], things }, flow);
  const animal = shen.animal as unknown as Inside,
    { pose } = shen.animal;
  let lot = 5;
  const draw = (): number => (lot = (lot * 48271) % 2147483647) / 2147483647 - 0.5;
  for (const wide of wides) {
    const drawn = animal.parts.map((part) => Float64Array.from(part.u, draw)),
      shared = Float64Array.from({ length: SHARED }, draw);
    /** All parts so far from where they are; whether something passes through something there. */
    const isFree = (far: number): boolean => {
      animal.parts.forEach((part, i) => {
        for (let k = 0; k < part.u.length; k++) part.tried[k] = part.u[k]! + 2 * far * drawn[i]![k]!;
        part.prepare(stride, pose, new Around(flow, shen.animal.time + h, h));
      });
      animal.ahead.place.set(pose.place);
      animal.ahead.turn.set(pose.turn);
      for (let k = 0; k < SHARED; k++) animal.way[k] = k < 6 ? 0.05 * far * shared[k]! : pose.neck[k - 6]! + 0.6 * far * shared[k]!;
      animal.lay();
      animal.touch.begin(animal.end);
      return Number.isFinite(animal.sum(stride, true));
    };
    if (things.length) animal.touch.start(shen.animal.pose, h);
    let far = wide;
    while (!isFree(far)) far *= 0.8;
    assert.ok(far >= wide * least, `something is in the way already ${far} away`);
    const slope = Float64Array.from(animal.slope),
      at = animal.gather(),
      rows = at.length,
      most = [0, 0],
      off = [0, 0];
    for (let k = 0; k < rows; k += k < rows - SHARED ? 3 : 1) {
      const body = k < rows - SHARED ? 0 : 1,
        // so little that nothing begins to press on the way
        d = body ? 5e-7 : 1e-4,
        sums = [-2, -1, 1, 2].map((x) => {
          const next = at.slice();
          next[k]! += x * d;
          animal.scatter(next);
          return animal.sum(stride);
        }),
        real = (sums[0]! - 8 * sums[1]! + 8 * sums[2]! - sums[3]!) / (12 * d);
      most[body] = Math.max(most[body]!, Math.abs(slope[k]!));
      off[body] = Math.max(off[body]!, Math.abs(real - slope[k]!));
    }
    animal.scatter(at);
    for (const body of [0, 1])
      assert.ok(
        off[body]! < 1e-7 * most[body]!,
        `${far} away, ${body ? 'body' : 'parts'}: off by ${(off[body]! / most[body]!).toExponential(1)} of the largest slope`,
      );
  }
}

test('a trunk that coasts and turns in water without drag keeps momentum and energy, with the water it takes along', () => {
  interface Coasting {
    readonly at: Float64Array;
    readonly atBefore: Float64Array;
    readonly speed: Float64Array;
    readonly speedBefore: Float64Array;
    readonly through: Float64Array;
    readonly throughBefore: Float64Array;
    readonly points: number;
    readonly faceCount: number;
  }
  const { weights, faces: carved } = creature.trunk,
    faces = carved.slice(),
    h = 1 / 64,
    ahead = 0.08,
    turning = 0.3;
  for (let f = 0; f < faces.length; f += 8) faces[f + 6] = 0; // no drag
  const trunk = new Trunk(
      {
        ...creature.trunk,
        faces,
        sheds: new Float64Array(creature.trunk.sheds.length),
        righting: 0,
        neckFirm: Float64Array.of(10, 10, 10),
      },
      creature.neck.at,
    ),
    animal = new Animal([trunk]),
    t = trunk as unknown as Coasting,
    c = trunk.center;
  trunk.settle(restingPose());
  animal.settle(restingPose());
  // sent off: where everything was one step ago
  const was = (x: number, y: number, z: number): number[] => {
    const a = -turning * h,
      dx = x - c[0]!,
      dz = z - c[2]!;
    return [c[0]! + dx * Math.cos(a) + dz * Math.sin(a), y, c[2]! - dx * Math.sin(a) + dz * Math.cos(a) - ahead * h];
  };
  for (let p = 0; p < t.at.length; p += 3) {
    const before = was(t.at[p]!, t.at[p + 1]!, t.at[p + 2]!),
      speed = before.map((x, k) => (t.at[p + k]! - x) / h);
    t.atBefore.set(before, p);
    t.speed.set(speed, p);
    t.speedBefore.set(speed, p);
  }
  for (let f = 0; f < t.faceCount; f++) {
    const p = (t.points + f) * 3,
      n = carved.subarray(f * 8 + 3, f * 8 + 6),
      through = [0, 1, 2].reduce((sum, k) => sum + t.speed[p + k]! * n[k]!, 0),
      list = Array.from(n, (x) => x * through);
    t.through.set(list, f * 3);
    t.throughBefore.set(list, f * 3);
  }
  const inside = animal as unknown as { readonly before: Pose; readonly clock: { step: number } },
    a = -turning * h;
  inside.before.place.set(was(0, 0, 0));
  inside.before.turn.set([Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)]);
  inside.clock.step = h;
  const momentum = (): number[] => {
    const sum = [0, 0, 0];
    for (let p = 0; p < t.points; p++) for (let k = 0; k < 3; k++) sum[k]! += weights[p * 4 + 3]! * t.speed[p * 3 + k]!;
    for (let f = 0; f < t.faceCount; f++) for (let k = 0; k < 3; k++) sum[k]! += carved[f * 8 + 7]! * t.through[f * 3 + k]!;
    return sum;
  };
  for (let k = 0; k < 16; k++) animal.step(h, STILL);
  const begun = momentum(),
    energy = trunk.book.stored;
  for (let k = 0; k < 6 / h; k++) animal.step(h, STILL);
  const end = momentum();
  assert.ok(Math.abs(Math.atan2(animal.pose.turn[2]!, animal.pose.turn[8]!)) > 1, 'he has turned far');
  assert.ok(Math.hypot(...end.map((x, k) => x - begun[k]!)) < 1e-3 * Math.hypot(...begun), `momentum ${begun} became ${end}`);
  assert.ok(Math.abs(trunk.book.stored / energy - 1) < 1e-3, `energy ${energy} became ${trunk.book.stored}`);
});
