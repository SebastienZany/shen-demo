/**
 * Owns: feeling what acts on him beside his own doing: the water, a wrong trim, his own head and arms. Whoever knows how
 *   heavy he is and what he does himself can tell from how he really moves what else there is. So he makes up for just that,
 *   and there is nothing to unlearn when he wants something else, or when he wanted more than he can.
 * Does not own: what he does about it (pilot.ts).
 */

export class Felt {
  /** Momentum over that time and his own force, seen through a window of that length. */
  readonly state = Float64Array.of(NaN);
  private readonly believesIn: number;

  /** `believesIn`: how long he feels something before he believes it, scaled s; not much less than a beat, or he would answer every stroke of his own fins. */
  constructor(believesIn: number) {
    this.believesIn = believesIn;
  }

  /**
   * What else acted on him lately. `momentum`: how heavy he is that way times how fast he goes; `own`: the force by which he
   * has driven himself since the last call, with all that is known of what holds him.
   */
  beside(h: number, momentum: number, own: number): number {
    const { state, believesIn } = this,
      sum = momentum / believesIn + own;
    if (Number.isNaN(state[0]!)) state[0] = momentum / believesIn;
    state[0] = sum + (state[0]! - sum) * Math.exp(-h / believesIn);
    return momentum / believesIn - state[0]!;
  }
}
