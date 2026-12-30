/**
 * Owns: how a soft limb lies: a chain of short pieces. Unknown is how much it bends from piece to piece and how far each
 *   piece is drawn long or drawn in: three smooth functions along the limb. Its flesh keeps its volume, so a piece drawn long
 *   is thinner by itself: thickness is never told. A break, or a piece that leaves the chain, cannot be written down. And how
 *   its points go when the numbers of those functions change.
 * Does not own: its measures (../measure/measure-limb.ts), flesh and water that bend it (limb.ts), postures that are only imagined
 *   (reach.ts).
 * Units as in part.ts.
 */
import { factorBanded, solveFactored } from './banded.ts';
import { axisOf, multiply, slopeByTurn, turnBy } from './pose.ts';
import { cross, dot, unit, type Vec } from './vec.ts';

export interface LimbModel {
  readonly name: string;
  /** Pieces; joints 0 .. pieces - 1 lie before each piece, points 0 .. pieces at the ends. */
  readonly pieces: number;
  /** Place of point 0 and the axes of the flesh it grows from (by columns, the third along the limb), told in the axes of the body. */
  readonly root: Float64Array;
  readonly rootTurn: Float64Array;
  /** Per joint: the turn from the piece before to the next one that it has by nature (3), as a rotation vector in their own axes: a claw is hooked, all else is straight. */
  readonly carved: Float64Array;
  /** Relaxed: per piece its length; per point half the thickness there. */
  readonly length: Float64Array;
  readonly radius: Float64Array;
  /** How far its skin stands off the line at each point, toward SIDES sides (skins.ts): what others feel of it. */
  readonly sides: Float64Array;
  /** How far its skin reaches from the line at each point: of a round limb half its thickness, of a flat one out to its edge. There a bend squeezes the flesh first. */
  readonly wide: Float64Array;
  /** Per joint: it turns less than this, rad. */
  readonly most: Float64Array;
  /** Splines: per joint the first of the four numbers that count, and their weights; how much of the bend the joint takes (0 at the root). */
  readonly knots: number;
  readonly knot: Uint16Array;
  readonly weight: Float64Array;
}

/** So many numbers of a spline count at a joint. */
export const NEAR = 4;
/** Two splines say how it bends: about the first and about the second axis of the flesh, rad for a relaxed length. */
export const MODES = 2;
/** The third says how far it is drawn long: the logarithm of how many times as long a piece is as when relaxed. So many numbers a knot. */
export const DRAWN = 2;
export const WAYS = 3;

/** How far a limb has grown out of the body at a joint: 0 at the root, 1 where it bends freely. */
export const grownAt = ({ weight }: LimbModel, joint: number): number =>
  weight[joint * NEAR]! + weight[joint * NEAR + 1]! + weight[joint * NEAR + 2]! + weight[joint * NEAR + 3]!;
/** The first piece that has grown out: before it limb and trunk are one flesh, and do not press on each other. */
export function outFrom(model: LimbModel): number {
  let piece = 0;
  while (piece < model.pieces && grownAt(model, piece) < 0.99) piece++;
  return piece;
}

export class Chain {
  readonly model: LimbModel;
  /** Told in the axes of the body, for the bend last laid: points, and the axes of the pieces by rows (nine a piece). */
  readonly points: Float64Array;
  readonly axes: Float64Array;
  /** Per joint: how much of it belongs to a length; its bend beyond the carved one (two), rad a length; its whole turn (three). */
  readonly span: Float64Array;
  readonly bend: Float64Array;
  readonly turns: Float64Array;
  /** Per piece: how many times as long it is as when relaxed. */
  readonly stretch: Float64Array;
  /** Where the head turns, for a limb that hangs on it, told in the axes of the trunk. */
  readonly neck: Float64Array | undefined;

