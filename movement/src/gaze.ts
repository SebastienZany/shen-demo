/**
 * Owns: where he looks, and how his eyes and the muscles of his neck are told to stand for that. One rule, for the head and
 *   for each eye alike: it shall point to where he will be in a moment, or to the place he is told to look at, as far as what
 *   carries it lets it; and as it stands it is held steady in the world and level, while what carries it moves. The eyes are
 *   there first; the head comes after, and as it comes the eyes turn back; the trunk swings, turns and tilts under both. So
 *   he looks into a turn before his body turns and up before he rises, and stays level when he leans.
 *   His eyes look to the sides. At a place each of them looks by itself: the one that has it beside itself straight, both
 *   together ahead when it lies ahead. When nothing calls him he looks about a little and holds every look for a while: hanging
 *   with his head, swimming mostly with his eyes, for a head that is turned aside is a rudder.
 * Does not own: the muscles and the weight of the head (trunk.ts), where he goes, and that his body follows a look (pilot.ts),
 *   the skin of the eyes (eyes.ts).
 * After living ones: a surround that turns is followed by the eyes, then the head, then the body (Collewijn 1970); head and
 *   eyes turn back by up to almost 30 and at least 45 degrees when the body is rolled (Budelmann, statocysts of Sepia); in
 *   a turn arms and mantle bend by 12 degrees, at most 24 (Jastrebsky and others 2016); a jerk of the body takes 0.24 s at
 *   15 cm, that is about 2 scaled s (Helmer and others 2017); before the prey both eyes swing ahead (Feord and others
 *   2020). How often and how far he looks about is a choice.
 */
import { drawn, rowOf } from './chance.ts';
import { follow } from './follow.ts';
import type { Remembers } from './memory.ts';
import { multiply, turnBy, turnOf, type Pose } from './pose.ts';
import { NECK_ENDS } from './trunk.ts';
import { smooth } from './vec.ts';
import { WHIMS } from './whims.ts';

type Vec = readonly [number, number, number];

const DEG = Math.PI / 180;
/** The farthest that he turns his head, some way from where his neck ends (13, 18 and 14 degrees), and the eyes in their sockets: nodding, turning, tilting, rad. */
export const FARTHEST = [0.76 * NECK_ENDS[0], 0.75 * NECK_ENDS[1], 0.74 * NECK_ENDS[2]] as const,
  EYES_FARTHEST = [28 * DEG, 25 * DEG, 25 * DEG] as const;
/** How long the head and the eyes take from one look to the next, scaled s (follow.ts): nine tenths of the way in four times that. */
const HEAD_PASSES = 0.45,
  EYES_PASS = 0.15;
/** Up to this speed a look that wanders is followed without staying behind; what goes faster is a jump, rad a scaled s. */
const WANDERS = 25 * DEG;
/** Looking about: up and down, aside, tilted (spread, rad); how long he holds a look, scaled s, and how much that differs; how much of it is left when he is in full hurry. */
const ABOUT = [3 * DEG, 7 * DEG, 3 * DEG] as const,
  HOLDS = 6,
  DIFFERS = 0.6,
  LEFT_IN_HURRY = 0.5;
/** Of that his head goes along by so much when he swims; and from this share of his full pace on he swims. */
const HEAD_GOES = 0.3,
  SWIMS_FROM = 0.3;
/** What lies farther aside than this draws head and eyes less and less, and what lies right behind to neither side, rad. */
const BEHIND = 120 * DEG;
/** When something calls him, his eyes open by this share of all they can, so soon, scaled s (follow.ts). */
const AWAKE = 0.6,
  OPENS_IN = 0.3;
const AHEAD = [0, 0, 1] as const;

export interface Calls {
  /** Where he will point in a moment, rad in the world: his heading, more is to the left, and how far up he will go. */
  readonly course: number;
  readonly rise: number;
  /** How much of all he can he shall do now, swimming or turning, 0 to 1: who is in a hurry looks about less. */
  readonly hurry: number;
  /** The place he shall look at, lengths in the world; without one he looks where he goes. */
  readonly at?: Vec | undefined;
  /** How wide his eyes shall stand open, -1 shut to 1 wide; without it by himself. */
  readonly open?: number | undefined;
  /** How far he looks about when nothing calls him, against the common (whims.ts). */
  readonly about?: number | undefined;
}

