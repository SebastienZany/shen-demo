import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Animal } from '../src/animal.ts';
import { readCreature } from '../src/read-creature.ts';
import { restingPose } from '../src/pose.ts';
import { Swimmer } from '../src/swimmer.ts';
import { Trunk } from '../src/trunk.ts';
import type { FlowAt } from '../src/water.ts';

const creature = readCreature();
/** Water that everywhere comes from rest to 0.2 along `way` within two scaled seconds. */
const swelling =
  (way: readonly [number, number, number]): FlowAt =>
  (_x, _y, _z, time, flow) => {
    for (let c = 0; c < 3; c++) flow[c] = way[c]! * 0.1 * Math.min(Math.max(time, 0), 2);
  };

test('a trunk as heavy as water goes with water that speeds up, from whatever side it comes', () => {
  const faces = creature.trunk.faces.slice();
  for (let f = 0; f < faces.length; f += 8) faces[f + 6] = 0; // no drag: only what speeds the water up may carry him
  for (const way of [
    [1, 0, 0],
    [0, 0, 1],
    [0.6, 0, 0.8],
  ] as const) {
    const trunk = new Trunk(
        { ...creature.trunk, faces, sheds: new Float64Array(creature.trunk.sheds.length), righting: 0 },
        creature.neck.at,
      ),
      animal = new Animal([trunk]);
    trunk.settle(restingPose());
    animal.settle(restingPose());
    for (let k = 0; k < 64; k++) animal.step(1 / 32, swelling(way));
    for (let c = 0; c < 3; c++)
      assert.ok(Math.abs(animal.speed[c]! - 0.2 * way[c]!) < 0.004, `${way}: ${Array.from(animal.speed, (v) => v.toFixed(3))}`);
  }
});

test('the whole Shen, limp, drifts with it too, and the book of energy closes', () => {
  const shen = new Swimmer(creature);
  for (let k = 0; k < 64; k++) shen.animal.step(1 / 32, swelling([0.6, 0, 0.8]));
  assert.ok(
    Math.hypot(shen.animal.speed[0]! - 0.12, shen.animal.speed[1]!, shen.animal.speed[2]! - 0.16) < 0.03,
    `${Array.from(shen.animal.speed, (v) => v.toFixed(3))}`,
  );
  const { book } = shen.animal,
    used = book.heatInFlesh + book.heatInWater + book.stored,
    given = book.muscles + book.wind;
  assert.ok(Math.abs(used / given - 1) < 0.05, `${((used / given) * 100).toFixed(1)} %`);
});
