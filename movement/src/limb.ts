/**
 * Owns: one soft limb (arm, feeler, whisker, claw) as a part of the animal: its chain (chain.ts) with flesh, muscles, weight
 *   and water. There is no bone in it: every piece bends, is drawn long and thin or drawn in and thick, each by itself, and
 *   keeps its volume. So a piece drawn long bends more easily and offers the water less, and a pull goes through the whole
 *   limb. A bend tighter than the limb is thick, and pressing a piece to nothing, cost energy without bound.
 *   Its muscles are told a shape, not a pull: what they have to aim at so that the limb comes to lie so follows from the law of
 *   its flesh, which pulls back.
 * Does not own: who tells it its shape (limb-nerve.ts, reach.ts), the touch between limbs, its skin.
 * Units as in part.ts.
 */
import { Chain, DRAWN, grownAt, MODES, NEAR, WAYS, type LimbModel } from './chain.ts';
import type { LimbFlesh } from './flesh.ts';
import { emptyBook, hold, holdBy, push, SHARED, toWorld, couple, turnNeck, type Book, type OnShared, type Part } from './part.ts';
import type { Pose } from './pose.ts';
import type { Stand, Touchable } from './skins.ts';
import type { Stride } from './stride.ts';
import type { Around } from './water.ts';

export class Limb extends Chain implements Part, Touchable {
  /** Numbers of the three splines in turn: bend about the first and the second axis of the flesh, rad a relaxed length; how far it is drawn long (chain.ts). */
  readonly u: Float64Array;
  readonly uBefore: Float64Array;
  readonly tried: Float64Array;
  readonly slope: Float64Array;
  readonly stiff: Float64Array;
  readonly mixed: Float64Array;
  readonly strides: Float64Array;
  readonly band: number;
  readonly book: Book = emptyBook();
  /** What presses its points (skins.ts), set before `sum`. */
  readonly outer: Float64Array;
  readonly outerHeld: Float64Array;
  readonly pushedHeld: Float64Array;
  readonly byParts: Float64Array;
  readonly thick: Float64Array;
  readonly squeezed: Float64Array;
  readonly squeezedHeld: Float64Array;
  /** The shape that it shall take: per piece its bend about both axes, rad a length, and the logarithm of how many times its relaxed length (chain.ts: WAYS); and how firmly the muscles hold it there, 0 to 1 and more where the limb is slim. */
  readonly shall: Float64Array;
  readonly firmly: Float64Array;
  /** Per joint, about both axes, rad a relaxed length: how far its muscles have given way to what other parts of him press on the limb beyond it. */
  readonly yields: Float64Array;
  /** What the muscles aim at for that: bend per joint and mode, and how long they want every piece, told in the same way. */
  private readonly aimAt: Float64Array;
  private readonly longAt: Float64Array;
  /** The shape in which he was stood up, told as `shall` is; from the first step on only what of it his nerve does not tell by itself. */
  readonly holds: Float64Array;

  private readonly flesh: LimbFlesh;
  /** Bend per joint and mode at the last step, and what the muscles aimed at then. */
  private readonly bendBefore: Float64Array;
  private readonly aimBefore: Float64Array;
  /** The same for how far every piece is drawn long. */
  private readonly drawnBefore: Float64Array;
  private readonly longBefore: Float64Array;
  private readonly heavy: Float64Array;
  /** Relaxed: what every point offers the stream, how firmly every joint keeps its bend, the volume of every piece; and the first two as the limb is now. */
  private readonly wideRelaxed: Float64Array;
  private readonly firmRelaxed: Float64Array;
  private readonly flesh3: Float64Array;
  private readonly wide: Float64Array;
  private readonly firm: Float64Array;
  private readonly at: Float64Array;
  private readonly atBefore: Float64Array;
  private readonly speed: Float64Array;
  private readonly speedBefore: Float64Array;
  private readonly cross: Float64Array;
  private readonly crossBefore: Float64Array;
  private readonly aim: Float64Array;
  private readonly bias: Float64Array;
  private readonly flow: Float64Array;
  private readonly flowGain: Float64Array;
  private readonly along: Float64Array;
  private readonly rub: Float64Array;
  /** Per point: how it goes through the water, as told for this balance; and per piece what turns it, by the water it carries. */
  private readonly told: Float64Array;
  private readonly swing: Float64Array;
  /** While a balance is summed: per point its force, how firmly water and weight hold it and how much less along the limb, that direction; per piece the couple of the carried water; per joint and mode the moment of the flesh, per joint its firmness; how every number moves every point. */
  private readonly hand: {
    readonly FORCE: Float64Array;
    readonly HELD: Float64Array;
    readonly LESS: Float64Array;
    readonly ALONG: Float64Array;
    readonly COUPLE: Float64Array;
    readonly LEAN: Float64Array;
    readonly DRAW: Float64Array;
    readonly OWN: Float64Array;
    readonly DRAWS: Float64Array;
    readonly GOES: Float64Array;
  };

