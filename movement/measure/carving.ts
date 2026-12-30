/**
 * Owns: where on the sculptor's pictures (his normal map with the finest lines, any colors he paints) every point of the
 *   skin lies, read from his GLB and kept with the sculpture. Run once: node measure/carving.ts HIS.glb   adds it to data/body.bin
 * Does not own: the pictures; what a point becomes when a triangle is split (relax.ts).
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { readGlb } from '../tools/his-file.ts';
import { squareTo } from './measure-solid.ts';
import { readSculpture } from './sculpture.ts';

/** His triangles are looked up in cells of this size, m; the middle of one of ours may lie this far off his skin. */
const CELL_M = 6;
const OFF_M = 2;

/** So far from a corner toward the middle of its triangle is where the corner is looked for: past any seam it lies on. */
const INWARD = 0.05;

/**
 * Two numbers a point, from the left and from the top, 0 to 1: read off the triangle of his that lies under it. A point at a
 * seam of the pictures is looked for a hair inside its own triangle, so that it lands on the right side.
 */
export function placesOnPicture(file: string): Float32Array {
  const { position: his, uv, index } = readGlb(file),
    { position, index: ours } = readSculpture('body'),
    out = new Float32Array((position.length / 3) * 2),
    near = trianglesNear(his, index);
  for (let t = 0; t < ours.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const p = ours[t + e]!,
        at = [0, 1, 2].map((c) => position[p * 3 + c]!) as [number, number, number],
        spot = at.map((x, c) => {
          const middle = (position[ours[t]! * 3 + c]! + position[ours[t + 1]! * 3 + c]! + position[ours[t + 2]! * 3 + c]!) / 3;
          return x + INWARD * (middle - x);
        }) as [number, number, number];
      let on = -1,
        least = OFF_M ** 2;
      for (const candidate of near.get(cellOf(spot)) ?? []) {
        const square = squareTo(his, index, candidate, ...spot);
        if (square < least) [least, on] = [square, candidate];
      }
      if (on < 0) throw new Error(`Point ${p} of the sculpture does not lie on ${file}`);
      const three = [index[on * 3]!, index[on * 3 + 1]!, index[on * 3 + 2]!],
        share = sharesIn(his, three, at);
      for (const c of [0, 1]) out[p * 2 + c] = three.reduce((sum, q, k) => sum + share[k]! * uv[q * 2 + c]!, 0);
    }
  return out;
}

const cellOf = (at: readonly number[]): string => at.map((x) => Math.floor(x / CELL_M)).join();

/** For every cell the triangles in it or close beside it. */
function trianglesNear(position: ArrayLike<number>, index: Uint32Array): Map<string, number[]> {
  const near = new Map<string, number[]>();
  for (let t = 0; t < index.length / 3; t++) {
    const [x, y, z] = [0, 1, 2].map((c) => {
      const at = [0, 1, 2].map((e) => position[index[t * 3 + e]! * 3 + c]!),
        first = Math.floor((Math.min(...at) - OFF_M) / CELL_M),
        last = Math.floor((Math.max(...at) + OFF_M) / CELL_M);
      return Array.from({ length: last - first + 1 }, (_, i) => first + i);
    }) as [number[], number[], number[]];
    for (const i of x)
      for (const j of y)
        for (const k of z) {
          const cell = [i, j, k].join(),
            list = near.get(cell);
          if (list) list.push(t);
          else near.set(cell, [t]);
        }
  }
  return near;
}

/** How a place in the plane of a triangle is mixed from its corners; the corner itself for a triangle without a face. */
function sharesIn(position: ArrayLike<number>, [a, b, c]: number[], at: readonly number[]): [number, number, number] {
  const from = (p: number): number[] => [0, 1, 2].map((e) => position[p * 3 + e]! - position[a! * 3 + e]!),
    times = (one: number[], two: number[]): number => one[0]! * two[0]! + one[1]! * two[1]! + one[2]! * two[2]!,
    ab = from(b!),
    ac = from(c!),
    ap = at.map((x, e) => x - position[a! * 3 + e]!),
    bb = times(ab, ab),
    bc = times(ab, ac),
    cc = times(ac, ac),
    area = bb * cc - bc * bc;
  if (!(area > 0)) return [1, 0, 0];
  const v = (cc * times(ab, ap) - bc * times(ac, ap)) / area,
    w = (bb * times(ac, ap) - bc * times(ab, ap)) / area;
  return [1 - v - w, v, w];
}

if (import.meta.main) {
  const uv = placesOnPicture(process.argv[2]!),
    head = new URL('../data/body.json', import.meta.url),
    body = new URL('../data/body.bin', import.meta.url),
    info = JSON.parse(readFileSync(head, 'utf8'));
  if (info.where.uv) throw new Error('The sculpture knows its places on the pictures already');
  info.where.uv = { at: readFileSync(body).length, count: uv.length };
  appendFileSync(body, new Uint8Array(uv.buffer));
  writeFileSync(head, JSON.stringify(info));
  console.log(`${uv.length / 2} points know their place on the pictures`);
}
