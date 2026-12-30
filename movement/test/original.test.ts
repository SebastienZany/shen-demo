/** The fine original beside the coarse skin: long faces are split without gaps, folds are spread out, and every fine point rides on skin that looks its way. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ledOut } from '../measure/lead.ts';
import { bind, bindUpright, carryAlong } from '../measure/original.ts';
import { normalsOf } from '../measure/refine.ts';
import { directionsOf, splitLong, squaresOf } from '../measure/split-long.ts';
import { unfold } from '../measure/unfold.ts';

const itself = (many: number): Uint32Array => Uint32Array.from({ length: many }, (_, p) => p);

/** A net of squares, `at` tells where each corner lies; every square is two triangles, one behind the other. */
function net(wide: number, long: number, at: (i: number, j: number) => readonly [number, number, number]) {
  const points: number[] = [],
    triangles: number[] = [];
  for (let i = 0; i <= wide; i++) for (let j = 0; j <= long; j++) points.push(...at(i, j));
  const p = (i: number, j: number): number => i * (long + 1) + j;
  for (let i = 0; i < wide; i++)
    for (let j = 0; j < long; j++) triangles.push(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j), p(i + 1, j + 1), p(i, j + 1));
  return { points: Float32Array.from(points), triangles: Uint32Array.from(triangles) };
}
/** For every point the first one at the same place. */
function weldOf(points: Float32Array): Uint32Array {
  const first = new Map<string, number>();
  return Uint32Array.from({ length: points.length / 3 }, (_, p) => {
    const key = [0, 1, 2].map((c) => Math.round(points[p * 3 + c]! * 1000)).join();
    if (!first.has(key)) first.set(key, p);
    return first.get(key)!;
  });
}
const far = (points: Float32Array, a: number, b: number): number =>
  Math.hypot(points[a * 3]! - points[b * 3]!, points[a * 3 + 1]! - points[b * 3 + 1]!, points[a * 3 + 2]! - points[b * 3 + 2]!);

test('long faces are split until no edge is too long, and no gap opens', () => {
  // a tube 8 m wide, drawn out long: its faces are 3 m wide and 5 to 45 m long
  const round = 8,
    tube = net(round, 4, (i, j) => [
      4 * Math.cos((2 * Math.PI * i) / round),
      4 * Math.sin((2 * Math.PI * i) / round),
      5 * j * j * (1 + i / 20),
    ]),
    MOST = 4,
    { points, triangles } = splitLong(tube, MOST);
  assert.deepEqual(points.subarray(0, tube.points.length), tube.points, 'his own points stay');
  const edges = new Map<string, number>(),
    squares = squaresOf(triangles);
  for (let f = 0; f < squares.length; f += 4)
    for (let k = 0; k < 4; k++) {
      const [a, b] = [squares[f + k]!, squares[f + ((k + 1) % 4)]!];
      if (a === b) continue;
      assert.ok(far(points, a, b) <= MOST, `an edge is ${far(points, a, b)} m long`);
      edges.set(`${a} ${b}`, (edges.get(`${a} ${b}`) ?? 0) + 1);
    }
  let open = 0;
  for (const [edge, many] of edges) {
    assert.equal(many, 1, 'no edge is met twice in one direction');
    const [a, b] = edge.split(' ');
    if (!edges.has(`${b} ${a}`)) open++;
  }
  // open are only the four borders of the net: that along the seam twice, and both rings
  const onBorder = [...edges.keys()].filter((edge) => {
    const [a, b] = edge.split(' ').map(Number) as [number, number];
    return !edges.has(`${b} ${a}`) && [a, b].every((p) => p >= tube.points.length / 3 || [0, 4].includes(p % 5) || p < 5 || p >= round * 5);
  });
  assert.equal(open, onBorder.length);
});

test('a triangle that lies folded over its neighbors is spread out, and nothing else moves', () => {
  const { points, triangles } = net(6, 6, (i, j) => [i * 2, j * 2, 0]),
    middle = 3 * 7 + 3,
    before = points.slice();
  points[middle * 3] = points[(4 * 7 + 3) * 3]! + 1.5; // beyond the next one
  const { moved, left } = unfold(points, triangles, itself(49), new Uint8Array(49).fill(1));
  assert.equal(left, 0);
  assert.ok(moved < 20, `${moved} points moved`);
  points.forEach((x, k) => {
    if (k % 3 === 2) assert.equal(x, 0, 'no point leaves the skin');
    const p = Math.floor(k / 3),
      [i, j] = [Math.floor(p / 7), p % 7];
    if (i === 0 || i === 6 || j === 0 || j === 6) assert.equal(x, before[k], 'the border stays');
  });
});