  /** `neck`: where the head turns, for a limb that hangs on it. */
  constructor(model: LimbModel, flesh: LimbFlesh, neck?: Float64Array) {
    const { pieces, knots, length, radius } = model,
      list = (n: number): Float64Array => new Float64Array(n),
      rows = knots * WAYS,
      points = pieces + 1;
    super(model, neck);
    this.flesh = flesh;
    this.band = rows;
    this.u = list(rows);
    this.uBefore = list(rows);
    this.tried = list(rows);
    this.slope = list(rows);
    this.stiff = list(rows * rows);
    this.mixed = list(rows * SHARED);
    this.strides = this.stridesOf(model);
    this.outer = list(points * 3);
    this.outerHeld = list(points * 6);
    this.pushedHeld = list(points * 6);
    this.byParts = list(points * 3);
    this.yields = list(pieces * MODES);
    this.thick = list(pieces).fill(1);
    this.squeezed = list(pieces);
    this.squeezedHeld = list(pieces);
    this.shall = list(pieces * WAYS);
    this.aimAt = list(pieces * MODES);
    this.firmly = list(pieces);
    this.longAt = list(pieces);
    this.holds = list(pieces * WAYS);
    this.bendBefore = list(pieces * MODES);
    this.aimBefore = list(pieces * MODES);
    this.drawnBefore = list(pieces);
    this.longBefore = list(pieces);
    this.heavy = list(points);
    this.wideRelaxed = list(points);
    this.firmRelaxed = list(pieces);
    this.flesh3 = list(pieces);
    this.told = list(points * 3);
    this.swing = list(pieces * 3);
    this.at = list(points * 3);
    this.atBefore = list(points * 3);
    this.speed = list(points * 3);
    this.speedBefore = list(points * 3);
    this.cross = list(points * 3);
    this.crossBefore = list(points * 3);
    this.aim = list(points * 3);
    this.bias = list(points * 3);
    this.flow = list(points * 3);
    this.flowGain = list(points * 3);
    this.along = list(points * 3);
    this.rub = list(points);
    this.hand = {
      FORCE: list(points * 3),
      HELD: list(points),
      LESS: list(points),
      ALONG: list(points * 3),
      COUPLE: list(pieces * 3),
      LEAN: list(pieces * MODES),
      DRAW: list(pieces),
      OWN: list(pieces),
      DRAWS: list(pieces),
      GOES: list(rows * points * 3),
    };
    for (let j = 0; j < pieces; j++) {
      this.firmRelaxed[j] = (Math.PI / 4) * radius[j]! ** 4 * this.span[j]!;
      this.flesh3[j] = Math.PI * ((radius[j]! + radius[j + 1]!) / 2) ** 2 * length[j]!;
      for (const p of [j, j + 1]) {
        this.heavy[p]! += this.flesh3[j]! / 2;
        this.wideRelaxed[p]! += ((radius[j]! + radius[j + 1]!) * length[j]!) / 2;
      }
    }
    this.wide = this.wideRelaxed.slice();
    this.firm = this.firmRelaxed.slice();
  }

  /** No joint shall turn by more than a share of what the flesh allows there, and no piece be drawn by more than a share of itself. */
  private stridesOf({ pieces, knots, knot, weight, most }: LimbModel): Float64Array {
    const strides = new Float64Array(knots * WAYS).fill(Infinity);
    for (let j = 0; j < pieces; j++)
      for (let i = 0; i < NEAR; i++) {
        const row = (knot[j]! + i) * WAYS,
          w = weight[j * NEAR + i]!;
        for (let m = 0; m < MODES; m++) strides[row + m] = Math.min(strides[row + m]!, (STRIDE * most[j]!) / this.span[j]! / w);
        strides[row + DRAWN] = Math.min(strides[row + DRAWN]!, LONGER / w);
      }
    return strides;
  }

  /** Flesh drawn long is thinner: it bends the more easily (a piece l times as long, for the same turn, l^3 times) and offers less to the stream. Told once a step, as it stands at its beginning; what the change stores or frees is work of the muscles. */
  private thin(): void {
    const { model, stretch, firm, firmRelaxed, wide, wideRelaxed, bend, flesh, book } = this,
      { pieces } = model;
    for (let j = 0; j < pieces; j++) {
      const now = firmRelaxed[j]! / stretch[j]! ** 3;
      book.muscles += ((now - firm[j]!) * flesh.soft * (bend[j * MODES]! ** 2 + bend[j * MODES + 1]! ** 2)) / 2;
      firm[j] = now;
    }
    for (let q = 0; q <= pieces; q++) wide[q] = wideRelaxed[q]! * Math.sqrt(stretch[Math.min(q, pieces - 1)]!);
  }

