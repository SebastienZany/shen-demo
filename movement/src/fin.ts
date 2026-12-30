/**
 * Owns: his fin as soft flesh: its state, its share of the one function that a step makes least, the book of its energy.
 * Does not own: its form (fin-form.ts), the measures of the sculpture (FinModel, made by ../measure/measure.ts), who leads the muscles
 *   (nerve.ts), the body that carries it and the search for the lowest place (animal.ts), the skin that is drawn.
 *
 * The flesh of the edge is longer by nature than the calm fin draws it, as in a living one: so it can wave without being
 * drawn long.
 *
 * Where the flesh comes to lie on the body it presses back. With w the share of the room that a ray has
 * used and w0 that of the calm fin, the energy of touching is
 *   -w0 ln(w / w0) - (1 - w0) ln((1 - w) / (1 - w0)):
 * nothing at the calm fin, without bound at the skin, and its slope by u is just w - w0.
 *
 * Its share of the function of a step is
 *   inertia of flesh and carried water + energy stored, in the muscles and of touching + loss in flesh and water.
 * The muscles are told a shape (turn and curl at every place) and pull the flesh toward it like a second plate that is by
 * nature bent so: the firmer they are, the closer the fin keeps to that shape against the water. How far every place shall
 * reach out they are told as well. A ray that reaches out is as much thinner, for flesh keeps its volume, and bends the more
 * easily; what presses on its rim can push it in, short and thick.
 * The water that is carried along has the kinetic energy m (v n)^2 / 2, n being the normal of the sheet; its inertia is the
 * change of its momentum m (v n) n, and as n turns with the sheet, the same energy also turns the sheet (Munk's moment).
 * Inertia and water are reckoned where the flesh really is, in the world: so whatever the fin does to the water, the body
 * that carries it feels in the same step, and no force has to be handed over.
 *
 * Units: lengths of the body, scaled seconds (sqrt(length / g)), per density of the water.
 */
import type { Flesh, Water } from './flesh.ts';
import { ACROSS, FinForm, FRAME, LOCAL, MODES, NEAR, ROOM, RUNGS, TO_THE_RIM, TOUCH, WAYS, wideAt, type FinModel } from './fin-form.ts';
import { emptyBook, hold, holdBy, push, SHARED, toWorld, turned, couple, type Book, type OnShared, type Part } from './part.ts';
import type { Pose } from './pose.ts';
import type { Touchable } from './skins.ts';
import type { Stride } from './stride.ts';
import type { Around } from './water.ts';

export class Fin implements Part, Touchable {
  readonly model: FinModel;
  readonly form: FinForm;
  /** The three splines, their numbers in turn (turn, curl, reach), now and one step ago. */
  readonly u: Float64Array;
  readonly uBefore: Float64Array;
  readonly tried: Float64Array;
  readonly slope: Float64Array;
  readonly stiff: Float64Array;
  readonly mixed: Float64Array;
  readonly strides: Float64Array;
  readonly band = LOCAL;
  readonly book: Book = emptyBook();
  /** Of the last step: the largest strain along the fin. */
  largestStrain = 0;
  /** The sheet that touches others, told in the axes of the body as last laid (ACROSS points a ray), and what presses it (skins.ts), set before `sum`. */
  readonly points: Float64Array;
  readonly outer: Float64Array;
  readonly outerHeld: Float64Array;
  readonly pushedHeld: Float64Array;
  readonly thick: Float64Array;
  readonly squeezed: Float64Array;
  readonly squeezedHeld: Float64Array;

  /** The same told by the rungs. */
  private readonly touched: Float64Array;
  private readonly touchedHeld: Float64Array;
  private readonly touchedWhole: Float64Array;

  private readonly flesh: Flesh;
  private readonly water: Water;
  /** Per station: turn, curl and reach that the muscles are told, now and one step ago; and how firmly the ray bends and twists as thin as it is (times the relaxed). */
  private readonly led: Float64Array;
  private readonly ledBefore: Float64Array;
  /** What the muscles have to be told for the shape in which he was stood up; from the first step on only what of it the nerve does not tell by itself. */
  private readonly holds: Float64Array;
  private readonly bends: Float64Array;
  private readonly twists: Float64Array;
  /** Per station: how much its muscles give way to what presses them there, 0 to 1. */
  private readonly gives: Float64Array;
  /** Per station: turn, curl, reach and their changes along the fin at the last step. */
  private readonly bentBefore: Float64Array;
  /** Per rung: the last two places and speeds in the world, speed of the sheet through the water times its normal, strain along at the last step. */
  private readonly at: Float64Array;
  private readonly atBefore: Float64Array;
  private readonly speed: Float64Array;
  private readonly speedBefore: Float64Array;
  private readonly through: Float64Array;
  private readonly throughBefore: Float64Array;
  /** Per rung, known before a step: what turns the normal, by the carried water. */
  private readonly swing: Float64Array;
  private readonly strain: Float64Array;
  /** Per rung, known before a step: where it would be without forces, normal, speed without its own share, wetted area. */
  private readonly aim: Float64Array;
  private readonly normal: Float64Array;
  private readonly bias: Float64Array;
  private readonly flow: Float64Array;
  private readonly flowGain: Float64Array;
  private readonly wetted: Float64Array;
  private readonly rub: Float64Array;
  private readonly restRun: Float64Array;
  private readonly restSize: Float64Array;

