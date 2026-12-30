/**
 * Owns: how a mesh of the sculpture hangs on the skin that moves here: his light file, his fine original or another version,
 *   however it was moved, turned or scaled. It is laid over the sculpture, and goes back with that to the relaxed body from which
 *   all movement starts. There every point keeps its place against the skin beside it, and goes along with the turn and the
 *   stretch of that. In the moment in which he was carved it lies where it lies in its file, to the last digit, and from there it
 *   goes over as he lets go of that shape, just as the skin itself does (../src/creature.ts: Moment).
 *   Hung on the sculpture alone the mesh would never get rid of that moment: where the edge of the fin was rolled in, points
 *   would overtake one another as it opens.
 * Does not own: where the skin is (../src/shen.ts), which place on it is the nearest (../measure/original.ts), how points settle
 *   that have overtaken one another (../measure/unfold.ts), files (his-file.ts).
 */
import type { Creature } from '../src/creature.ts';
import { framesOf, LISTENS, type Frames } from '../src/fine-skin.ts';
import { Shen } from '../src/shen.ts';
import type { Vec } from '../src/vec.ts';
import { bindUpright, carryAlong, toldAlong, type Bound, type Coarse } from '../measure/original.ts';
import { normalsOf } from '../measure/refine.ts';
import { openNewFolds } from '../measure/unfold.ts';

/** Points, three numbers each, and triangles, three points each. */
export interface Mesh {
  readonly points: ArrayLike<number>;
  readonly triangles: ArrayLike<number>;
  /** Where each point belongs on the relaxed body, in the axes of the core, m, if the mesh tells that. */
  readonly relaxed?: ArrayLike<number> | undefined;
}

/** How a mesh lies on the sculpture: its place p comes to lie at size * turn * p + at, m; `turn` by rows. */
export interface Laying {
  readonly turn: readonly Vec[];
  readonly size: number;
  readonly at: Vec;
}

/** Shares of the length of the sculpture. A mesh of which half the points lie as near as the first to points of it is that very file, where it was; one of which half the points lie farther from its skin than the last is none of him. Between them it stands about where it was: then it is moved only if that brings it nearer by a tenth. */
const LIES = 1e-6,
  NEARLY = 0.01,
  BETTER = 0.9,
  IS_HIM = 0.01;
/** A mesh tells where its points belong, but whoever added or moved some may not have told: what then lies farther than this from its place, a share of his length, is looked up like the points of any other mesh. */
const ASTRAY = 0.01;
/** The skin of the fin from so far out from its root on, m: only there points settle that have overtaken one another. */
const ON_FIN_M = 5;

export class Hanging {
  readonly laying: Laying;
  /** How far the points of the mesh lie from the skin of the sculpture, the one in the middle and the farthest, as shares of its length. */
  readonly beside: { readonly middle: number; readonly most: number };
  /** For every point of the mesh the place among those that differ. */
  private readonly which: Uint32Array;
  /** The same points as they ride on the relaxed body and as they ride on the sculpture; and how much of the second counts now. */
  private readonly relaxed: Riding;
  private readonly sculpted: Riding;
  private carved = 1;

  /** `guesses`: how the mesh may lie on the sculpture if nobody has moved it. */
  constructor(mesh: Mesh, creature: Creature, guesses: readonly Laying[]) {
    const { index, weld, lengthM, position: rest } = creature,
      carved = new Shen(creature, { begins: 'sculpture' }).skin(),
      skin: Coarse = { index, weld, triangles: Uint32Array.from(index, (p) => weld[p]!) };
    this.laying = layOver(mesh, { points: carved, triangles: skin.triangles }, guesses, lengthM);
    const { which, places, triangles, relaxed: told } = laidOnce(mesh, this.laying),
      looks = looksOf({ points: places, triangles }),
      onSculpture = told
        ? foundAgain(places, asTold(told, triangles, skin, rest), skin, carved, looks, ASTRAY * lengthM)
        : bindUpright(places, skin, carved, looks, true);
    this.which = which;
    this.beside = farFrom(places, onSculpture, skin, carved, lengthM);
    checkIsHim(this.beside.middle);
    // in the sculpture every point lies as in his file; on the relaxed body those that have overtaken one another settle first
    this.sculpted = new Riding(places, onSculpture, skin, carved);
    const relaxed = carryAlong(places, onSculpture, skin, carved, rest),
      before = relaxed.slice(),
      settled = new Set<number>();
    if (!told) openNewFolds(relaxed, places, triangles, toldAlong(onSculpture, skin, finOf(creature)));
    relaxed.forEach((x, k) => {
      if (x !== before[k]) settled.add(Math.floor(k / 3));
    });
    const onRelaxed = boundAnew([...settled], relaxed, onSculpture, skin, rest, looksOf({ points: relaxed, triangles }));
    this.relaxed = new Riding(relaxed, onRelaxed, skin, rest);
  }

