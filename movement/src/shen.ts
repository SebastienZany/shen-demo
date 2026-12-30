/**
 * Owns: the Shen for whoever uses him in a game or a film: one thing that is given wishes and seconds and gives back his
 *   skin. Meters, seconds and degrees; everything behind this door counts in lengths of his body and scaled seconds.
 *   He always goes on in steps of the same length, and what is shown lies on a smooth curve between two of them: so he moves
 *   the same at 24 and at 120 pictures a second, and a film that is rendered twice is the same film.
 * Does not own: how he moves (swimmer.ts, pilot.ts), pictures, scenes.
 */
import { Coat } from './coat.ts';
import type { Creature } from './creature.ts';
import { recall, remember, type Remembers } from './memory.ts';
import { Nerve, RIPPLE, type Ripple } from './nerve.ts';
import { Line } from './line.ts';
import { Path, Traveler, type Station } from './path.ts';
import { fullClimbOf, Pilot } from './pilot.ts';
import { fourOf } from './pose.ts';
import { Swimmer } from './swimmer.ts';
import type { Vec } from './vec.ts';
import { STILL, type Current, type FlowAt } from './water.ts';
import { HABITS, type Habits } from './limb-nerve.ts';
import { MOST_WHIM, WHIMS, type Whims } from './whims.ts';
import type { Thing } from './world.ts';

export type { Vec } from './vec.ts';
const GRAVITY = 9.81,
  DEG = Math.PI / 180;
/** Steps a scaled second. With twice as many he comes 2.5 percent less far in the same time, with half as many 8 percent farther; and only with these many are the small ripples the same. */
const STEPS = 32;
/** On his way he stretches his limbs out for something only when it has come so near, lengths: until then he looks at it. Where he hangs he points at it, however far away it is. */
const SETS_OUT = 0.65;
/** So many numbers say how his eyes stand. */
const EYES = 7;
/** The words that he knows: another one is a slip of the pen, and he says so. */
const OPTIONS = ['lengthM', 'seed', 'begins', 'at', 'heading', 'water', 'habits'],
  WISHES = ['pace', 'turn', 'course', 'climb', 'look', 'open', 'reach'],
  REACHING = ['limbs', 'at', 'tip', 'around', 'much'],
  STATION = ['at', 'when'];

export interface Wishes {
  /** m/s along his own axis; back is negative. */
  pace: number;
  /** Degrees a second to his left; at 0 he keeps the course he has. */
  turn: number;
  /** The heading he shall take, degrees, 0 along z, more to his left; then `turn` does not count. */
  course?: number | undefined;
  /** m/s up. */
  climb: number;
  /** A place in the world, m, that he shall look at, as far as his neck lets him; without one he looks where he goes. */
  look?: Vec | undefined;
  /** How wide his eyes shall stand open, -1 shut to 1 wide; without it by himself. */
  open?: number | undefined;
  /** What his limbs shall reach for. Unless told to look elsewhere he looks at it first. */
  reach?: readonly Reaching[] | undefined;
}

/** Something that some of his limbs go for together: a place, or a thing that stands in the world. */
export interface Reaching {
  /** Their names, as `shen.limbs` tells them. One that is named twice goes for the last. */
  readonly limbs: readonly string[];
  /** A place in the world, m. They touch it, as far along as it takes to get there; when it lies too far away they point at it. */
  readonly at?: Vec | undefined;
  /** They touch it with their very tips, however near it is. */
  readonly tip?: boolean | undefined;
  /** One of `shen.solids`, or one with the same `id`: they wind around it. */
  readonly around?: Solid | undefined;
  /** How far they go for it, 0 .. 1; all the way when left out. */
  readonly much?: number | undefined;
}

/**
 * Something that stands in the world and does not give way: a line through it, place after place, m, and half its thickness,
 * one number or one for every place. One place is a ball, two are a pillar, many a branch or a rock.
 */
export interface Solid {
  readonly line: readonly Vec[];
  readonly radius: number | readonly number[];
  /** What it is, for whoever makes the list anew for every picture: the same `id` is the same thing. */
  readonly id?: string | number | undefined;
}

