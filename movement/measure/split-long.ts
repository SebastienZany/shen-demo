/**
 * Owns: splitting those faces of a fine original that are longer than the coarse triangles they shall ride on. A sculptor's
 *   program leaves long faces where a form is long and smooth, as on whiskers and claws; there the fine skin would be the coarser
 *   one of both, could not bend with the limb, and nobody could say on which triangle its middle lies.
 * Does not own: on which triangle a point rides (original.ts).
 */
import type { Original } from './original.ts';
import { normalsOf } from './refine.ts';

const ROUNDS = 8;

/** A skin whose long faces were split. `between`: two for every new point, those between which it was set; the new ones stand behind the old, in the order in which they came. */
export interface Split extends Original {
  readonly between: readonly number[];
}

/**
 * No edge is longer than `mostM` afterwards. The points that were there keep their number and their place. Every face stays two
 * triangles with a common side, one behind the other; one that has only three corners ends in a triangle without area.
 */
export function splitLong({ points: his, triangles }: Original, mostM: number): Split {
  const points = Array.from(his),
    between: number[] = [];
  let faces = squaresOf(triangles);
  for (let round = 0; round < ROUNDS; round++) {
    const middles = middlesOf(points, faces, mostM);
    if (!middles.size) break;
    for (const key of middles.keys()) between.push(...endsOf(key));
    const next: number[] = [];
    for (let f = 0; f < faces.length; f += 4) {
      const [a, b, c, d] = faces.slice(f, f + 4) as [number, number, number, number],
        corners = c === d ? [a, b, c] : [a, b, c, d];
      next.push(
        ...split(
          corners,
          corners.map((p, k) => middles.get(edge(p, corners[(k + 1) % corners.length]!)) ?? -1),
        ),
      );
    }
    faces = next;
  }
  return { points: Float32Array.from(points), triangles: trianglesOf(faces), between };
}

/**
 * The direction of the skin at every point of a split one: at his points that of his own faces, and at a new one that halfway between
 * the two beside it. So his long faces are shaded as evenly as in his own program. Told by the split faces instead, a few that lie
 * folded over their neighbors, thin as threads, would break up into flakes that look every way.
 */
export function directionsOf({ points, between }: Split, { triangles, points: his }: Original): Float32Array {
  const out = new Float32Array(points.length);
  out.set(
    normalsOf(
      his,
      triangles,
      Uint32Array.from({ length: his.length / 3 }, (_, p) => p),
    ),
  );
  for (let k = 0, at = his.length; k < between.length; k += 2, at += 3) {
    const [a, b] = [between[k]! * 3, between[k + 1]! * 3],
      way = [0, 1, 2].map((c) => out[a + c]! + out[b + c]!),
      long = Math.hypot(...way);
    // two that look opposite ways have no middle: the first one counts
    for (let c = 0; c < 3; c++) out[at + c] = long > 1e-6 ? way[c]! / long : out[a + c]!;
  }
  return out;
}

/** Four points a face out of two triangles. */
export function squaresOf(triangles: ArrayLike<number>): number[] {
  const faces: number[] = [];
  for (let t = 0; t < triangles.length; t += 6) {
    const [a, b, c, again, too, d] = [0, 1, 2, 3, 4, 5].map((k) => triangles[t + k]!) as [number, number, number, number, number, number];
    if (a !== again || c !== too) throw new Error(`Face ${t / 6} of the fine original is no square`);
    faces.push(a, b, c, d);
  }
  return faces;
}

/** Two triangles a face out of four points. */
export function trianglesOf(faces: readonly number[]): Uint32Array {
  const triangles = new Uint32Array((faces.length / 4) * 6);
  for (let f = 0; f < faces.length; f += 4) {
    const [a, b, c, d] = [faces[f]!, faces[f + 1]!, faces[f + 2]!, faces[f + 3]!];
    triangles.set([a, b, c, a, c, d], (f / 4) * 6);
  }
  return triangles;
}

const BIG = 2 ** 26,
  edge = (a: number, b: number): number => Math.min(a, b) * BIG + Math.max(a, b),
  endsOf = (key: number): readonly [number, number] => [Math.floor(key / BIG), key % BIG];

