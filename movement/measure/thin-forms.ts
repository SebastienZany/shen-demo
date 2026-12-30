/**
 * Owns: a clean skin for thin forms that he pulled out long: the two whiskers at the back. In his files they are told by a few
 *   faces up to 59 m long and a meter wide, and many of these lie folded over their neighbors. What he formed can be read off
 *   them all the same. Told around the line through its middle, every place of such a form is covered just once when of
 *   all layers that lie over it those that run back are counted against the others: so the folds cancel, and nothing jumps.
 *   In his fine file an even net is laid on that surface instead of his faces; in the coarser one his points are laid on it.
 *   What is finer there than his faces are long and wide comes from them and not from his hand, and is evened out.
 *   Before and behind such a stretch every point of his stays; of the faces that reach into it the cut edge lies on the evened
 *   surface, so that they lead over to it.
 * Does not own: the line through the middle (limb-line.ts, caught.ts), what becomes of a limb afterwards (relax.ts).
 */
import { CaughtLimb, STEPS } from './caught.ts';
import { openedOut, wrapped, type Wrapped } from './flat-map.ts';
import { middleLine } from './limb-line.ts';
import { ownersBy } from './measure-limb.ts';
import { bind, type Original } from './original.ts';
import { normalsOf } from './refine.ts';
import { letterOf, sculptureOf, type Parts, type Sculpture } from './sculpture.ts';
import { squaresOf, trianglesOf } from './split-long.ts';
import { smooth, type Vec } from '../src/vec.ts';

/** The forms of the old rig that get one: the slender ones, made of long faces nearly from root to tip. Thicker claws and the hindmost horns have a few such faces as well; but there the directions at his points tell his form unharmed, and a net around one line would take their hooks and spurs from them: they stay as he has them. */
const THIN = ['whisker', 'claw1'];
/** His skin is made anew where his faces are longer than this, m; a stretch shorter than so many times that is left as it is. So near to the end, in times the thickness there, a form closes to its tip: that stays as well. */
const LONG_M = 8,
  WORTH = 2,
  TIP = 1.5;
/** The surface is told by rows so far apart, m, in so many directions around. */
const ROW_M = 1,
  WAYS = 512,
  STEPS_A_WAY = 2 ** 20;
/** Layers farther apart than so, m, are no fold but a spur that juts out over the form: in his files folds are up to 4.5 m deep, and spurs stand off by 6 to 50. */
const FOLD_M = 5;
/** Where the skin reaches out farther than so many times its mean the line does not run along the form any more, as where a tip hooks: that is no section of it. */
const ASKEW = 2;
/**
 * The surface is evened out along by this share of the length of his faces, around by this share of their width; and by this share
 * of its depth beside a fold, for finer than that nobody can tell what lay there: up to so far beside it and along from it, m.
 * And less toward both ends of the stretch, from so far off, m.
 */
const ALONG = 1 / 6,
  AROUND = 0.8,
  DEEP = 0.6,
  BESIDE_M = 4,
  BEYOND_M = 8,
  FADES_M = 12;
/** The net: rows so far apart, m, and points around so far apart where the form is thickest. His faces are cut no nearer to his points than so, m: a sliver left there would stand on edge. */
const NET_ROW_M = 2.5,
  NET_WAY_M = 1.3,
  LEAST_CUT_M = 0.8;
/**
 * Rounds in which the line is brought into the middle; then it is evened out in at least so many, and at most so many more until it
 * reaches the tip and leaves its sections apart. Where his faces are 50 m long nothing between their ends says where the middle
 * is, and a line that follows chance there would hand its waves on to the skin. It need not lie quite in the middle.
 */
const CENTERS = 8,
  EVENS = 2,
  EVENED = 40,
  REACHES = 0.5,
  ROOM = 0.35;

const TURN = 2 * Math.PI;

/** A skin, three numbers a point and three points a triangle, and which points of it belong to a form. */
interface Skin {
  readonly points: ArrayLike<number>;
  readonly triangles: ArrayLike<number>;
}

export interface Form {
  readonly name: string;
  readonly limb: CaughtLimb;
  readonly around: Around;
  /** The stretch whose skin is made anew, m along the line. */
  readonly from: number;
  readonly to: number;
}

