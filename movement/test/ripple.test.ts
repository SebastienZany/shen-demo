/** The edge of the fin has to read as one even, travelling sine wave, all the way round him, and nothing of it may stand still or swell. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { bentAt } from '../src/fin-form.ts';
import { Hem } from '../src/hem.ts';
import { readCreature } from '../src/read-creature.ts';
import { Nerve, RIPPLE } from '../src/nerve.ts';
import { Shen } from '../src/shen.ts';
import { Swimmer } from '../src/swimmer.ts';
import { STILL } from '../src/water.ts';

const creature = readCreature(),
  { along, tail, stations } = creature.fin.model,
  STEPS = 32,
  FROM = 8,
  BEATS = 4,
  even = { ...RIPPLE, beatsDiffer: 0, crestsDiffer: 0 };

test('one even sine explains how the rim stands on both sides, from behind the neck to the tail', () => {
  const shen = new Swimmer(creature, { nerves: [new Nerve(even), new Nerve(even)] }),
    rows: number[][] = [];
  for (let step = 0; step < (FROM + BEATS) * STEPS; step++) {
    shen.step(1 / STEPS, { drives: [1, 1], gas: 0, trim: [0, 0] }, STILL);
    if (step >= FROM * STEPS)
      rows.push(
        Array.from({ length: stations }, (_, q) => {
          const [turn, curl] = bentAt(shen.fin.model, shen.fin.u, q);
          return turn + curl;
        }),
      );
  }
  const count = rows.length;
  for (const side of ['left', 'right']) {
    /** From its neck to the tail, 0 to 1. */
    const at = (q: number): number => (side === 'left' ? along[q]! / tail : (1 - along[q]!) / (1 - tail)),
      places = [...along.keys()].filter((q) => at(q) > 0.15 && at(q) < 0.9).sort((a, b) => at(a) - at(b)),
      swings = places.map((q) => {
        const line = rows.map((row) => row[q]!),
          mean = line.reduce((a, b) => a + b, 0) / count;
        let c = 0,
          d = 0,
          all = 0;
        line.forEach((x, n) => {
          const a = (2 * Math.PI * n) / STEPS;
          c += ((x - mean) * Math.cos(a) * 2) / count;
          d += ((x - mean) * Math.sin(a) * 2) / count;
          all += (x - mean) ** 2 / count;
        });
        return { q, high: Math.hypot(c, d), late: Math.atan2(d, c), sine: (c * c + d * d) / 2 / all };
      });
    for (const { q, sine } of swings) assert.ok(sine > 0.96, `${side}, at ${at(q).toFixed(2)}: ${(sine * 100).toFixed(0)} % sine`);
    const highs = swings.map(({ high }) => high).sort((a, b) => a - b);
    assert.ok(highs.at(-1)! / highs[0]! < 1.6, `${side} it swings from ${highs[0]!.toFixed(2)} to ${highs.at(-1)!.toFixed(2)} rad`);
    // the delay grows evenly
    let waves = 0;
    for (let j = 1; j < swings.length; j++) {
      const step = swings[j]!.late - swings[j - 1]!.late;
      waves += (step - 2 * Math.PI * Math.round(step / 2 / Math.PI)) / 2 / Math.PI;
    }
    const long = at(swings.at(-1)!.q) - at(swings[0]!.q);
    assert.ok(Math.abs(Math.abs(waves) / long - RIPPLE.waves) < 0.15, `${side}: ${(Math.abs(waves) / long).toFixed(2)} waves`);
  }
});

/** The skin of the fin over two beats in full swim, in the axes of the trunk, m of the sculpture. */
const frames: Float32Array[] = [];
before(() => {
  const L = creature.lengthM,
    shen = new Shen(creature, { lengthM: L, seed: 3 }),
    PICTURES = 48;
  shen.ripple = even;
  shen.wishes.pace = shen.fullPace;
  shen.advance(10 * shen.scaledS);
  for (let n = 0; n < PICTURES; n++) {
    shen.advance((2 * shen.scaledS) / PICTURES);
    const world = shen.skin(shen.place),
      [x, y, z, w] = shen.turn,
      out = new Float32Array(world.length);
    for (let p = 0; p < world.length; p += 3) {
      // back into his own axes
      const [a, b, c] = [world[p]!, world[p + 1]!, world[p + 2]!],
        [u, v, t] = [2 * (z * b - y * c), 2 * (x * c - z * a), 2 * (y * a - x * b)];
      out.set([a + w * u + (z * v - y * t), b + w * v + (x * t - z * u), c + w * t + (y * u - x * v)], p);
    }
    frames.push(out);
  }
});

