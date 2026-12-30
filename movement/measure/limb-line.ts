/**
 * Owns: the line through the middle of a limb, found on its skin alone: all skin equally far from the tip, along the skin,
 *   is a ring, and its middle lies on the line.
 * Does not own: which skin belongs to a limb, what is made of the line (measure-limb.ts).
 */
import type { Vec } from '../src/vec.ts';

/** From ring to ring, m: some triangles of his mesh. Each counts skin up to its neighbors. */
const RING_M = 10;
/** Where so much of a ring lies at the seam to the body, it is torn: before that the line begins. */
const TORN = 0.1;
/** The line is seen through a soft window as long as the limb is thick there, times this: his curls stay, the grain of the mesh goes. */
const SEEN = 1;

/** A skin of triangles; points at one place are one point. */
interface Skin {
  readonly position: ArrayLike<number>;
  readonly triangles: Uint32Array;
}
interface Ring {
  readonly at: Vec;
  /** How far its skin is from its middle, on average. */
  readonly thick: number;
}

/** From root to tip by points at equal steps, m; none when it is too short to have more than one ring. `own`: the points of the limb; `count`: steps. */
export function middleLine(skin: Skin, own: readonly number[], count: number): Vec[] {
  const rings = ringsOf(skin, own),
    run = [0];
  if (rings.length < 2) return [];
  for (let k = 1; k < rings.length; k++) run.push(run[k - 1]! + Math.hypot(...rings[k]!.at.map((x, c) => x - rings[k - 1]!.at[c]!)));
  const all = run.at(-1)!;
  /** Place and thickness so far along. */
  const read = (s: number): readonly [number, number, number, number] => {
    const x = Math.min(Math.max(s, 0), all),
      k = Math.max(run.findIndex((r) => r >= x) - 1, 0),
      f = (x - run[k]!) / (run[k + 1]! - run[k]!),
      [a, b] = [rings[k]!, rings[k + 1]!];
    return [0, 1, 2, 3].map((c) => {
      const from = c < 3 ? a.at[c]! : a.thick;
      return from + f * ((c < 3 ? b.at[c]! : b.thick) - from);
    }) as unknown as readonly [number, number, number, number];
  };
  return Array.from({ length: count + 1 }, (_, k) => {
    const s = (all * k) / count,
      // at both ends the window closes, so that they stay where they are
      reach = Math.min(SEEN * read(s)[3], s / 2, (all - s) / 2),
      sum: [number, number, number] = [0, 0, 0];
    let w = 0;
    for (let d = -2; d <= 2; d += 0.25) {
      const g = Math.exp(-0.5 * d * d),
        p = read(s + d * reach);
      w += g;
      for (const c of [0, 1, 2] as const) sum[c] += g * p[c];
    }
    return [sum[0] / w, sum[1] / w, sum[2] / w];
  });
}

/** From root to tip. */
function ringsOf({ position, triangles }: Skin, own: readonly number[]): Ring[] {
  const near = new Map<number, number[]>(own.map((p) => [p, []])),
    seam = new Set<number>(),
    faces: number[][] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const three = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!],
      inside = three.filter((p) => near.has(p));
    if (inside.length === 3) {
      faces.push(three);
      for (const p of three) near.get(p)!.push(...three.filter((q) => q !== p));
    } else for (const p of inside) seam.add(p);
  }
  const placeOf = (p: number): Vec => [position[p * 3]!, position[p * 3 + 1]!, position[p * 3 + 2]!],
    apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  /** How far every point is from the nearest of these, along the skin. */
  const farFrom = (starts: Iterable<number>): Map<number, number> => {
    const far = new Map([...starts].map((p) => [p, 0]));
    let front = [...far.keys()];
    while (front.length) {
      const next = new Set<number>();
      for (const p of front)
        for (const q of near.get(p)!) {
          const to = far.get(p)! + apart(placeOf(p), placeOf(q));
          if (to >= (far.get(q) ?? Infinity)) continue;
          far.set(q, to);
          next.add(q);
        }
      front = [...next];
    }
    return far;
  };
  const tip = [...farFrom(seam)].reduce((most, one) => (one[1] > most[1] ? one : most))[0],
    far = farFrom([tip]),
    // a triangle that is longer than a ring is wide is told by pieces of it
    skin = faces.flatMap((three) => {
      const [a, b, c] = three.map(placeOf) as [Vec, Vec, Vec],
        fars = three.map((p) => far.get(p) ?? Infinity),
        n = Math.ceil(Math.max(apart(a, b), apart(b, c), apart(c, a)) / (RING_M / 2)),
        area = areaOf(a, b, c) / n / n,
        piece = (v: number, w: number): { three: number[]; far: number; at: Vec; area: number } => ({
          three,
          far: (1 - v - w) * fars[0]! + v * fars[1]! + w * fars[2]!,
          at: [0, 1, 2].map((k) => (1 - v - w) * a[k]! + v * b[k]! + w * c[k]!) as unknown as Vec,
          area,
        }),
        pieces = [];
      for (let i = 0; i < n; i++)
        for (let j = 0; i + j < n; j++) {
          pieces.push(piece((i + 1 / 3) / n, (j + 1 / 3) / n));
          if (i + j < n - 1) pieces.push(piece((i + 2 / 3) / n, (j + 2 / 3) / n));
        }
      return pieces;
    }),
    // the limb ends in the middle of the skin around its farthest point
    cap = skin.filter((one) => one.far < RING_M / 2),
    all = cap.reduce((sum, one) => sum + one.area, 0),
    out: Ring[] = [
      {
        at: all ? ([0, 1, 2].map((k) => cap.reduce((sum, one) => sum + one.area * one.at[k]!, 0) / all) as unknown as Vec) : placeOf(tip),
        thick: 0,
      },
    ];
  // from the tip on, each ring is the skin of its band that hangs together with the ring before: a horn beside the root is not in it
  let before = new Set([tip]);
  for (let k = 1; ; k++) {
    const band = skin.filter((one) => Math.abs(one.far / RING_M - k) < 1),
      ring = new Set<(typeof band)[number]>(),
      now = new Set(before);
    for (let grown = true; grown; ) {
      grown = false;
      for (const one of band) {
        if (ring.has(one) || !one.three.some((p) => now.has(p))) continue;
        ring.add(one);
        for (const p of one.three) now.add(p);
        grown = true;
      }
    }
    const points = new Set([...ring].flatMap(({ three }) => three));
    if (!ring.size || [...points].filter((p) => seam.has(p)).length > TORN * points.size) return out.reverse();
    const w = [...ring].map((one) => one.area * (1 - Math.abs(one.far / RING_M - k))),
      all = w.reduce((a, b) => a + b, 0),
      mean = (of: (one: (typeof band)[number]) => number): number => [...ring].reduce((sum, one, i) => sum + w[i]! * of(one), 0) / all,
      at: Vec = [mean((one) => one.at[0]), mean((one) => one.at[1]), mean((one) => one.at[2])];
    out.push({ at, thick: mean((one) => apart(one.at, at)) });
    before = points;
  }
}

function areaOf(a: Vec, b: Vec, c: Vec): number {
  const [u0, u1, u2, v0, v1, v2] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  return Math.hypot(u1 * v2 - u2 * v1, u2 * v0 - u0 * v2, u0 * v1 - u1 * v0) / 2;
}
