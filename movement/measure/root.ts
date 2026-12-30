/**
 * Owns: where his body ends and his fin begins, measured on the sculpture: on the way in from the rim the first place where the
 *   flesh is thicker than any blade. The joints of the old rig stand only somewhere near it, at the tail 30 m too far out.
 * Does not own: the surface that is laid through these places (fit.ts), how the fin bends from there on.
 */
import { fitFin, type FinSurface } from './fit.ts';
import { sculptureOf, type Parts, type Sculpture } from './sculpture.ts';
import { dot, plus, type Vec } from '../src/vec.ts';

/** Thicker than this is body, m. */
const BODY_M = 55;
/** So far around the old root it is looked for, out and in, step by step, m; and the places found are seen through a window this wide along the root. */
const OUT_M = 44,
  IN_M = -70,
  STEP_M = 2,
  WINDOW_M = 30;
/** The skin of a ray lies within so far of it, m; triangles that seem to reach over more of the root than this lie elsewhere. */
const NEAR_M = 160,
  FAR_APART_M = 60;

/** The rig's roots of the rays, each moved along its ray to where the fin begins. */
export function rooted(parts: Parts): Parts {
  const body = sculptureOf(parts),
    fin = fitFin(body),
    begins = beginsOf(body, fin),
    jointPlace = { ...parts.jointPlace };
  for (const { rays } of parts.fins)
    for (const [joint] of rays) {
      const name = joint! in jointPlace ? joint! : `DEF_${joint}`,
        s = nearest(fin, jointPlace[name]!);
      jointPlace[name] = placeAt(fin, s, readAlong(fin, begins, s));
    }
  return { ...parts, jointPlace };
}

/** Per ray of the net: so far out from the old root the fin begins, m. */
export function beginsOf({ position, triangles }: Sculpture, fin: FinSurface): Float64Array {
  const { grid } = fin,
    rays = grid.lean.length,
    steps = Math.round((OUT_M - IN_M) / STEP_M) + 1,
    over = new Float64Array(rays * steps).fill(Infinity),
    under = over.slice(),
    along = alongOf(position, fin);
  /** Every cut of a triangle with the plane of a ray, told by the ray: out along it, and off it. */
  for (let t = 0; t < triangles.length; t += 3) {
    const three = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!],
      s = three.map((p) => along[p]!),
      [low, high] = [Math.min(...s), Math.max(...s)];
    if (!(high - low < FAR_APART_M)) continue;
    for (let i = Math.max(0, Math.ceil((low - grid.s0) / grid.ds)); i < rays && grid.s0 + i * grid.ds <= high; i++) {
      const at = grid.s0 + i * grid.ds,
        plane = fin.planeAt(at),
        [c, d] = [Math.cos(grid.lean[i]!), Math.sin(grid.lean[i]!)],
        root = [grid.footOut[i]! - grid.r0 * c, grid.footUp[i]! - grid.r0 * d] as const,
        cut: (readonly [number, number])[] = [];
      for (let e = 0; e < 3; e++) {
        const [a, b] = [e, (e + 1) % 3];
        if (s[a]! < at === s[b]! < at) continue;
        const f = (at - s[a]!) / (s[b]! - s[a]!),
          [p, q] = [three[a]! * 3, three[b]! * 3],
          away: Vec = [0, 1, 2].map((k) => position[p + k]! + f * (position[q + k]! - position[p + k]!) - plane.at[k]!) as unknown as Vec,
          [out, up] = [dot(away, plane.out) - root[0], dot(away, plane.up) - root[1]];
        cut.push([out * c + up * d, up * c - out * d]);
      }
      if (cut.length < 2 || Math.hypot(...cut[0]!) > NEAR_M) continue;
      const [[ax, ay], [bx, by]] = cut as [readonly [number, number], readonly [number, number]];
      for (let k = Math.max(0, Math.ceil((Math.min(ax, bx) - IN_M) / STEP_M)); k < steps && IN_M + k * STEP_M < Math.max(ax, bx); k++) {
        const y = ay + ((IN_M + k * STEP_M - ax) / (bx - ax)) * (by - ay),
          side = y > 0 ? over : under;
        side[i * steps + k] = Math.min(side[i * steps + k]!, Math.abs(y));
      }
    }
  }
  const found = Float64Array.from({ length: rays }, (_, i) => {
    for (let k = steps - 1; k >= 0; k--) {
      const thick = over[i * steps + k]! + under[i * steps + k]!;
      // where the outermost place looked at is no blade there is no fin
      if (k === steps - 1 && !(thick < BODY_M)) return NaN;
      if (thick > BODY_M) return IN_M + k * STEP_M;
    }
    return NaN;
  });
  // one ray alone can be mistaken, at the front edge or beside a horn: the middle one of those around it counts
  const near = Math.round(WINDOW_M / grid.ds),
    middle = found.map((_, i) => {
      const list = found
        .subarray(Math.max(0, i - near), i + near + 1)
        .filter((x) => !Number.isNaN(x))
        .sort();
      return list[list.length >> 1] ?? NaN;
    });
  return middle.map((_, i) => {
    let sum = 0,
      all = 0;
    middle.forEach((x, k) => {
      if (Number.isNaN(x)) return;
      const w = Math.exp(-0.5 * (((k - i) * grid.ds) / WINDOW_M) ** 2);
      sum += w * x;
      all += w;
    });
    return sum / all;
  });
}

/** Which plane goes through every point near the fin, m along the root; NaN elsewhere. */
function alongOf(position: ArrayLike<number>, { skin }: FinSurface): Float32Array {
  const along = new Float32Array(position.length / 3).fill(NaN);
  skin.point.forEach((p, k) => {
    along[p] = skin.s[k]!;
  });
  return along;
}

/** The place along the root whose plane goes through a place near it, m. */
function nearest(fin: FinSurface, place: Vec): number {
  let best = 0,
    least = Infinity;
  for (let s = fin.beginM; s <= fin.endM; s++) {
    const far = Math.hypot(...plus(place, placeAt(fin, s, 0), -1));
    if (far < least) [best, least] = [s, far];
  }
  return best;
}
/** A place so far out on the ray at s. */
function placeAt(fin: FinSurface, s: number, out: number): Vec {
  const { grid } = fin,
    lean = readAlong(fin, grid.lean, s),
    plane = fin.planeAt(s),
    r = out - grid.r0;
  return plus(
    plus(plane.at, plane.out, readAlong(fin, grid.footOut, s) + r * Math.cos(lean)),
    plane.up,
    readAlong(fin, grid.footUp, s) + r * Math.sin(lean),
  );
}
function readAlong({ grid }: FinSurface, list: ArrayLike<number>, s: number): number {
  const u = Math.min(Math.max((s - grid.s0) / grid.ds, 0), list.length - 1.001),
    i = Math.floor(u);
  return list[i]! + (u - i) * (list[i + 1]! - list[i]!);
}
