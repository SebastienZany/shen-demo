/**
 * Owns: the way out of his trunk for what runs through it: something that was put there, or was too fast for him. Single places
 *   of the trunk would push such a line to all sides at once. So the trunk as a whole is pushed off it, straight across it, on
 *   the side on which he is out the soonest, with a small steady force and against a loss: he drifts off it, no faster than
 *   the two let him, however long that takes.
 * Does not own: what stands where, and what presses from outside (world.ts).
 * Units as in part.ts; told in the axes of the trunk unless it says world.
 */
import { hold, push, type OnShared } from './part.ts';
import type { Pose } from './pose.ts';

/** With this share of his weight he is pushed off; and at this pace flesh holds him with as much, lengths a scaled second. */
export const PUSHES = 0.15;
const DRIFTS = 0.05;
/** Directions across a line that are tried; and in space, for a ball. */
const AROUND = 16,
  ALL_ROUND = 40;
/** He keeps to the side that he goes to unless another one is so many times as near. */
const KEEPS_TO = 1.6;
/** A line runs through him when it comes nearer to the middle of one of his balls than this share of its radius. */
const THROUGH = 0.85;

/** A stretch of a line: its two ends (six numbers), which part of it counts, as shares, and half its thickness. */
export interface Stretch {
  readonly which: number;
  readonly ends: Float64Array;
  readonly from: number;
  readonly to: number;
  readonly radius: number;
}
interface Way {
  /** The direction in which he goes, in the world; and the place of his trunk that is pushed. */
  readonly out: readonly [number, number, number];
  readonly at: readonly [number, number, number];
}

export class Ways {
  /** Numbers that one way takes in a row of numbers: which thing, and its direction. */
  static readonly NUMBERS = 4;
  private readonly radius: Float64Array;
  private readonly force: number;
  private readonly ways = new Map<number, Way>();
  /** Where he stood when the step began, and how long it is. */
  private readonly began = { place: new Float64Array(3), turn: new Float64Array(9), h: 1 };
  /** Which way he went when it was last found: he does not change his mind for little. */
  private readonly before = new Map<number, readonly [number, number, number]>();

  /** `balls`: four numbers each, middle and radius; `mass`: of him with his water. */
  constructor(balls: Float64Array, mass = 1) {
    this.radius = Float64Array.from({ length: balls.length / 4 }, (_, k) => balls[k * 4 + 3]!);
    this.force = PUSHES * mass;
  }

  has(which: number): boolean {
    return this.ways.has(which);
  }
  /** All that runs through him now. */
  get all(): Iterable<number> {
    return this.ways.keys();
  }

  save(): number[] {
    return [this.before.size, ...[...this.before].flatMap(([which, out]) => [which, ...out])];
  }
  restore(row: readonly number[]): void {
    this.before.clear();
    for (let k = 0; k < row.length; k += Ways.NUMBERS) this.before.set(row[k]!, [row[k + 1]!, row[k + 2]!, row[k + 3]!]);
  }

  /** A step begins, `h` long. */
  begin({ place, turn }: Pose, h: number): void {
    this.began.place.set(place);
    this.began.turn.set(turn);
    this.began.h = h;
  }

  /** What runs through the trunk now, and which way he goes off it. `middles`: of his balls as the neck has carried them; `R`: how he is turned. */
  find(stretches: readonly Stretch[], middles: Float64Array, R: Float64Array): void {
    const { ways, before, radius } = this;
    ways.clear();
    const deepest = new Map<number, { readonly stretch: Stretch; readonly hit: readonly number[] }>();
    for (const stretch of stretches) {
      // once inside it is not out before it touches nothing of him any more: from a hollow of his skin it would be pushed to all sides again
      const isIn = before.has(stretch.which),
        hit = [...radius.keys()].filter((k) => far(stretch, middles, k) < (isIn ? radius[k]! + stretch.radius : THROUGH * radius[k]!));
      if (hit.length > (deepest.get(stretch.which)?.hit.length ?? 0)) deepest.set(stretch.which, { stretch, hit });
    }
    for (const which of before.keys()) if (!deepest.has(which)) before.delete(which);
    for (const [which, { stretch, hit }] of deepest) {
      const { ends } = stretch,
        [x, y, z] = [ends[0]!, ends[1]!, ends[2]!],
        line = [ends[3]! - x, ends[4]! - y, ends[5]! - z] as const,
        long = Math.hypot(...line),
        /** How far he has to go this way until all of him that is beside this stretch is past it. */
        costs = (m: readonly number[]): number =>
          radius.reduce((most, r, k) => {
            const d = [middles[k * 3]! - x, middles[k * 3 + 1]! - y, middles[k * 3 + 2]! - z],
              t = long ? (d[0]! * line[0] + d[1]! * line[1] + d[2]! * line[2]) / long ** 2 : 0;
            return t * long < -r || (t - 1) * long > r
              ? most
              : Math.max(most, r + stretch.radius - d[0]! * m[0]! - d[1]! * m[1]! - d[2]! * m[2]!);
          }, 0),
        tries = (long ? across(line, long) : allRound()).map((m) => ({ m, far: costs(m) })),
        best = tries.reduce((a, b) => (b.far < a.far ? b : a)),
        kept = before.get(which),
        was = kept && toTrunk(R, kept),
        // the line may have turned since: only what goes across it counts
        off = was && long ? was.map((v, c) => v - (was.reduce((s, u, e) => s + u * line[e]!, 0) * line[c]!) / long ** 2) : was,
        size = off ? Math.hypot(...off) : 0,
        same = off && size > 0.5 ? off.map((v) => v / size) : undefined,
        out = same && costs(same) < KEEPS_TO * best.far ? same : best.m,
        world = [0, 1, 2].map((r) => R[r * 3]! * out[0]! + R[r * 3 + 1]! * out[1]! + R[r * 3 + 2]! * out[2]!) as [number, number, number],
        at = [0, 1, 2].map((c) => hit.reduce((sum, k) => sum + middles[k * 3 + c]!, 0) / hit.length) as [number, number, number];
      ways.set(which, { out: world, at });
      before.set(which, world);
    }
  }

