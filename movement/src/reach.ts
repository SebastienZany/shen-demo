/**
 * Owns: a limb that reaches: for a place that it touches, or for a thing that it winds around. He imagines the limb
 *   there first, without going into his body: at a place as near as can be to what it does by itself just now, for no living
 *   limb is a straight rod; around a thing with the least bending beyond the way round. Then the
 *   muscles aim at that, and this runs from the root to the tip: the limb unrolls toward a place. Around a thing it rolls itself
 *   on like tape: a stretch bends only when the one before it lies there. Letting go runs back from the tip to the root.
 *   What lies there he feels by touch, at every moment: the limb winds on where it touches the thing, wherever round it that is,
 *   and opens again where it has lost it; it goes round on the side on which it came to touch it, whatever he had in mind from
 *   afar, for both have gone on meanwhile; and it holds the stretch of a pillar that is before it now, for nothing glues it
 *   to the one that it took first. So a thing may slide, lean or go, and he may go himself.
 *   Winding, he feels how the limb is bent and how long it is: where it stands off the thing, or a piece does not get as long as
 *   he imagines it, its muscles pull harder until it does, or cannot any more. Where it lies on the thing it grips evenly, a
 *   little tighter than the thing is round: if it pulled harder and harder there too, its middle would lever its end off, and
 *   the limb would jump off and on.
 *   Out in the open they do not: every joint would answer what only the slowness of the flesh leaves over, and the limb swings.
 *   What lies too far away he points at, and does not strain for it. For another thing he lets go of the first one before.
 *   After living octopus arms: one bend runs from base to tip, straight and firm behind it, limp ahead of it, driven by a front
 *   that goes at an even pace (Gutfreund and others 1996, Yekutieli and others 2005), at 20 to 60 cm/s on arms of some 24 cm;
 *   places are touched with the middle of an arm rather than its tip (Kennedy and others 2020); an arm that unfolds by itself
 *   takes several times as long; near prey that is not urgent arms go one after the other, neighbors first (Bidel and others
 *   2022). Head and eyes settle on the thing before (Levy and others 2017): that is gaze.ts. In arms that feel their way the
 *   closing follows the touch, outward (Sivitilli and others 2023); a simulated arm that curled all at once closed its loop
 *   beside the post (Tekinalp and others 2024). Where it is too far, the limb draws itself long and thin, by up to half and
 *   more, as living arms do.
 * Does not own: what is to be reached (pilot, game, animator), how several limbs share it (grip.ts), what keeps them out of it
 *   (world.ts), the flesh that follows (limb.ts), the gestures of a limb that has nothing to reach for (limb-nerve.ts).
 */
import { factorBanded, solveFactored } from './banded.ts';
import { bendToward, Chain, DRAWN, MODES, NEAR, splinesFor, WAYS } from './chain.ts';
import { drawn, rowOf } from './chance.ts';
import type { Field } from './field.ts';
import { follow } from './follow.ts';
import { besideEachOther, comesTo, inRing, likeFingers, type Coming, type Hand, type Hold } from './grip.ts';
import type { Limb } from './limb.ts';
import type { Line } from './line.ts';
import type { Remembers } from './memory.ts';
import { distanceBent, type NeckModel } from './neck.ts';
import { multiply } from './pose.ts';
import { cross, dot, plus, smooth, unit, type Vec } from './vec.ts';

/** What a limb shall reach, told in the axes of the trunk, lengths: a place, or a thing that stands in the world. */
export interface Goal {
  /** The limb touches this place, as far along as it takes to get there; what is left of it stays free. */
  readonly at?: Vec | undefined;
  /** Touches it with its very tip, however near it is. */
  readonly tip?: boolean | undefined;
  /** The limb winds around this thing; its number in the world. */
  readonly around?: Line | undefined;
  readonly which?: number | undefined;
  /** How far he goes for it, 0 not at all .. 1 all the way. */
  readonly much?: number | undefined;
}
/** His body, which an imagined limb does not go into. */
export interface Body {
  readonly solid: Field;
  readonly neck: NeckModel;
}

/** Scaled s that the front takes from the root to the tip, and back when he lets go; how softly it sets out and arrives (follow.ts); over which share of the limb it goes from limp to firm. */
const REACHES_IN = 2.6,
  LETS_GO_IN = 5,
  SOFTLY = 0.18,
  WAVE = 0.35;
/** On its way out no limb is carried faster than by so many of its own lengths in a scaled s: where the root has far to bend the front goes on slowly, or it would fling the whole limb round. */
const CARRIED = 1;
/** His eyes and his head are there before the first limb sets out, scaled s; then one after the other, the nearest first, and no two quite as fast: they differ by this share. They let go in their own time too, within so many scaled s. */
const LOOKS_BEFORE = 0.7,
  AFTER = 0.4,
  DIFFERS = 0.12,
  LEAVES_WITHIN = 1.5;
/** Where it is long enough to go round and to spare, the holding fades out over this share of the limb. */
const FADES = 0.1;
/** How dear it is to miss the place, or to lie in his own body, against a joint turned as far as it can: a thousandth of his length counts like so many such joints. */
const DEAR = 0.6 / 0.001 ** 2;
/** Where it is too short to go so far round, rad, he draws the limb longer, but not by more than this. */
const ROUND_AT_LEAST = 4.5,
  WINDS_LONGER = 1.35;
