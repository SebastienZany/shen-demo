/**
 * Owns: the animal as one body: where it stands, and one step in time of all its parts together.
 *   A step finds the place, the turn and the numbers of all parts at which one function is least: inertia, energy stored,
 *   losses, water, work of the muscles, each counted once. So no part hands a force to another one: what the fin does to the
 *   water moves the trunk in the same step, the whole changes its momentum only through the water, and no step can gain
 *   energy or end in no number, for it only ever goes downhill.
 * Does not own: what the parts are made of (trunk.ts, fin.ts), who leads the muscles (nerve.ts), what is wished (pilot).
 */
import { factorBanded, solveFactored } from './banded.ts';
import { emptyBook, SHARED, type Book, type OnShared, type Part } from './part.ts';
import type { Remembers } from './memory.ts';
import {
  copyPose,
  movePose,
  multiply,
  restingPose,
  slopeByTurn,
  slopeByWay,
  trueTurn,
  turnBy,
  turnHead,
  turnOf,
  type Pose,
} from './pose.ts';
import { HEAD, WHOLE } from './skins.ts';
import { GROWS, strideOf, type Stride } from './stride.ts';
import type { Touch } from './touch.ts';
import { Around, type FlowAt } from './water.ts';

/** So many tries a search may take: in peace; when he is struck, for then every place on the way there does as well; and to make way for a thing that has not come to its place yet. */
const MOST_TURNS = 40,
  STRUCK_TURNS = 24,
  FEW_TURNS = 4,
  MOST_HALVINGS = 30;
/** After so many tries the curvature is reckoned anew where the search has come to. */
const ANEW_AFTER = 5;
/** So far the body goes and turns at most in one try, lengths and rad. */
const BODY_STRIDE = 0.1;
/**
 * The search ends where the next move can gain no more than this; a ripple's energy is some 1e-5. Against a hundred times
 * stricter search the rim of the fin is 6 cm off after eight beats, on 1,640 m of body.
 */
const CLOSE_ENOUGH = 1e-11;
/** A search that ends for want of tries or of digits still came to its end when the next move could gain no more than this. */
const STILL_GOOD = 1e-9;

/** So often at most the parts tell anew what they had to tell ahead. */
const TOLD_AGAIN = 2;

/** From here on the shared numbers are those of the neck. */
const NECK = 6;

export class Animal implements Remembers {
  readonly parts: readonly Part[];
  readonly pose = restingPose();
  /** Of its own origin, in the world. */
  readonly speed = new Float64Array(3);
  /** How many tries the last step took; and how many steps until now ended a little beside their balance, because the search ran out of tries. */
  turns = 0;
  unfinished = 0;
  /** Scaled s since he was put together; length of the step before, 0 when he stood still until now or was not in balance after it. */
  private readonly clock = { time: 0, step: 0 };
  private readonly before = restingPose();
  private readonly ahead = restingPose();
  private readonly end = restingPose();
  /** The shared numbers as tried: way and turn of the trunk from `ahead`, and the turn of the head against the trunk. */
  private readonly way = new Float64Array(SHARED);
  private readonly onShared: OnShared = {
    slope: new Float64Array(SHARED),
    neck: new Float64Array(3),
    stiff: new Float64Array(SHARED * SHARED),
  };
  private readonly rows: number;
  /** Which rows belong to every part, then to the whole of him, then to the neck. */
  private readonly ranges: readonly (readonly [number, number])[];
  /** Parts that in the last sum were bent farther than flesh can be; HEAD for the neck, that belongs to the trunk but is told by the shared numbers. */
  private readonly broken = new Set<unknown>();
  private readonly slope: Float64Array;
  private readonly shares: readonly Float64Array[];
  private readonly touch: Touch | undefined;

  constructor(parts: readonly Part[], touch?: Touch) {
    this.parts = parts;
    this.touch = touch;
    let row = 0;
    this.ranges = [...parts.map(({ u }) => u.length), NECK, SHARED - NECK].map((count) => [row, (row += count)] as const);
    this.rows = row;
    this.slope = new Float64Array(this.rows);
    this.shares = parts.map((part) => new Float64Array(part.u.length * SHARED));
  }

  /** Stands still at `pose`. The parts have to be settled there too. */
  settle(pose: Pose): void {
    copyPose(pose, this.pose);
    copyPose(pose, this.before);
    this.clock.step = 0;
  }