export interface ShenOptions {
  /** His length from the tip of the tail to the front of the head, m. A great one moves like a small one, only slower. */
  readonly lengthM?: number | undefined;
  /** The same seed is the same performance. */
  readonly seed?: number | undefined;
  /** 'sculpture': he stands just as he was sculpted, and goes on from that moment; when left out he lies relaxed and straight. */
  readonly begins?: 'relaxed' | 'sculpture' | undefined;
  /** Where he begins, m, and where he looks then, degrees: 0 along z, 90 along x, to the left of that. */
  readonly at?: Vec | undefined;
  readonly heading?: number | undefined;
  /** Speed of the water in m/s at a place in m and a time in s: written into `flow`, which costs nothing, or given back. Still water when left out. */
  readonly water?: Current | undefined;
  /** What his limbs do by themselves, kind by kind, where it shall be otherwise than in HABITS (limb-nerve.ts): how far they curl, how many waves lie on them, how long a gesture runs. `whims.curls` turns all of it up and down while he swims. */
  readonly habits?: Habits | undefined;
}

export class Shen {
  readonly creature: Creature;
  readonly swimmer: Swimmer;
  readonly wishes: Wishes = { pace: 0, turn: 0, climb: 0 };
  /** The shape of his ripple; may be changed at any time. */
  ripple: Ripple = RIPPLE;
  /** What he does by himself: how deep and how often he breathes, how far his limbs curl, how far he looks about and drifts; 0 is none of it. May be changed at any time. */
  whims: Whims = WHIMS;
  /**
   * What stands in the world. Nothing of him goes into it, he stops at it and glances off, and what moves pushes him along. A
   * thing stays the same one as long as it is the same object, or has the same `id`: when it lies elsewhere the next time, it
   * has gone there. A new object without an `id` takes the place of the one that stood there in the list and is gone.
   */
  solids: readonly Solid[] = [];
  /** What stood there at the last step, in the order of the list, and the number under which the world knows each. */
  private known: readonly { readonly solid: Solid | undefined; readonly id: number }[] = [];
  /** The names of his soft limbs. */
  readonly limbs: readonly string[];
  private readonly pilot: Pilot;
  private readonly traveler = new Traveler();
  private readonly coat: Coat;
  private readonly water: Current | undefined;
  private readonly seed: number;
  private readonly habits: Habits | undefined;
  /** Cached fresh-state snapshot of swimmer + pilot so standAsSculpture() resets in-place without allocating a 7 MB new Shen. */
  private readonly freshState: Float64Array;
  /** What part of the next step has passed; and 1 when he began as he was carved. */
  private readonly clock = { part: 0, carved: 0 };
  /** His length, m, and where in the world and when his own counting begins, m and s: that moves when his length changes, so that he stays where he is and no time is lost. */
  private readonly frame = { length: 0, x: 0, y: 0, z: 0, began: 0 };
  /** His last four moments, oldest first: place (3), turn (x y z w), neck (3), eyes (3 and 3, and how wide open), the splines of the fin and the limbs, his breath, and how much is left of the shape in which he was carved. */
  private readonly rows: [Float64Array, Float64Array, Float64Array, Float64Array];

