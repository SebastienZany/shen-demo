/**
 * Owns: putting the Shen together out of his measured parts, and one step of him: nerve, muscles, balance, what is felt.
 * Does not own: the physics (animal.ts, fin.ts, trunk.ts), what is wished: `drive` for each side of the fin, -1 back to 1 ahead.
 */
import { Animal } from './animal.ts';
import { Breath } from './breath.ts';
import { outFrom } from './chain.ts';
import type { Creature } from './creature.ts';
import { ACROSS } from './fin-form.ts';
import { Fin } from './fin.ts';
import { FLESH, LIMB, WATER, type Flesh, type Water } from './flesh.ts';
import { Hem } from './hem.ts';
import { Limb } from './limb.ts';
import { habitOf, LimbNerve, type Habits } from './limb-nerve.ts';
import type { Remembers } from './memory.ts';
import { Line } from './line.ts';
import { distanceBent } from './neck.ts';
import { Reach, type Goal } from './reach.ts';
import { Nerve } from './nerve.ts';
import { multiply, restingPose, turnBy, type Pose } from './pose.ts';
import { freeFrom } from './skins.ts';
import { Touch } from './touch.ts';
import { Trunk } from './trunk.ts';
import { smooth, type Vec } from './vec.ts';
import type { FlowAt } from './water.ts';
import { WHIMS, type Whims } from './whims.ts';
import type { Thing } from './world.ts';

/** From this pace on he holds his arms together in a cone ahead of him, lengths a scaled second. */
const ARMS_TOGETHER_AT = 0.075;
/** So many scaled seconds it takes until he has let go of the shape in which he was stood up. */
const LETS_GO = 3;
const STRAIGHT = [0, 0, 0] as const,
  POINTS = new Float64Array(9),
  BACK = new Float64Array(9),
  FROM_HEAD = new Float64Array(9);
/** What a pilot orders for one step. */
export interface Orders {
  /** How hard the left and the right side of the fin beat, -1 back .. 1 ahead. */
  readonly drives: readonly [number, number];
  /** Lift of the gas in his back beyond his weight, as a share of his weight. */
  readonly gas: number;
  /** Where that gas lies, aside and ahead (trunk.ts): the tangents of the lean and of the nose's rise at which he rests. */
  readonly trim: readonly [number, number];
  /** How the muscles of the neck shall hold the head: a rotation vector in the axes of the trunk; straight when left out. */
  readonly neck?: ArrayLike<number>;
  /** Where his arms shall point when he holds them together: a turn from straight ahead, a rotation vector in the axes of the trunk; straight when left out. */
  readonly arms?: ArrayLike<number>;
  /** What some limbs shall reach for together; a limb that is named twice goes for the last. */
  readonly reach?: readonly Reached[];
  /** What stands in the world, lengths, and what share of the way there from where it was it goes in this step. */
  readonly things?: readonly Thing[];
  readonly thingsGo?: number;
  /** What he shall do by himself (whims.ts). */
  readonly whims?: Pick<Whims, 'breath' | 'breaths' | 'curls'>;
}
/** Some limbs (their numbers), and a place in the world, lengths, or the id of a thing that stands in it (reach.ts: Goal). */
export interface Reached extends Pick<Goal, 'tip' | 'much'> {
  readonly limbs: readonly number[];
  readonly at?: Vec | undefined;
  readonly around?: number | undefined;
}

export interface Wishes {
  readonly flesh?: Flesh;
  readonly water?: Water;
  /** That of the left and that of the right side of the fin. */
  readonly nerves?: readonly [Nerve, Nerve];
  /** The same seed is the same breath and the same gestures. */
  readonly seed?: number;
  /** What his limbs do by themselves, where it shall be otherwise than in HABITS (limb-nerve.ts). */
  readonly habits?: Habits | undefined;
}

/** A creature that swims, also while it is still being measured: then nothing is known yet of how it answers, and of the moment of the sculpture. */
type Living = Omit<Creature, 'answers' | 'moment'> & Partial<Pick<Creature, 'moment'>>;

