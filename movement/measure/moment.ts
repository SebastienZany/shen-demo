/**
 * Owns: the moment in which Huang caught him, told by the numbers of his own movement: how every limb is bent there and how far
 *   each piece of it is drawn, how the rays of his fin stand and how far they reach out. With these numbers alone the relaxed
 *   body comes back to the sculpture; what is left between the two is told point by point, so that he can stand there exactly as
 *   he was carved, and swim on from it.
 * Does not own: the relaxed body (relax.ts), how he goes on (../src/shen.ts).
 */
import { factorBanded, solveFactored } from '../src/banded.ts';
import { Chain, WAYS, type LimbModel } from '../src/chain.ts';
import { Coat } from '../src/coat.ts';
import type { Creature, Moment } from '../src/creature.ts';
import { bentAt } from '../src/fin-form.ts';
import { FinSkin } from '../src/fin-skin.ts';
import { STEPS } from './caught.ts';
import { BODY_M } from './measure.ts';
import { formOf, LIMBS } from './measure-limb.ts';
import { restingPose } from '../src/pose.ts';
import { NEAR } from '../src/press.ts';
import type { Sculpture } from './sculpture.ts';
import { standLess } from '../src/skins.ts';
import { Swimmer } from '../src/swimmer.ts';

/** A creature that is measured but for its moment and its answers. */
export type Made = Omit<Creature, 'answers' | 'moment'>;

/** Rounds in which a limb is led along its line; over the first ones it is led there little by little, or it would get caught on the way. */
const LEADS = 40,
  LED_OVER = 25,
  /** How softly every number is held at nothing, in the order of ../src/chain.ts: two bends, rad a length, and the logarithm of a drawing. */
  HELD = [2e-6, 2e-6, 2e-4] as const,
  /** No number goes farther in one round. */
  FARTHEST = [12, 12, 0.4] as const;
/** The same for the fin: every third point of the blade from so far out on, m, tells how it stands. */
const FIN_ROUNDS = 14,
  BLADE_M = 20,
  EVERY = 3,
  FIN_HELD = 4e4,
  FIN_FARTHEST = 0.25,
  TRIED = 0.02;
/** What presses on something is moved away from it, a little farther than it takes, lengths, and at most so often. */
const BEYOND = 0.0002,
  AWAY_ROUNDS = 60;
/** A short limb is its own relaxed form and cannot be moved away: where something lies nearer to it in that moment than skins press, its own counts as standing off so much less on that side, lengths. Skins lie in each other from half of this on; by more than this it would show. */
const MOST_LESS = 2 * NEAR;

/** `sculpture`: where every point of the skin lies in his own file, m. */
export function momentOf(body: Sculpture, made: Made, sculpture: Float32Array): Moment {
  const lines = made.limbs.map(({ model }, k) => lineOf(body, model, k)),
    limbs = lines.map((line, k) => (line ? along(made.limbs[k]!.model, line) : new Float64Array(made.limbs[k]!.model.knots * WAYS))),
    fin = standing(made, body.sculpted);
  const carved = made.limbs.map(({ model }) => model.sides.slice());
  for (let round = 0, near = tooNear(made, fin, limbs); near.length; near = tooNear(made, fin, limbs)) {
    if (++round > AWAY_ROUNDS)
      throw new Error(
        `moment: ${near.map(({ limb, by }) => `${made.limbs[limb]!.model.name} by ${(by * BODY_M).toFixed(1)} m`).join(', ')} too near to something`,
      );
    for (const { limb, piece, by, out } of near) {
      const line = lines[limb],
        { model } = made.limbs[limb]!;
      if (line) {
        for (const point of [piece, piece + 1]) for (let c = 0; c < 3; c++) line[point * 3 + c]! += (by + BEYOND) * out[c]!;
        continue;
      }
      const chain = new Chain(model);
      chain.lay(limbs[limb]!);
      standLess(model.sides, chain.axes, piece, [-out[0], -out[1], -out[2]], by + BEYOND);
      const less = model.sides.reduce((most, x, k) => Math.max(most, carved[limb]![k]! - x), 0);
      if (less > MOST_LESS) throw new Error(`moment: ${model.name} lies ${((less - NEAR) * BODY_M).toFixed(1)} m deep in something`);
    }
    for (const which of new Set(near.map(({ limb }) => limb))) {
      const line = lines[which];
      if (line) limbs[which] = along(made.limbs[which]!.model, line, limbs[which]);
    }
  }
  const eyes = new Float64Array(7),
    stands = new Coat(made).lay(fin, limbs, [0, 0, 0], eyes);
  return { fin, limbs, left: stands.map((x, k) => sculpture[k]! - x) };
}