  constructor(creature: Creature, options: ShenOptions = {}) {
    checkWords('option', options, OPTIONS);
    const { lengthM = creature.lengthM, seed = 1, water, begins = 'relaxed', at = [0, 0, 0], heading = 0, habits } = options;
    checkHabits(habits);
    checkNumber('seed', seed);
    checkNumber('heading', heading);
    checkPlace('at', at);
    if (!['relaxed', 'sculpture'].includes(begins)) throw new TypeError(`Shen: begins is "${begins}", neither "relaxed" nor "sculpture"`);
    this.creature = creature;
    this.limbs = creature.limbs.map(({ model }) => model.name);
    const [x, y, z] = at;
    Object.assign(this.frame, { length: sizeOf(lengthM), x, y, z });
    this.water = water;
    this.seed = seed;
    this.habits = habits;
    this.swimmer = new Swimmer(creature, { nerves: [new Nerve(RIPPLE, seed), new Nerve(RIPPLE, seed)], seed, habits });
    this.pilot = new Pilot(creature, seed);
    this.coat = new Coat(creature);
    this.freshState = remember([this.swimmer, this.pilot]);
    // relaxed or as he was carved: he comes to life softly
    const { fin, limbs } = creature.moment,
      begun = (numbers: Float64Array): Float64Array => (begins === 'sculpture' ? numbers : new Float64Array(numbers.length));
    this.swimmer.stand(begun(fin), limbs.map(begun), heading * DEG, begins === 'sculpture');
    this.clock.carved = begins === 'sculpture' ? 1 : 0;
    this.rows = [this.row(), this.row(), this.row(), this.row()];
  }

  /** His length, m. May be changed at any time: he then goes on as a greater or smaller one, from the place where he is. */
  get lengthM(): number {
    return this.frame.length;
  }
  set lengthM(lengthM: number) {
    const to = sizeOf(lengthM),
      { frame, scaledS: S, lengthM: L } = this;
    if (to === L) return;
    const [x, y, z] = this.now(3) as unknown as Vec,
      { time } = this.swimmer.animal;
    frame.length = to;
    frame.x += x * (L - to);
    frame.y += y * (L - to);
    frame.z += z * (L - to);
    frame.began += time * (S - this.scaledS);
  }

  /** Seconds in a scaled second: about how long a beat takes at full pace. */
  get scaledS(): number {
    return Math.sqrt(this.lengthM / GRAVITY);
  }
  /** The fastest he can swim ahead, and rise or sink, m/s, and turn, degrees a second. */
  get fullPace(): number {
    return (this.creature.answers.fullPace * this.lengthM) / this.scaledS;
  }
  get fullClimb(): number {
    return (fullClimbOf(this.creature.answers) * this.lengthM) / this.scaledS;
  }
  get fullTurn(): number {
    return this.creature.answers.fullTurn / DEG / this.scaledS;
  }
  /** How fast he goes ahead now, m/s. */
  get pace(): number {
    return (this.swimmer.pace * this.lengthM) / this.scaledS;
  }

  /** He swims a smooth line from where he is through these places (m), and is there when they say (s from now), by himself: of his wishes only `look`, `reach` and `open` count on the way. `pace`: where nothing says when, he swims at this share of his full pace. Without stations he does what is wished again. */
  travel(stations?: readonly Station[], pace?: number): void {
    if (!stations) {
      this.traveler.path = undefined;
      return;
    }
    stations.forEach((station, k) => {
      checkWords(`word for station ${k} of a line,`, station, STATION);
    });
    const here: Station = { at: this.place, when: 0 },
      [first, ...others] = stations,
      isThere = first && !first.when && Math.hypot(...first.at.map((x, c) => x - here.at[c]!)) < this.lengthM / 20;
    // a line that begins where he is begins now
    this.traveler.path = new Path(isThere && others.length ? [{ at: first.at, when: 0 }, ...others] : [here, ...stations], pace);
  }
  /** Share of his path that lies behind him: 1 when he is there. He then stays at its end, and comes back when something takes him away from it, until he gets another path, or "travel()" without any. */
  get traveled(): number {
    return this.traveler.done;
  }
  /** So many seconds he is behind the times of his path on the way, because they ask for more than he can; 0 when he is there. */
  get late(): number {
    return this.traveler.late;
  }

