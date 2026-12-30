/**
 * Owns: the way round what stands ahead of him. He looks some lengths along the way he is wished to go. Where that comes too
 *   near to something he takes the shortest way round to the same place, past as many things as it takes: beside them, over
 *   them or under them, by places that lie around each (A*: Hart, Nilsson and Raphael 1968). Whether a stretch is free he
 *   looks only when it is the next one to go, and only what stands on one counts (Bohlin and Kavraki 2000): so a wood of
 *   many things costs him little. To climb costs him more, and so
 *   does leaving the way that he has chosen already: so he does not waver between two sides that are alike. He goes slower
 *   when he would be there before he has turned, and backs off from what he faces already.
 * Does not own: what is wished (game, path.ts), how he turns and climbs (pilot.ts), what happens when they touch (world.ts).
 * Lengths, rad: 0 along z, more to his left; up is more.
 */
import { follow } from './follow.ts';
import type { Remembers } from './memory.ts';
import { cross, dot, plus, unit, type Vec } from './vec.ts';
import type { Thing } from './world.ts';

/** So far ahead lies the place he wants to come to; when something stands there, up to so much farther. */
export const LOOKS = 2.5;
const FARTHER = 1.5;
/** So far his middle keeps from the skin of a thing: his fin reaches out nearly as far. Where no way is so wide, this share of it has to do. */
const CLEAR = 0.27,
  NARROW = 0.6;
/** Where he stands nearer than that already, his way may lead him nearer to it by this share of the room that is left. */
const LEAVES = 0.8;
/** So many places around each thing are tried, a little farther out than he has to keep: so that he can go from one to the next. After so many looks at a place or a stretch he gives up for this step. */
const AROUND = 8,
  OUTSIDE = 1.02 / Math.cos(Math.PI / AROUND),
  MOST_LOOKS = 400;
/** Going up or down costs so many times the height more, leaving the way that he has chosen so many lengths a rad. */
const CLIMBS = 1.5,
  LEAVING = 0.08;
/** He turns to a new way so softly, scaled s (follow.ts). */
const TAKES = 1;
/** Already so near that the way ahead is not free for this far, he goes back with this share of the wished pace, when he has to turn by more than so much, rad. */
const FACES = 0.03,
  BACKS = 0.3,
  TURNS = 0.25;

export interface Way {
  /** Beside the wished course and above the wished rise. */
  readonly aside: number;
  readonly up: number;
  /** Share of the wished pace; below 0 he backs off. */
  readonly pace: number;
}
/** A stretch of a thing between two of its places, told from where he is. */
interface Piece {
  readonly a: Vec;
  readonly b: Vec;
  readonly thick: readonly [number, number];
  /** So far he keeps from its skin; and on the way from where he is: there he may stand nearer already. */
  readonly clear: number;
  readonly leaves: number;
}
const HERE: Vec = [0, 0, 0];

export class Detour implements Remembers {
  /** How far aside and up he goes now, each with how fast that changes; and the way that he has chosen, aside and up, to which he goes over. */
  private readonly now = new Float64Array(4);
  private readonly chosen = new Float64Array(2);
  get memory(): readonly Float64Array[] {
    return [this.now, this.chosen];
  }
  /** How far beside the wished course he goes now. */
  get aside(): number {
    return this.now[0]!;
  }

  /**
   * `course`, `rise`: the way he is wished to go; `heading`: how he points; `pace`: how fast he shall go along it, back is
   * negative; `turns`: the fastest he can turn, rad a scaled second; `turnTakes`: how long he takes to turn so fast, scaled s.
   * `along`: the places in the world that he shall pass, when he swims a line: the last one some LOOKS ahead.
   */
  step(
    h: number,
    place: ArrayLike<number>,
    { course, rise, heading, pace, turns, turnTakes }: Record<'course' | 'rise' | 'heading' | 'pace' | 'turns' | 'turnTakes', number>,
    things: readonly Thing[],
    along?: readonly Vec[],
  ): Way {
    const { now, chosen } = this,
      back = pace < 0 ? Math.PI : 0,
      points = toward(heading + back, rise, 1),
      kept = chosen[0] || chosen[1] ? toward(course + back + chosen[0]!, rise + chosen[1]!, 1) : undefined,
      wished = along?.map((at): Vec => [at[0] - place[0]!, at[1] - place[1]!, at[2] - place[2]!]) ?? [toward(course + back, rise, LOOKS)],
      goes = (share: number): Vec | undefined => wayRound(wished, kept, pace ? near(place, things, share * CLEAR) : []),
      to = goes(1) ?? goes(NARROW),
      isAside = to && to !== STRAIGHT,
      aside = isAside ? turned(Math.atan2(to[0], to[2]) - course - back) : 0;
    chosen[0] = aside;
    chosen[1] = isAside ? Math.atan2(to[1], Math.hypot(to[0], to[2])) - rise : 0;
    follow(now, 0, aside, TAKES, h);
    follow(now, 2, chosen[1], TAKES, h);
    const way = { aside: now[0]!, up: now[2]! },
      off = Math.abs(turned(course + aside - heading));
    if (to && off < TURNS) return { ...way, pace: 1 };
    // he may be there before he has turned
    const ahead = pace ? free(points, near(place, things, CLEAR)) : LOOKS;
    if (!to) return { ...way, pace: Math.min(1, ahead / CLEAR) };
    return { ...way, pace: ahead < FACES ? -BACKS : Math.min(1, ahead / (turnTakes / 2 + off / turns) / Math.abs(pace)) };
  }
}

