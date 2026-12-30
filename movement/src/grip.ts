/**
 * Owns: how some limbs share what they reach for, settled before they set out: beside each other along a pillar, like fingers
 *   around a ball, in a ring around a place; and that who comes later finds room between those who hold already.
 * Does not own: how a limb gets there (reach.ts).
 */
import type { Line } from './line.ts';
import { cross, dot, plus, type Vec } from './vec.ts';

/** A limb that is about to reach, told in the axes of the trunk, lengths. */
export interface Hand {
  /** Where it is rooted, and which way it points now. */
  readonly root: Vec;
  readonly heads: Vec;
  /** Half its thickness where it is thickest of all that may come to lie on a thing. */
  readonly radius: number;
  /** What is its own, -1 to 1: no two limbs lie alike. */
  readonly own: number;
}
/** How it comes to a long thing, settled before it sets out: which way round, 1 or -1, by the right hand along it, and how much it goes on along it for every length of the way there. */
export interface Coming {
  readonly sense: number;
  readonly leans: number;
}
/** What lies on a long thing already: how far along it, and half as thick as what. */
export interface Taken {
  readonly slot: number;
  readonly radius: number;
}
/** How it shall lie around a thing. */
export interface Hold {
  /** Round a line: which way round, 1 or -1, by the right hand along it; round a ball: the axis that it winds about. */
  readonly axis: Vec;
  /** How far along the line it meets it, and how much it goes on along it for every length round it. */
  readonly slot: number;
  readonly slant: number;
  /** How far round at most, rad. */
  readonly mostRound: number;
}

/** From limb to limb, and from turn to turn of one that winds alone, it goes on along a thing by so many of its thicknesses. */
const BESIDE = 1.2;
/** A limb comes to a long thing so much of the way toward where it points already; no two alike: they differ by this angle, rad; and not steeper than this along it. */
const OWN_WAY = 0.5,
  LEANS = 0.1,
  STEEPEST = 0.7;
/** A limb that goes round but for this share of a turn does not meet its own beginning. */
const ROOM = 0.08;

/** It turns past the thing on the side on which it lies already, and comes a part of the way toward where it points. */
export function comesTo({ root, heads, own }: Hand, line: Line): Coming {
  const near = line.nearest(root),
    along = line.way(near)!,
    past = cross(heads, plus(line.at(near).place, root, -1));
  return {
    sense: dot(past, along) < 0 ? -1 : 1,
    leans: Math.tan(OWN_WAY * Math.asin(Math.max(-1, Math.min(1, dot(heads, along)))) + LEANS * own),
  };
}

/**
 * Limbs around a long thing. Nothing pushes a limb sideways that lies around a smooth post, so it keeps the slant with which it
 * arrives (a geodesic: unrolled, the limb is one straight line from its root); and it arrives a part of the way toward where it
 * points already. So a crown of arms spreads along a pillar like a hand. In the order of their roots, a limb's thickness apart
 * at least, and never converging, they do not meet; each goes round once at most, or it would meet itself. A limb that holds a
 * thing alone winds on like the thread of a screw. `taken`: how far along others hold it already. All this is told for where
 * their roots are now: it has to be told anew while he comes nearer.
 */
export function besideEachOther(hands: readonly (Hand & Coming)[], line: Line, taken: readonly Taken[]): readonly Hold[] {
  const alone = hands.length === 1 && !taken.length,
    places = hands
      .map((hand, k) => {
        const near = line.nearest(hand.root),
          { place, radius } = line.at(near),
          along = line.way(near)!,
          R = radius + hand.radius,
          off = plus(hand.root, place, -1),
          across = Math.sqrt(Math.max(0, dot(off, off) - dot(off, along) ** 2)),
          way = Math.sqrt(Math.max(R * R, across * across - R * R));
        return { k, near, way, R, slot: near + way * hand.leans, sense: hand.sense, radius: hand.radius };
      })
      .sort((a, b) => a.near - b.near);
  if (taken.length) {
    const all = [...taken];
    for (const place of places) {
      place.slot = freePlace(place, all);
      all.push(place);
    }
    places.sort((a, b) => a.slot - b.slot);
  } else {
    const mean = meanOf(places.map(({ slot }) => slot));
    places.forEach((place, k) => {
      const last = places[k - 1];
      if (last) place.slot = Math.max(place.slot, last.slot + apart(last, place));
    });
    const moved = meanOf(places.map(({ slot }) => slot)) - mean;
    for (const place of places) place.slot -= moved;
  }
  for (const place of places) place.slot = Math.max(0, Math.min(line.long, place.slot));
  const slants = rising(places.map(({ slot, near, way }) => Math.max(-STEEPEST, Math.min(STEEPEST, (slot - near) / way)))),
    holds: Hold[] = [];
  places.forEach((place, n) => {
    const { k, slot, R, sense } = place,
      slant = slants[n]!,
      thread = apart(place, place) / (2 * Math.PI * R);
    holds[k] = {
      axis: [sense, 0, 0],
      slot,
      slant: alone && Math.abs(slant) < thread ? (slant < 0 ? -thread : thread) : slant,
      mostRound: alone ? Infinity : 2 * Math.PI * (1 - ROOM),
    };
  });
  return holds;
}

