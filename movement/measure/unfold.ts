/**
 * Owns: the few triangles that lie folded over their neighbors.
 *   A sculptor's file has some, thin as threads, where a form was pulled out long; nobody sees them there, but the skin around
 *   them does not know which way is out. Their points are moved along the skin to the middle between their neighbors, until
 *   every triangle looks the way its corners look (`unfold`).
 *   And where he pressed many points into a small nick, some can overtake one another on the way to another form. There an edge
 *   bends that he never bent; its points settle between their neighbors until none does (`openNewFolds`).
 * Does not own: the form of the skin.
 */
import { normalsOf } from './refine.ts';

const ROUNDS = 400,
  /** So much of the way to the middle a point goes in one round. */
  STEP = 0.5,
  /** Points can come to lie in the middle of their neighbors and still not get past each other: after every so many rounds one ring more of these goes along. */
  WIDER = 50;
/** No edge may bend sharper than he bent it by more than so, rad. The skin gives way so many rings around one that does, and so much less from ring to ring. */
const SHARPER = 0.8,
  RINGS = 4,
  FADES = 0.6,
  /** A triangle that is so much longer than high is a thread of a horn or a strand: which way it looks means little, and along it nothing may slide. */
  THREAD = 8;

/** Moves points of `places` where they are (three numbers a point, m), and only those that `may` be moved. Gives how many points moved, and how many triangles are still folded. */
export function unfold(
  places: Float32Array,
  index: ArrayLike<number>,
  weld: ArrayLike<number>,
  may: ArrayLike<unknown>,
): { readonly moved: number; readonly left: number } {
  const near = new Map<number, Set<number>>(),
    corners = (t: number): [number, number, number] => [weld[index[t]!]!, weld[index[t + 1]!]!, weld[index[t + 2]!]!],
    moved = new Set<number>();
  for (let t = 0; t < index.length; t += 3) {
    const three = corners(t);
    for (const p of three) for (const q of three) if (p !== q) near.set(p, (near.get(p) ?? new Set<number>()).add(q));
  }
  let left = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const normal = normalsOf(places, index, weld),
      folded = new Set<number>();
    left = 0;
    for (let t = 0; t < index.length; t += 3) {
      const three = corners(t);
      if (!three.every((p) => may[p]) || !isFolded(places, normal, three)) continue;
      left++;
      for (const p of three) folded.add(p);
    }
    if (!left) break;
    for (let ring = WIDER; ring <= round; ring += WIDER)
      for (const p of [...folded]) for (const q of near.get(p)!) if (may[q]) folded.add(q);
    const next = [...folded].map((p) => [p, towardMiddle(places, normal, p, [...near.get(p)!])] as const);
    for (const [p, place] of next) {
      places.set(place, p * 3);
      moved.add(p);
    }
  }
  for (let p = 0; p < weld.length; p++) if (weld[p] !== p) places.copyWithin(p * 3, weld[p]! * 3, weld[p]! * 3 + 3);
  return { moved: moved.size, left };
}

/** A triangle that looks away from what its corners show together. */
function isFolded(places: Float32Array, normal: Float64Array, [a, b, c]: readonly [number, number, number]): boolean {
  if (a === b || b === c || a === c) return false;
  const u = [0, 1, 2].map((k) => places[b * 3 + k]! - places[a * 3 + k]!) as [number, number, number],
    v = [0, 1, 2].map((k) => places[c * 3 + k]! - places[a * 3 + k]!) as [number, number, number],
    looks = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return looks.reduce((sum, x, k) => sum + x * (normal[a * 3 + k]! + normal[b * 3 + k]! + normal[c * 3 + k]!), 0) < 0;
}

/** Along the skin as the neighbors show it: a point's own direction is not to be trusted where the skin is folded. */
function towardMiddle(places: Float32Array, normal: Float64Array, p: number, around: readonly number[]): readonly number[] {
  const mean = (list: ArrayLike<number>): number[] =>
      [0, 1, 2].map((k) => around.reduce((sum, q) => sum + list[q * 3 + k]!, 0) / around.length),
    out = mean(normal),
    size = Math.hypot(...out) || 1,
    way = mean(places).map((x, k) => x - places[p * 3 + k]!),
    off = way.reduce((sum, x, k) => sum + (x * out[k]!) / size, 0);
  return way.map((x, k) => places[p * 3 + k]! + STEP * (x - (off * out[k]!) / size));
}

/**
 * Points of a fine skin that went from `his` form to `places` (three numbers a point, m) settle between their neighbors wherever
 * an edge bends sharper there than he bent it; only those that `may`. Gives how many points moved, and how many edges are still so.
 */
