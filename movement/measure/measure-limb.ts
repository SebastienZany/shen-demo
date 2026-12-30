/**
 * Owns: the LimbModel of every soft limb and the skin that rides on it, worked back out of the sculpture: which skin belongs
 *   to a limb, where every point of it lies on the relaxed limb (limb-form.ts), how it grows out of the body. Arms, feelers
 *   and whiskers are what their flesh makes them, and the left one is the mirror of the right; the short ones, claws and
 *   tendrils, keep the form he gave them.
 * Does not own: the line through the sculpted limb (limb-line.ts), how a limb bends (../src/limb.ts), what leads it.
 */
import { Chain, type LimbModel } from '../src/chain.ts';
import { CaughtLimb, STEPS } from './caught.ts';
import { farFrom, netOf } from './flat.ts';
import type { Swims } from '../src/limb-nerve.ts';
import { laySkin, type LimbSkin } from '../src/limb-skin.ts';
import { lieTogether, relaxedOf, taperAt, type Lies, type Relaxed } from './limb-form.ts';
import { middleLine } from './limb-line.ts';
import { BODY_M, natural } from './measure.ts';
import { letterOf, type Flank, type Sculpture } from './sculpture.ts';
import { shortLimbs } from './short-limbs.ts';
import { SIDES } from '../src/skins.ts';
import { spline } from '../src/surface.ts';
import { cross, dot, plus, smooth, unit, type Vec } from '../src/vec.ts';

export interface LimbPlan {
  readonly limb: string;
  readonly side: Flank;
  readonly pieces: number;
  readonly knots: number;
  readonly swims: Swims;
  /** Whether its form is its own, as he carved it: that of a short one is; else curl and thickness belong to the moment, and the left one is the same limb as the right. */
  readonly keeps: boolean;
}
/** All soft limbs: how many pieces each is told by, and how many numbers say how it bends and stretches. */
export const LIMBS: readonly LimbPlan[] = [
  ...(['left', 'right'] as const).flatMap((side) => [
    ...['arm1', 'arm2', 'arm3', 'arm4'].map((limb) => ({ limb, side, pieces: 26, knots: 7, swims: 'ahead' as const, keeps: false })),
    { limb: 'feeler', side, pieces: 40, knots: 10, swims: 'free' as const, keeps: false },
    { limb: 'whisker', side, pieces: 32, knots: 8, swims: 'bowed' as const, keeps: false },
  ]),
  ...shortLimbs.map(({ limb, side, swims }) => ({ limb, side, pieces: 10, knots: 5, swims, keeps: true })),
];

/** Over so many times half its thickness the bend of a limb fades in: there it grows out of the body. Its skin goes over from that of the body in so many, along the skin from the seam. */
const GROWS_OUT = 2,
  SEAM_FADES = 2.5;
/** A short limb begins where it already stands free of what it grows from: so much of that is enough. */
const STANDS_FREE = 0.5;
/** A joint can turn as far as the flesh beside it is not squeezed to nothing; and at least so many times as far as it is carved. */
const TIGHTEST = 1,
  BEYOND_CARVED = 1.25;
/** Two limbs of a pair begin alike within this share of their line. */
const BEGINS_WITHIN = 0.25;
/** What lies farther apart on the skin than so, m, is told by places between: twice as far as his points lie elsewhere. */
const TOLD_M = 2.6;
/** So often a line is moved into the middle of its skin. */
const CENTERS = 8;
/**
 * The line of a short limb, which may be as thick as it is long, is evened out instead: until it ends within so much of the tip, m,
 * and no edge of its skin would grow longer than so many times if the limb were pulled straight. Where the line bends about as
 * sharply as the limb is thick, neighbors on the skin hang on places far apart, and every movement tears at them. An edge
 * shorter than so, m, says nothing. Every round evens so many times as much as the one before; a line that needs more of them
 * than so is none.
 */
const REACHES = 0.5,
  STRETCHES = 2,
  SHORTEST = 0.5,
  EVENS_MORE = 1.4,
  EVENED = 16;
/** So often the places of a skin on its limb are bettered. */
const FITS = 12;

