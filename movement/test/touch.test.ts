/** What limbs promise each other: however they are thrown about, none passes through another one or into the trunk. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossings } from '../measure/crossings.ts';
import { STILL_TRUNK } from '../measure/measure-limb.ts';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';
import { standsOff } from '../src/skins.ts';
import { placeBefore } from '../src/neck.ts';
import { valueAt } from '../src/field.ts';
import { Swimmer } from '../src/swimmer.ts';
import type { Vec } from '../src/vec.ts';
import type { FlowAt } from '../src/water.ts';

const creature = readCreature();

/** A place told in his own axes as he stands now, m on the sculpture, in the world. */
function placeOf({ turn: [x, y, z, w], place, lengthM }: Shen, [a, b, c]: Vec): Vec {
  const k = lengthM / creature.lengthM;
  return [
    place[0] + k * ((1 - 2 * (y * y + z * z)) * a + 2 * (x * y - z * w) * b + 2 * (x * z + y * w) * c),
    place[1] + k * (2 * (x * y + z * w) * a + (1 - 2 * (x * x + z * z)) * b + 2 * (y * z - x * w) * c),
    place[2] + k * (2 * (x * z - y * w) * a + 2 * (y * z + x * w) * b + (1 - 2 * (x * x + y * y)) * c),
  ];
}

/** How deep two limbs lie in each other at most, or a limb in the trunk beyond what was carved, lengths; reckoned without touch.ts. */
function deepest(shen: Swimmer): number {
  let most = 0;
  const out = new Float64Array(3),
    before = new Float64Array(3),
    { neck } = shen.animal.pose;
  const between = (P: Float64Array, i: number, Q: Float64Array, j: number): number => {
    const u = [0, 1, 2].map((c) => Q[j * 3 + 3 + c]! - Q[j * 3 + c]!),
      d = [0, 1, 2].map((c) => P[i * 3 + c]! - Q[j * 3 + c]!),
      t = Math.min(1, Math.max(0, (d[0]! * u[0]! + d[1]! * u[1]! + d[2]! * u[2]!) / (u[0]! ** 2 + u[1]! ** 2 + u[2]! ** 2)));
    return Math.hypot(d[0]! - t * u[0]!, d[1]! - t * u[1]!, d[2]! - t * u[2]!);
  };
  shen.limbs.forEach((A, a) => {
    for (let i = 8; i <= A.model.pieces; i++) {
      placeBefore(creature.neck, neck, A.points[i * 3]!, A.points[i * 3 + 1]!, A.points[i * 3 + 2]!, before);
      most = Math.max(most, A.model.radius[i]! * 0.8 - valueAt(creature.solid, before[0]!, before[1]!, before[2]!, out));
      shen.limbs.forEach((B, b) => {
        if (a !== b)
          for (let j = 8; j < B.model.pieces; j++)
            most = Math.max(
              most,
              0.8 * (A.model.radius[i]! + Math.min(B.model.radius[j]!, B.model.radius[j + 1]!)) - between(A.points, i, B.points, j),
            );
      });
    }
  });
  return most;
}

test('a limb is as thick for others as its skin stands off, on every side', () => {
  for (const { model, skin } of creature.limbs) {
    const none = new Float64Array(0),
      // every piece lies in the axes in which it is told
      axes = Float64Array.from({ length: model.pieces * 9 }, (_, k) => ((k % 9) % 4 ? 0 : 1)),
      part = { points: none, outer: none, outerHeld: none, pushedHeld: none, axes },
      rod = { part, sides: model.sides, skin: model.radius, stands: [], onHead: false, grownFrom: 0, outFrom: 0 };
    skin.grown.forEach((much, i) => {
      const [a, b] = [skin.round[i * 2]! / creature.lengthM, skin.round[i * 2 + 1]! / creature.lengthM],
        off = Math.hypot(a, b),
        at = Math.min(model.pieces, skin.piece[i]! + skin.along[i]!),
        piece = Math.min(model.pieces - 1, Math.floor(at));
      // what has grown out by less is met as the trunk
      if (much <= STILL_TRUNK || at < 0 || !off) return;
      const told = standsOff(rod, piece, at - piece, a / off, b / off, 0);
      assert.ok(
        told > off - 0.0009,
        `${model.name}: at ${at.toFixed(1)} its skin stands ${(off * creature.lengthM).toFixed(1)} m off, and counts for ${(told * creature.lengthM).toFixed(1)}`,
      );
    });
  }
});

test('an arm that reaches past the first tendril does not dip into its root', () => {
  const shen = new Shen(creature, { seed: 2 }),
    { index, weld, lengthM } = creature,
    triangles = Uint32Array.from(index, (p) => weld[p]!),
    owner = new Int16Array(weld.length).fill(-1),
    skin = new Float32Array(weld.length * 3);
  creature.limbs.forEach(({ skin: { point, grown } }, k) => point.forEach((p, i) => void (grown[i]! > 0.02 && (owner[weld[p]!] = k))));
  const limbOf = (t: number): number => Math.max(owner[triangles[t * 3]!]!, owner[triangles[t * 3 + 1]!]!, owner[triangles[t * 3 + 2]!]!),
    of = (name: string): number => creature.limbs.findIndex(({ model }) => model.name === name),
    arms = ['feeler', 'arm1', 'arm3'].map((name) => of(`${name}, left`)),
    tendril = of('tendril1, left'),
    count = triangles.length / 3,
    moved = Uint8Array.from({ length: count }, (_, t) => (limbOf(t) === tendril ? 1 : 0));
  shen.advance(14 * shen.scaledS);
  const at = placeOf(shen, [260, -160, -150]);
  shen.wishes.reach = [{ limbs: ['feeler, left', 'arm1, left', 'arm3, left'], at }];
  for (let look = 0; look < 14; look++) {
    shen.advance(shen.scaledS / 2);
    shen.skin(shen.place, skin);
    const met = crossings(
      skin.map((x) => (x * lengthM) / shen.lengthM),
      triangles,
      moved,
    ).filter((pair) => arms.includes(limbOf(pair % count)));
    assert.ok(met.length < 6, `after ${(look + 1) / 2} scaled s ${met.length} faces of an arm go through the root of the tendril`);
  }
});

test('nothing passes through anything when all limbs are thrown about in a strong stream, in coarse steps', () => {
  const shen = new Swimmer(creature);
  let lot = 11,
    time = 0,
    next = 0.5;
  const draw = (): number => ((lot = (lot * 48271) % 2147483647) / 2147483647) * 2 - 1,
    wish = shen.limbs.map(() => [0, 0]);
  const flow: FlowAt = (_x, _y, _z, now, f) => {
    f[0] = 0.25 * Math.min(1, now);
    f[1] = 0.1;
    f[2] = -0.2;
  };
  for (; time < 5; time += 1 / 20) {
    if (time >= next) {
      next += 0.5;
      for (const w of wish) {
        w[0] = 14 * draw();
        w[1] = 14 * draw();
      }
    }
    shen.limbs.forEach((limb, k) => {
      for (let j = 0; j < limb.model.pieces; j++) {
        limb.shall[j * 3] = wish[k]![0]!;
        limb.shall[j * 3 + 1] = wish[k]![1]!;
        limb.firmly[j] = 2;
      }
    });
    shen.animal.step(1 / 20, flow);
    assert.ok(shen.touch.nearest > 0);
    assert.ok(deepest(shen) < 0.0025, `${(deepest(shen) * creature.lengthM).toFixed(1)} m deep at ${time.toFixed(2)}`);
  }
});