export function openNewFolds(
  places: Float32Array,
  his: Float32Array,
  triangles: Uint32Array,
  may: ArrayLike<unknown>,
): { readonly moved: number; readonly left: number } {
  // of a skin of millions only what may move is looked at
  const looked: number[] = [];
  for (let t = 0; t < triangles.length; t += 3)
    if (may[triangles[t]!] && may[triangles[t + 1]!] && may[triangles[t + 2]!])
      looked.push(triangles[t]!, triangles[t + 1]!, triangles[t + 2]!);
  const sheet = Uint32Array.from(looked),
    first = sharperOf(places, his, sheet, edgesOf(sheet));
  if (!first.length) return { moved: 0, left: 0 };
  // all that follows happens near these edges
  const near = new Uint8Array(places.length / 3),
    touches = (t: number): boolean => Boolean(near[sheet[t]!] || near[sheet[t + 1]!] || near[sheet[t + 2]!]);
  for (const [one, other] of first) for (const t of [one, other]) for (let k = 0; k < 3; k++) near[sheet[t + k]!] = 1;
  let here: number[] = [];
  for (let ring = 0; ring < 2 * RINGS; ring++) {
    here = [];
    for (let t = 0; t < sheet.length; t += 3) if (touches(t)) here.push(t);
    for (const t of here) for (let k = 0; k < 3; k++) near[sheet[t + k]!] = 1;
  }
  const own = Uint32Array.from(here.flatMap((t) => [sheet[t]!, sheet[t + 1]!, sheet[t + 2]!])),
    edges = edgesOf(own),
    beside = new Map<number, Set<number>>(),
    then = looksOf(his, own),
    stays = new Set<number>(),
    moved = new Set<number>();
  for (let t = 0; t < own.length; t += 3) if (!then[t] && !then[t + 1] && !then[t + 2]) for (let k = 0; k < 3; k++) stays.add(own[t + k]!);
  for (let t = 0; t < own.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [own[t + k]!, own[t + ((k + 1) % 3)]!];
      beside.set(a, (beside.get(a) ?? new Set<number>()).add(b));
      beside.set(b, (beside.get(b) ?? new Set<number>()).add(a));
    }
  let left = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const sharper = sharperOf(places, his, own, edges);
    left = sharper.length;
    if (!left) break;
    const gives = new Map<number, number>();
    let ring = new Set(sharper.flatMap(([one, other]) => [one, other].flatMap((t) => [own[t]!, own[t + 1]!, own[t + 2]!])));
    for (let far = 0; far < RINGS; far++) {
      const next = new Set<number>();
      for (const p of ring) {
        gives.set(p, stays.has(p) ? 0 : STEP * FADES ** far);
        for (const q of beside.get(p)!) if (!gives.has(q) && !ring.has(q)) next.add(q);
      }
      ring = next;
    }
    const goes = [...gives].map(([p, share]) => {
      const around = [...beside.get(p)!];
      return [
        p,
        [0, 1, 2].map((c) => share * (around.reduce((sum, q) => sum + places[q * 3 + c]!, 0) / around.length - places[p * 3 + c]!)),
      ] as const;
    });
    for (const [p, way] of goes) {
      for (let c = 0; c < 3; c++) places[p * 3 + c]! += way[c]!;
      if (!stays.has(p)) moved.add(p);
    }
  }
  return { moved: moved.size, left };
}

/** The two triangles at every edge, by where they begin in the list. */
function edgesOf(triangles: Uint32Array): Uint32Array {
  const most = triangles.reduce((a, b) => Math.max(a, b), 0) + 1,
    one = new Map<number, number>(),
    edges: number[] = [];
  for (let t = 0; t < triangles.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[t + k]!, triangles[t + ((k + 1) % 3)]!],
        key = Math.min(a, b) * most + Math.max(a, b),
        other = one.get(key);
      if (other === undefined) one.set(key, t);
      else {
        one.delete(key);
        edges.push(other, t);
      }
    }
  return Uint32Array.from(edges);
}

/** Those edges that bend sharper in `places` than in `his` form by more than SHARPER; a thread bends nothing. */
function sharperOf(places: Float32Array, his: Float32Array, triangles: Uint32Array, edges: Uint32Array): (readonly [number, number])[] {
  const [now, then] = [looksOf(places, triangles, Infinity), looksOf(his, triangles)],
    bend = (looks: Float32Array, a: number, b: number): number =>
      Math.acos(Math.min(1, Math.max(-1, looks[a]! * looks[b]! + looks[a + 1]! * looks[b + 1]! + looks[a + 2]! * looks[b + 2]!))),
    out: (readonly [number, number])[] = [];
  for (let e = 0; e < edges.length; e += 2) {
    const [a, b] = [edges[e]!, edges[e + 1]!];
    if ([now, then].some((looks) => (!looks[a] && !looks[a + 1] && !looks[a + 2]) || (!looks[b] && !looks[b + 1] && !looks[b + 2])))
      continue;
    if (bend(now, a, b) > bend(then, a, b) + SHARPER) out.push([a, b]);
  }
  return out;
}

/** Which way every triangle looks, three numbers of length 1; 0 where it is longer than `thread` times its height, or has no area. */
function looksOf(places: Float32Array, triangles: Uint32Array, thread = THREAD): Float32Array {
  const looks = new Float32Array(triangles.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]! * 3, triangles[t + 1]! * 3, triangles[t + 2]! * 3],
      ux = places[b]! - places[a]!,
      uy = places[b + 1]! - places[a + 1]!,
      uz = places[b + 2]! - places[a + 2]!,
      vx = places[c]! - places[a]!,
      vy = places[c + 1]! - places[a + 1]!,
      vz = places[c + 2]! - places[a + 2]!,
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      size = Math.hypot(x, y, z),
      long = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2);
    if (size < 1e-9 || size * thread < long) continue;
    looks[t] = x / size;
    looks[t + 1] = y / size;
    looks[t + 2] = z / size;
  }
  return looks;
}
