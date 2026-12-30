/** The eyes go first, the head follows, the body comes last; and nothing in the socket crosses or tears. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossings } from '../measure/crossings.ts';
import { turnEyes } from '../src/eyes.ts';
import { EYES_FARTHEST } from '../src/gaze.ts';
import { readCreature } from '../src/read-creature.ts';
import { multiply, turnBy, type Pose } from '../src/pose.ts';
import { Shen } from '../src/shen.ts';

const creature = readCreature(),
  { eyes, position, index, weld, lengthM: L } = creature,
  DEG = Math.PI / 180;

/** How the left eye stands in the world: the matrix that turns it from how it was carved. */
function eyeInWorld({ turn, head }: Pose, stand: ArrayLike<number>): Float64Array {
  const [a, b, c] = [new Float64Array(9), new Float64Array(9), new Float64Array(9)];
  multiply(turn, head, a);
  turnBy(stand[0]!, stand[1]!, stand[2]!, b);
  multiply(a, b, c);
  return c;
}

test('the balls turn as far as they go, open and shut, and nothing passes through anything', () => {
  const triangles = index.map((p) => weld[p]!),
    near = new Uint8Array(position.length / 3);
  for (const { point } of eyes) for (const p of point) near[p] = 1;
  const moved = Uint8Array.from({ length: index.length / 3 }, (_, t) => +[0, 1, 2].some((e) => near[index[t * 3 + e]!])),
    carved = new Set(crossings(position, triangles, moved)),
    [nods, turns, tilts] = EYES_FARTHEST;
  for (const [a, b, c, open] of [
    [0, turns, 0, 1],
    [0, -turns, 0, -1],
    [nods, 0, 0, -1],
    [-nods, 0, 0, 1],
    [0, 0, tilts, 1],
    [0, 0, -tilts, -1],
    [0.6 * nods, -0.6 * turns, 0.5 * tilts, 1],
  ] as const) {
    const skin = position.slice();
    turnEyes(eyes, [a, b, c, a, b, c, open], L, skin);
    const through = crossings(skin, triangles, moved).filter((pair) => !carved.has(pair));
    assert.equal(through.length, 0, `${[a, b, c].map((x) => (x / DEG).toFixed(0))}, open ${open}: ${through.length} pairs`);
  }
});

test('shut eyes have a narrower slit and wide ones a wider one', () => {
  for (const { at, slit, point, opens } of eyes) {
    const edges = [1, -1].map((side) => [...point.keys()].filter((k) => opens[k]! * side > 0.9).map((k) => point[k]!));
    const wide = (open: number): number => {
      const skin = position.slice();
      turnEyes(eyes, [0, 0, 0, 0, 0, 0, open], L, skin);
      const [one, other] = edges.map((list) =>
        [0, 1, 2].map((c) => list.reduce((sum, p) => sum + skin[p * 3 + c]!, 0) / list.length - at[c]! * L),
      ) as [number[], number[]];
      const between = one.map((x, c) => x - other[c]!),
        along = between.reduce((sum, x, c) => sum + x * slit[c]!, 0);
      return Math.hypot(...between.map((x, c) => x - along * slit[c]!));
    };
    assert.ok(wide(-1) < 0.7 * wide(0) && wide(1) > 1.2 * wide(0), `${wide(-1)}, ${wide(0)}, ${wide(1)} m`);
  }
});

test('into a turn the eyes go first, then the head, then the body', () => {
  const shen = new Shen(creature, { seed: 4 }),
    { pose } = shen.swimmer.animal,
    heading = (): number => Math.atan2(pose.turn[2]!, pose.turn[8]!);
  shen.wishes.pace = shen.fullPace * 0.7;
  shen.advance(8 * shen.scaledS);
  const start = [shen.eyes[1]!, pose.neck[1]!, heading()],
    when = [Infinity, Infinity, Infinity];
  shen.wishes.turn = shen.fullTurn * 0.8;
  for (let t = 0; t < 10; t += 0.1) {
    shen.advance(0.1 * shen.scaledS);
    [shen.eyes[1]!, pose.neck[1]!, heading()].forEach((now, k) => {
      if (now - start[k]! > 5 * DEG) when[k] = Math.min(when[k]!, t);
    });
  }
  assert.ok(when[0]! + 0.2 < when[1]! && when[1]! + 0.5 < when[2]! && when[2]! < 10, `after ${when.map((t) => t.toFixed(1))} scaled s`);
});

test('what lies beside him stands still in his eye while his head still comes and his body drifts', () => {
  const shen = new Shen(creature, { seed: 2 }),
    { pose } = shen.swimmer.animal;
  shen.advance(3 * shen.scaledS);
  const heading = Math.atan2(pose.turn[2]!, pose.turn[8]!) + 112 * DEG,
    [x, y, z] = shen.place;
  shen.wishes.look = [x + 40 * L * Math.sin(heading), y + 3 * L, z + 40 * L * Math.cos(heading)];
  shen.advance(0.8 * shen.scaledS); // the eyes are there, the head is halfway
  const seen = eyeInWorld(pose, shen.eyes),
    neck = pose.neck.slice();
  shen.advance(2 * shen.scaledS);
  const later = eyeInWorld(pose, shen.eyes),
    off = Math.acos(Math.min(1, (seen.reduce((sum, v, k) => sum + v * later[k]!, 0) - 1) / 2)),
    came = Math.hypot(...pose.neck.map((v, c) => v - neck[c]!));
  assert.ok(came > 3 * DEG, `the head came by ${came / DEG}`);
  assert.ok(off < 2 * DEG, `the eye went by ${off / DEG}`);
});

test('ahead both eyes swing forward, beside him one looks straight at it and the other one hardly moves', () => {
  const look = (aside: number): Float64Array => {
    const shen = new Shen({ ...creature, limbs: [] }, { seed: 2 }),
      { pose } = shen.swimmer.animal;
    shen.advance(shen.scaledS);
    const heading = Math.atan2(pose.turn[2]!, pose.turn[8]!) + aside * DEG,
      [x, y, z] = shen.place;
    shen.wishes.look = [x + 40 * L * Math.sin(heading), y, z + 40 * L * Math.cos(heading)];
    shen.advance(5 * shen.scaledS);
    return shen.eyes.slice();
  };
  const ahead = look(0),
    left = look(100);
  assert.ok(ahead[1]! < -15 * DEG && ahead[4]! > 15 * DEG, `ahead: left ${ahead[1]! / DEG}, right ${ahead[4]! / DEG}`);
  assert.ok(Math.abs(left[1]!) < 25 * DEG && Math.abs(left[4]!) < 12 * DEG, `beside: left ${left[1]! / DEG}, right ${left[4]! / DEG}`);
});