const nameOf = ({ limb, side }: Pick<LimbPlan, 'limb' | 'side'>): RegExp => new RegExp(`^(?:DEF_)?${limb}_\\d+_${letterOf(side)}$`);

const owners = new WeakMap<Sculpture, Int8Array>();
/** For every point the one limb that carries it: that with the greatest share; -1 where no limb has a share worth naming. */
export function ownersOf(body: Sculpture): Int8Array {
  const known =
    owners.get(body) ??
    ownersBy(
      body,
      LIMBS.map((plan) => (joint) => nameOf(plan).test(joint)),
    );
  owners.set(body, known);
  return known;
}

/** The same for any parts of the old rig, told by which joints are theirs. */
export function ownersBy(body: Sculpture, parts: readonly ((joint: string) => boolean)[]): Int8Array {
  const owner = new Int8Array(body.position.length / 3).fill(-1),
    most = new Float32Array(owner.length).fill(0.05);
  parts.forEach((isIts, k) => {
    body.shareOf(isIts).forEach((share, p) => {
      if (share > most[p]!) {
        most[p] = share;
        owner[p] = k;
      }
    });
  });
  closeHoles(body, owner, parts.length);
  return owner;
}

/** So many points at most are a hole in a limb's skin, and not the body. */
const HOLE = 400;
/** Skin that lies all around in that of one limb belongs to it, whatever the old joints say. */
function closeHoles({ triangles, weld }: Sculpture, owner: Int8Array, parts: number): void {
  const near: number[][] = [];
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [a, b] = [triangles[t + e]!, triangles[t + ((e + 1) % 3)]!];
      (near[a] ??= []).push(b);
      (near[b] ??= []).push(a);
    }
  for (let which = 0; which < parts; which++) {
    const seen = new Set<number>();
    near.forEach((list, p) => {
      if (owner[p] === which || seen.has(p) || !list.some((q) => owner[q] === which)) return;
      // all that hangs together with it outside the limb
      const patch = [p];
      seen.add(p);
      for (let k = 0; k < patch.length && patch.length <= HOLE; k++)
        for (const q of near[patch[k]!]!)
          if (owner[q] !== which && !seen.has(q)) {
            seen.add(q);
            patch.push(q);
          }
      if (patch.length <= HOLE) for (const q of patch) owner[q] = which;
    });
  }
  weld.forEach((first, p) => {
    owner[p] = owner[first]!;
  });
}

const indexOf = ({ limb, side }: Pick<LimbPlan, 'limb' | 'side'>): number =>
  LIMBS.findIndex((one) => one.limb === limb && one.side === side);
/** The limb on his other flank; one in the middle is its own. */
const twinOf = ({ limb, side }: LimbPlan): number =>
  indexOf({ limb, side: ({ left: 'right', right: 'left', middle: 'middle' } as const)[side] });
const mirrored = ([x, y, z]: Vec): Vec => [-x, y, z];

/** The points of a limb. */
const ownOf = (body: Sculpture, which: number): readonly number[] => {
  const owner = ownersOf(body);
  return [...owner.keys()].filter((p) => owner[p] === which);
};

/** The part of a line from its place nearest to `at`, near its beginning, on to its end, by as many steps. */
function lineFrom(line: readonly Vec[], at: Vec): readonly Vec[] {
  const apart = line.slice(0, Math.round(STEPS * BEGINS_WITHIN)).map((x) => Math.hypot(...plus(x, at, -1))),
    begins = apart.indexOf(Math.min(...apart));
  return line.map((_, k) => {
    const x = begins + (k * (STEPS - begins)) / STEPS,
      i = Math.min(Math.floor(x), STEPS - 1);
    return plus(line[i]!, plus(line[i + 1]!, line[i]!, -1), x - i);
  });
}

/** A skin whose limbs are measured: the points of the one that carries them, and which limb owns each (LIMBS; -1: none). */
export interface LimbSource {
  readonly points: ArrayLike<number>;
  readonly triangles: Uint32Array;
  readonly owner: ArrayLike<number>;
}
export const sourceOf = (body: Sculpture): LimbSource => ({ points: body.sculpted, triangles: body.triangles, owner: ownersOf(body) });

