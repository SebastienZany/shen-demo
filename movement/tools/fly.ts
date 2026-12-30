/**
 * Owns: trial flights of the whole Shen: what is wished, what is printed and kept.
 * Run: node tools/fly.ts OUT [key=value ...]
 *   writes OUT.json and OUT.f32, a row a step: place (3, lengths), turn (4: x y z w), neck (3), eyes (3, 3 and how wide open), breath, then the splines of the fin and of all limbs
 */
import { writeFileSync } from 'node:fs';
import { bentAt } from '../src/fin-form.ts';
import { FLESH, WATER } from '../src/flesh.ts';
import { BODY_M, EDGE_SURPLUS, KNOTS } from '../measure/measure.ts';
import { measureCreature } from '../measure/measure-creature.ts';
import { readCreature } from '../src/read-creature.ts';
import { Nerve, RIPPLE } from '../src/nerve.ts';
import { Pilot, type Wishes } from '../src/pilot.ts';
import { fourOf } from '../src/pose.ts';
import { Swimmer } from '../src/swimmer.ts';

const wish: Record<string, number> = {
  steps: 32,
  beats: 28,
  waves: RIPPLE.waves,
  swing: RIPPLE.swing * 57.2958,
  rim: RIPPLE.rim * 57.2958,
  trails: RIPPLE.trails,
  carried: RIPPLE.carried * 57.2958,
  reaches: RIPPLE.reaches,
  levelled: RIPPLE.levelled,
  held: 60,
  across: 3,
  along: 0.5,
  firm: 6,
  lag: 0.02,
  drag: 3.2,
  story: 0,
  from: 12,
  knots: KNOTS,
  touch: 0.05,
  beatsDiffer: RIPPLE.beatsDiffer,
  crestsDiffer: RIPPLE.crestsDiffer,
  born: RIPPLE.bornWithin,
  tail: RIPPLE.atTail,
  surplus: EDGE_SURPLUS,
  seed: 1,
  pace: 0.065,
  steer: 0,
  climb: 0,
};
for (const word of process.argv.slice(3)) {
  const [key, value] = word.split('=');
  if (!(key! in wish)) throw new Error(`no wish "${key}"`);
  wish[key!] = Number(value);
}
const nerve = (): Nerve =>
  new Nerve(
    {
      waves: wish.waves!,
      swing: wish.swing! / 57.2958,
      rim: wish.rim! / 57.2958,
      trails: wish.trails!,
      carried: wish.carried! / 57.2958,
      reaches: wish.reaches!,
      levelled: wish.levelled!,
      bornWithin: wish.born!,
      atTail: wish.tail!,
      beatsDiffer: wish.beatsDiffer!,
      crestsDiffer: wish.crestsDiffer!,
    },
    wish.seed!,
  );
const creature = wish.knots === KNOTS && wish.surplus === EDGE_SURPLUS ? readCreature() : measureCreature(wish.knots!, wish.surplus!);
const shen = new Swimmer(creature, {
  nerves: [nerve(), nerve()],
  flesh: {
    ...FLESH,
    acrossModulus: wish.across!,
    alongModulus: wish.along!,
    heldModulus: wish.held!,
    firmness: wish.firm!,
    lagScaledS: wish.lag!,
    touch: wish.touch!,
  },
  water: { ...WATER, dragAcross: wish.drag! },
});
const { animal, fin, trunk, limbs, touch } = shen,
  h = 1 / wish.steps!,
  still = (_x: number, _y: number, _z: number, _t: number, f: Float64Array): void => {
    f.fill(0);
  };
const pilot = new Pilot(creature, wish.seed!);
/** What he is to do. First story: go, stop and hang, back, go on, turn. Second: hang, set off, turn to his left, stop. */
const wished = (t: number): Wishes =>
  wish.story === 2
    ? { pace: t < 4 ? 0 : t < 14 ? 0.065 : 0, turn: t > 8 && t < 15 ? 0.7 : 0, climb: 0 }
    : wish.story
      ? { pace: t < 9 ? 0.065 : t < 17 ? 0 : t < 23 ? -0.035 : 0.065, turn: t > 26 && t < 32 ? 0.6 : 0, climb: 0 }
      : { pace: wish.pace!, turn: wish.steer!, climb: wish.climb! };
let cost = 0,
  turns = 0,
  most = 0,
  strain = 0,
  near = Infinity,
  watched = 0,
  reach = 0;
