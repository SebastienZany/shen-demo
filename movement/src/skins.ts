/**
 * Owns: the forms in which his parts meet each other and the world: a limb is a rod, met as a row of balls that lie nearer to
 *   each other than they are thick; a fin is a sheet, met by its faces. How firmly each stands behind the place that is
 *   pressed, and what a push does to a part. And what bounds one try of the search for the balance.
 * Does not own: what meets what (touch.ts, world.ts), how skins press (press.ts), the parts.
 */
import type { Vec } from './vec.ts';

/** At its root a limb can lean by half a right angle before it meets the body when its middle is so many times half its thickness away from that. */
const LEANS = 1.5;
/** The first piece from `least` on whose middle stands so far off the closed body that it can lean there. Never farther out than half of the limb. */
export function freeFrom(
  points: ArrayLike<number>,
  half: ArrayLike<number>,
  fromBody: (x: number, y: number, z: number) => number,
  least: number,
): number {
  const pieces = points.length / 3 - 1,
    middle = (j: number, c: number): number => (points[j * 3 + c]! + points[j * 3 + 3 + c]!) / 2;
  for (let j = least; j < pieces / 2; j++)
    if (fromBody(middle(j, 0), middle(j, 1), middle(j, 2)) >= LEANS * Math.max(half[j]!, half[j + 1]!)) return j;
  return Math.max(least, pieces >> 1);
}

/** Something with points that can be pressed, told in the axes of the trunk. */
export interface Touchable {
  readonly points: Float64Array;
  /** What presses it: the slope of that energy, three a point. */
  readonly outer: Float64Array;
  /** How firmly that holds it: its curvature, six a point (xx xy yy xz yz zz). `pushedHeld`: the share of the world, that holds it against the whole animal and not only against another part. */
  readonly outerHeld: Float64Array;
  readonly pushedHeld: Float64Array;
  /** Of `outer` what other parts of him do, and not things in the world: a limb feels that (limb.ts). */
  readonly byParts?: Float64Array | undefined;
  /** For soft flesh, per piece of a rod or per point of a sheet: how many times as thick as relaxed it is now; and what presses it thinner: the slope of that energy by the logarithm of its thickness, and the curvature. */
  readonly thick?: Float64Array | undefined;
  readonly squeezed?: Float64Array | undefined;
  readonly squeezedHeld?: Float64Array | undefined;
}
/** Toward so many sides, evenly around a limb, it is told how far its skin stands off its line. */
export const SIDES = 16;
/** How many times as thick as relaxed a part is at a place. */
export const thickAt = (part: Touchable | undefined, at: number): number => part?.thick?.[at] ?? 1;
/** How firmly a place stands against a push: by the flesh that bends, and by the mass that has to give way. */
export interface Stand {
  readonly firm: number;
  readonly heavy: number;
}
/** A chain of points; the axes of its pieces by rows, nine a piece, the third along it. `stands`: per piece. */
export interface Rod {
  readonly part: Touchable & { readonly axes: Float64Array };
  /** Per point toward SIDES sides, from its first axis to its second: how far its relaxed skin stands off the line there. A claw is flat, an arm carries its suckers on one side, and a root spreads: no limb is round. */
  readonly sides: ArrayLike<number>;
  /** Per point half its relaxed thickness in the mean. */
  readonly skin: ArrayLike<number>;
  readonly stands: readonly Stand[];
  /** Whether it hangs on the head, or on the trunk. */
  readonly onHead: boolean;
  /** The first piece that has grown out of the body (chain.ts: outFrom): from there on it gives way to other limbs, to the fin and to itself, and what lies before only stands in their way. And the first that can lean on the body (freeFrom): before it the two are one flesh, and press on each other nowhere. */
  readonly grownFrom: number;
  readonly outFrom: number;
}
/** A net of points, `across` in every row; at each half its relaxed thickness: out to the highest horn, as his own parts meet it, and by its flesh, as the world does. */
export interface Sheet {
  readonly part: Touchable;
  readonly radius: ArrayLike<number>;
  readonly skin: ArrayLike<number>;
  readonly across: number;
}
/** A place of a fin has about so much flesh and water behind it. */
export const SHEET_STANDS: Stand = { firm: 0, heavy: 2.5e-5 };