  /** Lets time pass. `most`: no more steps than that at once, for a computer that is too slow; returns the share of the time that was left out. A wish that is no number is named, and nothing has changed then. */
  advance(seconds: number, most = Infinity): number {
    const { clock } = this;
    checkWishes(this, seconds);
    if (most !== Infinity && (typeof most !== 'number' || !Number.isFinite(most) || most < 0))
      throw new TypeError(`Shen: maxSteps is ${String(most)}, must be a non-negative number or Infinity`);
    if (seconds === 0) return 0;
    clock.part += (seconds / this.scaledS) * STEPS;
    const due = Math.floor(clock.part + 1e-9),
      done = Math.min(due, most);
    clock.part = Math.max(0, clock.part - due);
    // a picture rarely ends with a step: things go in every step only as far as they are when it ends, and so evenly
    for (let k = 0; k < done; k++) this.step(1 / (done - k + clock.part));
    return due ? (due - done) / due : 0;
  }

  /** Standard-terminology API aliases for external consumers. */
  stepSimulation(seconds: number, maxSteps = Infinity): number {
    return this.advance(seconds, maxSteps);
  }
  get position(): Vec {
    return this.place;
  }
  get rotation(): readonly [number, number, number, number] {
    return this.turn;
  }
  get controls(): Wishes {
    return this.wishes;
  }
  get idle(): Whims {
    return this.whims;
  }
  set idle(value: Whims) {
    this.whims = value;
  }
  get colliders(): readonly Solid[] {
    return this.solids;
  }
  set colliders(value: readonly Solid[]) {
    this.solids = value;
  }
  vertices(origin: Vec = [0, 0, 0], out?: Float32Array<ArrayBuffer>): Float32Array {
    return this.skin(origin, out);
  }

  /** What pushes him just now, and how hard, in times his weight with the water that he takes along. */
  get touches(): readonly { readonly solid: Solid; readonly push: number }[] {
    const { pushes } = this.swimmer.touch.world;
    return this.known.flatMap(({ solid, id }) => {
      const push = pushes.get(id);
      return solid && push ? [{ solid, push }] : [];
    });
  }

  /** So many seconds what is shown lies behind what he feels: whoever wants what he touches to fit to the last centimeter draws it where it was then. */
  get behind(): number {
    return (2 * this.scaledS) / STEPS;
  }

  /** Where he is, m, how he is turned (x y z w), and his speed, m/s, as shown now. */
  get place(): Vec {
    const [a, b, c] = this.now(3) as unknown as Vec,
      { x, y, z, length: L } = this.frame;
    return [x + a * L, y + b * L, z + c * L];
  }
  get turn(): readonly [number, number, number, number] {
    const now = this.now(7),
      size = Math.hypot(now[3]!, now[4]!, now[5]!, now[6]!);
    return [now[3]! / size, now[4]! / size, now[5]! / size, now[6]! / size];
  }
  get speed(): Vec {
    const { speed } = this.swimmer.animal,
      k = this.lengthM / this.scaledS;
    return [speed[0]! * k, speed[1]! * k, speed[2]! * k];
  }

  /** How his eyes stand in his head now: a rotation vector for the left and the right one, and how wide open they are (gaze.ts). */
  get eyes(): Float64Array {
    return this.now(10 + EYES).subarray(10);
  }

  /** Every point of his skin as shown now, m, told from `origin`, into `out` when given. Triangles and welded points: `creature.index`, `creature.weld`. */
  skin(origin: Vec = [0, 0, 0], out = new Float32Array(this.creature.position.length)): Float32Array {
    const { fin, limbs } = this.swimmer,
      now = this.now(),
      taken = { at: 7 },
      take = (length: number): Float64Array => now.subarray(taken.at, (taken.at += length));
    const neck = take(3),
      eyes = take(EYES),
      bentFin = take(fin.u.length),
      bentLimbs = limbs.map((limb) => take(limb.u.length)),
      [breath, rawCarved] = take(2) as unknown as readonly [number, number],
      asCarved = Math.min(1, Math.max(0, rawCarved)),
      skin = this.coat.lay(bentFin, bentLimbs, neck, eyes, breath),
      { x: fx, y: fy, z: fz, length: L } = this.frame,
      x = fx + now[0]! * L - origin[0],
      y = fy + now[1]! * L - origin[1],
      z = fz + now[2]! * L - origin[2],
      qSize = Math.hypot(now[3]!, now[4]!, now[5]!, now[6]!),
      turn: readonly [number, number, number, number] = [now[3]! / qSize, now[4]! / qSize, now[5]! / qSize, now[6]! / qSize];
    const [a, b, c, d, e, f, g, h, i] = matrixOf(turn, this.lengthM / this.creature.lengthM),
      // what no movement tells of the sculpture goes as he lets go of its shape
      { left } = this.creature.moment;
    for (let p = 0; p < skin.length; p += 3) {
      const u = skin[p]! + asCarved * left[p]!,
        v = skin[p + 1]! + asCarved * left[p + 1]!,
        w = skin[p + 2]! + asCarved * left[p + 2]!;
      out[p] = x + a * u + b * v + c * w;
      out[p + 1] = y + d * u + e * v + f * w;
      out[p + 2] = z + g * u + h * v + i * w;
    }
    return out;
  }