/** The straight way to a thing counts so much less than the winding around it. */
const ON_THE_WAY = 0.05;
/** So far from his skin an imagined limb keeps, lengths. */
const KEEPS_OFF = 0.004;
/** So far he strains for a place, against the relaxed length of the limb; what lies farther by this share he only points at, and the tip is no farther off then than this. */
const FARTHEST = 1.4,
  GIVES_UP = 0.25,
  POINTS = 0.9;
/** The most that he imagines a piece drawn long or drawn in: the logarithm of it. The nearer to it, the dearer. */
const MOST_DRAWN = 0.62;
/** To touch a place it takes a little more of the limb than the straight way, and more when the limb has to turn round to it. */
const EASY = 1.1,
  ROUND = 0.3;
/** Laid along its way, no joint turns by more than this share of what it can. */
const TURNS = 0.8;
/** A spot of a limb touches a thing when its skin is nearer to that than so many lengths and this share of half its thickness; and so many pieces beyond the last spot that touches bend along already, less and less. */
const TOUCHES_WITHIN = 0.0045,
  LIES = 0.5,
  AHEAD = 1.5;
/** Where it has lost the thing it opens with this share of the pace with which it winds on: opened faster its free end would crack like a whip. */
const OPENS = 0.35;
/** What of a limb that winds does not lie on the thing goes limp: this share of its own gestures is left there. Waving, the free end would lever the rest off the thing. */
const LIMP = 0.3;
/**
 * Around a thing: what a joint that stands off it lacks its muscles pull more, all of it within so many scaled s, and never by
 * more than this share of the tightest bend; and what a piece lacks in length, as a logarithm. A joint that lies on the thing
 * grips, within so many scaled s: it pulls by this share more than the thing is round.
 */
const GRIPS_IN = 1,
  GRIPS = 0.25,
  FEELS_IN = 0.5,
  MOST_MORE = 0.2,
  MOST_MORE_LONG = 0.25;
/** So far the other way round a thing a limb has to lie, rad, and half as far as to where it would pass the thing on that side, before he takes that way; and within so many scaled s its muscles go over to it. */
const OTHER_SIDE = 0.35,
  GOES_OVER_IN = 0.7;
/** He begins with another thing when he has let go of the last one but for this share. */
const LET_GO = 0.02;
/** The search for the imagined limb: so many rounds before he sets out, and in every step after that; no number changes by more than this in one, rad a length; it rests when a round gains less than this share. */
const FIRST_ROUNDS = 24,
  ROUNDS = 2,
  MOST_CHANGE = 6,
  MOST_LONGER = 0.2,
  RESTS = 1e-3;
/** To go over to another pose costs him too, for the water holds back the more the faster it goes: out in the open the image comes to what costs least within so many scaled s for every length a scaled s that it goes; how soon he feels how fast that is, scaled s. */
const HELD_BACK = 600,
  PACE_FELT_IN = 0.25;
/** How firmly the muscles hold a limb that reaches; and where it is slim, harder by up to so many times. */
const FIRMLY = 1,
  HARDER = 12;

const TOUCHES = 1,
  WINDS = 2;
/** What is settled when he begins, and holds until he has let go; then what changes from step to step. */
const KIND = 0, // whether he touches a place or winds around a thing
  WHICH = 1, // which thing
  AXIS = 2, // three: how far beside a place he touches; the axis that he winds about around a ball; around a line only which way round, 1 or -1
  SLOT = 5, // how far along a line he meets it now
  SLANT = 6, // how much he goes on along it for every length round it
  MOST_ROUND = 7, // how far round at most, rad
  OFF = 8, // so far along the line from the place nearest to its root it meets the thing
  WAITS = 9, // before he sets out with this limb, scaled s
  LEAVES = 10, // before he lets go with it
  LOOKED = 11, // for how long he has looked at what he does not hold yet, scaled s
  MEETS = 12, // so far along the limb it meets the thing
  LAID = 13, // so much of it lies around the thing by now
  ENDS = 14, // so far along the limb it holds, what lies beyond is free
  COSTS = 15, // what the imagined limb costs, once the search rests
  PACE = 16, // how fast the imagined limb changes, lengths a scaled s
  LEANS = 17, // how steep it comes to a long thing
  PLANS = 18;

/** What the imagined limb is drawn to: per pull a point, how much of the next one counts with it, the place, and how much it counts. */
interface Pull {
  readonly q: number;
  readonly next: number;
  readonly to: Vec;
  readonly counts: number;
}