  /** Scaled s since he was put together. */
  get time(): number {
    return this.clock.time;
  }
  get memory(): Remembers['memory'] {
    return [...[this.pose, this.before].flatMap(({ place, turn, neck, head }) => [place, turn, neck, head]), this.speed, this.clock];
  }

  /** The book of the whole animal: that of all parts, and what skins that press on each other hold stored. */
  get book(): Book {
    const all = emptyBook();
    for (const { book } of this.parts) {
      all.muscles += book.muscles;
      all.heatInFlesh += book.heatInFlesh;
      all.heatInWater += book.heatInWater;
      all.wind += book.wind;
      all.stored += book.stored;
    }
    all.stored += this.pressed;
    return all;
  }
  /** Energy of touch at the end of the last step. */
  private pressed = 0;

  /** Goes on by h scaled s; h may differ from step to step, but what grows too fast is gone in more than one. */
  step(h: number, flowAt: FlowAt): void {
    const { clock } = this;
    this.turns = 0;
    for (let left = h; left > h * 1e-9; ) {
      const length = Math.min(left, (clock.step || h) * GROWS);
      left -= length;
      const found = this.balance(strideOf(length, clock.step || undefined), new Around(flowAt, clock.time + length, length), 1 - left / h);
      clock.time += length;
      // what is beside its balance holds more energy than it should. The next step then goes by the one before it alone: that rule can lose energy, but never gain any
      // and so it does after a jolt: the rule that looks two steps back would take it for a way that goes on
      clock.step = found && !this.touch?.world.isJolted ? length : 0;
      if (!found) this.unfinished++;
    }
  }

  /** One step. `goal`: how far things of the world have gone on their way when it ends. Tells whether its balance was found; if not, he is where the search has come to. */
  private balance(stride: Stride, around: Around, goal: number): boolean {
    const { parts, pose, before, ahead, end, way, touch } = this;
    // on with the last way, the last turn and the last bend, but no farther than flesh answers evenly
    const back = Float64Array.from({ length: 9 }, (_, k) => before.turn[(k % 3) * 3 + Math.floor(k / 3)]!);
    multiply(back, pose.turn, TURN);
    const goes = this.withinStrides(
      Float64Array.from([
        ...parts.flatMap(({ u, uBefore }) => Array.from(u, (x, k) => x - uBefore[k]!)),
        ...[0, 1, 2].map((k) => pose.place[k]! - before.place[k]!),
        ...turnOf(TURN),
        ...[0, 1, 2].map((k) => pose.neck[k]! - before.neck[k]!),
      ]),
      stride.on,
    );
    this.scatter(goes);
    turnBy(way[3]!, way[4]!, way[5]!, TURN);
    multiply(pose.turn, TURN, ahead.turn);
    trueTurn(ahead.turn);
    for (let k = 0; k < 3; k++) {
      ahead.place[k] = pose.place[k]! + way[k]!;
      way[NECK + k]! += pose.neck[k]!;
    }
    way.fill(0, 0, NECK);
    turnHead(ahead, way, NECK);
    for (const { u, tried } of parts) for (let k = 0; k < u.length; k++) tried[k]! += u[k]!;
    const on = this.gather();
    for (const part of parts) part.layTried(ahead);
    touch?.expect();
    for (const part of parts) {
      part.tried.set(part.u);
      part.layTried(pose);
    }
    touch?.start(pose, stride.h, goal);
    this.scatter(on);
    for (const part of parts) part.prepare(stride, ahead, around);
    this.set(stride, on);
    this.lay();
    touch?.begin(end);
    let found = this.search(stride);
    // what stands in the world goes on as far as he lets it, and he gives way again
    for (let round = 0; ; round++) {
      this.lay();
      if (!touch?.goOn(end, round, found)) break;
      found = this.search(stride);
    }
    // what the parts told ahead of the balance is told anew from where it has led
    for (let round = 0; round < TOLD_AGAIN && found; round++) {
      this.lay();
      if (!parts.map((part) => part.tellAgain?.(stride, end) ?? false).includes(true)) break;
      found = this.search(stride);
    }
    this.lay();
    this.pressed = touch?.sum(end) ?? 0;
    touch?.world.done(end);
    for (const part of parts) part.close(stride, end, around);
    for (let k = 0; k < 3; k++) this.speed[k] = stride.now * end.place[k]! + stride.one * pose.place[k]! + stride.two * before.place[k]!;
    copyPose(pose, before);
    copyPose(end, pose);
    return found;
  }

