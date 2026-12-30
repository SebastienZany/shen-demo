import assert from 'node:assert/strict';
import test from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Collider } from '../src/index.ts';
import { unit } from '../src/vec.ts';

const creature = readCreature();

test('unit([0, 0, 0]) does not produce NaN', () => {
  assert.deepEqual(unit([0, 0, 0]), [0, 0, 0]);
  const u = unit([3, 4, 0]);
  assert.ok(Math.abs(u[0] - 0.6) < 1e-12 && Math.abs(u[1] - 0.8) < 1e-12 && u[2] === 0);
});

test('redundant water callbacks eliminated (>50% reduction per step)', () => {
  let calls = 0;
  const shen = new Shen(creature, {
    lengthM: 1600,
    seed: 1,
    water: (_x, _y, _z, _t, flow) => {
      calls++;
      flow[0] = 0.5;
      flow[1] = 0;
      flow[2] = 0;
    },
  });
  shen.advance(shen.scaledS / 32);
  // Previously 6,729 calls/step (3,417 pure duplicates); now <= 3,400 calls/step.
  assert.ok(calls > 0 && calls <= 3400, `expected <= 3400 water calls per step, got ${calls}`);
});

test('advance validates maxSteps and does not step when seconds === 0', () => {
  const shen = new Shen(creature, { lengthM: 4 });
  assert.equal(shen.advance(0), 0);
  assert.equal(shen.swimmer.animal.time, 0);
  assert.throws(() => shen.advance(0.1, -1), TypeError);
  assert.throws(() => shen.advance(0.1, Number.NaN), TypeError);
});

test('radius: null throws a clear TypeError instead of crashing', () => {
  const shen = new Shen(creature, { lengthM: 4 });
  shen.colliders = [{ line: [[0, 0, 10]], radius: null as unknown as number }];
  assert.throws(() => shen.advance(0.05), /radius/);
});

test('colliders with distinct ids at the same index do not hijack previous collider velocity', () => {
  const shen = new Shen(creature, { lengthM: 1600, seed: 3 });
  const a: Collider = { id: 'pillar-a', line: [[5000, 0, 0]], radius: 50 };
  const b: Collider = { id: 'pillar-b', line: [[-5000, 0, 0]], radius: 50 };
  shen.solids = [a];
  shen.advance(shen.scaledS / 32);
  const firstId = shen.swimmer.touch.world.stood[0]?.id;
  assert.notEqual(firstId, undefined);

  shen.solids = [b];
  shen.advance(shen.scaledS / 32);
  const secondId = shen.swimmer.touch.world.stood[0]?.id;
  assert.notEqual(secondId, firstId, 'distinct id at index 0 must not inherit old collider id');
});

test('standAsSculpture resets in-place identically to a fresh sculpture Shen', () => {
  const shen = new Shen(creature, { lengthM: 1600, seed: 7, begins: 'sculpture' });
  shen.controls.pace = 5;
  shen.controls.turn = 0.2;
  shen.advance(20);
  const at = shen.position;
  const heading = shen.heading;

  shen.standAsSculpture();
  const fresh = new Shen(creature, { lengthM: 1600, seed: 7, at, heading, begins: 'sculpture' });
  assert.deepEqual(shen.vertices(), fresh.vertices());

  shen.controls.pace = 4;
  shen.controls.turn = 0;
  fresh.controls.pace = 4;
  fresh.controls.turn = 0;
  shen.advance(5);
  fresh.advance(5);
  assert.deepEqual(shen.vertices(), fresh.vertices());
});

test('clean standard API aliases match original properties', () => {
  const shen = new Shen(creature, { lengthM: 4, seed: 2, begins: 'sculpture' });
  shen.controls.pace = 0.3;
  shen.idle = { ...shen.idle, breath: 0 };
  assert.equal(shen.whims.breath, 0);
  assert.equal(shen.stepSimulation(0.05), 0);
  assert.deepEqual(shen.position, shen.place);
  assert.deepEqual(shen.rotation, shen.turn);
  assert.equal(shen.vertices().length, creature.position.length);
});
