/** Owns: the few words of arithmetic that many files share: ways in space, and a soft step. */
export type Vec = readonly [number, number, number];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const plus = (a: Vec, b: Vec, k = 1): Vec => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a);
  return l ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
/** From 0 at 0 to 1 at 1, without a corner. */
export const smooth = (x: number): number => {
  const y = Math.min(1, Math.max(0, x));
  return y * y * (3 - 2 * y);
};
