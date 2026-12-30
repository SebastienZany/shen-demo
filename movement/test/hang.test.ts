/** Whatever version of the sculpture is handed in, and however it was moved before: it goes along with him, and as he was carved every point lies where it lies in its file (tools/hang.ts). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { carryAlong } from '../measure/original.ts';
import { readParts } from '../measure/sculpture.ts';
import { unpackFine } from '../src/fine-skin.ts';
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Vec } from '../src/shen.ts';
import { backFrom, Hanging, laidBy, type Laying, type Mesh } from '../tools/hang.ts';

const creature = readCreature(),
  { lengthM: L } = creature,
  { position, index } = readParts('body'),
  /** As it stands in our own axes, or somewhere else. */
  AS_IT_IS: readonly Laying[] = [
    {
      turn: [
        [0, 0, 1],
        [0, 1, 0],
        [-1, 0, 0],
      ],
      size: 0.01,
      at: [0, 0, 0],
    },
    {
      turn: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      size: 1,
      at: [0, 0, 0],
    },
  ],
  carved = new Shen(creature, { begins: 'sculpture' }).skin(),
  skin = { index: creature.index, weld: creature.weld, triangles: Uint32Array.from(creature.index, (p) => creature.weld[p]!) };

/** Turned about a slanting axis, a hundredth as large, and elsewhere. */
const away = ([x, y, z]: Vec): Vec => {
    const [c, s] = [Math.cos(2.1), Math.sin(2.1)],
      [a, b] = [c * x - s * z, s * x + c * z],
      [d, e] = [Math.cos(0.4), Math.sin(0.4)];
    return [(d * a - e * y) / 100 + 7, (e * a + d * y) / 100 - 30, b / 100 + 0.5];
  },
  at = (points: ArrayLike<number>, p: number): Vec => [points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!],
  apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The same surface with other points: every triangle that `takes` picks out has one more in its middle, a little off it. */
function finer(takes: (t: number) => boolean): Mesh {
  const points = [...position],
    triangles: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
    if (!takes(t / 3)) {
      triangles.push(a, b, c);
      continue;
    }
    const middle = points.length / 3;
    for (let k = 0; k < 3; k++) points.push((position[a * 3 + k]! + position[b * 3 + k]! + position[c * 3 + k]!) / 3 + 0.4);
    triangles.push(a, b, middle, b, c, middle, c, a, middle);
  }
  return { points, triangles };
}

/** The same surface told by points of which none is one of his: the middles of all edges. */
function othersOf(): Mesh {
  const points: number[] = [],
    middles = new Map<string, number>(),
    middle = (a: number, b: number): number => {
      const key = a < b ? `${a},${b}` : `${b},${a}`,
        known = middles.get(key) ?? points.length / 3;
      if (known === points.length / 3) for (let k = 0; k < 3; k++) points.push((position[a * 3 + k]! + position[b * 3 + k]!) / 2);
      middles.set(key, known);
      return known;
    },
    triangles = Array.from({ length: index.length / 3 }, (_, t) => [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!] as const).flatMap(
      ([a, b, c]) => [middle(a, b), middle(b, c), middle(c, a)],
    );
  return { points, triangles };
}

const versions: Readonly<Record<string, Mesh>> = {
  'his file': { points: position, triangles: index },
  'his file, moved, turned and made smaller': {
    points: Array.from({ length: position.length / 3 }, (_, p) => away(at(position, p))).flat(),
    triangles: index,
  },
  'a version with more points': finer((t) => t % 3 === 0),
};

for (const [name, mesh] of Object.entries(versions))
  test(`${name}: as he was carved every point lies where it lies in the file, and swimming the skin stays whole`, () => {
    const hanging = new Hanging(mesh, creature, AS_IT_IS),
      shen = new Shen(creature, { begins: 'sculpture', lengthM: 4 }),
      size = 4 / L,
      count = mesh.points.length / 3,
      /** Where a point is now, in the axes of the file. */
      now = (p: number): Vec => backFrom(hanging.laying, hanging.place(p).map((x) => x / size) as unknown as Vec);
    assert.equal(hanging.count, count);
    hanging.ride(shen.skin(), size, shen.swimmer.stands);
    const unit = hanging.laying.size;
    let off = 0;
    for (let p = 0; p < count; p++) off = Math.max(off, apart(now(p), at(mesh.points, p)) * unit);
    assert.ok(off < 2e-3, `one lies ${off} m of ${L} off`);
    shen.wishes.pace = 0.8 * shen.fullPace;
    shen.advance(12 * shen.scaledS);
    hanging.ride(shen.skin(), size, shen.swimmer.stands);
    let long = 0;
    for (let k = 0; k < mesh.triangles.length; k++) {
      const [p, q] = [mesh.triangles[k]!, mesh.triangles[k % 3 === 2 ? k - 2 : k + 1]!];
      long = Math.max(long, (apart(now(p), now(q)) - apart(at(mesh.points, p), at(mesh.points, q))) * unit);
    }
    // limbs lengthen, and he leaves the shape in which he was caught: so some edges do become longer
    assert.ok(long < 0.02 * L, `an edge has become longer by ${long} m of ${L}`);
  });

