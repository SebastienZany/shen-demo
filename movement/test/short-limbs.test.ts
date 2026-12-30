/** His short limbs, claws and tendrils: soft hooks and feelers that move by themselves, each about the form that Huang gave it (../measure/short-limbs.ts, limb-nerve.ts), and neither fold nor crease; and that nothing slim on him stands still. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortLimbs } from '../measure/short-limbs.ts';
import { readSculpture } from '../measure/sculpture.ts';
import { DRAWN, WAYS } from '../src/chain.ts';
import { Coat } from '../src/coat.ts';
import { MODES } from '../src/fin-form.ts';
import { NEAR } from '../src/press.ts';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';
import { dot, plus, unit, type Vec } from '../src/vec.ts';
import { WHIMS } from '../src/whims.ts';

const creature = readCreature(),
  { index, weld } = creature,
  names = shortLimbs.map(({ limb, side }) => `${limb}, ${side}`),
  numbers = names.map((name) => creature.limbs.findIndex(({ model }) => model.name === name));

test('all of them are limbs, and they have the very form that he carved', () => {
  assert.equal(names.length, 23);
  assert.ok(!numbers.includes(-1), `${names.filter((_, i) => numbers[i] === -1).join('; ')}: no such limb`);
  const { position, sculpted } = readSculpture();
  for (const limb of numbers) {
    const { model, skin } = creature.limbs[limb]!;
    assert.ok(skin.point.length > 40, `${model.name} has ${skin.point.length} points`);
    for (const p of skin.point)
      for (let c = 0; c < 3; c++)
        assert.equal(position[p * 3 + c], sculpted[p * 3 + c], `${model.name}: point ${p} is not where he carved it`);
  }
});

/** So far around a place its skin is looked at, m; on flat skin that is a full disk, and at the tip of a slim thing no more than so much of one. */
const AROUND_M = 40,
  SLIM = 0.45;
/** What is the end of something for so many m around is no wart on it; and that end lies in the last part of a limb. */
const ENDS_M = 20,
  LAST = 0.85;

test('whatever slim sticks out of him is the end of a limb', () => {
  const at = new Shen(creature, { begins: 'sculpture' }).skin(),
    apart = (p: number, q: number): number =>
      Math.hypot(at[p * 3]! - at[q * 3]!, at[p * 3 + 1]! - at[q * 3 + 1]!, at[p * 3 + 2]! - at[q * 3 + 2]!),
    near = Array.from({ length: weld.length }, () => new Map<number, number>()),
    area = new Float64Array(weld.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [weld[index[t]!]!, weld[index[t + 1]!]!, weld[index[t + 2]!]!],
      [x, y, z] = [apart(a, b), apart(b, c), apart(c, a)],
      half = (x + y + z) / 2,
      third = Math.sqrt(Math.max(0, half * (half - x) * (half - y) * (half - z))) / 3;
    for (const p of [a, b, c]) area[p]! += third;
    for (const [p, q, long] of [
      [a, b, x],
      [b, c, y],
      [c, a, z],
    ] as const) {
      near[p]!.set(q, long);
      near[q]!.set(p, long);
    }
  }
  /** How far the skin around these places is from them, as far as `farM`. */
  const within = (from: Iterable<number>, farM: number, goes = (_: number): boolean => true): Map<number, number> => {
    const far = new Map([...from].map((p) => [p, 0]));
    let front = new Set(far.keys());
    while (front.size) {
      const next = new Set<number>();
      for (const p of front)
        for (const [q, long] of near[p]!) {
          const to = far.get(p)! + long;
          if (to > farM || to >= (far.get(q) ?? Infinity) || !goes(q)) continue;
          far.set(q, to);
          next.add(q);
        }
      front = next;
    }
    return far;
  };
  const isSlim = (p: number): boolean => {
    let all = 0;
    for (const q of within([p], AROUND_M).keys()) all += area[q]!;
    return all < SLIM * Math.PI * AROUND_M ** 2;
  };
  // on every limb: whatever ends there, ends it
  const owned = new Set<number>();
  for (const { model, skin } of creature.limbs) {
    const along = new Map([...skin.point].map((p, i) => [weld[p]!, (skin.piece[i]! + skin.along[i]!) / model.pieces])),
      seam = [...along.keys()].filter((p) => [...near[p]!.keys()].some((q) => !along.has(q))),
      far = within(seam, Infinity, (p) => along.has(p));
    for (const p of along.keys()) owned.add(p);
    for (const [p, long] of far) {
      if ([...near[p]!.keys()].some((q) => (far.get(q) ?? 0) > long)) continue;
      if (long < ENDS_M || [...within([p], ENDS_M).keys()].some((q) => (far.get(q) ?? 0) > long) || !isSlim(p)) continue;
      assert.ok(
        along.get(p)! > LAST,
        `on ${model.name} something ends at ${at.slice(p * 3, p * 3 + 3).join(', ')}, at ${along.get(p)!.toFixed(2)} of its length`,
      );
    }
  }
  // and beside them nothing slim is left
  for (let p = 0; p < weld.length; p++)
    if (weld[p] === p && near[p]!.size && !owned.has(p))
      assert.ok(!isSlim(p), `slim, and no limb: the skin at ${at.slice(p * 3, p * 3 + 3).join(', ')}`);
});

