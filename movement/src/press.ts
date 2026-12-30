/**
 * Owns: how two skins press on each other: by an energy that begins softly at a small distance and grows without bound before
 *   they meet (the thought of Li and others 2020, "incremental potential contact"). With x the gap as a share of that
 *   distance it is (1 - x)^3 / x^2. Theirs grows with the logarithm of the gap and has to be made firmer again and again when
 *   something is thrown hard; this one stops a hundred times the energy at a tenth of the gap.
 *   And how firmly: as the two stand behind the place. A skin with little behind it presses little, and one that has to stop
 *   something heavy within a step can.
 * Does not own: what presses on what (touch.ts, world.ts).
 */
import type { Stand } from './skins.ts';

/** Pressing begins at this distance between two skins, lengths (5 m); farther ahead of what comes fast, `near`. */
export const NEAR = 0.003;
/**
 * How near a try may bring two skins that are `had` apart. Not to less than a share of that: what comes nearer in one try
 * needs many to get away again. And never nearer than to a twentieth of `near`: there the push stops a hundred thousand
 * times the weight behind it, and what is firmer still drowns all softer flesh in rounding.
 */
export const leastGap = (had: number, near = NEAR): number =>
  Math.min(0.9 * had, Math.max(LEAVES * Math.min(had, near), NEVER_NEARER * near));
const LEAVES = 0.4,
  NEVER_NEARER = 0.05;

/** How firmly a place stands, by its flesh and by its mass: `inertia` is what a mass of 1 holds in this step (stride.ts). */
export const standing = ({ firm, heavy }: Stand, inertia: number): number => firm + heavy * inertia;
/** Two that give way one behind the other are softer together than each alone. */
export const inSeries = (a: number, b: number): number => 1 / (1 / a + 1 / b);

/** Energy, slope and curvature by the gap, for a gap between 0 and `near`. */
export function energyOf(gap: number, firm: number, near = NEAR): number {
  const x = gap / near;
  return (firm * near * near * (1 - x) ** 3) / (x * x);
}
export function slopeOf(gap: number, firm: number, near = NEAR): number {
  const x = gap / near;
  return (-firm * near * (1 - x) ** 2 * (2 + x)) / x ** 3;
}
export function heldOf(gap: number, firm: number, near = NEAR): number {
  const x = gap / near;
  return (6 * firm * (1 - x)) / x ** 4;
}
/**
 * Flesh that lags behind holds against every change of the gap since the step began (`begun`), with `lags` times the curvature
 * it had then. But skins do not stick: where that would draw them together, from the gap on that this tells, nothing presses.
 */
export function letsGoAt(begun: number, firm: number, lags: number, near = NEAR): number {
  const holds = lags * heldOf(begun, firm, near);
  let [low, high] = [begun, near];
  for (let k = 0; k < 40 && high - low > 1e-6 * near; k++) {
    const gap = (low + high) / 2;
    if (slopeOf(gap, firm, near) + holds * (gap - begun) < 0) low = gap;
    else high = gap;
  }
  return high;
}
/** The gap at which two skins push each other with this force. With t = near / gap that is where 2 t^3 - 3 t^2 + 1 is that force. */
export function gapAt(force: number, firm: number, near = NEAR): number {
  const wanted = force / (firm * near);
  let t = 1 + Math.cbrt(wanted / 2) + Math.sqrt(wanted / 3); // beyond it: from there Newton comes down to it
  for (let k = 0; k < 20; k++) t -= (2 * t ** 3 - 3 * t * t + 1 - wanted) / (6 * t * (t - 1));
  return near / t;
}