  constructor(model: FinModel, flesh: Flesh, water: Water) {
    const rungs = model.stations * RUNGS,
      rows = model.knots * MODES,
      list = (length: number): Float64Array => new Float64Array(length);
    this.model = model;
    this.form = new FinForm(model);
    this.points = this.form.sheet;
    this.flesh = flesh;
    this.water = water;
    this.u = list(rows);
    this.uBefore = list(rows);
    this.tried = list(rows);
    this.slope = list(rows);
    this.stiff = list(rows * rows);
    this.mixed = list(rows * SHARED);
    this.strides = list(rows).fill(Infinity);
    model.weight.forEach((w, i) => {
      const row = (model.knot[Math.floor(i / NEAR)]! + (i % NEAR)) * MODES;
      for (let m = 0; m < MODES; m++) this.strides[row + m] = Math.min(this.strides[row + m]!, (m === REACH ? LONGER : STRIDE) / w);
    });
    this.led = list(model.stations * MODES);
    this.ledBefore = list(model.stations * MODES);
    this.holds = list(model.stations * MODES);
    this.bends = list(model.stations).fill(1);
    this.twists = list(model.stations).fill(1);
    this.gives = list(model.stations);
    this.bentBefore = list(model.stations * WAYS);
    this.at = list(rungs * 3);
    this.atBefore = list(rungs * 3);
    this.speed = list(rungs * 3);
    this.speedBefore = list(rungs * 3);
    this.through = list(rungs * 3);
    this.throughBefore = list(rungs * 3);
    this.swing = list(rungs * 3);
    this.strain = list(rungs);
    this.aim = list(rungs * 3);
    this.normal = list(rungs * 3);
    this.bias = list(rungs * 3);
    this.flow = list(rungs * 3);
    this.flowGain = list(rungs * 3);
    this.wetted = list(rungs);
    this.rub = list(rungs);
    this.restRun = list(rungs);
    this.restSize = list(rungs);
    this.outer = list(model.stations * ACROSS * 3);
    this.outerHeld = list(model.stations * ACROSS * 6);
    this.pushedHeld = list(model.stations * ACROSS * 6);
    this.thick = this.form.thick;
    this.squeezed = list(model.stations * ACROSS);
    this.squeezedHeld = list(model.stations * ACROSS);
    this.touched = list(rungs * 3);
    this.touchedHeld = list(rungs * 6);
    this.touchedWhole = list(rungs * 6);
    this.form.lay(this.u);
    this.form.laySheet();
    const { run } = this.form;
    for (let rung = 0; rung < rungs; rung++) {
      const p = rung * 3;
      this.restRun[rung] = (run[p]! ** 2 + run[p + 1]! ** 2 + run[p + 2]! ** 2) * model.natural[rung]! ** 2;
      this.restSize[rung] = this.form.standAt(p, NORMAL);
    }
  }

  /**
   * The shape that the muscles are told for the next step. `shapeAt(along, behind)`, at a place 0..1 along the root, whose rim lies
   * so much farther back along him (fin-form.ts): how the ray stands over its middle, and how much its rim curls up from there, rad;
   * a longer ray takes less of both (`takes`).
   * `levelled`: whether that middle is straight out from the body everywhere (0) or brings the rim onto one calm line (1). `reachAt(along)`: how far
   * the ray reaches out, the logarithm of how many times its relaxed length. Where something presses the fin they give way:
   * there they aim at how it lies, and take up the ripple again when they are free.
   */
  lead(shapeAt: (along: number, behind: number) => readonly [number, number], levelled: number, reachAt: (along: number) => number): void {
    const { along, behind, frame, sewn, level, takes, stations } = this.model;
    for (let q = 0; q < stations; q++) {
      const [rise, curl] = shapeAt(along[q]!, behind[q]!),
        gives = this.gives[q]!;
      this.led[q * MODES] = sewn[q]! * (takes[q]! * rise + levelled * level[q]! - frame[q * FRAME + 11]!);
      this.led[q * MODES + 1] = sewn[q]! * takes[q]! * curl;
      this.led[q * MODES + REACH] = sewn[q]! * reachAt(along[q]!);
      for (let m = 0; m < MODES; m++) this.led[q * MODES + m]! += gives * (this.bentBefore[q * WAYS + m]! - this.led[q * MODES + m]!);
    }
  }

  /** What it is bent to now is the shape in which he stands, and has stood until now. */
  standSo(): void {
    const { bent } = this.form,
      stands = this.holds.map((_, k) => bent[Math.floor(k / MODES) * WAYS + (k % MODES)]!);
    // the flesh would lie relaxed and pulls back
    this.holds.set(stands.map((x) => x * this.farther));
    this.bentBefore.set(bent);
    this.ledBefore.set(stands);
    this.strain.forEach((_, rung) => {
      this.strain[rung] = this.strainOf(rung);
    });
  }
  /** How far the flesh of a rung is drawn along the fin, as last laid. */
  private strainOf(rung: number): number {
    const { run } = this.form,
      p = rung * 3;
    return ((run[p]! ** 2 + run[p + 1]! ** 2 + run[p + 2]! ** 2) / this.restRun[rung]! - 1) / 2;
  }
  /** So many times as far the muscles have to aim as the flesh shall lie. */
  private get farther(): number {
    return 1 + this.flesh.acrossModulus / this.flesh.heldModulus;
  }
  /** When he has just been stood up, the inverse of `lead`: how far over the middle of its ray, rad, the rim stands at every place along the fin, 0 to 1; and how much that says, for where the fin is sewn to the body nothing stands freely. */
  rimStands(levelled: number): { readonly along: ArrayLike<number>; readonly over: Float64Array; readonly says: ArrayLike<number> } {
    const { along, frame, sewn, level, takes } = this.model;
    return {
      along,
      over: sewn.map((free, q) => {
        const stands = (this.holds[q * MODES]! + this.holds[q * MODES + 1]!) / this.farther;
        return (stands / Math.max(free, 0.1) - levelled * level[q]! + frame[q * FRAME + 11]!) / takes[q]!;
      }),
      says: sewn,
    };
  }
  /** After `lead`: the muscles hold so much of what is left of the shape in which he was stood up, 0 .. 1, that in the `first` step he stands just so. */
  keepStanding(much: number, first: boolean): void {
    const { led, holds } = this;
    for (let k = 0; k < holds.length; k++) {
      if (first) holds[k]! -= led[k]!;
      led[k]! += much * holds[k]!;
    }
  }

