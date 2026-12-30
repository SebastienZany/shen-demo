/** What he does by himself can be set, up to off, and nothing else of him stands still for that. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';
import { WHIMS, type Whims } from '../src/whims.ts';

const creature = readCreature(),
  NONE: Whims = { breath: 0, breaths: 0, curls: 0, looks: 0, drifts: 0 },
  mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/** Hanging or swimming with these whims for some time: how far his belly goes, his neck turns, his arms bend and he himself drifts, each from the least to the most. */
function goes(whims: Whims, pace = 0): { belly: number; neck: number; arms: number; drift: number; fin: number } {
  const shen = new Shen(creature, { lengthM: 4, seed: 5 }),
    arms = shen.swimmer.limbs.filter((_, k) => shen.limbs[k]!.startsWith('arm')),
    rows: number[][] = [];
  shen.whims = whims;
  shen.wishes.pace = pace * shen.fullPace;
  shen.advance(6);
  for (let k = 0; k < 60; k++) {
    shen.advance(0.15);
    const { animal, breath, fin } = shen.swimmer;
    rows.push([breath.now * creature.lengthM, animal.pose.neck[1]!, mean(arms.map(({ u }) => Math.abs(u[6]!))), shen.place[2], fin.u[60]!]);
  }
  const [belly, neck, arm, drift, fins] = [0, 1, 2, 3, 4].map((c) => {
    const line = rows.map((row) => row[c]!);
    return Math.max(...line) - Math.min(...line);
  }) as [number, number, number, number, number];
  return { belly, neck, arms: arm, drift, fin: fins };
}

test('hanging without any whim he holds still: belly, head and place; with them all of it moves', () => {
  const [none, common] = [goes(NONE), goes(WHIMS)];
  assert.ok(none.belly < 1e-9, `his belly goes ${none.belly} m, on 1,640`);
  assert.ok(common.belly > 3 && common.belly < 8, `his belly goes ${common.belly.toFixed(1)} m, on 1,640`);
  assert.ok(none.neck < 0.3 * common.neck, `his head turns by ${none.neck} without and ${common.neck} with`);
  assert.ok(none.arms < 0.5 * common.arms, `his arms bend by ${none.arms} without and ${common.arms} with`);
  assert.ok(none.drift < 0.3 * common.drift, `he drifts by ${none.drift} m without and ${common.drift} with`);
});

test('without any whim his arms keep the pose in which Huang carved them, hanging and swimming', () => {
  for (const pace of [0, 0.7]) {
    const [shen, carved] = [new Shen(creature, { lengthM: 4 }), new Shen(creature, { lengthM: 4, begins: 'sculpture' })];
    shen.whims = NONE;
    shen.wishes.pace = pace * shen.fullPace;
    shen.advance(9);
    shen.limbs.forEach((name, k) => {
      if (!name.startsWith('arm')) return;
      const tipOf = ({ points }: { readonly points: Float64Array }): Float64Array => points.slice(-3),
        [now, then] = [tipOf(shen.swimmer.limbs[k]!), tipOf(carved.swimmer.limbs[k]!)],
        off = Math.hypot(now[0]! - then[0]!, now[1]! - then[1]!, now[2]! - then[2]!);
      assert.ok(off < 0.04, `at pace ${pace} the tip of ${name} lies ${off.toFixed(3)} lengths from where it was carved`);
    });
  }
});

test('without any whim he swims on, and deeper breath is deeper by as much', () => {
  const [none, once, twice] = [goes(NONE, 0.8), goes({ ...WHIMS, breath: 0.5 }, 0.8), goes({ ...WHIMS, breath: 1 }, 0.8)];
  assert.ok(none.fin > 0.5 * once.fin, `his fin goes ${none.fin} without and ${once.fin} with`);
  assert.ok(Math.abs(twice.belly / once.belly - 2) < 0.01, `${twice.belly} m and ${once.belly} m`);
});

test('a whim that he does not know, or one out of bounds, is named', () => {
  const shen = new Shen(creature, { lengthM: 4 });
  shen.whims = { ...WHIMS, breath: 3 };
  assert.throws(() => shen.advance(0.1), /whims\.breath is 3; it goes from 0/);
  shen.whims = { ...WHIMS, yawns: 1 } as unknown as Whims;
  assert.throws(() => shen.advance(0.1), /no whim "yawns", only breath/);
});
