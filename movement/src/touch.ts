/**
 * Owns: that no soft limb passes through another one, through itself, through a fin or into the trunk, however fast it moves.
 *   A limb is a row of balls that lie nearer to each other than they are thick (skins.ts). They keep off the round pieces of
 *   limbs, the faces of the fin and the closed trunk by an energy that grows without bound before two skins meet (press.ts).
 *   What can meet is looked up within a reach, and no try may go farther than that reach: so nothing meets unseen. The reach
 *   is as long as the way that a part goes in this step. And no try may bring a ball to the other side of what it was
 *   beside: so nothing comes out behind, however thin it is.
 *   A limb is no round tube: it is as thick for another part as its skin stands off its line on the side that it turns to that
 *   when a step begins. How thick the parts are hangs on how far their flesh is drawn as well: that is in the energy, so that a
 *   push also draws flesh thin, and a limb that swells pushes others away.
 *   What lies nearer together in the relaxed body than it is thick (arms at their roots) may stay as it lies.
 *   Trunk and fin are where the neck has bent them (neck.ts, carried.ts): a limb that presses on the cheek turns the head.
 *   What stands in the world is met in the same way (world.ts).
 * Does not own: how a fin lies on the flank (fin.ts, ../measure/room.ts), the parts themselves.
 */
import { Carried } from './carried.ts';
import type { Field } from './field.ts';
import { distanceBent, type NeckModel } from './neck.ts';
import { nearestOnFace, ON_FACE } from './nearest.ts';
import type { OnShared } from './part.ts';
import type { Pose } from './pose.ts';
import { energyOf, heldOf, inSeries, leastGap, NEAR, slopeOf, standing } from './press.ts';
import {
  apart,
  ballsOf,
  Bounds,
  cameNearer,
  farthestOff,
  free,
  HEAD,
  press,
  roundOf,
  SHEET_STANDS,
  squeeze,
  standsOff,
  thickAt,
  type Ball,
  type Rod,
  type Round,
  type Sheet,
  type Stand,
  type Touchable,
} from './skins.ts';
import type { Vec } from './vec.ts';
import { World, type Hull } from './world.ts';

/** The trunk: how far every place is from its closed skin as it was carved, and how the neck bends it. */
export interface Stiff {
  readonly solid: Field;
  readonly neck: NeckModel;
}

/** So far a point of a limb, of the head and of a fin may go at least before all is looked up anew, lengths (5 and 20 m): farther means fewer looks, but more pairs to watch. And never farther than so. */
const ROD_REACH = 0.003,
  SHEET_REACH = 0.012,
  MOST_ROD_REACH = 0.008,
  MOST_SHEET_REACH = 0.015;
/** What goes on as it went needs so many times its way, for it may go only half its reach from one look to the next. */
const EXPECTS = 2;
/** Places of one limb that lie nearer along it than so many times their thickness, both when relaxed, do not touch: its own bend keeps them apart (limb.ts). That hangs on nothing else: a limb that draws itself in short and thick would else be told all at once that it lies in itself. */
const BESIDE = 2.4;
/** What lies just as far apart as skins begin to press may seem nearer by the last digit, lengths. */
const ROUNDING = 1e-9;
/** What was carved with less than this between its middles has grown together, lengths (3 m). */
const GROWN = 0.002;
/** A limb that turns shows another side, and that may stand off farther than there is room: when a step begins at least so much of the gap is left all the same, and the rest of its thickness comes back as it makes room for it. */
const SQUEEZED = 0.25;
/** Against one of his limbs the trunk does not give way. */
const TRUNK_STANDS: Stand = { firm: Infinity, heavy: 0 };

/** So many numbers are kept of a ball: its place, the turn of the head, its distance from the trunk. */
const SEEN = 7;
/** Told on a grid and bent with the neck, a distance changes by no more than so many times the way that is gone: at half a million places around his limbs it was 4.1 times at the most. */
const STEEPEST = 4.5;

