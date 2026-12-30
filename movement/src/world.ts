/**
 * Owns: what stands in the world and does not give way, and that nothing of him goes into it: no limb, no fin, no trunk. A thing
 *   is a line with a thickness: a pillar, a branch, a rock. It presses by the same energy as his own parts press on each other,
 *   and as firmly as he stands behind the place where it does (press.ts): at the tip of an arm hardly, at its root the whole
 *   animal gives way.
 *   A thing that comes pushes the water ahead of it: the faster its skin comes toward a place of him, the sooner it presses
 *   there. What it does along itself, away from him or far off does not count. It goes from where it was to where it is within
 *   the step, only as far at a time as the gaps allow, and he gives way before it goes on: so it does not jump over anything.
 *   But flesh bears only so many times its own weight, and he only so many times his from one thing, all its touches together:
 *   what pushes harder, for it is too fast or he cannot give way any more, goes into him, and presses on with just that force.
 *   What lies in a limb or a fin, or is put there, pushes it out with about its weight, a little in every step. What runs
 *   through his trunk is felt by nothing else of him: it goes out the shortest way across, steadily (inside.ts).
 * Does not own: what stands where (game, animator), what his limbs do about it (reach.ts), how his own parts keep off each
 *   other (touch.ts), the search for the balance (animal.ts). There is no friction, and nothing in the world gives way.
 */
import { Carried } from './carried.ts';
import { PUSHES, Ways } from './inside.ts';
import { alongRound, nearestOnFace, ON_FACE } from './nearest.ts';
import type { NeckModel } from './neck.ts';
import { hold, push, type OnShared } from './part.ts';
import type { Pose } from './pose.ts';
import { energyOf, gapAt, heldOf, inSeries, leastGap, letsGoAt, NEAR, slopeOf, standing } from './press.ts';
import {
  ballsOf,
  cameNearer,
  facesOf,
  farthestOff,
  free,
  HEAD,
  press,
  roundOf,
  SHEET_STANDS,
  squeeze,
  standsOff,
  thickAt,
  WHOLE,
  type Ball,
  type Bounds,
  type Rod,
  type Round,
  type Sheet,
  type Stand,
  type Touchable,
} from './skins.ts';

/** A line through a thing, place after place (three numbers each), and half its thickness at every place; a single place is a ball. Lengths, in the world. */
export interface Thing {
  readonly line: ArrayLike<number>;
  readonly radius: ArrayLike<number>;
  /** The same number is the same thing from step to step, wherever it stands in the list: it comes from where it was. */
  readonly id: number;
}

/** The trunk: the balls that fill it (four numbers each: middle and radius), how the neck carries them, its mass with the water it takes along, and the middle of that. */
export interface Hull {
  readonly balls: Float64Array;
  readonly neck: NeckModel;
  readonly mass: number;
  readonly center: ArrayLike<number>;
}

/** So far he may go in a try before all is looked up anew, lengths. */
const HE_GOES = 0.03;
/** No part of him is farther from the origin of his trunk than this, lengths. */
const HIS_REACH = 0.9;
/** Skins press each other flat by so much where they meet: what stands out of them, lengths (2 m). */
const FLAT = 0.4 * NEAR;
/** From ball to ball along a thing: this share of its half thickness, but no less and no more than so many lengths. */
const CLOSE = 0.5,
  DENSEST = 0.004,
  THINNEST = 0.02;
/** A thing that goes farther than this beside him from one step to the next was not moved but put there, lengths. */
const JUMPS = 0.12;
/** What comes begins to press farther ahead by so much of its way in a step, but never by more than so, lengths. */
const AHEAD = 0.5,
  MOST_AHEAD = 6 * NEAR;
/** Pressing loses what flesh loses that lags behind so much, scaled s: so he does not bounce off (press.ts, letsGoAt). */
const LAGS = 0.05;
/** Pushed so many times his weight harder or less than a step ago, he has been jolted. */
const JOLTS = 0.1;
/**
 * He bears a push of so many times his weight from one thing, wherever it meets him; what is harder goes into him. Limbs and
 * the fin give way before, until they cannot: when no more than this share of the gap is left. What lies in him pushes him out
 * with so many times the weight that it moves.
 */
const HE_BEARS = 10,
  SQUEEZED = 0.25,
  PUSHES_OUT = 1;
/** So often a thing goes on within a step, and by so much of its way at least; then it goes the rest of it at once. */
const MOST_ROUNDS = 10,
  LEAST_WAY = 1e-3;
/** So much of what stands behind a place of the trunk one ball of it bears: some of its neighbors touch at the same time. */
const HULL_BEARS = 0.3;
/** How far from his middle a push moves his skin twice as easily, because it turns him, squared. */
const TURNS_FROM = 0.06;

/** Collision pair key — collision-free string encoding (collider id, segment, kind, index) with no 53-bit overflow. */
type PairKey = string;

