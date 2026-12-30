/**
 * Owns: what the muscles of one limb aim at while he swims or hangs. A muscle can do one thing: shorten its flesh by a share.
 *   On one side of the limb alone that bends it, the more the slimmer it is there; all around it, or across it, that draws a
 *   piece in or makes it long. So a limb at ease is no straight rod: a little tone on its outer side lets it open in an even
 *   curl toward its tip.
 *   Slow gestures: born at the root, now this way and now that, they run out to the tip, and with them stretches that grow
 *   long and thin beside others that draw themselves in. No two are alike and nothing repeats. What a place of the limb does
 *   now its root did as long ago as the way takes: so a gesture comes to the tip as it was born.
 *   And the cone: he holds his arms ahead of him like a loose crown, as Huang caught him, and the more firmly the faster he
 *   goes, as cuttlefish do, for spread arms would be swept back into his face. It points where he goes, not where he looks:
 *   so it is no sail across the stream when he looks aside, and in a turn it is his rudder. Feelers and whiskers are left to the
 *   stream, and so are claws and tendrils, soft to their very tips: they sway about the form that Huang gave each of them.
 * Does not own: how much of the gestures he shall do (whims.ts); grasping, holding, pointing: aims of a pilot; the flesh (limb.ts),
 *   which follows as softly as it is.
 */
import { Chance } from './chance.ts';
import { bendToward, Chain, DRAWN, grownAt, MODES, WAYS } from './chain.ts';
import type { FromFin } from './creature.ts';
import type { Limb } from './limb.ts';
import type { Remembers } from './memory.ts';
import { smooth } from './vec.ts';
import { softly, WHIMS } from './whims.ts';

/** What a limb does when he swims: it points ahead with the others in the cone; or it is free for the stream, in waves or in one wide bow, or about the form that it was carved in, as a hook or as a slim tendril. */
export type Swims = 'ahead' | 'free' | 'bowed' | 'hooks' | 'trails';

const PLACES = 12;
/** A curve of chance (chance.ts) swings up and down once in about so many of the times that a whim lasts. */
const SWINGS_IN = 5.3;
export interface Habit {
  /** By what share the flesh on one side is shortened: at ease, on the outer side and on the one beside it, left and right mirrored; and by a gesture of common size, or less where that would fold the limb (NEVER_BACK). */
  readonly tone: readonly [number, number];
  readonly curls: number;
  /** Bends are small at the root, grow over this share of the limb, and are smaller again toward the tip: so much larger than common behind the root and smaller at the tip. */
  readonly grows: number;
  readonly fades: number;
  /** By what share a stretch grows longer or draws itself in with a gesture; and how much longer the whole limb is when he swims, stretched out in the stream. */
  readonly draws: number;
  readonly streams: number;
  /** How many beats of the fin a gesture takes from the root to the tip; and how many waves of bends, and of stretches grown long and drawn in, lie along the limb at once. */
  readonly runs: number;
  readonly waves: readonly [number, number];
  /** How much of the gestures is left when he swims. */
  readonly left: number;
  /** A joint turns toward where the limb points by no more than this share of what it can. */
  readonly turns: number;
  /** How firmly the muscles hold it when it is not in the cone (limb.ts: firmly). */
  readonly firm: number;
  /** How much of the cone he holds even when he hangs. */
  readonly loose: number;
}
/** What most of them have in common: how the bends are spread along them, how long a gesture runs, and how loosely the muscles hold. */
const WAVING = { grows: 0.15, fades: 0.8, runs: 16, firm: 0.15 } as const;
/**
 * How the limbs open at ease, how large the gestures are and how many waves of them lie along arms, feelers and whiskers is read
 * out of the moment in which Huang caught him (../test/limb-nerve.test.ts holds arms and feelers beside it); the rest is chosen by
 * eye, well within what living arms do: they change their length by a third and more.
 */
