/**
 * Owns: where the trunk stands and how it is turned, x = place + turn p (turn by rows), how the head stands against it, and
 *   small ways from there.
 * Does not own: what moves it.
 */
export interface Pose {
  readonly place: Float64Array;
  readonly turn: Float64Array;
  /** How his head is turned against the trunk, told in the axes of the trunk: as a rotation vector and as a matrix by rows. */
  readonly neck: Float64Array;
  readonly head: Float64Array;
}

export const restingPose = (): Pose => ({
  place: new Float64Array(3),
  turn: Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1),
  neck: new Float64Array(3),
  head: Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1),
});
export const copyPose = (from: Pose, into: Pose): void => {
  into.place.set(from.place);
  into.turn.set(from.turn);
  into.neck.set(from.neck);
  into.head.set(from.head);
};
/** Turns the head as the three numbers from `at` on say. */
export function turnHead(pose: Pose, numbers: ArrayLike<number>, at: number): void {
  for (let k = 0; k < 3; k++) pose.neck[k] = numbers[at + k]!;
  turnBy(pose.neck[0]!, pose.neck[1]!, pose.neck[2]!, pose.head);
}

/** C = A B for rotations; C may be neither A nor B. */
export function multiply(A: Float64Array, B: Float64Array, C: Float64Array): void {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3]! * B[j]! + A[i * 3 + 1]! * B[3 + j]! + A[i * 3 + 2]! * B[6 + j]!;
}

/**
 * Takes the rounding out of a turn: the true rotation nearest to R (one step of Newton's for the polar form). A turn that is
 * carried on by R = R R'^T R would otherwise double its rounding with every step.
 */
export function trueTurn(R: Float64Array): void {
  for (let i = 0; i < 9; i++) KEPT[i] = R[i]!;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let k = 0; k < 3; k++)
        sum += KEPT[i * 3 + k]! * ((k === j ? 3 : 0) - (KEPT[k]! * KEPT[j]! + KEPT[3 + k]! * KEPT[3 + j]! + KEPT[6 + k]! * KEPT[6 + j]!));
      R[i * 3 + j] = sum / 2;
    }
}
const KEPT = new Float64Array(9);

/** The rotation about the axis b by its length, rad (Rodrigues). */
export function turnBy(b0: number, b1: number, b2: number, Q: Float64Array): void {
  const square = b0 * b0 + b1 * b1 + b2 * b2,
    angle = Math.sqrt(square),
    s = angle < 1e-4 ? 1 - square / 6 : Math.sin(angle) / angle,
    c = angle < 1e-4 ? 0.5 - square / 24 : (1 - Math.cos(angle)) / square;
  Q[0] = 1 - c * (b1 * b1 + b2 * b2);
  Q[1] = c * b0 * b1 - s * b2;
  Q[2] = c * b0 * b2 + s * b1;
  Q[3] = c * b0 * b1 + s * b2;
  Q[4] = 1 - c * (b0 * b0 + b2 * b2);
  Q[5] = c * b1 * b2 - s * b0;
  Q[6] = c * b0 * b2 - s * b1;
  Q[7] = c * b1 * b2 + s * b0;
  Q[8] = 1 - c * (b0 * b0 + b1 * b1);
}

/** The rotation vector of a turn of less than half a circle: the other way round of turnBy. */
export function turnOf(R: Float64Array): readonly [number, number, number] {
  const x = (R[7]! - R[5]!) / 2,
    y = (R[2]! - R[6]!) / 2,
    z = (R[3]! - R[1]!) / 2,
    sine = Math.hypot(x, y, z),
    angle = Math.atan2(sine, (R[0]! + R[4]! + R[8]! - 1) / 2),
    k = sine < 1e-9 ? 1 : angle / sine;
  return [k * x, k * y, k * z];
}

/** Goes from `from` by way[0..2] along and way[3..5] about its own axes. */
export function movePose(from: Pose, way: ArrayLike<number>, at: number, into: Pose): void {
  const R = from.turn;
  for (let i = 0; i < 3; i++)
    into.place[i] = from.place[i]! + R[i * 3]! * way[at]! + R[i * 3 + 1]! * way[at + 1]! + R[i * 3 + 2]! * way[at + 2]!;
  turnBy(way[at + 3]!, way[at + 4]!, way[at + 5]!, SMALL);
  multiply(R, SMALL, into.turn);
  trueTurn(into.turn);
}