/** A fin as the neck has bent it, and its faces. */
interface Net extends Sheet {
  readonly part: Carried;
  readonly faces: readonly (readonly [number, number, number])[];
}
interface Moving {
  readonly id: number;
  /** He has not met it before. */
  isNew: boolean;
  readonly from: Float64Array;
  readonly to: Float64Array;
  readonly radius: Float64Array;
}
/** A piece of a thing that he may meet in this step: between places a and b of it. `ends`: where these two are now, told in the axes of the trunk. */
interface Piece {
  readonly thing: Moving;
  /** Which thing: its id. */
  readonly which: number;
  /** Prefix for collision pair keys belonging to this piece. */
  readonly key: PairKey;
  readonly a: number;
  readonly b: number;
  readonly ends: Float64Array;
  /** Its length; the stretch of it that he can meet, as shares; and how far any place on that goes in a whole step. */
  readonly long: number;
  readonly from: number;
  readonly to: number;
  readonly goes: number;
}
/** How firmly a place of him presses back, as he stands behind it; the weight that a push moves there, and the most that flesh bears by itself. */
interface Stance {
  readonly firm: number;
  readonly weight: number;
  readonly bears: number;
}
interface Pair {
  readonly key: PairKey;
  readonly piece: Piece;
  /** Half his own relaxed thickness there, the mean of so much at one or three pieces or points of a part of him, and half that of the thing: from middle to middle he should stay so far away. */
  readonly own: readonly number[];
  readonly at: readonly number[];
  readonly part: Touchable | undefined;
  readonly its: number;
  /** When he was already in the thing: so far away he has to stay by now. */
  sunk: number | undefined;
  readonly stance: Stance;
  /** So far ahead of its skin the thing presses there. */
  readonly near: number;
  /** When it pressed already as the step began: the gap then, what the loss holds against every change of it, and the gap from which on nothing presses in this step, with the energy that is left there: from it all is counted, so that nothing jumps. */
  readonly begun: { readonly gap: number; readonly holds: number; readonly letsGo: number; readonly left: number } | undefined;
  /** The gap when the search last went on, and on which side he was. */
  had: number;
  readonly side: Float64Array;
}
/** A ball of a limb, or of the trunk, on a piece of a thing. `points`: the row it belongs to, and how far it lies on the way from one of its points to the next. */
interface OnBall extends Pair {
  readonly limb: Touchable | undefined;
  readonly points: Float64Array;
  readonly point: number;
  readonly share: number;
}
/** A ball of a thing, so far along its piece, on a face of a fin (three points). */
interface OnFin extends Pair {
  readonly along: number;
  readonly sheet: Net;
  readonly p: number;
  readonly q: number;
  readonly r: number;
}

export class World {
  /** The limbs, each as a row of balls; the fin; the trunk, and its balls where the neck has carried them. */
  private readonly rods: readonly (Rod & { readonly balls: readonly (Ball & { readonly farthest: number })[] })[];
  private readonly nets: readonly Net[];
  private readonly hull: Hull;
  private readonly trunk: Carried;
  private readonly bounds: Bounds;
  private things: Moving[] = [];
  private pieces: Piece[] = [];
  private onBalls: OnBall[] = [];
  private onFins: OnFin[] = [];
  private both: readonly (OnBall | OnFin)[] = [];
  /** Pairs that lie in each other, by their key, and how far apart they have to be by now. A search has to keep it, or its function would change under its feet. */
  private readonly sunk = new Map<PairKey, number>();
  /** So far ahead of its skin a thing presses in every pair, by its key, from when all was looked up on: a search has to keep that too. */
  private readonly nears = new Map<PairKey, number>();
  /** How far the relaxed skin of a limb stands off toward the thing in every pair, by its key, for as long as that. */
  private readonly owns = new Map<PairKey, number>();
  /** Things whose line runs through a fin, by throughKey: they do not press on it until they are out of it. */
  private readonly through = new Set<number>();
  /** Things whose line runs through his trunk, and which way out each of them goes. */
  private readonly inside: Ways;
  /** The gaps of all pairs that pressed when the step began; what the loss in pressing holds against coming nearer, against the curvature then. */
  private readonly begun = new Map<PairKey, number>();
  /** Per-instance scratch buffers (no shared module globals). */
  private readonly out = new Float64Array(3);
  private readonly here = new Float64Array(3);
  private readonly shares = new Float64Array(3);
  private readonly atPiece = { t: 0, radius: 0 };
  private lags = 0;
  /** How hard things pushed him at the end of the last step, in times his weight, and whether that was a jolt; and what pressing has lost in heat in that step. */
  private readonly press = { push: 0, jolted: 0 };
  heat = 0;
  /** How hard every thing that pushed him at the end of the last step did so, in times his weight, by its id. */
  readonly pushes = new Map<number, number>();
  /** How far things have gone on the way of this step: when the last part of it was done, by now, and how far they shall. */
  private readonly way = { done: 1, share: 1, goal: 1 };
  /** Per rod and piece, per ball of the trunk, for the fin; and what a mass of 1 held in the step for which they were told. */
  private stances: { readonly inertia: number; readonly rods: Stance[][]; readonly trunk: Stance[]; readonly sheet: Stance };
  /** How he stood when all was looked up. */
  private readonly placeThen = new Float64Array(3);
  private readonly turnThen = new Float64Array(9);
  /** Something comes so fast in this step that it has to wait for him more than once. */
  isStruck = false;
  /** The push on him has changed at once: how he went in the last step does not tell how he goes on. */
  get isJolted(): boolean {
    return this.press.jolted > 0;
  }
  /** Slope of the last `sum` by the three numbers of the neck, for what presses his head. */
  readonly onNeck = new Float64Array(3);

  constructor(rods: readonly Rod[], sheets: readonly (Sheet & { readonly part: Carried })[], hull: Hull, bounds: Bounds) {
    this.rods = rods.map((rod) => ({
      ...rod,
      balls: ballsOf(rod.part, rod.skin).map((ball) => ({ ...ball, farthest: farthestOff(rod, ball.piece) })),
    }));
    // the world meets the fin by its flesh, not by the horns that stand on it
    this.nets = sheets.map((sheet) => ({ ...sheet, radius: sheet.skin, faces: facesOf(sheet) }));
    this.hull = hull;
    this.bounds = bounds;
    const count = hull.balls.length / 4;
    this.trunk = new Carried(
      {
        points: Float64Array.from({ length: count * 3 }, (_, k) => hull.balls[Math.floor(k / 3) * 4 + (k % 3)]!),
        outer: new Float64Array(count * 3),
        outerHeld: new Float64Array(count * 6),
        pushedHeld: new Float64Array(count * 6),
      },
      hull.neck,
    );
    this.inside = new Ways(hull.balls, hull.mass);
    this.stances = this.stancesAt(1);
  }

