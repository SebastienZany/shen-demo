/** Owns: solving symmetric positive balances of which only a band is filled (Cholesky). Does not own: where they come from. */

/** What is left of a number's stiffness after the others have given way, when it is less than this share of it, is told only by rounding. */
const TOLD = 1e-12;

/**
 * Cholesky's factor of a symmetric positive A of which the lower half within `band` rows is filled, in its place. A number
 * of which only rounding is left stays as stiff as it is by itself: so it hardly moves, and does no harm to the others
 * (after Gill and Murray 1974). `whole`: how stiff each number is by itself, when a part of A has been taken off already.
 */
export function factorBanded(A: Float64Array, n: number, band: number, whole?: ArrayLike<number>): void {
  for (let j = 0; j < n; j++) {
    const own = whole ? whole[j]! : A[j * n + j]!;
    for (let i = j; i < Math.min(n, j + band); i++) {
      let sum = A[i * n + j]!;
      for (let k = Math.max(0, i - band + 1); k < j; k++) sum -= A[i * n + k]! * A[j * n + k]!;
      A[i * n + j] = i === j ? Math.sqrt(sum < TOLD * own ? own : sum) : sum / A[j * n + j]!;
    }
    if (!(A[j * n + j]! > 0))
      throw new Error(`A balance has no lowest place (row ${j}): a model holds something that is no number, or flesh without mass`);
  }
}

/** Solves with that factor; x lands in b. */
export function solveFactored(A: Float64Array, b: Float64Array, n: number, band: number): void {
  for (let i = 0; i < n; i++) {
    let sum = b[i]!;
    for (let k = Math.max(0, i - band + 1); k < i; k++) sum -= A[i * n + k]! * b[k]!;
    b[i] = sum / A[i * n + i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i]!;
    for (let k = i + 1; k < Math.min(n, i + band); k++) sum -= A[k * n + i]! * b[k]!;
    b[i] = sum / A[i * n + i]!;
  }
}