export class Swimmer implements Remembers {
  readonly creature: Living;
  readonly fin: Fin;
  readonly trunk: Trunk;
  readonly limbs: readonly Limb[];
  readonly touch: Touch;
  readonly animal: Animal;
  private readonly hem: Hem;
  readonly limbNerves: readonly LimbNerve[];
  private readonly reaches: readonly Reach[];
  readonly breath: Breath;
  /** 1 when he was stood up in a shape of his own; and 1 before his first step from there. */
  private readonly stood = { much: 0, first: 0 };

  constructor(creature: Living, { flesh = FLESH, water = WATER, nerves = [new Nerve(), new Nerve()], seed = 1, habits }: Wishes = {}) {
    this.creature = creature;
    this.fin = new Fin(creature.fin.model, flesh, water);
    this.hem = new Hem(nerves, creature.fin.model.tail);
    this.trunk = new Trunk(creature.trunk, creature.neck.at);
    this.limbs = creature.limbs.map(({ model, onHead }) => new Limb(model, LIMB, onHead ? creature.neck.at : undefined));
    this.limbNerves = this.limbs.map(
      (limb, k) => new LimbNerve(limb, creature.limbs[k]!, seed, habitOf(creature.limbs[k]!.swims, habits), creature.moment?.limbs[k]),
    );
    const { neck, solid } = creature,
      still = new Float64Array(3),
      [way, byTurn] = [new Float64Array(3), new Float64Array(3)],
      free = this.limbs.map((limb) =>
        freeFrom(limb.points, limb.model.radius, (x, y, z) => distanceBent(neck, solid, still, x, y, z, way, byTurn), outFrom(limb.model)),
      );
    this.reaches = this.limbs.map((limb, k) => new Reach(limb, seed, free[k]!));
    this.touch = new Touch(
      this.limbs.map((limb, k) => ({
        part: limb,
        sides: limb.model.sides,
        skin: limb.model.radius,
        stands: limb.stands,
        onHead: limb.neck !== undefined,
        grownFrom: outFrom(limb.model),
        outFrom: free[k]!,
      })),
      [{ part: this.fin, radius: this.fin.model.standsOff, skin: this.fin.model.half, across: ACROSS }],
      // with the water that he takes along he is twice as heavy
      { solid: creature.solid, balls: creature.hull, neck: creature.neck, mass: 2 * this.trunk.mass, center: this.trunk.center },
    );
    this.animal = new Animal([this.trunk, this.fin, ...this.limbs], this.touch);
    this.breath = new Breath(seed);
    this.settle(restingPose());
  }

  /**
   * He stands still with his fin and his limbs so (their numbers, the limbs in the order of the creature), looking along `heading`
   * (rad; 0 along z, more to his left), and comes to life from there softly. `moves`: that shape is a moment of his movement, so
   * the waves of his fin and the gestures of his limbs go on from where they are in it; else he lies at rest, and they begin.
   */
  stand(fin: ArrayLike<number>, limbs: readonly ArrayLike<number>[], heading = 0, moves = false): void {
    const pose = restingPose(),
      [s, c] = [Math.sin(heading), Math.cos(heading)];
    pose.turn.set([c, 0, s, 0, 1, 0, -s, 0, c]);
    [this.fin, ...this.limbs].forEach((part, k) => {
      const numbers = [fin, ...limbs][k]!;
      for (const own of [part.u, part.uBefore, part.tried]) own.set(numbers);
    });
    this.settle(pose);
    for (const part of [this.fin, ...this.limbs]) part.standSo();
    if (moves) {
      this.hem.goOnFrom(this.fin.rimStands(this.levelled));
      for (const nerve of this.limbNerves) nerve.goOn();
    }
    Object.assign(this.stood, { much: 1, first: 1 });
  }
  /** How much of the shape in which he was stood up he still holds, 0 .. 1. */
  get stands(): number {
    return this.stood.much * (1 - smooth(this.animal.time / LETS_GO));
  }
  /** The nerves of both sides of the fin. */
  get nerves(): readonly [Nerve, Nerve] {
    return this.hem.nerves;
  }
  /** How far the fin evens out the rises and falls of its root (nerve.ts). */
  private get levelled(): number {
    const [left, right] = this.nerves;
    return (left.ripple.levelled + right.ripple.levelled) / 2;
  }
  private settle(pose: Pose): void {
    for (const part of [this.trunk, this.fin, ...this.limbs]) {
      part.settle(pose);
      part.layTried(pose);
    }
    this.animal.settle(pose);
  }

