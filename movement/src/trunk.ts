/**
 * Owns: the trunk as a part of the animal: two stiff bodies, mantle and head, with a neck between them; their weight, the
 *   water they take along and push through; the muscles of the neck, which are told how the head shall stand; and the gas
 *   in his back that carries him (cuttlebone). The gas lies above the center of weight and so rights him; shifted ahead or
 *   aside it holds him tilted by just the angle at which it lies above the center again. So living cuttlefish trim themselves.
 *   The water taken along is told by its kinetic energy, as in fin.ts: so a long body in a stream wants to stand across it.
 *   Behind his broadest place a part of that water breaks away instead of closing again: that holds him when he slides
 *   sideways, and his tail follows his head like the feathers of an arrow.
 *   The head cannot turn by itself: what turns it turns the mantle the other way, in the same balance.
 * Does not own: fin and limbs, which are parts of their own; the measures (TrunkModel, made by ../measure/measure-trunk.ts); where he
 *   looks (gaze.ts); the skin of the neck (neck.ts).
 * Units as in part.ts.
 */
import { couple, emptyBook, hold, push, SHARED, toWorld, turned, type Book, type OnShared, type Part } from './part.ts';
import type { Pose } from './pose.ts';
import type { Stride } from './stride.ts';
import type { Around } from './water.ts';

export interface TrunkModel {
  /** Points of weight, four numbers each: place and mass. The last `headWeights` of them belong to the head. */
  readonly weights: Float64Array;
  readonly headWeights: number;
  /** Faces that push water, eight numbers each: place, direction, area as drag counts it, mass of the water it takes along. The last `headFaces` of them belong to the head. */
  readonly faces: Float64Array;
  readonly headFaces: number;
  /** Per face the mass of water that breaks away there for every length he swims, ahead and back. */
  readonly sheds: Float64Array;
  /** Mass times how far the lift of the gas acts above the center of weight. */
  readonly righting: number;
  /** How firmly the neck holds the head, per rad about each axis of the trunk (nod, turn, tilt). */
  readonly neckFirm: Float64Array;
}

/** Scaled s: how soon the head follows its muscles (the neck is as firm as that takes, ../measure/measure-trunk.ts), and by how much its flesh lags, so that it comes to rest without swinging. */
export const NECK_TAKES = 0.25;
const NECK_LAGS = 1.4 * NECK_TAKES;
/** Here the neck ends: nodding, turning, tilting, rad. No force bends it farther, for its energy grows there without bound; until near the end that is hardly felt. */
export const NECK_ENDS = [0.3, 0.42, 0.33] as const;
const ENDS_FIRM = 0.02;
/** So much of the water that he would have to press together again behind his broadest place breaks away. By choice: an ideal fluid would lose nothing, a smooth body loses a part, and he is blunt and full of horns. */
const BREAKS_AWAY = 0.7;

export class Trunk implements Part {
  readonly u = new Float64Array(0);
  readonly uBefore = new Float64Array(0);
  readonly tried = new Float64Array(0);
  readonly slope = new Float64Array(0);
  readonly stiff = new Float64Array(0);
  readonly mixed = new Float64Array(0);
  readonly strides = new Float64Array(0);
  readonly band = 0;
  readonly book: Book = emptyBook();
  readonly mass: number;
  /** Lift of the gas in his back beyond his weight, as a share of his weight: he can change it a little. */
  gas = 0;
  /** Where the gas lies, aside (to his left) and ahead of the center of weight, as shares of how far it lies above it: the tangents of the lean and of the nose's rise at which he rests. */
  readonly trim = new Float64Array(2);
  private readonly trimBefore = new Float64Array(2);
  private readonly upBefore = new Float64Array(3);
  /** How the muscles of the neck are told to turn the head, a rotation vector in the axes of the trunk, now and one step ago; how it stood one step ago. */
  readonly gaze = new Float64Array(3);
  private readonly gazeBefore = new Float64Array(3);
  private readonly neckBefore = new Float64Array(3);
  /** Center of weight with the head as carved. */
  readonly center = new Float64Array(3);
  /** Height of the center of weight at the last step. */
  private readonly last = { height: 0 };
  private readonly model: TrunkModel;
  private readonly neck: Float64Array;
  private readonly points: number;
  private readonly faceCount: number;
  /** Weights first, then faces: the last two places and speeds in the world, where they would be without forces, speed against the water without their own share. Per face: speed through the water times its normal, twice; what turns it. */
  private readonly at: Float64Array;
  private readonly atBefore: Float64Array;
  private readonly speed: Float64Array;
  private readonly speedBefore: Float64Array;
  private readonly aim: Float64Array;
  private readonly bias: Float64Array;
  private readonly flow: Float64Array;
  private readonly flowGain: Float64Array;
  private readonly normal: Float64Array;
  private readonly through: Float64Array;
  private readonly throughBefore: Float64Array;
  private readonly swing: Float64Array;
  /** Per face the mass of water that breaks away in a scaled s at the pace of this step. */
  private readonly shed: Float64Array;

