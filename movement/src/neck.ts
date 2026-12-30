/**
 * Owns: how the neck gives way when the head turns. The neck bends the space around him: every place goes about the neck as
 *   far as a smooth field says, all the way at the head and not at all at the mantle and the fins. The skin lies in that
 *   space, and what touches the skin feels it there. So nothing that did not cross before can cross when he turns his head,
 *   as long as the field is nowhere too steep (tested), and there is one bending for what is seen and what is felt.
 * Does not own: the field (../measure/measure-neck.ts), what turns the head (trunk.ts, gaze.ts), who keeps off the skin (touch.ts).
 */
import { valueAt, type Field } from './field.ts';
import { slopeByTurn, turnBy } from './pose.ts';

export interface NeckModel {
  /** Where the head turns, told in the axes of the trunk, lengths. */
  readonly at: Float64Array;
  /** How far every place goes with the head, 0 to 1, told as he was carved. */
  readonly share: Field;
  /** The points of the skin that go along, and how far. */
  readonly point: Uint32Array;
  readonly along: Float32Array;
  /** The farthest of them from the neck, lengths; soft limbs left out. */
  readonly long: number;
}

/** Bends the skin. `turn`: how the head is turned against the trunk, a rotation vector; `position`: in the axes of the trunk, with `lengthM` to a length. */
export function bendSkin({ at, point, along }: NeckModel, turn: ArrayLike<number>, lengthM: number, position: Float32Array): void {
  const [x0, y0, z0] = [at[0]! * lengthM, at[1]! * lengthM, at[2]! * lengthM];
  if (!turn[0] && !turn[1] && !turn[2]) return;
  const R = new Float64Array(9);
  let now = -1;
  for (let k = 0; k < point.length; k++) {
    const share = along[k]!,
      p = point[k]! * 3;
    if (share !== now) {
      turnBy(share * turn[0]!, share * turn[1]!, share * turn[2]!, R);
      now = share;
    }
    const x = position[p]! - x0,
      y = position[p + 1]! - y0,
      z = position[p + 2]! - z0;
    position[p] = x0 + R[0]! * x + R[1]! * y + R[2]! * z;
    position[p + 1] = y0 + R[3]! * x + R[4]! * y + R[5]! * z;
    position[p + 2] = z0 + R[6]! * x + R[7]! * y + R[8]! * z;
  }
}

interface NeckScratch {
  readonly R: Float64Array;
  readonly from: Float64Array;
  readonly steep: Float64Array;
  readonly across: Float64Array;
}

function makeScratch(): NeckScratch {
  return {
    R: new Float64Array(9),
    from: new Float64Array(3),
    steep: new Float64Array(3),
    across: new Float64Array(3),
  };
}

/**
 * Which place has gone to x, y, z: into `into`; tells how far it went along. It lies on the circle about the axis of the turn,
 * so one number is looked for, and it lies between 0 and 1: what goes nowhere is asked to go somewhere, what goes all the way
 * is asked for no more. Newton's step, and half of what is left when that would lead out of it.
 */
export function placeBefore(
  { at, share }: NeckModel,
  turn: ArrayLike<number>,
  x: number,
  y: number,
  z: number,
  into: Float64Array,
  scratch: NeckScratch = makeScratch(),
): number {
  const { R, from, steep } = scratch;
  let far = valueAt(share, x, y, z, steep),
    low = 0,
    high = 1;
  const a = x - at[0]!,
    b = y - at[1]!,
    c = z - at[2]!;
  for (let round = 0; round < ROUNDS; round++) {
    turnBy(-far * turn[0]!, -far * turn[1]!, -far * turn[2]!, R);
    for (let k = 0; k < 3; k++) from[k] = R[k * 3]! * a + R[k * 3 + 1]! * b + R[k * 3 + 2]! * c;
    const off = valueAt(share, at[0]! + from[0]!, at[1]! + from[1]!, at[2]! + from[2]!, steep) - far;
    if (Math.abs(off) < NEARLY) break;
    if (off > 0) low = far;
    else high = far;
    const next = far + off / openness(turn, scratch);
    far = next > low && next < high ? next : (low + high) / 2;
  }
  for (let k = 0; k < 3; k++) into[k] = at[k]! + from[k]!;
  return far;
}
const ROUNDS = 60,
  NEARLY = 1e-12;

/** How much room is left where the last place lay: what a small volume there has become through the bending. 0 would fold the space. */
function openness(turn: ArrayLike<number>, { from, steep, across }: NeckScratch): number {
  across[0] = turn[1]! * from[2]! - turn[2]! * from[1]!;
  across[1] = turn[2]! * from[0]! - turn[0]! * from[2]!;
  across[2] = turn[0]! * from[1]! - turn[1]! * from[0]!;
  return 1 + steep[0]! * across[0] + steep[1]! * across[1] + steep[2]! * across[2];
}

/** How far x, y, z is from the bent skin of `solid` (measured where that place lay before), the slope of that by the place into `slope`, by the three numbers of the turn into `byTurn`. */
export function distanceBent(
  model: NeckModel,
  solid: Field,
  turn: Float64Array,
  x: number,
  y: number,
  z: number,
  slope: Float64Array,
  byTurn: Float64Array,
): number {
  const scratch = makeScratch(),
    before = new Float64Array(3),
    out = new Float64Array(3),
    along = new Float64Array(3),
    far = placeBefore(model, turn, x, y, z, before, scratch),
    open = openness(turn, scratch),
    distance = valueAt(solid, before[0]!, before[1]!, before[2]!, out),
    { R, from, steep, across } = scratch;
  // the place before moves with x, with the turn, and with how far it went along, which hangs on the place before itself
  const back = (out[0]! * across[0]! + out[1]! * across[1]! + out[2]! * across[2]!) / open;
  for (let k = 0; k < 3; k++) {
    out[k]! -= back * steep[k]!;
    along[k] = far * turn[k]!;
  }
  turnBy(along[0]!, along[1]!, along[2]!, R);
  for (let k = 0; k < 3; k++) slope[k] = R[k * 3]! * out[0]! + R[k * 3 + 1]! * out[1]! + R[k * 3 + 2]! * out[2]!;
  slopeByTurn(
    along,
    0,
    far * (from[2]! * out[1]! - from[1]! * out[2]!),
    far * (from[0]! * out[2]! - from[2]! * out[0]!),
    far * (from[1]! * out[0]! - from[0]! * out[1]!),
    byTurn,
  );
  return distance;
}
