/** The skin of the whiskers, where a few long faces lie folded over each other: what he formed there is read off them, and nothing is folded any more. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CaughtLimb, STEPS } from '../measure/caught.ts';
import { openedOut } from '../measure/flat-map.ts';
import { readParts, sculptureOf } from '../measure/sculpture.ts';
import { Around, cleaned } from '../measure/thin-forms.ts';
import { unpackFine } from '../src/fine-skin.ts';
import { readCreature } from '../src/read-creature.ts';
import { readFileSync } from 'node:fs';
import type { Vec } from '../src/vec.ts';

const TURN = 2 * Math.PI,
  apart = (a: number, b: number): number => Math.abs(a - b - TURN * Math.round((a - b) / TURN));

test('the line through a curled limb is smooth: every place on it is told there and back, and no ring of skin is pinched', () => {
  // three quarters of a circle, 60 m wide, and the skin 25 m off its middle: outside it is longer by 25 / 60 all along, inside shorter
  const wide = 60,
    thick = 25,
    nodes = Array.from({ length: STEPS + 1 }, (_, k): Vec => {
      const a = (k / STEPS) * 4.7;
      return [wide * Math.cos(a), wide * Math.sin(a), 0];
    }),
    limb = new CaughtLimb(nodes),
    lies = new Float64Array(3),
    alongAt = (a: number, far: number): number => {
      limb.lies((wide + far) * Math.cos(a), (wide + far) * Math.sin(a), 0, lies);
      return lies[0]!;
    };
  for (const far of [thick, -thick]) {
    const steps = Array.from({ length: 400 }, (_, k) => alongAt(0.2 + (k + 1) * 0.01, far) - alongAt(0.2 + k * 0.01, far));
    assert.ok(
      Math.max(...steps) / Math.min(...steps) < 1.01,
      `equal pieces of its skin count for ${Math.min(...steps)} to ${Math.max(...steps)} m of the line`,
    );
  }
  for (let k = 0; k < 200; k++) {
    const told = [(k / 200) * limb.longM * 1.1 - 5, k, 1 + (k % 30)] as const,
      place = limb.place(...told);
    limb.lies(...place, lies);
    const back = limb.place(lies[0]!, lies[1]!, lies[2]!);
    assert.ok(Math.hypot(...back.map((x, c) => x - place[c]!)) < 1e-9);
  }
});

/** A straight tube along z, 200 m long, with four ribs along it, told by long narrow faces; some of its points are pulled aside so far that the faces lie folded over their neighbors. */
function ribbed(folds: number): { readonly limb: CaughtLimb; readonly around: Around; readonly far: (angle: number) => number } {
  const far = (angle: number): number => 20 + 2 * Math.cos(4 * angle),
    limb = new CaughtLimb(Array.from({ length: STEPS + 1 }, (_, k): Vec => [0, 0, (k * 200) / STEPS])),
    AROUND = 90,
    // the outermost rings are close to each other, those between 20 m apart
    rings = [0, 2, 4, 6, 26, 46, 66, 86, 106, 126, 146, 166, 186, 188, 190, 192, 200],
    points: number[] = [],
    faces: number[] = [];
  rings.forEach((z, r) => {
    for (let k = 0; k < AROUND; k++) {
      const pulled = r > 5 && r < 11 && (k * 7 + r * 13) % 17 === 0 ? folds : 0,
        angle = ((k + pulled) / AROUND) * TURN;
      points.push(...limb.place(z, angle, far(angle)));
    }
  });
  for (let r = 0; r + 1 < rings.length; r++)
    for (let k = 0; k < AROUND; k++) {
      const [a, b, c, d] = [r * AROUND + k, r * AROUND + ((k + 1) % AROUND), (r + 1) * AROUND + ((k + 1) % AROUND), (r + 1) * AROUND + k];
      faces.push(a, b, c, a, c, d);
    }
  const own = Array.from({ length: points.length / 3 }, (_, k) => k),
    skin = new Float64Array(points.length);
  own.forEach((p) => {
    limb.lies(points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!, skin.subarray(p * 3, p * 3 + 3));
  });
  limb.measure(skin);
  return { limb, around: new Around(limb, points, own, skin, faces), far };
}

