/**
 * Owns: the relaxed form of a limb, worked back out of the moment in which Huang caught it. Flesh keeps its volume, so a thin
 *   stretch is one drawn long and a thick one is drawn in. The way along the limb is therefore told by flesh and not by
 *   meters: a point lies where so much of the volume lies behind it. Relaxed, the limb tapers evenly, down to a tip as fine as he
 *   carved it, and is nowhere flatter than the rounder one of its pair; how far every place was stretched and pressed in that
 *   moment follows of itself.
 * Does not own: the line through the sculpted limb (limb-line.ts), the skin (measure-limb.ts).
 */
import { smooth } from '../src/vec.ts';

/** A limb as he carved it: at equal steps from root to tip half its thickness, m, and how flat it is (the logarithm of how many times as wide as thick); and how long it is, m. */
export interface Carved {
  readonly longM: number;
  readonly half: readonly number[];
  readonly flat: readonly number[];
}
/**
 * An even taper: a cone that swells toward the root, where it grows out of the body. Half the thickness, against that at the
 * root, is tip + (1 - tip) ((1 - swells) y + swells y^4), with y from 1 at the root to 0 at the tip. Of a few such laws the
 * one that needs the least stretching for every pair of his limbs.
 */
export interface Taper {
  readonly tip: number;
  readonly swells: number;
}
export interface Relaxed extends Taper {
  readonly longM: number;
  /** Half the thickness at the root, m. */
  readonly rootM: number;
}
/** Where a carved limb lies on its relaxed one: x for every step of the carved one, how far the flesh is stretched there (1: as relaxed), and how flat the relaxed one is there, told as in Carved. */
export interface Lies {
  readonly x: readonly number[];
  readonly stretch: readonly number[];
  readonly flat: readonly number[];
}

/**
 * Relaxed, a limb becomes flatter or rounder evenly on its way: over as much of that as it is thick there by no more than so much,
 * told as in Carved. About as quickly the ribbons of his whiskers, which both sides have, go over into their round roots.
 */
const EVENLY = 0.2;
/** So many times half its thickness from the end a tip keeps the form that he gave it; over so many more it goes over into the limb. */
const TIP_KEEPS = 2,
  TIP_FADES = 5;
const STEPS = 400;
const SWELLS = Array.from({ length: 17 }, (_, k) => k / 20),
  /** How thick the tip is against the root hangs on how thick the root becomes: so often that is told anew. */
  ROUNDS = 12;

export const taperAt = ({ tip, swells }: Taper, x: number): number => {
  const y = 1 - Math.min(Math.max(x, 0), 1);
  return tip + (1 - tip) * y * (1 - swells + swells * y ** 3);
};

/** Share of the volume of an even taper that lies between the root and x, at every step; and the whole of it, for a limb 1 long and 1 thick at the root. */
function volumeOf(taper: Taper): { readonly share: Float64Array; readonly whole: number } {
  const share = new Float64Array(STEPS + 1);
  for (let k = 1; k <= STEPS; k++) share[k] = share[k - 1]! + (Math.PI * taperAt(taper, (k - 0.5) / STEPS) ** 2) / STEPS;
  const whole = share[STEPS]!;
  return { share: share.map((v) => v / whole), whole };
}

const carvedVolume = ({ longM, half }: Carved): readonly number[] => {
  const step = longM / (half.length - 1),
    out = [0];
  for (let k = 1; k < half.length; k++) out.push(out[k - 1]! + Math.PI * ((half[k]! + half[k - 1]!) / 2) ** 2 * step);
  return out;
};

/** Where every step of the carved limb lies on an even taper, by the flesh behind it. */
function liesOn(carved: Carved, taper: Taper): readonly number[] {
  const { share } = volumeOf(taper),
    volume = carvedVolume(carved),
    all = volume.at(-1)!;
  let k = 0;
  return volume.map((v) => {
    const part = v / all;
    while (k < STEPS && share[k + 1]! < part) k++;
    return k >= STEPS ? 1 : (k + (part - share[k]!) / (share[k + 1]! - share[k]!)) / STEPS;
  });
}

/** Mean of log(meters a unit of x), each piece of flesh counting alike, and how far it is from everywhere the same: the stretching that this form would need. */
function stretching(carved: Carved, x: readonly number[]): { readonly mean: number; readonly spread: number } {
  const step = carved.longM / (carved.half.length - 1),
    volume = carvedVolume(carved),
    all = volume.at(-1)!;
  let mean = 0,
    square = 0;
  for (let k = 1; k < x.length; k++) {
    const w = (volume[k]! - volume[k - 1]!) / all,
      long = Math.log(step / Math.max(x[k]! - x[k - 1]!, 1e-9));
    mean += w * long;
    square += w * long * long;
  }
  return { mean, spread: square - mean * mean };
}

/**
 * The one relaxed limb that needs the least stretching to become all of these: the left and the right one of a pair are the
 * same limb, caught at different lengths. Its tip is as thick as theirs in the mean: that holds so little flesh that the
 * stretching does not say it.
 */
