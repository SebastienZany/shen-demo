/**
 * Owns: what he does by himself, without being told: how much of it he shall do. Everything an animator would set stands in
 *   `Whims`; 0 is none of it.
 * Does not own: how each of these goes (breath.ts, limb-nerve.ts, gaze.ts, pilot.ts), how one beat of his fin differs from the
 *   next (nerve.ts: `beatsDiffer` and `crestsDiffer` of the ripple).
 */
export interface Whims {
  /** How far his belly swells and sinks as he breathes: 1 is as deep as a living cuttlefish may, 7 m to each side on 1,640 m where he hangs and 10 when he swims as hard as he can. */
  readonly breath: number;
  /** How often he breathes: 1 is once in some three beats of his fin where he hangs, in two when he swims as hard as he can. */
  readonly breaths: number;
  /** How far his limbs curl and stretch by themselves: 1 is as far as in the sculpture. At 0 arms, feelers and whiskers keep the pose that Huang gave them; the stream moves them all the same. */
  readonly curls: number;
  /** How far he looks about when nothing calls him. */
  readonly looks: number;
  /** How far he drifts and turns aside where he hangs. */
  readonly drifts: number;
}
export const WHIMS: Whims = { breath: 0.35, breaths: 0.5, curls: 1, looks: 1, drifts: 1 };
/** He does no more than so many times the common of anything. */
export const MOST_WHIM = 2;

/** What is told anew comes softly: within about so many beats. */
const COMES_IN = 1;
/** One of them on its way to what it is told to be; the first word counts at once. `now`: NaN before it. */
export const softly = (now: number, told: number, beats: number): number =>
  Number.isNaN(now) ? told : now + (told - now) * (1 - Math.exp(-beats / COMES_IN));
