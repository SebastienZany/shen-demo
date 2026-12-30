/** What contact with the world promises: nothing of him goes into what stands or comes, he never stops with an error, and afterwards he goes on. Reckoned on the skin that is drawn, without world.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Solid, type Vec } from '../src/shen.ts';

const creature = readCreature(),
  L = creature.lengthM;

/** How deep his drawn skin lies in a thing, m: the deepest point, and how many lie deeper than 10 m. */
function inside(shen: Shen, { line, radius }: Solid): { readonly deep: number; readonly many: number } {
  const skin = shen.skin(),
    [a, b = a] = line as readonly [Vec, Vec?],
    u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    square = u[0]! ** 2 + u[1]! ** 2 + u[2]! ** 2;
  let deep = 0,
    many = 0;
  for (let p = 0; p < skin.length; p += 3) {
    const d = [skin[p]! - a[0], skin[p + 1]! - a[1], skin[p + 2]! - a[2]],
      t = square ? Math.min(1, Math.max(0, (d[0]! * u[0]! + d[1]! * u[1]! + d[2]! * u[2]!) / square)) : 0,
      gap = (radius as number) - Math.hypot(d[0]! - t * u[0]!, d[1]! - t * u[1]!, d[2]! - t * u[2]!);
    deep = Math.max(deep, gap);
    if (gap > 10) many++;
  }
  return { deep, many };
}
const post = (x: number, z: number, radius: number): Solid => ({
  line: [
    [x * L, -L, z * L],
    [x * L, L, z * L],
  ],
  radius: radius * L,
});
/** Goes on for so many scaled s; `at` tells what stands where, and is asked before every step. */
function go(shen: Shen, scaled: number, at: (time: number) => Solid, every?: (time: number, thing: Solid) => void): void {
  const { scaledS } = shen;
  for (let k = 0; k < scaled * 32; k++) {
    shen.solids = [at(k / 32)];
    shen.advance(scaledS / 32);
    every?.(k / 32, at((k - (shen.behind / scaledS) * 32) / 32));
  }
}

/** How far any point of one skin lies from the same point of another one, m. */
const farthest = (a: Float32Array, b: Float32Array): number => a.reduce((most, x, k) => Math.max(most, Math.abs(x - b[k]!)), 0);

test('wherever a pillar stands in his way at full pace, he does not swim into it', () => {
  for (const aside of [0, 0.07, 0.13, 0.2]) {
    const shen = new Shen(creature, { lengthM: L, seed: 3 });
    shen.wishes.pace = shen.fullPace;
    shen.advance(8 * shen.scaledS);
    const [x, , z] = shen.place,
      thing = post(x / L + aside, z / L + 0.85, 0.03);
    let deepest = 0;
    go(
      shen,
      7,
      () => thing,
      () => (deepest = Math.max(deepest, inside(shen, thing).deep)),
    );
    assert.ok(deepest < 12, `${deepest.toFixed(1)} m deep in a pillar ${aside} beside him`);
    assert.equal(shen.swimmer.animal.unfinished, 0);
  }
});

test('what comes at the pace of a walk goes through no arm, no fin and no trunk', () => {
  for (const [from, name] of [
    [(t: number) => post(0.05, 0.62 - 0.08 * t, 0.02), 'from ahead'],
    [(t: number) => post(0.45 - 0.05 * t, 0.2, 0.02), 'from the left, at his arms'],
    [(t: number) => post(-0.5 + 0.05 * t, -0.2, 0.02), 'from the right, at his fin'],
    [(t: number): Solid => ({ line: [[0, 0.5 * L - 0.05 * t * L, 0.1 * L]], radius: 0.05 * L }), 'a rock from above'],
  ] as const) {
    const shen = new Shen(creature, { lengthM: L, seed: 4 });
    let many = 0;
    go(shen, 7, from, (_, thing) => (many = Math.max(many, inside(shen, thing).many)));
    assert.ok(many < 40, `${name}: ${many} points of the skin lie more than 10 m deep`);
  }
});

