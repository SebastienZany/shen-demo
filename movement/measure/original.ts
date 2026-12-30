/**
 * Owns: Huang's fine original (an OBJ file out of ZBrush, 1.4 million points) beside the coarser mesh that games and the core
 *   work with: reading it, and which place on the coarse skin every fine point has. Whatever the coarse skin does, the fine
 *   one goes along with it, with its turn and its stretch: so all that he carved stays, however fine.
 * Does not own: what the coarse skin does (relax.ts, ../src/coat.ts).
 */
import { readFileSync } from 'node:fs';
import { normalsOf } from './refine.ts';
import { cross, dot, plus, type Vec } from '../src/vec.ts';

/** His units a meter. */
const METERS = 400;

export interface Original {
  /** Three numbers a point, m; three points a triangle (a square of his is two, one behind the other). */
  readonly points: Float32Array;
  readonly triangles: Uint32Array;
}

/** Reads points and faces of an OBJ file; everything else in it is left aside. */
export function readOriginal(file: string | URL): Original {
  const bytes = readFileSync(file),
    points: number[] = [],
    triangles: number[] = [];
  const POINT = 118,
    FACE = 102,
    SPACE = 32,
    NEW_LINE = 10;
  for (let at = 0; at < bytes.length; ) {
    const found = bytes.indexOf(NEW_LINE, at),
      end = found < 0 ? bytes.length : found,
      kind = bytes[at + 1] === SPACE ? bytes[at] : 0;
    if (kind === POINT || kind === FACE) {
      const words = bytes
        .toString('latin1', at + 2, end)
        .trim()
        .split(/\s+/);
      if (kind === POINT) for (const word of words.slice(0, 3)) points.push(Number(word) * METERS);
      else {
        const corners = words.map((word) => Number.parseInt(word, 10) - 1);
        for (let k = 2; k < corners.length; k++) triangles.push(corners[0]!, corners[k - 1]!, corners[k]!);
      }
    }
    at = end + 1;
  }
  if (!points.length || !points.every(Number.isFinite)) throw new Error(`${String(file)}: this is no OBJ file with points`);
  return { points: Float32Array.from(points), triangles: Uint32Array.from(triangles) };
}

/** A skin of triangles: `weld` tells for every point the first one at the same place. */
export interface Coarse {
  readonly index: Uint32Array;
  readonly weld: Uint32Array;
  readonly triangles: Uint32Array;
}
/** For every fine point the coarse triangle that it lies on (its first corner in the list), and the shares of its second and third corner. */
export interface Bound {
  readonly triangle: Uint32Array;
  readonly share: Float32Array;
}

/** Coarse triangles are looked up in cells so wide, m, and count as near within so much. */
const CELL_M = 14,
  NEAR_M = 5,
  ASIDE_M = 8,
  CELLS = 400;

/**
 * The place on the coarse skin that is nearest to every point. `outside`: which way the fine skin looks there. A triangle that
 * looks another way counts as farther off, by as much as ASIDE_M when it looks the opposite one: so no point on a thin claw
 * rides on the skin of its other side, and none on a triangle as thin as a thread, whose direction means nothing.
 * `anywhere`: a point that lies far from all skin, of something that was joined to him, takes the corner nearest to it; else it is refused.
 */