test('moved by a hair he is laid back where he belongs', () => {
  const by = 0.00125 * L,
    points = Float64Array.from(position, (x, k) => x + (k % 3 === 1 ? by : 0)),
    { laying } = new Hanging({ points, triangles: index }, creature, AS_IT_IS);
  assert.ok(Math.abs(laying.at[1] + by) < 1e-4 * L && Math.abs(laying.size - 1) < 1e-4, `moved by ${by}, laid back by ${laying.at[1]}`);
});

test('however he was moved, turned and scaled he is laid back to within a few ten-thousandths of his length, also when none of his points is known', () => {
  const others = othersOf(),
    moved = Float64Array.from(Array.from({ length: others.points.length / 3 }, (_, p) => away(at(others.points, p))).flat()),
    { laying } = new Hanging({ points: moved, triangles: others.triangles }, creature, AS_IT_IS),
    laid = laidBy(laying, moved);
  let off = 0;
  for (let p = 0; p < laid.length / 3; p++) off = Math.max(off, apart(at(laid, p), at(others.points, p)));
  assert.ok(off < 2e-4 * L, `one point is laid ${off} m of ${L} beside its place`);
});

/** His light mesh, and with it a piece of his fine original around some places of the sculpture. */
function withFineAt(places: readonly Vec[], reach: number): { readonly mesh: Mesh; readonly first: number } {
  const fine = unpackFine(new Uint8Array(readFileSync(new URL('../data/fine.bin', import.meta.url)))),
    rest = Float32Array.from(fine.place, (x, k) => fine.low[k % 3]! + (x / 65535) * fine.size),
    bound = { triangle: fine.triangle.map((t) => t * 3), share: Float32Array.from(fine.share, (x) => x / 65535) },
    caught = carryAlong(rest, bound, skin, creature.position, carved),
    first = position.length / 3,
    numbers = new Map<number, number>(),
    points = [...position],
    triangles = [...index],
    isNear = (p: number): boolean => places.some((place) => apart(at(caught, p), place) < reach);
  for (let t = 0; t < fine.faces.length; t += 3) {
    const three = [fine.faces[t]!, fine.faces[t + 1]!, fine.faces[t + 2]!];
    if (!three.every(isNear)) continue;
    for (const p of three) {
      if (!numbers.has(p)) {
        numbers.set(p, points.length / 3);
        points.push(...at(caught, p));
      }
      triangles.push(numbers.get(p)!);
    }
  }
  return { mesh: { points, triangles }, first };
}

/** How sharply a mesh bends at every edge from point `first` on, degrees. */
function bends({ triangles }: Mesh, first: number, place: (p: number) => Vec): Float64Array {
  const one = new Map<string, Vec>(),
    out: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const three = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!] as const;
    if (Math.min(...three) < first) continue;
    const [a, b, c] = three.map(place) as [Vec, Vec, Vec],
      [u, v] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)] as unknown as [Vec, Vec],
      look: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    three.forEach((p, k) => {
      const q = three[(k + 1) % 3]!,
        other = one.get(`${q},${p}`);
      if (!other) one.set(`${p},${q}`, look);
      else {
        const size = Math.hypot(...look) * Math.hypot(...other) || 1,
          same = (look[0] * other[0] + look[1] * other[1] + look[2] * other[2]) / size;
        out.push((Math.acos(Math.max(-1, Math.min(1, same))) * 180) / Math.PI);
      }
    });
  }
  return Float64Array.from(out);
}