/** A ball of a rod: so far on the way from one of its points to the next. */
export interface Ball {
  readonly piece: number;
  readonly share: number;
}
/** Balls lie so much nearer to each other than they are thick that they still do when the limb is drawn a third longer, and thinner. */
const STILL_NEAR = 1.4;
export function ballsOf({ points }: Touchable, radius: ArrayLike<number>): Ball[] {
  const pieces = points.length / 3 - 1;
  return Array.from({ length: pieces }, (_, piece) => {
    const count = Math.ceil((STILL_NEAR * apart(points, piece, piece + 1)) / Math.min(radius[piece]!, radius[piece + 1]!)),
      last = piece === pieces - 1;
    return Array.from({ length: count + (last ? 1 : 0) }, (_, k): Ball => ({ piece, share: k === count ? 1 : (k + 0.5) / count }));
  }).flat();
}

/** Toward which side of a piece a direction points (0 to SIDES), and how much of it goes across the piece: into TOWARD. `axes`: as in Rod. */
function sideOf(axes: Float64Array, piece: number, x: number, y: number, z: number): void {
  const a = piece * 9,
    first = axes[a]! * x + axes[a + 3]! * y + axes[a + 6]! * z,
    second = axes[a + 1]! * x + axes[a + 4]! * y + axes[a + 7]! * z;
  TOWARD.side = ((Math.atan2(second, first) / 2 / Math.PI + 1) * SIDES) % SIDES;
  TOWARD.across = Math.min(1, first * first + second * second);
}
const TOWARD = { side: 0, across: 0 };
/**
 * How far the relaxed skin of a rod stands off its line toward a direction told in the axes of the trunk, so far on the way from
 * one of its points to the next. Where that goes along the rod, as at its end, it is as thick as in the mean.
 */
export function standsOff(rod: Rod, piece: number, share: number, x: number, y: number, z: number): number {
  sideOf(rod.part.axes, piece, x, y, z);
  const { sides, skin } = rod,
    { side, across } = TOWARD,
    k = Math.floor(side),
    f = side - k,
    at = (point: number): number =>
      across * ((1 - f) * sides[point * SIDES + k]! + f * sides[point * SIDES + ((k + 1) % SIDES)]!) + (1 - across) * skin[point]!,
    here = at(piece);
  return here + share * (at(piece + 1) - here);
}
/** The farthest that the skin of a rod stands off its line around a piece. */
export function farthestOff({ sides }: Rod, piece: number): number {
  let most = 0;
  for (let k = piece * SIDES; k < (piece + 2) * SIDES; k++) most = Math.max(most, sides[k]!);
  return most;
}
/** The skin around a piece counts as standing off so much less toward a direction, `sides` and `axes` as in Rod. */
export function standLess(sides: Float64Array, axes: Float64Array, piece: number, [x, y, z]: Vec, by: number): void {
  sideOf(axes, piece, x, y, z);
  const side = Math.floor(TOWARD.side);
  for (const point of [piece, piece + 1])
    for (const k of [side, (side + 1) % SIDES]) sides[point * SIDES + k] = Math.max(0, sides[point * SIDES + k]! - by);
}

/** The faces of a sheet, three points each. */
export function facesOf({ part: { points }, across }: Sheet): (readonly [number, number, number])[] {
  const faces: (readonly [number, number, number])[] = [];
  for (let o = 0; o + across < points.length / 3; o++)
    if (o % across !== across - 1) faces.push([o, o + across, o + across + 1], [o, o + across + 1, o + 1]);
  return faces;
}

