/**
 * Owns: a limb in the moment in which Huang caught it: the line through its middle, how thick and how flat the skin around that is,
 *   and where any place in space lies to it: so far along, in that direction, so far out. What is texture and what is form: where
 *   a place lies counts against the middle and the mean of the skin around there; ridges, strands and suckers stand out from that
 *   and are his carving; how that mean goes along the limb is how the flesh was stretched and drawn in just then, and how much
 *   flatter it is than the relaxed limb how it was pressed.
 * Does not own: which skin belongs to a limb (measure-limb.ts), the relaxed limb (limb-form.ts).
 */
import type { Carved } from './limb-form.ts';
import { dot, plus, smooth, unit, type Vec } from '../src/vec.ts';

/** The line is told by so many steps. */
export const STEPS = 120;
/** The mean of the skin is seen through a window of so many times half the thickness along the limb. No place stands out or lies deeper than so many times that mean. */
const SWELLS_OVER = 0.5,
  DEEPEST = 0.35,
  HIGHEST = 2.2;
/** So many times half its thickness from the end a limb begins to close to its tip. */
const TIP = 1.5;
/** Over the first share of a limb its line stays where it is, less and less; at its end it goes on as over the last so many steps. */
const STAYS = 0.15,
  LEADS = 3;
/** Rounds in which the nearest place on the line is found, and when it is near enough, in steps. A place that lies about as far in as the line bends has no nearest one: there it is looked for more carefully. */
const NEARS = 12,
  NEAR = 1e-9,
  CAREFUL = 0.1;
/** How sharply the line bends is seen over so many steps to each side; it is evened out so many times in one round. */
const BENDS_OVER = 3,
  EVENS = 12;
/** Directions around a limb that are told apart: every one counts alike, however densely the skin is told there. */
const WAYS_ROUND = 24;

/**
 * The skin around a step of the line, all directions alike: where it lies in the mean, m, which is the middle of its section where
 * the line runs through that, and about halfway to it where the line runs beside; how far it is from the line, m; and how flat its
 * section is: the logarithm of how many times as wide as thick, told as an arrow (two numbers) at twice the angle of its wide way.
 * A way and its opposite are the same, and a round section has no arrow: so they go over evenly.
 */
export type Ring = readonly [a: number, b: number, thick: number, wide: number, slant: number];
/** The line by equal steps from root to tip, m; and at every step how far the skin is from it, m, and its section. */
export interface Moment {
  readonly nodes: readonly Vec[];
  readonly half: readonly number[];
  readonly rings: readonly Ring[];
}

const bell = (x: number): number => Math.exp(-0.5 * x * x);

/**
 * The line itself is smooth: a cubic B-spline over its nodes, and so are the two axes across it. A line with corners would pinch
 * the skin outside of every corner into a ring and draw it out inside.
 */
export class CaughtLimb {
  readonly nodes: readonly Vec[];
  readonly longM: number;
  half: readonly number[] = [];
  rings: readonly Ring[] = [];
  /** The same where the skin closes to the tip as well: there `rings` go on as just before. */
  private middles: readonly Ring[] = [];
  /** The nodes and one beyond each end, and one axis across the line at each of them, that goes along without any twist. */
  private readonly line: Float64Array;
  private readonly across: Float64Array;
  /** Where the last asked place on the line is, how it goes on from there and how it bends, a step; then the direction ahead and the two axes across. */
  private readonly here = new Float64Array(18);

  constructor(nodes: readonly Vec[], moment?: Pick<Moment, 'half' | 'rings'>) {
    const last = nodes.length - 1,
      beyond = ([a, b]: readonly [Vec, Vec]): Vec => plus(a, plus(a, b, -1)),
      all = [beyond([nodes[0]!, nodes[1]!]), ...nodes, beyond([nodes[last]!, nodes[last - 1]!])],
      ahead = nodes.map((_, k) => unit(plus(all[k + 2]!, all[k]!, -1))),
      across: Vec[] = [unit(plus([0, 1, 0], ahead[0]!, -ahead[0]![1]))];
    // the least turn from one direction to the next (Wang and others 2008, near enough for steps as fine as these)
    for (let k = 1; k <= last; k++) across.push(unit(plus(across[k - 1]!, ahead[k]!, -dot(across[k - 1]!, ahead[k]!))));
    this.nodes = nodes;
    this.line = Float64Array.from(all.flat());
    this.across = Float64Array.from([beyond([across[0]!, across[1]!]), ...across, beyond([across[last]!, across[last - 1]!])].flat());
    this.longM = nodes.slice(1).reduce((sum, to, k) => sum + Math.hypot(...plus(to, nodes[k]!, -1)), 0);
    if (moment) {
      this.half = moment.half;
      this.rings = moment.rings;
    }
  }

