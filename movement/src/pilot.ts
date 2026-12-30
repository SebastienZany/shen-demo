/**
 * Owns: from what is wished of him (how fast, which way, up or down) to how hard each side of his fin beats and where he keeps his gas,
 *   so that he holds course, height and attitude by himself, softly, as a living one does.
 *   His fin drives him and turns him: the outer side beats on, the inner one stands lower or beats against it. His gas
 *   carries him: a little more or less of it lets him rise or sink, and shifted ahead or aside it tilts him (cuttlebone).
 *   What stands in his way he swims round (detour.ts). His eyes and his head go where he will go (gaze.ts). And he is never quite still: hanging he drifts a little ahead and back and
 *   turns a little aside.
 *   Every number of his answers comes from what he is (`Answers`, measured by flying him), and from how softly he shall do it.
 * Does not own: the nerve that makes ripples of it (nerve.ts), the forces that follow (animal.ts), paths and scenes.
 */
import { Chance } from './chance.ts';
import type { Answers, Creature } from './creature.ts';
import { Detour } from './detour.ts';
import { Felt } from './felt.ts';
import { follow } from './follow.ts';
import { Gaze } from './gaze.ts';
import type { Remembers } from './memory.ts';
import type { Pose } from './pose.ts';
import type { Orders } from './swimmer.ts';
import type { Vec } from './vec.ts';
import { WHIMS, type Whims } from './whims.ts';
import type { Thing } from './world.ts';

export interface Wishes {
  /** Lengths a scaled second, back is negative. */
  readonly pace: number;
  /** How fast his course turns, -1 to the right .. 1 to the left, as a share of the fastest he can; at 0 he keeps the course he has. He follows it as fast as he can. */
  readonly turn: number;
  /** The heading he shall take, rad in the world, 0 along z, more to his left: his course goes there as fast as he can turn, and `turn` does not count. */
  readonly course?: number | undefined;
  /** Lengths a scaled second up. */
  readonly climb: number;
  /** The place he shall look at, lengths in the world; without one he looks where he goes. Hanging without another wish he turns until he faces it. */
  readonly look?: readonly [number, number, number] | undefined;
  /** A place that draws his eyes and his head, but not his body, when he is not told to look anywhere. */
  readonly glance?: readonly [number, number, number] | undefined;
  /** How much he is busy reaching for something or holding it, 0 to 1: then he keeps his place, and no whim moves him. */
  readonly holds?: number | undefined;
  /** How wide his eyes shall stand open, -1 shut to 1 wide; without it by himself. */
  readonly open?: number | undefined;
  /** What stands in the world and what he shall swim round; lengths. */
  readonly things?: readonly Thing[] | undefined;
  /** The places that he shall pass, when he swims a line (detour.ts); lengths in the world. */
  readonly along?: readonly Vec[] | undefined;
  /** What he shall do by himself (whims.ts). */
  readonly whims?: Pick<Whims, 'looks' | 'drifts'> | undefined;
}
/** He beats at full drive on top of what a pace needs when he is slower than wished by this share of his full pace: gently, or his fin would beat unevenly. */
const SHORT_BY = 0.35;
/** How long he takes to rise or sink as wished, scaled s; how much sooner he comes up to a turn than he would by himself. */
const RISES_IN = 5,
  TURNS_SOONER = 2;
/** How long he feels what acts on him before he answers it, scaled s: with his gas soon, for nobody sees it; with his fin only after some beats, so that it beats calmly. */
const GAS_BELIEVES = 1.2,
  FINS_BELIEVE = 4;
/** He never tilts farther to climb, rad; he never changes his weight by more than this share; his gas never goes farther ahead or aside than this share of how far it lies above. */
const MOST_NOSE = 0.35,
  MOST_GAS = 0.02,
  MOST_TRIM = 0.6;