interface Own extends Ball {
  readonly id: number;
  readonly rod: number;
  /** No thicker than so it counts against the trunk, for the relaxed body has no more room there; 0 where it grows out of it. */
  readonly onTrunk: number;
}
/** A ball and what it keeps off: a round piece (two points), a face (three) or the trunk (none). */
interface Pair {
  readonly ball: Own;
  readonly other: Touchable | undefined;
  readonly p: number;
  readonly q: number;
  readonly r: number;
  /** How far the relaxed skins of the ball and of the other stand off toward each other, as far as that counts; and at which piece or point it is told how thick the other is now. */
  readonly own: number;
  readonly its: number;
  readonly at: number;
  /** The neck carries the two against each other. */
  readonly byNeck: boolean;
  /** How firmly the two press: as they stand. */
  readonly firm: number;
  /** The gap when the search last went on, and on which side the ball was. */
  had: number;
  readonly side: Float64Array;
}

/** How near a place of a limb is to something: which limb and piece, so far on the way from one of its ends to the other; the gap between the two skins, lengths; which way leads out. */
export interface Near {
  readonly limb: number;
  readonly piece: number;
  readonly share: number;
  readonly gap: number;
  readonly out: Vec;
}

export class Touch {
  private readonly rods: readonly Rod[];
  private readonly sheets: readonly (Sheet & { readonly part: Carried })[];
  private readonly trunk: Stiff;
  /** How the head is turned against the trunk now, and how it was when all was looked up. */
  private readonly turn = new Float64Array(3);
  private readonly turnThen = new Float64Array(3);
  /** Slope of the last `sum` by the three numbers of the neck. */
  readonly onNeck = new Float64Array(3);
  /** Per rod and piece. */
  private readonly balls: readonly (readonly (readonly Own[])[])[];
  /** Per rod and piece, relaxed: how far along the rod its middle lies, and half its length. */
  private readonly along: readonly Float64Array[];
  private readonly half: readonly Float64Array[];
  /** Per rod and piece, and per sheet: the number of the first round piece or face, so that a pair has a number of its own. */
  private readonly firstPiece: readonly number[];
  private readonly firstFace: readonly number[];
  /** Per rod and piece: the farthest that its relaxed skin stands off on any side. */
  private readonly farthest: readonly Float64Array[];
  /**
   * Per ball, SEEN numbers: where it was when its way to the trunk was last told, how the head was turned then, and how far that
   * was. It cannot have come nearer since than both have gone, so most balls need not be asked again.
   */
  private readonly seen: Float64Array;
  /** What lies nearer together in the relaxed body than it is thick, by the number of the pair: so much room both have there together. */
  private readonly room = new Map<number, number>();
  /** How thick both of a pair count in this step, by its number, from when it was looked up first on: a search has to keep that, or its function would change under its feet. */
  private readonly told = new Map<number, readonly [number, number]>();
  /** Pairs of limbs with limbs and the trunk, and of limbs with fins: looked up apart, for fins go far in every step. Beside each how all lay then. */
  private limbPairs: Pair[] = [];
  private finPairs: Pair[] = [];
  private readonly rodsThen: readonly Float64Array[];
  private readonly rodsThenForFins: readonly Float64Array[];
  private readonly sheetsThen: readonly Float64Array[];
  /** Where all would come to in this step if it went on as it went. */
  private readonly rodsAhead: readonly Float64Array[];
  private readonly sheetsAhead: readonly Float64Array[];
  /** What a mass of 1 holds in this step. */
  private inertia = 1;
  /** What bounds one try, and who went too far in the last one. */
  readonly bounds: Bounds;
  /** What stands in the world. */
  readonly world: World;
  /** The nearest that two skins are, lengths, and how many pairs are watched. */
  nearest = Infinity;
  get watched(): number {
    return this.limbPairs.length + this.finPairs.length;
  }

