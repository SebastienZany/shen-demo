/**
 * Owns: a net of points in the space that the neck bends (a fin, whose front corner is sewn to the neck): where its points
 *   are when the head is turned, and that what presses them there goes back to the net and to the neck.
 * Does not own: how the net bends by itself (fin.ts), how the neck bends space (neck.ts), what presses (touch.ts).
 */
import { valueAt } from './field.ts';
import type { NeckModel } from './neck.ts';
import { slopeByTurn, turnBy } from './pose.ts';
import type { Touchable } from './skins.ts';

export class Carried implements Touchable {
  readonly points: Float64Array;
  readonly outer: Float64Array;
  readonly outerHeld: Float64Array;
  readonly pushedHeld: Float64Array;
  readonly thick: Float64Array | undefined;
  readonly squeezed: Float64Array | undefined;
  readonly squeezedHeld: Float64Array | undefined;
  /** The part itself, laid at rest. */
  readonly net: Touchable;
  private readonly at: Float64Array;
  /** How far every point goes with the head, 0 to 1, told where it lies at rest; and those that go along at all. */
  readonly shares: Float64Array;
  private readonly goes: readonly { readonly p: number; readonly share: number }[];

  constructor(net: Touchable, { at, share }: NeckModel) {
    const { points } = net;
    this.net = net;
    this.at = at;
    this.points = points.slice();
    this.outer = net.outer.slice();
    this.outerHeld = net.outerHeld;
    this.pushedHeld = net.pushedHeld;
    this.thick = net.thick;
    this.squeezed = net.squeezed;
    this.squeezedHeld = net.squeezedHeld;
    this.shares = Float64Array.from({ length: points.length / 3 }, (_, k) =>
      Math.max(0, valueAt(share, points[k * 3]!, points[k * 3 + 1]!, points[k * 3 + 2]!, NONE)),
    );
    this.goes = Array.from(this.shares, (share, k) => ({ p: k * 3, share })).filter((one) => one.share > 0);
  }

  /** Takes the points along with a head that is turned so. */
  lay(turn: Float64Array): void {
    const { points, net, at } = this;
    points.set(net.points);
    for (const { p, share } of this.goes) {
      turnBy(share * turn[0]!, share * turn[1]!, share * turn[2]!, R);
      const [x, y, z] = [points[p]! - at[0]!, points[p + 1]! - at[1]!, points[p + 2]! - at[2]!];
      for (let c = 0; c < 3; c++) points[p + c] = at[c]! + R[c * 3]! * x + R[c * 3 + 1]! * y + R[c * 3 + 2]! * z;
    }
  }

  /** Hands the slopes in `outer` on: to the net, told as it lies by itself, and to the three numbers of the neck. */
  handOn(turn: Float64Array, onNeck: Float64Array): void {
    const { outer, net, at } = this;
    net.outer.set(outer);
    for (const { p, share } of this.goes) {
      const [f0, f1, f2] = [outer[p]!, outer[p + 1]!, outer[p + 2]!];
      if (!f0 && !f1 && !f2) continue;
      for (let c = 0; c < 3; c++) ALONG[c] = share * turn[c]!;
      turnBy(ALONG[0]!, ALONG[1]!, ALONG[2]!, R);
      const [x, y, z] = [net.points[p]! - at[0]!, net.points[p + 1]! - at[1]!, net.points[p + 2]! - at[2]!],
        [a, b, c] = [R[0]! * f0 + R[3]! * f1 + R[6]! * f2, R[1]! * f0 + R[4]! * f1 + R[7]! * f2, R[2]! * f0 + R[5]! * f1 + R[8]! * f2];
      net.outer.set([a, b, c], p);
      slopeByTurn(ALONG, 0, y * c - z * b, z * a - x * c, x * b - y * a, BY_TURN);
      for (let k = 0; k < 3; k++) onNeck[k]! += share * BY_TURN[k]!;
    }
  }
}

const R = new Float64Array(9),
  ALONG = new Float64Array(3),
  BY_TURN = new Float64Array(3),
  NONE = new Float64Array(3);