export class Reach implements Remembers {
  private readonly limb: Limb;
  private readonly quick: number;
  /** What is its own in how it lies around a thing, -1 to 1, and in how soon it lets go, 0 to 1. */
  private readonly own: number;
  private readonly stays: number;
  /** The limb as he imagines it, and its numbers. */
  private readonly chain: Chain;
  private readonly u: Float64Array;
  /** How far the front has come, 0 at the root to 1 at the tip, and how fast it goes (follow.ts); and how far it has been sent. */
  private readonly mind = new Float64Array(3);
  private readonly plan = new Float64Array(PLANS);
  /** Per piece: so much more its muscles pull than he imagines it bent, and drawn long; and what is left of an image that he has given up. */
  private readonly more: Float64Array;
  private readonly left: Float64Array;
  /** Per piece: how the limb would be bent and drawn long now if it had nothing to reach for (limb-nerve.ts); nothing where it winds. */
  private readonly byItself: Float64Array;
  /** Per point: whether the limb lies on the thing there, and runs on round it. One that only touches it, curled up beside it, does not hold it. */
  private readonly lies: Uint8Array;
  /** The same of the limb as he imagined it one step before. */
  private readonly wasSo: Float64Array;
  /** How far along the limb every point lies; and the first that is a limb of its own (skins.ts: freeFrom). */
  private readonly far: Float64Array;
  private readonly out: number;
  private readonly hand: { readonly goes: Float64Array; readonly curved: Float64Array; readonly slope: Float64Array };

  /** The same seed is the same performance; `out`: from which piece on it is a limb of its own. */
  constructor(limb: Limb, seed: number, out: number) {
    const { model, neck } = limb,
      rows = model.knots * WAYS;
    this.limb = limb;
    // most are near the middle, none beyond the ends, and no two alike
    const chance = (what: string): number => {
      const x = drawn(rowOf(seed, `${model.name} ${what}`), 0);
      return x / Math.sqrt(1 + x * x);
    };
    this.quick = Math.exp(DIFFERS * chance('reaches'));
    this.own = chance('lies');
    this.stays = (1 + chance('leaves')) / 2;
    this.chain = new Chain(model, neck);
    this.u = new Float64Array(rows);
    this.more = new Float64Array(model.pieces * WAYS);
    this.left = new Float64Array(model.pieces * WAYS);
    this.byItself = new Float64Array(model.pieces * WAYS);
    this.wasSo = new Float64Array(model.pieces * WAYS);
    this.far = new Float64Array(model.pieces + 1);
    this.lies = new Uint8Array(model.pieces + 1);
    this.out = out;
    for (let j = 0; j < model.pieces; j++) this.far[j + 1] = this.far[j]! + model.length[j]!;
    this.hand = {
      goes: new Float64Array(rows * (model.pieces + 1) * 3),
      curved: new Float64Array(rows * rows),
      slope: new Float64Array(rows),
    };
  }

  get memory(): Remembers['memory'] {
    return [this.u, this.mind, this.plan, this.more, this.left];
  }

  /** After a recall: the limb as he imagines it lies again as its numbers say. */
  layAgain(head: Float64Array): void {
    this.chain.lay(this.u, head);
  }

  /** How far this limb has gone out for something, 0 not at all .. 1. */
  get gone(): number {
    return Math.min(Math.max(this.mind[0]!, 0), 1);
  }

  /** Whether nothing is settled: he may begin. */
  private get isFree(): boolean {
    return !this.plan[KIND];
  }

  /** Whether that is what this limb is busy with. */
  private isOn(goal: Goal): boolean {
    const { plan } = this;
    return plan[KIND] === kindOf(goal) && (!goal.around || plan[WHICH] === goal.which);
  }

  /** Leads the muscles of the limb away from what they aim at by themselves, toward its goal; or back, when there is none. `head`: how the head is turned. */
  step(h: number, goal: Goal | undefined, head: Float64Array, body: Body, turn: Float64Array): void {
    const { limb, chain, mind, plan, u, more, left } = this,
      held = goal && this.isOn(goal) ? goal : undefined;
    this.send(h, held ? Math.min(1, Math.max(0, held.much ?? 1)) : 0);
    const far = Math.min(1, Math.max(0, mind[0]!)),
      looked = goal && !held ? plan[LOOKED]! + h : 0;
    if (!held && far < LET_GO) {
      plan.fill(0);
      if (!goal && far < 1e-4) mind.fill(0);
    }
    plan[LOOKED] = looked;
    if (this.isFree) {
      left.fill(0);
      return;
    }
    if (held) {
      if (held.around) {
        this.byItself.fill(0);
        plan[SLOT] = this.before(held.around);
        if (this.feel(held.around)) this.turnRound(held, head, body, turn);
        this.imagine(held, head, body, turn, ROUNDS);
      } else {
        this.byItself.set(limb.shall);
        this.goOver(h, held, head, body, turn);
      }
    }
    chain.lay(u, head);
    const { radius, pieces, length } = limb.model,
      long = this.far[pieces]!;
    if (held?.around) this.rollOn(h);
    for (let j = 0; j < pieces; j++) {
      const s = this.far[j]!,
        laid = plan[KIND] === WINDS ? smooth(1 + (plan[MEETS]! + plan[LAID]! - s) / (AHEAD * length[j]!)) : 1,
        goes = Math.min(smooth((far * (1 + WAVE) - s / long) / WAVE), laid) * smooth((plan[ENDS]! - s) / (FADES * long)),
        feels = plan[KIND] === WINDS ? Math.min(1, h / FEELS_IN) * goes : 0,
        grips = !!held?.around && this.lies[j + 1],
        most = (MOST_MORE * limb.model.most[j]!) / limb.span[j]!;
      for (let m = 0; m < WAYS; m++) {
        const k = j * WAYS + m,
          [imagined, now, atMost] =
            m === DRAWN
              ? [Math.log(chain.stretch[j]!), Math.log(limb.stretch[j]!), MOST_MORE_LONG]
              : [chain.bend[j * MODES + m]!, limb.bend[j * MODES + m]!, most];
        const pulls = grips && m < MODES ? (GRIPS * imagined - more[k]!) * Math.min(1, h / GRIPS_IN) : feels * (imagined - now);
        more[k] = goes * Math.max(-atMost, Math.min(atMost, more[k]! + pulls));
        left[k]! *= Math.exp(-h / GOES_OVER_IN);
        if (plan[KIND] === WINDS) limb.shall[k]! *= 1 - (1 - LIMP) * far;
        limb.shall[k]! += goes * (imagined + more[k]! + left[k]! - limb.shall[k]!);
        // it holds on: where it does, it gives way to nobody
        if (m < MODES) limb.yields[j * MODES + m]! *= 1 - goes;
      }
      limb.firmly[j]! += goes * (FIRMLY * Math.min((radius[0]! / radius[j]!) ** 2, HARDER) - limb.firmly[j]!);
    }
  }

