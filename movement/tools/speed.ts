/** Owns: what one step costs on one core, part by part. Run: node tools/speed.ts */
import { Coat } from '../src/coat.ts';
import { readCreature } from '../src/read-creature.ts';
import { Pilot } from '../src/pilot.ts';
import type { Pose } from '../src/pose.ts';
import { strideOf } from '../src/stride.ts';
import { Swimmer } from '../src/swimmer.ts';
import { STILL } from '../src/water.ts';
const creature = readCreature(),
  shen = new Swimmer(creature),
  coat = new Coat(creature),
  pilot = new Pilot(creature),
  h = 1 / 32,
  stride = strideOf(h, h);
const time = (what: string, times: number, run: () => void): void => {
  for (let k = 0; k < Math.min(times, 40); k++) run();
  const from = performance.now();
  for (let k = 0; k < times; k++) run();
  console.log(`${((performance.now() - from) / times).toFixed(3).padStart(8)} ms  ${what}`);
};
const step = (): void => {
  shen.step(h, pilot.steer(h, { pace: 0.06, turn: 0, climb: 0 }, shen.animal.pose, shen.animal.speed, shen.pace), STILL);
};
for (let k = 0; k < 320; k++) step();
time('a step of the whole animal', 200, step);
const { touch } = shen,
  animal = shen.animal as unknown as {
    parts: { layTried(pose: Pose): void; sum(...a: unknown[]): number }[];
    pose: Pose;
    onShared: unknown;
    factor(): void;
    turns: number;
  },
  { fin } = shen,
  limbs = shen.limbs.map((l) => Float64Array.from(l.u));
for (const part of animal.parts) part.layTried(animal.pose);
const looks = touch as unknown as { watchLimbs(): void; watchFins(): void };
time('looking up what limbs can touch', 60, () => {
  looks.watchLimbs();
});
time('looking up what the fin can touch', 60, () => {
  looks.watchFins();
});
time('beginning a search', 200, () => {
  touch.begin(animal.pose);
});
time('energy of touch', 400, () => {
  touch.sum(animal.pose, animal.onShared as never);
});
time('one try: laying and summing the fin', 200, () => {
  fin.layTried();
  fin.sum(stride, shen.animal.pose, animal.onShared as never, false);
});
time('one try: laying and summing limbs', 200, () => {
  for (const limb of shen.limbs) {
    limb.layTried(animal.pose);
    limb.sum(stride, shen.animal.pose, animal.onShared as never, false);
  }
});
time('one try: trunk', 400, () => {
  shen.trunk.sum(stride, shen.animal.pose, animal.onShared as never, false);
});
time('curvature: the fin', 100, () => {
  fin.sum(stride, shen.animal.pose, animal.onShared as never, true);
});
time('curvature: limbs', 100, () => {
  for (const limb of shen.limbs) limb.sum(stride, shen.animal.pose, animal.onShared as never, true);
});
time('laying the whole skin', 40, () => {
  coat.lay(fin.u, limbs, [0, 0.2, 0], [0, 0.2, 0, 0, 0.2, 0, 0.5]);
});
console.log('tries in the last step', shen.animal.turns, 'pairs', touch.watched);