  constructor(rods: readonly Rod[], sheets: readonly Sheet[], trunk: Hull & Stiff) {
    this.rods = rods;
    this.sheets = sheets.map((sheet) => ({ ...sheet, part: new Carried(sheet.part, trunk.neck) }));
    this.trunk = trunk;
    this.bounds = new Bounds(rods.length, sheets.length);
    this.bounds.rods.fill(ROD_REACH);
    this.bounds.sheets.fill(SHEET_REACH);
    this.world = new World(rods, this.sheets, trunk, this.bounds);
    const lying = ({ part }: Rod | Sheet): Float64Array => part.points.slice(),
      pieces = rods.map(({ part }) => part.points.length / 3 - 1),
      faces = sheets.map(({ part, across }) => 2 * (part.points.length / 3 / across - 1) * (across - 1)),
      before = (counts: readonly number[], k: number): number => counts.slice(0, k).reduce((a, b) => a + b, 0);
    this.rodsThen = rods.map(lying);
    this.rodsThenForFins = rods.map(lying);
    this.sheetsThen = sheets.map(lying);
    this.rodsAhead = rods.map(lying);
    this.sheetsAhead = sheets.map(lying);
    this.firstPiece = pieces.map((_, k) => before(pieces, k));
    this.firstFace = faces.map((_, k) => before(pieces, pieces.length) + before(faces, k));
    let id = 0;
    this.farthest = rods.map((rod, k) => Float64Array.from({ length: pieces[k]! }, (_, j) => farthestOff(rod, j)));
    this.balls = rods.map(({ part, skin, outFrom }, rod) => {
      const own: Own[][] = Array.from({ length: pieces[rod]! }, () => []),
        P = part.points;
      for (const ball of ballsOf(part, skin)) {
        const i = ball.piece * 3,
          at = [0, 1, 2].map((c) => P[i + c]! + ball.share * (P[i + 3 + c]! - P[i + c]!)) as [number, number, number];
        own[ball.piece]!.push({
          ...ball,
          id: id++,
          rod,
          onTrunk: ball.piece < outFrom ? 0 : Math.max(0, this.fromTrunk(...at) - NEAR),
        });
      }
      return own;
    });
    this.seen = new Float64Array(id * SEEN);
    for (let ball = 0; ball < id; ball++) this.seen[ball * SEEN + SEEN - 1] = -Infinity;
    this.along = rods.map(({ part: { points } }, rod) => {
      let far = 0;
      return Float64Array.from({ length: pieces[rod]! }, (_, j) => {
        const length = apart(points, j, j + 1);
        far += length;
        return far - length / 2;
      });
    });
    this.half = rods.map(({ part: { points } }, rod) => Float64Array.from({ length: pieces[rod]! }, (_, j) => apart(points, j, j + 1) / 2));
    const relaxed: Visit = (ball, _, far, __, its, ___, key) => {
      if (far < this.toward(ball) + its + NEAR) this.room.set(key, Math.max(0, far - NEAR));
    };
    this.lookAtLimbs(relaxed);
    this.lookAtFins(relaxed);
    this.watchLimbs();
    this.watchFins();
    this.measure();
  }

  /** What presses on something, for the parts as they are laid on a body that stands like `pose`: which piece of which limb, how far it has to go until nothing presses, and which way. */
  tooNear(pose: Pose): readonly { readonly limb: number; readonly piece: number; readonly by: number; readonly out: Vec }[] {
    this.expect();
    this.start(pose);
    return [...this.limbPairs, ...this.finPairs]
      .filter(({ had }) => had < NEAR - ROUNDING)
      .map(({ ball: { rod, piece }, had, side }) => ({ limb: rod, piece, by: NEAR - had, out: [side[0]!, side[1]!, side[2]!] }));
  }

  /** What of his limbs is near a fin now, as far as it was looked up in the last step. */
  get besideFins(): readonly Near[] {
    return this.finPairs.map(({ ball: { rod, piece, share }, had, side }) => ({
      limb: rod,
      piece,
      share,
      gap: had,
      out: [side[0]!, side[1]!, side[2]!],
    }));
  }

  /** The parts are laid where they would come to in this step if they went on as they went. */
  expect(): void {
    this.rods.forEach(({ part }, k) => {
      this.rodsAhead[k]!.set(part.points);
    });
    this.sheets.forEach(({ part }, k) => {
      this.sheetsAhead[k]!.set(part.net.points);
    });
  }

  /** A step begins, `h` long, on a body that stands like `pose`, with all parts laid as they are: all is looked up anew, so that a step hangs on nothing but where all lies. `goal`: how far things of the world have gone on their way when it ends. */
  start(pose: Pose, h = 1, goal = 1): void {
    const { bounds } = this;
    this.inertia = (1.5 / h) ** 2;
    this.rods.forEach(({ part }, k) => {
      bounds.rods[k] = Math.min(MOST_ROD_REACH, Math.max(ROD_REACH, EXPECTS * gone(part.points, this.rodsAhead[k]!)));
    });
    this.sheets.forEach(({ part }, k) => {
      bounds.sheets[k] = Math.min(MOST_SHEET_REACH, Math.max(SHEET_REACH, EXPECTS * gone(part.net.points, this.sheetsAhead[k]!)));
    });
    this.turnTo(pose.neck);
    this.told.clear();
    this.watchLimbs();
    this.watchFins();
    this.measure();
    this.world.start(pose, h, goal);
  }

