/**
 * Owns: the FinModel of his fin, measured on the relaxed Shen: planes, room, width, thickness, stiffness of form, and the few
 *   numbers of a living fin that no sculpture can tell.
 * Does not own: the surface (fit.ts), the free room beside the body (room.ts), the physics (../src/fin.ts).
 */
import { ACROSS, RUNGS, type FinModel, type Places } from '../src/fin-form.ts';
import type { FinSurface } from './fit.ts';
import type { Room } from './room.ts';
import { placeOnNet, poseNet, spline, splineSlope } from '../src/surface.ts';
import { longShareAt, longSharesOf } from '../src/fin-skin.ts';

export const BODY_M = 1639.46;
const RAD = Math.PI / 180;
/** Places and weights of Gauss's rule with four points on 0..1. */
const GAUSS = [0.0694318442029737, 0.330009478207572, 0.669990521792428, 0.930568155797026] as const;
const GAUSS_WEIGHT = [0.173927422568727, 0.326072577431273, 0.326072577431273, 0.173927422568727] as const;
/** Of the water a long flat plate takes along when it is moved broadside, a rippled one takes this share. By choice, to be measured with the vortex lattice. */
const CARRIED_SHARE = 0.7;
/** Places between which the three numbers of a fin are drawn: one every 61 m of its root. */
export const KNOTS = 33;
/** So much longer than its root line is the edge of a swimming cuttlefish (film of the New England Aquarium). Huang's folds hold 12 percent on the left and 6 on the right. */
export const EDGE_SURPLUS = 0.25;
/**
 * Stations per span of the splines. With fewer than three (it was 1.9) a steep front of the wave can stand between two
 * stations where no force feels it: there it locks and tears the skin to 3.5 times its length. From three on nothing changes.
 */
const PER_SPAN = 3;
/** Where the fin runs out at the neck a fold as wide as this is left of it, m. */
const LEAST_WIDE_M = 8;

/** Slope by s of any function of s in meters. */
const slopeOf = (f: (s: number) => number, s: number): number => (f(s + 3) - f(s - 3)) / 6;

/** A list per ray of the net, read smoothly at any s. */
function along({ s0, ds }: { readonly s0: number; readonly ds: number }, list: readonly number[], s: number): number {
  const at = Math.min(Math.max((s - s0) / ds, 1), list.length - 3),
    i = Math.min(Math.floor(at), list.length - 3);
  return spline(at - i).reduce((sum, w, k) => sum + w * list[i - 1 + k]!, 0);
}

/**
 * A natural spline runs out straight at both ends: the knots beyond the ends are no unknowns but follow from the two
 * before them (2 a - b). `first`: the span; its four knots are first - 1 .. first + 2 of `knots` real ones.
 */
export function natural(weights: readonly number[], first: number, knots: number): number[] {
  const from = Math.min(Math.max(first - 1, 0), knots - 4),
    out = [0, 0, 0, 0];
  weights.forEach((w, k) => {
    const knot = first - 1 + k;
    if (knot < 0) {
      out[0 - from]! += 2 * w;
      out[1 - from]! -= w;
    } else if (knot >= knots) {
      out[knots - 1 - from]! += 2 * w;
      out[knots - 2 - from]! -= w;
    } else out[knot - from]! += w;
  });
  return out;
}

/** The seven numbers of the room (see Places) at any s, rad: nowhere more than was measured. */
function roomReader(fin: FinSurface, room: Room): (k: number, s: number) => number {
  /** d0 + d1 c + d2 c^2 through the room at no and at full curl, lowered until it lies below what was measured between them. */
  const below = (lists: Room['low'], i: number, sign: number): readonly [number, number, number] => {
    const [a, ab, b, bc, c] = lists.map((list) => sign * list[i]!) as [number, number, number, number, number],
      d1 = (c - a) / 2,
      d2 = (a + c) / 2 - b;
    return [b - Math.max(0, b - d1 / 2 + d2 / 4 - ab, b + d1 / 2 + d2 / 4 - bc), d1, d2];
  };
  const rays = fin.grid.lean.map((_, i) => [room.curl[i]!, ...below(room.low, i, -1), ...below(room.high, i, 1)]),
    lists = Array.from({ length: 7 }, (_, k) => rays.map((ray) => ray[k]! * RAD));
  return (k, s) => along(fin.grid, lists[k]!, s);
}

