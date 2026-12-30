/**
 * Owns: places on the line through a thing: how far along it lies what is nearest to a place, where that is, which way the line
 *   runs there and how thick the thing is. A ball is a line of one place, without a way.
 * Does not own: what presses on what (world.ts), who holds it (grip.ts, reach.ts).
 */
import type { Vec } from './vec.ts';

/** A line is taken to run on evenly over so much of itself, lengths, or over half a thickness when that is more: so its corners are round. */
const EVEN = 0.01;

export class Line {
  readonly points: Float64Array;
  readonly radius: Float64Array;
  /** Per place how far along it lies, and the whole. */
  private readonly far: Float64Array;
  readonly long: number;

  /** `points`: three numbers a place; `radius`: half the thickness at each. */
  constructor(points: Float64Array, radius: Float64Array) {
    this.points = points;
    this.radius = radius;
    this.far = new Float64Array(radius.length);
    for (let k = 1; k < radius.length; k++) this.far[k] = this.far[k - 1]! + Math.hypot(...this.from(k - 1));
    this.long = this.far.at(-1)!;
  }

  /** How far along lies what is nearest to a place. */
  nearest([x, y, z]: Vec): number {
    let least = Infinity,
      best = 0;
    for (let k = 0; k + 1 < this.radius.length; k++) {
      const [ux, uy, uz] = this.from(k),
        dx = x - this.points[k * 3]!,
        dy = y - this.points[k * 3 + 1]!,
        dz = z - this.points[k * 3 + 2]!,
        square = ux * ux + uy * uy + uz * uz,
        t = square ? Math.min(1, Math.max(0, (dx * ux + dy * uy + dz * uz) / square)) : 0,
        off = Math.hypot(dx - t * ux, dy - t * uy, dz - t * uz);
      if (off < least) [least, best] = [off, this.far[k]! + t * Math.sqrt(square)];
    }
    return best;
  }

  /** The place so far along, and half the thickness there; before and behind the line its ends. */
  at(s: number): { readonly place: Vec; readonly radius: number } {
    const k = this.pieceAt(s),
      { points, radius, far } = this;
    if (radius.length === 1) return { place: [points[0]!, points[1]!, points[2]!], radius: radius[0]! };
    const t = Math.min(1, Math.max(0, (s - far[k]!) / (far[k + 1]! - far[k]! || 1))),
      [ux, uy, uz] = this.from(k);
    return {
      place: [points[k * 3]! + t * ux, points[k * 3 + 1]! + t * uy, points[k * 3 + 2]! + t * uz],
      radius: radius[k]! + t * (radius[k + 1]! - radius[k]!),
    };
  }

  /** Which way the line runs there, 1 long; undefined for a ball. */
  way(s: number): Vec | undefined {
    if (!this.long) return undefined;
    const wide = Math.max(EVEN, this.at(s).radius),
      a = this.at(Math.max(0, s - wide)).place,
      b = this.at(Math.min(this.long, s + wide)).place,
      size = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    return [(b[0] - a[0]) / size, (b[1] - a[1]) / size, (b[2] - a[2]) / size];
  }

  private pieceAt(s: number): number {
    let k = 0;
    while (k + 2 < this.radius.length && this.far[k + 1]! < s) k++;
    return k;
  }
  private from(k: number): Vec {
    const { points } = this,
      p = k * 3;
    return [points[p + 3]! - points[p]!, points[p + 4]! - points[p + 1]!, points[p + 5]! - points[p + 2]!];
  }
}
