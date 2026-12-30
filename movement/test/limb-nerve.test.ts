/** What his limbs do by themselves: as he moves they wind as they do in the moment in which Huang caught him, and out of that moment they go on (limb-nerve.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACROSS } from '../src/fin-form.ts';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';
import { cross, dot, plus, unit, type Vec } from '../src/vec.ts';

const creature = readCreature(),
  /** The middle line of a limb is looked at in so many pieces, behind the part of it that has not grown out of him yet. */
  PIECES = 15,
  ROOT = 0.15;

interface Winds {
  /** How far the middle line turns all in all, and how far that has turned it in the end, rad. */
  readonly turns: number;
  readonly inTheEnd: number;
  /** Whether it curves alike at two places a third of it apart, 1, or the other way round, -1. */
  readonly alike: number;
}
/** What one sees of some of his limbs, in the mean. */
function winds(shen: Shen, like: RegExp): Winds {
  const seen = shen.swimmer.limbs.filter((_, k) => like.test(shen.limbs[k]!)).map(({ points }) => windsOf(points));
  return meanOf(seen);
}
function windsOf(points: Float64Array): Winds {
  const last = points.length / 3 - 1,
    at = (share: number): Vec => {
      const x = last * (ROOT + share * (1 - ROOT)),
        i = Math.min(last - 1, Math.floor(x)),
        place = (q: number): Vec => [points[q * 3]!, points[q * 3 + 1]!, points[q * 3 + 2]!];
      return plus(place(i), plus(place(i + 1), place(i), -1), x - i);
    },
    line = Array.from({ length: PIECES + 1 }, (_, k) => at(k / PIECES)),
    ways = line.slice(1).map((end, k) => unit(plus(end, line[k]!, -1))),
    angle = (a: Vec, b: Vec): number => Math.acos(Math.min(1, dot(a, b))),
    curls = ways.slice(1).map((way, k) => cross(ways[k]!, way)),
    pairs = curls.slice(PIECES / 3).map((curl, k) => [curls[k]!, curl] as const);
  return {
    turns: ways.slice(1).reduce((sum, way, k) => sum + angle(way, ways[k]!), 0),
    inTheEnd: angle(ways[0]!, ways.at(-1)!),
    alike: pairs.reduce((sum, [a, b]) => sum + dot(a, b), 0) / pairs.reduce((sum, [a, b]) => sum + Math.hypot(...a) * Math.hypot(...b), 0),
  };
}
function meanOf(all: readonly Winds[]): Winds {
  const mean = (what: keyof Winds): number => all.reduce((sum, one) => sum + one[what] / all.length, 0);
  return { turns: mean('turns'), inTheEnd: mean('inTheEnd'), alike: mean('alike') };
}

test('as he moves his arms and feelers wind as they do in the sculpture: as far, and as often to one side as to the other', () => {
  const sculpture = new Shen(creature, { begins: 'sculpture' });
  for (const pace of [0, 0.6]) {
    const shen = new Shen(creature, { seed: 6 }),
      arms: Winds[] = [],
      feelers: Winds[] = [];
    shen.wishes.pace = pace * shen.fullPace;
    shen.advance(10 * shen.scaledS);
    for (let k = 0; k < 14; k++) {
      shen.advance(3 * shen.scaledS);
      arms.push(winds(shen, /^arm/));
      feelers.push(winds(shen, /^feeler/));
    }
    for (const [like, all] of [
      [/^arm/, arms],
      [/^feeler/, feelers],
    ] as const) {
      const [carved, moves] = [winds(sculpture, like), meanOf(all)],
        told = `${like} at ${pace} of his full pace: ${JSON.stringify({ carved, moves })}`;
      assert.ok(Math.abs(moves.turns / carved.turns - 1) < 0.25, told);
      assert.ok(moves.inTheEnd < 1.5 * carved.inTheEnd, told);
      assert.ok(moves.alike < 0.6, told);
    }
  }
});

test('out of the sculpture his curves go on and never die down to straight limbs, and the ripple of the fin does not lie down', () => {
  const shen = new Shen(creature, { begins: 'sculpture', seed: 3 }),
    soft = /^(arm|feeler|whisker)/,
    /** How much the hem ripples: how far it bends up and down from place to place. */
    ripples = (): number => {
      const { points } = shen.swimmer.fin,
        rows = points.length / 3 / ACROSS,
        high = (row: number): number => points[(row * ACROSS + ACROSS - 1) * 3 + 1]!;
      let sum = 0;
      for (let row = 1; row < rows - 1; row++) sum += (high(row + 1) - 2 * high(row) + high(row - 1)) ** 2;
      return Math.sqrt(sum / rows);
    },
    [wound, rippled] = [winds(shen, soft).turns, ripples()];
  shen.wishes.pace = 0.8 * shen.fullPace;
  for (let k = 1; k <= 20; k++) {
    shen.advance(shen.scaledS / 2);
    const [left, still] = [winds(shen, soft).turns / wound, ripples() / rippled];
    assert.ok(left > 0.65, `after ${k / 2} scaled s his limbs wind only ${left} times as far`);
    assert.ok(still > 0.5, `after ${k / 2} scaled s the hem ripples only ${still} times as much`);
  }
});

test('a limb that draws itself in to half its length, short and thick, does not lie in itself', () => {
  const { swimmer } = new Shen(creature);
  for (let k = 0; k < 90; k++) {
    for (const { shall, firmly, model } of swimmer.limbs)
      for (let j = 0; j < model.pieces; j++) {
        shall[j * 3 + 2] = -0.75;
        firmly[j] = 2;
      }
    swimmer.animal.step(1 / 32, (_x, _y, _z, _t, flow) => {
      flow.fill(0);
    });
  }
  const feeler = swimmer.limbs.find(({ model }) => model.name === 'feeler, left')!;
  assert.ok(Math.min(...feeler.stretch) < 0.55, `it is still ${Math.min(...feeler.stretch)} times as long`);
});