  /** The skin is here now, `size` times as large as he was carved; `carved`: how much of the shape of the sculpture he still holds, 0 to 1 (../src/swimmer.ts: stands). Afterwards `place` tells where every point of the mesh is. */
  ride(skin: ArrayLike<number>, size: number, carved: number): void {
    this.carved = carved;
    this.relaxed.ride(skin, size);
    if (carved > 0) this.sculpted.ride(skin, size);
  }

  /** How many points the mesh has. */
  get count(): number {
    return this.which.length;
  }
  /** Where point p of the mesh is now, in the axes of the skin. */
  place(p: number): Vec {
    const { carved } = this,
      [to, from] = [this.relaxed.places, this.sculpted.places],
      k = this.which[p]! * 3;
    if (carved >= 1) return [from[k]!, from[k + 1]!, from[k + 2]!];
    if (!(carved > 0)) return [to[k]!, to[k + 1]!, to[k + 2]!];
    return [
      to[k]! + carved * (from[k]! - to[k]!),
      to[k + 1]! + carved * (from[k + 1]! - to[k + 1]!),
      to[k + 2]! + carved * (from[k + 2]! - to[k + 2]!),
    ];
  }
}

/** Numbers a point and corner: how much of that corner counts, and how far the point lies from it along the skin's two directions there and square to them. */
const PARTS = 4;

/** Points that ride on a skin: each keeps its place against the three corners of a triangle, and goes along with the turn and the stretch around them. */
class Riding {
  /** Where they are now, three numbers each. */
  readonly places: Float64Array;
  private readonly corners: Uint32Array;
  private readonly parts: Float32Array;
  private readonly frames: Frames;
  /** Nine numbers a point of the skin: what has become of its two directions, and the one square to them. */
  private readonly ways: Float64Array;

  /** `points`: where they lie when the skin lies as in `skin`. */
  constructor(points: Float32Array, { triangle, share }: Bound, { triangles }: Coarse, skin: ArrayLike<number>) {
    this.places = new Float64Array(points.length);
    this.corners = Uint32Array.from(points, (_, k) => triangles[triangle[Math.floor(k / 3)]! + (k % 3)]!);
    this.parts = new Float32Array(points.length * PARTS);
    this.frames = framesOf(skin, triangles);
    this.ways = new Float64Array(skin.length * 3);
    this.turn(skin, 1);
    for (let p = 0; p < triangle.length; p++) {
      const three = this.corners.subarray(p * 3, p * 3 + 3),
        shares = [1 - share[p * 2]! - share[p * 2 + 1]!, share[p * 2]!, share[p * 2 + 1]!],
        foot = [0, 1, 2].map((c) => shares.reduce((sum, much, e) => sum + much * skin[three[e]! * 3 + c]!, 0));
      shares.forEach((much, e) => {
        const corner = three[e]!,
          // from halfway between the corner and the foot of the point: so a round skin stays round (../measure/original.ts: carryAlong)
          away = [0, 1, 2].map((c) => points[p * 3 + c]! - (skin[corner * 3 + c]! + foot[c]!) / 2) as unknown as Vec;
        this.parts.set([much, ...partsOf(away, this.ways, corner * 9).map((x) => x * much)], (p * 3 + e) * PARTS);
      });
    }
  }