/** Cleans both files. `said`: what was done, for whoever runs it. */
export function cleaned(
  his: Parts,
  original?: Original,
): { readonly his: Parts; readonly original: Original | undefined; readonly said: string[] } {
  const coarse = sculptureOf(his),
    // every part of the old rig takes the points that hang on it the most: what is left to a whisker is its own
    parts = [...new Set(coarse.jointNames.map(partOf))],
    names = (['left', 'right'] as const).flatMap((side) => THIN.map((form) => `${form}, ${side}`)),
    owner = ownersBy(
      coarse,
      parts.map((part) => (joint) => partOf(joint) === part),
    ),
    numberOf = (name: string): number => {
      const [form, side] = name.split(', ') as [string, 'left' | 'right'];
      return parts.indexOf(`${form}_${letterOf(side)}`);
    },
    source: Skin = original ?? { points: his.position, triangles: coarse.triangles },
    whose = original ? ownersOn(original, coarse, owner) : owner,
    said: string[] = [],
    forms: Form[] = [];
  names.forEach((name) => {
    const form = formOf(name, source, whose, numberOf(name));
    if (typeof form === 'string') said.push(`${name}: ${form}`);
    else forms.push(form);
  });
  let fine = original,
    position = his.position;
  forms.forEach((form) => {
    const { places, moved, left } = laidOn(form, { ...his, position }, coarse, owner, numberOf(form.name));
    position = places;
    said.push(
      `${form.name}: a clean skin from ${form.from.toFixed(0)} to ${form.to.toFixed(0)} m of ${form.limb.longM.toFixed(0)}; ${left ? `the coarser one stays as he has it, ${left} of its triangles do not open out` : `${moved} points of the coarser one opened out`}`,
    );
  });
  if (fine)
    fine = netted(
      fine,
      forms.map((form) => ({ form, which: numberOf(form.name) })),
      whose,
    );
  return { his: { ...his, position, sculpted: position }, original: fine, said };
}

/** The part of him that a joint of the old rig belongs to: its name without its number. */
const partOf = (joint: string): string => joint.replace(/^DEF_/, '').replace(/_\d+(?=_|$)/, '');

/** Which form every fine point belongs to: that of the nearest corner of the triangle it lies on. */
function ownersOn({ points, triangles }: Original, coarse: Sculpture, owner: Int8Array): Int8Array {
  const outside = normalsOf(
      points,
      triangles,
      Uint32Array.from({ length: points.length / 3 }, (_, p) => p),
    ),
    { triangle, share } = bind(points, coarse, coarse.position, outside);
  return Int8Array.from(triangle, (t, p) => {
    const [b, c] = [share[p * 2]!, share[p * 2 + 1]!],
      a = 1 - b - c;
    return owner[coarse.triangles[t + (a >= b && a >= c ? 0 : b >= c ? 1 : 2)]!]!;
  });
}

/** A form and the stretch of it that needs a new skin; or why it gets none. */
function formOf(name: string, { points, triangles }: Skin, owner: ArrayLike<number>, which: number): Form | string {
  const own: number[] = [],
    faces: number[] = [],
    all: number[] = [],
    number = new Map<number, number>();
  for (let p = 0; p < owner.length; p++)
    if (owner[p] === which) {
      number.set(p, own.length);
      own.push(p);
    }
  for (let t = 0; t < triangles.length; t += 3) {
    const three = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!],
      inside = three.filter((p) => owner[p] === which).length;
    if (inside) all.push(...three);
    if (inside === 3) faces.push(...three.map((p) => number.get(p)!));
  }
  const line = middleLine({ position: points, triangles: Uint32Array.from(all) }, own, STEPS);
  if (!line.length) return 'too short to have a line through its middle';
  const { limb, skin } = lineThrough(line, points, own),
    around = new Around(limb, points, own, skin, faces),
    stretch = around.stretch;
  return stretch
    ? { name, limb, around, from: stretch[0], to: stretch[1] }
    : 'no long faces that could be told as a surface around one line';
}