test('the edge swings about as far everywhere, and at the tail it does not stand still', () => {
  const { skin, tailM, beginM, endM } = creature.fin.coat,
    swingAt = (s: number): number => {
      const near = [...skin.point.keys()].filter((k) => Math.abs(skin.s[k]! - s) < 10),
        far = Math.max(...near.map((k) => skin.r[k]!)),
        rim = near.filter((k) => skin.r[k]! > far - 12),
        heights = frames.map((places) => rim.reduce((sum, k) => sum + places[skin.point[k]! * 3 + 1]!, 0) / rim.length);
      return Math.max(...heights) - Math.min(...heights);
    },
    first = beginM + 160,
    last = endM - 160,
    swings = Array.from({ length: 40 }, (_, k) => ({ s: first + (k * (last - first)) / 39, high: 0 })).map(({ s }) => ({
      s,
      high: swingAt(s),
    })),
    usual = swings.map(({ high }) => high).sort((a, b) => a - b)[20]!;
  for (const { s, high } of swings)
    assert.ok(
      high > 0.75 * usual && high < 1.7 * usual,
      `at ${s.toFixed(0)} m the edge swings by ${high.toFixed(0)} m, elsewhere by ${usual.toFixed(0)}`,
    );
  assert.ok(swingAt(tailM) > usual, `the tail swings by ${swingAt(tailM).toFixed(0)} m, the edge elsewhere by ${usual.toFixed(0)}`);
});

test('when both sides beat against each other their ripples still go over into each other at the tail without a step', () => {
  const hem = new Hem([new Nerve(even), new Nerve(even)], tail),
    APART = 0.005,
    /** The most by which the edge stands differently at two places so far apart, rad. */
    steepest = (from: number, to: number): number => {
      let most = 0;
      for (let x = from; x < to; x += APART) {
        const [a, b] = [hem.shapeAt(x), hem.shapeAt(x + APART)];
        most = Math.max(most, Math.abs(a[0] + a[1] - b[0] - b[1]));
      }
      return most;
    };
  let [flank, round] = [0, 0];
  for (let step = 0; step < 6 * STEPS; step++) {
    hem.step(1 / STEPS, [1, -1]);
    flank = Math.max(flank, steepest(tail / 2, tail - 0.15));
    round = Math.max(round, steepest(tail - 0.1, tail + 0.1));
  }
  assert.ok(
    round < 1.3 * flank,
    `round the tail the edge is up to ${(round / flank).toFixed(2)} times as steep as a ripple is on the flank`,
  );
});

test('the fin waves, and his body beside it stands still with all that is carved on it', () => {
  const { fin, limbs, breath, neck, eyes, position } = creature,
    out = new Float32Array(position.length / 3).fill(-1),
    goes = new Uint8Array(out.length);
  fin.coat.skin.point.forEach((p, k) => {
    out[p] = fin.coat.skin.r[k]!;
  });
  for (const { point } of [breath, neck, ...eyes, ...limbs.map(({ skin }) => skin)]) for (const p of point) goes[p] = 1;
  let [most, points] = [0, 0];
  for (let p = 0; p < out.length; p++) {
    if (goes[p] || out[p]! > 0) continue;
    points++;
    for (const places of frames) most = Math.max(most, Math.hypot(...[0, 1, 2].map((c) => places[p * 3 + c]! - frames[0]![p * 3 + c]!)));
  }
  assert.ok(points > 10000, `only ${points} points of his body are looked at`);
  assert.ok(most < 0.1, `a place on his body goes ${most.toFixed(2)} m with the fin, on 1,640`);
});