test('what is thrown at him, squeezes him or is put into him costs no error, and afterwards he swims as before', () => {
  for (const [name, at] of [
    ['thrown', (t: number): Solid => ({ line: [[0, 0.1 * L, (1.5 - 1.2 * t) * L]], radius: 0.05 * L })],
    ['put into his trunk', () => post(0, -0.3, 0.03)],
    ['put through his left fin', () => post(0.24, -0.3, 0.004)],
  ] as const) {
    const shen = new Shen(creature, { lengthM: L, seed: 5 });
    shen.advance(shen.scaledS);
    go(shen, 5, at);
    shen.solids = [];
    shen.wishes.pace = 0.8 * shen.fullPace;
    shen.advance(28 * shen.scaledS);
    assert.ok(
      Math.abs(shen.pace / shen.wishes.pace - 1) < 0.15,
      `${name}: afterwards he swims at ${shen.pace / shen.wishes.pace} of what is wished`,
    );
    assert.ok(shen.swimmer.animal.pose.turn[4]! > 0.95, `${name}: he is not upright again`);
  }
  // between two things that close
  const shen = new Shen(creature, { lengthM: L, seed: 6 });
  for (let k = 0; k < 6 * 32; k++) {
    const off = Math.max(0.16, 0.5 - k / 32 / 10);
    shen.solids = [post(off, 0.05, 0.05), post(-off, 0.05, 0.05)];
    shen.advance(shen.scaledS / 32);
  }
  assert.ok(shen.skin().every(Number.isFinite));
});

test('what is put into his trunk and stays there he drifts off, on whatever side it stands', () => {
  for (const x of [0.02, 0.12, -0.08]) {
    const shen = new Shen(creature, { lengthM: L, seed: 5 }),
      thing = post(x, -0.25, 0.03);
    shen.advance(2 * shen.scaledS);
    let fastest = 0;
    go(
      shen,
      8,
      () => thing,
      () => (fastest = Math.max(fastest, Math.hypot(...shen.speed) / shen.fullPace)),
    );
    assert.ok(
      inside(shen, thing).many < 40,
      `at ${x}: ${inside(shen, thing).many} points of his skin lie more than 10 m deep in it after 8 scaled s`,
    );
    assert.ok(fastest < 1.2, `at ${x}: it throws him at ${fastest} of his full pace`);
  }
});

test('what a thing does far off, along itself or away from him moves nothing of him', () => {
  const still = post(0.223, -0.25, 0.02),
    run = (then: (time: number) => readonly Solid[]): Float32Array => {
      const shen = new Shen(creature, { lengthM: L, seed: 5 });
      for (let k = 0; k < 3 * 32; k++) {
        shen.solids = k < 32 ? [still, post(-0.24, -0.25, 0.02)] : then(k / 32 - 1);
        shen.advance(shen.scaledS / 32);
      }
      return shen.skin().slice();
    },
    calm = run(() => [still, post(-0.24, -0.25, 0.02)]),
    long = (low: number, high: number): Solid => ({
      line: [
        [0.223 * L, low * L, -0.25 * L],
        [0.223 * L, high * L, -0.25 * L],
      ],
      radius: 0.02 * L,
    });
  // beside a thing that goes a step is cut now and then, and the thin tips of his limbs show it: of twelve seeds about every other one, by up to 1.4 m
  for (const [name, limit, then] of [
    ['longer at its ends', 0.5, () => [long(-1.4, 1.4), post(-0.24, -0.25, 0.02)]],
    ['sliding along itself', 0.001 * L, (t: number) => [long(-1 + 0.4 * t, 1 + 0.4 * t), post(-0.24, -0.25, 0.02)]],
    ['in another order', 0.5, () => [post(-0.24, -0.25, 0.02), still]],
  ] as const) {
    const skin = run(then);
    let most = 0;
    for (let k = 0; k < skin.length; k++) most = Math.max(most, Math.abs(skin[k]! - calm[k]!));
    assert.ok(most < limit, `${name}: his skin lies ${most} m elsewhere`);
  }
});