/** Where the tip of a limb is, told from its root and in the axes of its first piece, so that it says nothing of how the head stands; lengths. */
function tipOf(shen: Shen, limb: number): Vec {
  const { points, axes } = shen.swimmer.limbs[limb]!,
    off = [0, 1, 2].map((c) => points[points.length - 3 + c]! - points[c]!);
  return [0, 1, 2].map((k) => off[0]! * axes[k]! + off[1]! * axes[3 + k]! + off[2]! * axes[6 + k]!) as unknown as Vec;
}
/** How many degrees the way of a limb at its tip is turned away from that at its root. */
function foldOf(shen: Shen, limb: number): number {
  const { axes, model } = shen.swimmer.limbs[limb]!,
    tip = (model.pieces - 1) * 9;
  return (
    (Math.acos(Math.max(-1, Math.min(1, axes[2]! * axes[tip + 2]! + axes[5]! * axes[tip + 5]! + axes[8]! * axes[tip + 8]!))) * 180) /
    Math.PI
  );
}
/** For every limb how far its tip goes from one end of its way to the other, against its length, how many degrees it lies off the way it was carved in the mean, and how far it folds at most. */
function goes(shen: Shen): readonly { readonly name: string; readonly far: number; readonly off: number; readonly folds: number }[] {
  const all = creature.limbs.map((_, k) => k),
    rows = all.map((): Vec[] => []),
    folds = all.map(() => 0),
    carved = new Shen(creature, { begins: 'sculpture' });
  shen.advance(8 * shen.scaledS);
  for (let k = 0; k < 80; k++) {
    shen.advance(shen.scaledS / 2);
    for (const limb of all) {
      rows[limb]!.push(tipOf(shen, limb));
      folds[limb] = Math.max(folds[limb]!, foldOf(shen, limb));
    }
  }
  return rows.map((row, limb) => {
    const { name, length } = creature.limbs[limb]!.model,
      mean = [0, 1, 2].map((c) => row.reduce((sum, at) => sum + at[c]!, 0) / row.length) as unknown as Vec,
      far = row.reduce((most, a) => row.reduce((m, b) => Math.max(m, Math.hypot(...plus(a, b, -1))), most), 0),
      off = (Math.acos(Math.min(1, dot(unit(mean), unit(tipOf(carved, limb))))) * 180) / Math.PI;
    return { name, far: far / length.reduce((a, b) => a + b, 0), off, folds: folds[limb]! };
  });
}

test('every limb moves by itself, clearly but not wildly, whether he hangs or swims; the short ones about the form in which they were carved, and none folds back upon itself', () => {
  for (const pace of [0, 0.7]) {
    const shen = new Shen(creature, { seed: 5 });
    shen.wishes.pace = pace * shen.fullPace;
    goes(shen).forEach(({ name, far, off, folds }, limb) => {
      const told = `at ${pace} of his full pace the tip of ${name} goes ${(100 * far).toFixed(0)} % of its length from end to end, ${off.toFixed(0)} degrees off its carved way`;
      assert.ok(far > 0.35 && far < 1.6, told);
      if (!numbers.includes(limb)) return;
      assert.ok(off < 45, told);
      assert.ok(folds < 150, `at ${pace} of his full pace ${name} folds by ${folds.toFixed(0)} degrees`);
    });
  }
});

/** An edge shorter than so, m, says nothing of a crease; one that is bent by so many degrees more than he carved it is one. */
const [EDGE_M, CREASED] = [0.6, 35];