/** The line brought into the middle of a form and out to its tip, and where every point of it lies on that: three numbers a point. */
function lineThrough(
  line: readonly Vec[],
  points: ArrayLike<number>,
  own: readonly number[],
): { readonly limb: CaughtLimb; readonly skin: Float64Array } {
  const skin = new Float64Array(own.length * 3);
  let limb = new CaughtLimb(line);
  for (let round = 0; ; round++) {
    let end = 0;
    own.forEach((p, i) => {
      limb.lies(points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!, skin.subarray(i * 3, i * 3 + 3));
      end = Math.max(end, skin[i * 3]!);
    });
    limb.measure(skin);
    if (round >= CENTERS + EVENS && ((end <= limb.longM + REACHES && limb.room(skin) > ROOM) || round === CENTERS + EVENED))
      return { limb, skin };
    limb = round < CENTERS ? limb.centered(end) : limb.evened(end);
  }
}

/** The skin of a form as a surface around its line: how far out it lies, row by row along and way by way around. */
export class Around {
  /** From where to where, m along, his skin has to be made anew: every place between is covered once. */
  readonly stretch: readonly [number, number] | undefined;
  /** +1 or -1: which way his faces run, seen on the surface unrolled. */
  readonly hand: number;
  readonly thickM: number;
  private readonly rows: number;
  private readonly out: Float64Array;

  constructor(limb: CaughtLimb, points: ArrayLike<number>, own: readonly number[], skin: Float64Array, faces: readonly number[]) {
    const rows = Math.floor(limb.longM / ROW_M) + 1,
      out = new Float64Array(rows * WAYS),
      sum = new Int16Array(rows * WAYS),
      /** How many of the faces that cross a row run the one way, and how many the other. */
      runs = [new Uint32Array(rows), new Uint32Array(rows)] as const,
      long = new Float64Array(rows),
      crossed = new Float64Array(rows),
      /** The innermost and the outermost of the layers over a place, m. */
      inmost = new Float64Array(rows * WAYS).fill(Infinity),
      outmost = new Float64Array(rows * WAYS);
    /** Where the edge from the one point to the other crosses a row: in ways around, counted on from the point that lies less far along. In steps so fine that nobody sees them, and that stay whole when turns are added. */
    const crossing = (p: number, q: number, s: number): number => {
      const [a, b] = skin[p * 3]! < skin[q * 3]! ? [p, q] : [q, p],
        f = (s - skin[a * 3]!) / (skin[b * 3]! - skin[a * 3]!);
      return Math.round(((skin[a * 3 + 1]! + f * wrapped(skin[b * 3 + 1]! - skin[a * 3 + 1]!)) / TURN) * WAYS * STEPS_A_WAY) / STEPS_A_WAY;
    };
    for (let t = 0; t < faces.length; t += 3) {
      const three = [faces[t]!, faces[t + 1]!, faces[t + 2]!] as const,
        s = three.map((p) => skin[p * 3]!) as [number, number, number],
        first = skin[three[0] * 3 + 1]!,
        a = three.map((p) => first + wrapped(skin[p * 3 + 1]! - first)) as [number, number, number],
        far = three.map((p) => skin[p * 3 + 2]!) as [number, number, number],
        area = (s[1] - s[0]) * (a[2] - a[0]) - (s[2] - s[0]) * (a[1] - a[0]),
        longest = Math.max(
          ...(
            [
              [0, 1],
              [1, 2],
              [2, 0],
            ] as const
          ).map(([i, j]) => Math.hypot(...[0, 1, 2].map((c) => points[own[three[i]]! * 3 + c]! - points[own[three[j]]! * 3 + c]!))),
        ),
        last = Math.min(rows - 1, Math.floor(Math.max(...s) / ROW_M));
      for (let row = Math.max(0, Math.ceil(Math.min(...s) / ROW_M)); row <= last; row++) {
        const at = row * ROW_M,
          // first the edge on which it goes on along the form, then the one on which it comes back
          cuts = (
            [
              [0, 1],
              [1, 2],
              [2, 0],
            ] as const
          )
            .filter(([i, j]) => s[i] <= at !== s[j] <= at)
            .sort(([i], [k]) => s[i] - s[k]);
        long[row] = Math.max(long[row]!, longest);
        if (cuts.length !== 2 || !area) continue;
        // both edges are told as the faces beside them tell them, and which way it runs by nothing but their order: so no place between two faces is missed or counted twice
        const [one, other] = cuts.map(([i, j]) => crossing(three[i], three[j], at)) as [number, number],
          [i, j] = cuts[0]!,
          [k, l] = cuts[1]!,
          on = (x: number, y: number): number => ((a[x]! + ((at - s[x]!) / (s[y]! - s[x]!)) * (a[y]! - a[x]!)) / TURN) * WAYS,
          turns = WAYS * Math.round((on(k, l) - on(i, j) - (other - one)) / WAYS),
          runsOn = one < other + turns,
          sign = runsOn ? 1 : -1,
          [low, high] = runsOn ? [one, other + turns] : [other + turns, one];
        crossed[row]!++;
        runs[runsOn ? 0 : 1][row]!++;
        for (let way = Math.ceil(low); way < high; way++) {
          const x = Math.ceil(way) - one + on(i, j),
            angle = (x / WAYS) * TURN,
            u = ((at - s[0]) * (a[2] - a[0]) - (s[2] - s[0]) * (angle - a[0])) / area,
            v = ((s[1] - s[0]) * (angle - a[0]) - (at - s[0]) * (a[1] - a[0])) / area,
            here = far[0] + u * (far[1] - far[0]) + v * (far[2] - far[0]),
            place = row * WAYS + (((way % WAYS) + WAYS) % WAYS);
          out[place]! += sign * here;
          sum[place]! += sign;
          inmost[place] = Math.min(inmost[place]!, here);
          outmost[place] = Math.max(outmost[place]!, here);
        }
      }
    }
    let turns = 0;
    for (const one of sum) turns += one;
    this.hand = Math.sign(turns) || 1;
    this.rows = rows;
    this.thickM = Math.max(...limb.half);
    const deep = outmost.map((far, place) => (sum[place] ? far - inmost[place]! : 0)),
      /** Rows where every place is covered once and folds are no deeper than folds; and those of them that are true sections of the form. */
      isKnown = Array.from({ length: rows }, (_, row) => {
        for (let place = row * WAYS; place < (row + 1) * WAYS; place++) if (sum[place] !== this.hand || deep[place]! > FOLD_M) return false;
        return true;
      }),
      tip = Math.floor((limb.longM - TIP * limb.half.at(-1)!) / ROW_M),
      isSection = isKnown.map((known, row) => {
        const ring = outmost.subarray(row * WAYS, (row + 1) * WAYS),
          mean = ring.reduce((all, far) => all + far, 0) / WAYS;
        return known && row <= tip && ring.reduce((most, far) => Math.max(most, far), 0) <= ASKEW * mean;
      }),
      /** How many faces run back there. */
      back = runs[this.hand > 0 ? 1 : 0],
      found = stretchIn(long, isSection, back, (row) => isOneRing(faces, skin, row * ROW_M));
    this.stretch = found && [found[0] * ROW_M, found[1] * ROW_M];
    for (let k = 0; k < out.length; k++) out[k]! *= this.hand;
    if (found) {
      let [begin, end] = found;
      while (isKnown[begin - 1]) begin--;
      while (isKnown[end + 1]) end++;
      this.out = evenedOut(out, { long, crossed, deep: spreadOut(deep, limb) }, begin, end);
    } else this.out = out;
  }

