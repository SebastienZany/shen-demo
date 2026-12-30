/**
 * Owns: that what is carved on a sheet of skin goes along whole when the sheet takes another form. Nobody has to say at any
 *   point what is carving and what is form; the sheet itself tells, for it cannot swell or fold over less than about twice its
 *   thickness:
 *   - what is finer than that at the thin edge is his hand wherever it stands. It is taken as it is, turned and drawn along with
 *     the skin under it, and put on the other form, as high as it was (`finestOn`; Kobbelt and others 1998);
 *   - what is broader than that where the sheet is thick is form;
 *   - between the two it is form where both faces do it together, be it a fold, where one goes out as the other goes in, or a
 *     swelling, where both go out: flesh that was drawn together in that moment. Carving is what stands on one face alone
 *     (`carvedOn`).
 *   Broad and fine are parted by heat: when the places of the skin spread along it, the broad is what is left (Desbrun and
 *   others 1999).
 * Does not own: the form that the sheet has relaxed (relax-fin.ts).
 */
import type { Net } from './flat.ts';
import { Heat } from './heat.ts';
import { mapsOf } from './original.ts';
import type { Sculpture } from './sculpture.ts';

/** What both faces do together is looked for in the mean over a place so wide, m: a sheet cannot fold more sharply. A mean tells a fold too low, so what is left is looked at again, so often in all. */
const TOGETHER_M = 9,
  LOOKS = 3;
/**
 * Where he pressed many points into a small nick, their finest ways would overtake one another on a form that is spread out
 * there. So no edge may bend sharper than he or that form bends it by more than so, rad; where one does, the skin there takes
 * less of the finest by this share a round, its neighbors nearly as much less. That form is smooth: with none it cannot fold.
 */
const SHARPER = 0.8,
  LESS = 0.15,
  NEIGHBORS_TOO = 0.75,
  ROUNDS = 40;

/** The skin of a sheet laid flat, one number each per point of `own`: along the root, m; from the upper root (1) over the rim (0) to the lower one (-1); how many m that is from the root to the rim. */
export interface Flat {
  readonly along: Float64Array;
  readonly over: Float64Array;
  readonly wideM: number;
}

/**
 * How high every point of `own` stands on its face by carving alone, m, outward positive. `windowM`: what is longer than about
 * three times this is form. `leftOut`: points that do not belong to the sheet, like horns. `places`: where the points lie, when
 * not where he carved them.
 */
export function carvedOn(
  body: Sculpture,
  own: ArrayLike<number>,
  net: Net,
  flat: Flat,
  windowM: number,
  leftOut: (k: number) => boolean,
  places = placesOf(body, own),
): Float64Array {
  const { first, seam } = net,
    { over } = flat,
    held = Uint8Array.from(first, (at, k) => Number(at !== k || seam.has(k) || leftOut(k))),
    // each face by itself, up to the rim
    faces = net.faces.filter((face) => !face.some(leftOut) && face.every((k) => over[k]! > 0 === over[face[0]]! > 0)),
    broad = new Heat(places, faces, held, windowM).broad(places),
    outward = new Float64Array(places.length);
  for (const [a, b, c] of faces) {
    const [u, v] = [b, c].map((q) => [0, 1, 2].map((i) => broad[q * 3 + i]! - broad[a * 3 + i]!)) as [number[], number[]],
      n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (const k of [a, b, c]) for (let i = 0; i < 3; i++) outward[k * 3 + i]! += n[i]!;
  }
  const high = Float64Array.from(first, (k) => {
    const size = Math.hypot(outward[k * 3]!, outward[k * 3 + 1]!, outward[k * 3 + 2]!);
    if (held[k] || !size) return 0;
    let sum = 0;
    for (let i = 0; i < 3; i++) sum += ((places[k * 3 + i]! - broad[k * 3 + i]!) * outward[k * 3 + i]!) / size;
    return sum;
  });
  return alone(high, flat, leftOut);
}

/** The points `own` of the skin where they would lie without anything finer than about three times `windowM`, three numbers each, m. */
export function withoutFinest(
  body: Sculpture,
  own: ArrayLike<number>,
  net: Net,
  windowM: number,
  leftOut: (k: number) => boolean,
): Float64Array {
  const { first } = net,
    from = placesOf(body, own),
    broad = heatOf(net, from, windowM, leftOut).broad(from);
  return Float64Array.from(broad, (_, i) => broad[first[Math.floor(i / 3)]! * 3 + (i % 3)]!);
}

/** Heat that spreads over the whole skin of the sheet, both faces and the edge between them. */
const heatOf = ({ first, faces, seam }: Net, places: Float64Array, windowM: number, leftOut: (k: number) => boolean): Heat =>
  new Heat(
    places,
    faces.filter((face) => !face.some(leftOut)),
    Uint8Array.from(first, (at, k) => Number(at !== k || seam.has(k) || leftOut(k))),
    windowM,
  );

/**
 * The points `own` of the skin where they come to lie in another form `to` (m, three numbers a point) with everything finer than
 * about three times `windowM` as it is on the skin now, as far as that goes without a fold. `leftOut`: points that go the way
 * of that form as they are, like horns.
 */
