/**
 * Owns: how much farther than he carved them his short limbs hold themselves bent at ease, so that the fin swings past them.
 *   Huang caught him in one moment of a wave; the next one strikes what lies low over the fin there. So he is flown while his
 *   limbs do nothing else, and what the fin comes too near to is bent away from it, evenly from root to tip, as far as leaves
 *   room for its own gestures. And for every one it is told how much room there is then: farther toward the fin no gesture goes.
 * Does not own: those gestures (../src/limb-nerve.ts), how skins push each other when they meet all the same (../src/touch.ts).
 */
import { grownAt } from '../src/chain.ts';
import type { FromFin } from '../src/creature.ts';
import type { Limb } from '../src/limb.ts';
import { NEAR } from '../src/press.ts';
import { Swimmer } from '../src/swimmer.ts';
import type { Near } from '../src/touch.ts';
import { cross, dot, type Vec } from '../src/vec.ts';
import { STILL } from '../src/water.ts';
import { WHIMS } from '../src/whims.ts';
import type { Made } from './moment.ts';

/** He flies so many beats, and the last ones count; steps a beat. Flown again so often, for a limb that is bent otherwise is met elsewhere. */
const BEATS = 9,
  COUNT = 5,
  STEPS = 24,
  ROUNDS = 5;
/** Room that is missing by less than this is none, lengths (0.8 m). */
const ENOUGH = 0.0005;
/** No limb is bent away by more than this, as the share by which it shortens the flesh on one side. */
const MOST = 0.3;

/** Which way a place of a limb goes when it bends about its first or its second axis by a share of 1 all along, lengths. */
function goes({ model, points, axes, span }: Limb, { piece, share }: Near): readonly [Vec, Vec] {
  const at = (j: number, c: number): number => points[j * 3 + c]!,
    place = [0, 1, 2].map((c) => at(piece, c) + share * (at(piece + 1, c) - at(piece, c)));
  return [0, 1].map((m) => {
    const way = [0, 0, 0];
    for (let j = 0; j <= piece; j++) {
      const by = (grownAt(model, j) * span[j]!) / model.wide[j]!,
        turn = [0, 1, 2].map((k) => by * axes[j * 9 + k * 3 + m]!) as unknown as Vec;
      cross(turn, [0, 1, 2].map((c) => place[c]! - at(j, c)) as unknown as Vec).forEach((x, c) => (way[c]! += x));
    }
    return way as unknown as Vec;
  }) as unknown as readonly [Vec, Vec];
}

/** For every limb, in the order of the creature: how it keeps out of the way of the fin. */
export function measureClear(made: Made): readonly FromFin[] {
  const found = made.limbs.map((): FromFin => ({ clears: [0, 0], leaves: [0, 0] }));
  for (let round = 0; round < ROUNDS; round++) {
    const him = new Swimmer({ ...made, limbs: made.limbs.map((limb, k) => ({ ...limb, ...found[k]! })) }),
      /** Per limb: how far it may bend toward the fin before any place of it meets that, and which way it bends away from there. */
      tightest = new Map<number, { readonly room: number; readonly reach: number; readonly away: Bent }>();
    for (let step = 0; step < BEATS * STEPS; step++) {
      him.step(1 / STEPS, { drives: [1, 1], gas: 0, trim: [0, 0], whims: { ...WHIMS, breath: 0, curls: 0 } }, STILL);
      if (step < (BEATS - COUNT) * STEPS) continue;
      for (const near of him.touch.besideFins) {
        const { swims } = made.limbs[near.limb]!;
        if (swims !== 'hooks' && swims !== 'trails') continue;
        const ways = goes(him.limbs[near.limb]!, near).map((way) => dot(way, near.out)) as [number, number],
          reach = Math.hypot(...ways),
          room = (near.gap - NEAR) / reach;
        if (room < (tightest.get(near.limb)?.room ?? Infinity))
          tightest.set(near.limb, { room, reach, away: [ways[0] / reach, ways[1] / reach] });
      }
    }
    let all = true;
    for (const [k, { room, reach, away }] of tightest) {
      const { curls } = him.limbNerves[k]!,
        missing = curls - room,
        by = (share: number): Bent => [share * away[0], share * away[1]],
        { clears } = found[k]!;
      if (missing * reach < ENOUGH) {
        found[k] = { clears, leaves: by(-room) };
        continue;
      }
      all = false;
      const [x, y] = by(missing),
        more: Bent = [clears[0] + x, clears[1] + y];
      if (!(Math.hypot(...more) < MOST)) throw new Error(`clear: ${made.limbs[k]!.model.name} cannot get out of the way of the fin`);
      found[k] = { clears: more, leaves: by(-curls) };
    }
    if (all) return found;
  }
  throw new Error(`clear: after ${ROUNDS} flights some limb still has no room beside the fin`);
}
type Bent = FromFin['clears'];