  /** The search goes on from how the parts are laid now, on a body that stands like `pose`. What has gone far since it was looked up is looked up anew, and may go farther from then on. */
  begin(pose: Pose): void {
    const { rods, sheets, bounds } = this;
    this.turnTo(pose.neck);
    let limbsWent = this.headGone() > 0.5,
      finsWent = false;
    rods.forEach(({ part }, k) => {
      const reach = bounds.rods[k]!,
        far = gone(part.points, this.rodsThen[k]!) > reach / 2;
      limbsWent ||= far;
      finsWent ||= gone(part.points, this.rodsThenForFins[k]!) > reach / 2;
      if (far) bounds.rods[k] = Math.min(MOST_ROD_REACH, 2 * reach);
    });
    sheets.forEach(({ part }, k) => {
      const reach = bounds.sheets[k]!,
        far = gone(part.points, this.sheetsThen[k]!) > reach / 2;
      finsWent ||= far;
      if (far) bounds.sheets[k] = Math.min(MOST_SHEET_REACH, 2 * reach);
    });
    if (limbsWent) this.watchLimbs();
    if (finsWent) this.watchFins();
    this.measure();
    this.world.begin(pose, limbsWent || finsWent);
  }

  /** What stands in the world goes on, and he has to give way again; false when all is where it shall be. `round`: how often that was in this step; `found`: whether the search came to its end. */
  goOn(pose: Pose, round: number, found: boolean): boolean {
    this.turnTo(pose.neck);
    return this.world.goOn(pose, round, found);
  }

  private turnTo(neck: Float64Array): void {
    this.turn.set(neck);
    this.world.turnTo(neck);
    for (const { part } of this.sheets) part.lay(neck);
  }

  /** So far apart the middles of a pair lie at least, as thick as both are now. */
  private thickOf({ ball, other, own, its, at }: Pair): number {
    return own * thickAt(this.rods[ball.rod]!.part, ball.piece) + its * thickAt(other, at);
  }

  /** How near every pair is now. */
  private measure(): void {
    this.nearest = Infinity;
    for (const pairs of [this.limbPairs, this.finPairs])
      for (const pair of pairs) {
        pair.had = this.reach(pair.ball, pair.other, pair.p, pair.q, pair.r) - this.thickOf(pair);
        pair.side.set(SLOPE);
        this.nearest = Math.min(this.nearest, pair.had);
      }
  }

  private watchLimbs(): void {
    const { rods, bounds, farthest } = this;
    rods.forEach(({ part }, k) => {
      this.rodsThen[k]!.set(part.points);
    });
    this.turnThen.set(this.turn);
    const watch = this.watch((this.limbPairs = []));
    this.lookAtLimbs(watch);
    for (const rod of this.balls)
      for (const piece of rod)
        for (const ball of piece) {
          if (!ball.onTrunk) continue;
          const thick = Math.min(ball.onTrunk, farthest[ball.rod]![ball.piece]!) * thickAt(rods[ball.rod]!.part, ball.piece),
            within = thick + NEAR + bounds.rods[ball.rod]! + ROD_REACH;
          if (this.surelyFrom(ball) >= within) continue;
          const far = this.trunkFrom(ball);
          if (far < within) watch(ball, undefined, far, [0, 0, 0], 0, 0, -1 - ball.id, TRUNK_STANDS);
        }
  }

  private watchFins(): void {
    this.rods.forEach(({ part }, k) => {
      this.rodsThenForFins[k]!.set(part.points);
    });
    this.sheets.forEach(({ part }, k) => {
      this.sheetsThen[k]!.set(part.points);
    });
    this.lookAtFins(this.watch((this.finPairs = [])));
  }

