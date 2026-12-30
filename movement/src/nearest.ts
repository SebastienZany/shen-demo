/**
 * Owns: the nearest places of simple forms: on a flat face, on a round piece that may be thicker at one end.
 * Does not own: what keeps off what (touch.ts, world.ts).
 */
/** Shares of the second and the third corner of a face at its place nearest to d; u, v: its sides from the first corner (Ericson 2005). */
export function nearestOnFace(
  ux: number,
  uy: number,
  uz: number,
  vx: number,
  vy: number,
  vz: number,
  dx: number,
  dy: number,
  dz: number,
): void {
  const d1 = ux * dx + uy * dy + uz * dz,
    d2 = vx * dx + vy * dy + vz * dz,
    uu = ux * ux + uy * uy + uz * uz,
    uv = ux * vx + uy * vy + uz * vz,
    vv = vx * vx + vy * vy + vz * vz;
  const d3 = d1 - uu,
    d4 = d2 - uv,
    d5 = d1 - uv,
    d6 = d2 - vv,
    a = d3 * d6 - d5 * d4,
    b = d5 * d2 - d1 * d6,
    c = d1 * d4 - d3 * d2;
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
  } else if (c <= 0 && d1 >= 0 && d3 <= 0) {
    v = d1 / (d1 - d3);
    w = 0;
  } else if (b <= 0 && d2 >= 0 && d6 <= 0) {
    v = 0;
    w = d2 / (d2 - d6);
  } else if (a <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    w = (d4 - d3) / (d4 - d3 + d5 - d6);
    v = 1 - w;
  } else {
    v = b / (a + b + c);
    w = c / (a + b + c);
  }
  ON_FACE[0] = v;
  ON_FACE[1] = w;
}
/** What nearestOnFace found. */
export const ON_FACE = new Float64Array(2);

/**
 * How far along a round piece, 0 to 1, the ball in it lies whose skin is nearest to d. u: from its first to its second end;
 * `thinner`: by how much its radius falls on the way. The skin of a tapering piece stands aslant, so that ball lies a little
 * toward the thick end.
 */
export function alongRound(ux: number, uy: number, uz: number, thinner: number, dx: number, dy: number, dz: number): number {
  const square = ux * ux + uy * uy + uz * uz;
  if (!square) return 0;
  const long = Math.sqrt(square),
    t = (dx * ux + dy * uy + dz * uz) / square;
  if (!thinner) return Math.min(1, Math.max(0, t));
  const x = dx - t * ux,
    y = dy - t * uy,
    z = dz - t * uz,
    lean = thinner / long;
  if (Math.abs(lean) >= STEEP) return thinner > 0 ? 0 : 1;
  return Math.min(1, Math.max(0, t - (Math.sqrt(x * x + y * y + z * z) * lean) / Math.sqrt(1 - lean * lean) / long));
}
/** Where a piece tapers more steeply than this one end all but swallows the other: then that end is all there is. */
const STEEP = 0.95;