  /** The limb by itself and the whole animal behind it give way together; so do a fin and he. The trunk turns away the more easily the farther from his middle it is pushed. */
  private stancesAt(inertia: number): typeof this.stances {
    const { balls, mass, center } = this.hull,
      hanging = (stand: Stand): Stance => {
        const firm = inSeries(standing(stand, inertia), mass * inertia);
        return { firm, weight: stand.heavy, bears: -slopeOf(SQUEEZED * NEAR, firm) };
      };
    return {
      inertia,
      rods: this.rods.map(({ stands }) => stands.map(hanging)),
      trunk: Array.from({ length: balls.length / 4 }, (_, k) => {
        const square = (balls[k * 4]! - center[0]!) ** 2 + (balls[k * 4 + 1]! - center[1]!) ** 2 + (balls[k * 4 + 2]! - center[2]!) ** 2;
        return { firm: (HULL_BEARS * mass * inertia) / (1 + square / TURNS_FROM), weight: HULL_BEARS * mass, bears: Infinity };
      }),
      sheet: hanging(SHEET_STANDS),
    };
  }

  /**
   * Tells where everything shall be; when the next step ends it has gone this share of the way there. What was there already
   * comes from where it was; a new thing, or one that is somewhere else at once, simply stands there.
   */
  stand(things: readonly Thing[], share = 1): void {
    const before = new Map(this.things.map((thing) => [thing.id, thing.to]));
    this.things = things.map(({ line, radius, id }) => {
      const was = before.get(id),
        to = Float64Array.from(line),
        comes = was?.length === to.length;
      if (comes) for (let i = 0; i < to.length; i++) to[i] = was[i]! + share * (to[i]! - was[i]!);
      return { id, isNew: !comes, from: comes ? was : to, to, radius: Float64Array.from(radius) };
    });
    this.way.done = 0;
  }

  /** Things still have to go on before this step is done. */
  get isUnderway(): boolean {
    return this.pieces.length > 0 && this.way.share < this.way.goal;
  }

  /** Where everything stood at the end of the last step. */
  get stood(): readonly Thing[] {
    return this.things.map(({ id, to, radius }) => ({ id, line: to, radius }));
  }

  /** What the next step hangs on, as one row of numbers of any length: where things stood, what lies in them, what they run through. */
  save(): number[] {
    const { things, sunk, through, press } = this;
    return [
      things.length,
      ...things.flatMap(({ id, to, radius }) => [id, radius.length, ...to, ...radius]),
      sunk.size,
      ...[...sunk].flatMap(([key, thick]) => [key.length, ...Array.from(key, (ch) => ch.charCodeAt(0)), thick]),
      through.size,
      ...through,
      ...this.inside.save(),
      press.push,
      press.jolted,
    ];
  }
  restore(row: ArrayLike<number>): void {
    let at = 0;
    const next = (): number => {
        if (at >= row.length) throw new RangeError(`What stood in the world is cut off after ${row.length} numbers`);
        return row[at++]!;
      },
      take = (count: number): number[] => Array.from({ length: count }, next),
      things = Array.from({ length: next() }, (): Moving => {
        const id = next(),
          places = next(),
          to = Float64Array.from(take(places * 3));
        return { id, isNew: false, from: to, to, radius: Float64Array.from(take(places)) };
      }),
      sunk = Array.from({ length: next() }, () => {
        const len = next(),
          key = String.fromCharCode(...take(len)),
          thick = next();
        return [key, thick] as const;
      }),
      through = take(next()),
      inside = take(next() * Ways.NUMBERS),
      [push, jolted] = [next(), next()];
    if (at !== row.length) throw new RangeError(`What stood in the world has ${row.length - at} numbers too many`);
    this.things = things;
    this.sunk.clear();
    for (const [key, thick] of sunk) this.sunk.set(key, thick);
    this.through.clear();
    for (const key of through) this.through.add(key);
    this.inside.restore(inside);
    this.pushes.clear();
    Object.assign(this.press, { push, jolted });
  }

  /** A part of the step begins, `h` long, at whose end things shall have gone this share of their way. Outside a thing he stays outside; what lies in one, or was put beside him, is pushed outward a little from where it is now. */
  start(pose: Pose, h: number, goal: number): void {
    const { way, sunk, begun } = this,
      before = new Set(this.through);
    way.share = way.done;
    way.goal = goal;
    this.isStruck = false;
    this.lags = LAGS / h;
    this.inside.begin(pose, h);
    const inertia = (1.5 / h) ** 2;
    if (this.stances.inertia !== inertia) this.stances = this.stancesAt(inertia);
    if (!way.done) this.put(pose);
    begun.clear();
    this.look(pose);
    for (const pair of this.both) {
      const { which, thing } = pair.piece,
        part = 'sheet' in pair ? this.nets.indexOf(pair.sheet) + 1 : undefined;
      if (
        thing.isNew ||
        sunk.has(pair.key) ||
        this.reach(pair) <= wholeOf(pair) ||
        (part !== undefined && before.has(throughKey(which, part)))
      )
        this.yieldTo(pair, PUSHES_OUT * pair.stance.weight);
    }
    const met = new Set(this.both.map(({ key }) => key));
    for (const key of sunk.keys()) if (!met.has(key)) sunk.delete(key);
    for (const thing of this.things) thing.isNew = false;
    this.yieldToAll(true);
    for (const pair of this.both) {
      const gap = this.reach(pair) - thickOf(pair);
      if (gap < NEAR) begun.set(pair.key, Math.max(gap, SQUEEZED * NEAR));
    }
    this.look(pose);
    this.measure(pose);
    if (!this.pieces.some(({ goes }) => goes)) way.share = goal;
  }

