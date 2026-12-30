/**
 * Owns: a path that he shall swim: a smooth line through given places, and when he shall be where; and what he has to wish
 *   for to stay on it from where he is: how fast, which course, up or down. He is not pulled along the line. He swims it by
 *   himself, slows down where it bends, cuts a corner that is too narrow for him, and comes back to it.
 * Does not own: how he fulfills a wish (pilot.ts).
 * Meters and seconds.
 */
import { LOOKS } from './detour.ts';
import type { Remembers } from './memory.ts';
import { smooth } from './vec.ts';

type Vec = readonly [number, number, number];

export interface Station {
  readonly at: Vec;
  /** When he shall be there; without it he passes at his own pace, also behind the last one that has a time. Later stations need later times. */
  readonly when?: number | undefined;
}

/** What he shall wish for: m/s ahead, his heading (0 is along z, more is to his left), rad, and m/s up. */
export interface Next {
  readonly pace: number;
  readonly course: number;
  readonly climb: number;
  /** The place on the line for which he heads, and the one as far ahead as he looks for what stands in his way, m. */
  readonly along: readonly [Vec, Vec];
}
/** What the traveler has to know of him: his length, m, a scaled second, s, his full pace ahead and straight up, m/s, his fastest turn, rad/s. */
export interface Able {
  readonly lengthM: number;
  readonly scaledS: number;
  readonly fullPace: number;
  readonly fullClimb: number;
  readonly fullTurn: number;
}

/** Pieces between two stations when the length of the line is measured. */
const PIECES = 48;

export class Path {
  /** Points on the line, three numbers each, and how far along the line each of them lies. */
  private readonly points: Float64Array;
  private readonly far: Float64Array;
  /** The stations that have a time: how far along they lie, and when he shall be there. */
  private readonly times: readonly { readonly far: number; readonly when: number }[];
  readonly length: number;
  readonly stations: readonly Station[];
  /** Share of his full pace at which he swims it where no times say otherwise. */
  readonly pace: number;

  constructor(stations: readonly Station[], pace = AT_EASE) {
    this.stations = stations;
    this.pace = pace;
    if (stations.length < 2) throw new Error('A path needs a station to go to');
    if (!(pace > 0 && pace <= 1))
      throw new TypeError(`The pace of a path is ${String(pace)}: it is a share of his full pace, more than 0 and up to 1`);
    stations.forEach(({ at, when = 0 }, k) => {
      if (at?.length !== 3 || !at.every(Number.isFinite) || !Number.isFinite(when))
        throw new TypeError(`Station ${k} of the path is no place of three numbers, or its time is none`);
    });
    const places = stations.map(({ at }) => at),
      count = (stations.length - 1) * PIECES + 1;
    this.points = new Float64Array(count * 3);
    this.far = new Float64Array(count);
    for (let k = 0; k < count; k++) {
      const i = Math.min(Math.floor(k / PIECES), places.length - 2),
        place = between(places, i, k / PIECES - i);
      this.points.set(place, k * 3);
      if (k) this.far[k] = this.far[k - 1]! + Math.hypot(...place.map((x, c) => x - this.points[k * 3 - 3 + c]!));
    }
    this.length = this.far[count - 1]!;
    this.times = stations.flatMap(({ when }, k) => (when === undefined ? [] : [{ far: this.far[k * PIECES]!, when }]));
    this.times.forEach(({ when }, k) => {
      if (k && !(when > this.times[k - 1]!.when)) throw new Error('Every station has to be later than the one before it');
    });
  }

  /** The place so far along the line; before its beginning and after its end the first and the last. */
  placeAt(far: number): Vec {
    const { points } = this,
      k = this.pieceAt(far),
      share = Math.min(1, Math.max(0, (far - this.far[k]!) / (this.far[k + 1]! - this.far[k]! || 1)));
    return [0, 1, 2].map((c) => points[k * 3 + c]! + share * (points[k * 3 + 3 + c]! - points[k * 3 + c]!)) as unknown as Vec;
  }

