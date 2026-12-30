/**
 * Owns: the eyes as far as one sees them: two balls that turn in their sockets, and the slit in each that opens and closes.
 *   Each of them bends the space around it as the neck does (neck.ts): the ball goes all the way, what lies around it less
 *   and less out to the brow. So socket and lids follow like flesh and nothing crosses.
 * Does not own: where they look and how wide they stand open (gaze.ts), the measures (../measure/measure-eyes.ts).
 */
import { turnBy } from './pose.ts';

export interface EyeModel {
  /** Middle of the ball, lengths, the way it looks and the way its slit runs, unit vectors, all as he was carved. */
  readonly at: Float64Array;
  readonly looks: Float64Array;
  readonly slit: Float64Array;
  /** The points of the skin that go along with the ball, and how far, 0 to 1. */
  readonly point: Uint32Array;
  readonly along: Float32Array;
  /** How far each of them goes about the slit when it opens: 1 at one edge of the slit, -1 at the other. */
  readonly opens: Float32Array;
}

/** How far each edge of a slit goes aside when it is wide open and when it is shut, rad: farther, the skin in it would cross or has too few points. */
const WIDE = 0.14,
  SHUT = 0.17;

/** Turns the eyes. `stand`: a rotation vector for each eye, told in the axes of the head, then how wide they are open, -1 shut to 1 wide; `position`: the skin as he was carved, with `lengthM` to a length. */
export function turnEyes(eyes: readonly EyeModel[], stand: ArrayLike<number>, lengthM: number, position: Float32Array): void {
  const wide = stand[eyes.length * 3]!,
    open = wide * (wide > 0 ? WIDE : SHUT);
  eyes.forEach(({ at, slit, point, along, opens }, eye) => {
    const [x0, y0, z0] = [at[0]! * lengthM, at[1]! * lengthM, at[2]! * lengthM],
      [a, b, c] = [stand[eye * 3]!, stand[eye * 3 + 1]!, stand[eye * 3 + 2]!];
    for (let k = 0; k < point.length; k++) {
      const p = point[k]! * 3,
        edge = open * opens[k]!,
        share = along[k]!;
      let x = position[p]! - x0,
        y = position[p + 1]! - y0,
        z = position[p + 2]! - z0;
      if (edge) {
        turnBy(edge * slit[0]!, edge * slit[1]!, edge * slit[2]!, R);
        [x, y, z] = [R[0]! * x + R[1]! * y + R[2]! * z, R[3]! * x + R[4]! * y + R[5]! * z, R[6]! * x + R[7]! * y + R[8]! * z];
      }
      turnBy(share * a, share * b, share * c, R);
      position[p] = x0 + R[0]! * x + R[1]! * y + R[2]! * z;
      position[p + 1] = y0 + R[3]! * x + R[4]! * y + R[5]! * z;
      position[p + 2] = z0 + R[6]! * x + R[7]! * y + R[8]! * z;
    }
  });
}
const R = new Float64Array(9);
