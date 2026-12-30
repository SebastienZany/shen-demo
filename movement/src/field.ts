/**
 * Owns: a smooth function of place: numbers on a grid, read as quadratic splines, so that there is no hole between two
 *   nodes and no jump between two cells. Beyond the grid it goes on as it is at its edge. Two of them tell of him: how far
 *   every place is from his skin (below 0 inside), and how far every place goes with his head.
 * Does not own: how it is made (../measure/measure-solid.ts, ../measure/measure-neck.ts), what it is read for.
 */
export interface Field {
  /** Distance between two nodes, first node, nodes in x, y and z; lengths. */
  readonly cell: number;
  readonly from: Float64Array;
  readonly nodes: readonly [number, number, number];
  /** Per node, x fastest, then y. */
  readonly value: Float32Array;
}

/** The value at a place, and its slope into `out` (3). */
export function valueAt({ cell, from, nodes, value }: Field, x: number, y: number, z: number, out: Float64Array): number {
  const nx = nodes[0],
    ny = nodes[1],
    nz = nodes[2],
    i = spline((x - from[0]!) / cell, nx, X, DX),
    j = spline((y - from[1]!) / cell, ny, Y, DY),
    k = spline((z - from[2]!) / cell, nz, Z, DZ);
  let sum = 0,
    s0 = 0,
    s1 = 0,
    s2 = 0;
  for (let c = 0; c < 3; c++)
    for (let b = 0; b < 3; b++) {
      const row = ((k + c - 1) * ny + j + b - 1) * nx + i - 1,
        v0 = value[row]!,
        v1 = value[row + 1]!,
        v2 = value[row + 2]!,
        along = X[0]! * v0 + X[1]! * v1 + X[2]! * v2;
      sum += Z[c]! * Y[b]! * along;
      s0 += Z[c]! * Y[b]! * (DX[0]! * v0 + DX[1]! * v1 + DX[2]! * v2);
      s1 += Z[c]! * DY[b]! * along;
      s2 += DZ[c]! * Y[b]! * along;
    }
  out[0] = s0 / cell;
  out[1] = s1 / cell;
  out[2] = s2 / cell;
  return sum;
}

/** The middle one of the three nodes that count at u, and their weights (a quadratic spline) and slopes. */
function spline(u: number, count: number, weight: Float64Array, slope: Float64Array): number {
  const inside = Math.min(Math.max(u, 0.5), count - 1.5),
    i = Math.min(Math.max(Math.round(inside), 1), count - 2),
    t = inside - i,
    counts = inside === u ? 1 : 0;
  weight[0] = (0.5 - t) ** 2 / 2;
  weight[1] = 0.75 - t * t;
  weight[2] = (0.5 + t) ** 2 / 2;
  slope[0] = counts * (t - 0.5);
  slope[1] = counts * -2 * t;
  slope[2] = counts * (t + 0.5);
  return i;
}
const X = new Float64Array(3),
  Y = new Float64Array(3),
  Z = new Float64Array(3),
  DX = new Float64Array(3),
  DY = new Float64Array(3),
  DZ = new Float64Array(3);