test('a point of a thin claw rides on its own side, also when the other side is nearer', () => {
  const up = net(4, 4, (i, j) => [i * 3, j * 3, 0.5]),
    down = net(4, 4, (i, j) => [i * 3, j * 3, -0.5]),
    many = up.points.length / 3,
    // the lower sheet looks down: its triangles run the other way round
    index = Uint32Array.from([...up.triangles, ...down.triangles.map((_, k, all) => all[k - (k % 3) + [0, 2, 1][k % 3]!]! + many)]),
    places = Float32Array.from([...up.points, ...down.points]),
    { triangle } = bind(
      Float32Array.of(5, 5, -0.2, 5, 5, 0.2),
      { index, weld: itself(many * 2), triangles: index },
      places,
      Float32Array.of(0, 0, 1, 0, 0, -1),
    );
  assert.ok(triangle[0]! < up.triangles.length, 'it looks up, and rides on the upper sheet');
  assert.ok(triangle[1]! >= up.triangles.length, 'it looks down, and rides on the lower one');
});

test('a tip that ends early is led out to where the fine one ends, without a fold, and all else stays', () => {
  // a cone 40 m long, its points on rings; the coarse one ends at 28 m in a blunt cap
  const cone = (rings: number, round: number, endsAt: number) => {
      const wide = (z: number): number => 4 * (1 - z / 41),
        net_ = net(round, rings, (i, j) => {
          const z = (endsAt * j) / rings,
            a = (2 * Math.PI * i) / round;
          return [wide(z) * Math.cos(a), wide(z) * Math.sin(a), z];
        }),
        tip = net_.points.length / 3,
        ends = Array.from({ length: round }, (_, i) => [i * (rings + 1) + rings, (i + 1) * (rings + 1) + rings, tip]).flat();
      return { points: Float32Array.from([...net_.points, 0, 0, endsAt]), triangles: Uint32Array.from([...net_.triangles, ...ends]) };
    },
    fine = cone(80, 48, 40),
    short = cone(14, 10, 28),
    welded = weldOf(short.points),
    coarse = { index: short.triangles, weld: welded, triangles: short.triangles.map((p) => welded[p]!) },
    outside = normalsOf(fine.points, fine.triangles, weldOf(fine.points)),
    { places, led, most } = ledOut(coarse, short.points, fine.points, outside);
  assert.ok(most > 8 && most < 13, `the farthest went ${most} m`);
  assert.ok(led < welded.length / 2, `${led} of ${welded.length} points went`);
  assert.ok(places.at(-1)! > 38, `the tip ends at ${places.at(-1)} m`);
  for (let p = 0; p < places.length / 3; p++)
    if (short.points[p * 3 + 2]! < 20) for (let c = 0; c < 3; c++) assert.equal(places[p * 3 + c], short.points[p * 3 + c]);
  // seen from inside every triangle still looks outward
  const inside = [0, 0, 20];
  for (let t = 0; t < coarse.triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((e) => coarse.triangles[t + e]! * 3) as [number, number, number],
      way = (from: number, to: number): number[] => [0, 1, 2].map((k) => places[to + k]! - places[from + k]!),
      [u, v] = [way(a, b), way(a, c)] as [number[], number[]],
      n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!],
      middle = inside.map((x, k) => (places[a + k]! + places[b + k]! + places[c + k]!) / 3 - x);
    if (Math.hypot(...n) < 1e-6) continue; // the seam of the net
    assert.ok(n[0]! * middle[0]! + n[1]! * middle[1]! + n[2]! * middle[2]! > 0, `triangle ${t / 3} looks inward`);
  }
});

test('where long faces are split the skin looks evenly from one of his points to the next, also where a thread of a face is turned over', () => {
  // a long tube, one point of which is pulled past its neighbor, so that two faces beside it lie folded
  const round = 12,
    tube = net(round, 3, (i, j) => {
      const angle = (2 * Math.PI * (i + (i === 5 && j === 1 ? 1.2 : 0))) / round;
      return [6 * Math.cos(angle), 6 * Math.sin(angle), 30 * j];
    }),
    split = splitLong(tube, 4),
    looks = directionsOf(split, tube),
    his = normalsOf(tube.points, tube.triangles, itself(tube.points.length / 3));
  for (let k = 0; k < his.length; k++) assert.ok(Math.abs(looks[k]! - his[k]!) < 1e-6, 'his own points look as in his own file');
  assert.equal(split.between.length / 2, (split.points.length - tube.points.length) / 3);
  for (let p = 0; p < looks.length; p += 3) {
    const long = Math.hypot(split.points[p]!, split.points[p + 1]!),
      out = ((looks[p]! * split.points[p]! + looks[p + 1]! * split.points[p + 1]!) / long) * Math.sign(his[0]!);
    assert.ok(out > 0.5, `point ${p / 3} looks ${((Math.acos(out) * 180) / Math.PI).toFixed(0)} degrees away from outward`);
  }
});