  /** How far the relaxed skin of a ball stands off toward what `reach` has just found nearest to it. */
  private toward({ rod, piece, share }: Own): number {
    return standsOff(this.rods[rod]!, piece, share, -SLOPE[0]!, -SLOPE[1]!, -SLOPE[2]!);
  }

  /** How thick a ball and what it keeps off count in this step, that are `far` apart and turn to each other as `reach` has just found; undefined for what has grown together. */
  private thickness(
    ball: Own,
    other: Touchable | undefined,
    far: number,
    its: number,
    at: number,
    key: number,
  ): readonly [number, number] | undefined {
    const own = this.toward(ball),
      whole = own + its,
      room = Math.min(whole, other ? (this.room.get(key) ?? Infinity) : ball.onTrunk);
    if (other && room <= GROWN) return undefined;
    const now = own * thickAt(this.rods[ball.rod]!.part, ball.piece) + its * thickAt(other, at),
      share = whole && Math.min(room / whole, Math.max(0, far - SQUEEZED * NEAR) / now);
    return [own * share, its * share];
  }

  /** What comes into the list: not what has grown together, nor two places of which neither can give way. */
  private watch(pairs: Pair[]): Visit {
    const { rods, told, inertia } = this;
    return (ball, other, far, [p, q, r], its, at, key, stand, onHead) => {
      const firm = inSeries(standing(rods[ball.rod]!.stands[ball.piece]!, inertia), standing(stand, inertia)),
        thick = told.get(key) ?? this.thickness(ball, other, far, its, at, key);
      if (!thick || firm === Infinity) return;
      told.set(key, thick);
      pairs.push({
        ball,
        other,
        p,
        q,
        r,
        own: thick[0],
        its: thick[1],
        at,
        byNeck: onHead !== rods[ball.rod]!.onHead,
        firm,
        had: 0,
        side: new Float64Array(3),
      });
    };
  }

  /**
   * Energy of all that is near, for the parts as they are laid on a body that stands like `pose`, Infinity where no try may
   * go (then `bounds` tells who went too far); with `by`, slopes and curvatures by their points, and what the world does to
   * the whole, with `bent` its curvature too.
   */
  sum(pose: Pose, by?: OnShared, bent = false): number {
    const { rods, sheets, onNeck, bounds } = this,
      { stuck } = bounds,
      { neck } = pose;
    this.turnTo(neck);
    onNeck.fill(0);
    if (by) for (const parts of [rods, sheets]) for (const { part } of parts) free(part);
    stuck.clear();
    rods.forEach(({ part, onHead }, k) => {
      const far = Math.max(gone(part.points, this.rodsThen[k]!), gone(part.points, this.rodsThenForFins[k]!)),
        may = bounds.rods[k]!;
      if (far <= may) return;
      bounds.holdBack(part, may, far);
      if (onHead) bounds.holdBack(HEAD, may, far);
    });
    sheets.forEach(({ part }, k) => {
      const far = gone(part.points, this.sheetsThen[k]!);
      if (far > bounds.sheets[k]!) bounds.holdBack(part.net, bounds.sheets[k]!, far);
    });
    if (this.headGone() > 1) bounds.holdBack(HEAD, 1, this.headGone());
    let total = 0;
    for (const pairs of [this.limbPairs, this.finPairs])
      for (const pair of pairs) {
        const { ball, other, p, q, r, byNeck, firm, had, side } = pair,
          far = this.reach(ball, other, p, q, r),
          thick = this.thickOf(pair),
          gap = far - thick,
          least = leastGap(had),
          through = other !== undefined && !(SLOPE[0]! * side[0]! + SLOPE[1]! * side[1]! + SLOPE[2]! * side[2]! > 0),
          own = rods[ball.rod]!.part;
        if (!(gap > least) || through) {
          const went = cameNearer(had, thick, far, through);
          bounds.holdBack(own, had - least, went);
          bounds.holdBack(other instanceof Carried ? other.net : other, had - least, went);
          if (byNeck) bounds.holdBack(HEAD, had - least, went);
        }
        if (gap >= NEAR || stuck.size) continue;
        total += energyOf(gap, firm);
        if (!by) continue;
        const slope = slopeOf(gap, firm),
          held = heldOf(gap, firm);
        squeeze(own, ball.piece, pair.own * thickAt(own, ball.piece), slope, held);
        if (other) squeeze(other, pair.at, pair.its * thickAt(other, pair.at), slope, held);
        press(own, ball.piece, 1 - ball.share, SLOPE, slope, held);
        press(own, ball.piece + 1, ball.share, SLOPE, slope, held);
        if (other) {
          press(other, p, SHARES[0]!, SLOPE, -slope, held);
          press(other, q, SHARES[1]!, SLOPE, -slope, held);
          if (r >= 0) press(other, r, SHARES[2]!, SLOPE, -slope, held);
        } else for (let k = 0; k < 3; k++) onNeck[k]! += slope * BY_TURN[k]!;
      }
    if (by) for (const { part } of rods) part.byParts?.set(part.outer);
    total += this.world.sum(pose, by, bent);
    if (stuck.size) return Infinity;
    if (!by) return total;
    for (let k = 0; k < 3; k++) onNeck[k]! += this.world.onNeck[k]!;
    for (const { part } of sheets) part.handOn(neck, onNeck);
    return total;
  }

