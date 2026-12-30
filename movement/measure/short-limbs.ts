/**
 * Owns: which skin belongs to his short limbs: the six claws on either side of his belly and the eleven tendrils that grow out of
 *   mounds and curls all over him, at his cheeks, on his flanks, out of two curls behind them, beside his whiskers, and one on his
 *   back. Each is told by the place of its tip and by how far down from there, along the skin, it stands free: to where it widens
 *   into what it grows from. So every one begins with a whole ring of skin, whatever the old rig took it for: it held some for
 *   stiff horns, two for one, and did not know others.
 * Does not own: what a limb is made of (measure-limb.ts), how it moves (../src/limb-nerve.ts: `back`, `trails`).
 */
import type { Swims } from '../src/limb-nerve.ts';
import type { Vec } from '../src/vec.ts';
import { INFLUENCES, letterOf, sculptureOf, type Flank, type Parts } from './sculpture.ts';

interface Free {
  /** Where it ends in his own file, m, and how far it stands free from there along the skin, m. */
  readonly tip: Vec;
  readonly freeM: number;
}
type Pair = Partial<Record<Flank, Free>>;
/** From ahead to behind. The fourth claw and the sixth, above it, stand on one stalk with the third. */
const CLAWS: Readonly<Record<string, Pair>> = {
  claw1: { left: { tip: [214, -168, -223], freeM: 165 }, right: { tip: [-179, -149, -259], freeM: 150 } },
  claw2: { left: { tip: [168, -140, -423], freeM: 142 }, right: { tip: [-153, -145, -425], freeM: 142 } },
  claw3: { left: { tip: [162, -195, -610], freeM: 140 }, right: { tip: [-165, -245, -624], freeM: 155 } },
  claw4: { left: { tip: [151, -131, -670], freeM: 78 }, right: { tip: [-152, -165, -690], freeM: 96 } },
  claw5: { left: { tip: [86, -57, -801], freeM: 155 }, right: { tip: [-90, -85, -858], freeM: 185 } },
  claw6: { left: { tip: [129, -64, -665], freeM: 56 }, right: { tip: [-124, -105, -685], freeM: 60 } },
};
const TENDRILS: Readonly<Record<string, Pair>> = {
  tendril1: { left: { tip: [189, 131, -4], freeM: 100 }, right: { tip: [-172, 156, -10], freeM: 100 } },
  tendril2: { left: { tip: [278, 196, -426], freeM: 145 }, right: { tip: [-296, 178, -450], freeM: 190 } },
  tendril3: { left: { tip: [252, 210, -594], freeM: 62 }, right: { tip: [-223, 154, -590], freeM: 62 } },
  tendril4: { left: { tip: [242, 167, -735], freeM: 80 }, right: { tip: [-208, 137, -728], freeM: 82 } },
  tendril5: { left: { tip: [209, 288, -794], freeM: 122 }, right: { tip: [-175, 277, -784], freeM: 118 } },
  tendril6: { middle: { tip: [9, 334, -513], freeM: 105 } },
};

export interface ShortLimb {
  readonly limb: string;
  readonly side: Flank;
  readonly swims: Swims;
  readonly free: Free;
}
const listed = (limbs: Readonly<Record<string, Pair>>, swims: Swims): ShortLimb[] =>
  Object.entries(limbs).flatMap(([limb, pair]) =>
    (Object.entries(pair) as [Flank, Free][]).map(([side, free]) => ({ limb, side, swims, free })),
  );
/** All of them, by name and flank. */
export const shortLimbs: readonly ShortLimb[] = [...listed(CLAWS, 'hooks'), ...listed(TENDRILS, 'trails')];

/** What the old rig has under the name of a short limb is from now on what that stands on. */
const STALK = 'stalk of ';

/**
 * The sculpture with a joint of its own for every short limb, on which its skin hangs alone. `goes`: where a place of his own
 * file lies in these parts. Where two stand on one stalk the skin between them belongs to the one whose free part it lies deeper in.
 */
export function withShortLimbs(parts: Parts, goes: (place: Vec) => Vec): Parts {
  const { position, weld, triangles } = sculptureOf(parts),
    joints = parts.joints.slice(),
    weights = parts.weights.slice(),
    near = neighborsOf(triangles, weld.length),
    deepest = new Float64Array(weld.length),
    owner = new Int32Array(weld.length).fill(-1);
  shortLimbs.forEach(({ free: { tip, freeM } }, k) => {
    for (const [p, far] of within(position, near, nearestTo(position, goes(tip)), freeM))
      if (freeM - far >= deepest[p]!) [owner[p], deepest[p]] = [k, freeM - far];
  });
  weld.forEach((first, p) => {
    if (owner[first]! < 0) return;
    joints[p * INFLUENCES] = parts.names.length + owner[first]!;
    weights.fill(0, p * INFLUENCES, (p + 1) * INFLUENCES);
    weights[p * INFLUENCES] = 1;
  });
  const isShort = (name: string): boolean => shortLimbs.some(({ limb }) => name.startsWith(`${limb}_`));
  return {
    ...parts,
    joints,
    weights,
    names: [
      ...parts.names.map((name) => (isShort(name) ? `${STALK}${name}` : name)),
      ...shortLimbs.map(({ limb, side }) => `${limb}_01_${letterOf(side)}`),
    ],
  };
}

const apart = (of: ArrayLike<number>, p: number, q: number): number =>
  Math.hypot(of[p * 3]! - of[q * 3]!, of[p * 3 + 1]! - of[q * 3 + 1]!, of[p * 3 + 2]! - of[q * 3 + 2]!);

function neighborsOf(triangles: ArrayLike<number>, count: number): readonly ReadonlySet<number>[] {
  const near = Array.from({ length: count }, () => new Set<number>());
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      near[triangles[t + e]!]!.add(triangles[t + ((e + 1) % 3)]!);
      near[triangles[t + ((e + 1) % 3)]!]!.add(triangles[t + e]!);
    }
  return near;
}

function nearestTo(position: ArrayLike<number>, [x, y, z]: Vec): number {
  let best = 0,
    least = Infinity;
  for (let p = 0; p < position.length / 3; p++) {
    const far = Math.hypot(position[p * 3]! - x, position[p * 3 + 1]! - y, position[p * 3 + 2]! - z);
    if (far < least) [best, least] = [p, far];
  }
  return best;
}

/** All points no farther than so from this one, along the edges of the skin. */
function within(
  position: ArrayLike<number>,
  near: readonly ReadonlySet<number>[],
  from: number,
  farM: number,
): ReadonlyMap<number, number> {
  const far = new Map([[from, 0]]);
  let front: Iterable<number> = [from];
  for (let grew = true; grew; ) {
    const next = new Set<number>();
    for (const p of front)
      for (const q of near[p]!) {
        const to = far.get(p)! + apart(position, p, q);
        if (to > farM || to >= (far.get(q) ?? Infinity)) continue;
        far.set(q, to);
        next.add(q);
      }
    front = next;
    grew = next.size > 0;
  }
  return far;
}
