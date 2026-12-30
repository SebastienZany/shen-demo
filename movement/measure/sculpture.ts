/**
 * Owns: Huang's sculpture as plain lists: points in meters (x: to its left, y: up, z: ahead), triangles, which points lie
 *   at one place. The joints of the old rig serve only to say which skin is blade and which is horn.
 * Does not own: anything that moves.
 */
import { readFileSync } from 'node:fs';
import type { Side } from '../src/creature.ts';
import type { Moment } from './caught.ts';
import type { Vec } from '../src/vec.ts';

export type { Side };
/** Where something grows on him. */
export type Flank = Side | 'middle';
export const letterOf = (flank: Flank): 'L' | 'R' | 'M' => ({ left: 'L', right: 'R', middle: 'M' })[flank] as 'L' | 'R' | 'M';

export interface Sculpture {
  readonly position: Float32Array;
  /** The same points in the moment in which Huang caught him, the twist of his trunk undone (relax.ts); for his own file the same as `position`. */
  readonly sculpted: Float32Array;
  readonly index: Uint32Array;
  /** For every point the first one at the same place; `triangles` is `index` told by those, so that neighbors are known. */
  readonly weld: Uint32Array;
  readonly triangles: Uint32Array;
  readonly joints: Uint32Array;
  readonly weights: Float32Array;
  /** Where every point lies on the sculptor's pictures: from the left and from the top, 0 to 1 (carving.ts). */
  readonly uv: Float32Array;
  /** Where it lies on the flat layout that skins are made on, the same way. */
  readonly layout: Float32Array;
  readonly jointNames: readonly string[];
  /** All limbs (LIMBS) in the moment in which he caught them, as measured on his fine original. */
  readonly limbs: readonly Moment[] | undefined;
  /** The roots of the rays of his fin along one flank, neck to tail; and all of them: along the left one, round the tail and along the right one back to the neck. */
  rootsOn(side: Side): Vec[];
  readonly roots: readonly Vec[];
  /** How much of every point hangs on joints whose name fits. */
  shareOf(name: RegExp | ((joint: string) => boolean)): Float32Array;
}

/** Joints a point hangs on in the old rig. */
export const INFLUENCES = 8;

/** Everything a sculpture is made of. `jointPlace`: where every joint of the old rig stands, m; `fins`: the rays on both flanks, by their joints. */
export interface Parts {
  readonly position: Float32Array;
  readonly sculpted: Float32Array;
  readonly index: Uint32Array;
  readonly joints: Uint32Array;
  readonly weights: Float32Array;
  readonly uv: Float32Array;
  readonly layout: Float32Array;
  readonly names: readonly string[];
  readonly fins: readonly { readonly side: string; readonly rays: readonly (readonly string[])[] }[];
  readonly jointPlace: Readonly<Record<string, Vec>>;
  readonly limbs?: readonly Moment[] | undefined;
}

export function sculptureOf({ position, sculpted, index, joints, weights, uv, layout, names, fins, jointPlace, limbs }: Parts): Sculpture {
  const count = position.length / 3;
  if (joints.length !== count * INFLUENCES) throw new Error(`sculpture: ${joints.length / count} joints a point, not ${INFLUENCES}`);
  const first = new Map<string, number>(),
    weld = new Uint32Array(count);
  for (let p = 0; p < count; p++) {
    const key = [0, 1, 2].map((c) => Math.round(sculpted[p * 3 + c]! * 1000)).join(),
      known = first.get(key);
    if (known === undefined) first.set(key, p);
    weld[p] = known ?? p;
  }
  const placeOf = (joint: string): Vec => {
    const place = jointPlace[joint] ?? jointPlace[`DEF_${joint}`];
    if (!place) throw new Error(`sculpture: no joint "${joint}"`);
    return place;
  };
  /** Along one flank, neck to tail. */
  const rootsOn = (side: Side): Vec[] =>
    fins
      .find((one) => one.side === side)!
      .rays.map((ray) => placeOf(ray[0]!))
      .sort((a, b) => b[2] - a[2]);
  return {
    position,
    sculpted,
    index,
    weld,
    triangles: index.map((p) => weld[p]!),
    joints,
    weights,
    uv,
    layout,
    jointNames: names,
    limbs,
    rootsOn,
    roots: [...rootsOn('left'), ...rootsOn('right').reverse()],
    shareOf(name) {
      const fits = names.map((one) => (typeof name === 'function' ? name(one) : name.test(one))),
        sum = new Float32Array(count);
      joints.forEach((joint, k) => {
        if (fits[joint]) sum[Math.floor(k / INFLUENCES)]! += weights[k]!;
      });
      return sum;
    },
  };
}

/** `name`: 'body' is the sculpture as Huang made it, 'relaxed' the body behind that moment, which relax.ts works back out of it. */
export const readSculpture = (name: 'body' | 'relaxed' = 'relaxed', folder?: URL): Sculpture => sculptureOf(readParts(name, folder));

export function readParts(name: 'body' | 'relaxed', folder = new URL('../data/', import.meta.url)): Parts {
  const { where, names, fins, jointPlace, limbs } = JSON.parse(readFileSync(new URL(`${name}.json`, folder), 'utf8')),
    bytes = readFileSync(new URL(`${name}.bin`, folder)),
    file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer;
  const part = <T>(name: string, Kind: new (buffer: ArrayBuffer, at: number, count: number) => T): T =>
      new Kind(file, where[name].at, where[name].count),
    position = part('position', Float32Array);
  return {
    position,
    sculpted: where.sculpted ? part('sculpted', Float32Array) : position,
    index: part('index', Uint32Array),
    joints: part('joints', Uint32Array),
    weights: part('weights', Float32Array),
    uv: where.uv ? part('uv', Float32Array) : new Float32Array((position.length / 3) * 2),
    layout: part('layout', Float32Array),
    names,
    fins,
    jointPlace,
    limbs,
  };
}