  /**
   * The line moved halfway into the middle of its skin, as that was measured, and on to the farthest end of it, `end` m along: by
   * equal steps again. Where it begins it stays, for there the two of a pair begin alike, and the skin flares out into the body:
   * a line that is led into the middle of the flare bends away from the limb.
   */
  centered(end: number): CaughtLimb {
    return this.through(
      this.nodes.map((at, k): Vec => {
        const [u, v] = this.middles[k]!,
          share = smooth(k / STEPS / STAYS);
        this.stand(k);
        return [0, 1, 2].map((c) => at[c]! + share * (u * this.here[12 + c]! + v * this.here[15 + c]!)) as unknown as Vec;
      }),
      end,
      1,
    );
  }
  /** The line with its bends evened out a little, or `much` times as much, and on to the farthest end of the skin, `end` m along. */
  evened(end: number, much = 1): CaughtLimb {
    return this.through(this.nodes, end, Math.round(much * EVENS));
  }

  /**
   * How much room the sections of the line leave each other where they come closest within the skin, three numbers a point as
   * `lies` tells them: 1 along a straight line, 0 where they meet. Beyond that a place lies in two sections at once.
   */
  room(skin: Float64Array): number {
    const { longM } = this,
      step = longM / STEPS,
      axes = this.nodes.map((_, k) => {
        this.stand(k);
        return [12, 15, 9].map((from) => Array.from(this.here.subarray(from, from + 3)) as unknown as Vec) as [Vec, Vec, Vec];
      }),
      last = axes.length - 1;
    let least = 1;
    for (let i = 0; i < skin.length; i += 3) {
      const s = skin[i]!;
      if (s < 0 || s > longM) continue;
      const k = Math.min(Math.floor(s / step), last),
        [before, after] = [Math.max(k - BENDS_OVER, 0), Math.min(k + BENDS_OVER, last)],
        bend = plus(axes[after]![2], axes[before]![2], -1),
        [a, b] = axes[k]!,
        inward = skin[i + 2]! * (Math.cos(skin[i + 1]!) * dot(bend, a) + Math.sin(skin[i + 1]!) * dot(bend, b));
      least = Math.min(least, 1 - inward / ((after - before) * step));
    }
    return least;
  }

  /** A line through these places, evened out so many times, and on to `end` m along: by equal steps. */
  private through(moved: readonly Vec[], end: number, times: number): CaughtLimb {
    let even = moved;
    for (let round = 0; round < times; round++)
      even = even.map((at, k): Vec => {
        const [before, after] = [even[k - 1], even[k + 1]];
        return before && after ? ([0, 1, 2].map((c) => (before[c]! + 2 * at[c]! + after[c]!) / 4) as unknown as Vec) : at;
      });
    const [last, back] = [even.at(-1)!, even.at(-1 - LEADS)!],
      nodes = [...even, plus(last, unit(plus(last, back, -1)), Math.max(0, end - this.longM) + 1e-3)],
      run = [0];
    for (let k = 1; k < nodes.length; k++) run.push(run[k - 1]! + Math.hypot(...plus(nodes[k]!, nodes[k - 1]!, -1)));
    let k = 0;
    return new CaughtLimb(
      Array.from({ length: STEPS + 1 }, (_, n) => {
        const s = (run.at(-1)! * n) / STEPS;
        while (k < nodes.length - 2 && run[k + 1]! < s) k++;
        return plus(nodes[k]!, plus(nodes[k + 1]!, nodes[k]!, -1), (s - run[k]!) / (run[k + 1]! - run[k]!));
      }),
    );
  }