export const HABITS: Readonly<Record<Swims, Habit>> = {
  ahead: { ...WAVING, tone: [0, 0], curls: 0.078, draws: 0.2, streams: 0.12, waves: [1.5, 1], left: 0.55, turns: 0.35, loose: 0.6 },
  hooks: {
    ...WAVING,
    tone: [0, 0],
    curls: 0.13,
    grows: 0,
    fades: 0.6,
    draws: 0.1,
    streams: 0,
    runs: 5,
    waves: [0.6, 0.5],
    left: 1,
    turns: 0,
    loose: 0,
  },
  free: {
    ...WAVING,
    firm: 0.4,
    tone: [0.037, 0.02],
    curls: 0.045,
    draws: 0.22,
    streams: 0.1,
    waves: [1.5, 1.2],
    left: 1,
    turns: 0,
    loose: 0,
  },
  bowed: {
    ...WAVING,
    firm: 1.5,
    tone: [0.035, 0.066],
    curls: 0.04,
    draws: 0.22,
    streams: 0.1,
    waves: [1.2, 1.2],
    left: 1,
    turns: 0,
    loose: 0,
  },
  trails: {
    ...WAVING,
    firm: 0.5,
    tone: [0, 0],
    curls: 0.06,
    draws: 0.15,
    streams: 0.05,
    runs: 5,
    waves: [0.9, 0.8],
    left: 1,
    turns: 0,
    loose: 0,
  },
};
/** Other habits for whoever wants them, kind by kind: what is left out stays as it is in HABITS. */
export type Habits = { readonly [Kind in Swims]?: { readonly [Name in keyof Habit]?: Habit[Name] } };
/** The habit of one kind with what somebody wants otherwise. */
export const habitOf = (swims: Swims, wanted: Habits = {}): Habit => ({ ...HABITS[swims], ...wanted[swims] });
/**
 * The cone: how far ahead of its root an arm points, in its own lengths; and how far apart the arms stand there, against their roots.
 * Their gestures spread them farther: at half pace the tips stand 2.2 times as far apart as the roots, hanging 2.5 times, in the
 * sculpture 1.85. Held closer together they lie on each other most of the time.
 */
const POINTS_AHEAD = 1.2,
  WIDER = 1.2;
/** No gesture with which he begins is larger than so many of common size, and those that chance gives him stay softly below fewer; right at the root there is a little of every one already. */
const MOST_BEGUN = 4,
  MOST_GESTURE = 1.8,
  AT_ROOT = 0.25;
/**
 * A gesture that bends all of a limb one way at once turns its tip the farther, the slimmer the limb is: the first claws by three
 * times as much as the others, and they shut like a pocket knife. So the largest one, together with the hook that he carved, never
 * turns a tip farther away from the way of its root than so, rad: half a turn less a sixth.
 */
const NEVER_BACK = (5 / 6) * Math.PI;
/** And one of common size turns the tip of a short limb by no less than so, rad: a stubby one would hardly stir with what moves a slim one. */
const LEAST_TURN = 0.65;
/** What he was carved with in the way of the fin is out of it within so many beats. */
const CLEARS_IN = 2;
/** Middle between the roots of the arms, lengths: aside and up. */
const MIDDLE = [0, 0.088] as const;
/** At ease limbs open a little more upward than straight away from the middle, lengths. */
const OPENS_UP = 0.02;
/** So much more firmly the muscles hold a limb in the cone. A slim tip has little flesh to hold it with, so its muscles pull harder, up to so many times. */
const FOR_CONE = 0.85,
  HARDER = 12;

export class LimbNerve implements Remembers {
  private readonly limb: Limb;
  /** What the gestures with which he began were beyond those that chance would have given him, place after place from the root to the tip: bends about both axes, and how long. */
  private readonly begun = new Float64Array(PLACES * WAYS);
  private readonly wants: readonly [Chance, Chance, Chance];
  /** Per piece: how far along the limb it is, 0 to 1. */
  private readonly along: Float64Array;
  /** Per piece: its shape without any gesture, and what a gesture of common size adds to it (limb.ts: shall). */
  private readonly without: Float64Array;
  private readonly adds: Float64Array;
  /** Per piece: how Huang shaped an arm, a feeler or a whisker, told like `without`: the less it does by itself, the more it keeps to that. */
  private readonly asCarved: Float64Array | undefined;
  /** Which way it is bent at ease: about both axes, as shares of its half thickness. */
  private readonly atEase: readonly [number, number];
  private readonly habit: Habit;
  /** By what share a gesture of common size shortens the flesh on one side of this limb. */
  readonly curls: number;
  /** Which way it bends toward the fin, about both axes, 1 long, and by how much at the most, as a share of its half thickness; undefined where the fin never comes near. */
  private readonly toward: { readonly way: readonly [number, number]; readonly most: number } | undefined;
  /** The place that the limb points at when he goes straight and looks ahead, told in the axes of the trunk, lengths; undefined where it is left to the stream. */
  private readonly goal: readonly [number, number, number] | undefined;
  /** Beats since he was put together; and how much of its gestures the limb does now. */
  private readonly clock = { beats: 0, much: NaN };