  /** Volume of its flesh. */
  get volume(): number {
    return this.heavy.reduce((a, b) => a + b, 0);
  }

  /** How firmly it stands behind the middle of every piece: at its root nothing gives way, farther out every joint before the piece does. */
  get stands(): readonly Stand[] {
    const { model, firm, span, flesh } = this,
      { pieces, length, radius } = model,
      far = new Float64Array(pieces + 1);
    for (let j = 0; j < pieces; j++) far[j + 1] = far[j]! + length[j]!;
    return Array.from({ length: pieces }, (_, piece): Stand => {
      const s = (far[piece]! + far[piece + 1]!) / 2,
        thick = (radius[piece]! + radius[piece + 1]!) / 2;
      let gives = 0;
      for (let j = 0; j <= piece; j++)
        if (firm[j]) gives += ((s - far[j]!) * span[j]! * grownAt(model, j)) ** 2 / (firm[j]! * (flesh.soft + flesh.held));
      return { firm: 1 / gives, heavy: 2 * Math.PI * STANDS_TOGETHER * thick ** 3 };
    });
  }

  /** What it is bent to now is the shape in which he stands, and has stood until now. */
  standSo(): void {
    const { holds, bend, stretch } = this;
    stretch.forEach((long, j) => {
      const drawn = Math.log(long);
      holds.set([bend[j * MODES]!, bend[j * MODES + 1]!, drawn], j * WAYS);
      this.drawnBefore[j] = this.longBefore[j] = drawn;
    });
    for (const own of [this.bendBefore, this.aimBefore]) own.set(bend);
  }
  /** After the nerve has told it: the muscles hold so much of what is left of the shape in which he was stood up, 0 .. 1, that in the `first` step he stands just so. */
  keepStanding(much: number, first: boolean): void {
    const { shall, holds } = this;
    for (let k = 0; k < holds.length; k++) {
      if (first) holds[k]! -= shall[k]!;
      shall[k]! += much * holds[k]!;
    }
  }

  /** What the muscles have to aim at so that the limb lies as it shall when nothing else pulls on it: as `energy` tells, flesh that is bent or drawn pulls back. A joint is never told to bend tighter than it can. */
  private aimForShape(): void {
    const { model, shall, aimAt, longAt, span, flesh } = this,
      { carved, radius, most } = model;
    for (let j = 0; j < model.pieces; j++) {
      const k = j * WAYS,
        // against so much of what the flesh pulls the muscles aim farther; limp ones aim at nothing
        held = flesh.held * this.firmly[j]!,
        against = held ? flesh.soft / held : 0,
        first = carved[j * 3]! + span[j]! * shall[k]!,
        second = carved[j * 3 + 1]! + span[j]! * shall[k + 1]!,
        within = Math.min(1, (TIGHTEST * most[j]!) / (Math.hypot(first, second) || 1)),
        press = (2 * SQUEEZE * span[j]!) / (radius[j]! ** 2 * (most[j]! ** 2 - within ** 2 * (first ** 2 + second ** 2)));
      for (const [m, turned] of [within * first, within * second].entries()) {
        const bend = (turned - carved[j * 3 + m]!) / span[j]!;
        aimAt[j * MODES + m] = bend + against * (bend + press * turned);
      }
      const drawn = shall[k + DRAWN]!,
        pulls = Math.exp(2 * drawn) - Math.exp(-drawn) + 12 * FIRMS * drawn ** 3;
      longAt[j] = drawn - Math.log(drawnBy(-against * pulls));
    }
  }

  settle(pose: Pose): void {
    this.lay(this.u, pose.head);
    for (let p = 0; p < this.points.length; p += 3) toWorld(pose, this.points, p, this.at, p);
    this.atBefore.set(this.at);
  }

  get memory(): readonly Float64Array[] {
    return [
      this.u,
      this.uBefore,
      this.at,
      this.atBefore,
      this.speed,
      this.speedBefore,
      this.cross,
      this.crossBefore,
      this.bendBefore,
      this.aimBefore,
      this.drawnBefore,
      this.longBefore,
      this.wide,
      this.firm,
      this.holds,
      this.yields,
    ];
  }

  layTried(pose: Pose): void {
    this.layAs(this.tried, pose);
  }
  /** Lays itself as its numbers are now: after they were set from outside. */
  layAgain(pose: Pose): void {
    this.layAs(this.u, pose);
  }
  private layAs(u: Float64Array, pose: Pose): void {
    this.lay(u, pose.head);
    // flesh keeps its volume: what is drawn long is as much thinner
    for (let j = 0; j < this.thick.length; j++) this.thick[j] = 1 / Math.sqrt(this.stretch[j]!);
  }

