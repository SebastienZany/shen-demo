/**
 * Owns: making a field of distances (../src/field.ts) from triangles. Which side is inside is told by how often the skin winds
 *   about a place (Jacobson and others 2013): so the holes where fin and limbs were cut away close by themselves.
 * Does not own: which triangles belong to the body.
 */
import type { Field } from '../src/field.ts';

/** A branch of the tree of triangles: what lies in it looks from afar like one small face. */
interface Branch {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly reach: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly parts: readonly [Branch, Branch] | undefined;
  readonly list: Uint32Array;
}
/** Triangles in the last branches; from how many times its reach a branch counts as one face. */
const LEAF = 8,
  AFAR = 2.3;

/** `position`: m; `list`: three points a triangle; `cellM`: grid step; `farM`: distances count up to here, and the grid reaches so far beyond the skin; `lengthM`: what a length is. */
export function measureSolid(position: ArrayLike<number>, list: Uint32Array, cellM: number, farM: number, lengthM: number): Field {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (const p of list)
    for (let c = 0; c < 3; c++) {
      low[c] = Math.min(low[c]!, position[p * 3 + c]!);
      high[c] = Math.max(high[c]!, position[p * 3 + c]!);
    }
  const from = low.map((x) => Math.floor((x - farM) / cellM) * cellM) as [number, number, number],
    nodes = high.map((x, c) => Math.ceil((x + farM - from[c]!) / cellM) + 1) as [number, number, number],
    [nx, ny, nz] = nodes;
  const nearest = nearestTriangles(position, list, cellM, from, nodes),
    tree = treeOf(position, list),
    value = new Float32Array(nx * ny * nz);
  for (let k = 0, at = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, at++) {
        const x = from[0] + i * cellM,
          y = from[1] + j * cellM,
          z = from[2] + k * cellM,
          away = Math.min(Math.sqrt(squareTo(position, list, nearest[at]!, x, y, z)), farM);
        value[at] = (Math.abs(windings(position, list, tree, x, y, z)) > 0.5 ? -away : away) / lengthM;
      }
  return { cell: cellM / lengthM, from: Float64Array.from(from, (x) => x / lengthM), nodes, value };
}

/** For every node its nearest triangle: found beside every triangle, then handed on from node to node until nothing gets nearer. */
function nearestTriangles(
  position: ArrayLike<number>,
  list: Uint32Array,
  cell: number,
  from: readonly number[],
  [nx, ny, nz]: readonly [number, number, number],
): Int32Array {
  const near = new Int32Array(nx * ny * nz).fill(-1),
    square = new Float64Array(near.length).fill(Infinity);
  const offer = (at: number, t: number, i: number, j: number, k: number): void => {
    const s = squareTo(position, list, t, from[0]! + i * cell, from[1]! + j * cell, from[2]! + k * cell);
    if (s < square[at]!) {
      square[at] = s;
      near[at] = t;
    }
  };
  for (let t = 0; t < list.length / 3; t++) {
    const range = [0, 1, 2].map((c) => {
      const x = [0, 1, 2].map((e) => (position[list[t * 3 + e]! * 3 + c]! - from[c]!) / cell);
      return [Math.max(0, Math.floor(Math.min(...x)) - 1), Math.min([nx, ny, nz][c]! - 1, Math.ceil(Math.max(...x)) + 1)] as const;
    });
    for (let k = range[2]![0]; k <= range[2]![1]; k++)
      for (let j = range[1]![0]; j <= range[1]![1]; j++)
        for (let i = range[0]![0]; i <= range[0]![1]; i++) offer((k * ny + j) * nx + i, t, i, j, k);
  }
  for (let round = 0; round < 2; round++)
    for (let way = 0; way < 8; way++) {
      const si = way & 1 ? -1 : 1,
        sj = way & 2 ? -1 : 1,
        sk = way & 4 ? -1 : 1;
      for (let c = 0; c < nz; c++)
        for (let b = 0; b < ny; b++)
          for (let a = 0; a < nx; a++) {
            const i = si > 0 ? a : nx - 1 - a,
              j = sj > 0 ? b : ny - 1 - b,
              k = sk > 0 ? c : nz - 1 - c,
              at = (k * ny + j) * nx + i;
            if (a) {
              const t = near[at - si]!;
              if (t >= 0 && t !== near[at]) offer(at, t, i, j, k);
            }
            if (b) {
              const t = near[at - sj * nx]!;
              if (t >= 0 && t !== near[at]) offer(at, t, i, j, k);
            }
            if (c) {
              const t = near[at - sk * nx * ny]!;
              if (t >= 0 && t !== near[at]) offer(at, t, i, j, k);
            }
          }
    }
  return near;
}

