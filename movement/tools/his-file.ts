/**
 * Owns: reading the sculptor's own files: points, triangles, the places on his pictures, and how his axes and units lie to ours.
 * Does not own: how a mesh goes along with the skin that moves (hang.ts), how a movement is written for another program (cache.ts).
 */
import { readFileSync } from 'node:fs';
import { readOriginal } from '../measure/original.ts';
import type { Vec } from '../src/vec.ts';
import type { Laying, Mesh } from './hang.ts';

/** How the axes and the measure of his files lie to ours: all are 1/400 as large; in the GLB he looks along -x, in the fine original along z as here. */
const SIZE = 400,
  SAME = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as const,
  FROM_HIS = [
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0],
  ] as const;
export const toHis = (x: number, y: number, z: number): Vec => [-z / SIZE, y / SIZE, x / SIZE];
const fromHis = (x: number, y: number, z: number): Vec => [z * SIZE, y * SIZE, -x * SIZE];

/** A file of the sculpture as it stands, in its own axes and units, and how it lies on ours when nobody has moved it: the light GLB, or the fine original as OBJ. */
export function readMesh(file: string): { readonly mesh: Mesh; readonly guess: Laying } {
  const at = [0, 0, 0] as const;
  if (/\.obj$/i.test(file)) {
    const { points, triangles } = readOriginal(file);
    return { mesh: { points: Float64Array.from(points, (x) => x / SIZE), triangles }, guess: { turn: SAME, size: SIZE, at } };
  }
  const { position, index } = readGlb(file),
    points = new Float64Array(position.length);
  for (let p = 0; p < points.length; p += 3) points.set(toHis(position[p]!, position[p + 1]!, position[p + 2]!), p);
  return { mesh: { points, triangles: index }, guess: { turn: FROM_HIS, size: SIZE, at } };
}

/** His GLB as plain lists: points in our axes, m; their places on his pictures, from the left and from the top; triangles. */
export function readGlb(file: string): { readonly position: Float64Array; readonly uv: Float32Array; readonly index: Uint32Array } {
  const bytes = readFileSync(file);
  if (bytes.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${file} is no GLB`);
  const headSize = bytes.readUInt32LE(12),
    head = JSON.parse(bytes.toString('utf8', 20, 20 + headSize)),
    primitives = head.meshes.flatMap((mesh: { primitives: { attributes: Record<string, number>; indices: number }[] }) => mesh.primitives);
  if (primitives.length !== 1) throw new Error(`${file} has ${primitives.length} meshes, one is expected`);
  /** A list of the file: `wide` numbers an entry, told as glTF tells them (5126 a float, 5125 and 5123 whole numbers of 4 and 2 bytes). */
  const read = (accessor: number, wide: number): Float64Array => {
    const { count, bufferView, byteOffset = 0, componentType: kind } = head.accessors[accessor],
      view = head.bufferViews[bufferView],
      from = 20 + headSize + 8 + (view.byteOffset ?? 0) + byteOffset,
      size = kind === 5123 ? 2 : 4,
      step = view.byteStride ?? wide * size;
    if (![5126, 5125, 5123].includes(kind)) throw new Error(`${file} tells a list in numbers of kind ${kind}`);
    return Float64Array.from({ length: count * wide }, (_, i) => {
      const at = from + Math.floor(i / wide) * step + (i % wide) * size;
      return kind === 5126 ? bytes.readFloatLE(at) : kind === 5125 ? bytes.readUInt32LE(at) : bytes.readUInt16LE(at);
    });
  };
  const { attributes, indices } = primitives[0],
    his = read(attributes.POSITION, 3),
    position = new Float64Array(his.length);
  for (let p = 0; p < his.length; p += 3) position.set(fromHis(his[p]!, his[p + 1]!, his[p + 2]!), p);
  return { position, uv: Float32Array.from(read(attributes.TEXCOORD_0, 2)), index: Uint32Array.from(read(indices, 1)) };
}