  prepare({ now: near, one, two }: Stride, pose: Pose, around: Around): void {
    const { speed: FLOW, gain } = around;
    const { model, at, atBefore, speed, speedBefore, aim, bias, along, axes, rub, flesh, wide, told } = this,
      { pieces } = model,
      R = pose.turn;
    this.aimForShape();
    this.lay(this.u, pose.head);
    this.thin();
    this.lay(this.tried, pose.head);
    for (let q = 0; q <= pieces; q++) {
      const p = q * 3,
        before = Math.max(q - 1, 0) * 9,
        after = Math.min(q, pieces - 1) * 9;
      let long = 0,
        past = 0;
      for (let axis = 0; axis < 3; axis++) {
        let sum = 0;
        for (let k = 0; k < 3; k++) sum += R[axis * 3 + k]! * (axes[before + k * 3 + 2]! + axes[after + k * 3 + 2]!);
        along[p + axis] = sum;
        long += sum * sum;
      }
      long = Math.sqrt(long);
      around.ask(at[p]!, at[p + 1]!, at[p + 2]!);
      for (let axis = 0; axis < 3; axis++) {
        this.flow[p + axis] = FLOW[axis]!;
        this.flowGain[p + axis] = gain[axis]!;
        along[p + axis]! /= long;
        const known = one * at[p + axis]! + two * atBefore[p + axis]!,
          change = one * speed[p + axis]! + two * speedBefore[p + axis]!;
        aim[p + axis] = (gain[axis]! / flesh.density - near * known - change) / (near * near);
        bias[p + axis] = known - FLOW[axis]!;
        past += (speed[p + axis]! - FLOW[axis]!) ** 2;
      }
      rub[q] = flesh.dragAlong * Math.sqrt(past) * Math.PI * wide[q]!;
      for (let axis = 0; axis < 3; axis++) told[p + axis] = speed[p + axis]! - FLOW[axis]!;
    }
  }

  /**
   * The balance was found with the speeds that were told before it: tells them anew from where it has led, and whether that
   * makes a difference. Told only once, a slim tip that flicks would always feel the flick before, and jump to and fro.
   */
  tellAgain({ now: near }: Stride, { place: X, turn: R }: Pose): boolean {
    const { points, bias, told, model } = this,
      { pieces, length } = model;
    let counts = false;
    for (let q = 0; q <= pieces; q++) {
      const p = q * 3;
      let was = 0,
        is = 0;
      this.tangent(q);
      for (let axis = 0; axis < 3; axis++) {
        V[axis] =
          near * (X[axis]! + R[axis * 3]! * points[p]! + R[axis * 3 + 1]! * points[p + 1]! + R[axis * 3 + 2]! * points[p + 2]!) +
          bias[p + axis]!;
        const on = R[axis * 3]! * T[0]! + R[axis * 3 + 1]! * T[1]! + R[axis * 3 + 2]! * T[2]!;
        was += told[p + axis]! * on;
        is += V[axis]! * on;
      }
      const off = Math.hypot(...[0, 1, 2].map((axis) => is * V[axis]! - was * told[p + axis]!));
      // a couple moves the ends of its piece by so much
      if (off > TOLD_WELL * 2 * length[Math.min(q, pieces - 1)]! * near * near) counts = true;
      for (let axis = 0; axis < 3; axis++) told[p + axis] = V[axis]!;
    }
    return counts;
  }

  /** Which way the limb goes at a point, in the axes of the trunk: into T. Returns how long the sum of its two pieces is. */
  private tangent(q: number): number {
    const { axes, model } = this,
      before = Math.max(q - 1, 0) * 9,
      after = Math.min(q, model.pieces - 1) * 9;
    for (let k = 0; k < 3; k++) T[k] = axes[before + k * 3 + 2]! + axes[after + k * 3 + 2]!;
    const long = Math.sqrt(T[0]! ** 2 + T[1]! ** 2 + T[2]! ** 2);
    for (let k = 0; k < 3; k++) T[k]! /= long;
    return long;
  }