export class Gaze implements Remembers {
  /** How the head shall stand against the trunk: a rotation vector in the axes of the trunk. */
  readonly neck = new Float64Array(3);
  /** How the left and the right eye stand in the head: two rotation vectors in its axes; then how wide both are open, -1 to 1, and how fast that changes. */
  readonly eyes = new Float64Array(8);
  private readonly head = new Held(HEAD_PASSES);
  private readonly balls: readonly Held[];
  /** Which look he holds, and until when, scaled s since he was put together. */
  private readonly mind = { time: 0, look: 0, until: 0 };
  private readonly neckAt: ArrayLike<number>;
  private readonly eyesLook: readonly ArrayLike<number>[];
  /** Rows of chance: how long he holds a look, how far up or down, aside and tilted it is. */
  private readonly rows: { readonly holds: number; readonly up: number; readonly aside: number; readonly tilted: number };

  /** `neckAt`: where the head turns, told in the axes of the trunk, lengths; `eyesLook`: the ways the left and the right eye look as carved, unit vectors. */
  constructor(neckAt: ArrayLike<number>, eyesLook: readonly ArrayLike<number>[], seed = 1) {
    this.neckAt = neckAt;
    this.eyesLook = eyesLook;
    this.balls = eyesLook.map(() => new Held(EYES_PASS));
    this.rows = {
      holds: rowOf(seed, 'looks last'),
      up: rowOf(seed, 'looks up'),
      aside: rowOf(seed, 'looks aside'),
      tilted: rowOf(seed, 'looks tilted'),
    };
  }

  get memory(): Remembers['memory'] {
    return [this.neck, this.eyes, ...this.head.memory, ...this.balls.flatMap(({ memory }) => memory), this.mind];
  }

  /** `pose`: how trunk and head stand now. */
  step(h: number, pose: Pose, calls: Calls): void {
    const { eyes, mind, rows } = this;
    mind.time += h;
    if (mind.time >= mind.until) {
      mind.look++;
      mind.until = mind.time + HOLDS * Math.exp(DIFFERS * drawn(rows.holds, mind.look));
    }
    const place = calls.at && this.wayTo(pose, calls.at),
      [way, tilt] = place ? [place, 0] : this.wayOn(calls),
      [ahead, tilts] = place ? [place, 0] : this.wayOn(calls, 1 - (1 - HEAD_GOES) * smooth(calls.hurry / SWIMS_FROM));
    this.neck.set(this.head.step(h, pose.turn, within(toward(pose.turn, AHEAD, ahead, tilts), FARTHEST)));
    multiply(pose.turn, pose.head, C);
    this.balls.forEach((ball, k) => {
      eyes.set(ball.step(h, C, within(toward(C, place ? this.eyesLook[k]! : AHEAD, way, tilt), EYES_FARTHEST)), k * 3);
    });
    follow(eyes, 6, Math.max(-1, Math.min(1, calls.open ?? (place ? AWAKE : 0))), OPENS_IN, h);
  }

  /** The way he will go, and a little beside it; and how he tilts his head. `goes`: so much of that this part of him takes. */
  private wayOn({ course, rise, hurry, about = WHIMS.looks }: Calls, goes = 1): readonly [Vec, number] {
    const { rows, mind } = this,
      share = goes * about * (1 - (1 - LEFT_IN_HURRY) * Math.min(1, hurry)),
      up = rise + share * ABOUT[0] * drawn(rows.up, mind.look),
      aside = course + share * ABOUT[1] * drawn(rows.aside, mind.look);
    return [
      [Math.cos(up) * Math.sin(aside), Math.sin(up), Math.cos(up) * Math.cos(aside)],
      share * ABOUT[2] * drawn(rows.tilted, mind.look),
    ];
  }

  /** The way from his neck to a place; none when he is right there. */
  private wayTo({ place, turn }: Pose, at: Vec): Vec | undefined {
    const { neckAt: n } = this,
      way = [0, 1, 2].map((c) => at[c]! - place[c]! - turn[c * 3]! * n[0]! - turn[c * 3 + 1]! * n[1]! - turn[c * 3 + 2]! * n[2]!),
      far = Math.hypot(...way);
    return far > 1e-6 && far < Infinity ? (way.map((x) => x / far) as unknown as Vec) : undefined;
  }
}