/** Hanging, he wants to be a little ahead or back of his place (lengths) and to turn a little aside (rad); how long a whim lasts, scaled s. */
const WHIM = { ahead: 0.035, turn: 0.03, lasts: 5 };
/** Where he keeps his place he comes back to it within so many scaled s, and no faster than with this share of his full pace. */
const BACK_IN = 3,
  BACK_WITH = 0.3;
/** In a turn he looks to where his course will point in so many scaled s, but not farther aside from himself than this, rad: living ones bend by 12 degrees on the way, at most by 24. */
const LOOKS_AHEAD = 1,
  LOOKS_ASIDE = 0.25;
/** His arms point where he will go, as far as this from straight ahead, rad, and come there so softly, scaled s (follow.ts). */
const ARMS_ASIDE = 0.35,
  ARMS_TAKE = 0.5;
/** His course never runs farther ahead of him than this, rad, and what he goes beside it: what he cannot follow he lets go. */
const MOST_LEAD = 1;
/** He turns to what he looks at with this share of his fastest turn, unless it lies nearer beside or under his neck than this, lengths. */
const CALMLY = 0.6,
  BESIDE = 0.25;

const within = (x: number, most = 1): number => Math.max(-most, Math.min(most, x));

/** The fastest he can rise or sink, lengths a scaled s: there the water holds him as much as his gas lifts him. */
export const fullClimbOf = ({ heldRising }: Pick<Answers, 'heldRising'>): number => Math.sqrt(MOST_GAS / heldRising);

export class Pilot implements Remembers {
  private readonly answers: Answers;
  private readonly mind = {
    /** What he did in the last step: more or less gas, where it lay (aside, ahead), how differently its two sides beat. */
    gas: 0,
    aside: 0,
    ahead: 0,
    turn: 0,
    /** The course he keeps, rad; how he stood one step ago. Nothing yet: no number. */
    course: NaN,
    lean: NaN,
    rise: NaN,
    heading: NaN,
    /** The place that he keeps while he reaches, lengths in the world. Nothing yet: no number. */
    x: NaN,
    y: NaN,
    z: NaN,
    /** Scaled s since he was put together, and how long the last step was: what has changed since then has changed in that time. */
    time: 0,
    step: 0,
  };
  /** What he feels beside his own doing: up and down, how he leans, how his nose rises, how he turns. */
  private readonly felt = {
    up: new Felt(GAS_BELIEVES),
    lean: new Felt(GAS_BELIEVES),
    rise: new Felt(GAS_BELIEVES),
    turn: new Felt(FINS_BELIEVE),
  };
  private readonly drifts: Chance;
  private readonly turns: Chance;
  readonly gaze: Gaze;
  private readonly detour = new Detour();
  /** Where his arms point: up or down, and aside, behind each how fast that changes; and what of it he orders. */
  private readonly points = new Float64Array(4);
  private readonly arms = new Float64Array(3);

  constructor({ answers, neck, eyes }: Pick<Creature, 'answers' | 'neck' | 'eyes'>, seed = 1) {
    this.answers = answers;
    this.gaze = new Gaze(
      neck.at,
      eyes.map(({ looks }) => looks),
      seed,
    );
    this.drifts = new Chance(seed, 'drifts', WHIM.lasts);
    this.turns = new Chance(seed, 'turns', WHIM.lasts);
  }

  /** How far beside the wished course he goes now, round something, rad. */
  get aside(): number {
    return this.detour.aside;
  }

  get memory(): Remembers['memory'] {
    const { up, lean, rise, turn } = this.felt;
    return [this.mind, up.state, lean.state, rise.state, turn.state, this.points, ...this.detour.memory, ...this.gaze.memory];
  }