  sum({ h, now: near, one, two }: Stride, pose: Pose, by?: OnShared, withCurvature = false): number {
    const {
        model,
        flesh,
        bend,
        bendBefore,
        points,
        axes,
        slope,
        stiff,
        mixed,
        aim,
        bias,
        along,
        rub,
        heavy,
        wide,
        firm,
        span,
        cross,
        crossBefore,
        turns,
        stretch,
        flesh3,
      } = this,
      { pieces, radius, most } = model,
      { FORCE, HELD, LESS, ALONG, COUPLE, LEAN, DRAW, OWN, DRAWS } = this.hand;
    const lag = flesh.lagScaledS / h,
      R = pose.turn,
      X = pose.place,
      rows = this.u.length;
    let total = 0;
    for (let q = 0; q <= pieces; q++) {
      const p = q * 3,
        x = points[p]!,
        y = points[p + 1]!,
        z = points[p + 2]!,
        mass = flesh.density * heavy[q]! * near * near,
        area = flesh.dragAcross * wide[q]!,
        taken = heavy[q]!,
        rubbed = rub[q]!;
      let square = 0,
        past = 0;
      for (let axis = 0; axis < 3; axis++) {
        const w = (AT[axis] = X[axis]! + R[axis * 3]! * x + R[axis * 3 + 1]! * y + R[axis * 3 + 2]! * z);
        O[axis] = w - aim[p + axis]!;
        V[axis] = near * w + bias[p + axis]!;
        square += O[axis]! ** 2;
        past += V[axis]! * along[p + axis]!;
      }
      // across the limb: drag and the water it takes along, along it only friction
      let fast = 0,
        before = 0;
      for (let axis = 0; axis < 3; axis++) {
        const v = (C[axis] = V[axis]! - past * along[p + axis]!),
          b = (B[axis] = one * cross[p + axis]! + two * crossBefore[p + axis]!);
        fast += v * v;
        before += b * V[axis]!;
      }
      const speed = Math.sqrt(fast);
      total += (mass * square) / 2 + ((area * speed ** 3) / 6 + taken * ((near * fast) / 2 + before) + (rubbed * past * past) / 2) / near;
      if (!by) continue;
      for (let axis = 0; axis < 3; axis++)
        W[axis] = mass * O[axis]! + (area * speed * C[axis]!) / 2 + taken * (near * C[axis]! + B[axis]!) + rubbed * past * along[p + axis]!;
      for (let axis = 0; axis < 3; axis++) FORCE[p + axis] = R[axis]! * W[0]! + R[3 + axis]! * W[1]! + R[6 + axis]! * W[2]!;
      const arm = this.armTo(x, y, z);
      push(by, x, y, z, FORCE[p]!, FORCE[p + 1]!, FORCE[p + 2]!, arm);
      // what other parts press on a limb of the head turns the head as well, but not the whole: there it has its answer
      if (arm) turnNeck(by.slope, arm, this.outer[p]!, this.outer[p + 1]!, this.outer[p + 2]!);
      if (withCurvature) {
        // held in every direction, less so along the limb
        const all = mass + ((area * speed) / 2 + taken * near) * near,
          less = rubbed * near - ((area * speed) / 2 + taken * near) * near;
        for (let axis = 0; axis < 3; axis++) T[axis] = R[axis]! * along[p]! + R[3 + axis]! * along[p + 1]! + R[6 + axis]! * along[p + 2]!;
        HELD[q] = all;
        LESS[q] = less;
        ALONG.set(T, p);
        hold(by, all, less, x, y, z, T[0]!, T[1]!, T[2]!, arm);
        if (this.pushedHeld[q * 6]! + this.pushedHeld[q * 6 + 2]! + this.pushedHeld[q * 6 + 5]! > 0)
          holdBy(by, this.pushedHeld, q * 6, x, y, z, arm);
      }
    }
    // the energy of the carried water counts only the way across a limb: so it turns every piece away from the way it goes
    const { swing, told } = this;
    if (by) swing.fill(0);
    for (let q = 0; q <= pieces; q++) {
      const p = q * 3,
        long = this.tangent(q);
      let ahead = 0;
      for (let k = 0; k < 3; k++) {
        V[k] = R[k]! * told[p]! + R[3 + k]! * told[p + 1]! + R[6 + k]! * told[p + 2]!;
        ahead += V[k]! * T[k]!;
      }
      total += (heavy[q]! * ahead * ahead) / 2;
      if (!by) continue;
      for (let k = 0; k < 3; k++) {
        const pull = (heavy[q]! * ahead * (V[k]! - ahead * T[k]!)) / long;
        swing[Math.max(q - 1, 0) * 3 + k]! += pull;
        swing[Math.min(q, pieces - 1) * 3 + k]! += pull;
      }
    }
    if (by)
      for (let j = 0; j < pieces; j++) {
        const q = j * 9,
          a = swing[j * 3]!,
          b = swing[j * 3 + 1]!,
          c = swing[j * 3 + 2]!,
          x = axes[q + 2]!,
          y = axes[q + 5]!,
          z = axes[q + 8]!;
        COUPLE[j * 3] = y * c - z * b;
        COUPLE[j * 3 + 1] = z * a - x * c;
        COUPLE[j * 3 + 2] = x * b - y * a;
        couple(by, COUPLE[j * 3]!, COUPLE[j * 3 + 1]!, COUPLE[j * 3 + 2]!, this.neck !== undefined);
      }
    // the flesh: soft by itself, firm where the muscles hold it, never bent tighter than it is thick
    if (by) {
      slope.fill(0);
      if (withCurvature) {
        stiff.fill(0);
        mixed.fill(0);
      }
    }
    const soft = flesh.soft;
    for (let j = 0; j < pieces; j++) {
      const held = flesh.held * this.firmly[j]!,
        k = j * MODES,
        a = bend[k]!,
        b = bend[k + 1]!,
        A = this.aimAt[k]!,
        D = this.aimAt[k + 1]!,
        da = a - bendBefore[k]!,
        db = b - bendBefore[k + 1]!,
        f = firm[j]!;
      const t0 = turns[j * 3]!,
        t1 = turns[j * 3 + 1]!,
        tight = 1 / most[j]! ** 2,
        left = 1 - (t0 * t0 + t1 * t1) * tight;
      if (!(left > 0)) return Infinity;
      // how far it is drawn long: a rod of flesh that keeps its volume, and firmer the farther it is drawn
      const long = stretch[j]!,
        drawn = Math.log(long),
        pull = long / Math.exp(this.longAt[j]!),
        volume = flesh3[j]!,
        since = drawn - this.drawnBefore[j]!;
      total +=
        volume *
        ((soft * (long * long + 2 / long - 3) + held * (pull * pull + 2 / pull - 3)) / 6 +
          soft * FIRMS * drawn ** 4 +
          ((soft + held) * lag * since * since) / 2);
      if (by) {
        DRAW[j] =
          volume *
            ((soft * (long * long - 1 / long) + held * (pull * pull - 1 / pull)) / 3 +
              4 * soft * FIRMS * drawn ** 3 +
              (soft + held) * lag * since) -
          this.squeezed[j]! / 2;
        DRAWS[j] =
          volume *
            ((soft * (2 * long * long + 1 / long) + held * (2 * pull * pull + 1 / pull)) / 3 +
              12 * soft * FIRMS * drawn * drawn +
              (soft + held) * lag) +
          this.squeezedHeld[j]! / 4;
      }
      total +=
        (f * (soft * (a * a + b * b) + held * ((a - A) ** 2 + (b - D) ** 2) + (soft + held) * lag * (da * da + db * db))) / 2 -
        ((f * soft) / radius[j]! ** 2) * SQUEEZE * Math.log(left);
      if (!by) continue;
      const press = (((2 * f * soft) / radius[j]! ** 2) * SQUEEZE * tight * span[j]!) / left;
      LEAN[k] = f * (soft * a + held * (a - A) + (soft + held) * lag * da) + press * t0;
      LEAN[k + 1] = f * (soft * b + held * (b - D) + (soft + held) * lag * db) + press * t1;
      OWN[j] = f * (soft + held) * (1 + lag) + press * span[j]! * (1 + (2 * (t0 * t0 + t1 * t1) * tight) / left);
    }
    if (!by) return total;
    for (let k = 3; k < FORCE.length; k++) FORCE[k]! += this.outer[k]!;
    this.slopes(FORCE, COUPLE, LEAN, DRAW, slope);
    if (withCurvature) this.curve(rows);
    return total;
  }

