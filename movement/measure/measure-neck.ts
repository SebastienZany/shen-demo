/**
 * Owns: where his head ends, about which place it turns, and how far every place around him goes with it (../src/neck.ts): the face
 *   with all that stands on it goes all the way, the mantle not at all; between them by how near a place is to the one and to
 *   the other. Far outside him nothing goes any more, or places far aside would be carried into each other.
 * Does not own: how the head is turned (../src/trunk.ts, ../src/gaze.ts), the bending itself (../src/neck.ts).
 */
import type { Field } from '../src/field.ts';
import type { FinSurface } from './fit.ts';
import type { LimbModel } from '../src/chain.ts';
import type { LimbSkin } from '../src/limb-skin.ts';
import { BODY_M } from './measure.ts';
import { valueAt } from '../src/field.ts';
import type { NeckModel } from '../src/neck.ts';
import type { Sculpture } from './sculpture.ts';
import { smooth } from '../src/vec.ts';

/** The fold behind the eyes, where the sculptor parted head and mantle, m ahead of the origin. */
const FOLD_M = -75;
/** From here on ahead every place goes with the head, and from here on back none, m; a fin belongs to the mantle only from here on: its front corner is sewn to the neck and gives way with it. */
const FACE_FROM_M = 20,
  MANTLE_FROM_M = -200,
  FIN_FROM_M = -110;
/** What he looks from and the horns at his cheeks belong to the face wherever they lie. */
const ON_FACE = /eye|lid|brow|barbel/;
/** The fin holds from so far inside its root on, m on its net. */
const FIN_FROM_R = -15;
/** Grid step of the field, m. Beyond his farthest skin it holds for so far: there touch begins; and fades over so far. */
const CELL_M = 20,
  HOLDS_M = 50,
  FADES_M = 100;

/** Whether a limb hangs on the head. */
export const isOnHead = ({ root }: LimbModel): boolean => root[2]! * BODY_M > FOLD_M;

export function measureNeck(
  { position, shareOf }: Sculpture,
  fin: FinSurface,
  limbs: readonly { readonly model: LimbModel; readonly skin: LimbSkin }[],
): NeckModel {
  const count = position.length / 3,
    onFin = new Uint8Array(count),
    /** How far a point has grown out of the body with a limb: 0 on the body itself. */
    grown = new Float32Array(count),
    onFace = shareOf(ON_FACE),
    head: number[] = [],
    mantle: number[] = [],
    fold = [0, 0, 0];
  for (const { skin } of limbs)
    skin.point.forEach((p, k) => {
      grown[p] = Math.max(1e-6, skin.grown[k]!);
    });
  fin.skin.point.forEach((p, k) => {
    if (fin.skin.r[k]! > 5) onFin[p] = 1;
    if (fin.skin.r[k]! > FIN_FROM_R && position[p * 3 + 2]! > MANTLE_FROM_M && position[p * 3 + 2]! < FIN_FROM_M) mantle.push(p);
  });
  for (let p = 0; p < count; p++) {
    const z = position[p * 3 + 2]!;
    if (grown[p] || onFin[p]) continue;
    if (onFace[p]! > 0.5 && z > FOLD_M - 60 && z < FACE_FROM_M) head.push(p);
    if (Math.abs(z - FOLD_M) > 15) continue;
    for (let c = 0; c < 2; c++) fold[c]! += position[p * 3 + c]!;
    fold[2]!++;
  }
  const middle = [fold[0]! / fold[2]!, fold[1]! / fold[2]!, FOLD_M] as const,
    fromMiddle = (p: number): number => Math.hypot(...middle.map((m, c) => position[p * 3 + c]! - m)),
    away = (points: readonly number[], x: number, y: number, z: number): number => {
      let square = Infinity;
      for (const p of points)
        square = Math.min(square, (position[p * 3]! - x) ** 2 + (position[p * 3 + 1]! - y) ** 2 + (position[p * 3 + 2]! - z) ** 2);
      return Math.sqrt(square);
    };
  // his farthest skin that goes along, up to where the limbs have grown out
  let farM = 0;
  for (let p = 0; p < count; p++) if (grown[p]! < 0.99 && position[p * 3 + 2]! > MANTLE_FROM_M) farM = Math.max(farM, fromMiddle(p));
  const half = Math.ceil((farM + HOLDS_M + FADES_M) / CELL_M + 1.5),
    wide = 2 * half + 1,
    share: Field = {
      cell: CELL_M / BODY_M,
      from: Float64Array.from(middle, (x) => (x - half * CELL_M) / BODY_M),
      nodes: [wide, wide, wide],
      value: new Float32Array(wide ** 3),
    };
  let at = 0;
  for (let k = -half; k <= half; k++)
    for (let j = -half; j <= half; j++)
      for (let i = -half; i <= half; i++, at++) {
        const [x, y, z] = [middle[0] + i * CELL_M, middle[1] + j * CELL_M, middle[2] + k * CELL_M],
          fades = smooth(1 - (Math.hypot(i, j, k) * CELL_M - farM - HOLDS_M) / FADES_M);
        if (z <= MANTLE_FROM_M || fades === 0) continue;
        const toHead = Math.min(Math.max(0, FACE_FROM_M - z), away(head, x, y, z)),
          toMantle = Math.min(z - MANTLE_FROM_M, away(mantle, x, y, z));
        share.value[at] = (fades * toMantle) / (toMantle + toHead);
      }
  const out = new Float64Array(3),
    goes = Float32Array.from({ length: count }, (_, p) =>
      valueAt(share, position[p * 3]! / BODY_M, position[p * 3 + 1]! / BODY_M, position[p * 3 + 2]! / BODY_M, out),
    );
  // a limb goes with the head or not at all; where it grows out, its skin goes over from what lies around it
  for (const { model, skin } of limbs) for (const p of skin.point) goes[p]! += grown[p]! * (Number(isOnHead(model)) - goes[p]!);
  const point = [...goes.keys()].filter((p) => goes[p]! > 1e-5);
  return {
    at: Float64Array.from(middle, (x) => x / BODY_M),
    share,
    point: Uint32Array.from(point),
    along: Float32Array.from(point, (p) => goes[p]!),
    long: farM / BODY_M,
  };
}