  /** Where his nose points, seen from above, degrees: 0 along z, 90 along x. */
  get heading(): number {
    const [x, y, z, w] = this.turn;
    return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) / DEG;
  }

  /** Resets in-place to the exact sculpted pose at the current position and heading, without allocating a new simulation instance. */
  standAsSculpture(): void {
    const { creature, frame, place: at, heading, scaledS } = this,
      began = frame.began + this.swimmer.animal.time * scaledS,
      { fin, limbs } = creature.moment;
    recall([this.swimmer, this.pilot], this.freshState);
    this.swimmer.stand(fin, limbs, heading * DEG, true);
    this.swimmer.touch.world.restore([0, 0, 0, 0, 0, 0]);
    this.known = [];
    frame.x = at[0];
    frame.y = at[1];
    frame.z = at[2];
    frame.began = began;
    this.clock.part = 0;
    this.clock.carved = 1;
    const initial = this.row();
    this.rows[0] = initial.slice();
    this.rows[1] = initial.slice();
    this.rows[2] = initial.slice();
    this.rows[3] = initial;
  }

  /** Everything he goes on from, as one row of numbers: his length and the line he swims are in it. Wishes, ripple, whims, solids and water are the user's own, and have to be given again. */
  save(): Float64Array {
    const own = remember(this.all),
      line = this.traveler.path?.numbers ?? [];
    return Float64Array.from([own.length, line.length, this.seed, ...own, ...line, ...this.swimmer.touch.world.save()]);
  }
  /** Goes back to a saved moment, which may have been written down as text on the way (JSON). From there the same wishes, with the same things in the same order, lead the same way. */
  restore(moment: ArrayLike<number | null> | Readonly<Record<string, number | null>>): void {
    // JSON writes a row of numbers as an object, and what is no number yet as null
    const numbers = 'length' in moment ? Array.from(moment as ArrayLike<number | null>) : Object.values(moment),
      row = Float64Array.from(numbers, (x) => x ?? NaN),
      long = remember(this.all).length,
      from = 3 + long + row[1]!;
    if (row[0] !== long) throw new RangeError(`This is no moment of him: it begins with ${row[0]} instead of ${long}`);
    if (!(from <= row.length)) throw new RangeError(`This moment is cut off after ${row.length} numbers`);
    if (row[2] !== this.seed)
      throw new RangeError(
        `This moment is that of a Shen with the seed ${row[2]}, and this one has ${this.seed}: he would go on otherwise. Make him with the same seed`,
      );
    this.swimmer.touch.world.restore(row.subarray(from));
    this.traveler.path = row[1] ? Path.of([...row.subarray(3 + long, from)]) : undefined;
    recall(this.all, row.subarray(3, 3 + long));
    this.known = this.swimmer.touch.world.stood.map(({ id }) => ({ solid: undefined, id }));
    this.swimmer.layAgain();
  }
  private get all(): readonly Remembers[] {
    return [this.swimmer, this.pilot, this.traveler, { memory: [this.clock, this.frame, ...this.rows] }];
  }

  /** `share`: how much of the way from where they were to where they are told to be things go in this step. */
  private step(share: number): void {
    const { swimmer, pilot, wishes, whims, water, scaledS: S } = this,
      { length: L, x: x0, y: y0, z: z0, began } = this.frame,
      { pose, speed } = swimmer.animal,
      { fullTurn } = this.creature.answers,
      { look, reach = [] } = wishes,
      draws = reach.find(({ much }) => much !== 0),
      there = (p: Vec): Vec => [(p[0] - x0) / L, (p[1] - y0) / L, (p[2] - z0) / L],
      ids = this.name(),
      things = this.solids.map(
        ({ line, radius }, k): Thing => ({
          id: ids[k]!,
          line: Float64Array.from(line.flatMap(there)),
          radius: Float64Array.from(line, (_, k) => (typeof radius === 'number' ? radius : radius[k]!) / L),
        }),
      );
    const flowAt: FlowAt = water
      ? (x, y, z, time, flow) => {
          flow.fill(0);
          const told = water(x0 + x * L, y0 + y * L, z0 + z * L, began + time * S, flow);
          if (told) flow.set(told);
          if (!Number.isFinite(flow[0]! + flow[1]! + flow[2]!))
            throw new TypeError(`Shen: the water gives ${flow.join(', ')} at ${[x0 + x * L, y0 + y * L, z0 + z * L].join(', ')}: no speed`);
          for (let c = 0; c < 3; c++) flow[c]! *= S / L;
        }
      : STILL;
    for (const nerve of swimmer.nerves) nerve.ripple = this.ripple;
    const at: Vec = [x0 + pose.place[0]! * L, y0 + pose.place[1]! * L, z0 + pose.place[2]! * L],
      able = { lengthM: L, scaledS: S, fullPace: this.fullPace, fullClimb: this.fullClimb, fullTurn: fullTurn / S },
      way = this.traveler.next(S / STEPS, at, Math.atan2(pose.turn[2]!, pose.turn[8]!), able, pilot.aside),
      { pace, climb } = way ?? wishes,
      turn = Math.max(-1, Math.min(1, (wishes.turn * DEG * S) / fullTurn));
    const orders = pilot.steer(
      1 / STEPS,
      {
        pace: (pace * S) / L,
        turn,
        course: way?.course ?? (wishes.course === undefined ? undefined : wishes.course * DEG),
        climb: (climb * S) / L,
        look: look && there(look),
        glance: draws && (draws.at ? there(draws.at) : this.nearestOf(things[placeIn(this.solids, draws.around!)]!)),
        holds: reach.reduce((most, { much = 1 }) => Math.max(most, much), 0),
        open: wishes.open,
        // what he reaches for, now or later, he does not swim round
        along: way?.along.map(there),
        things: things.filter((_, k) => !reach.some(({ around }) => around && placeIn(this.solids, around) === k)),
        whims,
      },
      pose,
      speed,
      swimmer.pace,
    );
    swimmer.step(
      1 / STEPS,
      {
        ...orders,
        reach: reach.map(({ limbs, at: place, around, tip, much }) => {
          const goal = place ? there(place) : this.nearestOf(things[placeIn(this.solids, around!)]!),
            far = Math.hypot(...goal.map((x, c) => x - pose.place[c]!));
          return {
            limbs: limbs.map((name) => this.limbs.indexOf(name)),
            at: place && there(place),
            around: around && ids[placeIn(this.solids, around)],
            tip,
            much: far > SETS_OUT && Math.abs(pace) > this.fullPace / 10 ? 0 : much,
          };
        }),
        things,
        thingsGo: share,
        whims,
      },
      flowAt,
    );
    const [a, b, c, d] = this.rows,
      next = this.row();
    // the four numbers of a turn say the same with the other sign: keep to the nearer one
    if (next[3]! * d[3]! + next[4]! * d[4]! + next[5]! * d[5]! + next[6]! * d[6]! < 0) for (let k = 3; k < 7; k++) next[k]! *= -1;
    a.set(b);
    b.set(c);
    c.set(d);
    d.set(next);
  }

  /** The number of everything in the list: the one it had, or a new one. */
  private name(): readonly number[] {
    const { solids, known } = this,
      ids = Array.from(solids, (): number | undefined => undefined),
      free = new Set(known);
    const takes = (k: number, one: (typeof known)[number] | undefined): void => {
      if (!one || !free.has(one) || ids[k] !== undefined) return;
      free.delete(one);
      ids[k] = one.id;
    };
    solids.forEach((solid, k) => {
      takes(
        k,
        known.find((one) => one.solid && (solid.id === undefined ? one.solid === solid : one.solid.id === solid.id)),
      );
    });
    // after a recall nobody knows any more which object it was: then the place in the list has to do;
    // unnamed inline collider literals also match by list index unless given distinct `id`s
    solids.forEach((solid, k) => {
      const before = known[k];
      if (before && (!before.solid || (solid.id === undefined && before.solid.id === undefined))) takes(k, before);
    });
    let next = known.reduce((most, { id }) => Math.max(most, id + 1), 0);
    const named = ids.map((id) => id ?? next++);
    this.known = solids.map((solid, k) => ({ solid, id: named[k]! }));
    return named;
  }

  /** The place on a thing that is nearest to his head: there he looks before he winds a limb around it. */
  private nearestOf({ line, radius }: Thing): Vec {
    const { pose } = this.swimmer.animal,
      on = new Line(Float64Array.from(line), Float64Array.from(radius));
    return on.at(on.nearest([pose.place[0]!, pose.place[1]!, pose.place[2]!])).place;
  }

  private row(): Float64Array {
    const { animal, fin, limbs, breath, stands } = this.swimmer;
    return Float64Array.from([
      ...animal.pose.place,
      ...fourOf(animal.pose.turn),
      ...animal.pose.neck,
      ...this.pilot.gaze.eyes.subarray(0, EYES),
      ...fin.u,
      ...limbs.flatMap((limb) => [...limb.u]),
      (1 - stands) * breath.now,
      this.clock.carved * stands,
    ]);
  }

  /** The first `count` numbers of the moment that is shown: between the third last and the second last step. */
  private now(count = this.rows[0].length): Float64Array {
    const [a, b, c, d] = this.rows,
      t = this.clock.part,
      now = new Float64Array(count);
    for (let k = 0; k < count; k++) {
      const p = b[k]!,
        q = c[k]!,
        leaves = (q - a[k]!) / 2,
        comes = (d[k]! - p) / 2;
      now[k] = p + t * (leaves + t * (3 * (q - p) - 2 * leaves - comes + t * (2 * (p - q) + leaves + comes)));
    }
    return now;
  }
}

