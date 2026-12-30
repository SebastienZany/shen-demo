/**
 * Owns: how speeds are told from places, backward over the last two steps, which may be of different length (the two-step
 *   rule BDF2 for unequal steps). Every part of the animal uses these few numbers and no others.
 * Does not own: how long a step may be (animal.ts).
 */
export interface Stride {
  /** Length of this step, scaled s. */
  readonly h: number;
  /** Speed now = now x + one x1 + two x2, for a place now, one and two steps ago. */
  readonly now: number;
  readonly one: number;
  readonly two: number;
  /** Whoever goes on as he went comes to x1 + on (x1 - x2). */
  readonly on: number;
}

/** A step may be so many times as long as the one before it: from 2.4 on the rule would swing up by itself. */
export const GROWS = 2;

/** `before`: length of the step before; nothing when he stood still until now. */
export function strideOf(h: number, before?: number | undefined): Stride {
  const q = before === undefined ? 0 : h / before;
  if (!(h > 0) || !(q <= GROWS + 1e-9)) throw new RangeError(`A step of ${h} cannot follow one of ${before ?? 'none'}`);
  return { h, now: (1 + 2 * q) / (1 + q) / h, one: -(1 + q) / h, two: (q * q) / (1 + q) / h, on: q };
}
