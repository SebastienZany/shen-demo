/**
 * Owns: a piece of skin laid flat: which of its points lie beside which, where it is sewn to the body, how far every point is
 *   from that seam; how coordinates go over evenly where they cannot be measured ("evenOut"); and two coordinates for every
 *   point by which no triangle lies the wrong way round. What is laid by such coordinates on a smooth surface cannot fold.
 * Does not own: what the coordinates mean (measure-limb.ts, relax-fin.ts).
 */
import type { Sculpture } from './sculpture.ts';
import { dot, type Vec } from '../src/vec.ts';

/** Points are told by their number in `own`; several at one place on the skin by the first of them. */
export interface Net {
  readonly first: readonly number[];
  readonly near: readonly (readonly number[])[];
  /** How much each of these neighbors counts, 1 in all: so that what grows evenly over flat skin is the mean of its neighbors everywhere, however uneven the triangles are (mean value weights: Floater 2003). */
  readonly counts: readonly (readonly number[])[];
  readonly faces: readonly (readonly [number, number, number])[];
  readonly seam: ReadonlySet<number>;
}

export function netOf({ triangles, weld, sculpted }: Sculpture, own: ArrayLike<number>): Net {
  const slot = new Map<number, number>(),
    list = Array.from(own);
  list.forEach((p, i) => {
    if (!slot.has(weld[p]!)) slot.set(weld[p]!, i);
  });
  const near = list.map((): number[] => []),
    counts = list.map((): number[] => []),
    way = (a: number, b: number): Vec => {
      const [p, q] = [list[a]! * 3, list[b]! * 3];
      return [sculpted[q]! - sculpted[p]!, sculpted[q + 1]! - sculpted[p + 1]!, sculpted[q + 2]! - sculpted[p + 2]!];
    },
    faces: [number, number, number][] = [],
    seam = new Set<number>();
  for (let t = 0; t < triangles.length; t += 3) {
    const mine = [slot.get(triangles[t]!), slot.get(triangles[t + 1]!), slot.get(triangles[t + 2]!)].filter((i) => i !== undefined);
    if (mine.length && mine.length < 3) for (const i of mine) seam.add(i);
    if (mine.length < 3 || new Set(mine).size < 3) continue;
    faces.push(mine as [number, number, number]);
    for (let e = 0; e < 3; e++) {
      const [i, j, k] = [mine[e]!, mine[(e + 1) % 3]!, mine[(e + 2) % 3]!],
        [u, v] = [way(i, j), way(i, k)],
        [a, b] = [Math.max(Math.hypot(...u), 1e-3), Math.max(Math.hypot(...v), 1e-3)],
        cosine = Math.min(1, Math.max(-0.999, dot(u, v) / a / b)),
        // tangent of half the angle between the two
        half = Math.sqrt((1 - cosine) / (1 + cosine));
      for (const [other, long] of [
        [j, a],
        [k, b],
      ] as const) {
        const at = near[i]!.indexOf(other);
        if (at >= 0) counts[i]![at]! += half / long;
        else {
          near[i]!.push(other);
          counts[i]!.push(half / long);
        }
      }
    }
  }
  for (const list of counts) {
    const all = list.reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < list.length; k++) list[k]! /= all;
  }
  return { first: list.map((p) => slot.get(weld[p]!)!), near, counts, faces, seam };
}

/** How far every point is from the nearest of these, along the skin, m. */
export function farFrom({ sculpted }: Sculpture, own: ArrayLike<number>, { first, near }: Net, these: Iterable<number>): Float64Array {
  const far = new Float64Array(own.length).fill(Infinity),
    apart = apartIn(sculpted, own);
  let front = [...these].map((i) => first[i]!);
  for (const i of front) far[i] = 0;
  while (front.length) {
    const next = new Set<number>();
    for (const i of front)
      for (const k of near[i]!) {
        const to = far[i]! + apart(i, k);
        if (to >= far[k]!) continue;
        far[k] = to;
        next.add(k);
      }
    front = [...next];
  }
  return Float64Array.from(first, (at) => far[at]!);
}

