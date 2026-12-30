/**
 * Owns: the shape that the muscles on one side of his fin are told to make: a sine wave that runs from the neck to the tail.
 *   Everything an animator would set stands in `Ripple`.
 *   The wave is kept by a chain of oscillators along that side, each a phase that turns at its own rate and is held to its
 *   neighbors by the lag of the wave (the known model of ribbon fins: Ruiz-Torres and others 2013). To brake or back up the
 *   rate turns round: the same ripples stop and run home, beginning at the end that now gives birth to them, the other end
 *   following half a beat later (measured on films of living cuttlefish, LIVING.md rule 9).
 * Does not own: how the two sides lead one fin (hem.ts), what is wished (pilot.ts), the muscles, the flesh and the water, which
 *   let the fin follow this shape only as closely as real flesh would (fin.ts).
 */
import { Chance } from './chance.ts';
import type { Remembers } from './memory.ts';
import { smooth } from './vec.ts';

const DEG = Math.PI / 180,
  PLACES = 24;

export interface Ripple {
  /** Waves at a time on each side, from the neck to the tail. */
  readonly waves: number;
  /** How far the fin swings up and down about its middle, rad: the ray as a whole, and its rim. */
  readonly swing: number;
  readonly rim: number;
  /** The rim follows the ray by so much of a beat. */
  readonly trails: number;
  /** How high the fin is carried between its ups and downs, rad: 0 is straight out from the flank. Huang's hangs lower by 20 degrees on the left side and by 12 on the right one, in the mean over all his waves. */
  readonly carried: number;
  /** How far every piece of the fin reaches out, long and thin, on its way down, where it pushes the water, and draws itself in, short and thick, on its way up: the logarithm of how many times its relaxed width. */
  readonly reaches: number;
  /** The root of the fin rises and falls along the flanks: how far the fin evens that out, so that its edge swings about one calm line, 0 to 1. */
  readonly levelled: number;
  /** Share of the way from neck to tail over which a ripple grows from half to its full height behind the neck. */
  readonly bornWithin: number;
  /** How high it stands at the tail, against its full height: 0 holds the tail still. In living cuttlefish it does not sink there, whichever way the ripples run: the tail is among the largest movements of the fin (measured on films, LIVING.md rule 6). */
  readonly atTail: number;
  /** No nerve is a clock: how much one beat differs from the next in length, and one crest from the next in height, as shares. */
  readonly beatsDiffer: number;
  readonly crestsDiffer: number;
}
/**
 * Chosen by eye and in blind comparison with living cuttlefish: long, deep waves, the whole sheet swinging and not only its
 * hem. The steepness of the edge is that of a living one, and it needs about the quarter of extra length that a living one has.
 * The rim goes up and down by some 80 m on 1,640 m of body, as far as in the highest wave that Huang carved.
 */
export const RIPPLE: Ripple = {
  waves: 2.4,
  swing: 66 * DEG,
  rim: 74 * DEG,
  trails: 0.1,
  carried: -12 * DEG,
  reaches: 0.14,
  levelled: 1,
  bornWithin: 0.2,
  atTail: 1,
  beatsDiffer: 0.05,
  crestsDiffer: 0.07,
};
/** The nerve of a side reaches so far beyond the tail, as a share of the way from the neck to it: there both sides have a say (hem.ts). */
export const BEYOND = 0.08;
/** From so far before the tail on, the same share, a ripple comes to the height that it has there. */
const TAIL = 0.3;
/** So long a slower or faster, a higher or lower spell lasts, beats. */
const HURRY_LASTS = 2,
  SWELL_LASTS = 2.5;

/** How firmly the places of the chain are held to each other's lag, per beat; how long the end of birth takes to follow a new wish, and how much longer the other end, beats. */
const HOLDS = 15,
  FOLLOWS = 0.2,
  FOLLOWS_LATER = 0.5;
/** At a small wish the fin beats slower and a little weaker: these shares of its beat and of its swing are left at the smallest. So he sets his pace by the beat, and the wave keeps its shape. */
const SLOWEST = 0.35,
  WEAKEST = 0.7;
/** How fast it beats at a drive between 0 and 1, and how high it stands, against full drive. */
const beatAt = (hard: number): number => SLOWEST + (1 - SLOWEST) * hard,
  heightAt = (hard: number): number => WEAKEST + (1 - WEAKEST) * hard;
/**
 * No fin stands still while he swims or hangs. A side that has nothing to push ripples on the way it ran, no lower than this share
 * of its full height; and only a drive the other way that is harder than this turns its ripple round.
 */
const LOWEST = 0.5,
  TURNS_ROUND = 0.1;