  /** The way from the neck to a place, when the limb hangs on the head. */
  private armTo(x: number, y: number, z: number): readonly [number, number, number] | undefined {
    const { neck } = this;
    return neck && [x - neck[0]!, y - neck[1]!, z - neck[2]!];
  }

  /** Curvature by the splines: every number moves the points beyond its joints, and every point is held by its water and weight. */
  private curve(rows: number): void {
    const { model, points, stiff, mixed } = this,
      { pieces, knot, weight } = model,
      { HELD, LESS, ALONG, OWN, DRAWS, GOES } = this.hand;
    this.ways(GOES);
    for (let q = 1; q <= pieces; q++) {
      const H = this.outerHeld.subarray(q * 6, q * 6 + 6) as unknown as readonly [number, number, number, number, number, number],
        P = this.pushedHeld.subarray(q * 6, q * 6 + 6) as unknown as typeof H,
        all = HELD[q]!,
        less = LESS[q]!,
        a0 = ALONG[q * 3]!,
        a1 = ALONG[q * 3 + 1]!,
        a2 = ALONG[q * 3 + 2]!,
        x = points[q * 3]!,
        y = points[q * 3 + 1]!,
        z = points[q * 3 + 2]!,
        arm = this.armTo(x, y, z);
      for (let row = 0; row < rows; row++) {
        const at = (row * (pieces + 1) + q) * 3,
          g0 = GOES[at]!,
          g1 = GOES[at + 1]!,
          g2 = GOES[at + 2]!,
          on = less * (g0 * a0 + g1 * a1 + g2 * a2),
          w0 = all * g0 + on * a0,
          w1 = all * g1 + on * a1,
          w2 = all * g2 + on * a2,
          k0 = w0 + P[0] * g0 + P[1] * g1 + P[3] * g2,
          k1 = w1 + P[1] * g0 + P[2] * g1 + P[4] * g2,
          k2 = w2 + P[3] * g0 + P[4] * g1 + P[5] * g2,
          h0 = w0 + H[0] * g0 + H[1] * g1 + H[3] * g2,
          h1 = w1 + H[1] * g0 + H[2] * g1 + H[4] * g2,
          h2 = w2 + H[3] * g0 + H[4] * g1 + H[5] * g2;
        for (let other = 0; other <= row; other++) {
          const b = (other * (pieces + 1) + q) * 3;
          stiff[row * rows + other]! += h0 * GOES[b]! + h1 * GOES[b + 1]! + h2 * GOES[b + 2]!;
        }
        // what his own parts press on each other holds them against each other, not against the whole
        const c = row * SHARED;
        mixed[c]! += k0;
        mixed[c + 1]! += k1;
        mixed[c + 2]! += k2;
        mixed[c + 3]! += y * k2 - z * k1;
        mixed[c + 4]! += z * k0 - x * k2;
        mixed[c + 5]! += x * k1 - y * k0;
        if (!arm) continue;
        mixed[c + 6]! += arm[1] * k2 - arm[2] * k1;
        mixed[c + 7]! += arm[2] * k0 - arm[0] * k2;
        mixed[c + 8]! += arm[0] * k1 - arm[1] * k0;
      }
    }
    for (let j = 0; j < pieces; j++)
      for (let a = 0; a < NEAR; a++)
        for (let b = 0; b <= a; b++) {
          const w = weight[j * NEAR + a]! * weight[j * NEAR + b]!,
            row = (knot[j]! + a) * WAYS,
            other = (knot[j]! + b) * WAYS;
          for (let m = 0; m < MODES; m++) stiff[(row + m) * rows + other + m]! += OWN[j]! * w;
          stiff[(row + DRAWN) * rows + other + DRAWN]! += DRAWS[j]! * w;
        }
    for (let row = 0; row < rows; row++) stiff[row * rows + row]! += TINY;
  }

