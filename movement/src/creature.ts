/**
 * Owns: the creature as a file: everything that was measured on the relaxed Shen, ready to swim and to be drawn, so that a
 *   game or a page has to measure nothing. Lists of numbers go into one binary part, all else into a JSON head.
 * Does not own: the measuring (../measure/), the swimming (swimmer.ts), the laying of the skin (coat.ts).
 */
import type { Field } from './field.ts';
import type { FinModel, Places } from './fin-form.ts';
import type { EyeModel } from './eyes.ts';
import type { NeckModel } from './neck.ts';
import type { LimbModel } from './chain.ts';
import type { Swims } from './limb-nerve.ts';
import type { LimbSkin } from './limb-skin.ts';
import type { Sheet } from './surface.ts';
import type { TrunkModel } from './trunk.ts';

export type Side = 'left' | 'right';

/** The surface of his fin as far as it is needed to lay its skin: one hem from the neck along his left flank, round the tail and along the right one back to the neck. `rays`: what says how it bends at every ray of the net. */
export interface FinCoat extends Sheet {
  /** Where it begins on his left side, where it lies straight behind him, and where it ends on his right side, m along the root. */
  readonly beginM: number;
  readonly tailM: number;
  readonly endM: number;
  readonly rays: Places;
  /** Per ray of the net the plane in which it stands: its place, out, up, nine numbers, m. */
  readonly planes: Float64Array;
}

/** Points of the skin and the way each goes for a breath of 1 m, m. */
export interface BreathSkin {
  readonly point: Uint32Array;
  readonly way: Float32Array;
}

/** How he answers to his fin, measured by flying him once: what his pilot has to know (../measure/measure-answers.ts). */
export interface Answers {
  /** Pace with both sides of the fin at full drive, lengths a scaled second. */
  readonly fullPace: number;
  /** How fast he turns when one side beats ahead at full drive and the other one back, rad a scaled second, and how long he takes to get there from rest (to 63 percent), scaled s. */
  readonly fullTurn: number;
  readonly turnTakes: number;
  /** How long he would swing once around when he leans or nods and is let go, over 2 pi, scaled s: from his weight, the water he takes along and the gas that rights him. */
  readonly leanSwings: number;
  readonly noseSwings: number;
  /** How heavy he is with the water he takes along when he rises, against his weight alone; and how hard the water holds him then: so many of his weights at one length a scaled s, and more with the square of it. */
  readonly heavierRising: number;
  readonly heldRising: number;
}

/** The moment in which he was sculpted, told by the numbers of his movement (../measure/moment.ts). */
export interface Moment {
  /** The splines of the fin, and of the limbs in the order of the creature. */
  readonly fin: Float64Array;
  readonly limbs: readonly Float64Array[];
  /** From where the skin lies with these numbers to where he carved it, m: what no movement tells. Three numbers a point. */
  readonly left: Float32Array;
}

export interface Creature {
  /** Length of the body that the measures count in, m. */
  readonly lengthM: number;
  /** The relaxed skin, meters, and its triangles; `weld`: for every point the first one at the same place. */
  readonly position: Float32Array;
  readonly index: Uint32Array;
  readonly weld: Uint32Array;
  /** Where every point lies on the pictures that belong to the sculpture, like its normal map: from the left and from the top, 0 to 1. */
  readonly uv: Float32Array;
  readonly fin: { readonly coat: FinCoat; readonly model: FinModel };
  readonly trunk: TrunkModel;
  /** How far every place is from the closed skin of the trunk: what limbs keep off. */
  readonly solid: Field;
  /** The balls that fill the closed trunk, four numbers each: middle and radius, lengths. */
  readonly hull: Float64Array;
  /** Where the head turns, and how the skin gives way for it. */
  readonly neck: NeckModel;
  /** The left and the right eye. */
  readonly eyes: readonly EyeModel[];
  /** The skin that goes along when he breathes. */
  readonly breath: BreathSkin;
  /** How he answers to his fin: what his pilot has to know. */
  readonly answers: Answers;
  readonly limbs: readonly LimbOf[];
  readonly moment: Moment;
}

/**
 * One of his limbs: its measures, its skin, what it does by itself, whether it hangs on the head. And so that the fin swings past a
 * short one, about its two axes, as shares of its half thickness: how much farther than carved it is bent at ease (`clears`); and
 * how far a gesture may bend it toward the fin (`leaves`), 0 where the fin never comes near.
 */
export interface LimbOf extends FromFin {
  readonly model: LimbModel;
  readonly skin: LimbSkin;
  readonly swims: Swims;
  readonly onHead: boolean;
}
export interface FromFin {
  readonly clears: readonly [number, number];
  readonly leaves: readonly [number, number];
}

const KINDS = { Float32Array, Float64Array, Uint32Array, Uint16Array } as const;
type Kind = keyof typeof KINDS;
interface Kept {
  readonly $: Kind;
  readonly at: number;
  readonly count: number;
}

export function pack(creature: Creature): { head: string; body: Uint8Array } {
  const parts: Uint8Array[] = [];
  let at = 0;
  const head = JSON.stringify(creature, (_, value: unknown) => {
    if (!ArrayBuffer.isView(value)) return value;
    const list = value as Float64Array,
      kind = list.constructor.name as Kind;
    if (!(kind in KINDS)) throw new TypeError(`creature: cannot keep a ${list.constructor.name}`);
    const kept: Kept = { $: kind, at, count: list.length },
      bytes = new Uint8Array(list.buffer, list.byteOffset, list.byteLength),
      padded = new Uint8Array(Math.ceil(bytes.length / 8) * 8);
    padded.set(bytes);
    parts.push(padded);
    at += padded.length;
    return kept;
  });
  const body = new Uint8Array(at);
  at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.length;
  }
  return { head, body };
}

export function unpack(head: string, body: ArrayBuffer): Creature {
  return JSON.parse(head, (_, value: unknown) => {
    if (typeof value !== 'object' || value === null || !('$' in value)) return value;
    const { $: kind, at, count } = value as Kept;
    return new KINDS[kind](body, at, count);
  });
}