  /** What presses the fin, a moment ago, tells its muscles how much to give way: at once and some way to both sides, and they come back softly. `h`: how long that step was. */
  private giveWay(h: number): void {
    const { model, outer, points, gives, flesh, bends } = this,
      { stations, bend } = model,
      turned = new Float64Array(stations);
    for (let q = 0; q < stations; q++) {
      const root = q * ACROSS * 3;
      let moment = 0;
      for (let m = 1; m < ACROSS; m++) {
        const p = root + m * 3;
        moment +=
          Math.hypot(outer[p]!, outer[p + 1]!, outer[p + 2]!) *
          Math.hypot(points[p]! - points[root]!, points[p + 1]! - points[root + 1]!, points[p + 2]! - points[root + 2]!);
      }
      // so far that would turn the ray against its muscles, rad
      turned[q] = moment / (bend[q * 3]! * bends[q]! * (flesh.acrossModulus + flesh.heldModulus));
    }
    const back = Math.exp(-h / COMES_BACK),
      reach = Math.round(FEELS_AROUND * stations);
    for (let q = 0; q < stations; q++) {
      let feels = 0;
      for (let near = Math.max(0, q - reach); near <= Math.min(stations - 1, q + reach); near++)
        feels = Math.max(feels, (turned[near]! / (turned[near]! + FEELS)) * (1 - (Math.abs(near - q) / (reach + 1)) ** 2));
      gives[q] = Math.max(feels, gives[q]! * back);
    }
  }

  /** Flesh drawn long is thinner: a ray bends the more easily, and so does the fin along it. Told once a step, as it stands at its beginning; what the change stores or frees is work of the muscles. */
  private thin(): void {
    const { model, flesh, bends, twists, book } = this,
      { bent } = this.form;
    for (let q = 0; q < model.stations; q++) {
      const b = q * WAYS,
        long = bent[b + REACH]!,
        [bend, twist] = [Math.exp(-4 * long), Math.exp(-2 * long)];
      book.muscles +=
        ((bend - bends[q]!) *
          flesh.acrossModulus *
          (square(model.bend, q, bent[b]!, bent[b + 1]!) +
            2 *
              flesh.touch *
              model.bend[q * 3]! *
              (wideAt(model.room, q) * this.form.used[q * TOUCH]! + 2 * model.room[q * ROOM]! ** 2 * this.form.used[q * TOUCH + 4]!)) +
          (twist - twists[q]!) * flesh.alongModulus * square(model.twist, q, bent[b + MODES]!, bent[b + MODES + 1]!)) /
        2;
      bends[q] = bend;
      twists[q] = twist;
    }
  }

  layTried(): void {
    this.form.lay(this.tried);
    this.form.laySheet();
  }

  /** Stands still at `pose` as it is bent now. */
  settle(pose: Pose): void {
    this.form.lay(this.u);
    for (let p = 0; p < this.at.length; p += 3) toWorld(pose, this.form.place, p, this.at, p);
    this.atBefore.set(this.at);
  }

  get memory(): readonly Float64Array[] {
    return [
      this.u,
      this.uBefore,
      this.at,
      this.atBefore,
      this.speed,
      this.speedBefore,
      this.through,
      this.throughBefore,
      this.strain,
      this.bentBefore,
      this.ledBefore,
      this.gives,
      this.bends,
      this.twists,
      this.holds,
    ];
  }

  /** What presses that sheet, told by the rungs: what presses the rim presses the last rung more than once and lifts the one before. */
  private feelSheet(): void {
    const { outer, touched } = this,
      helds = [
        [this.outerHeld, this.touchedHeld],
        [this.pushedHeld, this.touchedWhole],
      ] as const;
    for (let q = 0; q < this.model.stations; q++) {
      const from = q * ACROSS,
        to = q * RUNGS,
        rim = from + RUNGS;
      for (let k = 0; k < RUNGS * 3; k++) touched[to * 3 + k] = outer[from * 3 + k]!;
      for (const [held, told] of helds) for (let k = 0; k < RUNGS * 6; k++) told[to * 6 + k] = held[from * 6 + k]!;
      for (const [rung, share] of [
        [to + RUNGS - 1, 1 + TO_THE_RIM],
        [to + RUNGS - 2, -TO_THE_RIM],
      ] as const) {
        for (let axis = 0; axis < 3; axis++) touched[rung * 3 + axis]! += share * outer[rim * 3 + axis]!;
        for (const [held, told] of helds) for (let k = 0; k < 6; k++) told[rung * 6 + k]! += Math.abs(share) * held[rim * 6 + k]!;
      }
    }
  }

  // --- one step ------------------------------------------------------------------------------------

