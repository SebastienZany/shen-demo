/**
 * Owns: going after a wish softly: like a weight on a spring that does not swing. It starts without a jerk, comes to rest
 *   without passing the wish, and is exact for steps of any length.
 * Does not own: what is wished.
 */

/**
 * `state[at]`: how it stands, `state[at + 1]`: how fast it goes; both are carried on by h. `takes`: the time in its exponent;
 * nine tenths of the way take four times that. `goes`: how fast the wish itself wanders; what is told of it does not stay behind.
 */
export function follow(state: Float64Array, at: number, wish: number, takes: number, h: number, goes = 0): void {
  const off = state[at]! - (wish - goes * h),
    run = state[at + 1]! - goes + off / takes,
    fades = Math.exp(-h / takes);
  state[at] = wish + (off + run * h) * fades;
  state[at + 1] = goes + (state[at + 1]! - goes - (run * h) / takes) * fades;
}
