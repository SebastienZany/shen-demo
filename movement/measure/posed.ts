/**
 * Owns: the whole skin with its fin, limbs, neck and eyes bent in any way, and what passes through what in that pose.
 * Does not own: how the fin bends (../src/fin.ts), how the trunk moves.
 */
import { crossings } from './crossings.ts';
import type { FinSurface } from './fit.ts';
import { FinSkin, planesOf } from '../src/fin-skin.ts';
import type { Chain } from '../src/chain.ts';
import { laySkin, type LimbSkin } from '../src/limb-skin.ts';
import { turnEyes, type EyeModel } from '../src/eyes.ts';
import { BODY_M } from './measure.ts';
import type { BreathSkin } from '../src/creature.ts';
import { bendSkin, type NeckModel } from '../src/neck.ts';
import type { Sculpture } from './sculpture.ts';

/** Two places nearer than this on the resting skin are neighbors: if they touch, that is a fold, not a passing through. */
export const NEIGHBORS_M = 25;
/** The blade of the fin begins so far out from its root, m on its net. */
const BLADE_R = 5;

export interface Crossing {
  readonly a: number;
  readonly b: number;
  readonly fold: boolean;
}

export class Posed {
  readonly position: Float32Array;
  /** Per point its place on the fin that carries it, -1000 on a limb, or no number. */
  readonly s: Float32Array;
  readonly r: Float32Array;
  readonly isMoved: Uint8Array;
  /** The parts by name, and per point which of them carries it. */
  private readonly names: readonly string[];
  private readonly part: Uint8Array;
  private readonly body: Sculpture;
  private readonly sheet: FinSkin;
  private atRest: Set<number> | undefined;
  private readonly neck: NeckModel | undefined;
  private readonly eyes: readonly EyeModel[];
  private readonly breath: BreathSkin | undefined;
  private readonly limbs: readonly {
    readonly limb: Chain;
    readonly skin: LimbSkin;
    /** Where the skin lies relaxed, and where now. */
    readonly rest: Float32Array;
    readonly now: Float32Array;
  }[];

  /** `limbs`: as they are laid at the moment of `lay`; here they have to be laid relaxed. */
  constructor(
    body: Sculpture,
    { planeAt, moves }: FinSurface,
    limbs: readonly { readonly limb: Chain; readonly skin: LimbSkin }[] = [],
    neck?: NeckModel,
    eyes: readonly EyeModel[] = [],
    breath?: BreathSkin,
  ) {
    this.body = body;
    this.neck = neck;
    this.eyes = eyes;
    this.breath = breath;
    this.position = body.position.slice();
    this.s = new Float32Array(body.position.length / 3).fill(NaN);
    this.r = this.s.slice();
    const blade = moves.skin;
    this.sheet = new FinSkin(moves, planesOf(moves.grid, planeAt));
    blade.point.forEach((p, k) => {
      this.s[p] = blade.s[k]!;
      this.r[p] = blade.r[k]!;
    });
    this.limbs = limbs.map(({ limb, skin }) => {
      const rest = new Float32Array(skin.point.length * 3);
      laySkin(skin, limb, BODY_M, rest);
      return { limb, skin, rest, now: new Float32Array(rest.length) };
    });
    this.names = ['trunk', 'fin', ...limbs.map(({ limb }) => limb.model.name)];
    this.part = new Uint8Array(body.position.length / 3);
    blade.point.forEach((p, i) => {
      if (blade.r[i]! > BLADE_R) this.part[p] = 1;
    });
    limbs.forEach(({ skin }, k) => {
      for (const p of skin.point) this.part[p] = 2 + k;
    });
    for (const { skin } of limbs)
      skin.point.forEach((p) => {
        if (Number.isNaN(this.s[p]!)) this.s[p] = -1000;
      });
    const onHead = new Uint8Array(body.position.length / 3);
    for (const p of neck?.point ?? []) onHead[p] = 1;
    this.isMoved = new Uint8Array(body.index.length / 3).map(
      (_, t) => +[0, 1, 2].some((e) => !Number.isNaN(this.s[body.index[t * 3 + e]!]!) || onHead[body.index[t * 3 + e]!]),
    );
  }