export function relaxedOf(carved: readonly Carved[]): Relaxed {
  const mean = (of: (one: Carved) => number): number => carved.reduce((sum, one) => sum + of(one), 0) / carved.length,
    tipM = Math.exp(mean(({ half }) => Math.log(half.at(-1)!))),
    volume = mean((one) => carvedVolume(one).at(-1)!);
  let best: { readonly relaxed: Relaxed; readonly spread: number } | undefined;
  for (const swells of SWELLS) {
    let relaxed: Relaxed = { tip: 0.1, swells, longM: 0, rootM: 0 },
      spread = 0;
    for (let round = 0; round < ROUNDS; round++) {
      const each = carved.map((one) => stretching(one, liesOn(one, relaxed))),
        longM = Math.exp(each.reduce((sum, one) => sum + one.mean, 0) / each.length),
        rootM = Math.sqrt(volume / longM / volumeOf(relaxed).whole);
      spread = each.reduce((sum, one) => sum + one.spread, 0);
      relaxed = { tip: tipM / rootM, swells, longM, rootM };
    }
    if (!best || spread < best.spread) best = { relaxed, spread };
  }
  return best!.relaxed;
}

/** How far a step of a carved limb is a matter of stretching and pressing: all of it, but for the tip, which goes along as he formed it. */
function givesAt({ longM, half }: Carved, k: number): number {
  const last = half.length - 1,
    step = longM / last;
  return smooth((((last - k) * step) / half[last]! - TIP_KEEPS) / TIP_FADES);
}

/**
 * Where every one of these, which are the same limb, lies on the relaxed one. Flesh can be pressed flat, by what it lies on and by
 * its own bend, and nothing makes it rounder than it is: so the relaxed limb is nowhere flatter than the roundest of them is at
 * the same place along it, and it changes evenly from place to place: the flattest form that does both is taken. What all of them
 * have, as his whiskers are ribbons on both sides, is their own form and stays. `relaxed` of each: with its own tip; `shared`: with
 * the one that they have in the mean, by which the way along is told for all of them alike.
 */
export function lieTogether(all: readonly { readonly carved: Carved; readonly relaxed: Relaxed }[], shared: Relaxed): readonly Lies[] {
  const lie = all.map(({ carved, relaxed }) => {
    const { x, stretch } = liesAt(carved, relaxed);
    return { x, stretch, carved, along: thicknessesTo(x, shared) };
  });
  return lie.map(({ x, stretch, carved, along }) => ({
    x,
    stretch,
    flat: carved.flat.map((own, k) => {
      const most = lie.map((one) =>
        one.carved.flat.reduce(
          (least, flat, j) => Math.min(least, flat + EVENLY * Math.abs(one.along[j]! - along[k]!)),
          readAt(one.x, one.carved.flat, x[k]!),
        ),
      );
      return own + givesAt(carved, k) * (Math.min(...most) - own);
    }),
  }));
}
/** How far along a relaxed limb these places lie, told by how thick it is on the way there: in whole thicknesses. */
function thicknessesTo(x: readonly number[], relaxed: Relaxed): readonly number[] {
  const out = [0];
  for (let k = 1; k < x.length; k++)
    out.push(out[k - 1]! + ((x[k]! - x[k - 1]!) * relaxed.longM) / (2 * relaxed.rootM * taperAt(relaxed, (x[k]! + x[k - 1]!) / 2)));
  return out;
}
/** A list told at the places `at`, which go up from 0 to 1, read at one between them. */
function readAt(at: readonly number[], list: readonly number[], x: number): number {
  let k = 1;
  while (k < at.length - 1 && at[k]! < x) k++;
  return list[k - 1]! + ((x - at[k - 1]!) / (at[k]! - at[k - 1]! || 1)) * (list[k]! - list[k - 1]!);
}

/**
 * Where the carved limb lies on its relaxed one: by the flesh behind every step. Only the tip is no matter of stretching: over
 * its last bit it goes along as he formed it, as much smaller or larger as the relaxed limb is thinner or thicker there.
 */
function liesAt(carved: Carved, relaxed: Relaxed): Pick<Lies, 'x' | 'stretch'> {
  const byFlesh = liesOn(carved, relaxed),
    last = byFlesh.length - 1,
    step = carved.longM / last,
    thick = carved.half[last]!,
    size = (relaxed.rootM * relaxed.tip) / thick,
    x = [0];
  for (let k = 1; k <= last; k++) {
    const stretched = givesAt(carved, k - 0.5);
    x.push(x[k - 1]! + stretched * (byFlesh[k]! - byFlesh[k - 1]!) + ((1 - stretched) * size * step) / relaxed.longM);
  }
  const whole = x[last]!;
  for (let k = 0; k <= last; k++) x[k]! /= whole;
  return {
    x,
    stretch: x.map((_, k) => {
      const a = Math.max(k - 1, 0),
        b = Math.min(k + 1, x.length - 1);
      return (step * (b - a)) / Math.max(x[b]! - x[a]!, 1e-9) / relaxed.longM;
    }),
  };
}