/** What says how the fin bends at the places s, m. */
export function placesAt(
  fin: FinSurface,
  room: Room,
  knots: number,
  s: readonly number[],
): Places & { readonly weightSlope: Float64Array } {
  const spans = knots - 1,
    long = fin.endM - fin.beginM,
    read = roomReader(fin, room),
    knot = new Uint16Array(s.length),
    weight = new Float64Array(s.length * 4),
    weightSlope = weight.slice(),
    seven = new Float64Array(s.length * 7),
    sewn = new Float64Array(s.length);
  s.forEach((place, q) => {
    const at = Math.min(Math.max((place - fin.beginM) / long, 0), 1) * spans,
      first = Math.min(Math.floor(at), spans - 1),
      x = at - first;
    knot[q] = Math.min(Math.max(first - 1, 0), knots - 4);
    weight.set(natural(spline(x), first, knots), q * 4);
    weightSlope.set(
      natural(
        splineSlope(x).map((w) => (w * spans) / (long / BODY_M)),
        first,
        knots,
      ),
      q * 4,
    );
    for (let k = 0; k < 7; k++) seven[q * 7 + k] = read(k, place);
    sewn[q] = fin.sewn(place);
  });
  return { knots, knot, weight, weightSlope, room: seven, sewn };
}

/**
 * How every ray has to stand over straight out, rad, for the rims to lie on one calm line. The root of the fin rises and falls
 * along the flank. What of that is shorter than a wave would be read as part of the wave: it is evened out. The great arc
 * of the flank stays: to pull the edge onto a straight line the fin would have to hang down where the flank is high, and
 * would curl in under him at the end of a stroke.
 */
function levelsOf(
  { moves: { grid, turnShare }, sewn }: FinSurface,
  frame: Float64Array,
  wide: readonly number[],
  places: readonly number[],
): number[] {
  const heightOf = (q: number, rise: number): number => {
    const f = q * 12,
      lean = frame[f + 11]!;
    let out = frame[f + 9]! * BODY_M,
      up = frame[f + 10]! * BODY_M;
    for (let j = 0; grid.r0 + j * grid.dr < wide[q]!; j++) {
      const step = Math.min(grid.dr, wide[q]! - grid.r0 - j * grid.dr),
        angle = lean + (rise - lean) * turnShare[j]!;
      out += step * Math.cos(angle);
      up += step * Math.sin(angle);
    }
    return frame[f + 1]! * BODY_M + out * frame[f + 4]! + up * frame[f + 7]!;
  };
  const heights = places.map((_, q) => heightOf(q, 0));
  /** Height of the calm line at s: a straight one through the rims near it, the nearer the more. */
  const calm = (s: number): number => {
    let w = 0,
      x = 0,
      y = 0,
      xx = 0,
      xy = 0;
    places.forEach((place, q) => {
      const d = place - s,
        k = sewn(place) * Math.exp(-0.5 * (d / CALM_M) ** 2),
        h = heights[q]!;
      w += k;
      x += k * d;
      y += k * h;
      xx += k * d * d;
      xy += k * d * h;
    });
    return (xx * y - x * xy) / (w * xx - x * x);
  };
  return places.map((s, q) => {
    // the higher the ray stands, the higher its rim: halve until it lies on the line
    const wished = calm(s);
    let low = -Math.PI / 2,
      high = Math.PI / 2;
    for (let k = 0; k < 30; k++) {
      const middle = (low + high) / 2;
      if (heightOf(q, middle) < wished) low = middle;
      else high = middle;
    }
    return MOST_LEVEL * Math.tanh((low + high) / 2 / MOST_LEVEL);
  });
}
/** The calm line follows the flank as seen through a window this wide, about half a wave to either side. */
const CALM_M = 170;
/** No ray stands farther up or down than this for the calm line, rad. */
const MOST_LEVEL = 12 * RAD;

