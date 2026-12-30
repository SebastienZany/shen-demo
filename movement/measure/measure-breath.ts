/**
 * Owns: which skin of the trunk goes along when he breathes, and which way. A cuttlefish has a stiff back (its cuttlebone)
 *   and a soft belly: the belly between neck and tail swells and sinks, the flanks a little, back, head and tail not at all.
 *   Claws and whatever else stands on the belly ride on it as one piece. Fins hold still.
 * Does not own: when and how deep he breathes (../src/breath.ts).
 */
import { BODY_M } from './measure.ts';
import type { FinSurface } from './fit.ts';
import type { BreathSkin } from '../src/creature.ts';
import type { LimbModel } from '../src/chain.ts';
import type { LimbSkin } from '../src/limb-skin.ts';
import type { Sculpture } from './sculpture.ts';
import { valueAt, type Field } from '../src/field.ts';

/** The mantle along him, m: from the tail, where it begins and is fully soft, to the neck, where it stops being soft and ends. */
const ALONG = [-820, -600, -260, -60] as const;
/** How far up the flank the belly is soft: the height of the direction out, -1 straight down; from here none, from there all. */
const NONE = 0.15,
  ALL = -0.65;
/** Beside the root of the fin the skin holds still, m on the net of the fin: from here on, and free from there on. */
const HELD_R = -30,
  FREE_R = -110;
/** What stands on him, by the names of its joints, and which limbs grow there; from which share on a place belongs to such a piece, up to which it is its foot, and from which on a limb has grown out of it. */
const STANDS_ON = /^(stalk|crest|horn)/,
  GROW_THERE = /^claw/,
  BELONGS = 0.2,
  FOOT = 0.8,
  GROWN = 0.95;

const step01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function measureBreath(
  { position, weld, triangles, shareOf }: Sculpture,
  fin: FinSurface,
  limbs: readonly { readonly model: LimbModel; readonly skin: LimbSkin }[],
  solid: Field,
): BreathSkin {
  const count = position.length / 3,
    free = new Float32Array(count).fill(1),
    out = new Float64Array(3);
  fin.skin.point.forEach((p, k) => {
    const at = weld[p]!;
    free[at] = Math.min(free[at]!, step01((HELD_R - fin.skin.r[k]!) / (HELD_R - FREE_R)));
  });
  for (const { model, skin } of limbs)
    if (!GROW_THERE.test(model.name))
      skin.point.forEach((p) => {
        free[weld[p]!] = 0;
      });
  /** The way of the smooth trunk under a place: along the slope of its field of distances, seen through a window of some meters. */
  const wayAt = (x: number, y: number, z: number): [number, number, number] => {
    const slope = [0, 0, 0],
      reach = 45;
    for (const [a, b, c] of WINDOW) {
      valueAt(solid, (x + a * reach) / BODY_M, (y + b * reach) / BODY_M, (z + c * reach) / BODY_M, out);
      for (let k = 0; k < 3; k++) slope[k]! += out[k]!;
    }
    const size = Math.hypot(...slope) || 1,
      down = slope[1]! / size;
    const soft =
      step01((z - ALONG[0]) / (ALONG[1] - ALONG[0])) *
      step01((ALONG[3] - z) / (ALONG[3] - ALONG[2])) *
      step01((NONE - down) / (NONE - ALL));
    return [(soft * slope[0]!) / size, (soft * slope[1]!) / size, (soft * slope[2]!) / size];
  };
  const way = new Float32Array(count * 3),
    stiff = new Uint8Array(count);
  for (let p = 0; p < count; p++)
    if (weld[p] === p && free[p]! > 0)
      wayAt(position[p * 3]!, position[p * 3 + 1]!, position[p * 3 + 2]!).forEach((v, c) => {
        way[p * 3 + c] = v * free[p]!;
      });
  // what stands on the belly rides on it: how much of every place belongs to such a piece. Over the root of a limb that goes over evenly from what it grows out of
  const share = shareOf(STANDS_ON),
    roots = new Set<number>();
  for (const { model, skin } of limbs)
    if (GROW_THERE.test(model.name))
      skin.point.forEach((p, k) => {
        share[weld[p]!] = skin.grown[k]!;
        if (skin.grown[k]! < GROWN) roots.add(weld[p]!);
      });
  spread(share, 1, position, triangles, (p) => !roots.has(p));
  // every island of it is one piece, however many claws share a stalk: all of it takes the way that its foot has in the mean, and where the skin runs into it, more and more
  for (const island of islands(triangles, (p) => share[p]! > BELONGS)) {
    const foot = island.filter((p) => share[p]! < FOOT);
    if (!foot.length) continue;
    const mean = [0, 1, 2].map((c) => foot.reduce((sum, p) => sum + way[p * 3 + c]!, 0) / foot.length);
    for (const p of island) {
      if (!free[p]) continue;
      for (let c = 0; c < 3; c++) way[p * 3 + c]! += share[p]! * (mean[c]! - way[p * 3 + c]!);
      if (share[p]! > FOOT) stiff[p] = 1;
    }
  }
  spread(way, 3, position, triangles, (p) => stiff[p]! > 0 || free[p]! === 0);
  const point: number[] = [];
  for (let p = 0; p < count; p++) {
    const w = weld[p]! * 3;
    if (Math.hypot(way[w]!, way[w + 1]!, way[w + 2]!) > 1e-3) point.push(p);
  }
  return { point: Uint32Array.from(point), way: Float32Array.from(point.flatMap((p) => [0, 1, 2].map((c) => way[weld[p]! * 3 + c]!))) };
}