  /** `speed`: of the body in the world, `pace`: along his own axis. */
  steer(h: number, wished: Wishes, pose: Pose, speed: ArrayLike<number>, pace: number): Orders {
    const { fullPace, fullTurn, leanSwings, noseSwings, heavierRising, heldRising } = this.answers,
      R = pose.turn,
      lean = Math.atan2(R[3]!, R[4]!),
      rise = Math.asin(within(R[5]!)),
      heading = Math.atan2(R[2]!, R[8]!),
      { mind, felt } = this,
      past = mind.step || h,
      was = (before: number, now: number): number => (Number.isNaN(before) ? now : before),
      leanWas = was(mind.lean, lean),
      riseWas = was(mind.rise, rise),
      headingWas = was(mind.heading, heading);
    mind.lean = lean;
    mind.rise = rise;
    mind.heading = heading;
    mind.time += h;
    mind.step = h;
    const { wishes, turns, aside: round } = this.goRound(h, wished, heading, pose);
    const hanging = 1 - Math.min(1, Math.abs(wishes.pace) / fullPace / 0.25),
      holds = Math.min(1, Math.max(0, wishes.holds ?? 0)),
      { looks, drifts } = wishes.whims ?? WHIMS,
      whim = drifts * hanging * (1 - holds),
      paceWish =
        wishes.pace +
        (whim * WHIM.ahead * (this.drifts.at(mind.time) - this.drifts.at(mind.time - h))) / h +
        hanging * holds * within(this.back(holds, hanging, pose) / BACK_IN, BACK_WITH * fullPace);

    // up and down: as heavy as he is with his water, he comes up to what is wished without swinging; and the water holds him
    const risesWith = heavierRising * speed[1]!,
      held = (climb: number): number => heldRising * climb * Math.abs(climb),
      gas = within(
        (heavierRising * wishes.climb - risesWith) / RISES_IN +
          held(wishes.climb) -
          felt.up.beside(past, risesWith, mind.gas - held(speed[1]!)),
        MOST_GAS,
      );
    // climbing he points where he goes; where his gas lies says at what tilt he rests, and that it follows his swings brings him to rest
    const goes = Math.max(Math.abs(wishes.pace), fullPace / 2),
      noseWish = within(((wishes.pace / goes) * wishes.climb) / goes, MOST_NOSE), // straight up and down he stays level
      leans = (lean - leanWas) / past,
      rises = (rise - riseWas) / past,
      aside = within(-2 * leanSwings * leans - felt.lean.beside(past, leanSwings ** 2 * leans, mind.aside - lean), MOST_TRIM),
      ahead = within(
        Math.tan(noseWish) - 2 * noseSwings * rises - felt.rise.beside(past, noseSwings ** 2 * rises, mind.ahead - rise),
        MOST_TRIM,
      );
    const drive = within((paceWish - pace) / (SHORT_BY * fullPace) + paceWish / fullPace),
      aim = round + (turns ? 0 : whim * WHIM.turn * this.turns.at(mind.time)),
      turn = this.turnBy(past, turns, heading, around(heading - headingWas) / past, aim),
      both = within(drive, 1 - Math.abs(turn));
    this.gaze.step(h, pose, {
      course: heading + within(around(mind.course + aim + LOOKS_AHEAD * turns * fullTurn - heading), LOOKS_ASIDE),
      rise: wishes.pace < 0 ? 0 : wishes.climb / goes, // going back his tail leads, and he looks level
      hurry: Math.max(Math.abs(wishes.pace) / fullPace, Math.abs(turns)),
      at: wishes.look ?? wishes.glance,
      open: wishes.open,
      about: looks,
    });
    const { points, arms } = this;
    follow(points, 0, within(rise - noseWish, ARMS_ASIDE), ARMS_TAKE, h);
    follow(points, 2, within(around(mind.course + round - heading), ARMS_ASIDE), ARMS_TAKE, h);
    arms[0] = points[0]!;
    arms[1] = points[2]!;
    Object.assign(mind, { gas, aside, ahead, turn });
    return {
      drives: [both - turn, both + turn],
      gas,
      trim: [aside, ahead],
      neck: this.gaze.neck,
      arms,
    };
  }