  /** The same, but straight on beyond the end. */
  beyond(far: number): Vec {
    const over = far - this.length;
    if (over <= 0) return this.placeAt(far);
    const { points } = this,
      end = points.subarray(points.length - 3),
      last = points.subarray(points.length - 6, points.length - 3),
      size = Math.hypot(...end.map((x, c) => x - last[c]!)) || 1;
    return [0, 1, 2].map((c) => end[c]! + (over * (end[c]! - last[c]!)) / size) as unknown as Vec;
  }

  /** Which way the line goes there, seen from above, rad, and how much of it goes that way and not up or down, 0 to 1. */
  courseAt(far: number): { readonly course: number; readonly level: number } {
    const { points } = this,
      k = this.pieceAt(Math.min(far, this.length)) * 3,
      [x, y, z] = [0, 1, 2].map((c) => points[k + 3 + c]! - points[k + c]!) as unknown as Vec,
      level = Math.hypot(x, z);
    return { course: Math.atan2(x, z), level: level / (Math.hypot(level, y) || 1) };
  }

  /** How far along the line the place lies that is nearest to `at`, looked for between `from` and `to`. */
  nearest(at: Vec, from: number, to: number): number {
    const { points } = this;
    let best = from,
      least = Infinity;
    for (let k = this.pieceAt(from); k < this.far.length - 1 && this.far[k]! <= to; k++) {
      const [a, b] = [points.subarray(k * 3, k * 3 + 3), points.subarray(k * 3 + 3, k * 3 + 6)],
        way = [0, 1, 2].map((c) => b[c]! - a[c]!),
        size = this.far[k + 1]! - this.far[k]!,
        share = Math.min(1, Math.max(0, way.reduce((sum, x, c) => sum + x * (at[c]! - a[c]!), 0) / (size * size || 1))),
        far = this.far[k]! + share * size,
        off = Math.hypot(...way.map((x, c) => a[c]! + share * x - at[c]!));
      if (off < least && far >= from && far <= to) [least, best] = [off, far];
    }
    return best;
  }

  /** All that it was made of as numbers, for `Path.of`: the pace, then four numbers a station, its place and its time, or -1. */
  get numbers(): readonly number[] {
    return [this.pace, ...this.stations.flatMap(({ at, when = -1 }) => [...at, when])];
  }
  static of([pace, ...numbers]: readonly number[]): Path {
    const stations = Array.from({ length: numbers.length / 4 }, (_, k): Station => {
      const [x, y, z, when] = numbers.slice(k * 4, k * 4 + 4) as [number, number, number, number];
      return { at: [x, y, z], when: when < 0 ? undefined : when };
    });
    return new Path(stations, pace);
  }

  /** How far along he shall be at a time, and how fast he shall go then; undefined when the stations do not say it, or not any more. From rest to rest, and without a stop at the stations between. */
  dueAt(time: number): { readonly far: number; readonly pace: number } | undefined {
    const { times } = this;
    if (times.length < 2) return undefined;
    const [first, last] = [times[0]!, times.at(-1)!];
    if (time <= first.when) return { far: first.far, pace: 0 };
    if (time >= last.when) return this.goesOn ? undefined : { far: last.far, pace: 0 };
    const k = times.findIndex(({ when }) => when > time),
      [a, b] = [times[k - 1]!, times[k]!],
      span = b.when - a.when,
      t = (time - a.when) / span,
      [from, to] = [this.paceAt(k - 1) * span, this.paceAt(k) * span],
      way = b.far - a.far;
    // the cubic that lies in both stations and passes each of them as fast as its neighbors say
    return {
      far: a.far + t * (from + t * (3 * way - 2 * from - to + t * (from + to - 2 * way))),
      pace: (from + t * (2 * (3 * way - 2 * from - to) + 3 * t * (from + to - 2 * way))) / span,
    };
  }