/** Something that is held steady in the world on something that moves: it goes from one stand to the next softly, and what carries it moves under it. */
class Held implements Remembers {
  /** Its heading, how far it points up, how it is tilted, rad in the world; behind each how fast that changes. */
  private readonly stands = new Float64Array(6);
  /** Where it was wished one step ago. Nothing yet: no number. */
  private readonly before = new Float64Array(3).fill(NaN);
  private readonly passes: number;

  constructor(passes: number) {
    this.passes = passes;
  }
  get memory(): Remembers['memory'] {
    return [this.stands, this.before];
  }

  /** `carrier`: how what carries it stands in the world; `wished`: how it shall stand on it. Tells how it stands on it now. */
  step(h: number, carrier: Float64Array, wished: Vec): Vec {
    const { stands, before } = this;
    turnBy(...wished, A);
    multiply(carrier, A, B);
    const straight = anglesOf(carrier);
    anglesOf(B).forEach((told, c) => {
      if (Number.isNaN(before[c]!)) {
        stands[c * 2] = straight[c]!; // at first it stands on it as it was carved
        before[c] = told;
      }
      // the same angle, but so that it goes the shorter way round
      const wish = told + 2 * Math.PI * Math.round((stands[c * 2]! - told) / 2 / Math.PI),
        went = (wish - before[c]! - 2 * Math.PI * Math.round((wish - before[c]!) / 2 / Math.PI)) / h;
      follow(stands, c * 2, wish, this.passes, h, Math.abs(went) < WANDERS ? went : 0);
      before[c] = wish;
    });
    turnBy(0, stands[0]!, 0, A);
    turnBy(-stands[2]!, 0, 0, B);
    multiply(A, B, D);
    turnBy(0, 0, stands[4]!, B);
    multiply(D, B, A);
    return between(carrier, A);
  }
}

/** The heading of something that stands so, how far it points up, and how it is tilted, rad. */
const anglesOf = (stand: Float64Array): Vec => [
  Math.atan2(stand[2]!, stand[8]!),
  Math.asin(Math.max(-1, Math.min(1, stand[5]!))),
  Math.atan2(stand[3]!, stand[4]!),
];
/** What turns something that stands like `from` until it stands like `to`, as a rotation vector in its own axes. */
function between(from: Float64Array, to: Float64Array): Vec {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) BACK[i * 3 + j] = from[j * 3 + i]!;
  multiply(BACK, to, LEFT);
  return turnOf(LEFT);
}

/** What brings something that is carried level first, then so that its axis `looks` points along `way`, by the shortest turn, and tilts it; as a rotation vector in the axes of what carries it. */
function toward(carrier: Float64Array, looks: ArrayLike<number>, way: Vec, tilt: number): Vec {
  const heading = Math.atan2(carrier[2]!, carrier[8]!),
    [s, c] = [Math.sin(heading), Math.cos(heading)],
    [x, y, z] = [c * way[0] - s * way[2], way[1], s * way[0] + c * way[2]],
    across: Vec = [looks[1]! * z - looks[2]! * y, looks[2]! * x - looks[0]! * z, looks[0]! * y - looks[1]! * x],
    sine = Math.hypot(...across),
    size = sine > 1e-9 ? Math.atan2(sine, looks[0]! * x + looks[1]! * y + looks[2]! * z) / sine : 0;
  turnBy(0, heading, 0, A);
  turnBy(across[0] * size, across[1] * size, across[2] * size, B);
  multiply(A, B, D);
  turnBy(0, 0, tilt, B);
  multiply(D, B, A);
  return between(carrier, A);
}

/** As much of a turn as can be: all of it while it is easy, never more than the farthest, and less and less of what lies behind. */
function within(wish: Vec, farthest: Vec): Vec {
  const far = Math.hypot(wish[0] / farthest[0], wish[1] / farthest[1], wish[2] / farthest[2]),
    behind = Math.max(0, Math.min(1, (Math.PI - Math.hypot(...wish)) / (Math.PI - BEHIND))),
    share = (1 + far ** 4) ** -0.25 * behind;
  return [wish[0] * share, wish[1] * share, wish[2] * share];
}
const A = new Float64Array(9),
  B = new Float64Array(9),
  C = new Float64Array(9),
  D = new Float64Array(9),
  BACK = new Float64Array(9),
  LEFT = new Float64Array(9);