  /** The skin lies so now, `size` times as large. */
  ride(skin: ArrayLike<number>, size: number): void {
    const { corners, parts, ways, places } = this;
    this.turn(skin, size);
    for (let k = 0; k < places.length; k += 3) {
      let [x, y, z] = [0, 0, 0];
      for (let e = k; e < k + 3; e++) {
        const p = corners[e]! * 3,
          w = p * 3,
          [share, along, across, off] = [parts[e * PARTS]!, parts[e * PARTS + 1]!, parts[e * PARTS + 2]!, parts[e * PARTS + 3]!];
        x += share * skin[p]! + along * ways[w]! + across * ways[w + 3]! + off * ways[w + 6]!;
        y += share * skin[p + 1]! + along * ways[w + 1]! + across * ways[w + 4]! + off * ways[w + 7]!;
        z += share * skin[p + 2]! + along * ways[w + 2]! + across * ways[w + 5]! + off * ways[w + 8]!;
      }
      places[k] = x;
      places[k + 1] = y;
      places[k + 2] = z;
    }
  }

  /** How the skin has turned and stretched around each of its points. */
  private turn(skin: ArrayLike<number>, size: number): void {
    const { ways } = this,
      { neighbor, share } = this.frames;
    for (let p = 0; p < skin.length / 3; p++) {
      const [px, py, pz] = [skin[p * 3]!, skin[p * 3 + 1]!, skin[p * 3 + 2]!];
      let [a, b, c, d, e, f] = [0, 0, 0, 0, 0, 0];
      for (let k = p * LISTENS; k < (p + 1) * LISTENS; k++) {
        const q = neighbor[k]! * 3,
          s = share[k * 2]!,
          t = share[k * 2 + 1]!,
          x = skin[q]! - px,
          y = skin[q + 1]! - py,
          z = skin[q + 2]! - pz;
        a += s * x;
        b += s * y;
        c += s * z;
        d += t * x;
        e += t * y;
        f += t * z;
      }
      const [u, v, w] = [b * f - c * e, c * d - a * f, a * e - b * d],
        long = size / (Math.sqrt(u * u + v * v + w * w) || 1),
        at = p * 9;
      ways[at] = a;
      ways[at + 1] = b;
      ways[at + 2] = c;
      ways[at + 3] = d;
      ways[at + 4] = e;
      ways[at + 5] = f;
      ways[at + 6] = u * long;
      ways[at + 7] = v * long;
      ways[at + 8] = w * long;
    }
  }
}

/** `middle`: how far half of the points lie from the sculpture, as a share of its length. */
function checkIsHim(middle: number): void {
  if (middle <= IS_HIM) return;
  throw new Error(
    `This mesh is not the sculpture: laid over it as well as can be, half of its points lie more than ${Math.floor(middle * 100)} % of his length beside it. Nor is he known again once he was mirrored, scaled unevenly or cut apart and that was applied`,
  );
}

/** A way told by three others, which stand in `ways` from `at` on: how much of each. */
function partsOf([x, y, z]: Vec, ways: Float64Array, at: number): Vec {
  const [a, b, c, d, e, f, g, h, i] = ways.subarray(at, at + 9) as unknown as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ],
    all = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) || 1;
  return [
    (x * (e * i - f * h) - y * (d * i - f * g) + z * (d * h - e * g)) / all,
    (-x * (b * i - c * h) + y * (a * i - c * g) - z * (a * h - b * g)) / all,
    (x * (b * f - c * e) - y * (a * f - c * d) + z * (a * e - b * d)) / all,
  ];
}

/** A mesh as it lies on the sculpture. Points at the same place are one, or the skin would tear between them: `which` tells for every point of the mesh the one that it is here, and triangles look outward. */
interface Laid {
  readonly which: Uint32Array;
  readonly places: Float32Array;
  readonly triangles: Uint32Array;
  /** Where each of its points belongs on the relaxed body, m, if the mesh tells that. */
  readonly relaxed: Float32Array | undefined;
}
function laidOnce({ points, triangles, relaxed }: Mesh, laying: Laying): Laid {
  const known = new Map<string, number>(),
    which = new Uint32Array(points.length / 3),
    first: number[] = [];
  for (let p = 0; p < which.length; p++) {
    const place = `${points[p * 3]!},${points[p * 3 + 1]!},${points[p * 3 + 2]!}`,
      one = known.get(place) ?? first.length;
    if (one === first.length) {
      known.set(place, one);
      first.push(p);
    }
    which[p] = one;
  }
  const ones = (list: ArrayLike<number>): Float32Array =>
      Float32Array.from({ length: first.length * 3 }, (_, k) => list[first[Math.floor(k / 3)]! * 3 + (k % 3)]!),
    places = ones(laidBy(laying, points)),
    corners = Uint32Array.from(triangles, (p) => which[p]!);
  // a mesh whose faces look inward is the same sculpture
  if (insideOf(places, corners) < 0)
    for (let t = 0; t < corners.length; t += 3) [corners[t], corners[t + 1]] = [corners[t + 1]!, corners[t]!];
  return { which, places, triangles: corners, relaxed: relaxed && ones(relaxed) };
}