/** Everywhere a crest comes to the height that it shall have within so many beats, and does not wait until a new one has run there from where it is born. */
const GROWS_IN = 1;
/** Of the way that the wave would run out along a ray that points back, as over the tail, so much is told to it: a ray bends in one arc and curls in one more, and that is no whole wave. */
const RUNS_OUT = 0.45;
/** To find a wave in the shape in which he stands he looks at so much of one to both sides. */
const SEES_WAVES = 0.4;
/** Fins that beat about equally fast fall into step with each other: by this share of a beat in a beat when they are a quarter apart. */
const JOINS = 0.35;

export class Nerve implements Remembers {
  /** May be changed at any time: the wave on the fin then gathers or stretches as fast as the chain follows. */
  ripple: Ripple;
  readonly phase: Float64Array;
  readonly rate = new Float64Array(PLACES);
  readonly strength = new Float64Array(PLACES);
  private readonly hurry: Chance;
  private readonly vigor: Chance;
  /** Beats since he was put together; and which way the ripple runs: 1 to the tail, as it begins, -1 to the head. */
  private readonly clock = { beats: 0, way: 1 };

  constructor(ripple: Ripple = RIPPLE, seed = 1) {
    this.ripple = ripple;
    this.phase = Float64Array.from({ length: PLACES }, (_, i) => i * lagOf(ripple));
    this.hurry = new Chance(seed, 'fins hurry', HURRY_LASTS);
    this.vigor = new Chance(seed, 'fins swell', SWELL_LASTS);
  }

  /**
   * The shape in which he was stood up is a moment of a movement: the wave goes on from where it is in it, and as high as it
   * is there. `along`: places on his side, 0 at the neck to 1 at the tail and somewhat beyond, in this order; `over`: how far the
   * rim stands over its middle there, rad, and how much that says.
   */
  goOnFrom({ along, over, says }: Stands): void {
    const { phase, strength, ripple } = this,
      lag = lagOf(ripple),
      last = along.length - 1,
      runs = Array.from(along, (_, q) => (says[q]! * (along[Math.min(q + 1, last)]! - along[Math.max(q - 1, 0)]!)) / 2);
    for (let i = 0; i < PLACES; i++) {
      const at = (i / (PLACES - 1)) * (1 + BEYOND),
        // he looks about so far to both sides of a place for a wave like his own
        counts = runs.map((run, q) => run * Math.exp(-0.5 * (((along[q]! - at) * ripple.waves) / SEES_WAVES) ** 2)),
        all = counts.reduce((a, b) => a + b, 0),
        middle = counts.reduce((sum, w, q) => sum + w * over[q]!, 0) / all;
      let [x, y] = [0, 0];
      counts.forEach((w, q) => {
        const turn = 2 * Math.PI * ripple.waves * along[q]!;
        x += w * (over[q]! - middle) * Math.cos(turn);
        y -= w * (over[q]! - middle) * Math.sin(turn);
      });
      const own = i * lag + Math.atan2(y, x) - Math.PI / 2,
        // nowhere a whole wave more or less than beside it
        beside = i ? phase[i - 1]! + lag : own;
      phase[i] = own + 2 * Math.PI * Math.round((beside - own) / (2 * Math.PI));
      strength[i] = Math.min(1, (2 * Math.hypot(x, y)) / all / (ripple.rim * this.grownAt(at) || 1));
    }
  }

  /** Which way the ripple of this side runs when it is driven so, -1..1: back .. ahead. */
  wayFor(drive: number): number {
    return Math.abs(drive) > TURNS_ROUND ? Math.sign(drive) : this.clock.way;
  }

