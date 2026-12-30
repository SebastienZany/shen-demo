import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Breath } from '../src/breath.ts';
import { readCreature } from '../src/read-creature.ts';

/** Beats between two moments at which he is full, and how far the belly goes, for so many beats of the same effort. */
function watch(effort: number): { breaths: number[]; most: number; in: number; out: number } {
  const breath = new Breath(4),
    h = 1 / 32,
    line: number[] = [];
  for (let k = 0; k < 120 * 32; k++) {
    breath.step(h, effort);
    line.push(breath.now);
  }
  const from = 30 * 32,
    full: number[] = [],
    empty: number[] = [];
  for (let k = from; k < line.length - 1; k++) {
    if (line[k]! > line[k - 1]! && line[k]! >= line[k + 1]!) full.push(k * h);
    if (line[k]! < line[k - 1]! && line[k]! <= line[k + 1]!) empty.push(k * h);
  }
  const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length,
    before = (t: number): number => empty.filter((e) => e < t).at(-1) ?? NaN;
  const taking = full.map((t) => t - before(t)).filter(Number.isFinite),
    breaths = full.slice(1).map((t, k) => t - full[k]!);
  return { breaths, most: Math.max(...line.slice(from)), in: mean(taking), out: mean(breaths) - mean(taking) };
}

test('he breathes quicker and deeper the harder he swims, in slowly and out fast, and no two breaths are alike', () => {
  const calm = watch(0),
    hard = watch(1),
    mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(mean(calm.breaths) > 1.3 * mean(hard.breaths), `${mean(calm.breaths)} and ${mean(hard.breaths)}`);
  assert.ok(hard.most > 1.2 * calm.most);
  assert.ok(calm.in > 1.3 * calm.out, `in ${calm.in}, out ${calm.out}`);
  assert.ok(Math.max(...calm.breaths) / Math.min(...calm.breaths) > 1.05);
});

test('only the belly goes along, with the claws that stand on it: back, head, fin and arms hold still, and nowhere does the skin tear', () => {
  const { breath, position, index, weld, fin, limbs } = readCreature(),
    way = new Float32Array(position.length);
  breath.point.forEach((p, k) => way.set(breath.way.subarray(k * 3, k * 3 + 3), p * 3));
  const size = (p: number): number => Math.hypot(way[p * 3]!, way[p * 3 + 1]!, way[p * 3 + 2]!);
  fin.coat.skin.point.forEach((p, k) => {
    if (fin.coat.skin.r[k]! > -20) assert.ok(size(p) < 0.2, `fin moves by ${size(p)}`);
  });
  // arms hold still; a claw stands on the belly and rides on it as one piece
  for (const { model, skin, swims } of limbs) {
    if (swims !== 'hooks') {
      for (const p of skin.point) assert.equal(size(weld[p]!), 0);
      continue;
    }
    const grown = [...skin.point].filter((_, k) => skin.piece[k]! >= model.pieces - 3 && skin.grown[k]! > 0.95);
    for (const p of grown)
      for (const c of [0, 1, 2]) {
        const apart = way[weld[p]! * 3 + c]! - way[weld[grown[0]!]! * 3 + c]!;
        assert.ok(Math.abs(apart) < 0.01, `${model.name} is drawn apart by ${apart}`);
      }
  }
  for (let p = 0; p < position.length / 3; p++) if (position[p * 3 + 1]! > 230) assert.ok(size(p) < 0.1, `back goes by ${size(p)}`);
  let torn = 0; // two ends of an edge may go differently by a twentieth of its length at most, for a breath of 1 m
  for (let t = 0; t < index.length; t += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ] as const) {
      const p = index[t + a]! * 3,
        q = index[t + b]! * 3,
        long = Math.hypot(position[p]! - position[q]!, position[p + 1]! - position[q + 1]!, position[p + 2]! - position[q + 2]!),
        apart = Math.hypot(way[p]! - way[q]!, way[p + 1]! - way[q + 1]!, way[p + 2]! - way[q + 2]!);
      torn = Math.max(torn, apart / Math.max(long, 2));
    }
  assert.ok(torn < 0.05, `an edge is drawn by ${torn} of its length for a breath of 1 m`);
});