  /** Behind the last station that has a time there are others. */
  private get goesOn(): boolean {
    return this.times.at(-1)!.far < this.length;
  }

  /** When he should have been so far along, s; undefined when the stations do not say it. */
  whenAt(far: number): number | undefined {
    const [first, last] = [this.times[0], this.times.at(-1)];
    if (!first || !last || first === last || far > last.far) return undefined;
    let [early, late] = [first.when, last.when];
    for (let k = 0; k < 40; k++) {
      const middle = (early + late) / 2;
      if (this.dueAt(middle)!.far < far) early = middle;
      else late = middle;
    }
    return early;
  }

  /** How fast he passes a station that has a time: never so fast that he would have to come back. */
  private paceAt(k: number): number {
    const { times } = this,
      [a, b, c] = [times[k - 1], times[k]!, times[k + 1]];
    if (a && !c && this.goesOn) return (b.far - a.far) / (b.when - a.when);
    if (!a || !c) return 0;
    const [before, after] = [(b.far - a.far) / (b.when - a.when), (c.far - b.far) / (c.when - b.when)];
    return (2 * before * after) / (before + after || 1);
  }

  private pieceAt(far: number): number {
    let low = 0,
      high = this.far.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.far[middle]! <= far) low = middle;
      else high = middle;
    }
    return low;
  }
}

/** Without times he swims a path at this share of his full pace. */
const AT_EASE = 0.7;
/** He makes up for lost time in about so many scaled s, slows down so long before the end, and stops so many lengths before it: he glides on. */
const CATCHES_UP = 6,
  SLOWS = 8,
  GLIDES = 0.04;
/** So many lengths before its end he counts as there; when something has taken him so far away from it again he sets out anew. */
const ARRIVED = 0.06,
  COMES_BACK = 0.5;
/** He heads for the place on the line that he would reach in so many scaled s, but never for one nearer or farther than this, lengths. */
const HEADS_FOR = 8,
  NEAREST = 0.35,
  FARTHEST = 1.2;
/** In a bend he goes no faster than lets him turn with this share of his fastest turn. */
const TURNS_WITH = 0.7;
/** The place on the line that is nearest to him is looked for no farther ahead than this, lengths: or a narrow loop would be left out. */
const COMES_ON = 0.5;
/** A way whose slope has a sine above the first number he begins to rise or sink hanging, and above the second he does nothing else: he then goes ahead or back to stay on the line and turns only as fast as it takes him aside, in full from this share of his full pace on. */
const HANGS = [0.85, 0.98] as const,
  HURRIES = 0.25;

/** Someone on a path: how far he has come, and what he wishes for next. */
export class Traveler implements Remembers {
  private line: Path | undefined;
  /** How far along the line he is, m, how long he has been on it, s, and whether he is there: 1. */
  private readonly on = { far: 0, time: 0, there: 0 };

  /** The line he is on. A new one begins now, wherever he is. */
  get path(): Path | undefined {
    return this.line;
  }
  set path(path: Path | undefined) {
    this.line = path;
    Object.assign(this.on, { far: 0, time: 0, there: 0 });
  }
  get memory(): Remembers['memory'] {
    return [this.on];
  }
  /** Share of the line that lies behind him: 1 when he is there. */
  get done(): number {
    return this.line ? Math.max(this.on.there, this.line.length ? this.on.far / this.line.length : 1) : 0;
  }
  /** So many seconds he is behind the times of the line; nothing once he is there. */
  get late(): number {
    const { line, on } = this,
      due = line && !on.there ? line.whenAt(on.far) : undefined;
    return due === undefined ? 0 : Math.max(0, on.time - due);
  }