  /** The part of the step is done; he stands like `pose`. */
  done(pose: Pose): void {
    const { press, pushes, both, hull, way, inside } = this;
    way.done = way.goal;
    this.heat = inside.heat(pose);
    pushes.clear();
    for (const which of inside.all) pushes.set(which, PUSHES);
    let push = 0;
    for (const pair of both) {
      const { which } = pair.piece,
        one = Math.min(this.pushOf(pair) / hull.mass, HE_BEARS);
      push += one;
      if (one) pushes.set(which, (pushes.get(which) ?? 0) + one);
      this.heat += lossOf(pair, this.reach(pair) - thickOf(pair));
    }
    press.jolted = Math.abs(push - press.push) > JOLTS ? 1 : 0;
    press.push = push;
  }

  /** What is somewhere else at once was put there: it does not come from where it was. */
  private put(pose: Pose): void {
    this.findNear(pose);
    const far = new Set(this.pieces.filter(({ goes }) => goes > JUMPS).map(({ which }) => which));
    if (far.size) this.things = this.things.map((thing) => (far.has(thing.id) ? { ...thing, isNew: true, from: thing.to } : thing));
  }

  /** The search goes on from how he is laid now. What he has come to since all was looked up is looked up anew: so far his parts went, or he himself. */
  begin(pose: Pose, partsWent: boolean): void {
    if (!this.pieces.length) return;
    if (partsWent || this.gone(pose) > 0.5) this.watch(pose);
    this.measure(pose);
  }

  /** He gives way to things as far as they are: now they go on, until they press with all that flesh bears. False when all of them are there. `round`: how often that was in this step; `found`: whether he is in balance with them, for only then their push is a true one, and flesh may yield to it. */
  goOn(pose: Pose, round: number, found: boolean): boolean {
    const { way } = this;
    if (!this.isUnderway) return false;
    this.isStruck = round > 0;
    this.lay(pose, way.share);
    if (found) this.yieldToAll(true);
    const next = this.until(pose),
      last = round >= MOST_ROUNDS || (found && next - way.share < LEAST_WAY);
    way.share = last ? way.goal : next;
    this.look(pose);
    this.yieldToAll(last);
    this.measure(pose);
    return true;
  }

  /** What every pair of a thing carries of its push, and how much of that he bears from the thing as a whole. */
  private carried(): (pair: OnBall | OnFin) => number {
    const most = HE_BEARS * this.hull.mass,
      all = new Map<number, number>(),
      alone = (pair: OnBall | OnFin): number => Math.min(this.pushOf(pair), pair.stance.bears, most);
    for (const pair of this.both) all.set(pair.piece.which, (all.get(pair.piece.which) ?? 0) + alone(pair));
    return (pair) => alone(pair) * Math.min(1, most / (all.get(pair.piece.which) || 1));
  }

  /** What lies in him already, or, if `hard` is told, presses harder than he bears, goes in as far as it is and presses on with just that force. */
  private yieldToAll(hard: boolean): void {
    const carried = this.carried(),
      told = this.both.map((pair) => ({ pair, push: this.pushOf(pair), bears: carried(pair) }));
    for (const { pair, push, bears } of told)
      if (bears > 0 && (push === Infinity || (hard && push > bears * (1 + 1e-9)))) this.yieldTo(pair, bears);
  }
  /** With what force a pair presses now. */
  private pushOf(pair: OnBall | OnFin): number {
    const gap = this.reach(pair) - thickOf(pair),
      { near } = pair;
    return gap <= 0 ? Infinity : gap < near ? -slopeOf(gap, pair.stance.firm, near) : 0;
  }

  private look(pose: Pose): void {
    this.nears.clear();
    this.owns.clear();
    this.findNear(pose);
    this.findThrough(pose);
    this.watch(pose);
  }

  /** From here on a pair, as far apart as it is, presses with this force. */
  private yieldTo(pair: OnBall | OnFin, force: number): void {
    const thick = this.reach(pair) - gapAt(force, pair.stance.firm, pair.near);
    pair.sunk = thick < wholeOf(pair) ? thick : undefined;
    if (pair.sunk === undefined) this.sunk.delete(pair.key);
    else this.sunk.set(pair.key, thick);
  }

  /** Which lines run through his trunk or a fin: what was put there, or was too fast for him. */
  private findThrough(pose: Pose): void {
    const { through, pieces, nets, trunk, inside } = this;
    through.clear();
    if (pieces.length) trunk.lay(this.turn);
    inside.find(
      pieces.map(({ which, ends, from, to, thing, a, b }) => ({
        which,
        ends,
        from,
        to,
        radius: Math.max(thing.radius[a]!, thing.radius[b]!),
      })),
      trunk.points,
      pose.turn,
    );
    for (const { which, ends } of pieces) {
      const from = [ends[0]!, ends[1]!, ends[2]!] as const,
        way = [ends[3]! - from[0], ends[4]! - from[1], ends[5]! - from[2]] as const;
      nets.forEach((net, n) => {
        const { points: Q } = net.part;
        for (const [p, q, r] of net.faces) if (runsThrough(from, way, Q, p * 3, q * 3, r * 3)) through.add(throughKey(which, n + 1));
      });
    }
  }