  /** `habit`: what it does by itself (HABITS); `clears`, `leaves`: how it keeps out of the way of the fin; `carved`: its splines in the sculpture. */
  constructor(
    limb: Limb,
    { swims, clears, leaves }: { readonly swims: Swims } & FromFin,
    seed: number,
    habit: Habit = HABITS[swims],
    carved?: Float64Array,
  ) {
    this.limb = limb;
    this.habit = habit;
    const isShort = swims === 'hooks' || swims === 'trails',
      most = Math.hypot(...leaves);
    this.toward = most ? { way: [leaves[0] / most, leaves[1] / most], most } : undefined;
    const { runs, waves } = habit,
      gesture = (what: string, many: number): Chance => new Chance(seed, `${limb.model.name} ${what}`, runs / many / SWINGS_IN);
    this.wants = [gesture('bends', waves[0]), gesture('sways', waves[0]), gesture('draws', waves[1])];
    const { root, rootTurn, length, pieces } = limb.model,
      // away from the middle of him, and a little up
      away = [root[0]! - MIDDLE[0], root[1]! - MIDDLE[1] + OPENS_UP, 0],
      [first, second] = [0, 1].map((axis) => away.reduce((sum, x, c) => sum + x * rootTurn[c * 3 + axis]!, 0)) as [number, number],
      size = Math.hypot(first, second) || 1;
    // away from the middle, and across that, mirrored to the other side of him
    const [open, across] = habit.tone,
      side = -Math.sign(root[0]!);
    this.atEase = [clears[0] + (-second * open - side * first * across) / size, clears[1] + (first * open - side * second * across) / size];
    const long = length.reduce((a, b) => a + b, 0);
    this.along = new Float64Array(pieces);
    for (let j = 1; j < pieces; j++) this.along[j] = this.along[j - 1]! + length[j - 1]! / long;
    this.curls = isShort ? this.curlsOf(HABITS[swims].curls) : habit.curls;
    if (carved && !isShort) this.asCarved = shapeOf(limb, carved);
    this.without = new Float64Array(pieces * WAYS);
    this.adds = new Float64Array(pieces * WAYS);
    if (swims === 'ahead')
      this.goal = [MIDDLE[0] + WIDER * (root[0]! - MIDDLE[0]), MIDDLE[1] + WIDER * (root[1]! - MIDDLE[1]), root[2]! + POINTS_AHEAD * long];
  }

  get memory(): Remembers['memory'] {
    return [this.begun, this.clock];
  }

  /** `beats`: how much of a beat of the fin passes in this step. `together`: 0 hanging, 1 the full cone. `room`: 1 while one of his limbs is out for something: the others do not crowd round it then. `points`: how the cone is turned against the head, by rows, about the neck at `neckAt`. `much`: how far it curls and stretches by itself. */
  step(
    beats: number,
    together: number,
    room = 0,
    points: ArrayLike<number> = STRAIGHT,
    neckAt: ArrayLike<number> = ORIGIN,
    much = WHIMS.curls,
  ): void {
    const { clock } = this;
    clock.beats += beats;
    clock.much = softly(clock.much, much, beats);
    this.settle(together, room, points, neckAt);
    const { limb, along, without, adds, toward, asCarved } = this,
      { shall, yields, model } = limb,
      still = Math.max(0, 1 - clock.much),
      // he may have been carved with a limb in the way of the fin: then he takes it out of there
      swung = smooth(clock.beats / CLEARS_IN);
    along.forEach((part, j) => {
      const k = j * WAYS,
        [first, second, draws] = [0, 1, 2].map((m) => clock.much * adds[k + m]! * this.gestureAt(part, m)) as [number, number, number],
        goes = toward ? (first * toward.way[0] + second * toward.way[1]) * model.wide[j]! : 0,
        // toward the fin a gesture goes only as far as there is room, softly
        less = toward && goes > 0 ? (swung * (goes - goes / Math.hypot(1, goes / toward.most))) / model.wide[j]! : 0;
      // where another part of him is in the way it gives way
      shall[k] = without[k]! + first - less * (toward?.way[0] ?? 0) + yields[j * MODES]!;
      shall[k + 1] = without[k + 1]! + second - less * (toward?.way[1] ?? 0) + yields[j * MODES + 1]!;
      shall[k + DRAWN] = without[k + DRAWN]! + draws;
      if (asCarved && still) for (let m = 0; m < WAYS; m++) shall[k + m]! += still * (asCarved[k + m]! - without[k + m]!);
    });
  }

  /** How much larger than common the bends are at a place of the limb, 0 at the root to 1 at the tip. */
  private sizeAt(along: number): number {
    const { grows, fades } = this.habit;
    return (1 + fades * (1 - 2 * along)) * (grows ? smooth(along / grows + AT_ROOT) : 1);
  }

  /** By what share a gesture of common size shortens the flesh on one side of a short limb, `usual` for its kind: more on a stubby one (LEAST_TURN), and never so much that the largest folds it (NEVER_BACK). */
  private curlsOf(usual: number): number {
    const { model, axes, span } = this.limb,
      tip = (model.pieces - 1) * 9,
      hook = Math.acos(
        Math.max(
          -1,
          Math.min(
            1,
            [2, 5, 8].reduce((sum, k) => sum + axes[k]! * axes[tip + k]!, 0),
          ),
        ),
      ),
      turns = this.along.reduce((sum, part, j) => sum + (grownAt(model, j) * this.sizeAt(part) * span[j]!) / model.wide[j]!, 0),
      stubby = Math.max(1, LEAST_TURN / (usual * turns));
    return Math.min(stubby * this.habit.curls, (NEVER_BACK - hook) / (MOST_GESTURE * turns));
  }