  close({ h, now: near, one, two }: Stride, pose: Pose, _around: Around): void {
    const {
      model,
      flesh,
      book,
      at,
      atBefore,
      speed,
      speedBefore,
      cross,
      crossBefore,
      along,
      rub,
      heavy,
      wide,
      bend,
      bendBefore,
      aimAt,
      aimBefore,
      longAt,
      longBefore,
      drawnBefore,
      stretch,
      flesh3,
      firm,
      turns,
    } = this;
    this.lay(this.tried, pose.head);
    book.stored = 0;
    const { flow, flowGain } = this;
    for (let q = 0; q <= model.pieces; q++) {
      const p = q * 3;
      toWorld(pose, this.points, p, O, 0);
      let own = 0,
        past = 0,
        fast = 0;
      for (let axis = 0; axis < 3; axis++) {
        const f = flow[p + axis]!;
        V[axis] = near * O[axis]! + one * at[p + axis]! + two * atBefore[p + axis]!;
        own += V[axis]! ** 2;
        past += (V[axis]! - f) * along[p + axis]!;
      }
      for (let axis = 0; axis < 3; axis++) {
        C[axis] = V[axis]! - flow[p + axis]! - past * along[p + axis]!;
        fast += C[axis]! ** 2;
      }
      const area = flesh.dragAcross * wide[q]!,
        drag = (area * Math.sqrt(fast)) / 2;
      for (let axis = 0; axis < 3; axis++) {
        const f = flow[p + axis]!,
          g = flowGain[p + axis]!;
        book.wind +=
          heavy[q]! * g * (O[axis]! - at[p + axis]!) -
          (drag * C[axis]! +
            heavy[q]! * (near * C[axis]! + one * cross[p + axis]! + two * crossBefore[p + axis]!) +
            rub[q]! * past * along[p + axis]!) *
            f *
            h;
        speedBefore[p + axis] = speed[p + axis]!;
        speed[p + axis] = V[axis]!;
        atBefore[p + axis] = at[p + axis]!;
        at[p + axis] = O[axis]!;
        crossBefore[p + axis] = cross[p + axis]!;
        cross[p + axis] = C[axis]!;
      }
      book.heatInWater += (drag * fast + rub[q]! * past * past) * h;
      book.stored += ((flesh.density * own + fast) * heavy[q]!) / 2;
    }
    for (let j = 0; j < model.pieces; j++)
      for (let m = 0; m < MODES; m++) {
        const held = flesh.held * this.firmly[j]!,
          k = j * MODES + m,
          a = bend[k]!,
          d = a - bendBefore[k]!,
          aimed = (aimAt[k]! + aimBefore[k]!) / 2;
        book.stored +=
          (firm[j]! * flesh.soft * a * a) / 2 -
          (m
            ? 0
            : ((firm[j]! * flesh.soft) / model.radius[j]! ** 2) *
              SQUEEZE *
              Math.log(1 - (turns[j * 3]! ** 2 + turns[j * 3 + 1]! ** 2) / model.most[j]! ** 2));
        book.heatInFlesh += ((firm[j]! * (flesh.soft + held) * flesh.lagScaledS) / h) * d * d;
        book.muscles += firm[j]! * held * (aimed - (a + bendBefore[k]!) / 2) * d;
      }
    for (let j = 0; j < model.pieces; j++) {
      const long = stretch[j]!,
        drawn = Math.log(long),
        d = drawn - drawnBefore[j]!,
        held = flesh.held * this.firmly[j]!,
        // the pull of the muscles halfway through the step
        pull = Math.exp((drawn + drawnBefore[j]!) / 2 - (longAt[j]! + longBefore[j]!) / 2);
      book.stored += flesh3[j]! * flesh.soft * ((long * long + 2 / long - 3) / 6 + FIRMS * drawn ** 4);
      book.heatInFlesh += ((flesh3[j]! * (flesh.soft + held) * flesh.lagScaledS) / h) * d * d;
      book.muscles -= ((flesh3[j]! * held * (pull * pull - 1 / pull)) / 3) * d;
      drawnBefore[j] = drawn;
    }
    longBefore.set(longAt);
    bendBefore.set(bend);
    aimBefore.set(aimAt);
    this.uBefore.set(this.u);
    this.u.set(this.tried);
    this.giveWay(h);
  }