export function bind(points: Float32Array, coarse: Coarse, places: ArrayLike<number>, outside: ArrayLike<number>, anywhere = false): Bound {
  const { triangles } = coarse;
  const cells = new Map<number, number[]>(),
    keyOf = (x: number, y: number, z: number): number => ((x + CELLS / 2) * CELLS + y + CELLS / 2) * CELLS + z + CELLS / 2,
    cellOf = (x: number): number => Math.floor(x / CELL_M);
  for (let t = 0; t < triangles.length; t += 3) {
    const side = (c: number, pick: (...x: number[]) => number): number =>
        pick(places[triangles[t]! * 3 + c]!, places[triangles[t + 1]! * 3 + c]!, places[triangles[t + 2]! * 3 + c]!),
      lo = [0, 1, 2].map((c) => cellOf(side(c, Math.min) - NEAR_M)),
      hi = [0, 1, 2].map((c) => cellOf(side(c, Math.max) + NEAR_M));
    for (let x = lo[0]!; x <= hi[0]!; x++)
      for (let y = lo[1]!; y <= hi[1]!; y++)
        for (let z = lo[2]!; z <= hi[2]!; z++) {
          const key = keyOf(x, y, z),
            list = cells.get(key);
          if (list) list.push(t);
          else cells.set(key, [t]);
        }
  }
  const looks = directionsOf(coarse, places),
    count = points.length / 3,
    triangle = new Uint32Array(count),
    share = new Float32Array(count * 2);
  for (let p = 0; p < count; p++) {
    const x = points[p * 3]!,
      y = points[p * 3 + 1]!,
      z = points[p * 3 + 2]!;
    let best = Infinity;
    // where nothing is in reach (the finest tips go on beyond the coarse ones) it is looked for ever farther out
    for (let wide = 0; best === Infinity && wide < 12; wide++)
      for (let i = -wide; i <= wide; i++)
        for (let j = -wide; j <= wide; j++)
          for (let k = -wide; k <= wide; k++) {
            if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== wide) continue;
            for (const t of cells.get(keyOf(cellOf(x) + i, cellOf(y) + j, cellOf(z) + k)) ?? []) {
              // the worst of its own direction and those of its corners counts
              let alike = 1;
              for (let k = t * 4; k < t * 4 + 12; k += 3)
                alike = Math.min(
                  alike,
                  looks[k]! * outside[p * 3]! + looks[k + 1]! * outside[p * 3 + 1]! + looks[k + 2]! * outside[p * 3 + 2]!,
                );
              const far =
                onTriangle(places, triangles[t]! * 3, triangles[t + 1]! * 3, triangles[t + 2]! * 3, x, y, z) +
                ((1 - alike) * (ASIDE_M / 2)) ** 2;
              if (far >= best) continue;
              best = far;
              triangle[p] = t;
              share[p * 2] = SHARES[0]!;
              share[p * 2 + 1] = SHARES[1]!;
            }
          }
    if (best < Infinity) continue;
    if (!anywhere) throw new Error(`The fine original has a point far from the coarse one: ${x}, ${y}, ${z}`);
    for (let k = 0; k < triangles.length; k++) {
      const q = triangles[k]! * 3,
        far = (places[q]! - x) ** 2 + (places[q + 1]! - y) ** 2 + (places[q + 2]! - z) ** 2;
      if (far >= best) continue;
      best = far;
      triangle[p] = k - (k % 3);
      share[p * 2] = Number(k % 3 === 1);
      share[p * 2 + 1] = Number(k % 3 === 2);
    }
  }
  return { triangle, share };
}

/**
 * The same for points that shall ride along when the coarse skin takes another form: each on the place that lies straight under it,
 * by the direction of the skin, which turns evenly from corner to corner. Outside of a sharp edge of the coarse skin the nearest
 * place is the edge itself for a whole strip of points: laid flat they would all lie on each other in one ridge. Where no such
 * place is near, the nearest one stays.
 */
export function bindUpright(
  points: Float32Array,
  coarse: Coarse,
  places: ArrayLike<number>,
  outside: ArrayLike<number>,
  anywhere = false,
): Bound {
  const bound = bind(points, coarse, places, outside, anywhere);
  straightUnder(points, coarse, places, bound);
  return bound;
}

/** In so many rounds the foot under a point is found, over the edges of so many triangles; so near counts as found, m. */
const FOOT_ROUNDS = 10,
  FOOT_HOPS = 8,
  FOOT_M = 1e-4;
/** A foot is no farther from its point than so many times the nearest place of the skin, and so much, m. */
const FOOT_FAR = 1.6,
  FOOT_FAR_M = 0.3;