  /** How far things can go on, as a share of the step's way, when he stays as he is: until a touch presses with all that it bears, or all touches of one thing together with all that he does. */
  private until(pose: Pose): number {
    const { way, hull, both } = this,
      most = HE_BEARS * hull.mass,
      moved = both.filter(({ piece }) => piece.goes);
    let next = way.goal;
    for (const pair of moved) next = Math.min(next, this.untilOne(pair, pose, next, Math.min(pair.stance.bears, most)));
    const isTooMuch = (share: number): boolean => {
      this.lay(pose, share);
      const all = new Map<number, number>();
      for (const pair of moved)
        all.set(pair.piece.which, (all.get(pair.piece.which) ?? 0) + Math.min(this.pushOf(pair), pair.stance.bears, most));
      return [...all.values()].some((push) => push > most);
    };
    if (isTooMuch(next)) {
      let low = way.share;
      for (let k = 0; k < 12; k++) {
        const middle = (low + next) / 2;
        if (isTooMuch(middle)) next = middle;
        else low = middle;
      }
      next = low;
    }
    this.lay(pose, way.share);
    return next;
  }

  /** How far things can go on, as a share of the step's way, until a pair presses with this force, when he stays as he is. No step on the way is longer than the gap (conservative advancement: Mirtich 1996). */
  private untilOne(pair: OnBall | OnFin, pose: Pose, most: number, force: number): number {
    const { piece, stance } = pair,
      thick = thickOf(pair);
    if (this.reach(pair) - thick > pair.near + piece.goes * (most - this.way.share)) return most;
    const keep = gapAt(force, stance.firm, pair.near);
    let share = this.way.share;
    while (share < most) {
      this.layPiece(piece, pose, share);
      const on = (this.reach(pair) - thick - keep) / piece.goes;
      if (on < LEAST_WAY / 10) break;
      share += on;
    }
    this.layPiece(piece, pose, this.way.share);
    return Math.min(share, most);
  }

  /** Energy of all that he nearly touches, as he is laid now; with `by`, what it does to him, with `bent` the curvatures too. Who goes too far in it, or through something, is told in `bounds`. */
  sum(pose: Pose, by?: OnShared, bent = false): number {
    const { onNeck, trunk, bounds } = this,
      { at } = this.hull.neck;
    onNeck.fill(0);
    if (!this.pieces.length) return 0;
    if (by) free(trunk);
    const went = this.gone(pose);
    if (went > 1) bounds.holdBack(WHOLE, 1, went);
    this.lay(pose, this.way.share);
    let total = this.inside.sum(pose, by, bent);
    for (const pair of this.both) {
      const { had, side } = pair,
        thick = thickOf(pair),
        { firm } = pair.stance,
        { near, begun } = pair,
        far = this.reach(pair),
        gap = far - thick,
        least = leastGap(had, near),
        through = !(this.out[0]! * side[0]! + this.out[1]! * side[1]! + this.out[2]! * side[2]! > 0);
      if (!(gap > least) || through) {
        // he goes into it with that part, or with his head, or as a whole
        // a ball of his is told from the skin of a thing: through that it has gone from the one side of its middle to the other
        const nearer = cameNearer(had, thick, far, through) + (through && !('sheet' in pair) ? 2 * this.atPiece.radius : 0);
        for (const who of ['sheet' in pair ? pair.sheet.part.net : pair.limb, HEAD, WHOLE]) bounds.holdBack(who, had - least, nearer);
      }
      if (gap >= (begun?.letsGo ?? near) || bounds.stuck.size) continue;
      total += energyOf(gap, firm, near) + (begun ? (begun.holds * (gap - begun.gap) ** 2) / 2 - begun.left : 0);
      if (!by) continue;
      const slope = slopeOf(gap, firm, near) + (begun ? begun.holds * (gap - begun.gap) : 0),
        held = heldOf(gap, firm, near) + (begun?.holds ?? 0),
        [x, y, z] = this.here as unknown as readonly [number, number, number],
        [ox, oy, oz] = this.out as unknown as readonly [number, number, number];
      if (pair.part && pair.sunk === undefined)
        for (let k = 0; k < pair.at.length; k++) squeeze(pair.part, pair.at[k]!, partOf(pair, k), slope, held);
      if ('sheet' in pair) {
        const { part } = pair.sheet;
        press(part, pair.p, this.shares[0]!, this.out, -slope, held, true);
        press(part, pair.q, this.shares[1]!, this.out, -slope, held, true);
        press(part, pair.r, this.shares[2]!, this.out, -slope, held, true);
        push(by, x, y, z, -slope * ox, -slope * oy, -slope * oz);
        continue;
      }
      push(by, x, y, z, slope * ox, slope * oy, slope * oz);
      const { limb, point, share } = pair;
      if (limb) {
        press(limb, point, 1 - share, this.out, slope, held, true);
        if (share) press(limb, point + 1, share, this.out, slope, held, true);
        continue;
      }
      press(trunk, point, 1, this.out, slope, held);
      const goes = trunk.shares[point]!;
      if (bent) hold(by, 0, held, x, y, z, ox, oy, oz, goes ? [goes * (x - at[0]!), goes * (y - at[1]!), goes * (z - at[2]!)] : undefined);
    }
    if (by) trunk.handOn(this.turn, onNeck);
    return total;
  }

  /** How far any part of him can have gone since all was looked up, as a share of what he may. */
  private gone({ place, turn }: Pose): number {
    const { placeThen, turnThen } = this;
    let square = 0,
      far = 0;
    for (let k = 0; k < 3; k++) far += (place[k]! - placeThen[k]!) ** 2;
    for (let k = 0; k < 9; k++) square += (turn[k]! - turnThen[k]!) ** 2;
    return (Math.sqrt(far) + Math.sqrt(square / 2) * HIS_REACH) / HE_GOES;
  }

  /** How near every pair is now, and on which side he is. */
  private measure(pose: Pose): void {
    this.lay(pose, this.way.share);
    for (const pair of this.both) {
      pair.had = this.reach(pair) - thickOf(pair);
      pair.side.set(this.out);
    }
  }

