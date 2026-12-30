/** A swim that another program orders, as the panel in Blender does: the mesh goes along from where the line begins, and what came of it is told truly (tools/swim-job.ts). */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { readParts } from '../measure/sculpture.ts';
import type { Vec } from '../src/shen.ts';
import { type Came, type Job, swimJob } from '../tools/swim-job.ts';

const { position, index } = readParts('body'),
  count = position.length / 3,
  /** His mesh as Blender imports it: 4 m long, z up, and he looks along -x. */
  points = Float32Array.from(
    Array.from({ length: count }, (_, p) => [-position[p * 3 + 2]!, -position[p * 3]!, position[p * 3 + 1]!].map((x) => x / 400)).flat(),
  );

/** Orders a swim of a mesh: what came of it, and where every point is in every picture. */
function swims(
  order: Pick<Job, 'path' | 'count' | 'pictures'> & Partial<Job>,
  mesh: { readonly points: Float32Array; readonly triangles: Int32Array } = { points, triangles: Int32Array.from(index) },
): { readonly came: Came; readonly places: Float32Array } {
  const folder = mkdtempSync(join(tmpdir(), 'shen-')),
    file = (name: string): string => join(folder, name),
    said = mock.method(console, 'log', () => undefined);
  try {
    writeFileSync(file('points'), mesh.points);
    writeFileSync(file('triangles'), mesh.triangles);
    swimJob({
      points: file('points'),
      triangles: file('triangles'),
      metersInUnit: 1,
      out: file('out.pc2'),
      seed: 1,
      pace: 0.7,
      toMesh: [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]],
      ...order,
    });
    const last = said.mock.calls.at(-1)!.arguments as unknown as readonly [string],
      written = Uint8Array.from(readFileSync(file('out.pc2'))).slice(32);
    return { came: JSON.parse(last[0]) as Came, places: new Float32Array(written.buffer) };
  } finally {
    said.mock.restore();
    rmSync(folder, { recursive: true });
  }
}

test('beginning as the sculpture, the first picture is his mesh, at the beginning of the line and looking along it', () => {
  const [x, y, z] = [3, -2, 1],
    { came, places } = swims({
      path: [
        [x, y, z],
        [x - 5, y - 5, z],
      ],
      count: 3,
      pictures: 4,
      begins: 'sculpture',
    }),
    c = Math.SQRT1_2;
  assert.equal(places.length, 3 * points.length);
  let off = 0;
  for (let p = 0; p < count; p++) {
    const [a, b, up] = [points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!];
    off = Math.max(off, Math.hypot(places[p * 3]! - x - c * (a - b), places[p * 3 + 1]! - y - c * (a + b), places[p * 3 + 2]! - z - up));
  }
  assert.ok(off < 1e-5 * came.lengthM, `one point lies ${off} m beside`);
  assert.ok(Math.abs(came.lengthM - 4.1) < 0.05 && came.swum < 0.1 && came.before === null && !came.struck.length);
});

test('his fine original lies as in its file, though its axes are others and none of its points is known', () => {
  // the middles of all edges, as they stand in the OBJ: y is up, and Blender turns only the object
  const middles = Array.from({ length: index.length }, (_, k) => [index[k]!, index[k % 3 === 2 ? k - 2 : k + 1]!] as const).flatMap(
      ([a, b]) => [0, 1, 2].map((c) => (position[a * 3 + c]! + position[b * 3 + c]!) / 800),
    ),
    mesh = { points: Float32Array.from(middles), triangles: Int32Array.from({ length: index.length }, (_, k) => k) },
    { came, places } = swims(
      {
        path: [
          [0, 0, 0],
          [0, -9, 0],
        ],
        count: 1,
        pictures: 24,
        begins: 'sculpture',
        // the world as the object stands in it, turned a quarter so that he looks along the line
        toMesh: [[1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0]],
      },
      mesh,
    );
  let off = 0;
  for (let p = 0; p < places.length; p += 3)
    off = Math.max(off, Math.hypot(places[p]! - middles[p]!, places[p + 1]! - middles[p + 1]!, places[p + 2]! - middles[p + 2]!));
  assert.ok(off < 1e-5 * came.lengthM, `one point lies ${off} m beside`);
});