  /** The wishes as he can follow them with what stands in his way: how fast and how far up; how fast his course turns by them (steerCourse), and how far beside it he goes. */
  private goRound(
    h: number,
    wishes: Wishes,
    heading: number,
    pose: Pose,
  ): { readonly wishes: Wishes; readonly turns: number; readonly aside: number } {
    const { mind, detour } = this,
      { fullPace, fullTurn, turnTakes } = this.answers,
      { pace, climb, things = [], along } = wishes,
      turns = this.steerCourse(h, wishes, heading, pose, detour.aside),
      swims = Math.abs(pace) > fullPace / 10,
      rise = swims ? Math.atan2(climb, Math.abs(pace)) : 0,
      {
        aside,
        up,
        pace: share,
      } = detour.step(
        h,
        pose.place,
        { course: mind.course, rise, heading, pace: swims ? pace : 0, turns: fullTurn, turnTakes },
        things,
        along,
      );
    return {
      wishes: { ...wishes, pace: pace * share, climb: up ? Math.abs(pace) * Math.tan(rise + up) : climb },
      turns,
      aside,
    };
  }

  /** How far ahead of him the place lies that he keeps while he reaches: the one where he came to hang. As long as he still goes somewhere it goes with him. */
  private back(holds: number, hanging: number, { place, turn }: Pose): number {
    const { mind } = this;
    if (!holds) mind.x = NaN;
    else if (Number.isNaN(mind.x)) [mind.x, mind.y, mind.z] = [place[0]!, place[1]!, place[2]!];
    if (Number.isNaN(mind.x)) return 0;
    mind.x += (1 - hanging) * (place[0]! - mind.x);
    mind.y += (1 - hanging) * (place[1]! - mind.y);
    mind.z += (1 - hanging) * (place[2]! - mind.z);
    return (mind.x - place[0]!) * turn[2]! + (mind.y - place[1]!) * turn[5]! + (mind.z - place[2]!) * turn[8]!;
  }

  /** Where his course goes: it turns as wished, or it goes to a heading that is wished or, while he hangs, to what he looks at. Tells how fast it turns by the wish, as a share of the fastest. `aside`: how far beside it he goes now, round something. */
  private steerCourse(h: number, { pace, turn, course, look }: Wishes, heading: number, { place }: Pose, aside: number): number {
    const { mind } = this,
      { fullTurn, fullPace } = this.answers,
      from = Number.isNaN(mind.course) ? heading : heading + around(mind.course - heading),
      [x, z] = look ? [look[0] - place[0]!, look[2] - place[2]!] : [0, 0],
      faces = !turn && Math.abs(pace) < fullPace / 10 && Math.hypot(x, z) > BESIDE,
      aim = course ?? (faces ? Math.atan2(x, z) : undefined),
      fastest = (course === undefined ? CALMLY : 1) * fullTurn * h,
      goes = aim === undefined ? turn * fullTurn * h : within(around(aim - from), fastest);
    mind.course = heading + within(from + goes - heading, MOST_LEAD + Math.abs(aside));
    return aim === undefined ? turn : 0;
  }

  /** How differently the two sides of his fin beat, -1 .. 1: 1 is the right one ahead and the left one back at full drive. `past`: how long the last step was; `goes`: how fast his course turns, as a share of the fastest; `aside`: how far beside it he wants to point, rad. */
  private turnBy(past: number, goes: number, heading: number, turning: number, aside: number): number {
    const { mind, felt } = this,
      { fullTurn, turnTakes } = this.answers,
      // while his course turns he turns as fast, and stays behind it by what he needs to come up to it; by just as much he glides on when it stops
      rate = within(goes ? goes * fullTurn + aside / turnTakes : around(mind.course + aside - heading) / turnTakes, fullTurn),
      beside = felt.turn.beside(past, turnTakes * turning, mind.turn * fullTurn - turning);
    // he answers like one who comes up to his speed in `turnTakes`, and shall be there sooner
    return within((turning + TURNS_SOONER * (rate - turning) - beside) / fullTurn);
  }
}

/** The same angle between -pi and pi. */
const around = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