test('a thing that goes evenly is felt evenly, however many pictures a second are shown', () => {
  const size = 4,
    run = (rate: number): Float32Array => {
      const shen = new Shen(creature, { lengthM: size, seed: 9 });
      for (let k = 1; k <= 3 * rate; k++) {
        const x = (0.33 - (0.05 * k) / rate / shen.scaledS) * size;
        shen.solids = [
          {
            line: [
              [x, -size, -0.25 * size],
              [x, size, -0.25 * size],
            ],
            radius: 0.03 * size,
          },
        ];
        shen.advance(1 / rate);
      }
      return shen.skin().slice();
    },
    one = run(24);
  for (const rate of [30, 120]) {
    const other = run(rate);
    let most = 0;
    for (let k = 0; k < one.length; k++) most = Math.max(most, Math.abs(other[k]! - one[k]!));
    assert.ok(most < 1e-4 * size, `${rate} pictures: his skin lies ${most} m elsewhere`);
  }
});

test('while something leans on him he finds his balance in every step, and quickly', () => {
  const shen = new Shen(creature, { lengthM: L, seed: 2 }),
    { animal, touch } = shen.swimmer,
    tries: number[] = [];
  let presses = 0;
  // a ball at the pace of a walk, at his left fin
  go(
    shen,
    9,
    (t) => ({ line: [[(0.3 - 0.075 * t) * L, 0, -0.13 * L]], radius: 0.08 * L }),
    () => {
      if (!shen.touches.length) return;
      presses++;
      tries.push(animal.turns);
      // the search is lost when what it looks for changes under its feet: looking up what is near anew may change nothing
      const { world } = touch,
        before = world.sum(animal.pose);
      world.begin(animal.pose, true);
      const after = world.sum(animal.pose);
      assert.ok(Math.abs(after - before) < 1e-12, `looked up anew it is ${after} and not ${before}`);
    },
  );
  assert.ok(presses > 60, `it presses in ${presses} steps only`);
  assert.equal(animal.unfinished, 0);
  const mean = tries.reduce((a, b) => a + b, 0) / tries.length;
  assert.ok(mean < 18 && Math.max(...tries) < 40, `${mean} tries a step, ${Math.max(...tries)} at most`);
});

test('a push gets him under way softly: he does not hop on what pushes him', () => {
  // under his middle: anywhere else he tilts and slides off it, for there is no friction
  const under = -0.25 * L,
    bar = (t: number): Solid => ({
      line: [
        [-L, (-0.2 + 0.08 * t) * L, under],
        [L, (-0.2 + 0.08 * t) * L, under],
      ],
      radius: 0.03 * L,
      id: 'bar',
    });
  for (const seed of [1, 3]) {
    const shen = new Shen(creature, { lengthM: L, seed }),
      speeds: number[] = [];
    shen.advance(2 * shen.scaledS);
    go(shen, 6, bar, () => speeds.push(shen.speed[1] / ((0.08 * L) / shen.scaledS)));
    assert.ok(Math.max(...speeds) < 1.6, `he goes ${Math.max(...speeds)} times as fast as what pushes him`);
    assert.ok(Math.min(...speeds.slice(-32)) > 0.8, `he falls back to ${Math.min(...speeds.slice(-32))} of its speed`);
  }
});

test('saved while a thing pushes him, he goes on to the last bit; a moment that is cut off is refused', () => {
  const shen = new Shen(creature, { lengthM: L, seed: 7 }),
    at = (t: number): Solid => post(0.05, 0.5 - 0.1 * t, 0.02);
  go(shen, 2.5, at);
  const saved = shen.save(),
    on = (): Float32Array => {
      go(shen, 1.5, (t) => at(2.5 + t));
      return shen.skin().slice();
    },
    once = on();
  shen.restore(saved);
  assert.equal(farthest(on(), once), 0, 'his skin lies elsewhere');
  assert.throws(() => shen.restore(saved.slice(1)), RangeError);
  assert.throws(() => shen.restore(saved.slice(0, -1)), RangeError);
});