  constructor(model: LimbModel, neck?: Float64Array) {
    const { pieces, length } = model;
    this.model = model;
    this.neck = neck;
    this.points = new Float64Array((pieces + 1) * 3);
    this.axes = new Float64Array(pieces * 9);
    this.span = Float64Array.from({ length: pieces }, (_, j) => ((j ? length[j - 1]! : 0) + length[j]!) / 2);
    this.bend = new Float64Array(pieces * MODES);
    this.turns = new Float64Array(pieces * 3);
    this.stretch = new Float64Array(pieces).fill(1);
    this.lay(new Float64Array(model.knots * WAYS));
  }

  /** Lays the chain for the splines `u` (their numbers in turn). `head`: how the head is turned, by rows; left out, it stands as carved. */
  lay(u: ArrayLike<number>, head?: Float64Array): void {
    const { model, bend, points, axes, turns, neck, span, stretch } = this,
      { pieces, knot, weight, carved, length } = model;
    points.set(model.root, 0);
    FRAME.set(model.rootTurn);
    if (neck && head) {
      // the root goes with the head
      const x = model.root[0]! - neck[0]!,
        y = model.root[1]! - neck[1]!,
        z = model.root[2]! - neck[2]!;
      for (let r = 0; r < 3; r++) points[r] = neck[r]! + head[r * 3]! * x + head[r * 3 + 1]! * y + head[r * 3 + 2]! * z;
      multiply(head, model.rootTurn, FRAME);
    }
    for (let j = 0; j < pieces; j++) {
      for (let m = 0; m < MODES; m++) {
        let sum = 0;
        for (let i = 0; i < NEAR; i++) sum += weight[j * NEAR + i]! * u[(knot[j]! + i) * WAYS + m]!;
        bend[j * MODES + m] = sum;
      }
      let drawn = 0;
      for (let i = 0; i < NEAR; i++) drawn += weight[j * NEAR + i]! * u[(knot[j]! + i) * WAYS + DRAWN]!;
      stretch[j] = Math.exp(drawn);
      const a = (turns[j * 3] = carved[j * 3]! + span[j]! * bend[j * MODES]!),
        b = (turns[j * 3 + 1] = carved[j * 3 + 1]! + span[j]! * bend[j * MODES + 1]!),
        c = (turns[j * 3 + 2] = carved[j * 3 + 2]!);
      turnBy(a, b, c, STEP);
      for (let r = 0; r < 3; r++) {
        const x = FRAME[r * 3]!,
          y = FRAME[r * 3 + 1]!,
          z = FRAME[r * 3 + 2]!;
        for (let k = 0; k < 3; k++) axes[j * 9 + r * 3 + k] = x * STEP[k]! + y * STEP[3 + k]! + z * STEP[6 + k]!;
        points[(j + 1) * 3 + r] = points[j * 3 + r]! + length[j]! * stretch[j]! * axes[j * 9 + r * 3 + 2]!;
      }
      for (let k = 0; k < 9; k++) FRAME[k] = axes[j * 9 + k]!;
    }
  }

  /**
   * What acts on the chain becomes the slope by its numbers, added to `slope`: all that acts beyond a joint turns the limb
   * about it, and what pulls beyond a piece draws it long. `force`: three a point, `couple`: three a piece, both in the axes of
   * the body; `lean`: by the bend of every joint; `draw`: by how far every piece is drawn long.
   */
  slopes(force: Float64Array, couple: Float64Array, lean: Float64Array, draw: Float64Array, slope: Float64Array): void {
    const { model, points, axes, turns, span, stretch } = this,
      { pieces, knot, weight, length } = model;
    let F0 = 0,
      F1 = 0,
      F2 = 0,
      M0 = 0,
      M1 = 0,
      M2 = 0;
    for (let j = pieces - 1; j >= 0; j--) {
      const p = (j + 1) * 3,
        o = j * 3,
        x = points[p]! - points[o]!,
        y = points[p + 1]! - points[o + 1]!,
        z = points[p + 2]! - points[o + 2]!;
      F0 += force[p]!;
      F1 += force[p + 1]!;
      F2 += force[p + 2]!;
      M0 += y * F2 - z * F1 + couple[o]!;
      M1 += z * F0 - x * F2 + couple[o + 1]!;
      M2 += x * F1 - y * F0 + couple[o + 2]!;
      // the moment in the axes of the piece, then by the turn at the joint
      const q = j * 9,
        m0 = axes[q]! * M0 + axes[q + 3]! * M1 + axes[q + 6]! * M2,
        m1 = axes[q + 1]! * M0 + axes[q + 4]! * M1 + axes[q + 7]! * M2,
        m2 = axes[q + 2]! * M0 + axes[q + 5]! * M1 + axes[q + 8]! * M2;
      slopeByTurn(turns, o, m0, m1, m2, G);
      for (let m = 0; m < MODES; m++) {
        const all = lean[j * MODES + m]! + span[j]! * G[m]!;
        for (let i = 0; i < NEAR; i++) slope[(knot[j]! + i) * WAYS + m]! += weight[j * NEAR + i]! * all;
      }
      const all = draw[j]! + length[j]! * stretch[j]! * (axes[q + 2]! * F0 + axes[q + 5]! * F1 + axes[q + 8]! * F2);
      for (let i = 0; i < NEAR; i++) slope[(knot[j]! + i) * WAYS + DRAWN]! += weight[j * NEAR + i]! * all;
    }
  }