  /**
   * What other parts of him press on it tells its muscles where to give way: every joint goes on yielding by as much as that push
   * would bend it against them, until next to nothing presses any more; all together they turn its tip by no more than GIVES_MOST.
   * Free again it comes back softly. `h`: how long that step was.
   */
  private giveWay(h: number): void {
    const { model, points, axes, byParts, firm, firmly, span, flesh, yields } = this,
      [on, back] = [1 - Math.exp(-h / YIELDS_IN), Math.exp(-h / COMES_BACK)],
      force = [0, 0, 0],
      moment = [0, 0, 0];
    let turns = 0;
    for (let j = model.pieces - 1; j >= 0; j--) {
      const way = [0, 1, 2].map((c) => points[j * 3 + 3 + c]! - points[j * 3 + c]!);
      for (let c = 0; c < 3; c++) force[c]! -= byParts[j * 3 + 3 + c]!;
      for (let c = 0; c < 3; c++) moment[c]! += way[(c + 1) % 3]! * force[(c + 2) % 3]! - way[(c + 2) % 3]! * force[(c + 1) % 3]!;
      const soft = (grownAt(model, j) * span[j]!) / (firm[j]! * (flesh.soft + flesh.held * firmly[j]!)),
        k = j * MODES;
      for (let m = 0; m < MODES; m++) {
        const about = moment[0]! * axes[j * 9 + m]! + moment[1]! * axes[j * 9 + 3 + m]! + moment[2]! * axes[j * 9 + 6 + m]!;
        yields[k + m] = back * (yields[k + m]! + on * soft * about);
      }
      turns += Math.hypot(yields[k]!, yields[k + 1]!) * span[j]!;
    }
    if (turns > GIVES_MOST) for (let k = 0; k < yields.length; k++) yields[k]! *= GIVES_MOST / turns;
  }
}

/** So much of the tightest bend a limb is bent in one try, and so much longer or shorter a piece gets. */
const STRIDE = 0.25,
  LONGER = 0.12;
/** The muscles aim at no more than this share of the tightest bend. */
const TIGHTEST = 0.95;
/** How many times as long as it would like to be a piece is drawn by a pull: where l^2 - 1/l is that pull. */
function drawnBy(pull: number): number {
  let long = pull < 0 ? 1 / (1 - pull) : 1 + pull; // from this side Newton cannot step over it
  for (let k = 0, off = 1; k < 20 && Math.abs(off) > 1e-14; k++) {
    off = (long * long - 1 / long - pull) / (2 * long + 1 / long ** 2);
    long -= off;
  }
  return long;
}
/** Flesh drawn far gets firm: this times the fourth power of the logarithm of its stretch. At twice its length it pulls about twice as hard as it would without. */
const FIRMS = 1.2;
/** The speeds told for the carried water count as true when no point would lie farther from where it does than this, lengths. */
const TOLD_WELL = 5e-5;
/**
 * The reflex of a limb that another part of him is in the way of: within so many scaled s it yields to the push, and free again it
 * comes back within so many. So hardly a twentieth of the push is left. Without it a limb draws itself tight like a spring behind
 * another one and whips off its tip.
 */
const YIELDS_IN = 0.1,
  COMES_BACK = 2,
  /** rad: so far a push turns its tip at the most: a thin one would else fold flat on itself. */
  GIVES_MOST = 2;
/** Pushed at one place, so many of its half thicknesses of a limb give way together. */
const STANDS_TOGETHER = 3;
/** How much of the soft stiffness fights the last squeeze: small, it counts only close to the end. */
const SQUEEZE = 0.02,
  TINY = 1e-16;
const O = new Float64Array(3),
  V = new Float64Array(3),
  C = new Float64Array(3),
  B = new Float64Array(3),
  W = new Float64Array(3),
  AT = new Float64Array(3),
  T = new Float64Array(3);