export function measureFin(fin: FinSurface, room: Room, knots = KNOTS, surplus = EDGE_SURPLUS): FinModel {
  const { skin } = fin,
    { grid, turnShare, curlShare, sliceShare } = fin.moves,
    stations = PER_SPAN * (knots - 1),
    L = BODY_M,
    pieces = grid.columns - 1,
    ds = (fin.endM - fin.beginM) / stations,
    rungs = stations * RUNGS,
    list = (length: number): Float64Array => new Float64Array(length);
  const points = Array.from(skin.point, (_, p) => ({ s: skin.s[p]!, r: skin.r[p]!, h: skin.offset[p * 2 + 1]! })),
    read = roomReader(fin, room);
  /** How far out the skin reaches at s: the mean of the farthest fortieth near it. */
  const rimAt = (s: number): number => {
    const near = points
        .filter((p) => Math.abs(p.s - s) < 18)
        .map((p) => p.r)
        .sort((a, b) => b - a),
      few = near.slice(0, Math.max(3, Math.round(near.length / 40)));
    return Math.max(LEAST_WIDE_M, few.reduce((a, b) => a + b, 0) / few.length);
  };
  /** Distance between the upper and the lower skin at a place; flesh thinner than 4 m he did not carve. */
  const thicknessAt = (s: number, r: number): number => {
    const sum = [0, 0],
      weight = [0, 0];
    for (const p of points) {
      const w = Math.exp(-0.5 * (((p.s - s) / 25) ** 2 + ((p.r - r) / 6) ** 2));
      if (w < 1e-4) continue;
      const side = p.h > 0 ? 1 : 0;
      sum[side]! += w * p.h;
      weight[side]! += w;
    }
    return Math.max(sum[1]! / (weight[1]! || 1) - sum[0]! / (weight[0]! || 1), 4);
  };
  /** How far two rays that stand 1 m apart at the root are from each other so far out: they open like a fan behind him. */
  const resting = poseNet(grid, () => 0),
    apartAt = (s: number, r: number): number => {
      const [a, b] = [s - 3, s + 3].map((z) => {
        const f = new Float64Array(4),
          { at, out, up } = fin.planeAt(z);
        placeOnNet(grid, resting, z, r, f);
        return [0, 1, 2].map((c) => at[c]! + f[0]! * out[c]! + f[1]! * up[c]!);
      }) as [number[], number[]];
      return Math.hypot(...a.map((x, c) => b[c]! - x)) / 6;
    };
  const places = Array.from({ length: stations }, (_, q) => fin.beginM + (q + 0.5) * ds),
    model = {
      ...placesAt(fin, room, knots, places),
      stations,
      pieces,
      turnShare: Float64Array.from(turnShare.slice(0, pieces)),
      curlShare: Float64Array.from(curlShare.slice(0, pieces)),
      longShare: longSharesOf(grid, pieces),
      roomSlope: list(stations * 7),
      sewnSlope: list(stations),
      frame: list(stations * 12),
      frameSlope: list(stations * 12),
      reach: list(rungs * pieces),
      pointing: list(rungs * pieces),
      area: list(rungs),
      thickness: list(rungs),
      carried: list(rungs),
      natural: list(rungs),
      bend: list(stations * 3),
      twist: list(stations * 3),
      along: list(stations),
      tail: (fin.tailM - fin.beginM) / (fin.endM - fin.beginM),
      behind: list(stations),
      takes: list(stations),
      drawn: list(stations),
      sheared: list(stations),
      standsOff: list(stations * ACROSS),
      half: list(stations * ACROSS),
      slims: list(stations * ACROSS),
      level: list(stations),
    };
  /** The way from the root to the rim, m. */
  const wide: number[] = [];
  /** Stiffness of a plate that keeps its volume, per modulus: against bending, and against its slices sliding past each other. */
  const plateOf = (t: number): number => (t / L) ** 3 / 12 / 0.75,
    slidesOf = (t: number): number => ((5 / 6) * (t / L)) / 3;
  const shareAt = (of: readonly number[], r: number): readonly [number, number] => {
    const j = (r - grid.r0) / grid.dr,
      i = Math.min(Math.max(Math.floor(j), 0), of.length - 2),
      steep = (of[i + 1]! - of[i]!) / grid.dr;
    return [of[i]! + (j - i) * grid.dr * steep, steep * L];
  };
  places.forEach((s, q) => {
    model.along[q] = (s - fin.beginM) / (fin.endM - fin.beginM);
    const frame: ((z: number) => number)[] = [
      ...[0, 1, 2].map((axis) => (z: number) => fin.planeAt(z).at[axis]! / L),
      ...[0, 1, 2].map((axis) => (z: number) => fin.planeAt(z).out[axis]!),
      ...[0, 1, 2].map((axis) => (z: number) => fin.planeAt(z).up[axis]!),
      (z) => along(grid, grid.footOut, z) / L,
      (z) => along(grid, grid.footUp, z) / L,
      (z) => along(grid, grid.lean, z),
    ];
    frame.forEach((f, k) => {
      model.frame[q * 12 + k] = f(s);
      model.frameSlope[q * 12 + k] = slopeOf(f, s) * L;
    });
    for (let k = 0; k < 7; k++) model.roomSlope[q * 7 + k] = slopeOf((z) => read(k, z), s) * L;
    model.sewnSlope[q] = slopeOf(fin.sewn, s) * L;
    const rim = rimAt(s);
    [...GAUSS, 1].forEach((share, m, all) => {
      // how high it stands there, of the skin that lies nearer to this place than to any other: a wider look finds his flank at the root
      const [from, to] = [m ? (all[m - 1]! + share) / 2 : 0, m < RUNGS ? (share + all[m + 1]!) / 2 : Infinity];
      let most = 0;
      for (const p of points) if (Math.abs(p.s - s) <= ds / 2 && p.r >= from * rim && p.r < to * rim) most = Math.max(most, Math.abs(p.h));
      model.standsOff[q * ACROSS + m] = Math.max(most, thicknessAt(s, share * rim) / 2) / L;
      model.half[q * ACROSS + m] = thicknessAt(s, share * rim) / 2 / L;
      model.slims[q * ACROSS + m] = longShareAt(share * rim);
    });
    for (let m = 0; m < RUNGS; m++) {
      const r = GAUSS[m]! * rim,
        rung = q * RUNGS + m,
        v = (r - grid.r0) / grid.dr,
        j = Math.floor(v) - 1,
        b = spline(v - j - 1),
        db = splineSlope(v - j - 1);
      for (let l = 0; l < pieces; l++)
        for (let k = 0; k < 4; k++)
          if (j + k > l) {
            model.reach[rung * pieces + l]! += (b[k]! * grid.dr) / L;
            model.pointing[rung * pieces + l]! += db[k]!;
          }
      const apart = apartAt(s, r);
      model.area[rung] = (GAUSS_WEIGHT[m]! * rim * ds * apart) / L / L;
      model.thickness[rung] = thicknessAt(s, r) / L;
      model.carried[rung] = (CARRIED_SHARE * 2 * rim * Math.sqrt(1 - GAUSS[m]! ** 2)) / L;
      const flesh = model.thickness[rung]! * model.area[rung]! * longShareAt(r) ** 2;
      model.drawn[q]! += flesh;
      model.sheared[q]! += flesh * (r / L / apart) ** 2;
      // a wave of the edge needs length as the square of how far out one is; where the neck holds it there is no wave
      model.natural[rung] = 1 + surplus * GAUSS[m]! ** 2 * fin.sewn(s);
    }
    wide.push(rim);
    const backAt = (r: number): number => {
      const f = new Float64Array(4),
        { at, out, up } = fin.planeAt(s);
      placeOnNet(grid, resting, s, r, f);
      return -(at[2]! + f[0]! * out[2]! + f[1]! * up[2]!);
    };
    model.behind[q] = Math.max(0, backAt(rim) - backAt(0)) / (s < fin.tailM ? fin.tailM - fin.beginM : fin.endM - fin.tailM);
    // the ray turns at its root, and its slices follow it farther out: what they lag behind they slide
    const step = 5;
    for (let r = step / 2; r < rim; r += step) {
      const thick = thicknessAt(s, r),
        apart = apartAt(s, r),
        w = ((step / L) * ds * apart) / L,
        plate = plateOf(thick) * w,
        own = plate / apart ** 2,
        [st] = shareAt(turnShare, r),
        [ss, dt] = shareAt(sliceShare, r),
        [sc, dc] = shareAt(curlShare, r);
      model.bend[q * 3]! += plate * dt * dt + slidesOf(thick) * w * (st - ss) ** 2;
      model.bend[q * 3 + 1]! += plate * dt * dc;
      model.bend[q * 3 + 2]! += plate * dc * dc;
      model.twist[q * 3]! += own * st * st;
      model.twist[q * 3 + 1]! += own * st * sc;
      model.twist[q * 3 + 2]! += own * sc * sc;
    }
  });
  model.level.set(levelsOf(fin, model.frame, wide, places));
  // a ray that is longer than most of them turns so much less that its rim goes up as far as theirs when they turn by 1 rad
  const usual = wide.slice().sort((a, b) => a - b)[wide.length >> 1]!,
    rises = (reach: number, by: number): number =>
      turnShare.reduce((sum, share, j) => sum + Math.min(Math.max(reach - grid.r0 - j * grid.dr, 0), grid.dr) * Math.sin(by * share), 0);
  model.takes.set(
    wide.map((rim) => {
      let [low, high] = [0, 1];
      for (let k = 0; k < 30; k++) {
        const middle = (low + high) / 2;
        if (rises(rim, middle) < rises(usual, 1)) low = middle;
        else high = middle;
      }
      return high;
    }),
  );
  return model;
}