test('a form told by folded faces is read off them: every fold cancels out', () => {
  for (const folds of [0, 2.4]) {
    const { around, far } = ribbed(folds);
    // from where the long faces begin to where the form closes to its tip
    assert.ok(around.stretch && around.stretch[0] <= 8 && around.stretch[1] >= 165, `its skin is made anew from ${String(around.stretch)}`);
    let most = 0;
    for (let s = 10; s < 165; s += 7)
      for (let k = 0; k < 100; k++) most = Math.max(most, Math.abs(around.far(s, (k / 100) * TURN) - far((k / 100) * TURN)));
    assert.ok(most < (folds ? 0.7 : 0.1), `with points pulled aside by ${folds} faces it is off by up to ${most.toFixed(2)} m`);
  }
});

test('what lies folded or wound about a form goes back to where its flat layout has it, across the seam as well', () => {
  const [M, L, R] = [24, 30, 15],
    step = (TURN * R) / M,
    faces: [number, number, number][] = [],
    seats: [number, number, number][] = [],
    layout: number[] = [],
    id = (r: number, k: number): number => r * M + (k % M),
    seat = (r: number, k: number): number => r * (M + 1) + k,
    shift = (k: number): number => 0.3 * (k % 2);
  for (let r = 0; r <= L; r++)
    for (let k = 0; k <= M; k++) {
      const [x, y] = [(r + shift(k)) * step, k * step];
      layout.push((0.8 * x - 0.6 * y) / 1781, (0.6 * x + 0.8 * y) / 1781);
    }
  for (let r = 0; r < L; r++)
    for (let k = 0; k < M; k++) {
      faces.push([id(r, k), id(r, k + 1), id(r + 1, k)], [id(r, k + 1), id(r + 1, k + 1), id(r + 1, k)]);
      seats.push([seat(r, k), seat(r, k + 1), seat(r + 1, k)], [seat(r, k + 1), seat(r + 1, k + 1), seat(r + 1, k)]);
    }
  // it closes to a tip
  const tip = (L + 1) * M,
    [topX, topY] = [(L + 3) * step, (M / 2) * step];
  layout.push((0.8 * topX - 0.6 * topY) / 1781, (0.6 * topX + 0.8 * topY) / 1781);
  for (let k = 0; k < M; k++) {
    faces.push([id(L, k), id(L, k + 1), tip]);
    seats.push([seat(L, k), seat(L, k + 1), (L + 1) * (M + 1)]);
  }
  const right = Float64Array.from({ length: (tip + 1) * 3 }, (_, i) => {
      const [r, k] = [Math.floor(i / 3 / M), Math.floor(i / 3) % M];
      return i % 3 === 0 ? (r > L ? L + 3 : r + shift(k)) * step : i % 3 === 1 ? (k / M) * TURN : r > L ? 0 : R;
    }),
    /** A few places beside each other, and a whole ring wound about the form. */
    spoiled = [(r: number, k: number): boolean => r > 9 && r < 13 && k > 20, (r: number): boolean => r > 12 && r < 16];
  for (const is of spoiled) {
    const lies = right.slice();
    for (let r = 0; r <= L; r++)
      for (let k = 0; k < M; k++)
        if (is(r, k)) {
          lies[id(r, k) * 3]! += 8 * Math.sin(r * 7 + k * 5);
          lies[id(r, k) * 3 + 1]! += 2.5 * Math.cos(k * 3 + r);
        }
    const { moved, left } = openedOut({ faces, seats, layout, lies, size: 1781 }, (i) => i >= M && i < (L - 2) * M);
    assert.ok(moved.size > 0 && left === 0, `${left} triangles still lie wrong`);
    for (let i = 0; i < lies.length; i += 3)
      assert.ok(Math.abs(lies[i]! - right[i]!) < 1e-5 && apart(lies[i + 1]!, right[i + 1]!) < 1e-6, `point ${i / 3} is off`);
  }
});

