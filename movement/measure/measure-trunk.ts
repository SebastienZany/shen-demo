/**
 * Owns: the TrunkModel, measured on the relaxed Shen in slices across his length: weight, faces against the water.
 * Does not own: the flesh of the fin and the soft limbs, which is weighed in their own models and left out here; where the neck is
 *   (measure-neck.ts).
 */
import { BODY_M } from './measure.ts';
import { STILL_TRUNK } from './measure-limb.ts';
import { isOnHead } from './measure-neck.ts';
import { FinForm, MODES, RUNGS, type FinModel } from '../src/fin-form.ts';
import type { Field } from '../src/field.ts';
import type { FinSurface } from './fit.ts';
import type { LimbModel } from '../src/chain.ts';
import type { LimbSkin } from '../src/limb-skin.ts';
import { multiply, turnBy } from '../src/pose.ts';
import { measureSolid } from './measure-solid.ts';
import type { Sculpture } from './sculpture.ts';
import { NECK_TAKES, type TrunkModel } from '../src/trunk.ts';

/** Slices across him: thickness, first and last, m. */
const SLICE_M = 60,
  FROM_M = -930,
  TO_M = 300;
/** Drag of a round body across the stream, and of the trunk along it with horns and barbels, as an area in m2 (old swimmer: 8,937 for the trunk alone). */
const ACROSS = 1,
  ALONG_M2 = 10000;
/** Share of his own weight in water that he takes along when he goes ahead (ellipsoid 1 : 2.5, Lamb). */
const TAKEN_ALONG = 0.16;
/** The gas in the back lifts this far above the center of weight, in lengths. By choice: living cuttlefish trim it themselves. */
const LIFT_ABOVE = 0.01;

