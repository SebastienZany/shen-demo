/**
 * Owns: laying the whole skin over the bent fin, limbs, neck and eyes, in meters, in the axes of the trunk.
 * Does not own: how they bend (fin.ts, limb.ts), what passes through what (../measure/posed.ts), where he is in the world.
 */
import type { Creature } from './creature.ts';
import { turnEyes } from './eyes.ts';
import { bentAt } from './fin-form.ts';
import { FinSkin } from './fin-skin.ts';
import { Chain } from './chain.ts';
import { laySkin } from './limb-skin.ts';
import { bendSkin } from './neck.ts';

/** What of a creature its skin hangs on. */
type Worn = Pick<Creature, 'lengthM' | 'position' | 'fin' | 'limbs' | 'breath' | 'eyes' | 'neck'>;

export class Coat {
  /** Three numbers a point; written anew by every `lay`. */
  readonly position: Float32Array;
  private readonly creature: Worn;
  private readonly fin: FinSkin;
  /** Every limb, where its skin lies relaxed, and where now. */
  private readonly limbs: readonly { readonly limb: Chain; readonly rest: Float32Array; readonly now: Float32Array }[];

  constructor(creature: Worn) {
    this.creature = creature;
    this.position = creature.position.slice();
    this.fin = new FinSkin(creature.fin.coat, creature.fin.coat.planes);
    this.limbs = creature.limbs.map(({ model, skin }) => {
      const limb = new Chain(model),
        rest = new Float32Array(skin.point.length * 3);
      laySkin(skin, limb, creature.lengthM, rest);
      return { limb, rest, now: new Float32Array(rest.length) };
    });
  }

  /** `fin`, `limbs`: their splines, the limbs in the order of the creature (the fin's turn and curl, then how far it reaches out); `neck`: how the head is turned; `eyes`: how they are turned and how wide open (gaze.ts); `breath`: how far the belly stands out, lengths. */
  lay(fin: ArrayLike<number>, limbs: readonly Float64Array[], neck: ArrayLike<number>, eyes: ArrayLike<number>, breath = 0): Float32Array {
    const { creature, position } = this;
    position.set(creature.position);
    const { point, way } = creature.breath,
      out = breath * creature.lengthM;
    if (out) for (let k = 0; k < point.length; k++) for (let c = 0; c < 3; c++) position[point[k]! * 3 + c]! += out * way[k * 3 + c]!;
    const { grid, rays } = creature.fin.coat;
    this.fin.lay(
      grid.lean.map((_, i) => bentAt(rays, fin, i)),
      position,
    );
    this.limbs.forEach(({ limb, rest, now }, k) => {
      const { skin } = creature.limbs[k]!;
      limb.lay(limbs[k]!);
      laySkin(skin, limb, creature.lengthM, now);
      const { point: points, grown } = skin;
      for (let i = 0, k = 0; i < points.length; i++, k += 3) {
        const at = points[i]! * 3,
          much = grown[i]!;
        position[at]! += much * (now[k]! - rest[k]!);
        position[at + 1]! += much * (now[k + 1]! - rest[k + 1]!);
        position[at + 2]! += much * (now[k + 2]! - rest[k + 2]!);
      }
    });
    turnEyes(creature.eyes, eyes, creature.lengthM, position);
    bendSkin(creature.neck, neck, creature.lengthM, position);
    return position;
  }
}