const kept: number[] = [],
  paces: number[] = [],
  ways: number[][] = [],
  steps = wish.beats! * wish.steps!,
  parts = [trunk, fin, ...limbs],
  begun = parts.map((part) => ({ ...part.book })),
  swing = Array.from({ length: fin.model.stations }, () => [9, -9, 9, -9] as [number, number, number, number]);
for (let step = 0; step < steps; step++) {
  const t = (step + 1) * h,
    clock = performance.now();
  shen.step(h, pilot.steer(h, wished(t), animal.pose, animal.speed, shen.pace), still);
  cost += performance.now() - clock;
  turns += animal.turns;
  most = Math.max(most, animal.turns);
  strain = Math.max(strain, fin.largestStrain);
  paces.push(shen.pace);
  if (t === wish.from) parts.forEach((part, k) => Object.assign(begun[k]!, part.book));
  const R = animal.pose.turn;
  kept.push(...animal.pose.place, ...fourOf(R), ...animal.pose.neck, ...pilot.gaze.eyes.subarray(0, 7), shen.breath.now);
  ways.push(
    [...animal.pose.place]
      .map((x) => x * BODY_M)
      .concat([Math.atan2(R[2]!, R[8]!), Math.asin(-R[5]!), Math.atan2(R[3]!, R[4]!)].map((x) => x * 57.3)),
  );
  near = Math.min(near, touch.nearest);
  watched += touch.watched;
  for (const limb of limbs) for (const x of limb.points) reach = Math.max(reach, Math.abs(x));
  kept.push(...fin.u);
  if (t > wish.from!)
    swing.forEach((s, q) => {
      const [turned, curled] = bentAt(fin.model, fin.u, q);
      s[0] = Math.min(s[0], turned);
      s[1] = Math.max(s[1], turned);
      s[2] = Math.min(s[2], curled);
      s[3] = Math.max(s[3], curled);
    });
  for (const limb of limbs) kept.push(...limb.u);
}
writeFileSync(`${process.argv[2]}.f32`, new Uint8Array(Float32Array.from(kept).buffer));
writeFileSync(
  `${process.argv[2]}.json`,
  JSON.stringify({
    steps: wish.steps,
    knots: wish.knots,
    pose: 18,
    limbs: limbs.map((limb) => limb.u.length),
    wish,
    pace: paces,
  }),
);
const from = Math.round(wish.from! / h),
  steady = paces.slice(steps >> 1).reduce((x, y) => x + y, 0) / (steps - (steps >> 1)),
  deg = (x: number): string => (x * 57.3).toFixed(0);
let used = 0,
  muscles = 0;
parts.forEach((part, k) => {
  const { book } = part,
    old = begun[k]!;
  used += book.heatInFlesh - old.heatInFlesh + book.heatInWater - old.heatInWater + book.stored - old.stored;
  muscles += book.muscles - old.muscles;
});
console.log(
  `from the left neck round the tail to the right one: turn ${swing
    .filter((_, q) => q % 6 === 2)
    .map((s) => `${deg(s[0])}..${deg(s[1])}`)
    .join(' ')}; curl ${swing
    .filter((_, q) => q % 12 === 2)
    .map((s) => `${deg(s[2])}..${deg(s[3])}`)
    .join(' ')}`,
);
/** Swing of one number of the way about its own mean over a beat, from the wished beat on, and what it drifts in a beat. */
const about = (c: number): string => {
  const line = ways.map((w) => w[c]!),
    n = wish.steps!,
    off: number[] = [];
  for (let k = from; k < steps - n / 2; k++) {
    let sum = 0;
    for (let j = -n / 2; j < n / 2; j++) sum += line[k + j]!;
    off.push(line[k]! - sum / n);
  }
  return `±${(Math.sqrt(off.reduce((a, b) => a + b * b, 0) / off.length) * Math.SQRT2).toFixed(2)}, ${((line.at(-1)! - line[from]!) / (wish.beats! - wish.from!)).toFixed(2)} a beat`;
};
console.log(`body: aside ${about(0)}; up ${about(1)} m; yaw ${about(3)}; pitch ${about(4)}; roll ${about(5)} deg`);
console.log(
  `pace ${steady.toFixed(3)} = ${(steady * 126.8).toFixed(1)} m/s; book ${((used / muscles) * 100).toFixed(1)} %; largest strain ${(strain * 100).toFixed(0)} %; ${(turns / steps).toFixed(1)} tries (most ${most}), ${(cost / steps).toFixed(2)} ms a step; skins came as near as ${(near * BODY_M).toFixed(2)} m, ${(watched / steps).toFixed(0)} pairs watched, farthest limb ${(reach * BODY_M).toFixed(0)} m`,
);