test('told to wind round a thing, it is said for every limb how it holds it, in the last picture in which he shall hold it with all he has', () => {
  const post = (x: number): NonNullable<Job['solids']> => [
      {
        line: [
          [
            [x, 0, -2],
            [x, 0, 2],
          ],
        ],
        radius: [[0.1, 0.1]],
      },
    ],
    limbs = ['arm1, left', 'arm2, left'],
    path: Vec[] = [
      [0, 0, 0],
      [-1, 0, 0],
    ],
    much = [0, 0.5, 1, 1, 0.5, 0],
    [one] = swims({ path, count: 6, pictures: 4, solids: post(-9), reach: [{ limbs, around: 0, much }] }).came.reached;
  assert.equal(one!.held!.picture, 3);
  assert.deepEqual(
    one!.held!.by.map(({ limb }) => limb),
    limbs,
  );
  for (const { turns, off } of one!.held!.by) assert.ok(turns === 0 && off > 4, 'it is far away');
});

test('it is told what he cannot get round, and how much of the line he swims', () => {
  // a round hill across his way, 24 m high and endless to both sides
  const { came } = swims({
    path: [
      [0, 0, 0],
      [-40, 0, 0],
    ],
    count: 90,
    pictures: 4,
    solids: [
      { name: 'Far off', line: [[[0, 30, 0]]], radius: [[1]] },
      {
        name: 'Hill',
        line: [
          [
            [-16, -80, 0],
            [-16, 80, 0],
          ],
        ],
        radius: [[12, 12]],
      },
    ],
  });
  assert.equal(came.before, 1);
  assert.ok(came.swum < 0.15, `he swims ${came.swum} of the line`);
});

test('it is told from when on he touches what he reaches for, and how steadily', () => {
  const order = (x: number, count: number): Came['reached'][number] =>
      swims({
        path: [
          [0, 0, 0],
          [-1.2, 0, 0],
          [-2.4, 0, 0],
        ],
        count,
        pictures: 4,
        reach: [{ limbs: ['arm1, left', 'arm2, left', 'feeler, left'], at: [[x, -0.2, 0.1]] }],
      }).came.reached[0]!,
    near = order(-3, 56),
    far = order(-9, 4);
  assert.ok(near.touches !== null && near.touches > 8 && near.stays > 0.7, `${JSON.stringify(near)}`);
  assert.ok(far.touches === null && far.stays === 0 && far.nearest > 4, `${JSON.stringify(far)}`);
});

test('when the program that waits for him is gone he stops, and leaves nothing large behind', () => {
  const folder = mkdtempSync(join(tmpdir(), 'shen-')),
    file = (name: string): string => join(folder, name),
    // one that has come to its end already
    { pid } = spawnSync(process.execPath, ['--version']),
    order = {
      points: file('points'),
      triangles: file('triangles'),
      relaxed: file('relaxed'),
      metersInUnit: 1,
      out: file('out.pc2'),
      count: 9,
      pictures: 24,
      seed: 1,
      pace: 0.7,
      begins: 'sculpture',
      path: [
        [0, 0, 0],
        [-9, 0, 0],
      ],
      toMesh: [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]],
    } as const;
  try {
    writeFileSync(order.points, points);
    writeFileSync(order.triangles, Int32Array.from(index));
    writeFileSync(order.relaxed, new Float32Array(points.length));
    assert.throws(() => swimJob({ ...order, waits: pid }), /is gone/);
    for (const name of ['points', 'triangles', 'relaxed', 'out.pc2']) assert.ok(!existsSync(file(name)), `${name} is still there`);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