  /** The search sets out from where the last two steps point to, or, if that is worse, with every part and the neck bent as they are now; and where both lead into something, from him just as he is, every part so far on that way as it can go. */
  private set(stride: Stride, on: Float64Array): void {
    const { parts, pose, way } = this,
      least = this.sum(stride);
    for (const part of parts) part.tried.set(part.u);
    way.set(pose.neck, NECK);
    if (this.sum(stride) < least) return;
    if (least < Infinity) {
      this.scatter(on);
      return;
    }
    this.stay();
    const from = this.gather(),
      go = Float64Array.from(from, (x, k) => x - on[k]!);
    this.venture(stride, from, go);
  }

  /** From what is tried now to the balance, or toward it for as many tries as it may take: every place on the way is a sound one, and lower than the one before. Tells whether it came to its end. */
  private search(stride: Stride): boolean {
    const begun = this.sum(stride, true, true);
    if (!Number.isFinite(begun)) throw new Error(`The balance cannot be told: ${this.culprit(stride)}`);
    this.factor();
    const world = this.touch?.world;
    return this.descend(stride, begun, world?.isUnderway ? FEW_TURNS : world?.isStruck ? STRUCK_TURNS : MOST_TURNS);
  }

  /** He is tried just as he is, though a step was to take him on. */
  private stay(): void {
    const { parts, pose, ahead, way } = this,
      R = ahead.turn,
      off = [0, 1, 2].map((c) => pose.place[c]! - ahead.place[c]!);
    for (const part of parts) part.tried.set(part.u);
    multiply(
      Float64Array.from({ length: 9 }, (_, k) => R[(k % 3) * 3 + Math.floor(k / 3)]!),
      pose.turn,
      TURN,
    );
    for (let c = 0; c < 3; c++) way[c] = R[c]! * off[0]! + R[3 + c]! * off[1]! + R[6 + c]! * off[2]!;
    way.set(turnOf(TURN), 3);
    way.set(pose.neck, NECK);
  }

  /** Which part gives something that is no number. */
  private culprit(stride: Stride): string {
    const bad = this.parts.flatMap((part, k) =>
      Number.isFinite(part.sum(stride, this.end)) ? [] : [`part ${k} (${part.constructor.name})`],
    );
    return bad.length ? `${bad.join(', ')} gives no number` : 'two skins lie in each other';
  }

  /** The one function at what the parts and the body try now. */
  private sum(stride: Stride, withSlope = false, withCurvature = false): number {
    const { end, way, onShared, slope, touch } = this;
    if (withSlope) {
      onShared.slope.fill(0);
      onShared.neck.fill(0);
    }
    if (withCurvature) onShared.stiff.fill(0);
    this.lay();
    let total = touch?.sum(end, withSlope ? onShared : undefined, withCurvature) ?? 0,
      row = 0;
    this.broken.clear();
    if (total === Infinity) return total;
    for (const part of this.parts) {
      const share = part.sum(stride, end, withSlope ? onShared : undefined, withCurvature);
      if (share === Infinity) this.broken.add(part.u.length ? part : HEAD);
      total += share;
      if (withSlope) slope.set(part.slope, row);
      row += part.u.length;
    }
    if (total === Infinity) return total;
    if (withSlope) {
      slopeByWay(way, 0, onShared.slope);
      // a moment about the neck, told in the axes of the trunk, becomes the slope by the numbers of the head's turn
      const { slope: S, neck } = onShared,
        pressed = touch?.onNeck;
      for (let k = 0; k < 3; k++) BACK[k] = -end.neck[k]!;
      slopeByTurn(BACK, 0, S[NECK]!, S[NECK + 1]!, S[NECK + 2]!, MOMENT);
      for (let k = 0; k < 3; k++) S[NECK + k] = MOMENT[k]! + neck[k]! + (pressed?.[k] ?? 0);
      slope.set(S, row);
    }
    return total;
  }