  /** How far out the surface lies there, m. */
  far(s: number, angle: number): number {
    const x = Math.min(Math.max(s / ROW_M, 0), this.rows - 1.000001),
      y = (angle / TURN + 4) * WAYS,
      [row, way] = [Math.floor(x), Math.floor(y)],
      [f, g] = [x - row, y - way],
      at = (i: number, j: number): number => this.out[(row + i) * WAYS + ((way + j) % WAYS)]!;
    return (1 - f) * ((1 - g) * at(0, 0) + g * at(0, 1)) + f * ((1 - g) * at(1, 0) + g * at(1, 1));
  }
}

/** The longest stretch of rows that are covered once, from the first to the last one with long faces in it, m along. It ends at the next row where nothing is folded, or where there is none, where the fewest faces are; and always where his skin is cut in one ring. */
function stretchIn(
  long: Float64Array,
  isSection: readonly boolean[],
  back: ArrayLike<number>,
  isRing: (row: number) => boolean,
): readonly [number, number] | undefined {
  let best: readonly [number, number] | undefined;
  for (let begin = 0; begin < long.length; begin++) {
    if (!isSection[begin] || isSection[begin - 1]) continue;
    let end = begin;
    while (isSection[end + 1]) end++;
    // the cut may stray from its row, by less than one: the outermost rows are no place for it
    const rows = Array.from({ length: Math.max(0, end - begin - 1) }, (_, k) => begin + 1 + k),
      isLong = rows.filter((row) => long[row]! > LONG_M);
    if (!isLong.length) continue;
    // `sort` leaves rows with as many folded faces in their order: the nearest first
    const clean = (some: readonly number[]): number | undefined => [...some].sort((a, b) => back[a]! - back[b]!).find(isRing),
      first = clean(rows.filter((row) => row <= isLong[0]!).reverse()),
      last = clean(rows.filter((row) => row >= isLong.at(-1)!));
    if (first !== undefined && last !== undefined && last - first > (best ? best[1] - best[0] : (WORTH * LONG_M) / ROW_M))
      best = [first, last];
  }
  return best;
}

