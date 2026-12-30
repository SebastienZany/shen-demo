/**
 * Owns: splitting triangles whose edges are too long for the form they lie on, so that fin and limbs can bend smoothly. The
 *   points that were there keep their order and nearly their place; new ones come behind them and lie with them on a smooth
 *   surface: the finer grain of the carving is in the picture of its lines (carving.ts), not in so coarse a mesh.
 * Does not own: how long an edge may be where (relax.ts).
 */
import { INFLUENCES } from './sculpture.ts';

export interface Mesh {
  /** Three numbers a point, m; two and two; eight joints and their weights. */
  readonly points: number[];
  readonly uv: number[];
  readonly layout: number[];
  readonly joints: number[];
  readonly weights: number[];
  /** For every point the first one at the same place. */
  readonly weld: number[];
  index: number[];
  /** For every point the longest edge that may meet there, m; Infinity where nothing is split. */
  readonly longest: number[];
}

const ROUNDS = 5;

export function refine(mesh: Mesh): number {
  const { points, uv, layout, joints, weights, weld, longest } = mesh,
    before = weld.length,
    far = (a: number, b: number): number =>
      Math.hypot(points[a * 3]! - points[b * 3]!, points[a * 3 + 1]! - points[b * 3 + 1]!, points[a * 3 + 2]! - points[b * 3 + 2]!);
  for (let round = 0; round < ROUNDS; round++) {
    const { index } = mesh,
      normal = normalsOf(points, index, weld),
      middle = new Map<string, number>(),
      welded = new Map<string, number>();
    /** The new point between two that lie too far apart, on the round surface through both (Vlachos and others 2001). */
    const between = (a: number, b: number): number => {
      const may = (longest[a]! + longest[b]!) / 2;
      if (!(far(a, b) > may)) return -1;
      const key = a < b ? `${a},${b}` : `${b},${a}`,
        known = middle.get(key);
      if (known !== undefined) return known;
      const p = weld.length,
        A = weld[a]!,
        B = weld[b]!,
        d = [0, 1, 2].map((c) => points[b * 3 + c]! - points[a * 3 + c]!),
        wa = d[0]! * normal[A * 3]! + d[1]! * normal[A * 3 + 1]! + d[2]! * normal[A * 3 + 2]!,
        wb = d[0]! * normal[B * 3]! + d[1]! * normal[B * 3 + 1]! + d[2]! * normal[B * 3 + 2]!;
      for (let c = 0; c < 3; c++)
        points.push((points[a * 3 + c]! + points[b * 3 + c]!) / 2 - (wa * normal[A * 3 + c]! - wb * normal[B * 3 + c]!) / 8);
      for (const list of [uv, layout]) list.push((list[a * 2]! + list[b * 2]!) / 2, (list[a * 2 + 1]! + list[b * 2 + 1]!) / 2);
      const hangs = new Map<number, number>();
      for (const q of [a, b])
        for (let k = 0; k < INFLUENCES; k++) {
          const w = weights[q * INFLUENCES + k]!,
            joint = joints[q * INFLUENCES + k]!;
          if (w) hangs.set(joint, (hangs.get(joint) ?? 0) + w / 2);
        }
      const most = [...hangs].sort((x, y) => y[1] - x[1]).slice(0, INFLUENCES),
        all = most.reduce((sum, [, w]) => sum + w, 0);
      for (let k = 0; k < INFLUENCES; k++) {
        joints.push(most[k]?.[0] ?? 0);
        weights.push((most[k]?.[1] ?? 0) / all);
      }
      const place = A < B ? `${A},${B}` : `${B},${A}`,
        twin = welded.get(place);
      if (twin === undefined) welded.set(place, p);
      weld.push(twin ?? p);
      longest.push(may);
      middle.set(key, p);
      return p;
    };
    const next: number[] = [];
    for (let t = 0; t < index.length; t += 3) {
      const three = [index[t]!, index[t + 1]!, index[t + 2]!],
        mid = [0, 1, 2].map((e) => between(three[e]!, three[(e + 1) % 3]!)),
        many = mid.filter((m) => m >= 0).length;
      if (many === 0) next.push(...three);
      else if (many === 3)
        next.push(three[0]!, mid[0]!, mid[2]!, mid[0]!, three[1]!, mid[1]!, mid[2]!, mid[1]!, three[2]!, mid[0]!, mid[1]!, mid[2]!);
      else if (many === 1) {
        const e = mid.findIndex((m) => m >= 0),
          a = three[e]!,
          b = three[(e + 1) % 3]!,
          c = three[(e + 2) % 3]!;
        next.push(a, mid[e]!, c, mid[e]!, b, c);
      } else {
        // two edges: cut off the corner between them, halve the rest along its shorter diagonal
        const e = mid.findIndex((m) => m < 0),
          a = three[e]!,
          b = three[(e + 1) % 3]!,
          c = three[(e + 2) % 3]!,
          bc = mid[(e + 1) % 3]!,
          ca = mid[(e + 2) % 3]!;
        next.push(bc, c, ca);
        if (far(a, bc) < far(b, ca)) next.push(a, b, bc, a, bc, ca);
        else next.push(a, b, ca, b, bc, ca);
      }
    }
    if (next.length === index.length) break;
    mesh.index = next;
  }
  settle(mesh, before);
  return weld.length - before;
}