test('a bend goes over their skin evenly, right from the root on: none that flesh can take leaves a crease', () => {
  const triangles = Uint32Array.from(index, (p) => weld[p]!),
    normalOf = (at: Float32Array, t: number): Vec => {
      const [a, b, c] = [0, 1, 2].map((k): Vec => [0, 1, 2].map((x) => at[triangles[t + k]! * 3 + x]!) as unknown as Vec) as [
          Vec,
          Vec,
          Vec,
        ],
        [u, v] = [plus(b, a, -1), plus(c, a, -1)];
      return unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    },
    /** The two faces at every edge of his skin that one of them has a share in. */
    edges = numbers.map((limb) => {
      const its = new Set([...creature.limbs[limb]!.skin.point].map((p) => weld[p]!)),
        faces = new Map<string, number[]>();
      for (let t = 0; t < triangles.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const [p, q] = [triangles[t + e]!, triangles[t + ((e + 1) % 3)]!];
          if (!its.has(p) || !its.has(q)) continue;
          const key = `${Math.min(p, q)} ${Math.max(p, q)}`;
          faces.set(key, [...(faces.get(key) ?? []), t]);
        }
      return [...faces]
        .filter(([, two]) => two.length === 2)
        .map(([key, two]) => ({ ends: key.split(' ').map(Number) as [number, number], faces: two as [number, number] }));
    }),
    coat = new Coat(creature),
    fin = new Float64Array(creature.fin.model.knots * MODES),
    still = creature.limbs.map(({ model }) => new Float64Array(model.knots * WAYS)),
    lay = (limbs: readonly Float64Array[]): Float32Array => coat.lay(fin, limbs, [0, 0, 0], [0, 0, 0, 0, 0, 0, 1]).slice(),
    rest = lay(still),
    sharp = (at: Float32Array, [s, t]: readonly [number, number]): number =>
      (Math.acos(Math.max(-1, Math.min(1, dot(normalOf(at, s), normalOf(at, t))))) * 180) / Math.PI;
  // every limb is bent as far as a common gesture bends flesh, to four sides, and drawn a little long
  for (const [way, side] of [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
  ] as const) {
    const now = lay(
      creature.limbs.map(({ model }) => {
        const u = new Float64Array(model.knots * WAYS);
        for (let k = 0; k < model.knots; k++) {
          u[k * WAYS + way] = (side * 0.15) / model.radius[Math.min(model.pieces - 1, Math.round((k / (model.knots - 1)) * model.pieces))]!;
          u[k * WAYS + DRAWN] = 0.05;
        }
        return u;
      }),
    );
    numbers.forEach((_, i) => {
      const creased = edges[i]!.reduce((sum, { ends: [p, q], faces }) => {
        const long = Math.hypot(now[p * 3]! - now[q * 3]!, now[p * 3 + 1]! - now[q * 3 + 1]!, now[p * 3 + 2]! - now[q * 3 + 2]!);
        return long > EDGE_M && sharp(now, faces) - sharp(rest, faces) > CREASED ? sum + long : sum;
      }, 0);
      assert.ok(creased < 10, `${names[i]}, bent about its axis ${way} by ${side}: ${creased.toFixed(0)} m of creases`);
    });
  }
});

test('whoever wants other habits gives them, kind by kind, and a wrong word is named', () => {
  const [common, calm] = [undefined, { hooks: { curls: 0.03 } }].map((habits) => goes(new Shen(creature, { seed: 5, habits })));
  common!.forEach(({ name, far }, limb) => {
    const { swims } = creature.limbs[limb]!,
      share = calm![limb]!.far / far;
    assert.ok(swims === 'hooks' ? share < 0.85 : Math.abs(share - 1) < 0.35, `${name} goes ${share.toFixed(2)} times as far`);
  });
  assert.throws(() => new Shen(creature, { habits: { claws: {} } as never }), /no kind of limb in habits, "claws", only ahead, hooks/);
  assert.throws(() => new Shen(creature, { habits: { hooks: { curl: 1 } as never } }), /no part of the habit of hooks, "curl"/);
  assert.throws(() => new Shen(creature, { habits: { hooks: { waves: [1, NaN] } } }), /habits\.hooks\.waves\[1\] is NaN/);
});

test('the fin swings past them: it brushes none of them more than now and then, however hard he swims', () => {
  const shen = new Shen(creature, { seed: 5 }),
    brushed = new Map<number, number>(),
    steps = 24 * 20;
  shen.wishes.pace = shen.fullPace;
  shen.advance(6 * shen.scaledS);
  for (let step = 0; step < steps; step++) {
    shen.advance(shen.scaledS / 24);
    for (const limb of new Set(shen.swimmer.touch.besideFins.filter(({ gap }) => gap < 0.8 * NEAR).map((near) => near.limb)))
      brushed.set(limb, (brushed.get(limb) ?? 0) + 1);
  }
  for (const [limb, times] of brushed)
    assert.ok(
      times < 0.03 * steps,
      `the fin presses on ${creature.limbs[limb]!.model.name} in ${((100 * times) / steps).toFixed(0)} % of all steps`,
    );
});

test('without the whim the short ones come to rest, but for what the stream does', () => {
  const [still, common] = [0, 1].map((curls) => {
    const shen = new Shen(creature, { seed: 5 });
    shen.whims = { ...WHIMS, curls };
    return goes(shen);
  });
  for (const limb of numbers) {
    const { name, far } = still![limb]!;
    assert.ok(far < 0.35 * common![limb]!.far, `hanging ${name} goes ${far} without and ${common![limb]!.far} with it`);
  }
});