/** Whether his skin is cut in one closed line there, and not in several, `at` m along. */
function isOneRing(faces: readonly number[], skin: Float64Array, at: number): boolean {
  const leads = new Map<string, string>(),
    end = (edge: string): string => {
      let to = edge;
      while (leads.get(to) !== to) to = leads.get(to)!;
      return to;
    };
  let rings = 0;
  for (let t = 0; t < faces.length; t += 3) {
    const cut = [0, 1, 2].flatMap((e) => {
      const [p, q] = [faces[t + e]!, faces[t + ((e + 1) % 3)]!];
      return skin[p * 3]! <= at === skin[q * 3]! <= at ? [] : [p < q ? `${p},${q}` : `${q},${p}`];
    });
    if (cut.length !== 2) continue;
    for (const edge of cut)
      if (!leads.has(edge)) {
        leads.set(edge, edge);
        rings++;
      }
    const [a, b] = [end(cut[0]!), end(cut[1]!)];
    if (a === b) continue;
    leads.set(a, b);
    rings--;
  }
  return rings === 1;
}

/** For every place how deep the deepest fold beside it is, going over softly. */
function spreadOut(deep: Float64Array, { half, longM }: CaughtLimb): Float64Array {
  const rows = deep.length / WAYS,
    beyond = Math.round(BEYOND_M / ROW_M),
    /** The greatest within reach, then the mean over half of it: along, then around. */
    along = new Float64Array(deep.length),
    out = new Float64Array(deep.length);
  for (const [from, into, isMost] of [
    [deep, along, true],
    [along, out, false],
  ] as const) {
    const reach = isMost ? beyond : beyond / 2,
      between = new Float64Array(deep.length);
    for (let row = 0; row < rows; row++) {
      const aside = Math.round(
          ((BESIDE_M / Math.max(half[Math.min(STEPS, Math.round(((row * ROW_M) / longM) * STEPS))]!, 1)) * WAYS) / TURN,
        ),
        wide = Math.min(isMost ? aside : Math.ceil(aside / 2), WAYS / 2);
      for (let way = 0; way < WAYS; way++) {
        let sum = 0;
        for (let k = -wide; k <= wide; k++) {
          const one = from[row * WAYS + ((way + k + WAYS) % WAYS)]!;
          sum = isMost ? Math.max(sum, one) : sum + one / (2 * wide + 1);
        }
        between[row * WAYS + way] = sum;
      }
    }
    for (let row = 0; row < rows; row++)
      for (let way = 0; way < WAYS; way++) {
        let sum = 0;
        for (let k = -reach; k <= reach; k++) {
          const one = between[Math.min(Math.max(row + k, 0), rows - 1) * WAYS + way]!;
          sum = isMost ? Math.max(sum, one) : sum + one / (2 * reach + 1);
        }
        into[row * WAYS + way] = sum;
      }
  }
  return out;
}