/** Which way the skin of a mesh looks at each of its points. */
function looksOf({ points, triangles }: Mesh): Float64Array {
  return normalsOf(
    points,
    triangles,
    Uint32Array.from({ length: points.length / 3 }, (_, p) => p),
  );
}

/** For every point of the skin whether it lies on the blade of the fin, and on no limb. */
function finOf({ weld, fin, limbs }: Creature): Uint8Array {
  const { point, r } = fin.coat.skin,
    on = new Uint8Array(weld.length);
  point.forEach((p, k) => (on[weld[p]!] = Number(r[k]! > ON_FIN_M)));
  for (const { skin } of limbs) for (const p of skin.point) on[weld[p]!] = 0;
  return on;
}

/** The same places on the skin, but for those points that are named: they take the nearest one to where they lie. */
function boundAnew(
  named: readonly number[],
  points: Float32Array,
  { triangle, share }: Bound,
  skin: Coarse,
  places: ArrayLike<number>,
  looks: Float64Array,
): Bound {
  const own = (list: ArrayLike<number>): number[] => named.flatMap((p) => [list[p * 3]!, list[p * 3 + 1]!, list[p * 3 + 2]!]),
    anew = bindUpright(Float32Array.from(own(points)), skin, places, own(looks), true),
    out = { triangle: triangle.slice(), share: share.slice() };
  named.forEach((p, k) => {
    out.triangle[p] = anew.triangle[k]!;
    out.share.set(anew.share.subarray(k * 2, k * 2 + 2), p * 2);
  });
  return out;
}

/** The places on the skin that a mesh tells for its points itself. */
const asTold = (told: Float32Array, triangles: Uint32Array, skin: Coarse, rest: ArrayLike<number>): Bound =>
  bindUpright(told, skin, rest, looksOf({ points: told, triangles }), true);

/** The same places on the skin, but for points that lie farther from theirs than `astray`, m: they take the nearest one. */
function foundAgain(
  points: Float32Array,
  bound: Bound,
  skin: Coarse,
  places: ArrayLike<number>,
  looks: Float64Array,
  astray: number,
): Bound {
  const far = farOff(points, bound, skin, places);
  return boundAnew(
    [...far.keys()].filter((p) => far[p]! > astray),
    points,
    bound,
    skin,
    places,
    looks,
  );
}

/** How far each point lies from the place on the skin that it was bound to. */
function farOff(points: Float32Array, bound: Bound, skin: Coarse, places: ArrayLike<number>): Float32Array {
  const [x, y, z] = [0, 1, 2].map((c) =>
    toldAlong(
      bound,
      skin,
      Float32Array.from({ length: places.length / 3 }, (_, p) => places[p * 3 + c]!),
    ),
  ) as [Float32Array, Float32Array, Float32Array];
  return x.map((x, p) => Math.hypot(points[p * 3]! - x, points[p * 3 + 1]! - y[p]!, points[p * 3 + 2]! - z[p]!));
}

/** The one in the middle and the farthest of these ways, as shares of a length. */
function farFrom(points: Float32Array, bound: Bound, skin: Coarse, places: ArrayLike<number>, lengthM: number): Hanging['beside'] {
  const far = farOff(points, bound, skin, places)
    .map((x) => x / lengthM)
    .sort();
  return { middle: far[far.length >> 1]!, most: far.at(-1)! };
}