  /** How every number turns and shifts what lies beyond its joints: into `goes`, a row of all points a number (point 0 stays). */
  ways(goes: Float64Array): void {
    const { model, points, axes, turns, span, stretch } = this,
      { pieces, knots, knot, weight, length } = model;
    for (let row = 0; row < knots * WAYS; row++) {
      const m = row % WAYS,
        k0 = (row - m) / WAYS;
      let t0 = 0,
        t1 = 0,
        t2 = 0,
        d0 = 0,
        d1 = 0,
        d2 = 0;
      for (let j = 0; j < pieces; j++) {
        const i = k0 - knot[j]!,
          counts = i >= 0 && i < NEAR ? weight[j * NEAR + i]! : 0,
          w = m === DRAWN ? 0 : counts * span[j]!;
        if (m === DRAWN && counts) {
          const long = counts * length[j]! * stretch[j]!,
            q = j * 9;
          d0 += long * axes[q + 2]!;
          d1 += long * axes[q + 5]!;
          d2 += long * axes[q + 8]!;
        }
        if (w) {
          axisOf(turns, j * 3, m, G);
          const q = j * 9;
          t0 += w * (axes[q]! * G[0]! + axes[q + 1]! * G[1]! + axes[q + 2]! * G[2]!);
          t1 += w * (axes[q + 3]! * G[0]! + axes[q + 4]! * G[1]! + axes[q + 5]! * G[2]!);
          t2 += w * (axes[q + 6]! * G[0]! + axes[q + 7]! * G[1]! + axes[q + 8]! * G[2]!);
        }
        const p = (j + 1) * 3,
          o = j * 3,
          x = points[p]! - points[o]!,
          y = points[p + 1]! - points[o + 1]!,
          z = points[p + 2]! - points[o + 2]!;
        d0 += t1 * z - t2 * y;
        d1 += t2 * x - t0 * z;
        d2 += t0 * y - t1 * x;
        const at = (row * (pieces + 1) + j + 1) * 3;
        goes[at] = d0;
        goes[at + 1] = d1;
        goes[at + 2] = d2;
      }
    }
  }
}

/**
 * The bend of every joint beyond the carved one with which the limb points at its goal, laid from the root outward: every joint
 * turns all that lies beyond it, as it is carved, toward the goal, by no more than a share of what it can. So a claw keeps its
 * hook. `goalOf`: for every piece the place that the limb shall point at from there; `root`, `rootTurn`: where the limb begins,
 * when that is not as he was carved.
 */