  get moment(): Moment {
    return { nodes: this.nodes, half: this.half, rings: this.rings };
  }
  get carved(): Carved {
    return { longM: this.longM, half: this.half, flat: this.rings.map(([, , , wide, slant]) => Math.hypot(wide, slant)) };
  }

  /** Goes to the place `u` steps along the line: `here` tells it then. */
  private stand(u: number): void {
    const { line, across, here } = this,
      k = Math.min(Math.max(Math.floor(u), 0), STEPS - 1),
      f = u - k,
      g = 1 - f,
      [a, b, c, d] = [(g * g * g) / 6, (3 * f * f * f - 6 * f * f + 4) / 6, (3 * g * g * g - 6 * g * g + 4) / 6, (f * f * f) / 6],
      [a1, b1, c1, d1] = [(-g * g) / 2, (3 * f * f - 4 * f) / 2, (4 * g - 3 * g * g) / 2, (f * f) / 2],
      [b2, c2] = [3 * f - 2, 3 * g - 2];
    for (let x = 0; x < 3; x++) {
      const [p, q, r, s] = [line[k * 3 + x]!, line[k * 3 + 3 + x]!, line[k * 3 + 6 + x]!, line[k * 3 + 9 + x]!];
      here[x] = a * p + b * q + c * r + d * s;
      here[3 + x] = a1 * p + b1 * q + c1 * r + d1 * s;
      here[6 + x] = g * p + b2 * q + c2 * r + f * s;
      here[12 + x] = a * across[k * 3 + x]! + b * across[k * 3 + 3 + x]! + c * across[k * 3 + 6 + x]! + d * across[k * 3 + 9 + x]!;
    }
    const long = Math.hypot(here[3]!, here[4]!, here[5]!),
      [t0, t1, t2] = [here[3]! / long, here[4]! / long, here[5]! / long],
      off = here[12]! * t0 + here[13]! * t1 + here[14]! * t2,
      [e0, e1, e2] = [here[12]! - off * t0, here[13]! - off * t1, here[14]! - off * t2],
      size = Math.hypot(e0, e1, e2);
    here[9] = t0;
    here[10] = t1;
    here[11] = t2;
    here[12] = e0 / size;
    here[13] = e1 / size;
    here[14] = e2 / size;
    here[15] = t1 * here[14]! - t2 * here[13]!;
    here[16] = t2 * here[12]! - t0 * here[14]!;
    here[17] = t0 * here[13]! - t1 * here[12]!;
  }

  /** Where a place lies: how far along the line, m, its direction in the section, rad, and how far out, m. The line goes on straight at both its ends: there that is below 0, or more than it is long. */
  lies(x: number, y: number, z: number, out: Float64Array): void {
    const { line, here } = this,
      step = this.longM / STEPS;
    let u = 0,
      least = Infinity;
    for (let k = 0; k <= STEPS; k++) {
      const [dx, dy, dz] = [x - line[k * 3 + 3]!, y - line[k * 3 + 4]!, z - line[k * 3 + 5]!],
        square = dx * dx + dy * dy + dz * dz;
      if (square < least) [least, u] = [square, k];
    }
    // the way from the nearest place on the line to this one is square to the line
    for (let round = 0; round < NEARS; round++) {
      this.stand(u);
      const [dx, dy, dz] = [x - here[0]!, y - here[1]!, z - here[2]!],
        ahead = dx * here[3]! + dy * here[4]! + dz * here[5]!,
        square = here[3]! ** 2 + here[4]! ** 2 + here[5]! ** 2,
        falls = Math.max(square - dx * here[6]! - dy * here[7]! - dz * here[8]!, CAREFUL * square),
        next = Math.min(Math.max(u + Math.min(Math.max(ahead / falls, -1), 1), 0), STEPS),
        isThere = Math.abs(next - u) < NEAR;
      u = next;
      if (isThere) break;
    }
    this.stand(u);
    let [dx, dy, dz] = [x - here[0]!, y - here[1]!, z - here[2]!],
      beyond = 0;
    if (u === 0 || u === STEPS) {
      beyond = dx * here[9]! + dy * here[10]! + dz * here[11]!;
      [dx, dy, dz] = [dx - beyond * here[9]!, dy - beyond * here[10]!, dz - beyond * here[11]!];
    }
    out[0] = u * step + beyond;
    out[1] = Math.atan2(dx * here[15]! + dy * here[16]! + dz * here[17]!, dx * here[12]! + dy * here[13]! + dz * here[14]!);
    out[2] = Math.hypot(dx, dy, dz);
  }