  /** Lays trunk, head and all parts as they are tried now. */
  private lay(): void {
    const { end, way } = this;
    movePose(this.ahead, way, 0, end);
    turnHead(end, way, NECK);
    for (const part of this.parts) part.layTried(end);
  }

  /**
   * Down toward the lowest place: Newton's direction with the curvature of the start, corrected after every move by how the
   * slope really changed (limited-memory BFGS, Nocedal 1980), and along it as far as that leads downhill.
   */
  private descend(stride: Stride, begun: number, most: number): boolean {
    const { slope, touch } = this;
    let moves: Float64Array[] = [],
      changes: Float64Array[] = [],
      least = begun,
      gain = Infinity,
      // whether the curvature is that of this very place, and whether it has to be told again
      isAnew = true,
      again = false;
    for (let turn = 1; turn <= most; turn++) {
      this.turns++;
      if (again || turn % ANEW_AFTER === 0) {
        this.sum(stride, true, true);
        this.factor();
        moves = [];
        changes = [];
        isAnew = true;
        again = false;
      }
      const go = Float64Array.from(slope),
        shares: number[] = [];
      for (let k = moves.length - 1; k >= 0; k--) {
        shares[k] = dot(moves[k]!, go) / dot(moves[k]!, changes[k]!);
        add(go, changes[k]!, -shares[k]!);
      }
      this.solve(go);
      for (let k = 0; k < moves.length; k++) add(go, moves[k]!, shares[k]! - dot(changes[k]!, go) / dot(moves[k]!, changes[k]!));
      gain = dot(go, slope);
      if (Number.isNaN(gain)) throw new Error('A slope of the balance is no number');
      if (gain <= CLOSE_ENOUGH) return true;
      const from = this.gather(),
        slopeFrom = Float64Array.from(slope),
        now = this.goDown(stride, from, go, slopeFrom, least);
      if (!(now < least)) {
        if (isAnew) break; // no digit is left to gain
        // the way was told by the curvature of a place that lies behind him: once more by that of this one
        again = true;
        continue;
      }
      isAnew = false;
      least = now;
      touch?.begin(this.end);
      const move = this.gather(),
        change = Float64Array.from(slope);
      add(move, from, -1);
      add(change, slopeFrom, -1);
      if (dot(move, change) > 0) {
        moves.push(move);
        changes.push(change);
      }
    }
    return gain <= STILL_GOOD;
  }

  /** From a place against `go`, no part farther than the stride of its numbers, as far as that leads downhill; back again when it does not. Returns the value there. */
  private goDown(stride: Stride, from: Float64Array, go: Float64Array, slope: Float64Array, least: number): number {
    this.withinStrides(go);
    for (let halved = 0; halved < MOST_HALVINGS; halved++) {
      const now = this.venture(stride, from, go, slope);
      if (now <= least - 1e-4 * dot(go, slope)) return now;
      for (let k = 0; k < go.length; k++) go[k]! /= 2;
    }
    this.scatter(from);
    return least;
  }

  /** So many times `go`, but every part only so far that none of its numbers goes farther than its stride. */
  private withinStrides(go: Float64Array, times = 1): Float64Array {
    this.ranges.forEach(([a, b], k) => {
      const strides = this.parts[k]?.strides;
      let share = times;
      for (let i = a; i < b; i++) share = Math.min(share, (strides?.[i - a] ?? BODY_STRIDE) / Math.abs(go[i]!));
      if (share !== 1) for (let i = a; i < b; i++) go[i]! *= share;
    });
    return go;
  }

  /**
   * From a sound place against `go`, every part as far as it can go by itself: whoever would go through something, be bent
   * farther than flesh can be, or go farther than all has been looked up for, goes half as far, until all is sound. `slope`:
   * what then would lead uphill stays where it is. Returns the value there.
   */
  private venture(stride: Stride, from: Float64Array, go: Float64Array, slope?: Float64Array): number {
    for (let tries = 0; tries < MOST_HALVINGS; tries++) {
      if (slope && !(dot(go, slope) > 0))
        for (const [a, b] of this.ranges) if (!(dot(go.subarray(a, b), slope.subarray(a, b)) > 0)) go.fill(0, a, b);
      this.scatter(Float64Array.from(from, (x, k) => x - go[k]!));
      const now = this.sum(stride, true);
      if (now !== Infinity) return now;
      const stuck = this.touch?.bounds.stuck,
        who: readonly unknown[] = [...this.parts, WHOLE, HEAD],
        shares = who.map((one) => stuck?.get(one) ?? (this.broken.has(one) ? 0.5 : 1)),
        one = shares.every((share) => share === 1) ? 0.5 : 1;
      this.ranges.forEach(([a, b], k) => {
        const share = shares[k]! * one;
        if (share < 1) for (let i = a; i < b; i++) go[i]! *= share;
      });
    }
    go.fill(0);
    this.scatter(from);
    return this.sum(stride, true);
  }