test('a fine skin on a coarse one that is rolled up comes out round, without a corner where the coarse triangles meet', () => {
  const STEP = 8,
    RADIUS = 40,
    HIGH = 2,
    rolled = ([x, y, z]: readonly [number, number, number]): readonly [number, number, number] => [
      (RADIUS + y) * Math.sin(x / RADIUS),
      (RADIUS + y) * Math.cos(x / RADIUS),
      z,
    ],
    flat = net(16, 6, (i, j) => [i * STEP, 0, j * STEP + 0.25 * STEP * (i % 2)]),
    round = net(16, 6, (i, j) => rolled([i * STEP, 0, j * STEP + 0.25 * STEP * (i % 2)])),
    coarse = { index: flat.triangles, triangles: flat.triangles, weld: itself(flat.points.length / 3) },
    // a line of fine points a meter apart, two meters off the coarse skin; not near its rim, where its neighbors stand on one side only
    line = Array.from({ length: 81 }, (_, k): readonly [number, number, number] => [24 + k, HIGH, 22.3]),
    points = Float32Array.from(line.flat()),
    up = Float32Array.from({ length: points.length }, (_, k) => Number(k % 3 === 1)),
    looks = normalsOf(flat.points, flat.triangles, coarse.weld)[1]! > 0 ? up : up.map((x) => -x),
    out = carryAlong(points, bind(points, coarse, flat.points, looks), coarse, flat.points, round.points),
    way = (k: number): number => Math.atan2(out[k * 3 + 4]! - out[k * 3 + 1]!, out[k * 3 + 3]! - out[k * 3]!);
  line.forEach((place, k) => {
    const should = rolled(place);
    assert.ok(Math.hypot(...should.map((x, c) => x - out[k * 3 + c]!)) < 0.05, `point ${k} is off`);
  });
  for (let k = 0; k + 2 < line.length; k++) {
    // told by the corners alone it would bend twice as much within every triangle, and at its edge five times as much back
    const bends = (way(k) - way(k + 1)) * RADIUS;
    assert.ok(bends > 0 && bends < 2, `at point ${k} it bends ${bends.toFixed(1)} times as much as it should`);
  }
});

test('laid flat a sharp edge of the coarse skin leaves no ridge: every fine point that lay around it finds a place of its own', () => {
  // a roof whose ridge is sharp, and over it a fine skin that goes round it
  const COLUMNS = 6,
    ROWS = 6,
    HALF = COLUMNS / 2,
    STEEP = 1.1,
    coarse = net(COLUMNS, ROWS, (i, j) => [8 * (i - HALF) * Math.cos(STEEP), -8 * Math.abs(i - HALF) * Math.sin(STEEP), 8 * j]),
    flat = net(COLUMNS, ROWS, (i, j) => [8 * (i - HALF), 0, 8 * j]).points,
    /** So many points across, evenly along the way over the roof, that goes round its ridge with this radius, m. */
    ACROSS = 80,
    ROUND = 2,
    way = (x: number): readonly [number, number] => {
      const bends = ROUND * STEEP,
        s = Math.abs(x),
        side = Math.sign(x);
      if (s < bends) return [side * ROUND * Math.sin(s / ROUND), ROUND * Math.cos(s / ROUND) - ROUND];
      const [cx, cy] = [ROUND * Math.sin(STEEP), ROUND * Math.cos(STEEP) - ROUND];
      return [side * (cx + (s - bends) * Math.cos(STEEP)), cy - (s - bends) * Math.sin(STEEP)];
    },
    fine = net(ACROSS, 40, (i, j) => [...way((i - ACROSS / 2) / 2), 4 + j]),
    skin = { index: coarse.triangles, weld: weldOf(coarse.points), triangles: coarse.triangles },
    outside = normalsOf(fine.points, fine.triangles, itself(fine.points.length / 3)),
    bound = bindUpright(fine.points, skin, coarse.points, outside),
    laid = carryAlong(fine.points, bound, skin, coarse.points, flat);
  // across the ridge they still lie side by side in their order, none on top of the next
  for (let i = 0; i < ACROSS; i++) {
    const [a, b] = [i * 41 + 20, (i + 1) * 41 + 20],
      goes = laid[b * 3]! - laid[a * 3]!;
    assert.ok(goes > 0.12 && goes < 1.5, `at ${i} of ${ACROSS} the next point lies ${goes.toFixed(2)} m on, 0.5 on the roof`);
    assert.ok(Math.abs(laid[a * 3 + 1]!) < 1.6, `at ${i} it stands ${laid[a * 3 + 1]!.toFixed(2)} m high`);
  }
});