  /** Sends the front along the limb: at an even pace, softly at both ends. A limb sets out when it is its turn and he knows how it shall lie there; it lets go in its own time. */
  private send(h: number, wish: number): void {
    const { mind, plan, quick } = this,
      sets = wish > mind[2]!,
      waits = sets ? plan[WAITS]! > 0 || (!mind[2] && !plan[COSTS]) : wish < mind[2]! && plan[LEAVES]! > 0;
    if (waits) plan[sets ? WAITS : LEAVES]! -= h;
    const off = waits ? 0 : wish - mind[2]!,
      pace = (off > 0 ? Math.min(quick / REACHES_IN, CARRIED / this.carries(mind[2]!)) : -quick / LETS_GO_IN) * (off ? 1 : 0),
      goes = Math.abs(off) > Math.abs(pace * h);
    mind[2] = goes ? mind[2]! + pace * h : waits ? mind[2]! : wish;
    follow(mind, 0, mind[2], SOFTLY, h, goes ? pace : 0);
  }

  /** How far the tip would be carried, in lengths of the limb, if the front went from here all the way at once: by every joint that it is just passing, as far as that is still from how he imagines it. */
  private carries(front: number): number {
    const { limb, chain, far } = this,
      { pieces } = limb.model,
      long = far[pieces]!;
    let sum = 0;
    for (let j = 0; j < pieces; j++) {
      const x = (front * (1 + WAVE) - far[j]! / long) / WAVE;
      if (x <= 0 || x >= 1) continue;
      const k = j * MODES,
        bends = Math.hypot(chain.bend[k]! - limb.bend[k]!, chain.bend[k + 1]! - limb.bend[k + 1]!) * limb.span[j]!;
      sum += ((6 * x * (1 - x) * (1 + WAVE)) / WAVE) * bends * (1 - far[j]! / long);
    }
    return sum;
  }

  /** Where along the line of a thing this limb meets it now: as far from the place nearest to its root as was settled last. */
  private before(around: Line): number {
    return Math.min(around.long, Math.max(0, around.nearest(pointOf(this.limb.points, 0)) + this.plan[OFF]!));
  }

  /** The axis that the limb winds about, by the right hand: along a line one way or the other; around a ball its own. */
  private axis(way: Vec | undefined): Vec {
    const [x, y, z] = pointOf(this.plan.subarray(AXIS), 0);
    return way ? [x * way[0], x * way[1], x * way[2]] : [x, y, z];
  }

  /** Feels how the limb lies at the thing now, wherever round it that is. Tells whether it lies around it the other way than it shall: so it does when it came to touch it on the other side. */
  private feel(around: Line): boolean {
    const { points, model, thick } = this.limb,
      { lies } = this,
      root = pointOf(points, 0),
      off = Math.hypot(...plus(root, around.at(around.nearest(root)).place, -1));
    let round = 0,
      touches = 0,
      passes = 0,
      from: Vec | undefined;
    for (let q = 0; q <= model.pieces; q++) {
      const at = pointOf(points, q),
        near = around.nearest(at),
        { place, radius } = around.at(near),
        to = plus(at, place, -1),
        own = model.radius[q]! * thick[Math.min(q, model.pieces - 1)]!,
        isNear = Math.hypot(...to) - radius - own < TOUCHES_WITHIN + LIES * own,
        goes = from ? Math.atan2(dot(cross(from, to), this.axis(around.way(near))), dot(from, to)) : 0;
      round += goes;
      if (isNear) [touches, passes] = [round, Math.acos(Math.min(1, (radius + own) / off))];
      lies[q] = isNear && goes >= 0 ? 1 : 0;
      from = to;
    }
    return touches < -Math.max(OTHER_SIDE, passes / 2);
  }