test('where the edge of his fin was rolled in, no point of the fine original overtakes its neighbors when it opens', () => {
  const { mesh, first } = withFineAt(
      [
        [132, 57, -844],
        [139, 46, -828],
        [-120, 50, -847],
      ],
      25,
    ),
    hanging = new Hanging(mesh, creature, AS_IT_IS),
    was = bends(mesh, first, (p) => at(mesh.points, p)),
    shen = new Shen(creature, { begins: 'sculpture' });
  assert.ok(was.length > 5000, `only ${was.length} edges lie there`);
  shen.wishes.pace = 0.7 * shen.fullPace;
  let folded = 0;
  for (let k = 0; k < 6; k++) {
    shen.advance(shen.scaledS / 2);
    hanging.ride(shen.skin(), 1, shen.swimmer.stands);
    bends(mesh, first, (p) => hanging.place(p)).forEach((bend, e) => (folded += Number(bend > 110 && was[e]! < 80)));
  }
  assert.ok(folded <= 3, `${folded} edges are folded over in six pictures`);
});

test('a mesh that tells where its points belong is tied there, and points that do not tell are looked up', () => {
  // the skin of the core itself: every point has one place where it has to be at any time
  const relaxed = Float32Array.from(creature.position),
    silent = [...relaxed.keys()].filter((k) => k % 3000 < 3).map((k) => Math.floor(k / 3));
  for (const p of silent) relaxed.fill(0, p * 3, p * 3 + 3);
  const hanging = new Hanging({ points: carved, triangles: skin.triangles, relaxed }, creature, AS_IT_IS),
    shen = new Shen(creature, { seed: 2, begins: 'sculpture' }),
    astray = (points: Iterable<number>, now: ArrayLike<number>): number => {
      let most = 0;
      for (const p of points) most = Math.max(most, apart(hanging.place(p), at(now, p)));
      return most;
    },
    all = [...Array(hanging.count).keys()],
    told = all.filter((p) => creature.weld[p] === p && relaxed.subarray(p * 3, p * 3 + 3).some((x) => x !== 0));
  hanging.ride(carved, 1, 1);
  assert.ok(astray(all, carved) < 2e-3, 'as he was carved every point lies where it lies in the file');
  shen.wishes.pace = 0.7 * shen.fullPace;
  shen.advance(9 * shen.scaledS);
  const now = shen.skin();
  hanging.ride(now, 1, 0);
  // looked up in the sculpture, one at the tip of a feeler would be 15 m away
  assert.ok(astray(told, now) < 0.0025 * L, `one that told is ${astray(told, now)} m away from its place on the skin`);
  assert.ok(astray(silent, now) < 0.02 * L, `one that did not is ${astray(silent, now)} m away from it`);
});

test('what is joined to him goes along with the skin that is nearest to it', () => {
  // a small box three of his lengths beside him, as part of the same mesh
  const box = [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec => [3 * L + 20 * (k & 1), 20 * ((k >> 1) & 1), 20 * (k >> 2)]),
    faces = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5],
    count = position.length / 3,
    mesh: Mesh = { points: [...position, ...box.flat()], triangles: [...index, ...faces.map((p) => p + count)] },
    hanging = new Hanging(mesh, creature, AS_IT_IS);
  hanging.ride(carved, 1, 1);
  box.forEach((place, k) => {
    assert.ok(apart(hanging.place(count + k), place) < 0.01, 'at the beginning it stands where it stood');
  });
  assert.throws(() => new Hanging({ points: [NaN, 0, 0, ...position], triangles: index }, creature, AS_IT_IS), /a point that lies nowhere/);
});

test('points at the same place stay together', () => {
  const hanging = new Hanging({ points: position, triangles: index }, creature, AS_IT_IS),
    shen = new Shen(creature, { seed: 4 }),
    known = new Map<string, number>();
  shen.advance(3 * shen.scaledS);
  hanging.ride(shen.skin(), 1, 0);
  let twice = 0;
  for (let p = 0; p < position.length / 3; p++) {
    const place = at(position, p).join(),
      one = known.get(place);
    if (one === undefined) known.set(place, p);
    else {
      twice++;
      assert.deepEqual(hanging.place(p), hanging.place(one));
    }
  }
  assert.ok(twice > 1000, `${twice} points lie at the place of another one`);
});

test('what is not the sculpture is named', () => {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec => [k & 1, (k >> 1) & 1, k >> 2]),
    cube: Mesh = {
      points: corners.flat(),
      triangles: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5],
    };
  assert.throws(() => new Hanging(cube, creature, AS_IT_IS), /not the sculpture/);
  assert.throws(() => new Hanging({ points: position, triangles: [] }, creature, AS_IT_IS), /no surface/);
});
