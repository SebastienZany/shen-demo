/** How near his limbs come to a thing and how far they go round it is told as one sees it (tools/touching.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LimbOf } from '../src/creature.ts';
import type { Vec } from '../src/shen.ts';
import { holdOf } from '../tools/touching.ts';

const PIECES = 40,
  AROUND = 8,
  THICK = 0.1,
  TOUCHES = 0.05;

/** A limb whose middle runs along `way` (0 at its root to 1 at its tip), as round skin of eight points a piece, and that skin. */
function limbAlong(way: (s: number) => Vec): { readonly limb: LimbOf; readonly skin: Float32Array } {
  const points: number[] = [],
    piece: number[] = [];
  for (let j = 0; j < PIECES; j++) {
    const [a, b] = [way(j / PIECES), way((j + 1) / PIECES)],
      along = b.map((x, c) => x - a[c]!) as unknown as Vec,
      long = Math.hypot(...along),
      // any two ways square to it
      [x, y, z] = along.map((v) => v / long) as [number, number, number],
      u: Vec = Math.abs(z) < 0.9 ? [y / Math.hypot(x, y), -x / Math.hypot(x, y), 0] : [1, 0, 0],
      v: Vec = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
    for (let k = 0; k < AROUND; k++) {
      const [s, c] = [Math.sin((2 * Math.PI * k) / AROUND), Math.cos((2 * Math.PI * k) / AROUND)];
      points.push(...a.map((at, e) => at + THICK * (c * u[e]! + s * v[e]!)));
      piece.push(j);
    }
  }
  const skin = {
    point: Uint32Array.from(piece, (_, k) => k),
    piece: Uint16Array.from(piece),
    grown: new Float32Array(piece.length).fill(1),
  };
  return { limb: { model: { name: 'a limb', pieces: PIECES }, skin } as unknown as LimbOf, skin: Float32Array.from(points) };
}

const POST = {
    line: [
      [3, 5, -20],
      [3, 5, 20],
    ] as readonly Vec[],
    radius: 1,
  },
  /** Straight up to a post, then so many times round it and up along it, close to its skin. */
  round =
    (turns: number, far = 0): ((s: number) => Vec) =>
    (s) => {
      const angle = Math.max(0, (s - 0.3) / 0.7) * turns * 2 * Math.PI,
        off = POST.radius + THICK + far;
      return [3 + off * Math.cos(angle), 5 + off * Math.sin(angle) - Math.max(0, 0.3 - s) * 10, 2 * s];
    };

test('a limb that winds round a post is told by how often it goes round it', () => {
  for (const turns of [0.5, 1, 1.75]) {
    const { limb, skin } = limbAlong(round(turns)),
      hold = holdOf(limb, skin, POST, TOUCHES);
    assert.ok(Math.abs(hold.turns - turns) < 0.08 && hold.off === 0, `${turns} times round, told is ${JSON.stringify(hold)}`);
  }
});

test('a straight limb that leans on a post goes round nothing, and one that ends before it does not lie on it', () => {
  const leans = limbAlong((s) => [3 + POST.radius + THICK, -5 + 20 * s, 0]),
    ends = limbAlong(round(1, 0.5));
  const [one, other] = [holdOf(leans.limb, leans.skin, POST, TOUCHES), holdOf(ends.limb, ends.skin, POST, TOUCHES)];
  assert.ok(one.off === 0 && one.turns < 0.15, `it leans on it, told is ${JSON.stringify(one)}`);
  assert.ok(Math.abs(other.off - 0.5) < 0.05 && other.turns === 0, `it is 0.5 away, told is ${JSON.stringify(other)}`);
});

test('round a ball it is told the same way, over whichever side it goes', () => {
  const ball = { line: [[-2, 0, 1]] as readonly Vec[], radius: 1.5 },
    { limb, skin } = limbAlong((s) => {
      const angle = s * 0.75 * 2 * Math.PI,
        off = ball.radius + THICK;
      return [-2 + off * Math.cos(angle), off * Math.sin(angle) * 0.6, 1 + off * Math.sin(angle) * 0.8];
    }),
    { turns, off } = holdOf(limb, skin, ball, TOUCHES);
  assert.ok(Math.abs(turns - 0.75) < 0.05 && off === 0, `three quarters round, told is ${turns}`);
});