/** The place nearest to where a limb would lie that is far enough from all that are taken. */
function freePlace(limb: Taken, taken: readonly Taken[]): number {
  const { slot } = limb,
    fits = (x: number): boolean => taken.every((other) => Math.abs(other.slot - x) > apart(other, limb) * 0.999);
  if (fits(slot)) return slot;
  return taken
    .flatMap((other) => [other.slot - apart(other, limb), other.slot + apart(other, limb)])
    .filter(fits)
    .reduce((best, x) => (Math.abs(x - slot) < Math.abs(best - slot) ? x : best), Infinity);
}

/** Limbs around a ball: each comes from its own side and goes over it as far as the others leave room behind it. One alone winds on. */
export function likeFingers(hands: readonly Hand[], at: Vec, radius: number, others: number): readonly Hold[] {
  const step = stepOf(hands),
    count = hands.length + others,
    sides = fromAllSides(hands, at);
  return hands.map((hand, k) => {
    const R = radius + hand.radius,
      from = plus(hand.root, at, -1),
      away = Math.hypot(...from),
      about = count === 1 ? cross(hand.heads, [-from[0], -from[1], -from[2]]) : cross(from, sides[k]!),
      size = Math.hypot(...about) || 1,
      // from where it touches the ball to where they would all meet
      behind = Math.PI - Math.acos(Math.min(1, R / away)) - (step * count) / (2 * Math.PI * R);
    return {
      axis: about.map((x) => x / size) as unknown as Vec,
      slot: 0,
      slant: count === 1 ? step / (2 * Math.PI * R) : 0,
      mostRound: count === 1 ? Infinity : Math.max(0, behind),
    };
  });
}

/** Limbs that touch one place come to lie in a ring around it: how far beside it each touches. */
export function inRing(hands: readonly Hand[], at: Vec, others: number): readonly Vec[] {
  const count = hands.length + others,
    wide = count > 1 ? (count * stepOf(hands)) / (2 * Math.PI) : 0;
  return fromAllSides(hands, at).map((side) => side.map((x) => wide * x) as unknown as Vec);
}

/** How far apart two limbs lie beside each other, from middle to middle; and some, in the mean. */
const apart = (a: { readonly radius: number }, b: { readonly radius: number }): number => BESIDE * (a.radius + b.radius),
  stepOf = (hands: readonly Hand[]): number => BESIDE * 2 * meanOf(hands.map(({ radius }) => radius));

/** For each limb the direction from which it comes to a place, across the way to it: spread evenly, in the order in which their roots lie around that way. */
function fromAllSides(hands: readonly Hand[], at: Vec): readonly Vec[] {
  const middle = [0, 1, 2].map((c) => meanOf(hands.map(({ root }) => root[c]!))),
    way = at.map((x, c) => x - middle[c]!),
    size = Math.hypot(...way) || 1,
    ahead = way.map((x) => x / size) as unknown as Vec,
    // two directions across the way
    across = cross(Math.abs(ahead[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], ahead),
    long = Math.hypot(...across),
    right = across.map((x) => x / long) as unknown as Vec,
    up = cross(ahead, right),
    around = ({ root }: Hand): number => {
      const from = root.map((x, c) => x - middle[c]!) as unknown as Vec;
      return Math.atan2(dot(from, up), dot(from, right));
    },
    order = hands.map((hand, k) => ({ k, angle: around(hand) })).sort((x, y) => x.angle - y.angle),
    sides: Vec[] = [];
  order.forEach(({ k }, n) => {
    const angle = order[0]!.angle + (2 * Math.PI * n) / hands.length;
    sides[k] = right.map((x, c) => Math.cos(angle) * x + Math.sin(angle) * up[c]!) as unknown as Vec;
  });
  return sides;
}

/** The numbers that come nearest to these and never fall (pool adjacent violators). */
function rising(list: readonly number[]): number[] {
  const pools: { sum: number; count: number }[] = [];
  for (const x of list) {
    pools.push({ sum: x, count: 1 });
    for (let k = pools.length - 1; k > 0 && pools[k]!.sum / pools[k]!.count < pools[k - 1]!.sum / pools[k - 1]!.count; k--) {
      const { sum, count } = pools.pop()!;
      pools[k - 1]!.sum += sum;
      pools[k - 1]!.count += count;
    }
  }
  return pools.flatMap(({ sum, count }) => Array.from({ length: count }, () => sum / count));
}

const meanOf = (list: readonly number[]): number => list.reduce((sum, x) => sum + x, 0) / list.length;