  /** `neck`: where the head turns against the mantle, told in the axes of the trunk, lengths. */
  constructor(model: TrunkModel, neck: Float64Array) {
    this.model = model;
    this.neck = neck;
    this.points = model.weights.length / 4;
    this.faceCount = model.faces.length / 8;
    const all = (this.points + this.faceCount) * 3,
      list = (): Float64Array => new Float64Array(all);
    this.at = list();
    this.atBefore = list();
    this.speed = list();
    this.speedBefore = list();
    this.aim = list();
    this.bias = list();
    this.flow = list();
    this.flowGain = list();
    this.normal = new Float64Array(this.faceCount * 3);
    this.through = new Float64Array(this.faceCount * 3);
    this.throughBefore = new Float64Array(this.faceCount * 3);
    this.swing = new Float64Array(this.faceCount * 3);
    this.shed = new Float64Array(this.faceCount);
    let mass = 0;
    for (let p = 0; p < this.points; p++) {
      const m = model.weights[p * 4 + 3]!;
      mass += m;
      for (let c = 0; c < 3; c++) this.center[c]! += m * model.weights[p * 4 + c]!;
    }
    for (let c = 0; c < 3; c++) this.center[c]! /= mass;
    this.mass = mass;
  }

  settle(pose: Pose): void {
    toWorld(pose, this.center, 0, HERE, 0);
    this.last.height = HERE[1]!;
    this.upBefore.set(pose.turn.subarray(3, 6));
    this.neckBefore.set(pose.neck);
    this.each((from, f, p, onHead) => {
      this.lay(pose, from, f, onHead);
      toWorld(pose, LAID, 0, this.at, p);
    });
    this.atBefore.set(this.at);
  }

  get memory(): Part['memory'] {
    return [
      this.at,
      this.atBefore,
      this.speed,
      this.speedBefore,
      this.through,
      this.throughBefore,
      this.trimBefore,
      this.upBefore,
      this.gazeBefore,
      this.neckBefore,
      this.last,
    ];
  }

  layTried(): void {
    /* both bodies are stiff, and how they stand is told by the shared numbers */
  }

  prepare({ now: near, one, two, on }: Stride, pose: Pose, around: Around): void {
    const { speed: FLOW, gain } = around;
    const { at, atBefore, speed, speedBefore, aim, bias, flow, flowGain } = this;
    this.each((_, __, p) => {
      around.ask(at[p]!, at[p + 1]!, at[p + 2]!);
      for (let axis = 0; axis < 3; axis++) {
        flow[p + axis] = FLOW[axis]!;
        flowGain[p + axis] = gain[axis]!;
        const known = one * at[p + axis]! + two * atBefore[p + axis]!,
          change = one * speed[p + axis]! + two * speedBefore[p + axis]!;
        aim[p + axis] = (gain[axis]! - near * known - change) / (near * near);
        bias[p + axis] = known - FLOW[axis]!;
      }
    });
    for (let f = 0; f < this.faceCount; f++) {
      const { normal, swing } = this,
        p = (this.points + f) * 3,
        n = f * 3,
        taken = this.model.faces[f * 8 + 7]!;
      this.face(pose, f);
      turned(pose, FACING, 0, normal, n);
      let through = 0,
        ahead = 0;
      for (let axis = 0; axis < 3; axis++) {
        HERE[axis] = speed[p + axis]! + on * (speed[p + axis]! - speedBefore[p + axis]!) - flow[p + axis]!;
        through += HERE[axis]! * normal[n + axis]!;
        ahead += HERE[axis]! * pose.turn[axis * 3 + 2]!;
      }
      this.shed[f] = BREAKS_AWAY * Math.abs(ahead) * this.model.sheds[f * 2 + (ahead > 0 ? 0 : 1)]!;
      for (let axis = 0; axis < 3; axis++) swing[n + axis] = -taken * through * HERE[axis]!;
    }
  }

