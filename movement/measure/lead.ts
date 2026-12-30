/**
 * Owns: leading the coarser skin out to his fine original where it falls short of that: in the coarser file the tips of arms,
 *   feelers, horns and strands end up to 12 m early, and what lies beyond would hang on them like on a lever. There every point
 *   goes where the fine points that hang on it lie about it in the mean, and along the skin to the middle of those beside it, so
 *   that no triangle folds over another. All others stay where he has them.
 * Does not own: which fine point rides where (original.ts).
 */
import { bind, type Bound, type Coarse } from './original.ts';

/** A point is led when the fine points that hang on it stand off by more than so much in the mean, m, and with it those beside it. */
const SHORT_M = 1,
  ROUNDS = 60,
  /** So much of the way to the middle of its neighbors it goes in the first round, and less and less in the following ones: at last only his original counts. */
  EVENS = 0.5;

/** `outside`: which way the fine skin looks at each of its points. `led`: how many points went, `most`: how far the farthest did, m. */
export function ledOut(
  coarse: Coarse,
  places: Float32Array,
  fine: Float32Array,
  outside: ArrayLike<number>,
): { readonly places: Float32Array; readonly led: number; readonly most: number } {
  const { weld, triangles } = coarse,
    out = places.slice(),
    bound = bind(fine, coarse, places, outside),
    first = pullsOf(coarse, places, fine, bound),
    isShort = (p: number): boolean => Math.hypot(first[p * 3]!, first[p * 3 + 1]!, first[p * 3 + 2]!) > SHORT_M,
    goes = new Uint8Array(weld.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    if (corners.some(isShort)) for (const p of corners) goes[p] = 1;
  }
  const near = Array.from(weld, (): number[] => []);
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const p = triangles[t + e]!;
      if (goes[p]) near[p]!.push(triangles[t + ((e + 1) % 3)]!, triangles[t + ((e + 2) % 3)]!);
    }
  // only what hangs on them has to be asked again
  const own = [...bound.triangle.keys()].filter((p) => [0, 1, 2].some((e) => goes[triangles[bound.triangle[p]! + e]!])),
    some = Float32Array.from({ length: own.length * 3 }, (_, k) => fine[own[Math.floor(k / 3)]! * 3 + (k % 3)]!),
    ways = Float32Array.from({ length: own.length * 3 }, (_, k) => outside[own[Math.floor(k / 3)]! * 3 + (k % 3)]!);
  for (let round = 0; round < ROUNDS; round++) {
    const pulls = pullsOf(coarse, out, some, bind(some, coarse, out, ways));
    goes.forEach((is, p) => {
      if (is) for (let c = 0; c < 3; c++) out[p * 3 + c]! += pulls[p * 3 + c]!;
    });
    evenOut(near, out, EVENS * (1 - round / ROUNDS) ** 2);
  }
  let led = 0,
    most = 0;
  weld.forEach((w, p) => {
    if (!goes[w]) return;
    for (let c = 0; c < 3; c++) out[p * 3 + c] = out[w * 3 + c]!;
    led++;
    most = Math.max(
      most,
      Math.hypot(out[p * 3]! - places[p * 3]!, out[p * 3 + 1]! - places[p * 3 + 1]!, out[p * 3 + 2]! - places[p * 3 + 2]!),
    );
  });
  return { places: out, led, most };
}

/** Every point goes along the skin toward the middle of those beside it. `near`: two for every triangle around it, in the order in which that turns. */
function evenOut(near: readonly (readonly number[])[], places: Float32Array, much: number): void {
  const before = places.slice();
  near.forEach((around, p) => {
    if (!around.length) return;
    const way = [0, 0, 0],
      out = [0, 0, 0],
      from = (q: number, c: number): number => before[q * 3 + c]! - before[p * 3 + c]!;
    for (let k = 0; k < around.length; k += 2) {
      const [a, b] = [around[k]!, around[k + 1]!];
      for (let c = 0; c < 3; c++) {
        const [d, e] = [(c + 1) % 3, (c + 2) % 3];
        way[c]! += (from(a, c) + from(b, c)) / around.length;
        out[c]! += from(a, d) * from(b, e) - from(a, e) * from(b, d);
      }
    }
    const size = Math.hypot(...out) || 1,
      off = way.reduce((sum, x, c) => sum + (x * out[c]!) / size, 0);
    for (let c = 0; c < 3; c++) places[p * 3 + c]! += much * (way[c]! - (off * out[c]!) / size);
  });
}

/** For every point of the coarse skin how far the fine ones that hang on it lie off it in the mean, each by its share in them. */
function pullsOf({ weld, triangles }: Coarse, places: Float32Array, fine: Float32Array, { triangle, share }: Bound): Float64Array {
  const sum = new Float64Array(places.length),
    all = new Float64Array(weld.length);
  triangle.forEach((t, p) => {
    const [second, third] = [share[p * 2]!, share[p * 2 + 1]!],
      shares = [1 - second - third, second, third],
      corners = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!],
      off = [0, 1, 2].map((c) => shares.reduce((x, w, e) => x - w * places[corners[e]! * 3 + c]!, fine[p * 3 + c]!));
    corners.forEach((corner, e) => {
      all[corner]! += shares[e]!;
      for (let c = 0; c < 3; c++) sum[corner * 3 + c]! += shares[e]! * off[c]!;
    });
  });
  return sum.map((x, k) => x / (all[Math.floor(k / 3)]! || 1));
}