/** A place on some way round. */
interface Place {
  readonly at: Vec;
  /** What the straight way from there to the goal would cost: no way costs less. */
  readonly left: number;
  /** What the way there costs, and the place before it on that way; as long as it is not `known`, if nothing stands on that last stretch. */
  long: number;
  from: Place | undefined;
  known: boolean;
  /** From these something stands in between. */
  readonly hidden: Set<Place>;
}

/** The first place to go to on the shortest way to the last one of those that are `wished`; STRAIGHT when nothing stands on the way past all of them, undefined when there is none. `kept`: the way beside the wished one that he has chosen so far. */
function wayRound(wished: readonly Vec[], kept: Vec | undefined, pieces: readonly Piece[]): Vec | undefined {
  if (wished.every((at, k) => !onTheWay(wished[k - 1] ?? HERE, at, pieces, !k))) return STRAIGHT;
  const [last] = wished.slice(-1) as [Vec],
    far = Math.hypot(...last);
  let more = 0;
  while (more < FARTHER && isInside(times(last, 1 + more / far), pieces)) more += 0.25;
  const goal = times(last, 1 + more / far);
  if (isInside(goal, pieces)) return undefined;

  const placeAt = (at: Vec): Place => ({ at, left: costs(at, goal), long: Infinity, from: undefined, known: false, hidden: new Set() }),
    [here, there] = [placeAt(HERE), placeAt(goal)],
    [known, open] = [[here], [there]],
    /** What stood on a stretch so far. */
    met = new Set<Piece>(),
    comesFrom = (place: Place, from: Place): void => {
      const long = from.long + costs(from.at, place.at) + (from === here && kept ? LEAVING * between(kept, place.at) : 0);
      if (long < place.long) Object.assign(place, { long, from });
    },
    /** The best way to a place as far as one knows. */
    settle = (place: Place): void => {
      place.long = Infinity;
      for (const from of known) if (!place.hidden.has(from)) comesFrom(place, from);
    };
  let looks = 0,
    isWide = false;
  const add = (places: readonly Vec[]): void => {
    for (const at of places) {
      if (Math.hypot(...at) > LOOKS + FARTHER || looks++ > MOST_LOOKS || isInside(at, pieces)) continue;
      const place = placeAt(at);
      settle(place);
      open.push(place);
    }
  };
  Object.assign(here, { long: 0, known: true });
  comesFrom(there, here);
  while (looks++ <= MOST_LOOKS) {
    let next = open[0]!;
    for (const place of open) if (!place.known && (next.known || place.long + place.left < next.long + next.left)) next = place;
    if (next.long === Infinity) {
      // thick or long things need places before and behind them as well
      if (isWide) return undefined;
      isWide = true;
      for (const piece of met) add(beyond(piece, goal));
      continue;
    }
    const piece = onTheWay(next.from!.at, next.at, pieces, next.from === here);
    if (piece) {
      next.hidden.add(next.from!);
      settle(next);
      if (met.has(piece)) continue;
      met.add(piece);
      add(isWide ? [...beside(piece, goal), ...beyond(piece, goal)] : beside(piece, goal));
      continue;
    }
    next.known = true;
    if (next === there) {
      let first = there;
      while (first.from !== here) first = first.from!;
      return first.at;
    }
    known.push(next);
    for (const place of open) if (!place.known) comesFrom(place, next);
  }
  return undefined;
}
const STRAIGHT: Vec = [0, 0, 1];
/** What a straight way costs him. */
const costs = (a: Vec, b: Vec): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + CLIMBS * Math.abs(b[1] - a[1]);

/** Places all round a piece where it comes nearest to the straight way to the goal, and past both of its ends. */
function beside(piece: Piece, goal: Vec): Vec[] {
  const { a, b, thick } = piece,
    [, t] = nearest(HERE, goal, a, b),
    ring = ringOf(piece, goal, mix(a, b, t), thick[0] + t * (thick[1] - thick[0]));
  return isBall(piece) ? ring : [...ring, ...pastEnds(piece, goal)];
}
/** More places for a thick or a long one: round both of its ends, and halfway past them. */
function beyond(piece: Piece, goal: Vec): Vec[] {
  const { a, b, thick } = piece,
    halfway = [...ringOf(piece, goal, a, thick[0], -Math.PI / 4), ...ringOf(piece, goal, b, thick[1], Math.PI / 4)];
  return isBall(piece)
    ? [...halfway, ...pastEnds(piece, goal)]
    : [...halfway, ...ringOf(piece, goal, a, thick[0]), ...ringOf(piece, goal, b, thick[1])];
}
const isBall = ({ a, b }: Piece): boolean => !Math.hypot(...minus(b, a)),
  /** Along the piece; of a ball along the way to the goal. */
  axisOf = (piece: Piece, goal: Vec): Vec => unit(isBall(piece) ? goal : minus(piece.b, piece.a)),
  pastEnds = (piece: Piece, goal: Vec): Vec[] => {
    const { a, b, thick, clear } = piece,
      axis = axisOf(piece, goal);
    return [plus(a, axis, -(clear + thick[0]) * OUTSIDE), plus(b, axis, (clear + thick[1]) * OUTSIDE)];
  };