/** Rounds in which the points settle; after so many the direction of the skin is told anew. How firmly the old points are held where they were: waves shorter than two of his triangles go, longer ones stay. */
const SETTLES = 120,
  LOOKS_AGAIN = 20,
  HELD = 1,
  /** Half the greatest stiffness that any wave on such a net can have: with it no round swings beyond its place. */
  STEADY = 2.1;

/**
 * Where skin shall bend smoothly, new points settle where the skin through the old ones bends the least: across it only, so
 * that they keep their place on it (fairing by the square of the umbrella: Kobbelt and others 1998). The old points give way
 * a little: each alone is no truer than its triangles are wide, and a surface forced through all of them shows them as dents.
 */
function settle({ points, weld, index, longest }: Mesh, before: number): void {
  const near = new Map<number, Set<number>>();
  for (let t = 0; t < index.length; t += 3) {
    const three = [weld[index[t]!]!, weld[index[t + 1]!]!, weld[index[t + 2]!]!];
    for (const a of three)
      for (const b of three)
        if (a !== b) {
          const list = near.get(a) ?? new Set<number>();
          near.set(a, list.add(b));
        }
  }
  const free = [...near.keys()].filter((p) => longest[p]! < Infinity),
    was = points.slice(),
    /** The neighbors of a point, the nearer ones counting more. */
    lists = new Map(
      [...near].map(([p, list]) => {
        const w = [...list].map((q) => 1 / Math.max(Math.hypot(...[0, 1, 2].map((c) => was[p * 3 + c]! - was[q * 3 + c]!)), 0.1)),
          all = w.reduce((a, b) => a + b, 0);
        return [p, [...list].map((q, k) => [q, w[k]! / all] as const)];
      }),
    ),
    ring = new Set(free.flatMap((p) => [p, ...lists.get(p)!.map(([q]) => q)])),
    off = new Map<number, number[]>();
  let normal = normalsOf(points, index, weld);
  for (let round = 0; round < SETTLES; round++) {
    if (round && round % LOOKS_AGAIN === 0) normal = normalsOf(points, index, weld);
    for (const p of ring) {
      const list = lists.get(p)!;
      off.set(
        p,
        [0, 1, 2].map((c) => list.reduce((sum, [q, w]) => sum + w * points[q * 3 + c]!, 0) - points[p * 3 + c]!),
      );
    }
    for (const p of free) {
      const list = lists.get(p)!,
        held = p < before ? HELD : 0;
      let along = 0;
      for (let c = 0; c < 3; c++)
        along +=
          normal[p * 3 + c]! *
          (list.reduce((sum, [q, w]) => sum + w * off.get(q)![c]!, 0) - off.get(p)![c]! + held * (points[p * 3 + c]! - was[p * 3 + c]!));
      for (let c = 0; c < 3; c++) points[p * 3 + c]! -= (normal[p * 3 + c]! * along) / (STEADY + held);
    }
  }
  // points at the same place stay at the same place
  weld.forEach((first, p) => {
    for (let c = 0; c < 3; c++) points[p * 3 + c] = points[first * 3 + c]!;
  });
}

/** Direction of the skin at every welded point, larger triangles counting more. */
export function normalsOf(points: ArrayLike<number>, index: ArrayLike<number>, weld: ArrayLike<number>): Float64Array {
  const sum = new Float64Array(points.length);
  for (let t = 0; t < index.length; t += 3) {
    const a = weld[index[t]!]! * 3,
      b = weld[index[t + 1]!]! * 3,
      c = weld[index[t + 2]!]! * 3,
      ux = points[b]! - points[a]!,
      uy = points[b + 1]! - points[a + 1]!,
      uz = points[b + 2]! - points[a + 2]!,
      vx = points[c]! - points[a]!,
      vy = points[c + 1]! - points[a + 1]!,
      vz = points[c + 2]! - points[a + 2]!;
    for (const p of [a, b, c]) {
      sum[p]! += uy * vz - uz * vy;
      sum[p + 1]! += uz * vx - ux * vz;
      sum[p + 2]! += ux * vy - uy * vx;
    }
  }
  for (let p = 0; p < sum.length; p += 3) {
    const l = Math.hypot(sum[p]!, sum[p + 1]!, sum[p + 2]!) || 1;
    sum[p]! /= l;
    sum[p + 1]! /= l;
    sum[p + 2]! /= l;
  }
  return sum;
}
