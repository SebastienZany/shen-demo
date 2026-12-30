/**
 * Owns: his fine original as a skin that rides on the coarser one that the core moves: which numbers a point needs for that, how
 *   they are packed into one small file, and how the coarse skin tells the turn and stretch around each of its points. Any engine
 *   can do the riding with these (../live/fine.ts and ../live/fine-on-chip.ts do it on the graphics chip).
 * Does not own: where the coarse skin is (coat.ts), how fine points were bound to it (../measure/original.ts, ../measure/measure-fine.ts).
 */

/** Every fine point: its place at rest, m; the triangle of the coarse skin that it rides on, with the shares of the second and third corner; the direction of the skin there. `quads`: four points a face. */
export interface FineSkin {
  readonly place: Float32Array;
  readonly triangle: Uint32Array;
  readonly share: Float32Array;
  readonly normal: Float32Array;
  readonly quads: Uint32Array;
}

/** What a file begins with: how many points and faces, and the box in which the places lie. */
interface Head {
  readonly points: number;
  readonly quads: number;
  readonly low: readonly number[];
  readonly size: number;
}
const HEAD = 6,
  FULL16 = 65535,
  FULL15 = 32767;

/** Numbers of 16 or 32 bits, each told by how it differs from the one `every` places before, the lowest bytes of all first: so they press well. */
function spread(list: Uint16Array | Uint32Array, every: number): Uint8Array {
  const wide = list.BYTES_PER_ELEMENT,
    out = new Uint8Array(list.length * wide),
    // numbers go round like a clock: every change is told the shorter way
    round = 32 - 8 * wide;
  for (let k = 0; k < list.length; k++) {
    const change = ((list[k]! - (k < every ? 0 : list[k - every]!)) << round) >> round,
      told = ((change << 1) ^ (change >> 31)) >>> 0;
    for (let b = 0; b < wide; b++) out[b * list.length + k] = told >>> (8 * b);
  }
  return out;
}
function gather<T extends Uint16Array | Uint32Array>(bytes: Uint8Array, list: T, every: number): T {
  const wide = list.BYTES_PER_ELEMENT;
  for (let k = 0; k < list.length; k++) {
    let told = 0;
    for (let b = 0; b < wide; b++) told |= bytes[b * list.length + k]! << (8 * b);
    told >>>= 0;
    list[k] = ((told >>> 1) ^ -(told & 1)) + (k < every ? 0 : list[k - every]!);
  }
  return list;
}