/** Square of the distance from a place to triangle t (Ericson 2005, closest point on a triangle). */
export function squareTo(P: ArrayLike<number>, list: Uint32Array, t: number, x: number, y: number, z: number): number {
  const a = list[t * 3]! * 3,
    b = list[t * 3 + 1]! * 3,
    c = list[t * 3 + 2]! * 3,
    ax = P[a]!,
    ay = P[a + 1]!,
    az = P[a + 2]!;
  const abx = P[b]! - ax,
    aby = P[b + 1]! - ay,
    abz = P[b + 2]! - az,
    acx = P[c]! - ax,
    acy = P[c + 1]! - ay,
    acz = P[c + 2]! - az,
    px = x - ax,
    py = y - ay,
    pz = z - az;
  const d1 = abx * px + aby * py + abz * pz,
    d2 = acx * px + acy * py + acz * pz,
    bb = abx * abx + aby * aby + abz * abz,
    bc = abx * acx + aby * acy + abz * acz,
    cc = acx * acx + acy * acy + acz * acz;
  const d3 = d1 - bb,
    d4 = d2 - bc,
    d5 = d1 - bc,
    d6 = d2 - cc,
    va = d3 * d6 - d5 * d4,
    vb = d5 * d2 - d1 * d6,
    vc = d1 * d4 - d3 * d2;
  let v: number, w: number;
  if (d1 <= 0 && d2 <= 0) {
    v = 0;
    w = 0;
  } else if (d3 >= 0 && d4 <= d3) {
    v = 1;
    w = 0;
  } else if (d6 >= 0 && d5 <= d6) {
    v = 0;
    w = 1;
  } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    v = d1 / (d1 - d3);
    w = 0;
  } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    v = 0;
    w = d2 / (d2 - d6);
  } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    w = (d4 - d3) / (d4 - d3 + d5 - d6);
    v = 1 - w;
  } else {
    const all = va + vb + vc;
    v = vb / all;
    w = vc / all;
  }
  if (!(v >= 0 && w >= 0)) return px * px + py * py + pz * pz; // a triangle without a face
  return (px - v * abx - w * acx) ** 2 + (py - v * aby - w * acy) ** 2 + (pz - v * abz - w * acz) ** 2;
}

function treeOf(P: ArrayLike<number>, list: Uint32Array): Branch {
  const middle = (t: number, c: number): number =>
    (P[list[t * 3]! * 3 + c]! + P[list[t * 3 + 1]! * 3 + c]! + P[list[t * 3 + 2]! * 3 + c]!) / 3;
  const make = (own: Uint32Array): Branch => {
    let area = 0;
    const n = [0, 0, 0],
      at = [0, 0, 0],
      low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (const t of own) {
      const a = list[t * 3]! * 3,
        b = list[t * 3 + 1]! * 3,
        c = list[t * 3 + 2]! * 3,
        u = [0, 1, 2].map((k) => P[b + k]! - P[a + k]!),
        v = [0, 1, 2].map((k) => P[c + k]! - P[a + k]!);
      const face = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!].map((x) => x / 2),
        size = Math.hypot(...face) + 1e-12;
      area += size;
      for (let k = 0; k < 3; k++) {
        n[k]! += face[k]!;
        const m = middle(t, k);
        at[k]! += size * m;
        low[k] = Math.min(low[k]!, m);
        high[k] = Math.max(high[k]!, m);
      }
    }
    const [x, y, z] = at.map((v) => v / area) as [number, number, number];
    let reach = 0;
    for (const t of own)
      for (let e = 0; e < 3; e++) {
        const p = list[t * 3 + e]! * 3;
        reach = Math.max(reach, Math.hypot(P[p]! - x, P[p + 1]! - y, P[p + 2]! - z));
      }
    let parts: readonly [Branch, Branch] | undefined;
    if (own.length > LEAF) {
      const wide = high.map((v, k) => v - low[k]!),
        c = wide.indexOf(Math.max(...wide)),
        sorted = Uint32Array.from([...own].sort((s, t) => middle(s, c) - middle(t, c))),
        half = sorted.length >> 1;
      parts = [make(sorted.subarray(0, half)), make(sorted.subarray(half))];
    }
    return { x, y, z, reach, nx: n[0]!, ny: n[1]!, nz: n[2]!, parts, list: own };
  };
  return make(Uint32Array.from({ length: list.length / 3 }, (_, t) => t));
}

/** How often the skin winds about a place: about 1 inside, 0 outside. */
function windings(P: ArrayLike<number>, list: Uint32Array, branch: Branch, x: number, y: number, z: number): number {
  const dx = branch.x - x,
    dy = branch.y - y,
    dz = branch.z - z,
    square = dx * dx + dy * dy + dz * dz;
  if (square > (AFAR * branch.reach) ** 2)
    return (branch.nx * dx + branch.ny * dy + branch.nz * dz) / (4 * Math.PI * square * Math.sqrt(square));
  if (branch.parts) return windings(P, list, branch.parts[0], x, y, z) + windings(P, list, branch.parts[1], x, y, z);
  let sum = 0;
  for (const t of branch.list) {
    // the angle that a triangle fills (Van Oosterom and Strackee 1983)
    const a = list[t * 3]! * 3,
      b = list[t * 3 + 1]! * 3,
      c = list[t * 3 + 2]! * 3,
      ax = P[a]! - x,
      ay = P[a + 1]! - y,
      az = P[a + 2]! - z,
      bx = P[b]! - x,
      by = P[b + 1]! - y,
      bz = P[b + 2]! - z,
      cx = P[c]! - x,
      cy = P[c + 1]! - y,
      cz = P[c + 2]! - z;
    const la = Math.hypot(ax, ay, az),
      lb = Math.hypot(bx, by, bz),
      lc = Math.hypot(cx, cy, cz);
    sum +=
      2 *
      Math.atan2(
        ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx),
        la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb,
      );
  }
  return sum / (4 * Math.PI);
}