/** The surface without the grain of his faces: a mean over a window about as long and wide as they are there, narrower and narrower toward both ends of what is known of it, the rows from `first` to `last`. */
function evenedOut(
  out: Float64Array,
  { long, crossed, deep }: { readonly long: Float64Array; readonly crossed: Float64Array; readonly deep: Float64Array },
  first: number,
  last: number,
): Float64Array {
  const bell = (x: number, wide: number): number => Math.exp(-0.5 * (x / wide) ** 2),
    along = Float64Array.from(out),
    both = Float64Array.from(out);
  for (let row = first + 1; row < last; row++) {
    const room = Math.min(row - first, last - row),
      wide = Math.min((ALONG * long[row]!) / ROW_M, room / 3),
      reach = Math.floor(3 * wide);
    if (reach < 1) continue;
    let all = 0;
    along.fill(0, row * WAYS, (row + 1) * WAYS);
    for (let k = -reach; k <= reach; k++) {
      const w = bell(k, wide);
      all += w;
      for (let way = 0; way < WAYS; way++) along[row * WAYS + way]! += w * out[(row + k) * WAYS + way]!;
    }
    for (let way = 0; way < WAYS; way++) along[row * WAYS + way]! /= all;
  }
  for (let row = first; row <= last; row++) {
    const fades = smooth(Math.min(row - first, last - row) / (FADES_M / ROW_M));
    let thick = 0;
    for (let place = row * WAYS; place < (row + 1) * WAYS; place++) thick += along[place]! / WAYS;
    for (let way = 0; way < WAYS; way++) {
      const byFold = (DEEP * deep[row * WAYS + way]! * WAYS) / (TURN * Math.max(thick, 1)),
        wide = fades * Math.max((AROUND * WAYS) / Math.max(crossed[row]!, 1), byFold),
        reach = Math.min(Math.ceil(3 * wide), WAYS / 2);
      let [sum, all] = [0, 0];
      for (let k = -reach; k <= reach; k++) {
        const w = wide > 0 ? bell(k, wide) : Number(!k);
        all += w;
        sum += w * along[row * WAYS + ((way + k + WAYS) % WAYS)]!;
      }
      both[row * WAYS + way] = sum / all;
    }
  }
  return both;
}

// --- the fine file

/** His fine file with even nets instead of his faces on those stretches; points that no face needs any more are gone. */
function netted(
  { points: his, triangles }: Original,
  forms: readonly { readonly form: Form; readonly which: number }[],
  owner: ArrayLike<number>,
): Original {
  const points = Array.from(his),
    lies = new Float64Array(3);
  let faces = squaresOf(triangles);
  for (const { form, which } of forms) {
    const { limb, around, from, to } = form,
      along = new Map<number, number>(),
      angle = new Map<number, number>(),
      sOf = (p: number): number => {
        const known = along.get(p);
        if (known !== undefined) return known;
        limb.lies(points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!, lies);
        along.set(p, lies[0]!);
        angle.set(p, lies[1]!);
        return lies[0]!;
      },
      /** New points where edges cross the ring at `from` (0) or `to` (1), by edge; and where around they lie. */
      rings = [new Map<string, number>(), new Map<string, number>()] as const,
      wayOf = new Map<number, number>(),
      /** Which new points a face of his joins along the cut. */
      joined = new Map<number, number[]>(),
      kept: number[] = [];
    const cut = (ring: 0 | 1, p: number, q: number): number => {
      const at = ring ? to : from,
        [a, b] = sOf(p) < sOf(q) ? [p, q] : [q, p],
        key = `${a},${b}`,
        known = rings[ring].get(key);
      if (known !== undefined) return known;
      const long = sOf(b) - sOf(a),
        least = Math.min(LEAST_CUT_M / long, 0.5),
        f = Math.min(Math.max((at - sOf(a)) / long, least), 1 - least),
        s = sOf(a) + f * long,
        way = wrapped(angle.get(a)! + f * wrapped(angle.get(b)! - angle.get(a)!)),
        made = points.length / 3;
      points.push(...limb.place(s, way, around.far(s, way)));
      rings[ring].set(key, made);
      wayOf.set(made, way);
      return made;
    };
    const side = (p: number): number => (sOf(p) > to ? 1 : sOf(p) > from ? 0 : -1);
    for (let f = 0; f < faces.length; f += 4) {
      const [a, b, c, d] = faces.slice(f, f + 4) as [number, number, number, number],
        halves =
          c === d
            ? [[a, b, c]]
            : [
                [a, b, c],
                [a, c, d],
              ],
        // the form is whole without any triangle that belongs to it only in part, or to the net of one before it
        isIts = halves.map((three) => three.every((p) => p < owner.length && owner[p] === which));
      if (!halves.some((three, k) => isIts[k] && three.some((p) => side(p) === 0))) {
        kept.push(a, b, c, d);
        continue;
      }
      halves.forEach((three, k) => {
        const { faces: rest, cuts } = isIts[k] ? outside(three, side, cut) : { faces: [...three, three[2]!], cuts: undefined };
        kept.push(...rest);
        if (cuts) for (const [p, q] of [cuts, [cuts[1], cuts[0]] as const]) joined.set(p, [...(joined.get(p) ?? []), q]);
      });
    }
    // the net, and both seams
    const columns = 4 * Math.ceil((TURN * around.thickM) / NET_WAY_M / 4),
      count = Math.max(2, Math.ceil((to - from) / NET_ROW_M) - 1),
      angles = Array.from({ length: columns }, (_, k) => wrapped((k / columns) * TURN)),
      begins = points.length / 3,
      net = (row: number, k: number): number => begins + row * columns + (k % columns);
    for (let row = 0; row < count; row++) {
      const s = from + ((row + 1) * (to - from)) / (count + 1);
      for (const way of angles) points.push(...limb.place(s, way, around.far(s, way)));
    }
    /** Faces run round the way his do. */
    const add = (a: number, b: number, c: number, d: number): void => {
      if (around.hand < 0) kept.push(a, b, c, d);
      else if (c === d) kept.push(a, c, b, b);
      else kept.push(a, d, c, b);
    };
    for (let row = 0; row + 1 < count; row++)
      for (let k = 0; k < columns; k++) add(net(row, k), net(row, k + 1), net(row + 1, k + 1), net(row + 1, k));
    const ringOf = (row: number): Ring => angles.map((way, k) => [way, net(row, k)] as const),
      cutOf = (ring: 0 | 1): Ring => followed([...rings[ring].values()], joined).map((p) => [wayOf.get(p)!, p] as const);
    zip(cutOf(0), ringOf(0), add);
    zip(ringOf(count - 1), cutOf(1), add);
    faces = kept;
  }
  // only what a face needs
  const number = new Map<number, number>(),
    left: number[] = [],
    told = faces.map((p) => {
      const known = number.get(p);
      if (known !== undefined) return known;
      number.set(p, number.size);
      left.push(points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!);
      return number.size - 1;
    });
  return { points: Float32Array.from(left), triangles: trianglesOf(told) };
}