  /** `at`, `heading`: where he is and points now; `aside`: how far beside the way to the line he goes just now, round something, rad. Nothing when he is on no path. */
  next(seconds: number, at: Vec, heading: number, { lengthM, scaledS, fullPace, fullClimb, fullTurn }: Able, aside = 0): Next | undefined {
    const { on } = this,
      end = this.line?.placeAt(this.line.length);
    if (end && on.there && Math.hypot(...at.map((x, c) => x - end[c]!)) > COMES_BACK * lengthM)
      this.path = new Path([{ at }, { at: end }], this.line!.pace);
    const { line: path } = this;
    if (!path) return undefined;
    on.time += seconds;
    on.far = path.nearest(at, on.far, on.far + COMES_ON * lengthM);
    if (path.length - on.far < ARRIVED * lengthM) on.there = 1;
    const due = path.dueAt(on.time),
      left = path.length - on.far,
      eager = due ? due.pace + (due.far - on.far) / (CATCHES_UP * scaledS) : path.pace * fullPace,
      // he glides on for a while when he stops, so he slows down in time
      wished = Math.max(0, Math.min(eager, (left - GLIDES * lengthM) / (SLOWS * scaledS), fullPace)),
      ahead = Math.max(NEAREST * lengthM, Math.min(FARTHEST * lengthM, wished * HEADS_FOR * scaledS)),
      goal = path.beyond(on.far + ahead),
      [x, y, z] = [goal[0] - at[0], goal[1] - at[1], goal[2] - at[2]],
      way = Math.max(Math.hypot(x, y, z), 1e-3 * lengthM),
      [level, slope] = [Math.hypot(x, z) / way, y / way],
      // how far the line turns until there: straight up and down it has no course
      [here, there] = [path.courseAt(on.far), path.courseAt(on.far + ahead)],
      bend = Math.abs(around(there.course - here.course)) * Math.min(here.level, there.level),
      along = Math.min(wished, (TURNS_WITH * fullTurn * ahead) / Math.max(bend, 1e-3), fullClimb / Math.max(Math.abs(slope), 1e-3)),
      // how far he has to turn himself; nose first he hardly sets out before that, hanging he goes ahead or back as he is
      off = level * way > 1e-3 * lengthM ? around(Math.atan2(x, z) - heading) : 0,
      hangs = smooth((Math.abs(slope) - HANGS[0]) / (HANGS[1] - HANGS[0])),
      nose = Math.max(0.1, Math.cos(Math.min(Math.abs(around(off + aside)), Math.PI / 2))),
      turns = Math.min(1, (along * level) / (HURRIES * fullPace));
    return {
      pace: along * level * (nose + hangs * (Math.cos(off) - nose)),
      course: heading + off * (1 + hangs * (turns - 1)),
      climb: along * slope * (nose + hangs * (1 - nose)),
      along: [goal, path.beyond(on.far + LOOKS * lengthM)],
    };
  }
}

/** The same angle between -pi and pi. */
const around = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));

/** A place on the smooth line through all of them (centripetal Catmull-Rom: it makes no loops between near and far stations). */
function between(places: readonly Vec[], i: number, t: number): Vec {
  const [p1, p2] = [places[i]!, places[i + 1]!],
    p0 = places[i - 1] ?? (p1.map((x, c) => 2 * x - p2[c]!) as unknown as Vec),
    p3 = places[i + 2] ?? (p2.map((x, c) => 2 * x - p1[c]!) as unknown as Vec),
    step = (a: Vec, b: Vec): number => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) || 1e-9,
    [t1, t2] = [step(p0, p1), step(p0, p1) + step(p1, p2)],
    t3 = t2 + step(p2, p3),
    x = t1 + t * (t2 - t1);
  const mix = (a: Vec, b: Vec, from: number, to: number): Vec =>
    [0, 1, 2].map((c) => (a[c]! * (to - x) + b[c]! * (x - from)) / (to - from)) as unknown as Vec;
  const [a, b, c] = [mix(p0, p1, 0, t1), mix(p1, p2, t1, t2), mix(p2, p3, t2, t3)];
  return mix(mix(a, b, 0, t2), mix(b, c, t1, t3), t1, t2);
}
