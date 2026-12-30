/**
 * Owns: chance: rows of numbers, each with a name of its own, and a smooth curve over time drawn through one. The same seed
 *   and the same name give the same ones, however finely or in which order they are read: so a draft and its fine version
 *   are the same performance. Other seeds and other names give rows that have nothing to do with each other.
 * Does not own: what is led by chance.
 */
/** Spread of a cubic spline through independent numbers of spread 1, averaged over a span: the square root of 151 / 315. */
const SPLINE_SPREAD = Math.sqrt(151 / 315);

export class Chance {
  private readonly row: number;
  private readonly lasts: number;
  /** Numbers of the row that were drawn already: the curve is read near the same time again and again. */
  private readonly known = new Map<number, number>();

  /** `what`: what it is for; `lasts`: about how long a whim holds, in the unit of the time it is read with. */
  constructor(seed: number, what: string, lasts: number) {
    this.row = rowOf(seed, what);
    this.lasts = lasts;
  }

  /** Around 0 with spread 1, smooth to its second derivative. */
  at(time: number): number {
    const x = time / this.lasts,
      k = Math.floor(x),
      t = x - k;
    return (
      ((1 - t) ** 3 * this.number(k - 1) +
        (3 * t ** 3 - 6 * t * t + 4) * this.number(k) +
        (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * this.number(k + 1) +
        t ** 3 * this.number(k + 2)) /
      6 /
      SPLINE_SPREAD
    );
  }

  private number(k: number): number {
    const { known, row } = this,
      now = known.get(k) ?? drawn(row, k);
    if (known.size > 64) known.clear();
    known.set(k, now);
    return now;
  }
}

/** The row that belongs to a seed and a name. */
export function rowOf(seed: number, what: string): number {
  let row = mixed(seed);
  for (let c = 0; c < what.length; c++) row = mixed(row ^ what.charCodeAt(c));
  return row;
}

/** The k-th number of a row: normal, spread 1. */
export function drawn(row: number, k: number): number {
  const at = mixed(row ^ mixed(k)),
    even = (n: number): number => (mixed(at + n) >>> 0) / 4294967296;
  return Math.sqrt(-2 * Math.log(1 - even(1))) * Math.cos(2 * Math.PI * even(2));
}

/** A number of 32 bits from another one, so that a change of any bit changes about half of all bits (splitmix32). */
function mixed(x: number): number {
  let h = (x + 0x9e3779b9) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return h ^ (h >>> 15);
}