  /** The pieces of things that he can meet at all from where he stands now, and which stretch of each. */
  private findNear(pose: Pose): void {
    const { way } = this;
    this.placeThen.set(pose.place);
    this.turnThen.set(pose.turn);
    this.pieces = this.things.flatMap((thing) => {
      const places = thing.radius.length,
        { id: which, from, to, radius } = thing;
      return Array.from({ length: Math.max(1, places - 1) }, (_, a) => {
        const b = Math.min(a + 1, places - 1),
          piece = { thing, which, key: `${which}:${a}`, a, b, ends: new Float64Array(6), long: apart(to, to, b, a) },
          /** How far a place on it, at this share of its length, goes in the whole step. */
          goesAt = (t: number): number => Math.hypot(...[0, 1, 2].map((c) => wayAt(from, to, a, b, t, c)));
        this.layPiece(piece, pose, way.share);
        const [middle, half] = stretchWithin(piece.ends, 0),
          reach = HIS_REACH + HE_GOES + MOST_AHEAD + NEAR + Math.max(radius[a]!, radius[b]!) + (from === to ? 0 : goesAt(middle)),
          room = Math.sqrt(Math.max(0, reach * reach - half * half)),
          isNear = half < reach,
          [first, last] = piece.long ? [Math.max(0, middle - room / piece.long), Math.min(1, middle + room / piece.long)] : [0, 0];
        return isNear ? [{ ...piece, from: first, to: last, goes: from === to ? 0 : Math.max(goesAt(first), goesAt(last)) } as Piece] : [];
      }).flat();
    });
  }

  /** Looks up what he can touch from here on. */
  private watch(pose: Pose): void {
    const { rods, way, bounds, stances, inside } = this;
    this.onBalls = [];
    this.onFins = [];
    this.both = [];
    this.findNear(pose);
    if (!this.pieces.length) return;
    this.trunk.lay(this.turn);
    const rounds = rods.map(({ part }) => roundOf(part.points)),
      { points } = this.trunk,
      { balls } = this.hull;
    for (const piece of this.pieces) {
      // what runs through his trunk is felt by nothing else
      if (inside.has(piece.which)) continue;
      let ball = 0;
      const wide = NEAR + MOST_AHEAD + HE_GOES + piece.goes * (way.goal - way.share),
        add = (
          points: Float64Array,
          point: number,
          share: number,
          radius: number,
          within: number,
          rod: Rod | undefined,
          stance: Stance,
        ): void => {
          this.place3(points, point, share);
          const idx = ball++,
            limb = rod?.part,
            far = this.fromPiece(piece, this.here[0]!, this.here[1]!, this.here[2]!);
          if (far > radius * thickAt(limb, point) + within) return;
          const key = `${piece.key}:b:${idx}`;
          // a limb is as thick there as its skin stands off on the side that it turns to the thing
          const own = rod ? (this.owns.get(key) ?? standsOff(rod, point, share, -this.out[0]!, -this.out[1]!, -this.out[2]!)) : radius;
          if (rod) this.owns.set(key, own);
          if (far > own * thickAt(limb, point) + within) return;
          const near = this.nearOf(key, piece, pose, this.atPiece.t, 1);
          this.onBalls.push({ ...this.pair(key, piece, [own], 0, limb, [point], stance, near), limb, points, point, share });
        };
      rods.forEach((rod, k) => {
        const { part, balls: own } = rod;
        const { x, y, z, half } = rounds[k]!,
          within = wide + bounds.rods[k]!;
        if (this.fromPiece(piece, x, y, z) > half + within) {
          ball += own.length;
          return;
        }
        for (const { piece: point, share, farthest } of own)
          add(part.points, point, share, farthest, within, rod, stances.rods[k]![point]!);
      });
      for (let k = 0; k < balls.length / 4; k++) add(points, k, 0, balls[k * 4 + 3]!, wide, undefined, stances.trunk[k]!);
      this.watchFins(piece, pose, wide);
    }
    this.both = [...this.onBalls, ...this.onFins];
    this.lay(pose, way.share);
  }

  /** So far ahead of its skin a piece presses at a place t of it, by how fast it came there along OUT (`side`: 1) or against it (-1) when the pair was first looked up, and the thing had gone so far as now. */
  private nearOf(key: PairKey, { thing: { from, to }, a, b, goes }: Piece, { turn: R }: Pose, t: number, side: number): number {
    if (!goes) return NEAR;
    const known = this.nears.get(key);
    if (known !== undefined) return known;
    const [x, y, z] = [wayAt(from, to, a, b, t, 0), wayAt(from, to, a, b, t, 1), wayAt(from, to, a, b, t, 2)];
    let comes = 0;
    for (let c = 0; c < 3; c++) comes += side * this.out[c]! * (R[c]! * x + R[3 + c]! * y + R[6 + c]! * z);
    const near = NEAR + Math.min(MOST_AHEAD, AHEAD * this.way.share * Math.max(0, comes));
    this.nears.set(key, near);
    return near;
  }

  private pair(
    key: PairKey,
    piece: Piece,
    own: readonly number[],
    its: number,
    part: Touchable | undefined,
    at: readonly number[],
    stance: Stance,
    near: number,
  ): Pair {
    const gap = this.begun.get(key);
    return {
      key,
      piece,
      own,
      its,
      part,
      at,
      sunk: this.sunk.get(key),
      stance,
      near,
      // what is held against a change of the gap is told for the same `near`, or the energy would jump where it lets go
      begun: gap === undefined ? undefined : this.lagsFrom(gap, stance.firm, near),
      had: 0,
      side: new Float64Array(3),
    };
  }

  /** What holds against every change of a gap that was so wide when the step began. */
  private lagsFrom(gap: number, firm: number, near: number): Pair['begun'] {
    const holds = this.lags * heldOf(gap, firm, near),
      letsGo = letsGoAt(gap, firm, this.lags, near);
    return { gap, holds, letsGo, left: energyOf(letsGo, firm, near) + (holds * (letsGo - gap) ** 2) / 2 };
  }