  /** The place that lies so: what `lies` tells, backwards. */
  place(s: number, angle: number, far: number): Vec {
    const { here } = this,
      u = Math.min(Math.max((s / this.longM) * STEPS, 0), STEPS),
      beyond = s - (u * this.longM) / STEPS,
      [a, b] = [far * Math.cos(angle), far * Math.sin(angle)];
    this.stand(u);
    return [0, 1, 2].map((c) => here[c]! + beyond * here[9 + c]! + a * here[12 + c]! + b * here[15 + c]!) as unknown as Vec;
  }

  /** Measures how thick and how flat it is from the skin around it: three numbers a point, as `lies` tells them. */
  measure(skin: Float64Array): void {
    const count = skin.length / 3,
      step = this.longM / STEPS,
      sum = new Float64Array(STEPS + 1),
      all = new Float64Array(STEPS + 1),
      near = Array.from({ length: STEPS + 1 }, (): number[] => []);
    for (let i = 0; i < count; i++) {
      const s = skin[i * 3]!;
      // skin that lies behind the beginning of the line belongs to the body: it says nothing about how thick the limb is
      if (!(s > 0)) continue;
      const middle = Math.min(Math.round(s / step), STEPS);
      near[middle]!.push(i);
      for (let k = Math.max(0, middle - 5); k <= Math.min(STEPS, middle + 5); k++) {
        const w = bell((s - k * step) / (1.5 * step));
        sum[k]! += w * skin[i * 3 + 2]!;
        all[k]! += w;
      }
    }
    const half: number[] = [];
    for (let k = 0; k <= STEPS; k++) half.push(all[k]! > 1e-6 ? sum[k]! / all[k]! : (half.at(-1) ?? 1));
    this.half = half;
    this.rings = half.map((thick, k): Ring => {
      const window = Math.max(SWELLS_OVER * thick, step),
        reach = Math.ceil((3 * window) / step),
        seen: Seen[] = [];
      for (let j = Math.max(0, k - reach); j <= Math.min(STEPS, k + reach); j++)
        for (const i of near[j]!) seen.push([bell((skin[i * 3]! - k * step) / window), skin[i * 3 + 1]!, skin[i * 3 + 2]!]);
      // near the tip a window holds few points
      if (seen.length < 8) return [0, 0, thick, 0, 0];
      const outline = outlineOf(seen),
        [u, v] = areaOf(outline)?.middle ?? [0, 0],
        // from beside its middle the near side of a section is seen in few directions: told from there it comes out as it is
        [wide, slant] = areaOf(outlineOf(seen.map((one) => seenFrom(u, v, one))))?.flat ?? [0, 0];
      return [meanOf(outline, 0), meanOf(outline, 1), meanOf(outline, 2), wide, slant];
    });
    // over the last bit the skin closes to a tip: that is no thinner flesh, and the limb counts as thick there as just before
    const whole = Math.max(1, Math.floor((this.longM - TIP * this.half.at(-6)!) / step));
    this.half = half.map((thick, k) => (k > whole ? half[whole]! : thick));
    this.middles = this.rings;
    this.rings = this.rings.map((ring, k) => (k > whole ? this.rings[whole]! : ring));
  }