/** `limbs`: the soft limbs with their skins. `neck`: where the head turns, lengths: slices ahead of it belong to the head. */
export function measureTrunk(
  body: Sculpture,
  fin: FinSurface,
  model: FinModel,
  limbs: readonly { readonly model: LimbModel; readonly skin: LimbSkin }[],
  neck: Float64Array,
): TrunkModel {
  const { position, triangles } = body,
    L = BODY_M,
    blade = new Uint8Array(position.length / 3),
    mantle = { weights: [] as number[], faces: [] as number[] },
    head = { weights: [] as number[], faces: [] as number[] };
  fin.skin.point.forEach((p, k) => {
    if (fin.skin.r[k]! > 5) blade[body.weld[p]!] = 1;
  });
  for (const { skin } of limbs)
    skin.point.forEach((p) => {
      blade[body.weld[p]!] = 1;
    });
  // claws, horns, crest and barbels stick out of the trunk: they weigh with it, but it is not as broad as they reach
  body.shareOf(/claw|horn|crest|barbel|whisker|fin_tail/).forEach((w, p) => {
    if (w > 0.3) blade[body.weld[p]!] = 1;
  });
  /** How far ahead the flesh of the fin lies at every rung, m, and its volume, m3: behind him its rays lie along him, and reach over several slices. */
  const calm = new FinForm(model);
  calm.lay(new Float64Array(model.knots * MODES));
  const rungs = Array.from({ length: model.stations * RUNGS }, (_, rung) => ({
    z: calm.place[rung * 3 + 2]! * L,
    volume: model.thickness[rung]! * model.area[rung]! * L ** 3,
  }));
  /** Volume of the flesh of fin and limbs between two slices, m3. */
  const softBetween = (low: number, high: number): number =>
    rungs.reduce((sum, { z, volume }) => (z >= low && z < high ? sum + volume : sum), 0) +
    limbs.reduce((sum, { model }) => {
      const at = placesOf(model);
      for (let j = 0; j < model.pieces; j++) {
        const z = ((at[j]! + at[j + 1]!) / 2) * L;
        if (z >= low && z < high) sum += Math.PI * ((model.radius[j]! + model.radius[j + 1]!) / 2) ** 2 * model.length[j]! * L ** 3;
      }
      return sum;
    }, 0);
  let volume = 0,
    middle = 0;
  for (let z = FROM_M + SLICE_M / 2; z < TO_M; z += SLICE_M) {
    let area = 0,
      mx = 0,
      my = 0;
    const x = [Infinity, -Infinity],
      y = [Infinity, -Infinity];
    for (let t = 0; t < triangles.length; t += 3) {
      const cut: { x: number; y: number; in: boolean; free: boolean }[] = [];
      for (let e = 0; e < 3; e++) {
        const a = triangles[t + e]! * 3,
          b = triangles[t + ((e + 1) % 3)]! * 3,
          za = position[a + 2]!,
          zb = position[b + 2]!;
        if (za < z === zb < z) continue;
        const f = (z - za) / (zb - za);
        cut.push({
          x: position[a]! + f * (position[b]! - position[a]!),
          y: position[a + 1]! + f * (position[b + 1]! - position[a + 1]!),
          in: za < z,
          free: !blade[a / 3] && !blade[b / 3],
        });
      }
      if (cut.length !== 2) continue;
      const [a, b] = cut[0]!.in ? [cut[0]!, cut[1]!] : [cut[1]!, cut[0]!],
        wedge = (a.x * b.y - a.y * b.x) / 2;
      area += wedge;
      mx += (wedge * (a.x + b.x)) / 3;
      my += (wedge * (a.y + b.y)) / 3;
      for (const one of cut)
        if (one.free) {
          x[0] = Math.min(x[0]!, one.x);
          x[1] = Math.max(x[1]!, one.x);
          y[0] = Math.min(y[0]!, one.y);
          y[1] = Math.max(y[1]!, one.y);
        }
    }
    if (!(Math.abs(area) > 1)) continue;
    const cx = mx / area,
      cy = my / area,
      own = Math.abs(area) * SLICE_M - softBetween(z - SLICE_M / 2, z + SLICE_M / 2),
      m = own / L ** 3;
    if (!(own > 0) || !(x[1]! > x[0]!)) continue; // ahead of the head there are only limbs
    const wide = x[1]! - x[0]!,
      high = y[1]! - y[0]!;
    const { weights, faces } = z > neck[2]! * L ? head : mantle;
    volume += m;
    middle += m * z;
    // an ellipse weighs and turns like four points at half its width over the root of two
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      weights.push((cx + (dx * wide) / Math.sqrt(8)) / L, (cy + (dy * high) / Math.sqrt(8)) / L, z / L, m / 4);
    faces.push(cx / L, cy / L, z / L, 1, 0, 0, (ACROSS * high * SLICE_M) / L ** 2, ((Math.PI / 4) * high ** 2 * SLICE_M) / L ** 3);
    faces.push(cx / L, cy / L, z / L, 0, 1, 0, (ACROSS * wide * SLICE_M) / L ** 2, ((Math.PI / 4) * wide ** 2 * SLICE_M) / L ** 3);
  }
  const weights = [...mantle.weights, ...head.weights],
    center = [0, 1].map((c) => {
      let sum = 0;
      for (let p = 0; p < weights.length; p += 4) sum += weights[p + 3]! * weights[p + c]!;
      return sum / volume;
    });
  mantle.faces.push(center[0]!, center[1]!, middle / volume / L, 0, 0, 1, ALONG_M2 / L ** 2, TAKEN_ALONG * volume);
  const faces = [...mantle.faces, ...head.faces];
  return {
    weights: Float64Array.from(weights),
    headWeights: head.weights.length / 4,
    faces: Float64Array.from(faces),
    headFaces: head.faces.length / 8,
    sheds: shedBy(faces),
    righting: volume * LIFT_ABOVE,
    neckFirm: firmnessOf(neck, head.weights, head.faces, limbs),
  };
}

/**
 * How much of the water taken along breaks away at every face, per length that he swims ahead, and that he swims back: where
 * he becomes slimmer again behind his broadest place, and what is left at his end.
 */
function shedBy(faces: readonly number[]): Float64Array {
  const sheds = new Float64Array(faces.length / 4),
    count = faces.length / 8;
  for (const axis of [0, 1]) {
    // the slices from tail to head, and the mass of water per length at each
    const own = [...Array(count).keys()].filter((f) => faces[f * 8 + 3 + axis] === 1),
      mass = (k: number): number => (own[k] === undefined ? 0 : (faces[own[k] * 8 + 7]! * BODY_M) / SLICE_M);
    own.forEach((f, k) => {
      sheds[f * 2] = Math.max(0, mass(k + 1) - mass(k)) + (k === 0 ? mass(k) : 0);
      sheds[f * 2 + 1] = Math.max(0, mass(k - 1) - mass(k)) + (k === own.length - 1 ? mass(k) : 0);
    });
  }
  return sheds;
}

