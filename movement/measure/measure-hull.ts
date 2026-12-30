/**
 * Owns: filling the closed trunk with balls that touch its skin from within, as few as it takes to stand for it: so that the
 *   trunk meets the world in the same way as a limb does, as balls (../src/world.ts).
 * Does not own: which skin belongs to the trunk (measure-trunk.ts).
 */
import { BODY_M } from './measure.ts';

/** No place of the skin lies farther than this outside of all balls, m, but for what is slimmer than the smallest ball. */
const NEARLY_M = 5;
/** So many places of the skin are asked, and from each a ball is tried. */
const PLACES = 24000;
/** The largest and the smallest ball, m. */
const LARGEST_M = 260,
  SMALLEST_M = 1;

/** Four numbers a ball: its middle and its radius, lengths. `position`: m; `skin`: three points a triangle. */
export function measureHull(position: ArrayLike<number>, skin: Uint32Array): Float64Array {
  const { places, normals } = placesOn(position, skin),
    count = places.length / 3,
    tree = new Tree(places),
    every = Math.max(1, Math.floor(count / PLACES)),
    asked = Array.from({ length: Math.floor(count / every) }, (_, k) => k * every),
    nearly = NEARLY_M / BODY_M,
    balls: number[][] = [],
    covers: Int32Array[] = [];
  for (const p of asked) {
    const ball = ballAt(places, normals, p, tree);
    if (!ball) continue;
    const [x, y, z, r] = ball as [number, number, number, number],
      near: number[] = [];
    asked.forEach((q, n) => {
      if ((places[q * 3]! - x) ** 2 + (places[q * 3 + 1]! - y) ** 2 + (places[q * 3 + 2]! - z) ** 2 < (r + nearly) ** 2) near.push(n);
    });
    balls.push(ball);
    covers.push(Int32Array.from(near));
  }
  // always the ball that covers most of what is still bare; what it covers can only become less, so a list of promises is enough
  const bare = new Uint8Array(asked.length).fill(1),
    promises = covers.map((list, k) => ({ k, gains: list.length })).sort((a, b) => b.gains - a.gains),
    out: number[] = [];
  while (promises.length) {
    const first = promises.shift()!,
      gains = covers[first.k]!.reduce((sum, q) => sum + bare[q]!, 0);
    if (!gains) continue;
    if (gains < first.gains) {
      first.gains = gains;
      const at = promises.findIndex((one) => one.gains <= gains);
      promises.splice(at < 0 ? promises.length : at, 0, first);
      continue;
    }
    out.push(...balls[first.k]!);
    for (const q of covers[first.k]!) bare[q] = 0;
  }
  return Float64Array.from(out);
}

/**
 * The largest ball that touches the skin at a place from within and stands out of it nowhere: a large one shrinks until it
 * touches the skin on the other side as well (Ma, Bae and Choi 2012).
 */
function ballAt(places: Float64Array, normals: Float64Array, p: number, tree: Tree): number[] | undefined {
  const at = [0, 1, 2].map((c) => places[p * 3 + c]!),
    n = [0, 1, 2].map((c) => normals[p * 3 + c]!);
  let r = LARGEST_M / BODY_M;
  for (let round = 0; round < 40; round++) {
    const middle = at.map((x, c) => x - r * n[c]!) as [number, number, number],
      q = tree.nearest(...middle),
      away = Math.hypot(...middle.map((x, c) => x - places[q * 3 + c]!));
    if (q === p || away > r * 0.995) return r > SMALLEST_M / BODY_M ? [...middle, r] : undefined;
    // the ball that touches at p and goes through q
    const to = at.map((x, c) => x - places[q * 3 + c]!),
      square = to.reduce((sum, x) => sum + x * x, 0),
      along = to.reduce((sum, x, c) => sum + x * n[c]!, 0);
    if (!(along > 0)) return undefined;
    r = square / (2 * along);
  }
  return undefined;
}

/** Places in a tree that is halved again and again, to find the nearest one quickly. */
class Tree {
  private readonly places: Float64Array;
  private readonly order: Uint32Array;

  constructor(places: Float64Array) {
    this.places = places;
    this.order = Uint32Array.from({ length: places.length / 3 }, (_, k) => k);
    this.halve(0, this.order.length, 0);
  }

  private halve(from: number, to: number, axis: number): void {
    if (to - from < 2) return;
    const { places, order } = this;
    order.subarray(from, to).sort((a, b) => places[a * 3 + axis]! - places[b * 3 + axis]!);
    const half = (from + to) >> 1;
    this.halve(from, half, (axis + 1) % 3);
    this.halve(half + 1, to, (axis + 1) % 3);
  }

  nearest(x: number, y: number, z: number): number {
    const { places, order } = this,
      at = [x, y, z];
    let best = -1,
      least = Infinity;
    const look = (from: number, to: number, axis: number): void => {
      if (from >= to) return;
      const half = (from + to) >> 1,
        p = order[half]!,
        off = at[axis]! - places[p * 3 + axis]!,
        square = (x - places[p * 3]!) ** 2 + (y - places[p * 3 + 1]!) ** 2 + (z - places[p * 3 + 2]!) ** 2;
      if (square < least) [least, best] = [square, p];
      const next = (axis + 1) % 3;
      if (off < 0) look(from, half, next);
      else look(half + 1, to, next);
      if (off * off < least) {
        if (off < 0) look(half + 1, to, next);
        else look(from, half, next);
      }
    };
    look(0, order.length, 0);
    return best;
  }
}

/** All places of the skin, and which way it looks there. */
function placesOn(position: ArrayLike<number>, skin: Uint32Array): { readonly places: Float64Array; readonly normals: Float64Array } {
  const sums = new Map<number, [number, number, number]>();
  for (let t = 0; t < skin.length; t += 3) {
    const [a, b, c] = [skin[t]! * 3, skin[t + 1]! * 3, skin[t + 2]! * 3],
      u = [0, 1, 2].map((k) => position[b + k]! - position[a + k]!) as [number, number, number],
      v = [0, 1, 2].map((k) => position[c + k]! - position[a + k]!) as [number, number, number],
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [skin[t]!, skin[t + 1]!, skin[t + 2]!]) {
      const sum = sums.get(p) ?? [0, 0, 0];
      for (let k = 0; k < 3; k++) sum[k]! += n[k]!;
      sums.set(p, sum);
    }
  }
  const all = [...sums];
  return {
    places: Float64Array.from(all.flatMap(([p]) => [0, 1, 2].map((c) => position[p * 3 + c]! / BODY_M))),
    normals: Float64Array.from(
      all.flatMap(([, n]) => {
        const size = Math.hypot(...n) || 1;
        return n.map((x) => x / size);
      }),
    ),
  };
}