  /**
   * What is known before the balance. Speeds and their changes are taken backward over two steps, so
   * from the last two places it is known where a rung would be without forces; and how the fin will
   * stand in the water is taken from where it is about to be.
   */
  prepare({ now: near, one, two, on }: Stride, pose: Pose, around: Around): void {
    const { speed: FLOW, gain } = around;
    const { model, at, atBefore, speed, speedBefore, aim, normal, bias, wetted, rub, water, swing } = this,
      { wider } = this.form;
    this.form.lay(this.u);
    this.thin();
    this.form.lay(this.tried);
    for (let rung = 0; rung < model.stations * RUNGS; rung++) {
      const p = rung * 3;
      wetted[rung] = (this.form.standAt(p, NORMAL) / this.restSize[rung]!) * wider[rung]! * model.area[rung]!;
      turned(pose, NORMAL, 0, normal, p);
      around.ask(at[p]!, at[p + 1]!, at[p + 2]!);
      let past = 0;
      for (let axis = 0; axis < 3; axis++) {
        this.flow[p + axis] = FLOW[axis]!;
        this.flowGain[p + axis] = gain[axis]!;
        const known = one * at[p + axis]! + two * atBefore[p + axis]!,
          change = one * speed[p + axis]! + two * speedBefore[p + axis]!;
        aim[p + axis] = (gain[axis]! / this.flesh.density - near * known - change) / (near * near);
        bias[p + axis] = known - FLOW[axis]!;
        past += (speed[p + axis]! - FLOW[axis]!) ** 2;
      }
      // friction is taken with the speed the rung had: it is small, and the sum stays one of squares
      rub[rung] = water.dragAlong * Math.sqrt(past) * wetted[rung]!;
      // the energy of the carried water pulls the normal toward the way the sheet goes
      let through = 0;
      for (let axis = 0; axis < 3; axis++) {
        VELOCITY[axis] = speed[p + axis]! + on * (speed[p + axis]! - speedBefore[p + axis]!) - FLOW[axis]!;
        through += VELOCITY[axis]! * normal[p + axis]!;
      }
      for (let axis = 0; axis < 3; axis++) swing[p + axis] = -model.carried[rung]! * model.area[rung]! * through * VELOCITY[axis]!;
    }
  }