  sum({ h, now: near, one, two }: Stride, pose: Pose, by?: OnShared, withCurvature = false): number {
    const { model, aim, bias, normal, points } = this;
    let total = 0;
    this.each((from, f, p, onHead) => {
      this.lay(pose, from, f, onHead);
      toWorld(pose, LAID, 0, HERE, 0);
      const arm = onHead ? this.arm() : undefined,
        k = p / 3 - points;
      if (k < 0) {
        const heavy = model.weights[f + 3]! * near * near,
          o0 = HERE[0]! - aim[p]!,
          o1 = HERE[1]! - aim[p + 1]!,
          o2 = HERE[2]! - aim[p + 2]!;
        total += (heavy * (o0 * o0 + o1 * o1 + o2 * o2)) / 2;
        if (!by) return;
        pressWorld(by, pose, heavy * o0, heavy * o1, heavy * o2, arm);
        if (withCurvature) hold(by, heavy, 0, LAID[0]!, LAID[1]!, LAID[2]!, 0, 0, 0, arm);
        return;
      }
      const n0 = normal[k * 3]!,
        n1 = normal[k * 3 + 1]!,
        n2 = normal[k * 3 + 2]!,
        area = model.faces[f + 6]!,
        taken = model.faces[f + 7]!,
        shed = this.shed[k]!,
        v0 = near * HERE[0]! + bias[p]!,
        v1 = near * HERE[1]! + bias[p + 1]!,
        v2 = near * HERE[2]! + bias[p + 2]!,
        through = v0 * n0 + v1 * n1 + v2 * n2,
        fast = Math.abs(through),
        b0 = one * this.through[k * 3]! + two * this.throughBefore[k * 3]!,
        b1 = one * this.through[k * 3 + 1]! + two * this.throughBefore[k * 3 + 1]!,
        b2 = one * this.through[k * 3 + 2]! + two * this.throughBefore[k * 3 + 2]!;
      total += ((area * fast ** 3) / 6 + (shed * fast ** 2) / 2 + taken * ((near * fast ** 2) / 2 + b0 * v0 + b1 * v1 + b2 * v2)) / near;
      // the face turns with what it belongs to: its normal now, and what pulls it, told in the axes of the trunk
      this.face(pose, k);
      toTrunk(pose, this.swing[k * 3]!, this.swing[k * 3 + 1]!, this.swing[k * 3 + 2]!);
      const [mx, my, mz] = FACING as unknown as readonly [number, number, number],
        [ax, ay, az] = TOLD as unknown as readonly [number, number, number];
      total += ax * mx + ay * my + az * mz;
      if (!by) return;
      couple(by, my * az - mz * ay, mz * ax - mx * az, mx * ay - my * ax, onHead);
      const press = ((area * fast) / 2 + shed + taken * near) * through;
      pressWorld(by, pose, press * n0 + taken * b0, press * n1 + taken * b1, press * n2 + taken * b2, arm);
      if (!withCurvature) return;
      toTrunk(pose, n0, n1, n2);
      hold(by, 0, (area * fast + shed + taken * near) * near, LAID[0]!, LAID[1]!, LAID[2]!, TOLD[0]!, TOLD[1]!, TOLD[2]!, arm);
    });
    return total + this.gasPulls(pose, by, withCurvature) + this.neckHolds(h, pose, by, withCurvature);
  }