/** Force and moment told in the axes at the end of a way become the slope by the six numbers of the way itself. */
export function slopeByWay(way: ArrayLike<number>, at: number, onBody: Float64Array): void {
  const b0 = way[at + 3]!,
    b1 = way[at + 4]!,
    b2 = way[at + 5]!,
    square = b0 * b0 + b1 * b1 + b2 * b2,
    angle = Math.sqrt(square);
  turnBy(b0, b1, b2, SMALL);
  const f0 = onBody[0]!,
    f1 = onBody[1]!,
    f2 = onBody[2]!,
    m0 = onBody[3]!,
    m1 = onBody[4]!,
    m2 = onBody[5]!;
  for (let i = 0; i < 3; i++) onBody[i] = SMALL[i * 3]! * f0 + SMALL[i * 3 + 1]! * f1 + SMALL[i * 3 + 2]! * f2;
  // the transpose of the right Jacobian: m + c b x m + d b x (b x m)
  const c = angle < 1e-3 ? 0.5 - square / 24 : (1 - Math.cos(angle)) / square,
    d = angle < 1e-3 ? 1 / 6 - square / 120 : (angle - Math.sin(angle)) / (square * angle);
  const x0 = b1 * m2 - b2 * m1,
    x1 = b2 * m0 - b0 * m2,
    x2 = b0 * m1 - b1 * m0;
  onBody[3] = m0 + c * x0 + d * (b1 * x2 - b2 * x1);
  onBody[4] = m1 + c * x1 + d * (b2 * x0 - b0 * x2);
  onBody[5] = m2 + c * x2 + d * (b0 * x1 - b1 * x0);
}
/** The same turn as four numbers x y z w, w not negative: for files and pictures. */
export function fourOf(R: Float64Array): [number, number, number, number] {
  const w = Math.sqrt(Math.max(0, 1 + R[0]! + R[4]! + R[8]!)) / 2;
  if (w > 0.1) return [(R[7]! - R[5]!) / (4 * w), (R[2]! - R[6]!) / (4 * w), (R[3]! - R[1]!) / (4 * w), w];
  const k = R[0]! > R[4]! && R[0]! > R[8]! ? 0 : R[4]! > R[8]! ? 1 : 2,
    i = (k + 1) % 3,
    j = (k + 2) % 3,
    big = Math.sqrt(Math.max(0, 1 + R[k * 4]! - R[i * 4]! - R[j * 4]!)) / 2,
    q = [0, 0, 0, 0];
  q[k] = big;
  q[i] = (R[k * 3 + i]! + R[i * 3 + k]!) / (4 * big);
  q[j] = (R[k * 3 + j]! + R[j * 3 + k]!) / (4 * big);
  q[3] = (R[j * 3 + i]! - R[i * 3 + j]!) / (4 * big);
  const sign = q[3]! < 0 ? -1 : 1;
  return [q[0]! * sign, q[1]! * sign, q[2]! * sign, q[3]! * sign];
}
const SMALL = new Float64Array(9);

/**
 * How a turn t (a rotation vector at `o`) and what it does to things hang together: 1 / 2 and 1 / 6 for small turns, and what
 * they become for large ones. J, the right Jacobian of rotations, is 1 - k [t] + d [t][t].
 */
function shares(square: number): readonly [number, number] {
  const angle = Math.sqrt(square);
  if (angle < 1e-3) return [0.5 - square / 24, 1 / 6 - square / 120];
  return [(1 - Math.cos(angle)) / square, (angle - Math.sin(angle)) / (square * angle)];
}

/** A moment told in the axes after the turn t becomes the slope by the numbers of t (J transposed times m). */
export function slopeByTurn(t: Float64Array, o: number, m0: number, m1: number, m2: number, out: Float64Array): void {
  const a = t[o]!,
    b = t[o + 1]!,
    c = t[o + 2]!,
    [k, d] = shares(a * a + b * b + c * c);
  const x = b * m2 - c * m1,
    y = c * m0 - a * m2,
    z = a * m1 - b * m0;
  out[0] = m0 + k * x + d * (b * z - c * y);
  out[1] = m1 + k * y + d * (c * x - a * z);
  out[2] = m2 + k * z + d * (a * y - b * x);
}

/** The axis, told after the turn t, about which a change of its number m turns (column m of J). */
export function axisOf(t: Float64Array, o: number, m: number, out: Float64Array): void {
  const a = t[o]!,
    b = t[o + 1]!,
    c = t[o + 2]!,
    [k, d] = shares(a * a + b * b + c * c);
  const e0 = m === 0 ? 1 : 0,
    e1 = m === 1 ? 1 : 0,
    e2 = m === 2 ? 1 : 0,
    x = b * e2 - c * e1,
    y = c * e0 - a * e2,
    z = a * e1 - b * e0;
  out[0] = e0 - k * x + d * (b * z - c * y);
  out[1] = e1 - k * y + d * (c * x - a * z);
  out[2] = e2 - k * z + d * (a * y - b * x);
}
