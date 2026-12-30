/**
 * Owns: the skin of a limb. Every point has its place on the relaxed limb: how far along, and where in its round section. The
 *   limb now is a smooth line with round sections across it. Where a piece is drawn long its section is thinner, where it is
 *   drawn in thicker, so that it keeps its volume. A bend leaves the sections as they are, and with them the volume (Pappus);
 *   but the flesh of its inner side is never squeezed to nothing: the tighter the bend, the farther it is pushed out there. It
 *   gives way from the first bend on, softly: a rule that set in at a certain one would draw a collar wherever the limb is
 *   bent just so far, and Huang carved the roots of the claws like that.
 *   Where the limb grows out of the body its skin goes over into that of the body, by how far it is from the seam.
 * Does not own: which points these are (../measure/measure-limb.ts), how the limb bends and stretches (limb.ts).
 */
import type { Chain } from './chain.ts';

export interface LimbSkin {
  readonly point: Uint32Array;
  /** The piece on which it lies, and how far along it, 0 to 1; below 0 behind the beginning of the limb and above 1 beyond its end, where the first and the last piece go on straight. */
  readonly piece: Uint16Array;
  readonly along: Float32Array;
  /** Two a point: where it lies in the round section of the relaxed limb, along the first and the second axis, m. */
  readonly round: Float32Array;
  /** How far it has grown out of the body: 0 at the seam, 1 where the skin belongs to the limb alone. So much of the way that the limb takes it goes along. */
  readonly grown: Float32Array;
}

/** Where the inner skin of a bend would meet itself, so much of its length is left. */
const LEFT = 0.3;

/** Where the skin lies for the limb as it is laid now, m, told in the axes that the limb is told in: three numbers for every point of the skin. */
export function laySkin({ point, piece, along, round }: LimbSkin, limb: Chain, lengthM: number, out: Float32Array): void {
  const { points, axes, turns, span, stretch, model } = limb,
    { pieces, length } = model,
    last = pieces - 1;
  for (let i = 0; i < point.length; i++) {
    const j = piece[i]!,
      f = along[i]!,
      // a smooth line through the pieces: quadratic spline
      g = Math.min(Math.max(f, 0), 1),
      middle = 0.75 - (g - 0.5) * (g - 0.5);
    // the place on the line, the first axis of the section there, the way of the line, and how much thinner it is
    let x0 = 0,
      x1 = 0,
      x2 = 0,
      u0 = 0,
      u1 = 0,
      u2 = 0,
      t0 = 0,
      t1 = 0,
      t2 = 0,
      thin = 0;
    for (let k = 0; k < 3; k++) {
      const q = Math.min(Math.max(j + k - 1, 0), last),
        p = q * 3,
        a = q * 9,
        v = k === 1 ? middle : k ? (g * g) / 2 : ((1 - g) * (1 - g)) / 2,
        half = (v * lengthM) / 2,
        s = stretch[q]!,
        c0 = v * axes[a + 2]!,
        c1 = v * axes[a + 5]!,
        c2 = v * axes[a + 8]!,
        ahead = (j + f - q - 0.5) * length[q]! * s * lengthM;
      thin += v / Math.sqrt(s);
      x0 += half * (points[p]! + points[p + 3]!) + c0 * ahead;
      x1 += half * (points[p + 1]! + points[p + 4]!) + c1 * ahead;
      x2 += half * (points[p + 2]! + points[p + 5]!) + c2 * ahead;
      u0 += v * axes[a]!;
      u1 += v * axes[a + 3]!;
      u2 += v * axes[a + 6]!;
      t0 += c0;
      t1 += c1;
      t2 += c2;
    }
    // the section stands square on the line
    const l = 1 / Math.sqrt(t0 * t0 + t1 * t1 + t2 * t2);
    t0 *= l;
    t1 *= l;
    t2 *= l;
    const on = u0 * t0 + u1 * t1 + u2 * t2;
    let a0 = u0 - on * t0,
      a1 = u1 - on * t1,
      a2 = u2 - on * t2;
    const m = 1 / Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2);
    a0 *= m;
    a1 *= m;
    a2 *= m;
    const b0 = t1 * a2 - t2 * a1,
      b1 = t2 * a0 - t0 * a2,
      b2 = t0 * a1 - t1 * a0;
    let A = round[i * 2]! * thin,
      B = round[i * 2 + 1]! * thin;
    // how the line bends here, a meter of it as it is now
    const next = Math.min(j + 1, pieces - 1),
      here = (1 - g) / (span[j]! * stretch[j]! * lengthM),
      there = g / (span[next]! * stretch[next]! * lengthM),
      ka = turns[j * 3]! * here + turns[next * 3]! * there,
      kb = turns[j * 3 + 1]! * here + turns[next * 3 + 1]! * there,
      bent = Math.sqrt(ka * ka + kb * kb);
    if (bent > 1e-7) {
      const outward = (B * ka - A * kb) / bent,
        // how many times as long as the middle line the skin would be here
        long = 1 + bent * outward,
        least = LEFT * LEFT * bent * bent * (A * A + B * B),
        moved = (Math.sqrt(long * long + least) - long) / bent;
      A -= (moved * kb) / bent;
      B += (moved * ka) / bent;
    }
    out[i * 3] = x0 + A * a0 + B * b0;
    out[i * 3 + 1] = x1 + A * a1 + B * b1;
    out[i * 3 + 2] = x2 + A * a2 + B * b2;
  }
}