  /** More gas than weight lifts him, less lets him sink; and the gas pulls up and the weight down: least when the one lies above the other. */
  private gasPulls({ place, turn }: Pose, by: OnShared | undefined, withCurvature: boolean): number {
    const { center, mass, gas, model } = this,
      [ux, uy, uz] = [turn[3]!, turn[4]!, turn[5]!],
      [aside, ahead] = [this.trim[0]!, this.trim[1]!],
      upright = aside * ux + uy + ahead * uz,
      height = place[1]! + ux * center[0]! + uy * center[1]! + uz * center[2]!;
    if (by) {
      push(by, center[0]!, center[1]!, center[2]!, -gas * mass * ux, -gas * mass * uy, -gas * mass * uz);
      couple(
        by,
        -model.righting * (uz - ahead * uy),
        -model.righting * (ahead * ux - aside * uz),
        -model.righting * (aside * uy - ux),
        false,
      );
      if (withCurvature) {
        const firm = model.righting * Math.max(upright, 0);
        by.stiff[3 * SHARED + 3]! += firm;
        by.stiff[5 * SHARED + 5]! += firm;
      }
    }
    return model.righting * (1 - upright) - gas * mass * height;
  }

  /** The muscles of the neck pull the head to where they are told, its flesh follows with a lag, and it ends somewhere. */
  private neckHolds(h: number, { neck }: Pose, by: OnShared | undefined, withCurvature: boolean): number {
    const { gaze, neckBefore } = this,
      { neckFirm } = this.model,
      lag = NECK_LAGS / h;
    let total = 0;
    for (let k = 0; k < 3; k++) {
      const off = neck[k]! - gaze[k]!,
        gone = neck[k]! - neckBefore[k]!,
        share = neck[k]! / NECK_ENDS[k]!,
        left = 1 - share * share;
      if (!(left > 0)) return Infinity;
      total += neckFirm[k]! * ((off * off + lag * gone * gone) / 2 + endOf(share, NECK_ENDS[k]!));
      if (!by) continue;
      by.neck[k]! += neckFirm[k]! * (off + lag * gone + (2 * ENDS_FIRM * NECK_ENDS[k]! * share ** 3) / left);
      if (withCurvature)
        by.stiff[(6 + k) * SHARED + 6 + k]! +=
          neckFirm[k]! * (1 + lag + (2 * ENDS_FIRM * share ** 2 * (3 - share * share)) / (left * left));
    }
    return total;
  }

  close({ h, now: near, one, two }: Stride, pose: Pose, _around: Around): void {
    const { model, at, atBefore, speed, speedBefore, book, points, through, throughBefore, normal } = this;
    toWorld(pose, this.center, 0, HERE, 0);
    book.wind += this.gas * this.mass * (HERE[1]! - this.last.height); // work of the gas, entered with the wind
    this.last.height = HERE[1]!;
    const up = pose.turn.subarray(3, 6),
      { trim, trimBefore, upBefore, gaze, gazeBefore, neckBefore } = this;
    book.stored = model.righting * (1 - trim[0]! * up[0]! - up[1]! - trim[1]! * up[2]!);
    book.muscles -=
      (model.righting * ((trim[0]! - trimBefore[0]!) * (up[0]! + upBefore[0]!) + (trim[1]! - trimBefore[1]!) * (up[2]! + upBefore[2]!))) /
      2; // shifting the gas
    for (let k = 0; k < 3; k++) {
      const off = pose.neck[k]! - gaze[k]!,
        was = neckBefore[k]! - gazeBefore[k]!,
        gone = pose.neck[k]! - neckBefore[k]!;
      book.stored += model.neckFirm[k]! * ((off * off) / 2 + endOf(pose.neck[k]! / NECK_ENDS[k]!, NECK_ENDS[k]!));
      book.heatInFlesh += ((model.neckFirm[k]! * NECK_LAGS) / h) * gone * gone;
      book.muscles -= (model.neckFirm[k]! * (off + was) * (gaze[k]! - gazeBefore[k]!)) / 2;
    }
    trimBefore.set(trim);
    upBefore.set(up);
    gazeBefore.set(gaze);
    neckBefore.set(pose.neck);
    this.each((from, f, p, onHead) => {
      this.lay(pose, from, f, onHead);
      toWorld(pose, LAID, 0, HERE, 0);
      const face = p / 3 - points;
      let own = 0,
        cross = 0;
      for (let axis = 0; axis < 3; axis++) {
        const v = near * HERE[axis]! + one * at[p + axis]! + two * atBefore[p + axis]!;
        speedBefore[p + axis] = speed[p + axis]!;
        speed[p + axis] = v;
        own += v * v;
        if (face < 0) book.wind += model.weights[f + 3]! * this.flowGain[p + axis]! * (HERE[axis]! - at[p + axis]!);
        atBefore[p + axis] = at[p + axis]!;
        at[p + axis] = HERE[axis]!;
        if (face >= 0) cross += (v - this.flow[p + axis]!) * normal[face * 3 + axis]!;
      }
      if (face < 0) {
        book.stored += (model.weights[f + 3]! * own) / 2;
        return;
      }
      const area = model.faces[f + 6]!,
        taken = model.faces[f + 7]!,
        drag = ((area * Math.abs(cross)) / 2 + this.shed[face]!) * cross;
      for (let axis = 0; axis < 3; axis++) {
        const k = face * 3 + axis,
          n = normal[k]!;
        book.wind -= (drag * n + taken * (near * cross * n + one * through[k]! + two * throughBefore[k]!)) * this.flow[p + axis]! * h;
        throughBefore[k] = through[k]!;
        through[k] = cross * n;
      }
      book.heatInWater += drag * cross * h;
      book.stored += (taken * cross * cross) / 2;
    });
  }