  /** `bent`: how the fin stands, per ray its turn, curl and reach (../src/fin-skin.ts); `neck`: how the head is turned, a rotation vector; `eyes`: how they stand (../src/gaze.ts); `out`: how far the belly stands out, lengths. */
  lay(bent: readonly (readonly [number, number, number])[], neck?: ArrayLike<number>, eyes?: ArrayLike<number>, out = 0): Float32Array {
    const { breath, position } = this;
    position.set(this.body.position);
    if (breath && out)
      breath.point.forEach((p, k) => {
        for (let c = 0; c < 3; c++) position[p * 3 + c]! += out * BODY_M * breath.way[k * 3 + c]!;
      });
    this.sheet.lay(bent, position);
    for (const { limb, skin, rest, now } of this.limbs) {
      laySkin(skin, limb, BODY_M, now);
      for (let i = 0; i < skin.point.length; i++)
        for (let c = 0; c < 3; c++) position[skin.point[i]! * 3 + c]! += skin.grown[i]! * (now[i * 3 + c]! - rest[i * 3 + c]!);
    }
    if (eyes) turnEyes(this.eyes, eyes, BODY_M, this.position);
    if (this.neck && neck) bendSkin(this.neck, neck, BODY_M, this.position);
    return this.position;
  }

  /** What passes through what in the pose just laid and does not at rest. */
  crossed(): Crossing[] {
    const { index, triangles, position: rest } = this.body,
      count = index.length / 3;
    this.atRest ??= new Set(crossings(rest, triangles, this.isMoved));
    const middle = (t: number, c: number): number =>
      (rest[index[t * 3]! * 3 + c]! + rest[index[t * 3 + 1]! * 3 + c]! + rest[index[t * 3 + 2]! * 3 + c]!) / 3;
    return crossings(this.position, triangles, this.isMoved)
      .filter((pair) => !this.atRest!.has(pair))
      .map((pair) => {
        const a = Math.floor(pair / count),
          b = pair % count;
        return {
          a,
          b,
          fold: Math.hypot(middle(a, 0) - middle(b, 0), middle(a, 1) - middle(b, 1), middle(a, 2) - middle(b, 2)) < NEIGHBORS_M,
        };
      });
  }

  /** Which part triangle t belongs to. */
  partOf(t: number): string {
    return this.names[this.part[this.body.index[t * 3]!]!]!;
  }

  /** Longest and shortest that a unit length of skin has become in triangle t. */
  stretch(t: number): [number, number] {
    const { index, position: rest } = this.body,
      a = index[t * 3]! * 3,
      b = index[t * 3 + 1]! * 3,
      c = index[t * 3 + 2]! * 3,
      now = this.position;
    const inner = (x: Float32Array, p: number, q: number): number =>
      (x[p]! - x[a]!) * (x[q]! - x[a]!) +
      (x[p + 1]! - x[a + 1]!) * (x[q + 1]! - x[a + 1]!) +
      (x[p + 2]! - x[a + 2]!) * (x[q + 2]! - x[a + 2]!);
    const e = inner(rest, b, b),
      f = inner(rest, b, c),
      g = inner(rest, c, c),
      E = inner(now, b, b),
      F = inner(now, b, c),
      G = inner(now, c, c),
      det = e * g - f * f;
    if (!(det > 1e-6)) return [1, 1];
    const half = (E * g - 2 * F * f + G * e) / det / 2,
      area = (E * G - F * F) / det,
      root = Math.sqrt(Math.max(0, half * half - area));
    return [Math.sqrt(half + root), Math.sqrt(Math.max(0, half - root))];
  }
}
