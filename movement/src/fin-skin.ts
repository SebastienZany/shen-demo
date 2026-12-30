/**
 * Owns: laying the skin of his fin over its rays as they stand now: how far each reaches out, and how thick the sheet is there.
 *   Flesh keeps its volume: where the sheet is drawn wider by its rays, or longer because the wave spreads them apart, it is
 *   as much thinner. For games and films alike.
 * Does not own: how the rays stand (fin-form.ts), the surface that carries the skin (surface.ts).
 */
import { carry, poseNet, poseSlices, type Grid, type Plane, type Sheet } from './surface.ts';
import { smooth } from './vec.ts';

/** So far out from its root a ray is blade, m. */
const BLADE_FROM_M = 30;
/** How far a place on a ray takes part when it reaches out or draws in, by its way out from the root, m: only what is blade does. */
export const longShareAt = (r: number): number => smooth(r / BLADE_FROM_M);
/** The same for the pieces of a ray of the net, each told where it begins: so nothing moves inside the root. */
export const longSharesOf = ({ r0, dr }: Grid, pieces: number): Float64Array =>
  Float64Array.from({ length: pieces }, (_, j) => longShareAt(r0 + j * dr));
/** No sheet is drawn thinner or pressed thicker than this, against relaxed. */
const THINNEST = 0.55,
  THICKEST = 1.7;

/** The planes of all rays of a net, nine numbers a ray: place, out, up, m. */
export const planesOf = (grid: Grid, planeAt: (s: number) => Plane): Float64Array =>
  Float64Array.from(
    grid.lean.flatMap((_, i) => {
      const { at, out, up } = planeAt(grid.s0 + i * grid.ds);
      return [...at, ...out, ...up];
    }),
  );

export class FinSkin {
  private readonly sheet: Sheet;
  private readonly planes: Float64Array;
  private readonly longShare: Float64Array;
  private readonly net: Float64Array;
  private readonly slices: Float64Array;
  /** How far apart the rays beside every place of the net stand when relaxed, m; and how thick the sheet is there now, against relaxed. */
  private readonly apart: Float64Array;
  private readonly thick: Float64Array;

  constructor(sheet: Sheet, planes: Float64Array) {
    const { grid } = sheet;
    this.sheet = sheet;
    this.planes = planes;
    this.longShare = longSharesOf(grid, grid.columns);
    this.net = poseNet(grid, () => 0);
    this.slices = poseSlices(grid, () => 0);
    this.apart = new Float64Array(this.net.length / 2);
    this.thick = new Float64Array(this.apart.length);
    this.raysApart(this.apart);
  }

  /** Adds to `position`, laid at rest before, the way that the skin goes. `bent`: for every ray of the net how far it turns and curls, rad, and the logarithm of how many times its relaxed length it is long (`bentAt` in fin-form.ts). */
  lay(bent: readonly (readonly [number, number, number])[], position: Float32Array): void {
    const { sheet, longShare, net, slices, apart, thick } = this,
      { grid, skin, turnShare, curlShare, sliceShare } = sheet,
      long = (i: number, j: number): number => Math.exp(bent[i]![2] * longShare[j]!);
    poseNet(grid, (i, j) => bent[i]![0] * turnShare[j]! + bent[i]![1] * curlShare[j]!, net, long);
    // at the beginning of a piece the ray stands between that one and the one before
    poseSlices(grid, (i, j) => bent[i]![0] * sliceShare[j]! + (bent[i]![1] * (curlShare[Math.max(j - 1, 0)]! + curlShare[j]!)) / 2, slices);
    this.raysApart(thick);
    for (let i = 0, at = 0; i < grid.lean.length; i++)
      for (let j = 0; j < grid.columns; j++, at++) {
        const flat = Math.min(Math.max(apart[at]! / thick[at]! / long(i, j), THINNEST), THICKEST);
        thick[at] = 1 + longShare[j]! * (flat - 1);
      }
    carry(grid, net, slices, skin, position, thick);
  }

  private raysApart(out: Float64Array): void {
    const { net, planes } = this,
      { grid } = this.sheet,
      { columns } = grid,
      last = grid.lean.length - 1;
    for (let i = 0; i <= last; i++) {
      const a = Math.max(i - 1, 0),
        b = Math.min(i + 1, last);
      for (let j = 0; j < columns; j++) {
        const p = (a * columns + j) * 2,
          q = (b * columns + j) * 2;
        let square = 0;
        for (let c = 0; c < 3; c++) {
          const from = planes[a * 9 + c]! + net[p]! * planes[a * 9 + 3 + c]! + net[p + 1]! * planes[a * 9 + 6 + c]!,
            to = planes[b * 9 + c]! + net[q]! * planes[b * 9 + 3 + c]! + net[q + 1]! * planes[b * 9 + 6 + c]!;
          square += (to - from) ** 2;
        }
        out[i * columns + j] = Math.sqrt(square) || 1e-9;
      }
    }
  }
}