/** All limbs in the moment in which he caught them: their lines begin where the rings of skin are whole, and those of a pair where the later one does. */
export function catchLimbs({ points, triangles, owner }: LimbSource): readonly CaughtLimb[] {
  const own = LIMBS.map((): number[] => []),
    faces = LIMBS.map((): number[] => []);
  for (let p = 0; p < owner.length; p++) if (owner[p]! >= 0) own[owner[p]!]!.push(p);
  for (let t = 0; t < triangles.length; t += 3)
    for (const which of new Set([owner[triangles[t]!]!, owner[triangles[t + 1]!]!, owner[triangles[t + 2]!]!]))
      if (which >= 0) faces[which]!.push(triangles[t]!, triangles[t + 1]!, triangles[t + 2]!);
  const lines = LIMBS.map((_, k) => middleLine({ position: points, triangles: Uint32Array.from(faces[k]!) }, own[k]!, STEPS));
  return LIMBS.map((plan, k) => {
    const places = placesOn(points, own[k]!, faces[k]!),
      skin = new Float64Array(places.length);
    let limb = new CaughtLimb(plan.keeps ? lines[k]! : lineFrom(lines[k]!, mirrored(lines[twinOf(plan)]![0]!)));
    // rings tell the line roughly where the skin is told by few points: then it finds the middle and the very end by itself
    for (let round = 0; ; round++) {
      let end = 0;
      for (let i = 0; i < places.length; i += 3) {
        limb.lies(places[i]!, places[i + 1]!, places[i + 2]!, skin.subarray(i, i + 3));
        end = Math.max(end, skin[i]!);
      }
      limb.measure(skin);
      if (!plan.keeps) {
        if (round === CENTERS) return limb;
        limb = limb.centered(end);
        continue;
      }
      if (end <= limb.longM + REACHES && pulledStraight(plan, limb, points, own[k]!, faces[k]!, skin) <= STRETCHES) return limb;
      if (round === EVENED) throw new Error(`${plan.limb}, ${plan.side}: no line was found that lets its skin go along`);
      limb = limb.evened(end, EVENS_MORE ** round);
    }
  });
}

/** Where the skin of a limb lies, three numbers a place, m: its points, and between those that lie far apart places within their faces, so that a stretch told by few long ones counts like any other. */
function placesOn(points: ArrayLike<number>, own: readonly number[], faces: readonly number[]): Float64Array {
  const out = own.flatMap((p) => [points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!]),
    its = new Set(own);
  for (let t = 0; t < faces.length; t += 3) {
    const three = [faces[t]!, faces[t + 1]!, faces[t + 2]!];
    if (!three.every((p) => its.has(p))) continue;
    const [a, b, c] = three.map((p): Vec => [points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!]) as [Vec, Vec, Vec],
      n = Math.ceil(Math.max(Math.hypot(...plus(b, a, -1)), Math.hypot(...plus(c, b, -1)), Math.hypot(...plus(a, c, -1))) / TOLD_M);
    if (n < 2) continue;
    for (let i = 0; i < n; i++)
      for (let j = 0; i + j < n; j++) out.push(...plus(plus(a, plus(b, a, -1), (i + 1 / 3) / n), plus(c, a, -1), (j + 1 / 3) / n));
  }
  return Float64Array.from(out);
}

const caught = new WeakMap<Sculpture, readonly CaughtLimb[]>();
/** The limbs of a sculpture: as they were told on his fine original, or else measured on this skin itself. */
function limbsOf(body: Sculpture): readonly CaughtLimb[] {
  const known = caught.get(body) ?? body.limbs?.map(({ nodes, ...moment }) => new CaughtLimb(nodes, moment)) ?? catchLimbs(sourceOf(body));
  caught.set(body, known);
  return known;
}

/** For every point half the thickness of the limb that it belongs to, there, m; 0 where it belongs to none. */
export function thickOf(body: Sculpture): Float32Array {
  const out = new Float32Array(body.position.length / 3),
    limbs = limbsOf(body);
  ownersOf(body).forEach((which, p) => {
    const limb = limbs[which];
    if (!limb) return;
    limb.lies(body.sculpted[p * 3]!, body.sculpted[p * 3 + 1]!, body.sculpted[p * 3 + 2]!, LIES);
    out[p] = limb.half[Math.max(0, Math.round((LIES[0]! / limb.longM) * STEPS))]!;
  });
  return out;
}
const LIES = new Float64Array(3);