/** Where the points of a chain lie in the sculpture, lengths: as much flesh behind each as in the relaxed limb. undefined: it is its own relaxed form. */
function lineOf(body: Sculpture, { pieces, length }: LimbModel, which: number): Float64Array | undefined {
  const plan = LIMBS[which]!;
  if (plan.keeps) return undefined;
  const { limb, lies } = formOf(body, plan),
    whole = length.reduce((a, b) => a + b, 0),
    out = new Float64Array((pieces + 1) * 3);
  let run = 0,
    k = 0;
  for (let j = 0; j <= pieces; j++) {
    const x = Math.min(run / whole, 1);
    while (k < STEPS - 1 && lies.x[k + 1]! < x) k++;
    const f = Math.min(1, Math.max(0, (x - lies.x[k]!) / (lies.x[k + 1]! - lies.x[k]! || 1)));
    for (let c = 0; c < 3; c++) out[j * 3 + c] = (limb.nodes[k]![c]! + f * (limb.nodes[k + 1]![c]! - limb.nodes[k]![c]!)) / BODY_M;
    run += length[j] ?? 0;
  }
  return out;
}

/** The numbers with which a limb lies nearest to a line (three numbers a point of its chain, lengths), from `from` on. */
function along(model: LimbModel, line: Float64Array, from?: Float64Array): Float64Array {
  const rows = model.knots * WAYS,
    points = model.pieces + 1,
    chain = new Chain(model),
    u = from ? from.slice() : new Float64Array(rows),
    goes = new Float64Array(rows * points * 3);
  chain.lay(u);
  const start = chain.points.slice();
  for (let round = 1; round <= LEADS; round++) {
    const share = Math.min(1, round / LED_OVER);
    goes.fill(0);
    chain.ways(goes);
    const off = Float64Array.from(chain.points, (x, k) => (k < 3 ? 0 : start[k]! + share * (line[k]! - start[k]!) - x));
    nearer(u, (row) => goes.subarray(row * points * 3, (row + 1) * points * 3), off, HELD, FARTHEST);
    chain.lay(u);
  }
  return u;
}

/** The numbers with which his fin stands as near as it can to where its skin lies in the sculpture. */
function standing({ position, fin: { coat, model } }: Made, sculpted: Float32Array): Float64Array {
  const { grid, skin, planes, rays } = coat,
    sheet = new FinSkin(coat, planes),
    rows = model.knots * WAYS,
    u = new Float64Array(rows),
    now = position.slice(),
    own = [...skin.point.keys()].filter((k) => skin.r[k]! > BLADE_M && k % EVERY === 0).map((k) => skin.point[k]!);
  const lay = (numbers: Float64Array): Float64Array => {
    for (const p of skin.point) for (let c = 0; c < 3; c++) now[p * 3 + c] = position[p * 3 + c]!;
    sheet.lay(
      grid.lean.map((_, i) => bentAt(rays, numbers, i)),
      now,
    );
    return Float64Array.from({ length: own.length * 3 }, (_, k) => now[own[Math.floor(k / 3)]! * 3 + (k % 3)]!);
  };
  for (let round = 0; round < FIN_ROUNDS; round++) {
    const here = lay(u),
      goes = Array.from({ length: rows }, (_, row) => {
        const tried = u.slice();
        tried[row]! += TRIED;
        return lay(tried).map((x, k) => (x - here[k]!) / TRIED);
      }),
      off = here.map((x, k) => sculpted[own[Math.floor(k / 3)]! * 3 + (k % 3)]! - x);
    nearer(u, (row) => goes[row]!, off, [FIN_HELD, FIN_HELD, FIN_HELD], [FIN_FARTHEST, FIN_FARTHEST, FIN_FARTHEST]);
  }
  return u;
}

/** One round of least squares: moves the numbers `u` so that what is `off` becomes less. `goes`: how a number moves everything; `held`, `farthest`: by the kind of the number. */
function nearer(
  u: Float64Array,
  goes: (row: number) => Float64Array,
  off: Float64Array,
  held: readonly number[],
  farthest: readonly number[],
): void {
  const rows = u.length,
    A = new Float64Array(rows * rows),
    step = new Float64Array(rows);
  for (let r = 0; r < rows; r++) {
    const own = goes(r),
      soft = held[r % WAYS]!;
    for (let k = 0; k < off.length; k++) step[r]! += own[k]! * off[k]!;
    step[r]! -= soft * u[r]!;
    for (let q = 0; q <= r; q++) {
      const other = goes(q);
      let sum = q === r ? soft : 0;
      for (let k = 0; k < off.length; k++) sum += own[k]! * other[k]!;
      A[r * rows + q] = sum;
    }
  }
  factorBanded(A, rows, rows);
  solveFactored(A, step, rows, rows);
  const most = step.reduce((sum, x, r) => Math.max(sum, Math.abs(x) / farthest[r % WAYS]!), 1);
  for (let r = 0; r < rows; r++) u[r]! += step[r]! / most;
}

/** What of his limbs presses on something when he stands so. */
function tooNear(made: Made, fin: Float64Array, limbs: readonly Float64Array[]): ReturnType<Swimmer['touch']['tooNear']> {
  const him = new Swimmer(made),
    pose = restingPose();
  him.stand(fin, limbs);
  return him.touch.tooNear(pose);
}
