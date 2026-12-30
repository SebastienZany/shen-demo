/** What the pilot promises about things in his way: he passes them by himself, turns back to his course, and finds a way through many. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Solid, type Vec } from '../src/shen.ts';

const creature = readCreature(),
  L = creature.lengthM,
  post = (x: number, z: number, radius = 0.03): Solid => ({
    line: [
      [x * L, -L, z * L],
      [x * L, L, z * L],
    ],
    radius: radius * L,
  });
/** How far his heading lies beside a course, degrees. */
const beside = ({ turn: [x, y, z, w] }: Shen, course = 0): number => {
  const off = (Math.atan2(2 * (x * z + y * w), 1 - 2 * (x * x + y * y)) * 180) / Math.PI - course;
  return Math.abs(off - 360 * Math.round(off / 360));
};

test('he swims round a post straight ahead or beside his middle, and then on as before', () => {
  for (const aside of [0, 0.05, -0.08]) {
    const shen = new Shen(creature, { lengthM: L, seed: 3 });
    shen.wishes.pace = 0.8 * shen.fullPace;
    shen.solids = [post(aside, 1.4)];
    for (let k = 0; k < 60 * 32 && shen.place[2] < 2.2 * L; k++) shen.advance(shen.scaledS / 32);
    assert.ok(shen.place[2] >= 2.2 * L, `a post ${aside} beside his middle: he is only ${shen.place[2] / L} lengths on`);
    shen.advance(12 * shen.scaledS);
    assert.ok(beside(shen) < 6, `a post ${aside} beside his middle: afterwards he points ${beside(shen)} degrees beside his course`);
  }
});

test('over or under a long bar', () => {
  const shen = new Shen(creature, { lengthM: L, seed: 4 });
  shen.wishes.pace = 0.8 * shen.fullPace;
  shen.solids = [
    {
      line: [
        [-9 * L, -0.02 * L, 1.6 * L],
        [9 * L, -0.02 * L, 1.6 * L],
      ],
      radius: 0.03 * L,
    },
  ];
  for (let k = 0; k < 70 * 32 && shen.place[2] < 2.3 * L; k++) shen.advance(shen.scaledS / 32);
  assert.ok(shen.place[2] >= 2.3 * L, `he is only ${shen.place[2] / L} lengths on`);
});

test('through a wood of pillars on a drawn line, without being pushed about', () => {
  const shen = new Shen(creature, { lengthM: L, seed: 5 }),
    pillars = [
      [0.05, 1.2],
      [-0.75, 1.5],
      [0.8, 1.9],
      [-0.1, 2.6],
      [0.65, 3.1],
      [-0.8, 3.0],
    ] as const,
    end: Vec = [0, 0, 4.2 * L];
  shen.solids = pillars.map(([x, z]) => post(x, z, 0.05));
  shen.travel([{ at: end }]);
  let hardest = 0;
  for (let k = 0; k < 150 * 32 && Math.hypot(...shen.place.map((x, c) => x - end[c]!)) > 0.5 * L; k++) {
    shen.advance(shen.scaledS / 32);
    hardest = Math.max(hardest, Math.hypot(...shen.speed) / shen.fullPace);
  }
  const left = Math.hypot(...shen.place.map((x, c) => x - end[c]!)) / L;
  assert.ok(left <= 0.5, `he is still ${left} lengths from the end of his line`);
  assert.ok(hardest < 1.4, `something threw him at ${hardest} of his full pace`);
  assert.equal(shen.swimmer.animal.unfinished, 0);
});

test('round a boulder as thick as he is long, along a log that lies in his line, and past a wall', () => {
  const without = { ...creature, limbs: [] },
    ways: Readonly<Record<string, readonly Solid[]>> = {
      boulder: [{ line: [[0.03 * L, 0, 2.4 * L]], radius: 0.5 * L }],
      log: [
        {
          line: [
            [0.02 * L, 0, 1.8 * L],
            [0.02 * L, 0, 3.3 * L],
          ],
          radius: 0.2 * L,
        },
      ],
      wall: Array.from({ length: 9 }, (_, k) => post(-0.8 + 0.2 * k, 2, 0.05)),
    };
  for (const [name, solids] of Object.entries(ways)) {
    const shen = new Shen(without, { lengthM: L, seed: 2 }),
      end: Vec = [0, 0, 4.6 * L];
    shen.solids = solids;
    shen.travel([{ at: end }]);
    let touched = 0,
      time = 0;
    for (; time < 150 && shen.traveled < 1; time++) {
      shen.advance(shen.scaledS);
      if (shen.touches.length) touched++;
    }
    assert.equal(shen.traveled, 1, `${name}: after ${time} scaled s he is at ${shen.place.map((x) => (x / L).toFixed(2))}`);
    assert.ok(touched < 8, `${name}: he touches it ${touched} times`);
  }
});

test('in a cage of many posts without a way out he comes to stand, and does not think forever', () => {
  const shen = new Shen({ ...creature, limbs: [] }, { lengthM: L, seed: 2 }),
    around = Array.from({ length: 60 }, (_, k) => (k * Math.PI) / 30);
  shen.wishes.pace = 0.7 * shen.fullPace;
  shen.solids = around.map((angle) => ({
    line: [-8, 8].map((y): Vec => [1.6 * L * Math.sin(angle), y * L, (0.3 + 1.6 * Math.cos(angle)) * L]),
    radius: 0.04 * L,
  }));
  const took = performance.now();
  for (let k = 0; k < 60; k++) shen.advance(shen.scaledS);
  const ms = (performance.now() - took) / (60 * 32);
  assert.ok(Math.hypot(shen.place[0], shen.place[2] - 0.3 * L) < 1.6 * L, 'he stays inside');
  // a step without anything around him takes 2
  assert.ok(ms < 20, `a step takes him ${ms} ms`);
});