/** A new point leaves the straight way between two old ones by so much of the narrowest face there at most: more would fold long narrow faces over each other. */
const BULGE = 0.25;

/** A new point for every edge that is too long, on the round surface through both ends (Vlachos and others 2001), behind the others in `points`. */
function middlesOf(points: number[], faces: readonly number[], mostM: number): ReadonlyMap<number, number> {
  const long = new Set<number>(),
    /** The shortest edge at every point. */
    narrow = new Float64Array(points.length / 3).fill(Infinity);
  for (let f = 0; f < faces.length; f += 4)
    for (let k = 0; k < 4; k++) {
      const [a, b] = [faces[f + k]!, faces[f + ((k + 1) % 4)]!];
      if (a === b) continue;
      const far = Math.hypot(
        points[a * 3]! - points[b * 3]!,
        points[a * 3 + 1]! - points[b * 3 + 1]!,
        points[a * 3 + 2]! - points[b * 3 + 2]!,
      );
      if (far > mostM) long.add(edge(a, b));
      narrow[a] = Math.min(narrow[a]!, far);
      narrow[b] = Math.min(narrow[b]!, far);
    }
  const middles = new Map<number, number>();
  if (!long.size) return middles;
  const normal = normalsOf(
    points,
    trianglesOf(faces),
    Uint32Array.from({ length: points.length / 3 }, (_, p) => p),
  );
  for (const key of long) {
    const [a, b] = endsOf(key),
      way = [0, 1, 2].map((c) => points[b * 3 + c]! - points[a * 3 + c]!),
      rises = (p: number): number => way.reduce((sum, w, c) => sum + w * normal[p * 3 + c]!, 0),
      [atA, atB] = [rises(a), rises(b)],
      bulge = [0, 1, 2].map((c) => (atB * normal[b * 3 + c]! - atA * normal[a * 3 + c]!) / 8),
      held = Math.min(1, (BULGE * Math.min(narrow[a]!, narrow[b]!)) / (Math.hypot(...bulge) || 1));
    middles.set(key, points.length / 3);
    for (let c = 0; c < 3; c++) points.push((points[a * 3 + c]! + points[b * 3 + c]!) / 2 + held * bulge[c]!);
  }
  return middles;
}

/** One face with new points on some of its edges (-1: none) as faces that leave no gap to their neighbors. */
function split(corners: readonly number[], middles: readonly number[]): readonly number[] {
  const n = corners.length,
    many = middles.filter((m) => m >= 0).length,
    triangle = (a: number, b: number, c: number): number[] => [a, b, c, c];
  if (many === 0) return n === 3 ? triangle(...(corners as [number, number, number])) : corners;
  // across a square from one edge to the one opposite: two squares, whatever its other edges do in the next round
  if (n === 4)
    for (const k of [0, 1]) {
      const [one, other] = [middles[k]!, middles[k + 2]!];
      if (one < 0 || other < 0) continue;
      const [a, b, c, d] = [0, 1, 2, 3].map((e) => corners[(k + e) % 4]!) as [number, number, number, number],
        [bc, da] = [middles[(k + 1) % 4]!, middles[(k + 3) % 4]!];
      return [...split([a, one, other, d], [-1, -1, -1, da]), ...split([one, b, c, other], [-1, bc, -1, -1])];
    }
  // else the corners behind the new points are cut off, one after the other
  const around = corners.flatMap((p, k) => (middles[k]! >= 0 ? [p, middles[k]!] : [p])),
    out: number[] = [];
  const isNew = new Set(middles.filter((m) => m >= 0));
  while (around.length > 3) {
    // an old corner between two new points goes first, then whatever lies beside a new one
    const at = Math.max(
        around.findIndex((p, k) => !isNew.has(p) && isNew.has(around.at(k - 1)!) && isNew.has(around[(k + 1) % around.length]!)),
        -1,
      ),
      k =
        at >= 0
          ? at
          : around.findIndex((p, j) => !isNew.has(p) && (isNew.has(around.at(j - 1)!) || isNew.has(around[(j + 1) % around.length]!))),
      [before, after] = [around.at(k - 1)!, around[(k + 1) % around.length]!];
    out.push(...triangle(before, around[k]!, after));
    around.splice(k, 1);
  }
  return [...out, ...triangle(...(around as [number, number, number]))];
}