  /** It goes round the thing the other way from now on, and its muscles go over to that little by little. */
  private turnRound(goal: Goal, head: Float64Array, body: Body, turn: Float64Array): void {
    const { chain, plan, more, left } = this,
      { pieces } = this.limb.model,
      imagined = (j: number, m: number): number => (m === DRAWN ? Math.log(chain.stretch[j]!) : chain.bend[j * MODES + m]!),
      each = (does: (k: number, now: number) => void): void => {
        for (let k = 0; k < pieces * WAYS; k++) does(k, imagined(Math.floor(k / WAYS), k % WAYS));
      };
    each((k, now) => (left[k]! += now + more[k]!));
    for (let c = 0; c < 3; c++) plan[AXIS + c] = -plan[AXIS + c]!;
    plan[LAID] = 0;
    more.fill(0);
    this.imagineAnew(goal, head, body, turn);
    each((k, now) => (left[k]! -= now));
  }

  /**
   * Rolls the limb on around the thing like tape: it goes on only as far as it lies there, and opens again where it has lost the
   * thing. A limb that bent by the clock would close its loop beside the thing.
   */
  private rollOn(h: number): void {
    const { plan, far, quick, lies } = this,
      { pieces, length } = this.limb.model,
      begins = plan[MEETS]!,
      front = begins + plan[LAID]!,
      reaches = Math.min(plan[ENDS]!, far[pieces]!) - begins;
    // the last point up to the front that lies there
    let last = -Infinity;
    for (let q = 1; q <= pieces && far[q - 1]! <= front; q++) if (far[q]! >= begins - length[q - 1]! && lies[q]) last = far[q]!;
    const piece =
        length[
          Math.min(
            pieces,
            Math.max(
              1,
              far.findIndex((x) => x >= front),
            ),
          ) - 1
        ]!,
      goes = last >= front - AHEAD * piece ? 1 : -OPENS;
    plan[LAID] = Math.max(0, Math.min(Math.max(0, reaches), plan[LAID]! + (goes * h * quick * far[pieces]!) / REACHES_IN));
  }

  /**
   * Settles how some limbs share one goal, before any of them begins. He looks first, and which way round is settled only then:
   * his head has turned meanwhile. They set out one after the other, the nearest first; who comes later finds his place between
   * those who are there. Where they meet a long thing goes with what is left of the way, until the first one lies on it.
   */
  static arrange(reaches: readonly Reach[], goal: Goal, head: Float64Array, body: Body, turn: Float64Array): void {
    const { around, at } = goal,
      there = reaches.filter((one) => !one.isFree && one.isOn(goal)),
      waits = there.every(({ plan }) => !plan[LAID]);
    if (around?.long && waits) {
      const holds = besideEachOther(
        there.map((one) => ({ ...one.asHand, ...one.comes })),
        around,
        [],
      );
      there.forEach((one, k) => one.settle(around, holds[k]!));
    }
    const begins = reaches.filter((one) => one.isFree);
    if (!begins.length || begins.some(({ plan }) => plan[LOOKED]! < LOOKS_BEFORE)) return;
    const hands = begins.map((one) => one.asHand);
    if (!around)
      inRing(hands, at!, there.length).forEach((beside, k) =>
        begins[k]!.begin(goal, { axis: beside, slot: 0, slant: 0, mostRound: 0 }, head, body, turn),
      );
    else {
      const coming = around.long ? hands.map((hand) => ({ ...hand, ...comesTo(hand, around) })) : undefined,
        holds = coming
          ? besideEachOther(
              coming,
              around,
              there.map(({ plan, asHand: { radius } }) => ({ slot: plan[SLOT]!, radius })),
            )
          : likeFingers(hands, around.at(0).place, around.at(0).radius, there.length);
      begins.forEach((one, k) => {
        one.begin(goal, holds[k]!, head, body, turn);
        one.plan[LEANS] = coming?.[k]!.leans ?? 0;
      });
    }
    const away = ({ root }: Hand): number => {
      const [x, y, z] = around ? around.at(around.nearest(root)).place : at!;
      return Math.hypot(root[0] - x, root[1] - y, root[2] - z);
    };
    begins
      .map((one, k) => ({ one, far: away(hands[k]!) }))
      .sort((a, b) => a.far - b.far)
      .forEach(({ one }, k) => {
        one.plan[WAITS] = k * AFTER;
        one.plan[LEAVES] = one.stays * LEAVES_WITHIN;
      });
  }

  /** The limb as those see it who settle how some share a goal. */
  private get asHand(): Hand {
    const { points, model } = this.limb,
      root = pointOf(points, 0),
      half = model.pieces >> 1,
      radius = Math.max(...model.radius.subarray(half >> 1));
    return { root, heads: unit(plus(pointOf(points, half), root, -1)), radius, own: this.own };
  }
  /** How it comes to the long thing for which it has set out. */
  private get comes(): Coming {
    return { sense: this.plan[AXIS]!, leans: this.plan[LEANS]! };
  }
  /** Where it shall meet a long thing, and how it goes on along it. */
  private settle(around: Line, { slot, slant }: Hold): void {
    const { plan, limb } = this;
    plan[SLOT] = slot;
    plan[SLANT] = slant;
    plan[OFF] = slot - around.nearest(pointOf(limb.points, 0));
  }