/** Moves the feet of all points from the nearest place to the one straight under them, where there is one near: see `bindUpright`. */
function straightUnder(
  points: Float32Array,
  { index, weld, triangles }: Coarse,
  places: ArrayLike<number>,
  { triangle, share }: Bound,
): void {
  const normal = normalsOf(places, index, weld),
    count = weld.length,
    /** The triangles on both sides of an edge, by its ends. */
    beside = new Map<number, number[]>(),
    keyOf = (p: number, q: number): number => Math.min(weld[p]!, weld[q]!) * count + Math.max(weld[p]!, weld[q]!);
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const key = keyOf(triangles[t + e]!, triangles[t + ((e + 1) % 3)]!),
        two = beside.get(key);
      if (two) two.push(t);
      else beside.set(key, [t]);
    }
  for (let p = 0; p < points.length / 3; p++) {
    const x = points[p * 3]!,
      y = points[p * 3 + 1]!,
      z = points[p * 3 + 2]!,
      seen: number[] = [];
    let t = triangle[p]!;
    const nearest = Math.sqrt(onTriangle(places, triangles[t]! * 3, triangles[t + 1]! * 3, triangles[t + 2]! * 3, x, y, z));
    for (let hop = 0; hop < FOOT_HOPS; hop++) {
      seen.push(t);
      const [a, b, c] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
      if (!footIn(places, normal, a, b, c, x, y, z)) break;
      const [second, third, high] = [FOOT[0]!, FOOT[1]!, FOOT[2]!],
        first = 1 - second - third;
      if (Math.min(first, second, third) >= -FOOT_M) {
        if (Math.abs(high) > FOOT_FAR * nearest + FOOT_FAR_M) break;
        triangle[p] = t;
        share[p * 2] = Math.max(0, second);
        share[p * 2 + 1] = Math.max(0, third);
        break;
      }
      // it lies beyond the edge across from the corner that has the least of it
      const [from, to] = first <= second && first <= third ? [b, c] : second <= third ? [a, c] : [a, b],
        next = beside.get(keyOf(from, to))!.find((one) => !seen.includes(one));
      if (next === undefined) break;
      t = next;
    }
  }
}
/** Where in a triangle a point stands straight on the skin: the shares of the second and the third corner and how high it stands, m, into FOOT. False when there is no such place around. */
function footIn(
  places: ArrayLike<number>,
  normal: Float64Array,
  a: number,
  b: number,
  c: number,
  x: number,
  y: number,
  z: number,
): boolean {
  const at = (list: ArrayLike<number>, p: number): Vec => [list[p * 3]!, list[p * 3 + 1]!, list[p * 3 + 2]!],
    [A, u, v] = [at(places, a), plus(at(places, b), at(places, a), -1), plus(at(places, c), at(places, a), -1)],
    [n, nu, nv] = [at(normal, a), plus(at(normal, b), at(normal, a), -1), plus(at(normal, c), at(normal, a), -1)],
    way = plus([x, y, z], A, -1);
  onTriangle(places, a * 3, b * 3, c * 3, x, y, z);
  let [s, t] = [SHARES[0]!, SHARES[1]!],
    high = dot(plus(plus(way, u, -s), v, -t), plus(plus(n, nu, s), nv, t));
  for (let round = 0; round < FOOT_ROUNDS; round++) {
    const looks = plus(plus(n, nu, s), nv, t),
      off = plus(plus(plus(way, u, -s), v, -t), looks, -high),
      [ds, dt] = [plus(u, nu, high), plus(v, nv, high)],
      across = cross(dt, looks),
      size = dot(ds, across);
    if (Math.hypot(...off) < FOOT_M) {
      FOOT.set([s, t, high]);
      return true;
    }
    if (!(Math.abs(size) > 1e-9)) return false;
    s += dot(off, across) / size;
    t += dot(ds, cross(off, looks)) / size;
    high += dot(ds, cross(dt, off)) / size;
    if (!(Math.abs(s) < 4 && Math.abs(t) < 4)) return false;
  }
  return false;
}
const FOOT = new Float64Array(3);

/** Four directions a triangle, each of length 1: its own, and those of the skin at its corners. */
function directionsOf({ index, weld, triangles }: Coarse, places: ArrayLike<number>): Float32Array {
  const out = new Float32Array(triangles.length * 4),
    normal = normalsOf(places, index, weld);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]! * 3, triangles[t + 1]! * 3, triangles[t + 2]! * 3],
      [ux, uy, uz] = [0, 1, 2].map((k) => places[b + k]! - places[a + k]!) as [number, number, number],
      [vx, vy, vz] = [0, 1, 2].map((k) => places[c + k]! - places[a + k]!) as [number, number, number];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx],
      size = Math.hypot(x, y, z) || 1;
    out.set([x / size, y / size, z / size], t * 4);
    [a, b, c].forEach((corner, k) => {
      for (let d = 0; d < 3; d++) out[t * 4 + 3 + k * 3 + d] = normal[corner + d]!;
    });
  }
  return out;
}

