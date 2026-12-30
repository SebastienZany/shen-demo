/**
 * Owns: the file in which other programs read a movement: where every point of a mesh is in every picture (Point Cache 2, as
 *   Blender, 3ds Max and others read it).
 * Does not own: where the points are (hang.ts), whose movement it is (cache.ts, swim-job.ts).
 */
import { closeSync, openSync, writeSync } from 'node:fs';
import type { Vec } from '../src/vec.ts';

const HEAD = 32;

export class PointCache {
  private readonly pictures: number;
  private readonly file: number;
  private readonly row: Float32Array;

  constructor(out: string, points: number, pictures: number) {
    this.pictures = pictures;
    this.row = new Float32Array(points * 3);
    this.file = openSync(out, 'w');
    const head = Buffer.alloc(HEAD);
    head.write('POINTCACHE2\0', 0, 'latin1');
    head.writeInt32LE(1, 12);
    head.writeInt32LE(points, 16);
    head.writeFloatLE(1, 20); // the first picture, and how many pictures lie between two rows
    head.writeFloatLE(1, 24);
    head.writeInt32LE(pictures, 28);
    writeSync(this.file, head);
  }

  /** The next picture: `place` tells where a point is in it. */
  write(place: (point: number) => Vec): void {
    const { row } = this;
    for (let p = 0; p < row.length / 3; p++) row.set(place(p), p * 3);
    writeSync(this.file, new Uint8Array(row.buffer));
  }

  close(): void {
    closeSync(this.file);
  }

  get megabytes(): number {
    return Math.round((HEAD + this.pictures * this.row.byteLength) / 1e6);
  }
}