  sum({ h, now: near, one, two }: Stride, pose: Pose, by?: OnShared, withCurvature = false): number {
    const { model, flesh, water, slope, stiff, mixed, bentBefore, normal, aim, bias, wetted, rub, swing } = this,
      { bent, gain, veer, used, place, run, cross, goes, bends, veers } = this.form,
      withSlope = by !== undefined,
      slopeOnly = !withCurvature;
    const { room, stations, knot, weight, weightSlope, area, thickness, carried, bend, twist, sewn, sewnSlope, drawn, sheared, slims } =
        model,
      rows = this.u.length;
    const lag = flesh.lagScaledS / h,
      F = LOCAL_FORCE,
      S = LOCAL_STIFF;
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = pose.turn as unknown as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    let total = 0;
    if (withSlope) {
      slope.fill(0);
      this.feelSheet();
    }
    if (withSlope && !slopeOnly) {
      stiff.fill(0);
      mixed.fill(0);
    }
    for (let q = 0; q < stations; q++) {
      F.fill(0);
      S.fill(0); // by turn, curl, reach and their changes along the fin
      WITH_BODY.fill(0); // turn, curl and reach against the shared nine
      for (let m = 0; m < RUNGS; m++) {
        const rung = q * RUNGS + m,
          p = rung * 3,
          g = rung * MODES * 3,
          held6 = rung * 6,
          t = thickness[rung]!,
          dA = area[rung]!,
          wet = wetted[rung]!;
        // water and inertia hang on where the rung is in the world; all of it is told in the axes of the body
        const px = place[p]!,
          py = place[p + 1]!,
          pz = place[p + 2]!,
          n0 = normal[p]!,
          n1 = normal[p + 1]!,
          n2 = normal[p + 2]!,
          nx = r0 * n0 + r3 * n1 + r6 * n2,
          ny = r1 * n0 + r4 * n1 + r7 * n2,
          nz = r2 * n0 + r5 * n1 + r8 * n2;
        const w0 = pose.place[0]! + r0 * px + r1 * py + r2 * pz,
          w1 = pose.place[1]! + r3 * px + r4 * py + r5 * pz,
          w2 = pose.place[2]! + r6 * px + r7 * py + r8 * pz;
        const o0 = w0 - aim[p]!,
          o1 = w1 - aim[p + 1]!,
          o2 = w2 - aim[p + 2]!,
          v0 = near * w0 + bias[p]!,
          v1 = near * w1 + bias[p + 1]!,
          v2 = near * w2 + bias[p + 2]!;
        const heavy = flesh.density * t * dA * near * near,
          ox = r0 * o0 + r3 * o1 + r6 * o2,
          oy = r1 * o0 + r4 * o1 + r7 * o2,
          oz = r2 * o0 + r5 * o1 + r8 * o2;
        const vx = r0 * v0 + r3 * v1 + r6 * v2,
          vy = r1 * v0 + r4 * v1 + r7 * v2,
          vz = r2 * v0 + r5 * v1 + r8 * v2,
          through = v0 * n0 + v1 * n1 + v2 * n2;
        const drag = water.dragAcross * wet,
          taken = carried[rung]! * dA,
          rubbed = rub[rung]!,
          fast = Math.abs(through);
        const b0 = one * this.through[p]! + two * this.throughBefore[p]!,
          b1 = one * this.through[p + 1]! + two * this.throughBefore[p + 1]!,
          b2 = one * this.through[p + 2]! + two * this.throughBefore[p + 2]!;
        const slip = vx * vx + vy * vy + vz * vz - through * through;
        total +=
          (heavy * (ox * ox + oy * oy + oz * oz)) / 2 +
          ((drag * fast ** 3) / 6 + taken * ((near * through * through) / 2 + b0 * v0 + b1 * v1 + b2 * v2) + (rubbed * slip) / 2) / near;
        // the normal as the sheet stands now, and what pulls it
        const size = this.form.standAt(p, NORMAL),
          mx = NORMAL[0]!,
          my = NORMAL[1]!,
          mz = NORMAL[2]!,
          s0 = swing[p]!,
          s1 = swing[p + 1]!,
          s2 = swing[p + 2]!,
          ax = r0 * s0 + r3 * s1 + r6 * s2,
          ay = r1 * s0 + r4 * s1 + r7 * s2,
          az = r2 * s0 + r5 * s1 + r8 * s2,
          along = ax * mx + ay * my + az * mz;
        total += along;
        // stretch along the fin
        const rx = run[p]!,
          ry = run[p + 1]!,
          rz = run[p + 2]!,
          rest = this.restRun[rung]!,
          strain = ((rx * rx + ry * ry + rz * rz) / rest - 1) / 2;
        const soft = flesh.alongModulus * t * dA,
          change = strain - this.strain[rung]!,
          grown = Math.exp(flesh.firmness * strain);
        total += soft * ((grown - 1 - flesh.firmness * strain) / flesh.firmness ** 2 + (lag * change * change) / 2);
        if (!withSlope) continue;
        const press = (drag * fast * through) / 2 + taken * near * through - rubbed * through;
        const fx = heavy * ox + press * nx + rubbed * vx + taken * (r0 * b0 + r3 * b1 + r6 * b2),
          fy = heavy * oy + press * ny + rubbed * vy + taken * (r1 * b0 + r4 * b1 + r7 * b2),
          fz = heavy * oz + press * nz + rubbed * vz + taken * (r2 * b0 + r5 * b1 + r8 * b2);
        const held = heavy + rubbed * near,
          across = (drag * fast + taken * near - rubbed) * near;
        const cx = py * nz - pz * ny,
          cy = pz * nx - px * nz,
          cz = px * ny - py * nx;
        push(by, px, py, pz, fx, fy, fz);
        couple(by, my * az - mz * ay, mz * ax - mx * az, mx * ay - my * ax, false);
        const T = this.touchedWhole,
          pushed = !slopeOnly && T[held6]! + T[held6 + 2]! + T[held6 + 5]! > 0;
        if (!slopeOnly) hold(by, held, across, px, py, pz, nx, ny, nz);
        if (pushed) holdBy(by, T, held6, px, py, pz);
        const stress = soft * ((grown - 1) / flesh.firmness + lag * change),
          firm = soft * (grown + lag),
          taut = Math.max(stress, 0) / rest;
        for (let d = 0; d < WAYS; d++) {
          const from = d < MODES ? bends : goes,
            i = g + (d % MODES) * 3;
          RUN_BY[d * 3] = from[i]!;
          RUN_BY[d * 3 + 1] = from[i + 1]!;
          RUN_BY[d * 3 + 2] = from[i + 2]!;
          STRAIN_BY[d] = (rx * from[i]! + ry * from[i + 1]! + rz * from[i + 2]!) / rest;
        }
        // a pull on the normal turns the two directions of the sheet: along the fin (by all six numbers) and along the ray (by turn and curl)
        const ex = (ax - along * mx) / size,
          ey = (ay - along * my) / size,
          ez = (az - along * mz) / size,
          kx = cross[p]!,
          ky = cross[p + 1]!,
          kz = cross[p + 2]!;
        const lx = ky * ez - kz * ey,
          ly = kz * ex - kx * ez,
          lz = kx * ey - ky * ex,
          qx = ey * rz - ez * ry,
          qy = ez * rx - ex * rz,
          qz = ex * ry - ey * rx;
        for (let d = 0; d < 2; d++) {
          const i = held6 + d * 3;
          F[d]! += veers[i]! * qx + veers[i + 1]! * qy + veers[i + 2]! * qz;
        }
        for (let d = 0; d < WAYS; d++) {
          F[d]! += stress * STRAIN_BY[d]! + RUN_BY[d * 3]! * lx + RUN_BY[d * 3 + 1]! * ly + RUN_BY[d * 3 + 2]! * lz;
          if (!slopeOnly)
            for (let e = 0; e <= d; e++)
              S[d * WAYS + e]! +=
                firm * STRAIN_BY[d]! * STRAIN_BY[e]! +
                taut *
                  (RUN_BY[d * 3]! * RUN_BY[e * 3]! + RUN_BY[d * 3 + 1]! * RUN_BY[e * 3 + 1]! + RUN_BY[d * 3 + 2]! * RUN_BY[e * 3 + 2]!);
        }
        const tx = this.touched[p]!,
          ty = this.touched[p + 1]!,
          tz = this.touched[p + 2]!,
          H = this.touchedHeld,
          o = rung * 6;
        for (let d = 0; d < MODES; d++) {
          const i = g + d * 3,
            dx = goes[i]!,
            dy = goes[i + 1]!,
            dz = goes[i + 2]!,
            dn = dx * nx + dy * ny + dz * nz;
          F[d]! += (fx + tx) * dx + (fy + ty) * dy + (fz + tz) * dz;
          if (!slopeOnly) {
            const k = d * 6,
              turnsWith = across * dn;
            WITH_BODY[k]! += held * dx + turnsWith * nx;
            WITH_BODY[k + 1]! += held * dy + turnsWith * ny;
            WITH_BODY[k + 2]! += held * dz + turnsWith * nz;
            WITH_BODY[k + 3]! += held * (py * dz - pz * dy) + turnsWith * cx;
            WITH_BODY[k + 4]! += held * (pz * dx - px * dz) + turnsWith * cy;
            WITH_BODY[k + 5]! += held * (px * dy - py * dx) + turnsWith * cz;
            if (pushed) {
              const tx = T[held6]! * dx + T[held6 + 1]! * dy + T[held6 + 3]! * dz,
                ty = T[held6 + 1]! * dx + T[held6 + 2]! * dy + T[held6 + 4]! * dz,
                tz = T[held6 + 3]! * dx + T[held6 + 4]! * dy + T[held6 + 5]! * dz;
              WITH_BODY[k]! += tx;
              WITH_BODY[k + 1]! += ty;
              WITH_BODY[k + 2]! += tz;
              WITH_BODY[k + 3]! += py * tz - pz * ty;
              WITH_BODY[k + 4]! += pz * tx - px * tz;
              WITH_BODY[k + 5]! += px * ty - py * tx;
            }
          }
          // held by its water and weight, and by what it touches
          const hx = held * dx + H[o]! * dx + H[o + 1]! * dy + H[o + 3]! * dz,
            hy = held * dy + H[o + 1]! * dx + H[o + 2]! * dy + H[o + 4]! * dz,
            hz = held * dz + H[o + 3]! * dx + H[o + 4]! * dy + H[o + 5]! * dz;
          if (!slopeOnly)
            for (let e = 0; e <= d; e++) {
              const j = g + e * 3;
              S[d * WAYS + e]! +=
                hx * goes[j]! +
                hy * goes[j + 1]! +
                hz * goes[j + 2]! +
                across * dn * (goes[j]! * nx + goes[j + 1]! * ny + goes[j + 2]! * nz);
            }
        }
      }
      // bending of the ray, twist along the fin, muscles
      const b = q * WAYS,
        turn = bent[b]!,
        curl = bent[b + 1]!,
        long = bent[b + REACH]!,
        turnS = bent[b + MODES]!,
        curlS = bent[b + MODES + 1]!,
        longS = bent[b + MODES + REACH]!,
        dT = turn - bentBefore[b]!,
        dC = curl - bentBefore[b + 1]!,
        dL = long - bentBefore[b + REACH]!;
      const across = flesh.acrossModulus * this.bends[q]!,
        alongFin = flesh.alongModulus * this.twists[q]!,
        tt = bend[q * 3]! * across,
        tc = bend[q * 3 + 1]! * across,
        cc = bend[q * 3 + 2]! * across;
      const st = twist[q * 3]! * alongFin,
        sc = twist[q * 3 + 1]! * alongFin,
        sk = twist[q * 3 + 2]! * alongFin;
      const offT = turn - this.led[q * MODES]!,
        offC = curl - this.led[q * MODES + 1]!,
        offL = long - this.led[q * MODES + REACH]!,
        holds = flesh.heldModulus / flesh.acrossModulus,
        onTurn = holds * (tt * offT + tc * offC),
        onCurl = holds * (tc * offT + cc * offC);
      // a sheet that keeps its volume: drawn l times as long it stores a sixth of its modulus times (l - 1/l)^2
      const volume = (2 / 3) * drawn[q]!,
        soft = volume * flesh.acrossModulus,
        held = volume * flesh.heldModulus,
        shear = (sheared[q]! * flesh.alongModulus) / 3;
      total +=
        (tt * turn * turn +
          2 * tc * turn * curl +
          cc * curl * curl +
          lag * (tt * dT * dT + 2 * tc * dT * dC + cc * dC * dC) +
          st * turnS * turnS +
          2 * sc * turnS * curlS +
          sk * curlS * curlS +
          onTurn * offT +
          onCurl * offC) /
          2 +
        soft * (Math.sinh(long) ** 2 + lag * dL * dL) +
        held * Math.sinh(offL) ** 2 +
        (shear * longS * longS) / 2 +
        flesh.touch * tt * (wideAt(room, q) * used[q * TOUCH]! + 2 * room[q * ROOM]! ** 2 * used[q * TOUCH + 4]!);
      if (!withSlope) continue;
      F[0]! += tt * (turn + lag * dT) + tc * (curl + lag * dC) + onTurn;
      F[1]! += tc * (turn + lag * dT) + cc * (curl + lag * dC) + onCurl;
      F[REACH]! += soft * (Math.sinh(2 * long) + 2 * lag * dL) + held * Math.sinh(2 * offL);
      // what presses the sheet thinner lets its ray reach out
      for (let m = q * ACROSS; m < (q + 1) * ACROSS; m++) {
        F[REACH]! -= slims[m]! * this.squeezed[m]!;
        S[at(REACH, REACH)]! += slims[m]! ** 2 * this.squeezedHeld[m]!;
      }
      F[MODES]! += st * turnS + sc * curlS;
      F[MODES + 1]! += sc * turnS + sk * curlS;
      F[MODES + REACH]! += shear * longS;
      S[at(0, 0)]! += tt * (1 + lag + holds);
      S[at(1, 0)]! += tc * (1 + lag + holds);
      S[at(1, 1)]! += cc * (1 + lag + holds);
      S[at(REACH, REACH)]! += 2 * soft * (Math.cosh(2 * long) + lag) + 2 * held * Math.cosh(2 * offL);
      S[at(MODES, MODES)]! += st;
      S[at(MODES + 1, MODES)]! += sc;
      S[at(MODES + 1, MODES + 1)]! += sk;
      S[at(MODES + REACH, MODES + REACH)]! += shear;
      // from turn, curl, reach and their changes to the splines
      const z = q * 6,
        v = q * TOUCH;
      BY_KNOT.fill(0);
      for (let i = 0; i < NEAR; i++) {
        const w = weight[q * NEAR + i]!,
          wS = weightSlope[q * NEAR + i]!,
          k = i * MODES * WAYS;
        BY_KNOT[k] = gain[z]! * w;
        BY_KNOT[k + MODES] = gain[z + 3]! * w + gain[z]! * wS;
        BY_KNOT[k + WAYS] = gain[z + 1]! * w;
        BY_KNOT[k + WAYS + 1] = gain[z + 2]! * w;
        BY_KNOT[k + WAYS + MODES] = gain[z + 4]! * w + gain[z + 1]! * wS;
        BY_KNOT[k + WAYS + MODES + 1] = gain[z + 5]! * w + gain[z + 2]! * wS;
        BY_KNOT[k + REACH * WAYS + REACH] = sewn[q]! * w;
        BY_KNOT[k + REACH * WAYS + MODES + REACH] = sewnSlope[q]! * w + sewn[q]! * wS;
      }
      const firmT = flesh.touch * tt * wideAt(room, q),
        firmC = flesh.touch * tt * 2 * room[q * ROOM]! ** 2;
      // by the splines of turn and curl alone: what flesh that lies on the body presses back; and near the end of its room a ray
      // gives way less and less: what pushes it there holds it as well
      OWN_SLOPE[0] = firmT * used[v + 1]!;
      OWN_SLOPE[1] = firmT * used[v + 3]! + firmC * used[v + 5]!;
      OWN_HELD[0] = firmT * used[v + 2]! + Math.max(0, F[0]! * veer[q * 2]!);
      OWN_HELD[1] = firmC * (1 - used[v + 5]! ** 2) + Math.max(0, F[1]! * veer[q * 2 + 1]!);
      for (let i = 0; i < LOCAL; i++) {
        const row = knot[q]! * MODES + i,
          k = i * WAYS,
          mode = i % MODES,
          own = weight[q * NEAR + (i - mode) / MODES]!;
        let sloped = own * OWN_SLOPE[mode]!;
        for (let d = 0; d < WAYS; d++) sloped += BY_KNOT[k + d]! * F[d]!;
        slope[row]! += sloped;
        if (slopeOnly) continue;
        for (let c = 0; c < 6; c++)
          mixed[row * SHARED + c]! +=
            BY_KNOT[k]! * WITH_BODY[c]! + BY_KNOT[k + 1]! * WITH_BODY[6 + c]! + BY_KNOT[k + REACH]! * WITH_BODY[12 + c]!;
        for (let d = 0; d < WAYS; d++) {
          let sum = 0;
          for (let e = 0; e < WAYS; e++) sum += S[e <= d ? d * WAYS + e : e * WAYS + d]! * BY_KNOT[k + e]!;
          HELD[d] = sum;
        }
        for (let j = 0; j <= i; j++) {
          const m = j * WAYS;
          let sum = j % MODES === mode ? own * weight[q * NEAR + (j - mode) / MODES]! * OWN_HELD[mode]! : 0;
          for (let d = 0; d < WAYS; d++) sum += HELD[d]! * BY_KNOT[m + d]!;
          stiff[row * rows + knot[q]! * MODES + j]! += sum;
        }
      }
    }
    if (withSlope && !slopeOnly) for (let row = 0; row < rows; row++) stiff[row * rows + row]! += TINY;
    return total;
  }