/** Names the kind of limb or the part of a habit that there is not, and what is no number. */
function checkHabits(habits: Habits = {}): void {
  checkWords('kind of limb in habits,', habits, Object.keys(HABITS));
  for (const [kind, habit = {}] of Object.entries(habits)) {
    checkWords(`part of the habit of ${kind},`, habit, Object.keys(HABITS[kind as keyof typeof HABITS]));
    for (const [name, value] of Object.entries(habit))
      for (const [k, one] of [value].flat().entries())
        checkNumber(`habits.${kind}.${name}${Array.isArray(value) ? `[${k}]` : ''}`, one as number);
  }
}

/** Names what is no number, what is no thing, or the limb that he does not have, before it can do any harm. */
function checkWishes({ wishes, solids, ripple, whims, limbs }: Shen, seconds: number): void {
  const { look, open, course, reach = [], pace, turn, climb } = wishes;
  checkNumber('seconds', seconds);
  if (seconds < 0) throw new TypeError(`Shen: seconds is ${seconds}: he cannot go back in time, but to a saved moment (restore)`);
  for (const [name, value] of Object.entries({ pace, turn, climb })) checkNumber(name, value);
  checkWords('wish', wishes, WISHES);
  checkWords('part of the ripple', ripple, Object.keys(RIPPLE));
  for (const [name, value] of Object.entries(ripple)) checkNumber(`ripple.${name}`, value);
  checkWords('whim', whims, Object.keys(WHIMS));
  for (const name of Object.keys(WHIMS) as (keyof Whims)[]) {
    checkNumber(`whims.${name}`, whims[name]);
    if (whims[name] < 0 || whims[name] > MOST_WHIM)
      throw new RangeError(`Shen: whims.${name} is ${whims[name]}; it goes from 0, none of it, to ${MOST_WHIM}, twice the common`);
  }
  if (open !== undefined) checkNumber('open', open);
  if (course !== undefined) checkNumber('course', course);
  if (look) checkPlace('look', look);
  solids.forEach(({ line, radius }, k) => {
    if (!line?.length) throw new TypeError(`Shen: solids[${k}] has no line: one place for a ball, two for a pillar`);
    line.forEach((at, p) => {
      checkPlace(`solids[${k}].line[${p}]`, at);
    });
    const all = Array.isArray(radius) ? radius : [radius];
    all.forEach((one) => {
      checkNumber(`solids[${k}].radius`, one);
    });
    if (all.some((one) => one < 0)) throw new TypeError(`Shen: solids[${k}].radius is below 0`);
    if (Array.isArray(radius) && radius.length !== line.length)
      throw new TypeError(`Shen: solids[${k}] has ${line.length} places and ${radius.length} thicknesses`);
  });
  reach.forEach((one, k) => {
    checkWords(`word for reach[${k}],`, one, REACHING);
    const { limbs: names, at, around, much } = one;
    if (!Array.isArray(names))
      throw new TypeError(`Shen: reach[${k}] does not say which limbs: \`limbs\`, a list of names from shen.limbs`);
    if (!at === !around) throw new TypeError(`Shen: reach[${k}] needs either a place, \`at\`, or a thing, \`around\``);
    if (at) checkPlace(`reach[${k}].at`, at);
    if (around && placeIn(solids, around) < 0)
      throw new TypeError(`Shen: reach[${k}].around has to be one of shen.solids: he can only hold what stands in the world`);
    if (much !== undefined) checkNumber(`reach[${k}].much`, much);
    for (const name of names) if (!limbs.includes(name)) throw new TypeError(`Shen: he has no limb "${name}", only ${limbs.join('; ')}`);
  });
}
function checkNumber(name: string, value: unknown): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`Shen: ${name} is ${String(value)}, not a number`);
}
function checkPlace(name: string, at: Vec): void {
  for (const c of [0, 1, 2] as const) checkNumber(`${name}[${c}]`, at[c]);
}
function checkWords(what: string, told: object, known: readonly string[]): void {
  const strange = Object.keys(told).find((word) => !known.includes(word));
  if (strange !== undefined) throw new TypeError(`Shen: there is no ${what} "${strange}", only ${known.join(', ')}`);
}
function sizeOf(lengthM: number): number {
  if (!(Number.isFinite(lengthM) && lengthM > 0)) throw new TypeError(`Shen: lengthM is ${String(lengthM)}, not a length`);
  return lengthM;
}

/** The place of a thing in the list: it is the same object, or has the same `id`. -1: it is not there. */
const placeIn = (solids: readonly Solid[], one: Solid): number => {
  const there = solids.indexOf(one);
  return there >= 0 || one.id === undefined ? there : solids.findIndex(({ id }) => id === one.id);
};

/** The turn as a matrix by rows, times a size. */
function matrixOf(
  [x, y, z, w]: readonly [number, number, number, number],
  size: number,
): [number, number, number, number, number, number, number, number, number] {
  return [
    size * (1 - 2 * (y * y + z * z)),
    size * 2 * (x * y - z * w),
    size * 2 * (x * z + y * w),
    size * 2 * (x * y + z * w),
    size * (1 - 2 * (x * x + z * z)),
    size * 2 * (y * z - x * w),
    size * 2 * (x * z - y * w),
    size * 2 * (y * z + x * w),
    size * (1 - 2 * (x * x + y * y)),
  ];
}