  /** He begins: with what is settled for this limb, and with a first image of it. */
  private begin(goal: Goal, hold: Hold, head: Float64Array, body: Body, turn: Float64Array): void {
    const { limb, plan } = this,
      { axis, mostRound } = hold;
    plan.fill(0);
    plan[KIND] = kindOf(goal);
    plan[WHICH] = goal.which ?? 0;
    plan.set(axis, AXIS);
    plan[MOST_ROUND] = mostRound;
    if (goal.around) {
      this.byItself.fill(0);
      this.settle(goal.around, hold);
    } else this.byItself.set(limb.shall);
    this.imagineAnew(goal, head, body, turn);
  }

  /**
   * An image of the limb that owes nothing to the last one. One that winds is laid along its way from the root outward, so that
   * it does not fold. One that touches is imagined both from how it lies now and laid straight toward the place, and what bends
   * less counts.
   */
  private imagineAnew(goal: Goal, head: Float64Array, body: Body, turn: Float64Array): void {
    const { u, limb, chain, plan } = this;
    plan[COSTS] = 0;
    u.set(limb.u);
    chain.lay(u, head);
    const { model, neck } = limb,
      { pieces } = model,
      root = pointOf(chain.points, 0),
      rootTurn = Float64Array.from(model.rootTurn);
    if (neck) multiply(head, model.rootTurn, rootTurn);
    const straight = goal.around ? undefined : plus(plus(goal.at!, pointOf(plan.subarray(AXIS), 0)), root, -1),
      size = straight && (Math.hypot(...straight) || 1),
      laid = splinesFor(
        model,
        bendToward(
          model,
          (j) => {
            const q = Math.min(j + 2, pieces);
            return Float64Array.from(goal.around ? this.windsAt(q, goal.around).to : plus(root, straight!, this.far[q]! / size!));
          },
          TURNS,
          chain.points,
          rootTurn,
        ),
      );
    const asItLies = goal.around ? Infinity : this.imagine(goal, head, body, turn, FIRST_ROUNDS),
      found = u.slice();
    u.set(laid);
    plan[COSTS] = 0;
    if (this.imagine(goal, head, body, turn, FIRST_ROUNDS) > asItLies) {
      u.set(found);
      plan[COSTS] = 0;
    }
  }

  /** Out in the open the imagined limb goes over from where it was to what costs least now: so a limb with much of its length to spare does not snap from one pose to another that is as good. */
  private goOver(h: number, goal: Goal, head: Float64Array, body: Body, turn: Float64Array): void {
    const { chain, u, plan, wasSo } = this,
      { points, bend, stretch } = chain;
    chain.lay(u, head);
    const from = points.slice();
    stretch.forEach((long, j) => {
      wasSo.set([bend[j * MODES]!, bend[j * MODES + 1]!, Math.log(long)], j * WAYS);
    });
    this.imagine(goal, head, body, turn, ROUNDS, (HELD_BACK * plan[PACE]!) / h);
    let farthest = 0;
    for (let p = 0; p < points.length; p += 3)
      farthest = Math.max(farthest, Math.hypot(points[p]! - from[p]!, points[p + 1]! - from[p + 1]!, points[p + 2]! - from[p + 2]!));
    plan[PACE]! += Math.min(1, h / PACE_FELT_IN) * (farthest / h - plan[PACE]!);
  }

  /** What draws the imagined limb, and how much. */
  private pulls(goal: Goal): readonly Pull[] {
    const { pieces } = this.limb.model;
    if (!goal.around) return [this.touches(goal)];
    return Array.from({ length: pieces }, (_, k) => this.windsAt(k + 1, goal.around!)).filter(({ counts }) => counts > 0);
  }

  /** On the straight way to the thing, past it on its side, and round it. */
  private windsAt(q: number, around: Line): Pull {
    const { plan } = this,
      { points } = this.chain,
      { radius: own, pieces } = this.limb.model,
      slot = plan[SLOT]!,
      { place: C, radius: thick } = around.at(slot),
      way = around.way(slot),
      n = this.axis(way),
      R = thick + own[q]!,
      root = pointOf(points, 0),
      from = plus(root, C, -1),
      height = dot(from, n),
      e = plus(from, n, -height),
      D = Math.hypot(...e);
    // his root lies on the thing: there is no way to it, and the limb stays as it is
    if (D <= R * 1.02) return { q, next: 0, to: pointOf(points, q), counts: 0 };
    const a: Vec = [e[0] / D, e[1] / D, e[2] / D],
      b = cross(n, a),
      slant = plan[SLANT]!,
      // unrolled, the limb goes straight on: so much of it for one rad round
      perRad = R * Math.hypot(1, slant),
      direct = Math.hypot(Math.sqrt(D * D - R * R), height),
      long = Math.max(1, Math.min(WINDS_LONGER, (direct + perRad * Math.min(plan[MOST_ROUND]!, ROUND_AT_LEAST)) / this.far[pieces]!)),
      s = this.far[q]! * long,
      round = (s - direct) / perRad,
      angle = Math.acos(R / D) + Math.max(0, round),
      along = slant * R * Math.max(0, round);
    plan[MEETS] = direct / long;
    plan[ENDS] = (direct + perRad * plan[MOST_ROUND]!) / long;
    // round a ball the rings get narrower; a line may bend, and be thicker or thinner there
    const on = way ? around.at(slot + along) : undefined,
      ring = on ? on.radius + own[q]! : Math.sqrt(Math.max(0, R * R - along * along)),
      center = on ? on.place : plus(C, n, Math.max(-R, Math.min(R, along))),
      there = plus(plus(center, a, ring * Math.cos(angle)), b, ring * Math.sin(angle));
    if (round > plan[MOST_ROUND]!) return { q, next: 0, to: there, counts: 0 };
    return round > 0
      ? { q, next: 0, to: there, counts: 1 / pieces }
      : { q, next: 0, to: plus(root, plus(there, root, -1), s / direct), counts: ON_THE_WAY / pieces };
  }