  /** The balls of a piece that can meet a fin. */
  private watchFins(piece: Piece, pose: Pose, wide: number): void {
    const { nets, bounds, stances } = this,
      { ends, thing, a, b, long, from, to } = piece,
      thin = Math.min(thing.radius[a]!, thing.radius[b]!),
      count = long ? Math.ceil(long / Math.min(THINNEST, Math.max(DENSEST, CLOSE * thin))) : 0,
      strips = nets.map(stripsOf);
    for (let k = Math.floor(from * count); k <= Math.ceil(to * count); k++) {
      const along = count ? k / count : 0,
        radius = thing.radius[a]! + along * (thing.radius[b]! - thing.radius[a]!),
        x = ends[0]! + along * (ends[3]! - ends[0]!),
        y = ends[1]! + along * (ends[4]! - ends[1]!),
        z = ends[2]! + along * (ends[5]! - ends[2]!);
      nets.forEach((sheet, n) => {
        if (this.through.has(throughKey(piece.which, n + 1))) return;
        const { across, radius: half, faces } = sheet,
          within = wide + bounds.sheets[n]!;
        strips[n]!.forEach((strip, row) => {
          if ((x - strip.x) ** 2 + (y - strip.y) ** 2 + (z - strip.z) ** 2 > (strip.half + radius + within) ** 2) return;
          for (let f = row * 2 * (across - 1); f < (row + 1) * 2 * (across - 1); f++) {
            const [p, q, r] = faces[f]!,
              { part } = sheet,
              whole = (half[p]! * thickAt(part, p) + half[q]! * thickAt(part, q) + half[r]! * thickAt(part, r)) / 3 + radius;
            if (this.toFaceCoords(piece, along, sheet, p, q, r) >= whole + within) continue;
            const key = `${piece.key}:f:${k}:${n}:${f}`,
              near = this.nearOf(key, piece, pose, along, -1);
            this.onFins.push({
              ...this.pair(key, piece, [half[p]!, half[q]!, half[r]!], radius, part, [p, q, r], stances.sheet, near),
              along,
              sheet,
              p,
              q,
              r,
            });
          }
        });
      });
    }
  }

  /** Lays things where they are when they have gone this share of their way, told in the axes of a trunk that stands like `pose`. */
  private lay(pose: Pose, share: number): void {
    for (const piece of this.pieces) this.layPiece(piece, pose, share);
  }
  private layPiece(
    { thing: { from, to }, a, b, ends }: Pick<Piece, 'thing' | 'a' | 'b' | 'ends'>,
    { place, turn: R }: Pose,
    share: number,
  ): void {
    for (const [e, k] of [
      [0, a * 3],
      [3, b * 3],
    ] as const) {
      const x = from[k]! + share * (to[k]! - from[k]!) - place[0]!,
        y = from[k + 1]! + share * (to[k + 1]! - from[k + 1]!) - place[1]!,
        z = from[k + 2]! + share * (to[k + 2]! - from[k + 2]!) - place[2]!;
      for (let c = 0; c < 3; c++) ends[e + c] = R[c]! * x + R[3 + c]! * y + R[6 + c]! * z;
    }
  }

  /** How far the two of a pair are from each other: a ball of his from the skin of a thing, or the middle of a thing's ball from a fin. The way out into this.out (from the thing to his ball, from his fin to the thing), the place of the ball into this.here. */
  private reach(pair: OnBall | OnFin): number {
    if (!('sheet' in pair)) {
      this.place3(pair.points, pair.point, pair.share);
      return this.fromPiece(pair.piece, this.here[0]!, this.here[1]!, this.here[2]!);
    }
    return this.toFace(pair.piece, pair);
  }
  private toFace(piece: Piece, { along, sheet, p, q, r }: Pick<OnFin, 'along' | 'sheet' | 'p' | 'q' | 'r'>): number {
    return this.toFaceCoords(piece, along, sheet, p, q, r);
  }
  private toFaceCoords({ ends }: Piece, along: number, sheet: Net, p: number, q: number, r: number): number {
    const x = (this.here[0] = ends[0]! + along * (ends[3]! - ends[0]!)),
      y = (this.here[1] = ends[1]! + along * (ends[4]! - ends[1]!)),
      z = (this.here[2] = ends[2]! + along * (ends[5]! - ends[2]!));
    const Q = sheet.part.points,
      a = p * 3,
      b = q * 3,
      c = r * 3,
      ux = Q[b]! - Q[a]!,
      uy = Q[b + 1]! - Q[a + 1]!,
      uz = Q[b + 2]! - Q[a + 2]!,
      vx = Q[c]! - Q[a]!,
      vy = Q[c + 1]! - Q[a + 1]!,
      vz = Q[c + 2]! - Q[a + 2]!,
      dx = x - Q[a]!,
      dy = y - Q[a + 1]!,
      dz = z - Q[a + 2]!;
    nearestOnFace(ux, uy, uz, vx, vy, vz, dx, dy, dz);
    const v = ON_FACE[0]!,
      w = ON_FACE[1]!;
    this.shares[0] = 1 - v - w;
    this.shares[1] = v;
    this.shares[2] = w;
    return this.outward(dx - v * ux - w * vx, dy - v * uy - w * vy, dz - v * uz - w * vz);
  }