/** The relaxed limb, and where the sculpted one lies on it. A short one is its own relaxed form. */
export function formOf(body: Sculpture, plan: LimbPlan): { readonly limb: CaughtLimb; readonly relaxed: Relaxed; readonly lies: Lies } {
  const limb = limbsOf(body)[indexOf(plan)]!,
    same = (plan.keeps ? [limb] : [limb, limbsOf(body)[twinOf(plan)]!]).map(({ carved }) => carved),
    shared = relaxedOf(same),
    // the two of a pair are one form, but each ends in the very tip that he gave it: else a finer one would swell as he begins to move
    all = same.map((carved) => ({ carved, relaxed: { ...shared, tip: carved.half.at(-1)! / shared.rootM } }));
  return { limb, relaxed: all[0]!.relaxed, lies: lieTogether(all, shared)[0]! };
}

/** In which direction a limb grows out of the body: that of its line while it is only so many times as long as it is thick there. */
const growsOut = ({ nodes, longM, half }: CaughtLimb): Vec =>
  unit(
    plus(
      nodes[
        Math.max(
          nodes.findIndex((_, k) => (k * longM) / STEPS > GROWS_OUT * half[0]!),
          2,
        )
      ]!,
      nodes[0]!,
      -1,
    ),
  );

/** What a limb is made of when relaxed, m: how thick, how long from joint to joint, how it is bent by nature, and which way it grows. */
interface Made {
  readonly half: Float64Array;
  readonly piece: number;
  readonly carved: Float64Array;
  readonly turn: readonly [Vec, Vec, Vec];
}
/** Round, straight, evenly tapering; it leaves the body as the mean of the two of its pair does. */
function evenLimb(body: Sculpture, plan: LimbPlan, relaxed: Relaxed): Made {
  const along = unit(plus(growsOut(limbsOf(body)[indexOf(plan)]!), mirrored(growsOut(limbsOf(body)[twinOf(plan)]!)))),
    first = unit(plus([0, 1, 0], along, -along[1]));
  return {
    half: Float64Array.from({ length: plan.pieces + 1 }, (_, k) => relaxed.rootM * taperAt(relaxed, k / plan.pieces)),
    piece: relaxed.longM / plan.pieces,
    carved: new Float64Array(plan.pieces * 3),
    turn: [first, cross(along, first), along],
  };
}
/** As he carved it: its own line, bent from piece to piece, and as thick as it is there. */
function ownLimb({ nodes, longM, half }: CaughtLimb, pieces: number): Made {
  const at = (x: number): Vec => {
      const i = Math.min(Math.floor(x), STEPS - 1);
      return plus(nodes[i]!, plus(nodes[i + 1]!, nodes[i]!, -1), x - i);
    },
    ahead = Array.from({ length: pieces }, (_, j) => unit(plus(at(((j + 1) * STEPS) / pieces), at((j * STEPS) / pieces), -1))),
    first = unit(plus([0, 1, 0], ahead[0]!, -ahead[0]![1])),
    turn: [Vec, Vec, Vec] = [first, cross(ahead[0]!, first), ahead[0]!],
    carved = new Float64Array(pieces * 3);
  let [a, b, c] = turn;
  for (let j = 1; j < pieces; j++) {
    const over = cross(c, ahead[j]!),
      sine = Math.hypot(...over),
      angle = Math.atan2(sine, dot(c, ahead[j]!));
    if (sine < 1e-12) continue;
    const axis: Vec = [over[0] / sine, over[1] / sine, over[2] / sine],
      turned = (v: Vec): Vec =>
        plus(
          plus([v[0] * Math.cos(angle), v[1] * Math.cos(angle), v[2] * Math.cos(angle)], cross(axis, v), Math.sin(angle)),
          axis,
          dot(axis, v) * (1 - Math.cos(angle)),
        );
    carved.set([dot(axis, a) * angle, dot(axis, b) * angle, 0], j * 3);
    [a, b, c] = [turned(a), turned(b), ahead[j]!];
  }
  return {
    half: Float64Array.from({ length: pieces + 1 }, (_, k) => half[Math.round((k * STEPS) / pieces)]!),
    piece: longM / pieces,
    carved,
    turn,
  };
}