export function finestOn(
  body: Sculpture,
  own: ArrayLike<number>,
  net: Net,
  to: Float64Array,
  windowM: number,
  leftOut: (k: number) => boolean,
): Float64Array {
  const { first } = net,
    from = placesOf(body, own),
    heat = heatOf(net, from, windowM, leftOut),
    [broadFrom, broadTo] = [heat.broad(from), heat.broad(to)],
    /** The whole skin with one of the two on it. */
    laid = (places: Float64Array): Float32Array => {
      const all = body.position.slice();
      for (let k = 0; k < own.length; k++) for (let c = 0; c < 3; c++) all[own[k]! * 3 + c] = places[first[k]! * 3 + c]!;
      return all;
    },
    maps = mapsOf(body, laid(broadFrom), laid(broadTo)),
    whole = Float64Array.from(to, (_, i) => {
      const k = first[Math.floor(i / 3)]!,
        r = i % 3;
      if (leftOut(k)) return to[k * 3 + r]!;
      const m = body.weld[own[k]!]! * 9 + r * 3;
      let place = broadTo[k * 3 + r]!;
      for (let c = 0; c < 3; c++) place += maps[m + c]! * (from[k * 3 + c]! - broadFrom[k * 3 + c]!);
      return place;
    });
  return withoutFolds(net, from, to, whole);
}

/** Of the way from the form `to` to the `whole` finest as much at every point as goes without a sharper edge than there is in `from` or in `to`. */
export function withoutFolds({ first, near, faces }: Net, from: Float64Array, to: Float64Array, whole: Float64Array): Float64Array {
  const edges = edgesOf(faces, first.length),
    may = [from, to].map((places) => bendsOf(edges, faces, places)).reduce((his, its) => his.map((x, e) => Math.max(x, its[e]!) + SHARPER)),
    less = new Float64Array(first.length);
  let places = whole;
  for (let round = 0; round < ROUNDS; round++) {
    const bends = bendsOf(edges, faces, places),
      sharp = new Set(edges.flatMap(([one, other], e) => (bends[e]! > may[e]! ? [...faces[one]!, ...faces[other]!] : [])));
    if (!sharp.size) break;
    for (const k of sharp) less[k] = Math.min(1, less[k]! + LESS);
    // and on to the neighbors, ring by ring
    for (let ring = [...sharp]; ring.length; ) {
      const next = new Set<number>();
      for (const k of ring)
        for (const other of near[k]!) {
          if (less[other]! >= NEIGHBORS_TOO * less[k]! || less[k]! < LESS / 2) continue;
          less[other] = NEIGHBORS_TOO * less[k]!;
          next.add(other);
        }
      ring = [...next];
    }
    places = Float64Array.from(whole, (x, i) => x + less[first[Math.floor(i / 3)]!]! * (to[i]! - x));
  }
  return places;
}

/** Which two faces meet at every edge. */
function edgesOf(faces: Net['faces'], count: number): readonly (readonly [number, number])[] {
  const one = new Map<number, number>(),
    edges: [number, number][] = [];
  faces.forEach((face, f) => {
    for (let e = 0; e < 3; e++) {
      const [a, b] = [face[e]!, face[(e + 1) % 3]!],
        key = Math.min(a, b) * count + Math.max(a, b),
        other = one.get(key);
      if (other === undefined) one.set(key, f);
      else edges.push([other, f]);
    }
  });
  return edges;
}

/** How far the skin bends at every edge, rad: 0 where it is flat. */
function bendsOf(edges: readonly (readonly [number, number])[], faces: Net['faces'], places: Float64Array): Float64Array {
  const looks = faces.map(([a, b, c]) => {
    const [u, v] = [b, c].map((q) => [0, 1, 2].map((i) => places[q * 3 + i]! - places[a * 3 + i]!)) as [number[], number[]],
      n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!],
      size = Math.hypot(...n) || 1;
    return n.map((x) => x / size);
  });
  return Float64Array.from(edges, ([one, other]) =>
    Math.acos(
      Math.min(
        1,
        Math.max(
          -1,
          looks[one]!.reduce((sum, x, i) => sum + x * looks[other]![i]!, 0),
        ),
      ),
    ),
  );
}

const placesOf = (body: Sculpture, own: ArrayLike<number>): Float64Array =>
  Float64Array.from({ length: own.length * 3 }, (_, i) => body.position[own[Math.floor(i / 3)]! * 3 + (i % 3)]!);

/** What stands on one face less what both faces do together: as far as the one goes out or in there, the other one does as well. */
function alone(high: Float64Array, { along, over, wideM }: Flat, leftOut: (k: number) => boolean): Float64Array {
  const cell = 2.5 * TOGETHER_M,
    cells = new Map<string, number[]>(),
    keyOf = (s: number, o: number): string => `${Math.floor(s / cell)} ${Math.floor((o * wideM) / cell)}`;
  high.forEach((_, k) => {
    if (leftOut(k)) return;
    const key = keyOf(along[k]!, over[k]!),
      list = cells.get(key);
    if (list) list.push(k);
    else cells.set(key, [k]);
  });
  /** The mean of what is left around a place of the flat skin, on that face. */
  let left = high;
  const around = (s: number, o: number): number => {
    let sum = 0,
      all = 0;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        for (const m of cells.get(keyOf(s + i * cell, o + (j * cell) / wideM)) ?? []) {
          if (over[m]! * o <= 0) continue;
          const w = Math.exp(-0.5 * (((along[m]! - s) / TOGETHER_M) ** 2 + (((over[m]! - o) * wideM) / TOGETHER_M) ** 2));
          sum += w * left[m]!;
          all += w;
        }
    return all ? sum / all : 0;
  };
  for (let look = 0; look < LOOKS; look++)
    left = left.map((x, k) => {
      const [here, there] = [around(along[k]!, over[k]!), around(along[k]!, -over[k]!)];
      return x - Math.sign(here) * Math.min(Math.abs(here), Math.abs(there));
    });
  return left;
}
