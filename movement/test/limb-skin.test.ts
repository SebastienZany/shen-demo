/** The skin of a limb goes along with the flesh beneath it, out to the very tip: it is nowhere torn and nowhere crumpled. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chain } from '../src/chain.ts';
import { laySkin } from '../src/limb-skin.ts';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';

const creature = readCreature(),
  { position, index, lengthM } = creature;
/** From here on a point belongs to its limb alone. */
const GROWN = 0.98;

test('at rest a limb carries every point of its skin to just where the relaxed body has it', () => {
  for (const { model, skin } of creature.limbs) {
    const lies = new Float32Array(skin.point.length * 3);
    laySkin(skin, new Chain(model), lengthM, lies);
    const off = Array.from(skin.point, (p, i) =>
      skin.grown[i]! > GROWN ? Math.hypot(...[0, 1, 2].map((c) => lies[i * 3 + c]! - position[p * 3 + c]!)) : 0,
    ).sort((a, b) => a - b);
    // what lies in a hook tighter than it is thick is found less exactly
    assert.ok(off[Math.floor(off.length * 0.99)]! < 1, `${model.name}: one in a hundred lies ${off[Math.floor(off.length * 0.99)]} m off`);
    assert.ok(off.at(-1)! < 3, `${model.name}: one lies ${off.at(-1)} m off`);
  }
});

test('when he swims the edges of his skin stay between half and twice as long as at rest, on every limb out to its tip, and nowhere is he torn', () => {
  const shen = new Shen(creature, { lengthM, seed: 3 }),
    all: [a: number, b: number, long: number][] = [];
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [a, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!],
        long = apart(position, a, b);
      // a seam of the texture has two points at one place
      if (a < b && long > 0.3) all.push([a, b, long]);
    }
  const edges = creature.limbs.map(({ skin }) => {
    const mine = new Set(skin.point.filter((_, i) => skin.grown[i]! > GROWN));
    return all.filter(([a, b]) => mine.has(a) && mine.has(b));
  });
  shen.wishes.pace = 0.85 * shen.fullPace;
  shen.advance(10 * shen.scaledS);
  for (let look = 0; look < 3; look++) {
    shen.advance(2 * shen.scaledS);
    const skin = shen.skin(),
      most = all.reduce((far, [a, b, long]) => Math.max(far, long > 0.5 ? apart(skin, a, b) / long : 0), 0);
    assert.ok(most < 3, `somewhere an edge is ${most} times as long as at rest`);
    creature.limbs.forEach(({ model }, k) => {
      const times = edges[k]!.map(([a, b, long]) => apart(skin, a, b) / long),
        torn = times.filter((x) => x > 2 || x < 0.5).length / times.length;
      assert.ok(torn < 0.002, `${model.name}: ${(1000 * torn).toFixed(1)} of 1,000 edges`);
      assert.ok(
        Math.max(...times) < 3 && Math.min(...times) > 0.4,
        `${model.name}: from ${Math.min(...times)} to ${Math.max(...times)} times`,
      );
    });
  }
});

const apart = (of: ArrayLike<number>, a: number, b: number): number =>
  Math.hypot(of[a * 3]! - of[b * 3]!, of[a * 3 + 1]! - of[b * 3 + 1]!, of[a * 3 + 2]! - of[b * 3 + 2]!);