  /** The gesture that is at a place of the limb now, 0 at the root to 1 at the tip: it was born at the root so long ago as it takes to come there. */
  private gestureAt(along: number, m: number): number {
    const { begun, clock } = this,
      { runs } = this.habit,
      born = clock.beats - along * runs;
    // what he began with at the root is gone within a beat, the rest is on its way
    if (born >= 0) return this.wantedAt(born, m) + begun[m]! * Math.exp(-born);
    const x = Math.min((-born / runs) * (PLACES - 1), PLACES - 1.001),
      i = Math.floor(x),
      f = x - i;
    return this.wantedAt(born, m) + begun[i * WAYS + m]! * (1 - f) + begun[(i + 1) * WAYS + m]! * f;
  }

  /** The shape in which he was stood up is a moment of a movement: what bends and draws the limb there are gestures on their way to its tip, and they go on from where they are. */
  goOn(): void {
    const { limb, begun, along, without, adds } = this,
      { runs } = this.habit;
    this.settle(0, 0);
    for (let i = 0; i < PLACES; i++) {
      const beside = (j: number): number => Math.abs(along[j]! - i / (PLACES - 1)),
        j = along.reduce((best, _, k) => (beside(k) < beside(best) ? k : best), 0);
      for (let m = 0; m < WAYS; m++) {
        const k = j * WAYS + m,
          gesture = adds[k] ? (limb.holds[k]! - without[k]!) / adds[k]! : 0;
        begun[i * WAYS + m] = Math.max(-MOST_BEGUN, Math.min(MOST_BEGUN, gesture)) - this.wantedAt((-i / (PLACES - 1)) * runs, m);
      }
    }
  }

  /** The gesture that chance gives the limb at its root after so many beats, or gave it before he began. */
  private wantedAt(beats: number, m: number): number {
    const want = this.wants[m]!.at(beats);
    return want / Math.hypot(1, want / MOST_GESTURE);
  }

  /** What a gesture does to the limb just now, and how firmly its muscles hold it: see `step`. */
  private settle(together: number, room: number, points: ArrayLike<number> = STRAIGHT, neckAt: ArrayLike<number> = ORIGIN): void {
    const { limb, goal, atEase, along, without, adds, curls } = this,
      { radius, wide } = limb.model,
      { firm, draws, streams, left, turns, loose } = this.habit,
      aim = goal ? turned(goal, points, neckAt) : ORIGIN,
      gathers = loose * (1 - room),
      held = goal ? gathers + (1 - gathers) * together : 0,
      cone = goal && held > 0 ? bendToward(limb.model, () => aim, turns) : undefined,
      free = 1 - (1 - left) * held;
    along.forEach((part, j) => {
      // a side shortened by a share bends a limb by that share of how far off it lies
      const size = this.sizeAt(part);
      for (const m of [0, 1] as const) {
        without[j * WAYS + m] = ((1 - held) * atEase[m]) / wide[j]! + (cone ? held * cone[j * MODES + m]! : 0);
        adds[j * WAYS + m] = (free * curls * size) / wide[j]!;
      }
      without[j * WAYS + DRAWN] = streams * together;
      adds[j * WAYS + DRAWN] = free * draws;
      limb.firmly[j] = firm + FOR_CONE * held * Math.min((radius[0]! / radius[j]!) ** 2, HARDER);
    });
  }
}

/** The shape of a limb with these splines, told like `shall` in limb.ts. */
function shapeOf({ model, neck }: Limb, splines: Float64Array): Float64Array {
  const chain = new Chain(model, neck),
    shape = new Float64Array(model.pieces * WAYS);
  chain.lay(splines);
  for (let j = 0; j < model.pieces; j++)
    shape.set([chain.bend[j * MODES]!, chain.bend[j * MODES + 1]!, Math.log(chain.stretch[j]!)], j * WAYS);
  return shape;
}

const STRAIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const,
  ORIGIN = [0, 0, 0] as const;
/** A place turned about another one. */
function turned(
  place: readonly [number, number, number],
  by: ArrayLike<number>,
  about: ArrayLike<number>,
): readonly [number, number, number] {
  const [x, y, z] = [place[0] - about[0]!, place[1] - about[1]!, place[2] - about[2]!];
  return [0, 1, 2].map((r) => about[r]! + by[r * 3]! * x + by[r * 3 + 1]! * y + by[r * 3 + 2]! * z) as unknown as [number, number, number];
}
