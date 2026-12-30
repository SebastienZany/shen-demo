/**
 * Owns: heat that runs along a skin of triangles as it would along the real one, however uneven they are (cotangent weights:
 *   Pinkall and Polthier 1993). When places, or any numbers of the skin, spread like heat, what is broad of them is left.
 * Does not own: what that is used for (carving-on.ts).
 */
/** Heat spreads in so many equal steps: with one alone the fine would leave the broad only slowly. */
const STEPS = 4;
/** The search for one step ends when what is left of it is so small, and at the latest after so many tries. */
const CLOSE = 1e-5,
  TRIES = 400;

export class Heat {
  private readonly held: Uint8Array;
  /** Per point the area it stands for, m2; and per pair of neighbors how much heat runs between them. */
  private readonly area: Float64Array;
  private readonly pairs: Uint32Array;
  private readonly runs: Float64Array;
  /** Of what a step asks, what every point says about itself. */
  private readonly self: Float64Array;

  /** `places`: the skin, m; `held`: points that keep what they have; `windowM`: how far the heat spreads, as the width of a bell. */
  constructor(places: Float64Array, faces: readonly (readonly [number, number, number])[], held: Uint8Array, windowM: number) {
    const count = held.length,
      between = new Map<number, number>(),
      time = windowM ** 2 / 2 / STEPS;
    this.held = held;
    this.area = new Float64Array(count);
    for (const face of faces) {
      const way = (a: number, b: number): readonly [number, number, number] => [
          places[b * 3]! - places[a * 3]!,
          places[b * 3 + 1]! - places[a * 3 + 1]!,
          places[b * 3 + 2]! - places[a * 3 + 2]!,
        ],
        [u, v] = [way(face[0], face[1]), way(face[0], face[2])],
        twice = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      if (twice < 1e-6) continue;
      for (let e = 0; e < 3; e++) {
        const [k, a, b] = [face[e]!, face[(e + 1) % 3]!, face[(e + 2) % 3]!],
          [p, q] = [way(k, a), way(k, b)],
          key = Math.min(a, b) * count + Math.max(a, b);
        this.area[k]! += twice / 6;
        between.set(key, (between.get(key) ?? 0) + (time * (p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) / twice / 2);
      }
    }
    this.pairs = new Uint32Array(between.size * 2);
    this.runs = new Float64Array(between.size);
    this.self = this.area.slice();
    let at = 0;
    for (const [key, runs] of between) {
      const [a, b] = [Math.floor(key / count), key % count];
      this.pairs.set([a, b], at * 2);
      this.runs[at++] = runs;
      this.self[a]! += runs;
      this.self[b]! += runs;
    }
  }

  /** What is broad of these places: the mean around every one, and the mean of what that leaves out, so that broad and fine part sharply. */
  broad(places: Float64Array): Float64Array {
    const once = this.spread(places),
      twice = this.spread(once);
    return once.map((x, i) => 2 * x - twice[i]!);
  }

  private spread(places: Float64Array): Float64Array {
    const out = places.slice();
    for (let c = 0; c < 3; c++) {
      let now: Float64Array = Float64Array.from(this.held, (_, k) => places[k * 3 + c]!);
      for (let step = 0; step < STEPS; step++) now = this.step(now);
      now.forEach((x, k) => {
        out[k * 3 + c] = x;
      });
    }
    return out;
  }

  /** One step of the heat, told backward, so that it holds however small a triangle is: found by going down along conjugate ways (Hestenes and Stiefel 1952). */
  private step(before: Float64Array): Float64Array {
    const { held, area, self } = this,
      count = held.length,
      now = before.slice(),
      left = this.asks(now),
      next = new Float64Array(count);
    let square = 0,
      whole = 0;
    for (let k = 0; k < count; k++) {
      left[k] = held[k] ? 0 : area[k]! * before[k]! - left[k]!;
      next[k] = self[k] ? left[k]! / self[k]! : 0;
      square += left[k]! * next[k]!;
      if (!held[k]) whole += area[k]!;
    }
    for (let round = 0; round < TRIES && square > CLOSE ** 2 * whole; round++) {
      const goes = this.asks(next);
      let along = 0;
      for (let k = 0; k < count; k++) if (!held[k]) along += next[k]! * goes[k]!;
      const far = square / along;
      let after = 0;
      for (let k = 0; k < count; k++) {
        if (held[k]) continue;
        now[k]! += far * next[k]!;
        left[k]! -= far * goes[k]!;
        after += self[k] ? left[k]! ** 2 / self[k]! : 0;
      }
      for (let k = 0; k < count; k++) if (!held[k]) next[k] = (self[k] ? left[k]! / self[k]! : 0) + (after / square) * next[k]!;
      square = after;
    }
    return now;
  }

  /** What a step makes of these numbers. */
  private asks(x: Float64Array): Float64Array {
    const { pairs, runs, self } = this,
      out = x.map((v, k) => v * self[k]!);
    for (let i = 0; i < runs.length; i++) {
      const [a, b] = [pairs[i * 2]!, pairs[i * 2 + 1]!];
      out[a]! -= runs[i]! * x[b]!;
      out[b]! -= runs[i]! * x[a]!;
    }
    return out;
  }
}