  /** The limb touches the place as far along as it takes to get there. */
  private touches({ at, tip = false }: Goal): Pull {
    const { far, plan } = this,
      { points, axes } = this.chain,
      long = far.at(-1)!,
      root = pointOf(points, 0),
      way = plus(plus(at!, pointOf(plan.subarray(AXIS), 0)), root, -1),
      off = Math.hypot(...way) || 1e-9,
      ahead = (way[0] * axes[2]! + way[1] * axes[5]! + way[2] * axes[8]!) / off,
      s = tip ? long : Math.min(long, off * (EASY + ROUND * (1 - ahead))),
      // it lies between two points
      after = far.findIndex((x) => x >= s),
      q = after < 0 ? far.length - 2 : Math.max(0, after - 1);
    plan[ENDS] = s < long ? s + FADES * long : Infinity;
    // the farther it lies beyond his reach, the less he strains
    const strains = 1 - smooth((off / long / FARTHEST - 1) / GIVES_UP),
      goes = Math.min(off, (POINTS + strains * (FARTHEST - POINTS)) * long);
    return { q, next: (s - far[q]!) / (far[q + 1]! - far[q]!), to: plus(root, way, goes / off), counts: 1 };
  }

  /** What the limb costs as it is imagined now: missing its places, lying in his body, being bent and drawn otherwise than by itself, and so many times that otherwise than it was. */
  private cost(pulls: readonly Pull[], { solid, neck }: Body, turn: Float64Array, heldBack: number): number {
    const { model, points, turns, span, bend, stretch } = this.chain,
      { pieces, most, radius } = model,
      { byItself, wasSo } = this;
    let total = 0;
    for (const { q, next, to, counts } of pulls)
      for (let c = 0; c < 3; c++) {
        const at = points[q * 3 + c]!;
        total += (counts * DEAR * ((next ? at + next * (points[q * 3 + 3 + c]! - at) : at) - to[c]!) ** 2) / 2;
      }
    for (let q = 1; q <= pieces; q++) {
      const room = this.room(q, solid, neck, turn, radius);
      if (room < 0) total += (DEAR * room * room) / 2;
    }
    for (let j = 0; j < pieces; j++) {
      const drawn = Math.log(stretch[j]!),
        beside = (m: number, now: number): number => (now - byItself[j * WAYS + m]!) ** 2 + heldBack * (now - wasSo[j * WAYS + m]!) ** 2;
      total +=
        (stiffAt(j, turns, span, most) * (beside(0, bend[j * MODES]!) + beside(1, bend[j * MODES + 1]!)) +
          dearAt(drawn) * beside(DRAWN, drawn)) /
        2;
    }
    return total;
  }

  /** How much room there is between point q and his own skin, below 0 when it lies too near; the way out into OUT. Where the limb has not grown out yet there is always enough. */
  private room(q: number, solid: Field, neck: NeckModel, turn: Float64Array, radius: ArrayLike<number>): number {
    const { points } = this.chain;
    if (q < this.out) return 1;
    return distanceBent(neck, solid, turn, points[q * 3]!, points[q * 3 + 1]!, points[q * 3 + 2]!, OUT, NONE) - radius[q]! - KEEPS_OFF;
  }