  /** Distance of a place from the skin of the trunk as the head is turned now; the way out into SLOPE, how that changes with the neck into BY_TURN. */
  private fromTrunk(x: number, y: number, z: number): number {
    const { solid, neck } = this.trunk;
    return distanceBent(neck, solid, this.turn, x, y, z, SLOPE, BY_TURN);
  }

  /** The same for the middle of a ball; and it is kept for `surelyFrom`. */
  private trunkFrom(ball: Own): number {
    const { seen, turn } = this,
      far = this.reach(ball, undefined, 0, 0, 0),
      at = ball.id * SEEN;
    this.middleOf(ball, seen, at);
    seen.set(turn, at + 3);
    seen[at + SEEN - 1] = far;
    return far;
  }
  /** At least so far the middle of a ball is from the trunk now, by how far it was and how far both have gone since. */
  private surelyFrom(ball: Own): number {
    const { seen, turn, trunk } = this,
      at = ball.id * SEEN;
    this.middleOf(ball, MIDDLE, 0);
    const went = Math.hypot(MIDDLE[0]! - seen[at]!, MIDDLE[1]! - seen[at + 1]!, MIDDLE[2]! - seen[at + 2]!),
      bent = Math.hypot(turn[0]! - seen[at + 3]!, turn[1]! - seen[at + 4]!, turn[2]! - seen[at + 5]!) * trunk.neck.long;
    return seen[at + SEEN - 1]! - STEEPEST * (went + bent);
  }
  private middleOf({ rod, piece, share }: Own, into: Float64Array, at: number): void {
    const P = this.rods[rod]!.part.points,
      i = piece * 3;
    for (let c = 0; c < 3; c++) into[at + c] = P[i + c]! + share * (P[i + 3 + c]! - P[i + c]!);
  }

  /** How far the skin of the head can have gone since all was looked up, as a share of its reach. */
  private headGone(): number {
    const { turn, turnThen, trunk } = this;
    return (Math.hypot(turn[0]! - turnThen[0]!, turn[1]! - turnThen[1]!, turn[2]! - turnThen[2]!) * trunk.neck.long) / ROD_REACH;
  }

  /** From the middle of a ball to the nearest place of what it keeps off: the distance; the way out into SLOPE, the shares of the points of that place into SHARES. */
  private reach({ rod, piece, share }: Own, other: Touchable | undefined, p: number, q: number, r: number): number {
    const P = this.rods[rod]!.part.points,
      i = piece * 3,
      x = P[i]! + share * (P[i + 3]! - P[i]!),
      y = P[i + 1]! + share * (P[i + 4]! - P[i + 1]!),
      z = P[i + 2]! + share * (P[i + 5]! - P[i + 2]!);
    if (!other) return this.fromTrunk(x, y, z);
    const Q = other.points,
      a = p * 3,
      b = q * 3,
      ux = Q[b]! - Q[a]!,
      uy = Q[b + 1]! - Q[a + 1]!,
      uz = Q[b + 2]! - Q[a + 2]!,
      dx = x - Q[a]!,
      dy = y - Q[a + 1]!,
      dz = z - Q[a + 2]!;
    let v: number,
      w = 0,
      vx = 0,
      vy = 0,
      vz = 0;
    if (r < 0) v = Math.min(1, Math.max(0, (dx * ux + dy * uy + dz * uz) / (ux * ux + uy * uy + uz * uz)));
    else {
      const c = r * 3;
      vx = Q[c]! - Q[a]!;
      vy = Q[c + 1]! - Q[a + 1]!;
      vz = Q[c + 2]! - Q[a + 2]!;
      nearestOnFace(ux, uy, uz, vx, vy, vz, dx, dy, dz);
      v = ON_FACE[0]!;
      w = ON_FACE[1]!;
    }
    SHARES[0] = 1 - v - w;
    SHARES[1] = v;
    SHARES[2] = w;
    const ox = dx - v * ux - w * vx,
      oy = dy - v * uy - w * vy,
      oz = dz - v * uz - w * vz,
      far = Math.sqrt(ox * ox + oy * oy + oz * oz);
    SLOPE[0] = ox / far;
    SLOPE[1] = oy / far;
    SLOPE[2] = oz / far;
    return far;
  }