/** What of a triangle lies outside of the stretch, as faces of four points, and between which two new points it was cut: `side` -1 before, 0 in, 1 behind it. */
function outside(
  three: readonly number[],
  side: (p: number) => number,
  cut: (ring: 0 | 1, p: number, q: number) => number,
): { readonly faces: readonly number[]; readonly cuts: readonly [number, number] | undefined } {
  const sides = three.map(side);
  if (sides.includes(-1) && sides.includes(1)) throw new Error('A face of his reaches over a whole stretch');
  const ring = sides.includes(-1) ? 0 : 1,
    piece: number[] = [],
    cuts: number[] = [];
  three.forEach((p, k) => {
    if (sides[k]) piece.push(p);
    if (!sides[k] === !sides[(k + 1) % 3]) return;
    cuts.push(cut(ring, p, three[(k + 1) % 3]!));
    piece.push(cuts.at(-1)!);
  });
  if (piece.length < 3) return { faces: [], cuts: undefined };
  return { faces: [...piece, ...piece.slice(-1)].slice(0, 4), cuts: cuts as unknown as readonly [number, number] };
}

/** A closed cut around a form, from point to point; toward greater directions. */
function followed(cuts: readonly number[], joined: ReadonlyMap<number, readonly number[]>): readonly number[] {
  const line = [cuts[0]!];
  for (let before = -1; ; ) {
    const here = line.at(-1)!,
      next = joined.get(here)!.find((p) => p !== before);
    if (next === undefined || next === line[0]) break;
    before = here;
    line.push(next);
  }
  if (line.length !== cuts.length)
    throw new Error(`A cut around a thin form is no ring: ${line.length} of its ${cuts.length} points hang together`);
  return line;
}