/** Places round the axis of a piece, where it is `half` as thick as there; `past`: so far along the axis from the middle of the ring, as an angle on the ball about it. */
function ringOf(piece: Piece, goal: Vec, middle: Vec, half: number, past = 0): Vec[] {
  const axis = axisOf(piece, goal),
    u = unit(cross(axis, Math.abs(axis[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])),
    v = cross(axis, u),
    out = (piece.clear + half) * OUTSIDE,
    on = plus(middle, axis, out * Math.sin(past));
  return Array.from({ length: AROUND }, (_, k) => {
    const angle = (2 * Math.PI * k) / AROUND;
    return plus(plus(on, u, out * Math.cos(past) * Math.cos(angle)), v, out * Math.cos(past) * Math.sin(angle));
  });
}

/** All stretches of things that lie within sight of a place. */
function near(place: ArrayLike<number>, things: readonly Thing[], clear: number): Piece[] {
  const out: Piece[] = [];
  for (const { line, radius } of things)
    for (let k = 0; k < Math.max(1, radius.length - 1); k++) {
      const next = Math.min(k + 1, radius.length - 1),
        at = (i: number): Vec => [line[i * 3]! - place[0]!, line[i * 3 + 1]! - place[1]!, line[i * 3 + 2]! - place[2]!],
        piece = { a: at(k), b: at(next), thick: [radius[k]!, radius[next]!] as const },
        far = roomTo(piece, HERE, HERE);
      if (far < LOOKS + FARTHER) out.push({ ...piece, clear, leaves: Math.min(clear, LEAVES * far) });
    }
  return out;
}

/** Between a straight way and the skin of a piece. */
function roomTo({ a, b, thick }: Pick<Piece, 'a' | 'b' | 'thick'>, from: Vec, to: Vec): number {
  const [s, t] = nearest(from, to, a, b);
  return Math.hypot(...minus(mix(from, to, s), mix(a, b, t))) - thick[0] - t * (thick[1] - thick[0]);
}
/** The first piece that stands on a straight way, or none; `leaves`: the way begins where he is. */
const onTheWay = (from: Vec, to: Vec, pieces: readonly Piece[], leaves = false): Piece | undefined =>
    pieces.find((piece) => roomTo(piece, from, to) < (leaves ? piece.leaves : piece.clear)),
  isInside = (at: Vec, pieces: readonly Piece[]): boolean => Boolean(onTheWay(at, at, pieces));

/** How far a straight way from him is free, up to LOOKS. */
function free(direction: Vec, pieces: readonly Piece[]): number {
  let [low, high] = [0, LOOKS];
  if (!onTheWay(HERE, times(direction, high), pieces, true)) return high;
  for (let k = 0; k < 10; k++) {
    const middle = (low + high) / 2;
    if (!onTheWay(HERE, times(direction, middle), pieces, true)) low = middle;
    else high = middle;
  }
  return low;
}

/** Shares of two straight stretches, p to q and a to b, at which they come nearest to each other (Ericson 2005). */
function nearest(p: Vec, q: Vec, a: Vec, b: Vec): readonly [number, number] {
  const d = minus(q, p),
    e = minus(b, a),
    r = minus(p, a),
    [dd, ee, de, dr, er] = [dot(d, d), dot(e, e), dot(d, e), dot(d, r), dot(e, r)];
  if (!dd) return [0, ee ? share(er / ee) : 0];
  if (!ee) return [share(-dr / dd), 0];
  const both = dd * ee - de * de,
    s = both > 1e-12 * dd * ee ? share((de * er - dr * ee) / both) : 0,
    t = (de * s + er) / ee;
  return t < 0 ? [share(-dr / dd), 0] : t > 1 ? [share((de - dr) / dd), 1] : [s, t];
}

const share = (x: number): number => Math.min(1, Math.max(0, x)),
  minus = (a: Vec, b: Vec): Vec => plus(a, b, -1),
  times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k],
  mix = (a: Vec, b: Vec, t: number): Vec => plus(a, minus(b, a), t),
  between = (a: Vec, b: Vec): number => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (Math.hypot(...a) * Math.hypot(...b) || 1)))),
  toward = (course: number, rise: number, far: number): Vec => [
    far * Math.sin(course) * Math.cos(rise),
    far * Math.sin(rise),
    far * Math.cos(course) * Math.cos(rise),
  ],
  /** The same angle between -pi and pi. */
  turned = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