/** A push of `slope` along n at a point that carries this share of it, held there by `held`. `whole`: the world pushes, so it is held against the whole animal. */
export function press(
  part: Touchable,
  point: number,
  share: number,
  n: ArrayLike<number>,
  slope: number,
  held: number,
  whole = false,
): void {
  const { outer, outerHeld, pushedHeld } = part,
    x = n[0]!,
    y = n[1]!,
    z = n[2]!,
    f = slope * share,
    k = held * share,
    p = point * 3;
  outer[p]! += f * x;
  outer[p + 1]! += f * y;
  outer[p + 2]! += f * z;
  holdPoint(outerHeld, point, k, x, y, z);
  if (whole) holdPoint(pushedHeld, point, k, x, y, z);
}
function holdPoint(helds: Float64Array, point: number, k: number, x: number, y: number, z: number): void {
  const h = point * 6;
  helds[h]! += k * x * x;
  helds[h + 1]! += k * x * y;
  helds[h + 2]! += k * y * y;
  helds[h + 3]! += k * x * z;
  helds[h + 4]! += k * y * z;
  helds[h + 5]! += k * z * z;
}
/** What presses there makes flesh thinner as well: `half` is how much of the gap its thickness takes at that place. */
export function squeeze({ squeezed, squeezedHeld }: Touchable, at: number, half: number, slope: number, held: number): void {
  if (!squeezed || !squeezedHeld) return;
  squeezed[at]! -= slope * half;
  squeezedHeld[at]! += held * half * half;
}
/** Nothing presses it. */
export function free({ outer, outerHeld, pushedHeld, squeezed, squeezedHeld }: Touchable): void {
  outer.fill(0);
  outerHeld.fill(0);
  pushedHeld.fill(0);
  squeezed?.fill(0);
  squeezedHeld?.fill(0);
}

/** A ball about the points `from` to `to` of a list: its middle, and how far the farthest is from it. */
export interface Round {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly half: number;
}
export function roundOf(points: Float64Array, from = 0, to = points.length / 3): Round {
  let x = 0,
    y = 0,
    z = 0,
    square = 0;
  for (let p = from; p < to; p++) {
    x += points[p * 3]!;
    y += points[p * 3 + 1]!;
    z += points[p * 3 + 2]!;
  }
  x /= to - from;
  y /= to - from;
  z /= to - from;
  for (let p = from; p < to; p++)
    square = Math.max(square, (points[p * 3]! - x) ** 2 + (points[p * 3 + 1]! - y) ** 2 + (points[p * 3 + 2]! - z) ** 2);
  return { x, y, z, half: Math.sqrt(square) };
}

/** Besides the parts: the whole of him, and what the neck carries. */
export const WHOLE = Symbol('the whole of him');
export const HEAD = Symbol('what the neck carries');
/**
 * What bounds one try: how far every rod and every sheet may go before all that it can meet is looked up anew, lengths; and
 * who went too far in the last try, or through something (parts, HEAD, WHOLE), and what share of that way he may try next.
 */
export class Bounds {
  readonly rods: Float64Array;
  readonly sheets: Float64Array;
  readonly stuck = new Map<unknown, number>();
  constructor(rods: number, sheets: number) {
    this.rods = new Float64Array(rods);
    this.sheets = new Float64Array(sheets);
  }
  /** Went so far where only so much was allowed. */
  holdBack(who: unknown, may: number, went: number): void {
    this.stuck.set(who, Math.min(this.stuck.get(who) ?? 1, (0.9 * may) / went));
  }
}

/** How far a pair came nearer to each other, that had a gap and now is `far` apart; `through`: and came out on the other side. */
export const cameNearer = (had: number, thick: number, far: number, through: boolean): number => had + thick + (through ? far : -far);

/** From one point of a list to another. */
export const apart = (points: Float64Array, a: number, b: number): number =>
  Math.hypot(points[a * 3]! - points[b * 3]!, points[a * 3 + 1]! - points[b * 3 + 1]!, points[a * 3 + 2]! - points[b * 3 + 2]!);
