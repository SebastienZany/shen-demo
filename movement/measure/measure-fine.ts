/**
 * Owns: binding his fine original, as it lies on the relaxed body, to the coarser skin of that body, and writing it for whoever
 *   shows it (../src/fine-skin.ts). Run after relax.ts: node measure/measure-fine.ts   writes data/fine.bin
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { packFine } from '../src/fine-skin.ts';
import { bindUpright } from './original.ts';
import { readSculpture } from './sculpture.ts';
import { directionsOf, splitLong, squaresOf } from './split-long.ts';

const folder = new URL('../data/', import.meta.url);
if (!existsSync(new URL('original.json', folder))) throw new Error('First: node measure/relax.ts FINE.obj, with his fine original');
const { where } = JSON.parse(readFileSync(new URL('original.json', folder), 'utf8')),
  file = readFileSync(new URL('original.bin', folder)),
  buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
  original = {
    points: new Float32Array(buffer, where.points.at, where.points.count),
    triangles: new Uint32Array(buffer, where.triangles.at, where.triangles.count),
  },
  /** m: his faces are 1.3 m wide nearly everywhere, but up to 56 m long where he left a whisker or a claw smooth. */
  LONGEST = 4,
  split = splitLong(original, LONGEST),
  { points: place, triangles } = split,
  quads = Uint32Array.from(squaresOf(triangles)),
  coarse = readSculpture('relaxed');
const normal = directionsOf(split, original),
  { triangle, share } = bindUpright(place, coarse, coarse.position, normal),
  packed = packFine({
    place,
    triangle: triangle.map((t) => t / 3),
    share,
    normal,
    quads,
  });
writeFileSync(new URL('fine.bin', folder), packed);
console.log(
  `fine skin: ${original.points.length / 3} points, his and those on his whiskers (thin-forms.ts), and ${(place.length - original.points.length) / 3} more where his faces are long, ${quads.length / 4} faces, ${(packed.length / 1e6).toFixed(1)} MB`,
);