/** Six times the room that a mesh closes in; below 0 when its faces look inward. */
function insideOf(points: ArrayLike<number>, triangles: ArrayLike<number>): number {
  let sum = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]! * 3, triangles[t + 1]! * 3, triangles[t + 2]! * 3];
    sum +=
      points[a]! * (points[b + 1]! * points[c + 2]! - points[b + 2]! * points[c + 1]!) +
      points[a + 1]! * (points[b + 2]! * points[c]! - points[b]! * points[c + 2]!) +
      points[a + 2]! * (points[b]! * points[c + 1]! - points[b + 1]! * points[c]!);
  }
  return sum;
}

export const laidBy = ({ turn: [a, b, c], size, at }: Laying, points: ArrayLike<number>): Float64Array => {
  const out = new Float64Array(points.length);
  for (let p = 0; p < points.length; p += 3) {
    const [x, y, z] = [points[p]!, points[p + 1]!, points[p + 2]!];
    [a!, b!, c!].forEach((row, r) => (out[p + r] = size * (row[0] * x + row[1] * y + row[2] * z) + at[r]!));
  }
  return out;
};
/** Where a place of the sculpture lies in the mesh. */
export const backFrom = ({ turn: [a, b, c], size, at }: Laying, place: Vec): Vec => {
  const [x, y, z] = [(place[0] - at[0]) / size, (place[1] - at[1]) / size, (place[2] - at[2]) / size];
  return [a![0] * x + b![0] * y + c![0] * z, a![1] * x + b![1] * y + c![1] * z, a![2] * x + b![2] * y + c![2] * z];
};

/** So many points of a mesh say how it lies; the nearest point of the sculpture is looked for no farther away than this, shares of his length; it is laid anew until none of them goes farther than STILL in a round, shares of his length, and so often at most. */
const SAMPLES = 4000,
  REACH = 0.05,
  STILL = 1e-7,
  ROUNDS = 200;