  /**
   * The texture at a place, by itself: where it lies in its section when the skin around there is 1 from the line in the mean, and
   * its section no flatter than `flat`, told as in a ring. What that was pressed flatter is taken out by one even stretch across
   * its wide way: so its area stays, and with it all that he carved.
   * Where the limb grows out of the body and the line runs beside its middle, half of the way there is left: its skin goes over into
   * that of the body there, which stays where it is, and with all of the way taken out every base would be bent more (tried).
   */
  texture(s: number, angle: number, far: number, flat: number): readonly [number, number] {
    const u = Math.min(Math.max((s / this.longM) * STEPS, 0), STEPS - 1e-6),
      k = Math.floor(u),
      f = u - k,
      [p, q] = [this.rings[k]!, this.rings[k + 1]!],
      thick = p[2] + f * (q[2] - p[2]),
      x = (far * Math.cos(angle) - p[0] - f * (q[0] - p[0])) / thick,
      y = (far * Math.sin(angle) - p[1] - f * (q[1] - p[1])) / thick,
      [wide, slant] = [p[3] + f * (q[3] - p[3]), p[4] + f * (q[4] - p[4])],
      pressed = Math.hypot(wide, slant),
      by = Math.max(0, pressed - flat) / 2,
      [same, across] = [Math.cosh(by), Math.sinh(by) / (pressed || 1)],
      a = same * x - across * (wide * x + slant * y),
      b = same * y - across * (slant * x - wide * y),
      out = Math.hypot(a, b),
      isTip = s > this.longM - 2 * thick,
      // where the skin closes to the tip it comes to the middle
      kept = Math.min(Math.max(out, isTip ? 0 : DEEPEST), HIGHEST) / (out || 1);
    return [a * kept, b * kept];
  }
}

/** A point of the skin seen from a place in the section of a limb: how much it counts there, in which direction it lies, rad, and how far away, m. */
type Seen = readonly [counts: number, angle: number, far: number];
/** The same point seen from (x, y), m. */
function seenFrom(x: number, y: number, [counts, angle, far]: Seen): Seen {
  const [a, b] = [far * Math.cos(angle) - x, far * Math.sin(angle) - y];
  return [counts, Math.atan2(b, a), Math.hypot(a, b)];
}
/** A section told once around by the skin in every direction in which there is some: its mean place, and how far away it is in the mean, m. */
type Outline = readonly (readonly [x: number, y: number, far: number])[];

const meanOf = (outline: Outline, what: 0 | 1 | 2): number => outline.reduce((sum, one) => sum + one[what], 0) / outline.length;

function outlineOf(seen: readonly Seen[]): Outline {
  const told = new Float64Array(WAYS_ROUND * 4);
  for (const [w, angle, far] of seen) {
    const at = (Math.floor((angle / 2 / Math.PI + 1) * WAYS_ROUND) % WAYS_ROUND) * 4;
    told[at]! += w;
    told[at + 1]! += w * far * Math.cos(angle);
    told[at + 2]! += w * far * Math.sin(angle);
    told[at + 3]! += w * far;
  }
  return Array.from({ length: WAYS_ROUND }, (_, way) => told.subarray(way * 4, way * 4 + 4))
    .filter(([all]) => all! > 1e-6)
    .map(([all, x, y, far]) => [x! / all!, y! / all!, far! / all!]);
}

/** The middle of the area within an outline, m, and how flat that area is, as in a ring; undefined where the outline holds none. */
function areaOf(outline: Outline): { readonly middle: readonly [number, number]; readonly flat: readonly [number, number] } | undefined {
  // the area, and its first and second moments about where its places are told from, wedge by wedge
  let [area, x1, y1, xx, xy, yy] = [0, 0, 0, 0, 0, 0];
  outline.forEach(([x, y], k) => {
    const [p, q] = outline[(k + 1) % outline.length]!,
      wedge = (x * q - p * y) / 2;
    area += wedge;
    x1 += (wedge * (x + p)) / 3;
    y1 += (wedge * (y + q)) / 3;
    xx += (wedge * (x * x + x * p + p * p)) / 6;
    xy += (wedge * (2 * x * y + x * q + p * y + 2 * p * q)) / 12;
    yy += (wedge * (y * y + y * q + q * q)) / 6;
  });
  const [a, b] = [x1 / area, y1 / area],
    [aa, ab, bb] = [xx / area - a * a, xy / area - a * b, yy / area - b * b],
    // half its width and half its thickness go as the roots of the greatest and the least of these moments
    [mean, wide, slant] = [(aa + bb) / 2, (aa - bb) / 2, ab],
    differ = Math.hypot(wide, slant);
  if (!(area > 0) || !(differ < mean)) return undefined;
  const long = differ && Math.atanh(differ / mean) / differ;
  return { middle: [a, b], flat: [long * wide, long * slant] };
}