/** Edges between two faces that meet by more than so many degrees, among the points that `may`. */
function sharp(points: ArrayLike<number>, triangles: ArrayLike<number>, may: (p: number) => boolean, degrees: number): number {
  const count = points.length / 3,
    looks = new Map<number, readonly number[]>(),
    first = new Map<number, number>();
  let many = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!] as const;
    if (!may(a) || !may(b) || !may(c) || a === b || b === c || a === c) continue;
    const [u, v] = [b, c].map((q) => [0, 1, 2].map((k) => points[q * 3 + k]! - points[a * 3 + k]!)) as [number[], number[]],
      n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!],
      size = Math.hypot(...n);
    if (size < 1e-4) continue;
    looks.set(
      t,
      n.map((x) => x / size),
    );
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = Math.min(p, q) * count + Math.max(p, q),
        other = first.get(key);
      if (other === undefined) first.set(key, t);
      else if (looks.get(other)!.reduce((sum, x, k) => sum + x * looks.get(t)![k]!, 0) < Math.cos((degrees * Math.PI) / 180)) many++;
    }
  }
  return many;
}

test('the whiskers of his lighter file come out without folds, and nothing else of it is touched', () => {
  const his = readParts('body'),
    { triangles, shareOf } = sculptureOf(his),
    { his: clean, said } = cleaned(his),
    whisker = shareOf(/whisker_\d+_/),
    count = (points: ArrayLike<number>): number => sharp(points, triangles, (p) => whisker[p]! > 0.05, 60),
    [before, after] = [count(his.position), count(clean.position)];
  assert.ok(said.filter((line) => line.startsWith('whisker') && line.includes('a clean skin')).length === 2, said.join('\n'));
  // without his fine original less can be told: the rest of the folds goes with that, see below
  assert.ok(before > 300 && after < 0.85 * before, `${before} sharp folds before and ${after} after`);
  for (let p = 0; p < whisker.length; p++)
    if (!whisker[p]) for (let c = 0; c < 3; c++) assert.equal(clean.position[p * 3 + c], his.position[p * 3 + c]);
});

test('on the relaxed body and on the finest skin that come along no face of whiskers and foremost claws is folded over its neighbor', () => {
  const { limbs, position, index, weld } = readCreature(),
    triangles = index.map((p) => weld[p]!),
    fine = unpackFine(new Uint8Array(readFileSync(new URL('../data/fine.bin', import.meta.url)))),
    places = Float64Array.from(fine.place, (x, k) => fine.low[k % 3]! + (x / 65535) * fine.size),
    /** The skin of these limbs from one share of their length to another. */
    skinOf = (form: string, from: number, to: number): Uint8Array => {
      const own = new Uint8Array(position.length / 3);
      for (const { model, skin } of limbs)
        if (model.name.startsWith(form))
          skin.point.forEach((p, k) => {
            const along = (skin.piece[k]! + skin.along[k]!) / model.pieces;
            if (along > from && along < to) own[weld[p]!] = 1;
          });
      return own;
    },
    finest = (own: Uint8Array, degrees: number): number =>
      sharp(places, fine.faces, (p) => [0, 1, 2].every((e) => own[triangles[fine.triangle[p]! * 3 + e]!]), degrees);
  // from where the form has grown out of the body to where its tip begins to hook, which stays as he made it
  for (const form of ['whisker', 'claw1']) {
    const isNew = skinOf(form, 0.15, 0.85);
    assert.ok(isNew.reduce((sum, x) => sum + x, 0) > 500);
    assert.equal(finest(isNew, 60), 0, `edges of the finest skin of ${form} bend by more than 60 degrees`);
  }
  // the lighter skin of the claws stays as he has it: the finest one hides it
  const whiskers = skinOf('whisker', 0.15, 0.85),
    coarse = sharp(position, triangles, (p) => Boolean(whiskers[p]), 60);
  assert.ok(coarse <= 12, `${coarse} edges of the relaxed body bend by more than 60 degrees`);
});