/** How a mesh lies on the sculpture. Where nobody has moved it that is known. Else the middle and the three axes of both surfaces are laid over each other, and then, again and again, every point as near as can be to the skin of the sculpture beside it (Besl and McKay 1992; to the skin and not to its nearest point: Chen and Medioni 1992). */
function layOver(mesh: Mesh, onto: Mesh, guesses: readonly Laying[], lengthM: number): Laying {
  const count = mesh.points.length / 3;
  if (count < 4 || mesh.triangles.length < 12) throw new Error('This mesh has no surface');
  if (!Array.from(mesh.points).every(Number.isFinite)) throw new Error('This mesh has a point that lies nowhere');
  const some = Float64Array.from(
      Array.from({ length: Math.min(count, SAMPLES) }, (_, k) => Math.floor((k * count) / Math.min(count, SAMPLES))).flatMap((p) => [
        mesh.points[p * 3]!,
        mesh.points[p * 3 + 1]!,
        mesh.points[p * 3 + 2]!,
      ]),
    ),
    near = new Near(onto.points, REACH * lengthM),
    looks = looksOf(onto),
    /** How far half of the points lie from the nearest one of the sculpture, and for each where it belongs: straight on to the skin there. */
    judge = (
      laying: Laying,
    ): { readonly middle: number; readonly pairs: readonly { readonly from: Vec; readonly to: Vec; readonly far: number }[] } => {
      const laid = laidBy(laying, some),
        pairs = Array.from({ length: some.length / 3 }, (_, k) => {
          const at = [laid[k * 3]!, laid[k * 3 + 1]!, laid[k * 3 + 2]!] as const,
            { point, far } = near.of(...at),
            off = at.reduce((sum, x, c) => sum + (x - onto.points[point * 3 + c]!) * looks[point * 3 + c]!, 0);
          return {
            from: [some[k * 3]!, some[k * 3 + 1]!, some[k * 3 + 2]!] as const,
            to: at.map((x, c) => x - off * looks[point * 3 + c]!) as unknown as Vec,
            far,
          };
        });
      return { middle: pairs.map(({ far }) => far).sort((a, b) => a - b)[pairs.length >> 1]!, pairs };
    },
    improved = (first: Laying): Laying => {
      let laying = first;
      for (let round = 0; round < ROUNDS; round++) {
        const { middle, pairs } = judge(laying),
          // what lies far from everything is none of him, and does not count
          matched = pairs.filter(({ far }) => far < REACH * lengthM && far <= Math.max(3 * middle, LIES * lengthM));
        if (matched.length < 3) break;
        const next = fit(matched),
          [before, after] = [laidBy(laying, some), laidBy(next, some)];
        laying = next;
        if (after.every((x, k) => Math.abs(x - before[k]!) < STILL * lengthM)) break;
      }
      return laying;
    },
    nearestOf = (layings: readonly Laying[]): readonly [laying: Laying, middle: number] =>
      layings.map((laying) => [laying, judge(laying).middle] as const).reduce((a, b) => (b[1] < a[1] ? b : a));
  const [guess, asGuessed] = nearestOf(guesses);
  if (asGuessed < LIES * lengthM) return guess;
  if (asGuessed < NEARLY * lengthM) {
    const better = improved(guess);
    return judge(better).middle < BETTER * asGuessed ? better : guess;
  }
  const [his, ours] = [formOf(mesh), formOf(onto)],
    /** The same axes point either way: four of the eight ways are turns, the others mirror him. */
    [nearest, middle] = nearestOf(
      [
        [1, 1, 1],
        [1, -1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
      ].map((signs): Laying => {
        const turn = [0, 1, 2].map(
            (r) =>
              [0, 1, 2].map((c) => ours.axes.reduce((sum, axis, k) => sum + signs[k]! * axis[r]! * his.axes[k]![c]!, 0)) as unknown as Vec,
          ),
          size = ours.reach / his.reach;
        return { turn, size, at: atOf(turn, size, his.middle, ours.middle) };
      }),
    );
  // the nearest point of the sculpture is a little farther than its skin
  checkIsHim(middle / lengthM - 0.002);
  return improved(nearest);
}

const atOf = (turn: readonly Vec[], size: number, from: Vec, to: Vec): Vec =>
  turn.map((row, r) => to[r]! - size * (row[0] * from[0] + row[1] * from[1] + row[2] * from[2])) as unknown as Vec;

/** Finds the nearest of many points. */
class Near {
  private readonly points: ArrayLike<number>;
  private readonly reach: number;
  private readonly cells = new Map<string, number[]>();
  private readonly wide: number;

  constructor(points: ArrayLike<number>, reach: number) {
    this.points = points;
    this.reach = reach;
    this.wide = reach / 4;
    for (let p = 0; p < points.length / 3; p++) {
      const key = [0, 1, 2].map((c) => Math.floor(points[p * 3 + c]! / this.wide)).join(),
        cell = this.cells.get(key);
      if (cell) cell.push(p);
      else this.cells.set(key, [p]);
    }
  }

  /** Beyond its reach any point will do, and it counts as so far away. */
  of(x: number, y: number, z: number): { readonly point: number; readonly far: number } {
    const { points, cells, wide, reach } = this,
      [i, j, k] = [Math.floor(x / wide), Math.floor(y / wide), Math.floor(z / wide)];
    let point = 0,
      far = reach;
    for (let out = 0; out <= 4 && far > (out - 1) * wide; out++)
      for (let a = -out; a <= out; a++)
        for (let b = -out; b <= out; b++)
          for (let c = -out; c <= out; c += Math.max(Math.abs(a), Math.abs(b)) === out ? 1 : 2 * out)
            for (const p of cells.get(`${i + a},${j + b},${k + c}`) ?? []) {
              const now = Math.hypot(points[p * 3]! - x, points[p * 3 + 1]! - y, points[p * 3 + 2]! - z);
              if (now < far) [point, far] = [p, now];
            }
    return { point, far };
  }
}

/** The middle of a surface, its three axes, the longest first, and how far it reaches from its middle on the whole: told by its area and not by its points, so that a fine mesh and a coarse one of the same form say the same. */
function formOf({ points, triangles }: Mesh): { readonly middle: Vec; readonly axes: readonly Vec[]; readonly reach: number } {
  const sum = [0, 0, 0],
    square = [0, 1, 2].map(() => [0, 0, 0]);
  let all = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].map((k) => points[triangles[t + e]! * 3 + k]!)) as [number[], number[], number[]],
      [ux, uy, uz] = b.map((x, k) => x - a[k]!) as [number, number, number],
      [vx, vy, vz] = c.map((x, k) => x - a[k]!) as [number, number, number],
      area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2,
      three = a.map((x, k) => x + b[k]! + c[k]!);
    all += area;
    for (let r = 0; r < 3; r++) {
      sum[r]! += (area * three[r]!) / 3;
      for (let k = 0; k < 3; k++) square[r]![k]! += (area / 12) * (three[r]! * three[k]! + a[r]! * a[k]! + b[r]! * b[k]! + c[r]! * c[k]!);
    }
  }
  if (!(all > 0)) throw new Error('This mesh has no surface');
  const middle = sum.map((x) => x / all) as unknown as Vec,
    { much, axes } = axesOf(square.map((row, r) => row.map((x, k) => x / all - middle[r]! * middle[k]!))),
    [first, second, third] = axes as unknown as [Vec, Vec, Vec],
    // right-handed, or a turn would mirror him
    hand =
      first[0] * (second[1] * third[2] - second[2] * third[1]) -
      first[1] * (second[0] * third[2] - second[2] * third[0]) +
      first[2] * (second[0] * third[1] - second[1] * third[0]);
  return {
    middle,
    axes: [first, second, third.map((x) => x * (Math.sign(hand) || 1)) as unknown as Vec],
    reach: Math.sqrt(much.reduce((a, b) => a + b, 0)),
  };
}