/** A limb of the relaxed body: at rest it carries every point of its skin to just where that has it. */
export function measureLimb(body: Sculpture, plan: LimbPlan): { readonly model: LimbModel; readonly skin: LimbSkin } {
  const { model, skin: drafted } = limbByFlesh(body, plan),
    skin = settled(drafted, model, body.position);
  return { model: { ...model, sides: sidesOf(skin, model.pieces) }, skin };
}

/** Its skin belongs to the closed trunk as far as this share of its growing out (measure-trunk.ts): beyond it bends with the limb. */
export const STILL_TRUNK = 0.5;
/** What counts for a point of the line lies no farther along from it than so many pieces: so whatever lies between two of them counts for both. */
const BESIDE = 1;
/** How far the skin that is the limb's own stands off its line at every point, toward every side. */
function sidesOf({ piece, along, round, grown }: LimbSkin, pieces: number): Float64Array {
  const sides = new Float64Array((pieces + 1) * SIDES);
  grown.forEach((much, i) => {
    if (much <= STILL_TRUNK) return;
    const at = Math.min(piece[i]! + along[i]!, pieces);
    for (let q = Math.max(0, Math.ceil(at - BESIDE)); q <= Math.min(pieces, Math.floor(at + BESIDE)); q++)
      for (let k = 0; k < SIDES; k++) {
        const turn = (2 * Math.PI * k) / SIDES,
          off = (round[i * 2]! * Math.cos(turn) + round[i * 2 + 1]! * Math.sin(turn)) / BODY_M;
        sides[q * SIDES + k] = Math.max(sides[q * SIDES + k]!, off);
      }
  });
  return sides;
}

/** A limb while its relaxed form is still being worked out: every point of its skin lies on it by the flesh behind it. */
export function limbByFlesh(body: Sculpture, plan: LimbPlan): { readonly model: LimbModel; readonly skin: LimbSkin } {
  const { pieces, keeps } = plan,
    mine = limbsOf(body)[indexOf(plan)]!,
    own = ownOf(body, indexOf(plan)),
    { relaxed, lies } = formOf(body, plan),
    model = modelOf(plan, mine, keeps ? ownLimb(mine, pieces) : evenLimb(body, plan, relaxed)),
    net = netOf(body, own),
    fades = SEAM_FADES * (keeps ? STANDS_FREE : 1) * model.radius[0]! * BODY_M,
    grown = Float32Array.from(farFrom(body, own, net, net.seam), (far) => smooth(far / fades));
  if (!keeps) return { model, skin: skinOn(own, body.sculpted, mine, relaxed, lies, pieces, grown) };
  const skin = carvedSkin(own, mine, pieces, liesOn(mine, body.sculpted, own), grown);
  return { model: asWideAsItIs(model, skin), skin };
}

/** Of all the skin around a point of the line so much lies nearer to it than its edge does. */
const WITHIN = 0.95;
/** A carved limb may be flat: its edge lies farther from the line than its skin does in the mean, and is squeezed the first when it bends. */
function asWideAsItIs(model: LimbModel, { piece, along, round, grown }: LimbSkin): LimbModel {
  const { radius, length, carved } = model,
    wide = Float64Array.from(radius, (half, j) => {
      const off: number[] = [];
      grown.forEach((much, i) => {
        if (much > 0.5 && Math.abs(piece[i]! + along[i]! - j) < 0.75) off.push(Math.hypot(round[i * 2]!, round[i * 2 + 1]!) / BODY_M);
      });
      off.sort((a, b) => a - b);
      return Math.max(half, off[Math.floor(WITHIN * off.length)] ?? 0);
    });
  return { ...model, wide, most: Float64Array.from(length, (long, j) => mostTurn(long / wide[j]!, carved, j)) };
}
/** How far a joint can turn, rad: until the flesh beside it is squeezed to nothing. */
const mostTurn = (slim: number, carved: Float64Array, j: number): number =>
  Math.max(TIGHTEST * slim, BEYOND_CARVED * Math.hypot(carved[j * 3]!, carved[j * 3 + 1]!));