  get memory(): Remembers['memory'] {
    const parts = [this.animal, this.trunk, this.fin, ...this.limbs, ...this.nerves, ...this.limbNerves, ...this.reaches, this.breath];
    return [...parts.flatMap(({ memory }) => memory), this.stood];
  }

  /** `h`: scaled s. `beat`: beats a scaled second at full drive. */
  step(
    h: number,
    { drives, gas, trim, neck = STRAIGHT, arms = STRAIGHT, reach = [], things = [], thingsGo = 1, whims = WHIMS }: Orders,
    flowAt: FlowAt,
    beat = 1,
  ): void {
    this.trunk.gas = gas;
    this.trunk.trim.set(trim);
    this.trunk.gaze.set(neck);
    const beats = h * beat,
      together = smooth(this.pace / ARMS_TOGETHER_AT),
      { stands } = this,
      wakes = 1 - stands;
    const { hem } = this;
    hem.step(beats, [wakes * drives[0], wakes * drives[1]]);
    this.fin.lead(
      (along, behind) => hem.shapeAt(along, behind),
      this.levelled,
      (along) => hem.reachAt(along),
    );
    // the arms hang on the head: what they shall do is told as it looks from there
    const { pose } = this.animal,
      { head } = pose;
    turnBy(arms[0]!, arms[1]!, arms[2]!, POINTS);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) BACK[i * 3 + j] = head[j * 3 + i]!;
    multiply(BACK, POINTS, FROM_HEAD);
    const room = Math.max(...this.reaches.map(({ gone }) => gone));
    for (const nerve of this.limbNerves) nerve.step(wakes * beats, together, room, FROM_HEAD, this.creature.neck.at, whims.curls);
    this.touch.world.stand(things, thingsGo);
    const goals = reach.filter(({ much }) => much !== 0).map(({ limbs, ...what }) => ({ limbs, goal: this.seen(pose, what) })),
      wanted = new Map<Reach, Goal>();
    for (const { limbs, goal } of goals) for (const k of limbs) wanted.set(this.reaches[k]!, goal);
    for (const { goal } of goals)
      Reach.arrange(
        this.reaches.filter((one) => wanted.get(one) === goal),
        goal,
        head,
        this.creature,
        pose.neck,
      );
    for (const one of this.reaches) one.step(h, wanted.get(one), head, this.creature, pose.neck);
    if (stands > 0) for (const part of [this.fin, ...this.limbs]) part.keepStanding(stands, this.stood.first > 0);
    this.stood.first = 0;
    this.breath.step(beats, (Math.abs(drives[0]) + Math.abs(drives[1])) / 2, whims);
    this.animal.step(h, flowAt);
  }

  /** What limbs shall reach, told in the axes of the trunk: a thing is where it is when the step ends. */
  private seen({ place, turn: R }: Pose, { at, around, ...how }: Omit<Reached, 'limbs'>): Goal {
    const from = (x: ArrayLike<number>, i: number): Vec => {
      const [a, b, c] = [x[i]! - place[0]!, x[i + 1]! - place[1]!, x[i + 2]! - place[2]!];
      return [R[0]! * a + R[3]! * b + R[6]! * c, R[1]! * a + R[4]! * b + R[7]! * c, R[2]! * a + R[5]! * b + R[8]! * c];
    };
    if (around === undefined) return { ...how, at: from(at!, 0) };
    const thing = this.touch.world.stood.find(({ id }) => id === around);
    if (!thing) throw new Error(`Nothing that stands in the world has the number ${around}`);
    const { line, radius } = thing;
    return {
      ...how,
      which: around,
      around: new Line(Float64Array.from(Array.from(radius, (_, k) => from(line, k * 3)).flat()), Float64Array.from(radius)),
    };
  }

  /** After a recall: the limbs lie again as their numbers say, for how they are to reach is settled by where they lie. */
  layAgain(): void {
    for (const limb of this.limbs) limb.layAgain(this.animal.pose);
    for (const one of this.reaches) one.layAgain(this.animal.pose.head);
  }

  /** How fast he goes ahead, by his own axis. */
  get pace(): number {
    const { speed, pose } = this.animal;
    return speed[0]! * pose.turn[2]! + speed[1]! * pose.turn[5]! + speed[2]! * pose.turn[8]!;
  }
}