/** A ring of points: the direction of each, rad, and its number. */
type Ring = readonly (readonly [number, number])[];
/** Faces between two rings, the first one less far along; `add` takes them as they lie on the unrolled surface: around first, then along. */
function zip(before: Ring, behind: Ring, add: (a: number, b: number, c: number, d: number) => void): void {
  /** The ring from the point on that is nearest to this direction, with its directions counted on without a jump, and once more its first point at the end. */
  const unrolledFrom = (ring: Ring, begin: number): Ring => {
      const near = ring.reduce(
          (best, [way], k) => (Math.abs(wrapped(way - begin)) < Math.abs(wrapped(ring[best]![0] - begin)) ? k : best),
          0,
        ),
        turned = [...ring.slice(near), ...ring.slice(0, near)],
        ways = [begin + wrapped(turned[0]![0] - begin)];
      for (let k = 1; k <= turned.length; k++) ways.push(ways[k - 1]! + wrapped(turned[k % turned.length]![0] - ways[k - 1]!));
      // toward greater directions
      const isBack = ways.at(-1)! < ways[0]!,
        points = ways.map((way, k) => [way, turned[k % turned.length]![1]] as const);
      return isBack ? points.reverse().map(([way, p]) => [way + TURN, p] as const) : points;
    },
    low = unrolledFrom(before, before[0]![0]),
    high = unrolledFrom(behind, low[0]![0]),
    [m, n] = [low.length - 1, high.length - 1],
    [P, Q] = [(i: number): number => low[i]![1], (j: number): number => high[j]![1]];
  for (let i = 0, j = 0; i < m || j < n; )
    if (i < m && (j === n || low[i + 1]![0] <= high[j + 1]![0])) {
      add(P(i), P(i + 1), Q(j), Q(j));
      i++;
    } else {
      add(P(i), Q(j + 1), Q(j), Q(j));
      j++;
    }
}

// --- the coarser file

/** His points of the coarser file on the same surface; where its triangles lie folded or wound about the form, they are opened out first. */
function laidOn(
  { limb, around, from, to }: Form,
  { position, layout }: Parts,
  { triangles, weld, index }: Sculpture,
  owner: Int8Array,
  which: number,
): { readonly places: Float32Array; readonly moved: number; readonly left: number } {
  const own = [...owner.keys()].filter((p) => owner[p] === which && weld[p] === p),
    number = new Map(own.map((p, i) => [p, i])),
    mine = [...Array(triangles.length / 3).keys()].filter((t) => [0, 1, 2].every((e) => number.has(triangles[t * 3 + e]!))),
    three = (t: number, of: (corner: number) => number): readonly [number, number, number] => [of(t * 3), of(t * 3 + 1), of(t * 3 + 2)],
    lies = new Float64Array(own.length * 3);
  own.forEach((p, i) => {
    limb.lies(position[p * 3]!, position[p * 3 + 1]!, position[p * 3 + 2]!, lies.subarray(i * 3, i * 3 + 3));
  });
  const skin: Wrapped = {
      faces: mine.map((t) => three(t, (corner) => number.get(triangles[corner]!)!)),
      seats: mine.map((t) => three(t, (corner) => index[corner]!)),
      layout,
      lies,
      size: metersOn(position, layout, index),
    },
    isIn = (i: number): boolean => lies[i * 3]! > from && lies[i * 3]! < to,
    may = own.map((_, i) => isIn(i)),
    { moved, left } = openedOut(skin, (i) => may[i]!),
    places = position.slice();
  // what does not open out wholly stays as he has it
  if (left) return { places, moved: 0, left };
  own.forEach((p, i) => {
    if (!may[i]) return;
    const [s, angle, far] = [lies[i * 3]!, lies[i * 3 + 1]!, lies[i * 3 + 2]!],
      share = moved.has(i) ? 1 : smooth(Math.min(s - from, to - s) / FADES_M);
    places.set(limb.place(s, angle, far + share * (around.far(s, angle) - far)), p * 3);
  });
  weld.forEach((first, p) => {
    if (first !== p) places.copyWithin(p * 3, first * 3, first * 3 + 3);
  });
  return { places, moved: moved.size, left };
}

/** Meters a unit of the layout, by the edges of all triangles in the mean. */
function metersOn(position: ArrayLike<number>, layout: ArrayLike<number>, index: ArrayLike<number>): number {
  let [long, flat] = [0, 0];
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [p, q] = [index[t + e]!, index[t + ((e + 1) % 3)]!];
      long += Math.hypot(
        position[q * 3]! - position[p * 3]!,
        position[q * 3 + 1]! - position[p * 3 + 1]!,
        position[q * 3 + 2]! - position[p * 3 + 2]!,
      );
      flat += Math.hypot(layout[q * 2]! - layout[p * 2]!, layout[q * 2 + 1]! - layout[p * 2 + 1]!);
    }
  return long / flat;
}