  /** Energy of that steady push for a body that stands like `pose`, its loss, and what both do to him; with `bent` the curvatures too. */
  sum(pose: Pose, by?: OnShared, bent = false): number {
    const { force, began } = this,
      holds = force / DRIFTS / began.h;
    let total = 0;
    for (const { out, at } of this.ways.values()) {
      const [x, y, z] = at,
        goes = alongOf(pose, out, at) - alongOf(began, out, at),
        pushes = holds * goes - force;
      total += (holds * goes * goes) / 2 - force * goes;
      if (!by) continue;
      const [a, b, c] = toTrunk(pose.turn, out);
      push(by, x, y, z, pushes * a, pushes * b, pushes * c);
      if (bent) hold(by, 0, holds, x, y, z, a, b, c);
    }
    return total;
  }

  /** What the loss has turned into heat, for a step that ends like `pose`. */
  heat(pose: Pose): number {
    const { force, began } = this;
    let sum = 0;
    for (const { out, at } of this.ways.values())
      sum += ((force / DRIFTS) * (alongOf(pose, out, at) - alongOf(began, out, at)) ** 2) / began.h;
    return sum;
  }
}

/** How far along a direction of the world a place of the trunk lies. */
const alongOf = (
  { place, turn: R }: Pick<Pose, 'place' | 'turn'>,
  out: readonly [number, number, number],
  [x, y, z]: readonly [number, number, number],
): number => out.reduce((sum, v, r) => sum + v * (place[r]! + R[r * 3]! * x + R[r * 3 + 1]! * y + R[r * 3 + 2]! * z), 0);
/** From the middle of a ball to a stretch. */
function far({ ends, from, to }: Stretch, middles: Float64Array, k: number): number {
  const [x, y, z] = [ends[0]!, ends[1]!, ends[2]!],
    [u, v, w] = [ends[3]! - x, ends[4]! - y, ends[5]! - z],
    [dx, dy, dz] = [middles[k * 3]! - x, middles[k * 3 + 1]! - y, middles[k * 3 + 2]! - z],
    square = u * u + v * v + w * w,
    t = square ? Math.min(to, Math.max(from, (dx * u + dy * v + dz * w) / square)) : 0;
  return Math.hypot(dx - t * u, dy - t * v, dz - t * w);
}
/** A direction in the world, told in the axes of a body that is turned by R. */
const toTrunk = (R: ArrayLike<number>, v: readonly number[]): readonly [number, number, number] => [
  R[0]! * v[0]! + R[3]! * v[1]! + R[6]! * v[2]!,
  R[1]! * v[0]! + R[4]! * v[1]! + R[7]! * v[2]!,
  R[2]! * v[0]! + R[5]! * v[1]! + R[8]! * v[2]!,
];
/** Directions straight across a line. */
function across(line: readonly [number, number, number], long: number): readonly (readonly number[])[] {
  const u = line.map((x) => x / long),
    axis = Math.abs(u[1]!) < 0.7 ? [0, 1, 0] : [1, 0, 0],
    on = axis.reduce((s, x, c) => s + x * u[c]!, 0),
    flat = axis.map((x, c) => x - on * u[c]!),
    size = Math.hypot(...flat),
    a = flat.map((x) => x / size),
    b = [u[1]! * a[2]! - u[2]! * a[1]!, u[2]! * a[0]! - u[0]! * a[2]!, u[0]! * a[1]! - u[1]! * a[0]!];
  return Array.from({ length: AROUND }, (_, k) => {
    const angle = (2 * Math.PI * k) / AROUND;
    return a.map((x, c) => x * Math.cos(angle) + b[c]! * Math.sin(angle));
  });
}
/** Directions evenly all round (a spiral over the ball). */
const allRound = (): readonly (readonly number[])[] =>
  Array.from({ length: ALL_ROUND }, (_, k) => {
    const y = 1 - (2 * k + 1) / ALL_ROUND,
      r = Math.sqrt(1 - y * y),
      angle = k * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(angle), y, r * Math.sin(angle)];
  });