  /** The step is done: the book, and what the next one starts from. */
  close({ h, now: near, one, two }: Stride, pose: Pose, around: Around): void {
    const { model, flesh, water, book, at, atBefore, speed, speedBefore, through, throughBefore, normal, wetted, rub, bentBefore, flow, flowGain } = this,
      { bent } = this.form;
    book.stored = 0;
    this.largestStrain = 0;
    this.form.lay(this.tried);
    for (let rung = 0; rung < model.stations * RUNGS; rung++) {
      const p = rung * 3,
        dA = model.area[rung]!,
        t = model.thickness[rung]!,
        mass = flesh.density * t * dA;
      toWorld(pose, this.form.place, p, HERE, 0);
      let cross = 0,
        past = 0,
        own = 0;
      for (let axis = 0; axis < 3; axis++) {
        const v = near * HERE[axis]! + one * at[p + axis]! + two * atBefore[p + axis]!,
          f = flow[p + axis]!;
        VELOCITY[axis] = v;
        cross += (v - f) * normal[p + axis]!;
        past += (v - f) ** 2;
        own += v * v;
      }
      const drag = (water.dragAcross * wetted[rung]! * Math.abs(cross) * cross) / 2,
        taken = model.carried[rung]! * dA;
      const rubbed = rub[rung]!;
      for (let axis = 0; axis < 3; axis++) {
        const n = normal[p + axis]!,
          f = flow[p + axis]!,
          g = flowGain[p + axis]!,
          carried = near * cross * n + one * through[p + axis]! + two * throughBefore[p + axis]!;
        book.wind +=
          t * dA * g * (HERE[axis]! - at[p + axis]!) -
          (drag * n + taken * carried + rubbed * (VELOCITY[axis]! - f - cross * n)) * f * h;
        throughBefore[p + axis] = through[p + axis]!;
        through[p + axis] = cross * n;
      }
      book.heatInWater += (drag * cross + rubbed * (past - cross * cross)) * h;
      const strain = this.strainOf(rung),
        soft = flesh.alongModulus * t * dA;
      book.heatInFlesh += ((soft * flesh.lagScaledS) / h) * (strain - this.strain[rung]!) ** 2;
      book.stored +=
        (soft * (Math.exp(flesh.firmness * strain) - 1 - flesh.firmness * strain)) / flesh.firmness ** 2 +
        (mass * own + taken * cross * cross) / 2;
      this.strain[rung] = strain;
      this.largestStrain = Math.max(this.largestStrain, strain);
      for (let axis = 0; axis < 3; axis++) {
        speedBefore[p + axis] = speed[p + axis]!;
        speed[p + axis] = VELOCITY[axis]!;
        atBefore[p + axis] = at[p + axis]!;
        at[p + axis] = HERE[axis]!;
      }
    }
    const { led, ledBefore } = this,
      { room } = model,
      { used } = this.form;
    for (let q = 0; q < model.stations; q++) {
      const b = q * WAYS,
        l = q * MODES,
        dT = bent[b]! - bentBefore[b]!,
        dC = bent[b + 1]! - bentBefore[b + 1]!,
        dL = bent[b + REACH]! - bentBefore[b + REACH]!,
        offT = bent[b]! - led[l]!,
        offC = bent[b + 1]! - led[l + 1]!,
        offL = bent[b + REACH]! - led[l + REACH]!,
        across = flesh.acrossModulus * this.bends[q]!,
        held = flesh.heldModulus * this.bends[q]!,
        volume = (2 / 3) * model.drawn[q]!;
      book.stored +=
        flesh.touch * across * model.bend[q * 3]! * (wideAt(room, q) * used[q * TOUCH]! + 2 * room[q * ROOM]! ** 2 * used[q * TOUCH + 4]!) +
        (across * square(model.bend, q, bent[b]!, bent[b + 1]!) +
          flesh.alongModulus * this.twists[q]! * square(model.twist, q, bent[b + MODES]!, bent[b + MODES + 1]!)) /
          2 +
        volume * flesh.acrossModulus * Math.sinh(bent[b + REACH]!) ** 2 +
        (model.sheared[q]! * flesh.alongModulus * bent[b + MODES + REACH]! ** 2) / 6;
      book.heatInFlesh += (flesh.lagScaledS / h) * (across * square(model.bend, q, dT, dC) + 2 * volume * flesh.acrossModulus * dL * dL);
      // the muscles pull the flesh toward the shape that they are told, and that is their work: halfway through the step
      const midT = offT - (dT - (led[l]! - ledBefore[l]!)) / 2,
        midC = offC - (dC - (led[l + 1]! - ledBefore[l + 1]!)) / 2,
        midL = offL - (dL - (led[l + REACH]! - ledBefore[l + REACH]!)) / 2,
        t = q * 3;
      book.muscles -=
        held * (model.bend[t]! * midT * dT + model.bend[t + 1]! * (midT * dC + midC * dT) + model.bend[t + 2]! * midC * dC) +
        volume * flesh.heldModulus * Math.sinh(2 * midL) * dL;
    }
    this.giveWay(h);
    bentBefore.set(bent);
    ledBefore.set(led);
    this.uBefore.set(this.u);
    this.u.set(this.tried);
  }
}