export function bendToward(
  model: LimbModel,
  goalOf: (piece: number) => ArrayLike<number>,
  share: number,
  root: ArrayLike<number> = model.root,
  rootTurn: ArrayLike<number> = model.rootTurn,
): Float64Array {
  const { pieces, carved, length, most } = model,
    beyond = beyondOf(model),
    out = new Float64Array(pieces * MODES),
    frame = Float64Array.from(rootTurn),
    step = new Float64Array(9),
    next = new Float64Array(9),
    at = [root[0]!, root[1]!, root[2]!];
  for (let j = 0; j < pieces; j++) {
    const span = ((j ? length[j - 1]! : 0) + length[j]!) / 2,
      can = grownAt(model, j),
      goal = goalOf(j),
      way = at.map((x, c) => goal[c]! - x),
      far = Math.hypot(...way) || 1;
    // the goal, and what lies beyond, told in the axes of the piece before: the one is turned toward the other about the axis across both
    turnBy(carved[j * 3]!, carved[j * 3 + 1]!, carved[j * 3 + 2]!, step);
    const to = [0, 1, 2].map((k) => (frame[k]! * way[0]! + frame[3 + k]! * way[1]! + frame[6 + k]! * way[2]!) / far) as unknown as Vec,
      is = [0, 1, 2].map(
        (r) => step[r * 3]! * beyond[j * 3]! + step[r * 3 + 1]! * beyond[j * 3 + 1]! + step[r * 3 + 2]! * beyond[j * 3 + 2]!,
      ) as unknown as Vec,
      across = cross(is, to),
      sine = Math.hypot(...across),
      angle = can * Math.min(Math.atan2(sine, dot(is, to)), share * most[j]!),
      a = sine > 1e-9 ? (across[0] / sine) * angle : 0,
      b = sine > 1e-9 ? (across[1] / sine) * angle : 0;
    out[j * MODES] = a / span;
    out[j * MODES + 1] = b / span;
    turnBy(carved[j * 3]! + a, carved[j * 3 + 1]! + b, carved[j * 3 + 2]!, step);
    multiply(frame, step, next);
    frame.set(next);
    for (let c = 0; c < 3; c++) at[c]! += length[j]! * frame[c * 3 + 2]!;
  }
  return out;
}

const beyonds = new WeakMap<LimbModel, Float64Array>();
/** Per joint: in which direction the end of the limb lies from there as it is carved, told in the axes of the piece after it (three, together 1 long). */
function beyondOf(model: LimbModel): Float64Array {
  const known = beyonds.get(model);
  if (known) return known;
  const { pieces, carved, length } = model,
    out = new Float64Array(pieces * 3),
    step = new Float64Array(9);
  let way: Vec = [0, 0, 0];
  for (let j = pieces - 1; j >= 0; j--) {
    way = [way[0], way[1], way[2] + length[j]!];
    out.set(unit(way), j * 3);
    turnBy(carved[j * 3]!, carved[j * 3 + 1]!, carved[j * 3 + 2]!, step);
    way = [0, 1, 2].map((r) => step[r * 3]! * way[0] + step[r * 3 + 1]! * way[1] + step[r * 3 + 2]! * way[2]) as unknown as Vec;
  }
  beyonds.set(model, out);
  return out;
}

/** The numbers of the splines that come nearest to the bends of all joints; nothing is drawn long. */
export function splinesFor({ pieces, knots, knot, weight }: LimbModel, bend: ArrayLike<number>): Float64Array {
  const u = new Float64Array(knots * WAYS);
  for (let m = 0; m < MODES; m++) {
    const held = new Float64Array(knots * knots),
      row = new Float64Array(knots);
    for (let j = 0; j < pieces; j++)
      for (let a = 0; a < NEAR; a++) {
        const k = knot[j]! + a,
          w = weight[j * NEAR + a]!;
        row[k]! += w * bend[j * MODES + m]!;
        for (let b = 0; b <= a; b++) held[k * knots + knot[j]! + b]! += w * weight[j * NEAR + b]!;
      }
    for (let k = 0; k < knots; k++) held[k * knots + k]! += 1e-6; // a number that no joint hangs on stays nothing
    factorBanded(held, knots, NEAR);
    solveFactored(held, row, knots, NEAR);
    for (let k = 0; k < knots; k++) u[k * WAYS + m] = row[k]!;
  }
  return u;
}

const FRAME = new Float64Array(9),
  STEP = new Float64Array(9),
  G = new Float64Array(3);