  /** The round pieces of every rod, and one ball about each rod as a whole. */
  private rounds(): { readonly pieces: readonly Thick[]; readonly whole: Thick }[] {
    return this.rods.map(({ part }, k) => {
      const { points } = part,
        pieces = Array.from({ length: points.length / 3 - 1 }, (_, j) => ({
          ...roundOf(points, j, j + 2),
          radius: this.farthest[k]![j]! * thickAt(part, j),
        }));
      return { pieces, whole: { ...roundOf(points), radius: thickest(pieces.map(({ radius }) => radius)) } };
    });
  }

  /** Every ball with every round piece that it can meet within the reach. */
  private lookAtLimbs(visit: Visit): void {
    const { rods, balls, along, half, firstPiece, bounds } = this,
      relaxed = (rod: number, j: number): number => Math.max(rods[rod]!.skin[j]!, rods[rod]!.skin[j + 1]!),
      rounds = this.rounds();
    for (let a = 0; a < rods.length; a++)
      for (let b = 0; b < rods.length; b++) {
        const [one, two] = [rounds[a]!, rounds[b]!],
          reach = NEAR + bounds.rods[a]! + bounds.rods[b]!;
        if (!meet(one.whole, two.whole, reach)) continue;
        for (let i = rods[a]!.grownFrom; i < one.pieces.length; i++) {
          const A = one.pieces[i]!;
          if (!meet(A, two.whole, reach)) continue;
          // the root of a limb goes nowhere by itself, but it stands in the way
          for (let j = 0; j < two.pieces.length; j++) {
            const B = two.pieces[j]!;
            if (
              !meet(A, B, reach) ||
              (a === b &&
                Math.abs(along[a]![i]! - along[a]![j]!) < BESIDE * (relaxed(a, i) + relaxed(b, j)) + half[a]![i]! + half[a]![j]! + NEAR)
            )
              continue;
            const { part, stands, onHead } = rods[b]!;
            for (const ball of balls[a]![i]!) {
              const far = this.reach(ball, part, j, j + 1, -1);
              if (far > A.radius + B.radius + reach) continue;
              const its = standsOff(rods[b]!, j, SHARES[1]!, SLOPE[0]!, SLOPE[1]!, SLOPE[2]!);
              if (far < this.toward(ball) * thickAt(rods[a]!.part, i) + its * thickAt(part, j) + reach)
                visit(ball, part, far, [j, j + 1, -1], its, j, keyOf(ball.id, firstPiece[b]! + j), stands[j]!, onHead);
            }
          }
        }
      }
  }