/** Which of the three numbers of a place is its reach. */
const REACH = 2;
/** A quadratic form told by three numbers a station: of turn and curl, or of their changes. */
const square = (list: Float64Array, q: number, x: number, y: number): number =>
  list[q * 3]! * x * x + 2 * list[q * 3 + 1]! * x * y + list[q * 3 + 2]! * y * y;
/** Row and column of the curvature at a station. */
const at = (row: number, column: number): number => row * WAYS + column;
/**
 * The reflex of a fin that touches something: where that would turn a ray by so much against its muscles, rad, they give way
 * by half; so do their neighbors, fading over this share of the fin to both sides; free again they come back within so many
 * scaled s.
 */
const FEELS = 0.04,
  FEELS_AROUND = 0.12,
  COMES_BACK = 0.6;
/** Turn and curl end like 1 / (1 + exp(-u)): that is even over so much of u. */
const STRIDE = 2;
/** So much longer or shorter a ray gets in one try, as a logarithm. */
const LONGER = 0.12;
/** Keeps the balance solvable where a knot moves nothing, at the sewn ends; far below every real stiffness. */
const TINY = 1e-13;
const NORMAL = new Float64Array(3),
  VELOCITY = new Float64Array(3),
  HERE = new Float64Array(3),
  WITH_BODY = new Float64Array(MODES * 6);
const LOCAL_FORCE = new Float64Array(WAYS),
  LOCAL_STIFF = new Float64Array(WAYS * WAYS),
  RUN_BY = new Float64Array(WAYS * 3),
  STRAIN_BY = new Float64Array(WAYS),
  BY_KNOT = new Float64Array(LOCAL * WAYS),
  HELD = new Float64Array(WAYS),
  OWN_SLOPE = new Float64Array(MODES),
  OWN_HELD = new Float64Array(MODES);