/** The points that `belongs` names, in groups of those that hang together on the skin. */
function islands(triangles: ArrayLike<number>, belongs: (p: number) => boolean): readonly (readonly number[])[] {
  const near = new Map<number, number[]>(),
    seen = new Set<number>();
  for (let t = 0; t < triangles.length; t++) {
    const [p, q] = [triangles[t]!, triangles[t % 3 === 2 ? t - 2 : t + 1]!];
    if (!belongs(p) || !belongs(q)) continue;
    for (const [a, b] of [
      [p, q],
      [q, p],
    ] as const) {
      const list = near.get(a);
      if (list) list.push(b);
      else near.set(a, [b]);
    }
  }
  return [...near.keys()].flatMap((from) => {
    if (seen.has(from)) return [];
    seen.add(from);
    const island = [from];
    for (const p of island)
      for (const q of near.get(p)!) {
        if (seen.has(q)) continue;
        seen.add(q);
        island.push(q);
      }
    return [island];
  });
}

/** So often every free point takes over half of what its neighbors on the skin have, near ones counting more: a step spreads over some fifteen points. */
const SPREADS = 150;

/** `wide`: numbers a point; `position`, `triangles`: the skin, by welded points; `held`: points that keep what they have. */
function spread(
  values: Float32Array,
  wide: number,
  position: ArrayLike<number>,
  triangles: ArrayLike<number>,
  held: (p: number) => boolean,
): void {
  // where the same step lies on every meter, short edges bear little of it: a neighbor counts by the square of how near it is
  const beside = new Map<number, Map<number, number>>();
  const add = (p: number, q: number, counts: number): void => {
    if (held(p)) return;
    const near = beside.get(p);
    if (near) near.set(q, counts);
    else beside.set(p, new Map([[q, counts]]));
  };
  for (let t = 0; t < triangles.length; t++) {
    const p = triangles[t]!,
      q = triangles[t % 3 === 2 ? t - 2 : t + 1]!,
      counts =
        1 /
        Math.max(
          1e-6,
          (position[p * 3]! - position[q * 3]!) ** 2 +
            (position[p * 3 + 1]! - position[q * 3 + 1]!) ** 2 +
            (position[p * 3 + 2]! - position[q * 3 + 2]!) ** 2,
        );
    add(p, q, counts);
    add(q, p, counts);
  }
  const all = new Map([...beside].map(([p, near]) => [p, [...near.values()].reduce((a, b) => a + b, 0)]));
  for (let round = 0; round < SPREADS; round++) {
    const before = values.slice();
    for (const [p, near] of beside)
      for (let c = 0; c < wide; c++) {
        let sum = 0;
        for (const [q, counts] of near) sum += counts * before[q * wide + c]!;
        values[p * wide + c] = (before[p * wide + c]! + sum / all.get(p)!) / 2;
      }
  }
}

/** Places of a window: its middle, its six ends and its eight corners. */
const WINDOW: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0.6, 0.6, 0.6],
  [-0.6, 0.6, 0.6],
  [0.6, -0.6, 0.6],
  [0.6, 0.6, -0.6],
  [-0.6, -0.6, 0.6],
  [-0.6, 0.6, -0.6],
  [0.6, -0.6, -0.6],
  [-0.6, -0.6, -0.6],
];