  /** How a place told in the axes of the trunk stands to a piece of a thing: its distance from the skin of that. */
  private fromPiece({ thing: { radius }, a, b, ends }: Piece, x: number, y: number, z: number): number {
    const ux = ends[3]! - ends[0]!,
      uy = ends[4]! - ends[1]!,
      uz = ends[5]! - ends[2]!,
      dx = x - ends[0]!,
      dy = y - ends[1]!,
      dz = z - ends[2]!,
      thinner = radius[a]! - radius[b]!,
      t = alongRound(ux, uy, uz, thinner, dx, dy, dz);
    this.atPiece.t = t;
    this.atPiece.radius = radius[a]! - t * thinner;
    return this.outward(dx - t * ux, dy - t * uy, dz - t * uz) - this.atPiece.radius;
  }

  /** The length of a way, and its direction into this.out; straight up when there is none. */
  private outward(x: number, y: number, z: number): number {
    const far = Math.sqrt(x * x + y * y + z * z);
    this.out[0] = far ? x / far : 0;
    this.out[1] = far ? y / far : 1;
    this.out[2] = far ? z / far : 0;
    return far;
  }

  /** A place between two points of a row: into this.here. */
  private place3(points: Float64Array, piece: number, share: number): void {
    const i = piece * 3;
    for (let c = 0; c < 3; c++) this.here[c] = share ? points[i + c]! + share * (points[i + 3 + c]! - points[i + c]!) : points[i + c]!;
  }

  /** How the head is turned against the trunk. */
  private readonly turn = new Float64Array(3);

  /** touch.ts tells it before every sum. */
  turnTo(neck: Float64Array): void {
    this.turn.set(neck);
    if (this.pieces.length) this.trunk.lay(neck);
  }
}

/** A ball about every two neighboring rows of a fin, its thickness counted in. */
function stripsOf({ part, radius, across }: Sheet): Round[] {
  const { points } = part,
    thickest = Array.from(radius).reduce((most, x, o) => Math.max(most, x * thickAt(part, o)), 0);
  return Array.from({ length: points.length / 3 / across - 1 }, (_, row) => {
    const round = roundOf(points, row * across, (row + 2) * across);
    return { ...round, half: round.half + thickest };
  });
}

/** What one of the pieces or points of a pair adds to his thickness there, as thick as he is now. */
const partOf = ({ own, part, at }: Pick<Pair, 'own' | 'part' | 'at'>, k: number): number => (own[k]! * thickAt(part, at[k]!)) / at.length;
/** How far from middle to middle a pair should stay, as thick as he is there now; and how far it has to. */
export const wholeOf = (pair: Pick<Pair, 'own' | 'part' | 'at' | 'its'>): number => {
  let sum = pair.its - FLAT;
  for (let k = 0; k < pair.at.length; k++) sum += partOf(pair, k);
  return sum;
};
const thickOf = (pair: Pair): number => pair.sunk ?? wholeOf(pair);
/** What the loss turns into heat when a gap becomes another one than when the step began. */
const lossOf = ({ begun }: Pair, gap: number): number => (begun ? begun.holds * (Math.min(gap, begun.letsGo) - begun.gap) ** 2 : 0);
/** A thing and a fin, counted from 1. */
const throughKey = (which: number, part: number): number => which * 8 + part;

/** Whether a stretch of a line runs through a face (Moeller and Trumbore 1997). */
function runsThrough(
  [x, y, z]: readonly [number, number, number],
  [u, v, w]: readonly [number, number, number],
  Q: Float64Array,
  a: number,
  b: number,
  c: number,
): boolean {
  const e0 = Q[b]! - Q[a]!,
    e1 = Q[b + 1]! - Q[a + 1]!,
    e2 = Q[b + 2]! - Q[a + 2]!,
    f0 = Q[c]! - Q[a]!,
    f1 = Q[c + 1]! - Q[a + 1]!,
    f2 = Q[c + 2]! - Q[a + 2]!;
  const p0 = v * f2 - w * f1,
    p1 = w * f0 - u * f2,
    p2 = u * f1 - v * f0,
    size = e0 * p0 + e1 * p1 + e2 * p2;
  if (!size) return false;
  const s0 = x - Q[a]!,
    s1 = y - Q[a + 1]!,
    s2 = z - Q[a + 2]!,
    i = (s0 * p0 + s1 * p1 + s2 * p2) / size,
    q0 = s1 * e2 - s2 * e1,
    q1 = s2 * e0 - s0 * e2,
    q2 = s0 * e1 - s1 * e0,
    j = (u * q0 + v * q1 + w * q2) / size,
    t = (f0 * q0 + f1 * q1 + f2 * q2) / size;
  return i >= 0 && j >= 0 && i + j <= 1 && t >= 0 && t <= 1;
}

/** From place k of one line to place m of another. */
const apart = (a: Float64Array, b: Float64Array, k: number, m: number): number =>
  Math.hypot(a[k * 3]! - b[m * 3]!, a[k * 3 + 1]! - b[m * 3 + 1]!, a[k * 3 + 2]! - b[m * 3 + 2]!);
/** How far a place between a and b, so much of the way from one to the other, goes in a whole step along axis c. */
const wayAt = (from: Float64Array, to: Float64Array, a: number, b: number, t: number, c: number): number =>
  (1 - t) * (to[a * 3 + c]! - from[a * 3 + c]!) + t * (to[b * 3 + c]! - from[b * 3 + c]!);
/** Where a piece passes his middle the nearest, as a share of its length, and how far from there. */
function stretchWithin(ends: Float64Array, start: number): readonly [number, number] {
  const [x, y, z] = [ends[start]!, ends[start + 1]!, ends[start + 2]!],
    [u, v, w] = [ends[start + 3]! - x, ends[start + 4]! - y, ends[start + 5]! - z],
    square = u * u + v * v + w * w,
    t = square ? Math.min(1, Math.max(0, -(x * u + y * v + z * w) / square)) : 0;
  return [t, Math.hypot(x + t * u, y + t * v, z + t * w)];
}