/** Turn, size and move that bring places as near as can be to those that they belong to (Horn 1987). */
function fit(pairs: readonly { readonly from: Vec; readonly to: Vec }[]): Laying {
  const mean = (pick: (pair: { readonly from: Vec; readonly to: Vec }) => Vec): Vec =>
      [0, 1, 2].map((c) => pairs.reduce((sum, pair) => sum + pick(pair)[c]!, 0) / pairs.length) as unknown as Vec,
    [from, to] = [mean((pair) => pair.from), mean((pair) => pair.to)],
    s = [0, 1, 2].map(() => [0, 0, 0]);
  let reach = 0;
  for (const pair of pairs) {
    const [p, q] = [pair.from.map((x, c) => x - from[c]!), pair.to.map((x, c) => x - to[c]!)];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s[r]![c]! += p[r]! * q[c]!;
    reach += p.reduce((sum, x) => sum + x * x, 0);
  }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = s as [[number, number, number], [number, number, number], [number, number, number]],
    { much, axes } = axesOf([
      [xx + yy + zz, yz - zy, zx - xz, xy - yx],
      [yz - zy, xx - yy - zz, xy + yx, zx + xz],
      [zx - xz, xy + yx, yy - xx - zz, yz + zy],
      [xy - yx, zx + xz, yz + zy, zz - xx - yy],
    ]),
    [w, x, y, z] = axes[0] as unknown as [number, number, number, number],
    turn: readonly Vec[] = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
      [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
      [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
    ],
    size = much[0]! / reach;
  return { turn, size, at: atOf(turn, size, from, to) };
}

/** The axes of a square of numbers that is the same across its diagonal, and how much lies along each, the most first (Jacobi 1846). */
function axesOf(square: readonly (readonly number[])[]): {
  readonly much: readonly number[];
  readonly axes: readonly (readonly number[])[];
} {
  const n = square.length,
    a = square.map((row) => [...row]),
    v = a.map((_, r) => a.map((_, c): number => (r === c ? 1 : 0)));
  for (let round = 0; round < 40; round++)
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (!a[p]![q]) continue;
        const theta = Math.atan2(2 * a[p]![q]!, a[p]![p]! - a[q]![q]!) / 2,
          [c, s] = [Math.cos(theta), Math.sin(theta)];
        for (let k = 0; k < n; k++) [a[k]![p], a[k]![q]] = [c * a[k]![p]! + s * a[k]![q]!, c * a[k]![q]! - s * a[k]![p]!];
        for (let k = 0; k < n; k++) [a[p]![k], a[q]![k]] = [c * a[p]![k]! + s * a[q]![k]!, c * a[q]![k]! - s * a[p]![k]!];
        for (let k = 0; k < n; k++) [v[k]![p], v[k]![q]] = [c * v[k]![p]! + s * v[k]![q]!, c * v[k]![q]! - s * v[k]![p]!];
      }
  const order = a.map((_, k) => k).sort((p, q) => a[q]![q]! - a[p]![p]!);
  return { much: order.map((k) => a[k]![k]!), axes: order.map((k) => v.map((row) => row[k]!)) };
}