export function packFine({ place, triangle, share, normal, quads }: FineSkin): Uint8Array {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  place.forEach((x, k) => {
    low[k % 3] = Math.min(low[k % 3]!, x);
    high[k % 3] = Math.max(high[k % 3]!, x);
  });
  const size = Math.max(...high.map((x, c) => x - low[c]!)),
    count = triangle.length,
    parts = [
      new Uint8Array(Float64Array.of(count, quads.length / 4, ...low, size).buffer),
      spread(
        Uint16Array.from(place, (x, k) => Math.round(((x - low[k % 3]!) / size) * FULL16)),
        3,
      ),
      spread(triangle, 1),
      spread(
        Uint16Array.from(share, (x) => Math.round(Math.min(1, Math.max(0, x)) * FULL16)),
        2,
      ),
      spread(octant(normal), 2),
      spread(quads, 4),
    ],
    out = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The numbers as a graphics chip takes them: places as shares of the box, shares and directions as whole numbers. */
export interface PackedFine extends Head {
  readonly place: Uint16Array;
  readonly triangle: Uint32Array;
  readonly share: Uint16Array;
  readonly normal: Uint16Array;
  readonly faces: Uint32Array;
}
export function unpackFine(bytes: Uint8Array): PackedFine {
  const [points, quads, x, y, z, size] = new Float64Array(bytes.slice(0, HEAD * 8).buffer) as unknown as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  let at = HEAD * 8;
  const next = <T extends Uint16Array | Uint32Array>(list: T, every: number): T => {
      const from = at;
      at += list.byteLength;
      return gather(bytes.subarray(from, at), list, every);
    },
    place = next(new Uint16Array(points * 3), 3),
    triangle = next(new Uint32Array(points), 1),
    share = next(new Uint16Array(points * 2), 2),
    normal = next(new Uint16Array(points * 2), 2),
    told = next(new Uint32Array(quads * 4), 4),
    faces = new Uint32Array(quads * 6);
  if (at !== bytes.length) throw new Error('The fine skin is not whole');
  for (let q = 0; q < quads; q++) {
    const [a, b, c, d] = [told[q * 4]!, told[q * 4 + 1]!, told[q * 4 + 2]!, told[q * 4 + 3]!];
    faces.set([a, b, c, a, c, d], q * 6);
  }
  return { points, quads, low: [x, y, z], size, place, triangle, share, normal, faces };
}

/** Directions as two numbers each: the ball folded onto a square (Meyer and others 2010). */
function octant(normal: Float32Array): Uint16Array {
  const out = new Uint16Array((normal.length / 3) * 2),
    signOf = (x: number): number => (x < 0 ? -1 : 1);
  for (let p = 0; p < normal.length / 3; p++) {
    const [x, y, z] = [normal[p * 3]!, normal[p * 3 + 1]!, normal[p * 3 + 2]!],
      all = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    let [u, v] = [x / all, y / all];
    if (z < 0) [u, v] = [(1 - Math.abs(v)) * signOf(u), (1 - Math.abs(u)) * signOf(v)];
    out[p * 2] = Math.round((u + 1) * FULL15);
    out[p * 2 + 1] = Math.round((v + 1) * FULL15);
  }
  return out;
}

/** Neighbors that a point of the coarse skin listens to at most. */
export const LISTENS = 8;
/**
 * How the skin around every point of the coarse skin turns and stretches, told by its neighbors: `share`: LISTENS pairs a point;
 * with the ways to the neighbors as they are now, the sum of way times first number is what became of the first direction of
 * the skin, one meter long at rest, and with the second number of the second one.
 */
export interface Frames {
  readonly neighbor: Uint32Array;
  readonly share: Float32Array;
  /** At rest: both directions, six numbers a point. */
  readonly rest: Float32Array;
}
export function framesOf(places: ArrayLike<number>, triangles: ArrayLike<number>): Frames {
  const count = places.length / 3,
    near = Array.from({ length: count }, (): number[] => []);
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const p = triangles[t + e]!;
      for (const q of [triangles[t + ((e + 1) % 3)]!, triangles[t + ((e + 2) % 3)]!]) if (!near[p]!.includes(q)) near[p]!.push(q);
    }
  const neighbor = new Uint32Array(count * LISTENS),
    share = new Float32Array(count * LISTENS * 2),
    rest = new Float32Array(count * 6);
  for (let p = 0; p < count; p++) {
    neighbor.fill(p, p * LISTENS, (p + 1) * LISTENS);
    const list = near[p]!;
    if (list.length < 2) continue;
    // of too many every second or third counts, all the way round
    const heard = list.length <= LISTENS ? list : Array.from({ length: LISTENS }, (_, k) => list[Math.floor((k * list.length) / LISTENS)]!),
      ways = heard.map((q) => [0, 1, 2].map((c) => places[q * 3 + c]! - places[p * 3 + c]!) as [number, number, number]);
    // the plane in which the neighbors lie, as near as one can say: turned until it holds the skin's own two directions
    let normal = heard.reduce(
      (sum, _, k) => {
        const [a, b] = [ways[k]!, ways[(k + 1) % ways.length]!];
        return [sum[0]! + a[1] * b[2] - a[2] * b[1], sum[1]! + a[2] * b[0] - a[0] * b[2], sum[2]! + a[0] * b[1] - a[1] * b[0]];
      },
      [0, 0, 0],
    );
    let pairs: [number, number][] = [],
      along: number[] = [],
      across: number[] = [];
    for (let round = 0; round < 6; round++) {
      const l = Math.hypot(...normal) || 1;
      normal = normal.map((x) => x / l);
      const axis = Math.abs(normal[0]!) < 0.7 ? [1, 0, 0] : [0, 1, 0],
        on = axis[0]! * normal[0]! + axis[1]! * normal[1]!,
        flat = axis.map((x, c) => x - on * normal[c]!),
        f = Math.hypot(...flat),
        first = flat.map((x) => x / f),
        second = [
          normal[1]! * first[2]! - normal[2]! * first[1]!,
          normal[2]! * first[0]! - normal[0]! * first[2]!,
          normal[0]! * first[1]! - normal[1]! * first[0]!,
        ];
      const told = ways.map((way) => {
          const w = 1 / (way[0] ** 2 + way[1] ** 2 + way[2] ** 2 + 1e-6);
          return [w, first.reduce((s, x, c) => s + x * way[c]!, 0), second.reduce((s, x, c) => s + x * way[c]!, 0)] as const;
        }),
        [xx, xy, yy] = told.reduce(([a, b, c], [w, x, y]) => [a + w * x * x, b + w * x * y, c + w * y * y], [1e-9, 0, 1e-9]),
        all = xx! * yy! - xy! * xy!;
      pairs = told.map(([w, x, y]) => [(w * (yy! * x - xy! * y)) / all, (w * (xx! * y - xy! * x)) / all]);
      along = [0, 1, 2].map((c) => pairs.reduce((s, [a], k) => s + a * ways[k]![c]!, 0));
      across = [0, 1, 2].map((c) => pairs.reduce((s, [, b], k) => s + b * ways[k]![c]!, 0));
      normal = [
        along[1]! * across[2]! - along[2]! * across[1]!,
        along[2]! * across[0]! - along[0]! * across[2]!,
        along[0]! * across[1]! - along[1]! * across[0]!,
      ];
    }
    heard.forEach((q, k) => {
      neighbor[p * LISTENS + k] = q;
      share.set(pairs[k]!, (p * LISTENS + k) * 2);
    });
    rest.set([...along, ...across], p * 6);
  }
  // where the neighbors lie almost on one line, or not all around, they tell no plane: there the skin turns as it does beside it
  const isTold = (p: number): boolean => {
    const [a, b, c, d, e, f] = rest.subarray(p * 6, p * 6 + 6) as unknown as [number, number, number, number, number, number];
    return Math.max(Math.abs(Math.hypot(a, b, c) - 1), Math.abs(Math.hypot(d, e, f) - 1), Math.abs(a * d + b * e + c * f)) < CLEAR;
  };
  const told = near.map((list, p) => list.length > 0 && isTold(p));
  for (let p = 0; p < count; p++) {
    if (told[p] || !near[p]!.length) continue;
    const from =
      near[p]!.find((q) => told[q] && near[q]!.length < LISTENS) ??
      near[p]!.flatMap((q) => near[q]!).find((q) => told[q] && near[q]!.length < LISTENS);
    if (from === undefined) continue;
    // its ways begin there and not here
    let [first, second] = [0, 0];
    for (let k = 0; k < LISTENS; k++) {
      const [a, b] = [share[(from * LISTENS + k) * 2]!, share[(from * LISTENS + k) * 2 + 1]!];
      neighbor[p * LISTENS + k] = neighbor[from * LISTENS + k]!;
      share.set([a, b], (p * LISTENS + k) * 2);
      first += a;
      second += b;
    }
    neighbor[p * LISTENS + LISTENS - 1] = from;
    share.set([-first, -second], (p * LISTENS + LISTENS - 1) * 2);
    rest.copyWithin(p * 6, from * 6, from * 6 + 6);
  }
  return { neighbor, share, rest };
}
/** Two directions tell a plane when they are as long as they should be and stand square on each other, both to within this. */
const CLEAR = 0.01;