  /** Searches for the limb that costs least (Gauss and Newton), a few rounds: only what gets better counts. Tells what it costs. `heldBack`: so much dearer than to be otherwise than by itself it is to be otherwise than it was. */
  private imagine(goal: Goal, head: Float64Array, body: Body, turn: Float64Array, rounds: number, heldBack?: number): number {
    const { chain, u, plan, byItself, wasSo } = this,
      { model, points, turns, span, bend, stretch } = chain,
      { pieces, knot, weight, most, radius } = model,
      { goes, curved, slope } = this.hand,
      rows = u.length,
      wide = (pieces + 1) * 3;
    chain.lay(u, head);
    const pulls = this.pulls(goal);
    const held = heldBack ?? 0;
    let cost = this.cost(pulls, body, turn, held);
    // it rests, and nothing has moved
    if (heldBack === undefined && plan[COSTS] && Math.abs(cost - plan[COSTS]!) < RESTS * cost) return cost;
    for (let k = 0; k < rounds; k++) {
      chain.ways(goes);
      curved.fill(0);
      slope.fill(0);
      /** Point q, with a share of the next one, shall go by `off` along `along` (all three ways when left out). */
      const pull = (q: number, next: number, counts: number, off: ArrayLike<number>, along?: Float64Array): void => {
        for (let row = 0; row < rows; row++) {
          const g = row * wide + q * 3;
          for (let c = 0; c < 3; c++) WAY[row * 3 + c] = next ? goes[g + c]! + next * (goes[g + 3 + c]! - goes[g + c]!) : goes[g + c]!;
        }
        for (let row = 0; row < rows; row++) {
          const x = WAY[row * 3]!,
            y = WAY[row * 3 + 1]!,
            z = WAY[row * 3 + 2]!,
            on = along ? x * along[0]! + y * along[1]! + z * along[2]! : 0;
          slope[row]! += counts * (along ? on * off[0]! : x * off[0]! + y * off[1]! + z * off[2]!);
          for (let other = 0; other <= row; other++) {
            const a = WAY[other * 3]!,
              b = WAY[other * 3 + 1]!,
              c = WAY[other * 3 + 2]!;
            curved[row * rows + other]! += counts * (along ? on * (a * along[0]! + b * along[1]! + c * along[2]!) : x * a + y * b + z * c);
          }
        }
      };
      for (const { q, next, to, counts } of pulls) {
        const at = next ? plus(pointOf(points, q), plus(pointOf(points, q + 1), pointOf(points, q), -1), next) : pointOf(points, q);
        pull(q, next, counts * DEAR, plus(at, to, -1));
      }
      for (let q = 1; q <= pieces; q++) {
        const room = this.room(q, body.solid, body.neck, turn, radius);
        if (room < 0) pull(q, 0, DEAR, [room], OUT);
      }
      for (let j = 0; j < pieces; j++) {
        const counts = stiffAt(j, turns, span, most),
          drawn = Math.log(stretch[j]!);
        for (let a = 0; a < NEAR; a++)
          for (let m = 0; m < WAYS; m++) {
            const row = (knot[j]! + a) * WAYS + m,
              w = (m === DRAWN ? dearAt(drawn) : counts) * weight[j * NEAR + a]!;
            const now = m === DRAWN ? drawn : bend[j * MODES + m]!,
              k = j * WAYS + m;
            slope[row]! += w * (now - byItself[k]! + held * (now - wasSo[k]!));
            for (let b = 0; b <= a; b++) curved[row * rows + (knot[j]! + b) * WAYS + m]! += w * (1 + held) * weight[j * NEAR + b]!;
          }
      }
      for (let row = 0; row < rows; row++) curved[row * rows + row]! += 1e-9;
      factorBanded(curved, rows, rows);
      solveFactored(curved, slope, rows, rows);
      const farthest = slope.reduce((a, x, row) => Math.max(a, Math.abs(x) / (row % WAYS === DRAWN ? MOST_LONGER : MOST_CHANGE)), 0),
        was = u.slice();
      let now = Infinity;
      for (let share = Math.min(1, 1 / farthest), tries = 0; tries < 8 && !(now < cost); tries++, share /= 2) {
        for (let row = 0; row < rows; row++) u[row] = was[row]! - share * slope[row]!;
        chain.lay(u, head);
        now = this.cost(pulls, body, turn, held);
      }
      const gains = cost - now;
      if (!(gains > 0)) u.set(was);
      if (!(gains > RESTS * cost)) {
        plan[COSTS] = Math.max(Math.min(cost, now), Number.MIN_VALUE);
        chain.lay(u, head);
        return plan[COSTS]!;
      }
      cost = now;
    }
    return cost;
  }
}

const kindOf = (goal: Goal): number => (goal.around ? WINDS : TOUCHES);
const pointOf = (points: ArrayLike<number>, q: number): Vec => [points[q * 3]!, points[q * 3 + 1]!, points[q * 3 + 2]!];
/** He bends no limb farther than by this share of the tightest bend that its flesh allows: beyond it folds like a hose. */
const FOLDS = 0.6;
/** How dear it is to bend a joint: dearer and dearer near its end. */
function stiffAt(j: number, turns: Float64Array, span: Float64Array, most: Float64Array): number {
  const t = Math.min(0.95, Math.hypot(turns[j * 3]!, turns[j * 3 + 1]!) / most[j]! / FOLDS);
  return (span[j]! / most[j]!) ** 2 / (1 - t * t) ** 2;
}
/** How dear it is to draw a piece long or in, by the logarithm of its stretch: as a joint, dearer and dearer near its end. */
function dearAt(drawn: number): number {
  const t = Math.min(0.95, Math.abs(drawn) / MOST_DRAWN);
  return 1 / MOST_DRAWN ** 2 / (1 - t * t) ** 2;
}
const OUT = new Float64Array(3),
  NONE = new Float64Array(3),
  WAY = new Float64Array(3 * 64);