  /** Every ball with every face of a fin that it can meet within the reach. */
  private lookAtFins(visit: Visit): void {
    const { rods, sheets, balls, firstFace, bounds } = this,
      rounds = this.rounds();
    sheets.forEach(({ part, radius, across }, s) => {
      const { points } = part,
        rows = points.length / 3 / across,
        most = thickest(Array.from(radius, (one, o) => one * thickAt(part, o)));
      for (let row = 0; row < rows - 1; row++) {
        const first = row * across,
          strip = { ...roundOf(points, first, first + 2 * across), radius: most };
        let squares: readonly Square[] | undefined;
        for (let a = 0; a < rods.length; a++) {
          const { pieces, whole } = rounds[a]!,
            reach = NEAR + bounds.rods[a]! + bounds.sheets[s]!;
          if (!meet(whole, strip, reach)) continue;
          for (let i = rods[a]!.grownFrom; i < pieces.length; i++) {
            const piece = pieces[i]!;
            if (!meet(piece, strip, reach)) continue;
            // only now, for few rows have a limb beside them
            squares ??= Array.from({ length: across - 1 }, (_, m) => squareAt(part, radius, first + m, across));
            const thick = thickAt(rods[a]!.part, i);
            for (let m = 0; m < across - 1; m++) {
              const square = squares[m]!,
                face = firstFace[s]! + 2 * (row * (across - 1) + m);
              if (!meet(piece, square, reach)) continue;
              for (const ball of balls[a]![i]!)
                for (let k = 0; k < 2; k++) {
                  const corners = square.faces[k]!,
                    its = square.its[k]!,
                    far = this.reach(ball, part, corners[0], corners[1], corners[2]),
                    within = its * square.thick + reach;
                  if (far < piece.radius + within && far < this.toward(ball) * thick + within)
                    visit(ball, part, far, corners, its, square.at, keyOf(ball.id, face + k), SHEET_STANDS);
                }
            }
          }
        }
      }
    });
  }
}

/** The points of a face; of a round piece two and -1. */
type Face = readonly [number, number, number];
/** `far`: how far the two are apart, as `reach` has just found; `its`: how far the relaxed skin of the other stands off there, told at its piece or point `at`; `onHead`: whether it hangs on the head, undefined where the neck bends it. */
type Visit = (
  ball: Own,
  other: Touchable | undefined,
  far: number,
  face: Face,
  its: number,
  at: number,
  key: number,
  stand: Stand,
  onHead?: boolean,
) => void;
const keyOf = (ball: number, other: number): number => ball * 65536 + other;

/** How far the farthest point has gone from where it was, lengths. */
function gone(points: Float64Array, was: Float64Array): number {
  let square = 0;
  for (let p = 0; p < points.length; p += 3) {
    const x = points[p]! - was[p]!,
      y = points[p + 1]! - was[p + 1]!,
      z = points[p + 2]! - was[p + 2]!,
      s = x * x + y * y + z * z;
    if (s > square) square = s;
  }
  return Math.sqrt(square);
}

interface Thick extends Round {
  readonly radius: number;
}
/** Two faces of a sheet that lie side by side: a ball about them, their corners, how thick each is in the mean when relaxed; and at which corner it is told how many times as thick they are now. */
interface Square extends Thick {
  readonly faces: readonly [Face, Face];
  readonly its: readonly [number, number];
  readonly at: number;
  readonly thick: number;
}
function squareAt(part: Touchable, radius: ArrayLike<number>, o: number, across: number): Square {
  const { points } = part,
    corners = [o, o + 1, o + across, o + across + 1],
    faces = [
      [o, o + across, o + across + 1],
      [o, o + across + 1, o + 1],
    ] as const,
    mean = ([p, q, r]: Face): number => (radius[p]! + radius[q]! + radius[r]!) / 3,
    its = [mean(faces[0]), mean(faces[1])] as const,
    // so many times as thick as relaxed as at its thickest corner
    at = corners.reduce((a, b) => (radius[b]! > radius[a]! ? b : a)),
    thick = thickAt(part, at),
    middle = [0, 1, 2].map((c) => corners.reduce((sum, p) => sum + points[p * 3 + c]! / 4, 0)) as [number, number, number],
    half = Math.max(...corners.map((p) => Math.hypot(...middle.map((x, c) => points[p * 3 + c]! - x))));
  return { x: middle[0], y: middle[1], z: middle[2], half, radius: Math.max(...its) * thick, faces, its, at, thick };
}
const thickest = (radius: ArrayLike<number>): number => Array.from(radius).reduce((most, x) => Math.max(most, x), 0);
const meet = (a: Thick, b: Thick, reach: number): boolean =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 < (a.half + b.half + a.radius + b.radius + reach) ** 2;

const MIDDLE = new Float64Array(3),
  SLOPE = new Float64Array(3),
  BY_TURN = new Float64Array(3),
  SHARES = new Float64Array(3);
