/**
 * Owns: how the finished Shen answers to his fins, measured by flying him: what his pilot has to know of him. So nobody has
 *   to guess a number of the steering, and whoever changes his ripple or his flesh measures it anew.
 * Does not own: what is done with it (../src/pilot.ts).
 */
import type { Made } from './moment.ts';
import { Swimmer, type Orders, type Wishes } from '../src/swimmer.ts';
import type { TrunkModel } from '../src/trunk.ts';
import { STILL } from '../src/water.ts';
import type { Answers } from '../src/creature.ts';

/** So much more gas than weight lifts him when it is measured how hard the water holds him. */
const LIFT = 0.01;
/** He flies so many beats, and the last ones count; steps a beat. */
const BEATS = 32,
  COUNT = 8,
  STEPS = 32;

/** Mean pace, climb and turning rate in the last beats, and the heading after every step. */
function fly(
  creature: Made,
  wishes: Wishes,
  drives: Orders['drives'],
  gas = 0,
): { readonly pace: number; readonly climb: number; readonly turning: number; readonly heading: readonly number[] } {
  const shen = new Swimmer(creature, wishes),
    all: number[] = [];
  let pace = 0,
    climb = 0,
    turned = 0,
    was = 0;
  for (let step = 0; step < BEATS * STEPS; step++) {
    shen.step(1 / STEPS, { drives, gas, trim: [0, 0] }, STILL);
    const turn = shen.animal.pose.turn,
      heading = Math.atan2(turn[2]!, turn[8]!),
      raw = heading - was,
      way = raw - 2 * Math.PI * Math.round(raw / 2 / Math.PI);
    was = heading;
    all.push((all.at(-1) ?? 0) + way);
    if (step >= (BEATS - COUNT) * STEPS) {
      pace += shen.pace / COUNT / STEPS;
      climb += shen.animal.speed[1]! / COUNT / STEPS;
      turned += way / COUNT;
    }
  }
  return { pace, climb, turning: turned, heading: all };
}

/** From the trunk's weights and the water its faces take along: how slowly he swings about his length and across it, how heavy he is upward. */
function swings({ weights, faces, righting }: TrunkModel): Pick<Answers, 'leanSwings' | 'noseSwings' | 'heavierRising'> {
  let mass = 0,
    up = 0,
    lean = 0,
    nose = 0;
  const center = [0, 0, 0];
  for (let p = 0; p < weights.length; p += 4) {
    mass += weights[p + 3]!;
    for (let c = 0; c < 3; c++) center[c]! += weights[p + 3]! * weights[p + c]!;
  }
  const add = (m: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): void => {
    up += m * ny * ny;
    lean += m * (x * ny - y * nx) ** 2;
    nose += m * (y * nz - z * ny) ** 2;
  };
  const from = (list: Float64Array, p: number): [number, number, number] =>
    [0, 1, 2].map((c) => list[p + c]! - center[c]! / mass) as [number, number, number];
  for (let p = 0; p < weights.length; p += 4) {
    add(weights[p + 3]!, ...from(weights, p), 1, 0, 0);
    add(weights[p + 3]!, ...from(weights, p), 0, 1, 0);
    add(weights[p + 3]!, ...from(weights, p), 0, 0, 1);
  }
  for (let f = 0; f < faces.length; f += 8) add(faces[f + 7]!, ...from(faces, f), faces[f + 3]!, faces[f + 4]!, faces[f + 5]!);
  return { leanSwings: Math.sqrt(lean / righting), noseSwings: Math.sqrt(nose / righting), heavierRising: up / mass };
}

export function measureAnswers(creature: Made, wishes: Wishes = {}): Answers {
  const ahead = fly(creature, wishes, [1, 1]),
    left = fly(creature, wishes, [-1, 1]),
    right = fly(creature, wishes, [1, -1]),
    lifted = fly(creature, wishes, [0, 0], LIFT),
    fullTurn = (left.turning - right.turning) / 2;
  // who comes up to his speed like 1 - exp(-t / T) stays behind one who had it from the start by T times that speed
  const turnTakes = BEATS - (left.heading.at(-1)! - right.heading.at(-1)!) / 2 / fullTurn;
  return {
    fullPace: ahead.pace,
    fullTurn,
    turnTakes,
    heldRising: LIFT / lifted.climb ** 2,
    ...swings(creature.trunk),
  };
}

if (import.meta.main) {
  const { readCreature } = await import('../src/read-creature.ts');
  console.log(measureAnswers(readCreature()));
}