/** From one point to another in the sculpture, m; both told by their number in `own`. */
const apartIn =
  (places: ArrayLike<number>, own: ArrayLike<number>) =>
  (a: number, b: number): number => {
    const [p, q] = [own[a]! * 3, own[b]! * 3];
    return Math.hypot(places[p]! - places[q]!, places[p + 1]! - places[q + 1]!, places[p + 2]! - places[q + 2]!);
  };

/** Rounds of `evenOut`, and how far each goes beyond the middle: that brings news across the free skin the faster (Young 1954). */
const EVEN_ROUNDS = 250,
  BEYOND = 1.7;

/**
 * Every free point comes to lie in the middle of its neighbors by all these coordinates: from what stays on one side of the
 * free skin they go over evenly to what stays on the other, like a soap film.
 */
export function evenOut({ first, near, counts }: Net, coordinates: readonly Float64Array[], isFree: (i: number) => boolean): void {
  const free = first.flatMap((at, i) => (at !== i || !isFree(i) || !near[i]!.length ? [] : [{ i, list: near[i]!, w: counts[i]! }]));
  for (const u of coordinates) {
    for (let round = 0; round < EVEN_ROUNDS; round++)
      for (const { i, list, w } of free) u[i]! += BEYOND * (list.reduce((sum, k, n) => sum + w[n]! * u[k]!, 0) - u[i]!);
    first.forEach((at, i) => {
      u[i] = u[at]!;
    });
  }
}

/** So many rounds at most; how much of the middle of its neighbors a point takes in one; every so many rounds the neighbors go along, and one ring more of them after every so many: in the end all of them, and what lies in the middle of its neighbors everywhere has nothing turned over (Tutte 1963). */
const ROUNDS = 1200,
  TAKES = 0.7,
  WIDER = 4,
  RING_AFTER = 80;

/**
 * Points of triangles that lie the wrong way round move toward the middle of what lies around them, until none does. `v` may
 * be an angle that closes on itself (`isRound`). `inside`: the triangles of these points are looked at; `stays`: a point that
 * keeps its place. Tells how many are left.
 */
export function untangle(
  { first, near, faces }: Net,
  u: Float64Array,
  v: Float64Array,
  {
    isRound,
    inside,
    stays,
  }: { readonly isRound: boolean; readonly inside: (i: number) => boolean; readonly stays: (i: number) => boolean },
): number {
  const over = (a: number, b: number): number => (isRound ? Math.atan2(Math.sin(v[b]! - v[a]!), Math.cos(v[b]! - v[a]!)) : v[b]! - v[a]!),
    area = ([a, b, c]: readonly [number, number, number]): number => (u[b]! - u[a]!) * over(a, c) - (u[c]! - u[a]!) * over(a, b),
    looked = faces.filter((face) => face.every(inside)),
    sign = Math.sign(looked.reduce((sum, face) => sum + Math.sign(area(face)), 0)) || 1,
    // a sliver is as good as turned over
    least = 1e-3 * median(looked.map((face) => Math.abs(area(face))));
  let left = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const wrong = new Set(looked.filter((face) => area(face) * sign <= least).flat());
    left = wrong.size;
    if (!left) break;
    if (round % WIDER === WIDER - 1)
      for (let ring = 0; ring <= round / RING_AFTER; ring++)
        for (const i of [...wrong]) for (const k of near[i]!) if (inside(k)) wrong.add(k);
    const next = [...wrong].flatMap((i): (readonly [number, number, number])[] => {
      const list = [...near[i]!].filter(inside);
      if (stays(i) || !list.length) return [];
      const mean = list.reduce((sum, k) => sum + u[k]!, 0) / list.length,
        turn = list.reduce((sum, k) => sum + over(i, k), 0) / list.length;
      return [[i, u[i]! + TAKES * (mean - u[i]!), v[i]! + TAKES * turn]];
    });
    for (const [i, a, b] of next) {
      u[i] = a;
      v[i] = b;
    }
  }
  first.forEach((at, i) => {
    u[i] = u[at]!;
    v[i] = v[at]!;
  });
  return left;
}

const median = (list: readonly number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