  /** All weights, then all faces: the list a place stands in, where, its number in the lists of the world, and whether it belongs to the head. */
  private each(visit: (from: Float64Array, f: number, p: number, onHead: boolean) => void): void {
    const { weights, faces, headWeights, headFaces } = this.model;
    for (let p = 0; p < this.points; p++) visit(weights, p * 4, p * 3, p >= this.points - headWeights);
    for (let f = 0; f < this.faceCount; f++) visit(faces, f * 8, (this.points + f) * 3, f >= this.faceCount - headFaces);
  }

  /** A place as the head stands now, told in the axes of the trunk: into LAID. */
  private lay({ head }: Pose, from: Float64Array, f: number, onHead: boolean): void {
    const { neck } = this;
    if (!onHead) {
      for (let k = 0; k < 3; k++) LAID[k] = from[f + k]!;
      return;
    }
    const x = from[f]! - neck[0]!,
      y = from[f + 1]! - neck[1]!,
      z = from[f + 2]! - neck[2]!;
    for (let k = 0; k < 3; k++) LAID[k] = neck[k]! + head[k * 3]! * x + head[k * 3 + 1]! * y + head[k * 3 + 2]! * z;
  }

  /** The direction of face k as the head stands now, told in the axes of the trunk: into FACING. */
  private face({ head }: Pose, k: number): void {
    const { faces, headFaces } = this.model,
      f = k * 8 + 3,
      x = faces[f]!,
      y = faces[f + 1]!,
      z = faces[f + 2]!;
    if (k < this.faceCount - headFaces) FACING.set([x, y, z]);
    else for (let c = 0; c < 3; c++) FACING[c] = head[c * 3]! * x + head[c * 3 + 1]! * y + head[c * 3 + 2]! * z;
  }

  /** The way from the neck to the place in LAID. */
  private arm(): readonly [number, number, number] {
    const { neck } = this;
    return [LAID[0]! - neck[0]!, LAID[1]! - neck[1]!, LAID[2]! - neck[2]!];
  }
}

/** Energy of a neck of firmness 1 that has gone this share of the way to its end. */
function endOf(share: number, end: number): number {
  const square = share * share;
  return -ENDS_FIRM * end * end * (Math.log(1 - square) + square);
}

/** A direction or force of the world told in the axes of the trunk: into TOLD. */
function toTrunk({ turn: R }: Pose, x: number, y: number, z: number): void {
  for (let k = 0; k < 3; k++) TOLD[k] = R[k]! * x + R[3 + k]! * y + R[6 + k]! * z;
}

/** A force of the world at the place in LAID. */
function pressWorld(
  by: OnShared,
  pose: Pose,
  f0: number,
  f1: number,
  f2: number,
  arm: readonly [number, number, number] | undefined,
): void {
  toTrunk(pose, f0, f1, f2);
  push(by, LAID[0]!, LAID[1]!, LAID[2]!, TOLD[0]!, TOLD[1]!, TOLD[2]!, arm);
}

const HERE = new Float64Array(3),
  LAID = new Float64Array(3),
  FACING = new Float64Array(3),
  TOLD = new Float64Array(3);