/** How firm the neck has to be for the head, with its limbs and the water it takes along, to follow within NECK_TAKES. */
function firmnessOf(
  neck: Float64Array,
  weights: readonly number[],
  faces: readonly number[],
  limbs: readonly { readonly model: LimbModel }[],
): Float64Array {
  const heavy = new Float64Array(3),
    add = (m: number, x: number, y: number, z: number, along?: readonly [number, number, number]): void => {
      const a = [x - neck[0]!, y - neck[1]!, z - neck[2]!] as const;
      for (let k = 0; k < 3; k++) {
        // the way of the place when the head turns about axis k: e x a, and only along the face for the water it takes along
        const way = [
          k === 1 ? a[2] : k === 2 ? -a[1] : 0,
          k === 0 ? -a[2] : k === 2 ? a[0] : 0,
          k === 0 ? a[1] : k === 1 ? -a[0] : 0,
        ] as const;
        heavy[k]! +=
          m * (along ? (way[0] * along[0] + way[1] * along[1] + way[2] * along[2]) ** 2 : way[0] ** 2 + way[1] ** 2 + way[2] ** 2);
      }
    };
  for (let p = 0; p < weights.length; p += 4) add(weights[p + 3]!, weights[p]!, weights[p + 1]!, weights[p + 2]!);
  for (let f = 0; f < faces.length; f += 8)
    add(faces[f + 7]!, faces[f]!, faces[f + 1]!, faces[f + 2]!, [faces[f + 3]!, faces[f + 4]!, faces[f + 5]!]);
  for (const { model } of limbs) {
    if (!isOnHead(model)) continue;
    // soft limbs follow the head by their roots: their first third counts, with as much water again
    const third = Math.ceil(model.pieces / 3);
    let volume = 0;
    for (let j = 0; j < third; j++) volume += Math.PI * model.radius[j]! ** 2 * model.length[j]!;
    add(2 * volume, model.root[0]!, model.root[1]!, model.root[2]! + 0.05);
  }
  return heavy.map((m) => m / NECK_TAKES ** 2);
}

/** Grid step of the trunk's field of distances, and how far these count, m. */
const CELL_M = 10,
  FAR_M = 50;
/**
 * How far every place is from the trunk as a closed body, horns and barbels included, without fin and soft limbs, but with the
 * skin that rises to their roots: what limbs keep off.
 */
export const trunkSolid = (body: Sculpture, own: Uint32Array): Field => measureSolid(body.position, own, CELL_M, FAR_M, BODY_M);

/** The triangles of the trunk: without the blade of the fin and the soft limbs, but with the skin that rises to their roots. */
export function trunkSkin(
  body: Sculpture,
  fin: FinSurface,
  limbs: readonly { readonly model: LimbModel; readonly skin: LimbSkin }[],
): Uint32Array {
  const cut = new Uint8Array(body.position.length / 3),
    own: number[] = [];
  fin.skin.point.forEach((p, k) => {
    if (fin.skin.r[k]! > 5) cut[body.weld[p]!] = 1;
  });
  for (const { skin } of limbs)
    skin.point.forEach((p, k) => {
      if (skin.grown[k]! > STILL_TRUNK) cut[body.weld[p]!] = 1;
    });
  for (let t = 0; t < body.triangles.length; t += 3) {
    const [a, b, c] = [body.triangles[t]!, body.triangles[t + 1]!, body.triangles[t + 2]!];
    if (!cut[a] && !cut[b] && !cut[c]) own.push(a, b, c);
  }
  return Uint32Array.from(own);
}

/** How far ahead every point of a carved limb lies, lengths. */
function placesOf(model: LimbModel): number[] {
  const turn = Float64Array.from(model.rootTurn),
    step = new Float64Array(9),
    next = new Float64Array(9),
    out = [model.root[2]!];
  for (let j = 0; j < model.pieces; j++) {
    turnBy(model.carved[j * 3]!, model.carved[j * 3 + 1]!, model.carved[j * 3 + 2]!, step);
    multiply(turn, step, next);
    turn.set(next);
    out.push(out[j]! + model.length[j]! * turn[8]!);
  }
  return out;
}