  private gather(): Float64Array {
    const all = new Float64Array(this.rows);
    let row = 0;
    for (const part of this.parts) {
      all.set(part.tried, row);
      row += part.u.length;
    }
    all.set(this.way, row);
    return all;
  }

  private scatter(all: Float64Array): void {
    let row = 0;
    for (const part of this.parts) {
      part.tried.set(all.subarray(row, row + part.u.length));
      row += part.u.length;
    }
    this.way.set(all.subarray(row, row + SHARED));
  }

  /** The parts do not touch each other's numbers, only the shared nine: every part is solved by itself, the nine at the end. */
  private factor(): void {
    const S = this.onShared.stiff,
      whole = Float64Array.from({ length: SHARED }, (_, k) => S[k * SHARED + k]!);
    this.parts.forEach((part, k) => {
      const n = part.u.length,
        W = this.shares[k]!,
        column = new Float64Array(n);
      if (!n) return;
      factorBanded(part.stiff, n, part.band);
      for (let c = 0; c < SHARED; c++) {
        for (let i = 0; i < n; i++) {
          let sum = part.mixed[i * SHARED + c]!;
          for (let j = Math.max(0, i - part.band + 1); j < i; j++) sum -= part.stiff[i * n + j]! * column[j]!;
          column[i] = sum / part.stiff[i * n + i]!;
        }
        for (let i = 0; i < n; i++) W[i * SHARED + c] = column[i]!;
      }
      for (let a = 0; a < SHARED; a++)
        for (let b = 0; b <= a; b++) {
          let sum = 0;
          for (let i = 0; i < n; i++) sum += W[i * SHARED + a]! * W[i * SHARED + b]!;
          S[a * SHARED + b]! -= sum;
        }
    });
    factorBanded(S, SHARED, SHARED, whole);
  }

  private solve(all: Float64Array): void {
    const body = all.subarray(this.rows - SHARED);
    let row = 0;
    this.parts.forEach((part, k) => {
      const n = part.u.length,
        own = all.subarray(row, row + n),
        W = this.shares[k]!,
        L = part.stiff;
      for (let i = 0; i < n; i++) {
        let sum = own[i]!;
        for (let j = Math.max(0, i - part.band + 1); j < i; j++) sum -= L[i * n + j]! * own[j]!;
        own[i] = sum / L[i * n + i]!;
      }
      for (let c = 0; c < SHARED; c++) {
        let sum = 0;
        for (let i = 0; i < n; i++) sum += W[i * SHARED + c]! * own[i]!;
        body[c]! -= sum;
      }
      row += n;
    });
    solveFactored(this.onShared.stiff, body, SHARED, SHARED);
    row = 0;
    this.parts.forEach((part, k) => {
      const n = part.u.length,
        own = all.subarray(row, row + n),
        W = this.shares[k]!,
        L = part.stiff;
      for (let i = 0; i < n; i++) for (let c = 0; c < SHARED; c++) own[i]! -= W[i * SHARED + c]! * body[c]!;
      for (let i = n - 1; i >= 0; i--) {
        let sum = own[i]!;
        for (let j = i + 1; j < Math.min(n, i + part.band); j++) sum -= L[j * n + i]! * own[j]!;
        own[i] = sum / L[i * n + i]!;
      }
      row += n;
    });
  }
}

const TURN = new Float64Array(9),
  BACK = new Float64Array(3),
  MOMENT = new Float64Array(3);
const dot = (a: Float64Array, b: Float64Array): number => {
  let sum = 0;
  for (let k = 0; k < a.length; k++) sum += a[k]! * b[k]!;
  return sum;
};
const add = (a: Float64Array, b: Float64Array, share: number): void => {
  for (let k = 0; k < a.length; k++) a[k]! += share * b[k]!;
};