/** The numbers that the movement needs of a limb that is made so and begins where its line does. */
function modelOf({ limb, side, pieces, knots, keeps }: LimbPlan, { nodes }: CaughtLimb, { half, piece, carved, turn }: Made): LimbModel {
  const knot = new Uint16Array(pieces),
    weight = new Float64Array(pieces * 4),
    spans = knots - 1,
    growsOver = GROWS_OUT * (keeps ? STANDS_FREE : 1) * half[0]!;
  for (let j = 0; j < pieces; j++) {
    const x = (j / pieces) * spans,
      k = Math.min(Math.floor(x), spans - 1),
      grown = Math.min((j * piece) / growsOver, 1);
    knot[j] = Math.min(Math.max(k - 1, 0), knots - 4);
    weight.set(
      natural(spline(x - k), k, knots).map((w) => w * grown * grown * (3 - 2 * grown)),
      j * 4,
    );
  }
  return {
    name: `${limb}, ${side}`,
    pieces,
    root: Float64Array.from(nodes[0]!, (x) => x / BODY_M),
    rootTurn: Float64Array.from({ length: 9 }, (_, k) => turn[k % 3]![Math.floor(k / 3)]!),
    carved,
    length: new Float64Array(pieces).fill(piece / BODY_M),
    radius: half.map((x) => x / BODY_M),
    sides: Float64Array.from({ length: half.length * SIDES }, (_, k) => half[Math.floor(k / SIDES)]! / BODY_M),
    wide: half.map((x) => x / BODY_M),
    most: Float64Array.from({ length: pieces }, (_, j) => mostTurn(piece / half[j]!, carved, j)),
    knots,
    knot,
    weight,
  };
}

/** How many times as long the edge of its skin that suffers most would be if a limb with this line were pulled straight; what still grows out of the body does not count. `lies`: where its own points lie on the line, as that tells it. */
function pulledStraight(
  plan: LimbPlan,
  line: CaughtLimb,
  points: ArrayLike<number>,
  own: readonly number[],
  faces: readonly number[],
  lies: Float64Array,
): number {
  const { pieces } = plan,
    model = modelOf(plan, line, ownLimb(line, pieces)),
    { piece, along, round } = settled(carvedSkin(own, line, pieces, lies, new Float32Array(own.length)), model, points),
    pieceM = model.length[0]! * BODY_M,
    from = STANDS_FREE * line.half[0]!,
    places = new Map(own.map((p, i) => [p, [(piece[i]! + along[i]!) * pieceM, round[i * 2]!, round[i * 2 + 1]!] as const]));
  let most = 0;
  for (let t = 0; t < faces.length; t++) {
    const [a, b] = [faces[t]!, faces[t % 3 === 2 ? t - 2 : t + 1]!],
      [p, q] = [places.get(a), places.get(b)];
    if (!p || !q || Math.min(p[0], q[0]) < from) continue;
    const long = Math.hypot(
      points[a * 3]! - points[b * 3]!,
      points[a * 3 + 1]! - points[b * 3 + 1]!,
      points[a * 3 + 2]! - points[b * 3 + 2]!,
    );
    if (long > SHORTEST) most = Math.max(most, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / long);
  }
  return most;
}

/**
 * Any points on the relaxed limb, `own` of the list `points`: how far along by the flesh behind them; their place in the
 * section goes with the thickness, and with how flat the limb is there when nothing presses it.
 */