/** The square of the way from a place to a triangle; the shares of its second and third corner in the nearest place into SHARES. */
function onTriangle(places: ArrayLike<number>, a: number, b: number, c: number, x: number, y: number, z: number): number {
  const ux = places[b]! - places[a]!,
    uy = places[b + 1]! - places[a + 1]!,
    uz = places[b + 2]! - places[a + 2]!,
    vx = places[c]! - places[a]!,
    vy = places[c + 1]! - places[a + 1]!,
    vz = places[c + 2]! - places[a + 2]!,
    dx = x - places[a]!,
    dy = y - places[a + 1]!,
    dz = z - places[a + 2]!,
    uu = ux * ux + uy * uy + uz * uz,
    uv = ux * vx + uy * vy + uz * vz,
    vv = vx * vx + vy * vy + vz * vz,
    du = dx * ux + dy * uy + dz * uz,
    dv = dx * vx + dy * vy + dz * vz,
    flat = uu * vv - uv * uv,
    farFrom = (p: number, q: number): number => (dx - p * ux - q * vx) ** 2 + (dy - p * uy - q * vy) ** 2 + (dz - p * uz - q * vz) ** 2,
    p = (vv * du - uv * dv) / flat,
    q = (uu * dv - uv * du) / flat;
  if (flat > 1e-12 && p >= 0 && q >= 0 && p + q <= 1) {
    SHARES[0] = p;
    SHARES[1] = q;
    return farFrom(p, q);
  }
  // the nearest place lies on an edge
  let best = Infinity;
  const within = (f: number): number => Math.min(1, Math.max(0, f)),
    f = within((dv - du + uu - uv) / (uu - 2 * uv + vv || 1));
  for (const [s, r] of [
    [within(du / (uu || 1)), 0],
    [0, within(dv / (vv || 1))],
    [1 - f, f],
  ] as const) {
    const far = farFrom(s, r);
    if (far >= best) continue;
    best = far;
    SHARES[0] = s;
    SHARES[1] = r;
  }
  return best;
}
const SHARES = new Float64Array(2);

/** Numbers of the coarse skin, one a point, told at the places of the fine one. */
export function toldAlong({ triangle, share }: Bound, { triangles }: Coarse, list: ArrayLike<number>): Float32Array {
  return Float32Array.from(triangle, (t, p) => {
    const [b, c] = [share[p * 2]!, share[p * 2 + 1]!];
    return (1 - b - c) * list[triangles[t]!]! + b * list[triangles[t + 1]!]! + c * list[triangles[t + 2]!]!;
  });
}

/**
 * Points go along with the coarse skin on its way `from` one form `to` another: every corner of a triangle tells how the skin
 * around it turns and stretches, and a point listens to the three by its shares. Where the skin bends, the way from a corner to
 * the point begins as the corner tells it and ends otherwise. All of it told by the corner goes as much too far out as the
 * straight way between the corners goes too far in; so the corner is asked only for the half that is nearer to the point, and
 * a round skin comes out round and not as a row of small bulges.
 */
