/**
 * Owns: what every part of the animal (trunk, fins, limbs) promises to the balance of the whole, and the few turns from the
 *   axes of the body into the world that all of them need.
 * Does not own: the parts themselves, the search for the balance (animal.ts).
 * Units: lengths of the body, scaled seconds (sqrt(length / g)), per density of the water.
 */
import type { Remembers } from './memory.ts';
import type { Pose } from './pose.ts';
import type { Stride } from './stride.ts';
import type { Around } from './water.ts';

/** Sums since the beginning: muscles + wind = heatInFlesh + heatInWater + change of stored. */
export interface Book {
  muscles: number;
  heatInFlesh: number;
  heatInWater: number;
  wind: number;
  stored: number;
}
export const emptyBook = (): Book => ({ muscles: 0, heatInFlesh: 0, heatInWater: 0, wind: 0, stored: 0 });

/**
 * The numbers that all parts share: the way of the trunk (3), its turn (3) and the turn of the head against it (3). Every
 * part is bent by its own numbers and carried by these.
 */
export const SHARED = 9;
/** What a part of the animal gives to one step (animal.ts). All lists are its own. */
export interface Part extends Remembers {
  /** Its own numbers now, one step ago, and those just tried. */
  readonly u: Float64Array;
  readonly uBefore: Float64Array;
  readonly tried: Float64Array;
  /** Slope by its own numbers; curvature, the lower half within `band` rows; how its numbers and the shared ones bend each other. */
  readonly slope: Float64Array;
  readonly stiff: Float64Array;
  readonly mixed: Float64Array;
  readonly band: number;
  /** So far each of its numbers goes at most in one try of the search: told by what it moves, about as far as flesh answers evenly. */
  readonly strides: Float64Array;
  readonly book: Book;
  prepare(stride: Stride, pose: Pose, around: Around): void;
  /** Lays itself as `tried` says, on a body that stands like `pose`. */
  layTried(pose: Pose): void;
  /** Its share of the function as it is laid, at `pose`. With `by`: its slopes too, and what it does to the shared numbers; with `bent` the curvatures. */
  sum(stride: Stride, pose: Pose, by?: OnShared, bent?: boolean): number;
  /** What it had to tell before the balance is told anew from where that has led; whether it makes a difference, so that the balance has to be found again. */
  tellAgain?(stride: Stride, pose: Pose): boolean;
  close(stride: Stride, pose: Pose, around: Around): void;
}
/** What the parts do to the shared numbers, told in the axes of the trunk. */
export interface OnShared {
  /** Force, moment about the origin of the trunk, moment about the neck of all that hangs on the head. */
  readonly slope: Float64Array;
  /** Slope by the three numbers of the neck themselves (its muscles). */
  readonly neck: Float64Array;
  /** Curvature (9 x 9), the lower half. */
  readonly stiff: Float64Array;
}

/** A force f at a place p. `arm`: the way from the neck to it, for what hangs on the head. */
export function push(
  { slope }: OnShared,
  x: number,
  y: number,
  z: number,
  f0: number,
  f1: number,
  f2: number,
  arm?: readonly [number, number, number],
): void {
  slope[0]! += f0;
  slope[1]! += f1;
  slope[2]! += f2;
  slope[3]! += y * f2 - z * f1;
  slope[4]! += z * f0 - x * f2;
  slope[5]! += x * f1 - y * f0;
  if (arm) turnNeck(slope, arm, f0, f1, f2);
}

/** What a force does to the head alone, at the end of an arm from the neck. */
export function turnNeck(slope: Float64Array, [a, b, c]: readonly [number, number, number], f0: number, f1: number, f2: number): void {
  slope[6]! += b * f2 - c * f1;
  slope[7]! += c * f0 - a * f2;
  slope[8]! += a * f1 - b * f0;
}

/** A couple; `onHead`: on something that hangs on the head. */
export function couple({ slope }: OnShared, m0: number, m1: number, m2: number, onHead: boolean): void {
  slope[3]! += m0;
  slope[4]! += m1;
  slope[5]! += m2;
  if (!onHead) return;
  slope[6]! += m0;
  slope[7]! += m1;
  slope[8]! += m2;
}

/** Curvature by the shared numbers of a place p that is held by `held` in every direction and by `across` along n. */
export function hold(
  { stiff }: OnShared,
  held: number,
  across: number,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  arm?: readonly [number, number, number],
): void {
  // which way every shared number moves the place: along the axes, turning about the origin, turning about the neck
  GOES.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -z, y, z, 0, -x, -y, x, 0]);
  if (arm) GOES.set([0, -arm[2], arm[1], arm[2], 0, -arm[0], -arm[1], arm[0], 0], 18);
  const count = arm ? SHARED : 6;
  for (let i = 0; i < count; i++) {
    const a = GOES[i * 3]!,
      b = GOES[i * 3 + 1]!,
      c = GOES[i * 3 + 2]!,
      n = across * (a * nx + b * ny + c * nz);
    for (let j = 0; j <= i; j++) {
      const d = GOES[j * 3]!,
        e = GOES[j * 3 + 1]!,
        f = GOES[j * 3 + 2]!;
      stiff[i * SHARED + j]! += held * (a * d + b * e + c * f) + n * (d * nx + e * ny + f * nz);
    }
  }
}
/** The same for a place that is held by a whole tensor T (xx xy yy xz yz zz). */
export function holdBy(
  { stiff }: OnShared,
  T: ArrayLike<number>,
  t: number,
  x: number,
  y: number,
  z: number,
  arm?: readonly [number, number, number],
): void {
  GOES.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -z, y, z, 0, -x, -y, x, 0]);
  if (arm) GOES.set([0, -arm[2], arm[1], arm[2], 0, -arm[0], -arm[1], arm[0], 0], 18);
  const count = arm ? SHARED : 6;
  for (let i = 0; i < count; i++) {
    const a = GOES[i * 3]!,
      b = GOES[i * 3 + 1]!,
      c = GOES[i * 3 + 2]!,
      u = T[t]! * a + T[t + 1]! * b + T[t + 3]! * c,
      v = T[t + 1]! * a + T[t + 2]! * b + T[t + 4]! * c,
      w = T[t + 3]! * a + T[t + 4]! * b + T[t + 5]! * c;
    for (let j = 0; j <= i; j++) stiff[i * SHARED + j]! += u * GOES[j * 3]! + v * GOES[j * 3 + 1]! + w * GOES[j * 3 + 2]!;
  }
}
const GOES = new Float64Array(SHARED * 3);

/** Lays a place of the body into the world. */
export function toWorld({ place, turn }: Pose, from: Float64Array, f: number, into: Float64Array, i: number): void {
  const x = from[f]!,
    y = from[f + 1]!,
    z = from[f + 2]!;
  for (let k = 0; k < 3; k++) into[i + k] = place[k]! + turn[k * 3]! * x + turn[k * 3 + 1]! * y + turn[k * 3 + 2]! * z;
}
/** Turns a direction of the body into the world. */
export function turned({ turn }: Pose, from: Float64Array, f: number, into: Float64Array, i: number): void {
  const x = from[f]!,
    y = from[f + 1]!,
    z = from[f + 2]!;
  for (let k = 0; k < 3; k++) into[i + k] = turn[k * 3]! * x + turn[k * 3 + 1]! * y + turn[k * 3 + 2]! * z;
}