export function skinOn(
  own: ArrayLike<number>,
  points: ArrayLike<number>,
  limb: CaughtLimb,
  relaxed: Relaxed,
  lies: Lies,
  pieces: number,
  grown: Float32Array,
): LimbSkin {
  const { longM, rootM } = relaxed,
    x = new Float64Array(own.length),
    a = new Float64Array(own.length),
    b = new Float64Array(own.length);
  for (let i = 0; i < own.length; i++) {
    const p = own[i]! * 3;
    limb.lies(points[p]!, points[p + 1]!, points[p + 2]!, LIES);
    const [s, angle, far] = LIES as unknown as readonly [number, number, number],
      u = (s / limb.longM) * STEPS,
      k = Math.min(Math.max(Math.floor(u), 0), STEPS - 1),
      read = (list: readonly number[]): number => list[k]! + Math.min(Math.max(u - k, 0), 1) * (list[k + 1]! - list[k]!),
      at = s <= 0 ? s / longM : read(lies.x),
      thick = rootM * taperAt(relaxed, at),
      texture = limb.texture(s, angle, far, read(lies.flat));
    x[i] = at;
    a[i] = texture[0] * thick;
    b[i] = texture[1] * thick;
  }
  return skinAt(own, pieces, x, a, b, grown);
}

/** The skin by its places on the limb: how far along (0 root, 1 end of its line; what lies beyond goes on straight), and where in the section, m. */
function skinAt(
  own: ArrayLike<number>,
  pieces: number,
  x: ArrayLike<number>,
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  grown: Float32Array,
): LimbSkin {
  const skin: LimbSkin = {
    point: Uint32Array.from(own),
    piece: new Uint16Array(own.length),
    along: new Float32Array(own.length),
    round: new Float32Array(own.length * 2),
    grown,
  };
  for (let i = 0; i < own.length; i++) {
    const u = x[i]! * pieces,
      j = Math.max(0, Math.min(Math.floor(u), pieces - 1));
    skin.piece[i] = j;
    skin.along[i] = u - j;
    skin.round.set([a[i]!, b[i]!], i * 2);
  }
  return skin;
}

/** Where the points `own` of a list lie on a line, three numbers each (caught.ts). */
function liesOn(line: CaughtLimb, points: ArrayLike<number>, own: readonly number[]): Float64Array {
  const lies = new Float64Array(own.length * 3);
  own.forEach((p, i) => line.lies(points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!, lies.subarray(i * 3, i * 3 + 3)));
  return lies;
}

/** The skin of a short limb, every fold of it: that is relaxed as he carved it. */
function carvedSkin(own: readonly number[], line: CaughtLimb, pieces: number, lies: Float64Array, grown: Float32Array): LimbSkin {
  const at = (of: (along: number, angle: number, far: number) => number): Float64Array =>
    Float64Array.from(own, (_, i) => of(lies[i * 3]!, lies[i * 3 + 1]!, lies[i * 3 + 2]!));
  return skinAt(
    own,
    pieces,
    at((along) => along / line.longM),
    at((_, angle, far) => far * Math.cos(angle)),
    at((_, angle, far) => far * Math.sin(angle)),
    grown,
  );
}

/** The places of a skin on its limb are bettered until the limb at rest carries every point to just where it is, `position`. */
function settled(skin: LimbSkin, model: LimbModel, position: ArrayLike<number>): LimbSkin {
  const { point, grown } = skin,
    { pieces, length } = model,
    limb = new Chain(model),
    x = Float64Array.from(skin.piece, (j, i) => (j + skin.along[i]!) / pieces),
    a = Float64Array.from(point, (_, i) => skin.round[i * 2]!),
    b = Float64Array.from(point, (_, i) => skin.round[i * 2 + 1]!),
    lies = new Float32Array(point.length * 3);
  let now = skin;
  for (let round = 0; round < FITS; round++) {
    laySkin(now, limb, BODY_M, lies);
    point.forEach((p, i) => {
      const j = now.piece[i]!,
        off = [0, 1, 2].map((c) => position[p * 3 + c]! - lies[i * 3 + c]!),
        by = (axis: number): number => [0, 1, 2].reduce((sum, c) => sum + off[c]! * limb.axes[j * 9 + c * 3 + axis]!, 0);
      a[i]! += by(0);
      b[i]! += by(1);
      x[i]! += (0.5 * by(2)) / (length[j]! * BODY_M) / pieces;
    });
    now = skinAt(point, pieces, x, a, b, grown);
  }
  return now;
}