  /** `beats`: how much of a beat passes in this step at full drive. `drive` -1..1: back .. ahead. `quick`: how hard the side of him is driven that sets the beat for both (hem.ts), 0 to 1. `joins`: see `towards`. */
  step(beats: number, drive: number, quick = Math.abs(drive), joins = 0): void {
    const { phase, rate, strength, ripple, clock } = this;
    clock.beats += beats;
    clock.way = this.wayFor(drive);
    const lag = lagOf(ripple),
      last = PLACES - 1,
      hard = Math.abs(drive),
      wished = clock.way * beatAt(quick) * (1 + ripple.beatsDiffer * this.hurry.at(clock.beats)),
      // what it has less to do than the other side it ripples lower: height and beat together push as this drive alone would
      pushes = (smooth(hard / TURNS_ROUND) * heightAt(hard) * beatAt(hard)) / beatAt(quick),
      born = Math.max(LOWEST, pushes) * Math.max(0.2, 1 + ripple.crestsDiffer * this.vigor.at(clock.beats)),
      ahead = wished >= 0,
      before = strength.slice();
    for (let i = 0; i < PLACES; i++) {
      // a change begins at the end of birth and runs along the fin in half a beat
      rate[i]! += (wished - rate[i]!) * (1 - Math.exp(-beats / (FOLLOWS + (FOLLOWS_LATER * (ahead ? i : last - i)) / last)));
      // the strength of a crest travels with it; at the end of birth it is made anew
      const birth = i === (ahead ? 0 : last),
        from = birth ? born : before[ahead ? i - 1 : i + 1]!,
        pace = (2 * Math.PI * Math.abs(rate[i]!)) / lag;
      strength[i]! += (from - strength[i]!) * (1 - Math.exp(-beats * Math.max(pace, birth ? 4 : 0.5)));
      strength[i]! += (born - strength[i]!) * (1 - Math.exp(-beats / GROWS_IN));
    }
    // every place turns at its own rate and is held to its neighbors: solved for all together, so that it holds for any step
    const k = HOLDS * beats,
      over = new Float64Array(PLACES);
    for (let i = 0; i < PLACES; i++) {
      const own = phase[i]! - i * lag - 2 * Math.PI * (rate[i]! + joins) * beats,
        neighbors = (i > 0 ? 1 : 0) + (i < last ? 1 : 0),
        pivot = 1 + k * neighbors - (i > 0 ? k * over[i - 1]! : 0);
      over[i] = k / pivot;
      phase[i] = (own + (i > 0 ? k * phase[i - 1]! : 0)) / pivot;
    }
    for (let i = last - 1; i >= 0; i--) phase[i]! += over[i]! * phase[i + 1]!;
    for (let i = 0; i < PLACES; i++) phase[i]! += i * lag;
  }

  get memory(): Remembers['memory'] {
    return [this.phase, this.rate, this.strength, this.clock];
  }

  /** How much faster this fin should beat to fall into step with the other one, which it does as far as both beat alike. */
  towards(other: Nerve): number {
    let apart = 0,
      unlike = 0;
    for (let i = 0; i < PLACES; i++) {
      apart += (this.phase[i]! - other.phase[i]!) / PLACES;
      unlike = Math.max(unlike, Math.abs(this.rate[i]! - other.rate[i]!));
    }
    return JOINS * smooth(1 - unlike / 0.4) * Math.sin(apart);
  }

  /**
   * The shape wished at a place on his side, 0 at the neck to 1 at the tail and somewhat beyond: how the ray stands over its middle,
   * and how much its rim curls up from there, rad. `behind`: how far its rim lies farther back along him than its root, as a
   * share of the same way.
   */
  shapeAt(along: number, behind = 0): readonly [number, number] {
    const { swing, rim, trails, carried, waves } = this.ripple,
      { now, high, rate } = this.waveAt(along),
      up = high * swing * Math.sin(now),
      // the rim trails behind the ray, whichever way the ripples run; and where the ray points back the wave has to run out along it
      later = trails + RUNS_OUT * waves * behind;
    return [carried + up, high * rim * Math.sin(now - 2 * Math.PI * later * Math.tanh(rate / 0.15)) - up];
  }

  /** How far the fin reaches out at such a place: the logarithm of how many times its relaxed width. */
  reachAt(along: number): number {
    const { now, high, rate } = this.waveAt(along);
    // where the ray goes down the fastest, whichever way the ripples run; a fin that stands still is as wide as relaxed
    return this.ripple.reaches * high * Math.cos(now) * Math.tanh(rate / 0.15);
  }

  /** Where in its swing the fin is at a place, how high the wave is there, and how fast it turns. */
  private waveAt(along: number): { readonly now: number; readonly high: number; readonly rate: number } {
    const at = Math.min((along / (1 + BEYOND)) * (PLACES - 1), PLACES - 1.001),
      i = Math.floor(at),
      f = at - i,
      between = (list: Float64Array): number => list[i]! * (1 - f) + list[i + 1]! * f;
    return { now: -between(this.phase), high: between(this.strength) * this.grownAt(along), rate: between(this.rate) };
  }
  /** What share of its full height a wave has at a place: it grows behind the neck. */
  private grownAt(along: number): number {
    const { bornWithin, atTail } = this.ripple;
    return smooth(0.5 + along / bornWithin / 2) * (1 + (atTail - 1) * smooth((along - 1 + TAIL) / TAIL));
  }
}

/** How a fin stands at places along it: how far the rim is over its middle, rad, and how much that says. */
export interface Stands {
  readonly along: ArrayLike<number>;
  readonly over: ArrayLike<number>;
  readonly says: ArrayLike<number>;
}

/** Phase between two neighbors of the chain, rad. */
const lagOf = ({ waves }: Ripple): number => (2 * Math.PI * waves * (1 + BEYOND)) / (PLACES - 1);