export function carryAlong(
  points: Float32Array,
  { triangle, share }: Bound,
  { index, weld, triangles }: Coarse,
  from: ArrayLike<number>,
  to: ArrayLike<number>,
): Float32Array {
  const maps = mapsOf({ index, weld, triangles }, from, to),
    out = new Float32Array(points.length);
  for (let p = 0; p < points.length / 3; p++) {
    const t = triangle[p]!,
      second = share[p * 2]!,
      third = share[p * 2 + 1]!,
      /** The place on the triangle under the point. */
      [fx, fy, fz] = [0, 1, 2].map(
        (c) =>
          (1 - second - third) * from[triangles[t]! * 3 + c]! +
          second * from[triangles[t + 1]! * 3 + c]! +
          third * from[triangles[t + 2]! * 3 + c]!,
      ) as [number, number, number];
    for (let e = 0; e < 3; e++) {
      const corner = triangles[t + e]!,
        o = corner * 3,
        g = corner * 9,
        w = e === 0 ? 1 - second - third : e === 1 ? second : third,
        dx = points[p * 3]! - (from[o]! + fx) / 2,
        dy = points[p * 3 + 1]! - (from[o + 1]! + fy) / 2,
        dz = points[p * 3 + 2]! - (from[o + 2]! + fz) / 2;
      for (let r = 0; r < 3; r++)
        out[p * 3 + r]! += w * (to[o + r]! + maps[g + r * 3]! * dx + maps[g + r * 3 + 1]! * dy + maps[g + r * 3 + 2]! * dz);
    }
  }
  return out;
}

/** For every point of the coarse skin the matrix by which the ways to its neighbors and its normal go over from one form to the other, as near as one matrix can. */
export function mapsOf({ index, weld, triangles }: Coarse, from: ArrayLike<number>, to: ArrayLike<number>): Float64Array {
  const count = weld.length,
    before = normalsOf(from, index, weld),
    after = normalsOf(to, index, weld),
    pairs = new Float64Array(count * 9),
    squares = new Float64Array(count * 6),
    size = new Float64Array(count),
    out = new Float64Array(count * 9);
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const p = triangles[t + e]!,
        q = triangles[t + ((e + 1) % 3)]!;
      for (const [a, b] of [
        [p, q],
        [q, p],
      ] as const) {
        const x = from[b * 3]! - from[a * 3]!,
          y = from[b * 3 + 1]! - from[a * 3 + 1]!,
          z = from[b * 3 + 2]! - from[a * 3 + 2]!,
          w = 1 / (x * x + y * y + z * z + 1e-6);
        for (let r = 0; r < 3; r++) {
          const way = w * (to[b * 3 + r]! - to[a * 3 + r]!);
          pairs[a * 9 + r * 3]! += way * x;
          pairs[a * 9 + r * 3 + 1]! += way * y;
          pairs[a * 9 + r * 3 + 2]! += way * z;
        }
        squares[a * 6]! += w * x * x;
        squares[a * 6 + 1]! += w * x * y;
        squares[a * 6 + 2]! += w * y * y;
        squares[a * 6 + 3]! += w * x * z;
        squares[a * 6 + 4]! += w * y * z;
        squares[a * 6 + 5]! += w * z * z;
        size[a]!++;
      }
    }
  for (let p = 0; p < count; p++) {
    if (!size[p]) continue;
    const w = size[p]!,
      [n0, n1, n2] = [before[p * 3]!, before[p * 3 + 1]!, before[p * 3 + 2]!],
      xx = squares[p * 6]! + w * n0 * n0,
      xy = squares[p * 6 + 1]! + w * n0 * n1,
      yy = squares[p * 6 + 2]! + w * n1 * n1,
      xz = squares[p * 6 + 3]! + w * n0 * n2,
      yz = squares[p * 6 + 4]! + w * n1 * n2,
      zz = squares[p * 6 + 5]! + w * n2 * n2,
      c0 = yy * zz - yz * yz,
      c1 = xz * yz - xy * zz,
      c2 = xy * yz - xz * yy,
      all = xx * c0 + xy * c1 + xz * c2,
      back = [c0, c1, c2, c1, xx * zz - xz * xz, xy * xz - xx * yz, c2, xy * xz - xx * yz, xx * yy - xy * xy];
    for (let r = 0; r < 3; r++) {
      const n = w * after[p * 3 + r]!,
        row = [pairs[p * 9 + r * 3]! + n * n0, pairs[p * 9 + r * 3 + 1]! + n * n1, pairs[p * 9 + r * 3 + 2]! + n * n2];
      for (let c = 0; c < 3; c++) out[p * 9 + r * 3 + c] = (row[0]! * back[c]! + row[1]! * back[3 + c]! + row[2]! * back[6 + c]!) / all;
    }
  }
  return out;
}
