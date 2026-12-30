/** What his limbs promise when they reach: he looks first, a tip finds its place, a limb winds around a thing, holds still, lets go of one thing before the next, and nothing goes into what stands in the world. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Solid, type Vec } from '../src/shen.ts';

const creature = readCreature(),
  L = 4;
const limbOf = (shen: Shen, name: string): Shen['swimmer']['limbs'][number] => shen.swimmer.limbs[shen.limbs.indexOf(name)]!;
const piecesOf = (shen: Shen, name: string): number => limbOf(shen, name).model.pieces;
/** Where a point of a limb is in the world, m, at the last step. */
function placeOf(shen: Shen, name: string, point: number): Vec {
  const { place, turn } = shen.swimmer.animal.pose,
    { points } = limbOf(shen, name),
    p = [points[point * 3]!, points[point * 3 + 1]!, points[point * 3 + 2]!] as const;
  return [0, 1, 2].map((r) => L * (place[r]! + turn[r * 3]! * p[0] + turn[r * 3 + 1]! * p[1] + turn[r * 3 + 2]! * p[2])) as unknown as Vec;
}
const tipOf = (shen: Shen, name: string): Vec => placeOf(shen, name, piecesOf(shen, name));
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const plus = (a: Vec, b: Vec, times = 1): Vec => [a[0] + times * b[0], a[1] + times * b[1], a[2] + times * b[2]];
/** A pillar through `at` along `way` (half of it), and a ball. */
const pillar = (at: Vec, way: Vec, radius: number): Solid => ({ line: [plus(at, way, -1), plus(at, way)], radius });
const ball = (at: Vec, radius: number): Solid => ({ line: [at], radius });

/** How far from the skin of a thing point q of a limb lies with its own skin, m, and in which direction it lies from its middle. */
function beside(shen: Shen, name: string, q: number, { line, radius }: Solid): { readonly gap: number; readonly off: Vec } {
  const [a, b] = line as readonly [Vec, Vec?],
    from = plus(placeOf(shen, name, q), a, -1),
    u = b && plus(b, a, -1),
    t = u ? (from[0] * u[0] + from[1] * u[1] + from[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2) : 0,
    off = u ? plus(from, u, -t) : from;
  return { gap: Math.hypot(...off) - (radius as number) - limbOf(shen, name).model.radius[q]! * L, off };
}
/** How many points of a limb lie on a thing. */
const holds = (shen: Shen, name: string, thing: Solid): number =>
  Array.from({ length: piecesOf(shen, name) }, (_, q) => beside(shen, name, q + 1, thing).gap).filter((gap) => gap < 0.01 * L).length;
/** How far round a pillar a limb lies, degrees: only the points that lie on it count. */
function roundOf(shen: Shen, name: string, thing: Solid): number {
  const [a, b] = thing.line as readonly [Vec, Vec],
    way = plus(b, a, -1),
    size = Math.hypot(...way),
    n = way.map((x) => x / size) as unknown as Vec;
  let turned = 0,
    last: Vec | undefined;
  for (let q = 1; q <= piecesOf(shen, name); q++) {
    const { gap, off } = beside(shen, name, q, thing);
    if (gap > 0.01 * L) continue;
    if (last) {
      const [x, y, z] = last,
        [d, e, f] = off;
      turned += Math.atan2((y * f - z * e) * n[0] + (z * d - x * f) * n[1] + (x * e - y * d) * n[2], x * d + y * e + z * f);
    }
    last = off;
  }
  return (Math.abs(turned) * 180) / Math.PI;
}
/** Goes on for so many scaled s and is asked before every step what stands where and what he shall do; tells how fast the fastest point of his limbs changed its speed, lengths a step and step. */
function go(shen: Shen, scaled: number, before: (time: number) => void, after?: (time: number) => void): number {
  const last: Vec[][] = [];
  let jerk = 0;
  for (let k = 0; k < Math.round(scaled * 32); k++) {
    before(k / 32);
    shen.advance(shen.scaledS / 32);
    const now = shen.limbs.map((name) => tipOf(shen, name));
    if (last.length === 2) now.forEach((p, i) => (jerk = Math.max(jerk, Math.hypot(...plus(plus(p, last[1]![i]!, -2), last[0]![i]!)) / L)));
    last.push(now);
    if (last.length > 2) last.shift();
    after?.(k / 32);
  }
  return jerk;
}

/** How far any point of one skin lies from the same point of another one, m. */
const farthest = (a: Float32Array, b: Float32Array): number => a.reduce((most, x, k) => Math.max(most, Math.abs(x - b[k]!)), 0);

test('he looks first, then a tip touches the place it is told to, softly, and lets it go again', () => {
  const shen = new Shen(creature, { lengthM: L }),
    { scaledS } = shen,
    at: Vec = [0.15 * L, 0.2 * L, 0.25 * L],
    who = 'arm1, left';
  shen.advance(5 * scaledS);
  const far = apart(tipOf(shen, who), at);
  shen.wishes.reach = [{ limbs: [who], at, tip: true }];
  shen.advance(scaledS / 2);
  assert.ok(apart(tipOf(shen, who), at) > 0.9 * far, 'he sets out before he has looked');
  const jerk = go(shen, 5, () => {});
  assert.ok(jerk < 0.01, `a tip jerks by ${jerk} lengths`);
  const beside = Array.from({ length: 24 }, () => {
      shen.advance(scaledS / 4);
      return apart(tipOf(shen, who), at) / L;
    }),
    mean = beside.reduce((a, b) => a + b, 0) / beside.length;
  // he is soft, and so is the water: a tip at the end of a quarter of his length sways by a little
  assert.ok(
    mean < 0.012 && Math.max(...beside) < 0.02,
    `the tip is ${mean} of his length beside the place, ${Math.max(...beside)} at most`,
  );
  shen.wishes.reach = [{ limbs: [who], at, tip: true, much: 0.5 }];
  shen.advance(6 * scaledS);
  const half = apart(tipOf(shen, who), at);
  // by itself the tip hangs a quarter of his length away, in the mean
  assert.ok(half > 0.02 * L && half < 0.2 * L, `half of the way he is ${half} m away`);
  shen.wishes.reach = undefined;
  shen.advance(8 * scaledS);
  assert.ok(apart(tipOf(shen, who), at) > 0.08 * L, 'he has let go');
});

test('told from the beginning to reach for something at the end of his line, he swims there and stays', () => {
  const shen = new Shen(creature, { lengthM: L }),
    { scaledS } = shen,
    who = 'arm1, left',
    end: Vec = [0, 0, 0.7 * L],
    at = plus(end, [0.14 * L, 0.1 * L, 0.27 * L]);
  shen.travel([{ at: end }]);
  shen.wishes.reach = [{ limbs: [who], at }];
  shen.advance(35 * scaledS);
  const off: number[] = [];
  for (let k = 0; k < 40; k++) {
    shen.advance(scaledS);
    off.push(apart(shen.place, end) / L);
  }
  assert.ok(Math.max(...off) < 0.15, `he drifts ${Math.max(...off)} lengths from the end of his line`);
  const near = Math.min(
    ...Array.from(
      { length: piecesOf(shen, who) },
      (_, q) => apart(placeOf(shen, who, q + 1), at) - limbOf(shen, who).model.radius[q + 1]! * L,
    ),
  );
  assert.ok(near < 0.015 * L, `his arm is ${near} m from it`);
});

test('a thing that is made anew in every picture is the same one for him when it has the same id', () => {
  const [kept, anew] = [0, 1].map(() => new Shen(creature, { lengthM: L })) as [Shen, Shen],
    post = (): Solid => ({ ...pillar([0.13 * L, 0, 0.24 * L], [0, L, 0], 0.02 * L), id: 'post' });
  kept.solids = [post()];
  kept.wishes.reach = [{ limbs: ['arm1, left'], around: kept.solids[0]! }];
  anew.wishes.reach = [{ limbs: ['arm1, left'], around: post() }];
  for (let k = 0; k < 60; k++) {
    anew.solids = [post()];
    for (const shen of [kept, anew]) shen.advance(shen.scaledS / 16);
  }
  assert.equal(farthest(anew.skin(), kept.skin()), 0);
});

test('a long feeler with length to spare keeps its tip on the place, and does not snap from one pose to another', () => {
  for (const ahead of [0.38, 0.45]) {
    const shen = new Shen(creature, { lengthM: L, seed: 3 }),
      { scaledS } = shen,
      who = 'feeler, left';
    shen.advance(4 * scaledS);
    const at = plus(shen.place, [0.14 * L, 0.12 * L, ahead * L]);
    shen.wishes.reach = [{ limbs: [who], at, tip: true }];
    shen.advance(8 * scaledS);
    const beside = Array.from({ length: 80 }, () => {
        shen.advance(scaledS / 4);
        return apart(tipOf(shen, who), at) / L;
      }),
      mean = beside.reduce((a, b) => a + b, 0) / beside.length;
    assert.ok(mean < 0.015 && Math.max(...beside) < 0.045, `${ahead} ahead its tip is ${mean} beside it, ${Math.max(...beside)} at most`);
  }
});

test('what lies beyond his reach he points at', () => {
  const shen = new Shen(creature, { lengthM: L }),
    at: Vec = [2 * L, L, 3 * L],
    who = 'arm1, left';
  shen.wishes.reach = [{ limbs: [who], at }];
  shen.advance(7 * shen.scaledS);
  const root = placeOf(shen, who, 6),
    tip = tipOf(shen, who),
    cosine = [0, 1, 2].reduce((sum, c) => sum + (tip[c]! - root[c]!) * (at[c]! - root[c]!), 0) / apart(tip, root) / apart(at, root);
  assert.ok(cosine > Math.cos(0.25), `he points ${Math.acos(cosine)} rad beside it`);
  // and he does not strain for it: a limb at ease is neither drawn out nor a straight rod
  const { stretch, model } = limbOf(shen, who),
    long = stretch.reduce((sum, times, j) => sum + times * model.length[j]!, 0);
  assert.ok(long < 1.25 * model.length.reduce((a, b) => a + b, 0), 'he strains for it');
  assert.ok(apart(tip, placeOf(shen, who, 0)) < 0.95 * long * L, 'his arm is a straight rod');
});

test('four limbs wind around a pillar that has come near, none goes into it, and holding it they keep still', () => {
  const shen = new Shen(creature, { lengthM: L }),
    who = ['feeler, left', 'arm1, left', 'arm2, left', 'arm3, left'],
    at = (t: number): Solid => pillar([L * (0.13 + 0.4 * Math.max(0, 1 - t / 3.5) ** 2), 0, 0.24 * L], [0, L, 0], 0.02 * L);
  const wish = (t: number): void => {
      shen.solids = [at(t)];
      if (t > 4) shen.wishes.reach = [{ limbs: who, around: shen.solids[0]! }];
    },
    check = (t: number): void => {
      for (const name of shen.limbs)
        for (let q = 1; q <= piecesOf(shen, name); q++) {
          const { gap } = beside(shen, name, q, at(t));
          assert.ok(gap > -0.003 * L, `${name} is ${-gap} m in the pillar after ${t} scaled s`);
        }
    };
  go(shen, 11, wish, check);
  for (const [name, least] of [
    ['feeler, left', 200],
    ['arm1, left', 120],
    ['arm2, left', 150],
    ['arm3, left', 120],
  ] as const)
    assert.ok(roundOf(shen, name, at(11)) > least, `${name} goes round it by ${roundOf(shen, name, at(11)).toFixed(0)} degrees`);
  const jerk = go(shen, 2, () => wish(11));
  assert.ok(jerk < 0.004, `holding it, a tip trembles by ${jerk} lengths`);
});

/** So far a limb is bent all in all, from piece to piece, degrees. */
function bendsOf(shen: Shen, name: string): number {
  const at = Array.from({ length: piecesOf(shen, name) + 1 }, (_, q) => placeOf(shen, name, q)),
    ways = at.slice(1).map((to, q) => plus(to, at[q]!, -1));
  let sum = 0;
  for (let q = 1; q < ways.length; q++) {
    const [a, b] = [ways[q - 1]!, ways[q]!];
    sum += Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b)));
  }
  return (sum * 180) / Math.PI;
}
test('a post at the end of his line he holds with every arm that is told to, and stretches none out for it on the way', () => {
  const shen = new Shen(creature, { lengthM: L }),
    post = pillar([0, 0, 1.4 * L], [0, L, 0], 0.024 * L),
    who = shen.limbs.filter((name) => /^arm.*left/.test(name));
  shen.solids = [post];
  shen.travel([{ at: [0, 0, 1.15 * L] }]);
  shen.wishes.reach = [{ limbs: who, around: post }];
  shen.advance(6 * shen.scaledS);
  const bends: number[] = [];
  for (let k = 0; k < 12; k++) {
    shen.advance(shen.scaledS);
    bends.push(...who.map((name) => bendsOf(shen, name)));
  }
  // as while he swims for himself; a limb that points at something is bent by less than half as much
  const mean = bends.reduce((a, b) => a + b, 0) / bends.length;
  assert.ok(mean > 80, `on the way his arms are bent by ${mean.toFixed(0)} degrees`);
  shen.advance(27 * shen.scaledS);
  for (const name of who) {
    const round = roundOf(shen, name, post);
    assert.ok(round > 200, `${name} goes round it by ${round.toFixed(0)} degrees`);
  }
});

test('what he shall reach for only later does not keep him off his line before', () => {
  const shen = new Shen(creature, { lengthM: L }),
    post = pillar([0, 0, 1.4 * L], [0, L, 0], 0.024 * L);
  let aside = 0;
  shen.solids = [post];
  shen.travel([{ at: [0, 0, 1.15 * L] }]);
  go(
    shen,
    20,
    () => (shen.wishes.reach = [{ limbs: ['arm1, left'], around: post, much: 0 }]),
    () => (aside = Math.max(aside, Math.abs(shen.place[0]) / L)),
  );
  assert.ok(aside < 0.04, `he swims ${aside.toFixed(3)} lengths beside his line`);
});

test('wherever a pillar stands and however it leans, a feeler rolls itself on around it and closes no loop beside it', () => {
  for (const [x, y, z, lean, toward, radius] of [
    [0.17, 0.05, 0.24, 0.2, 1, 0.022],
    [0.15, 0.14, 0.26, -0.3, 2.5, 0.015],
    [0.2, 0.1, 0.27, 0.35, 4.4, 0.028],
  ] as const) {
    const shen = new Shen(creature, { lengthM: L }),
      way: Vec = [Math.sin(lean) * Math.cos(toward) * L, Math.cos(lean) * L, Math.sin(lean) * Math.sin(toward) * L];
    go(shen, 11, (t) => {
      const away = 0.5 * Math.max(0, 1 - t / 3) ** 2;
      shen.solids = [pillar([(x + away) * L, y * L, (z + away) * L], way, radius * L)];
      if (t > 3.2) shen.wishes.reach = [{ limbs: ['feeler, left'], around: shen.solids[0]! }];
    });
    const round = roundOf(shen, 'feeler, left', shen.solids[0]!);
    assert.ok(round > 200, `only ${round.toFixed(0)} degrees round the pillar at ${x} ${y} ${z}`);
  }
});

test('saved while he reaches, or right before he does, he goes on to the last bit', () => {
  const shen = new Shen(creature, { lengthM: L }),
    thing = ball([-0.09 * L, 0.02 * L, 0.22 * L], 0.02 * L),
    wish: Shen['wishes']['reach'] = [{ limbs: ['arm3, right'], around: thing }],
    twice = (scaled: number, reach: Shen['wishes']['reach']): void => {
      const moment = shen.save(),
        on = (): Float32Array => {
          shen.wishes.reach = reach;
          shen.advance(scaled * shen.scaledS);
          return shen.skin().slice();
        },
        once = on();
      shen.advance(shen.scaledS);
      shen.restore(moment);
      assert.equal(farthest(on(), once), 0, 'his skin lies elsewhere');
    };
  shen.solids = [thing];
  shen.advance(shen.scaledS);
  twice(2.5, wish);
  twice(2, wish);
  twice(1, undefined);
});

test('gone back to a moment in which he holds something he goes on as the first time, whatever his limbs have done since', () => {
  const shen = new Shen(creature, { lengthM: L }),
    { scaledS } = shen,
    limbs = ['arm1, left'],
    thing = pillar([0.1 * L, 0, 0.29 * L], [0, L, 0], 0.024 * L);
  shen.solids = [thing];
  shen.wishes.reach = [{ limbs, around: thing }];
  shen.advance(9 * scaledS);
  const moment = shen.save();
  shen.advance(4 * scaledS);
  const first = shen.skin().slice();
  shen.wishes.reach = [{ limbs, at: [0.1 * L, -0.15 * L, 0.3 * L] }];
  shen.advance(8 * scaledS);
  shen.restore(moment);
  shen.wishes.reach = [{ limbs, around: thing }];
  shen.advance(4 * scaledS);
  assert.equal(farthest(shen.skin(), first), 0);
});

test('from one thing to another he lets go of the first one before, without a jerk; a limb that is named twice goes for the last', () => {
  const shen = new Shen(creature, { lengthM: L }),
    who = 'arm3, right',
    [one, two] = [ball([-0.09 * L, 0.02 * L, 0.22 * L], 0.02 * L), ball([-0.2 * L, 0.1 * L, 0.24 * L], 0.02 * L)] as const;
  shen.solids = [one, two];
  const holding =
    (...around: readonly Solid[]) =>
    (): void => {
      shen.wishes.reach = around.map((thing) => ({ limbs: [who], around: thing }));
    };
  let jerk = go(shen, 9, holding(one));
  assert.ok(holds(shen, who, one) > 5, `${holds(shen, who, one)} points lie on the first ball`);
  let both = 0,
    most = 0;
  jerk = Math.max(
    jerk,
    go(shen, 12, holding(one, two), () => {
      both = Math.max(both, Math.min(holds(shen, who, one), holds(shen, who, two)));
      most = Math.max(most, holds(shen, who, two));
    }),
  );
  // without friction a ball slips out of a single arm now and then, and he takes it again
  assert.ok(most > 4, `never more than ${most} points lie on the second ball`);
  assert.equal(holds(shen, who, one), 0, 'he still holds the first ball');
  assert.ok(both < 3, 'he holds both at once');
  assert.ok(jerk < 0.012, `a tip jerks by ${jerk} lengths`);
});

test('what cannot be is named, and does him no harm', () => {
  const shen = new Shen(creature, { lengthM: L }),
    thing = ball([-0.09 * L, 0.02 * L, 0.22 * L], 0.02 * L);
  shen.solids = [thing];
  shen.advance(0.2);
  const now = shen.save();
  const refuses = (what: RegExp, wish: () => void): void => {
    wish();
    assert.throws(() => shen.advance(0.1), what);
    shen.wishes.reach = undefined;
    shen.solids = [thing];
    assert.deepEqual(shen.save(), now);
  };
  refuses(/no limb "arm9, left"/, () => (shen.wishes.reach = [{ limbs: ['arm9, left'], around: thing }]));
  refuses(/reach\[0\]\.at\[1\] is NaN/, () => (shen.wishes.reach = [{ limbs: ['arm3, right'], at: [0, NaN, 0] }]));
  refuses(/around/, () => (shen.wishes.reach = [{ limbs: ['arm3, right'], around: ball([0, 0, 0], 1) }]));
  refuses(/radius/, () => (shen.solids = [{ line: [[0, 0, 0]], radius: NaN }]));
});

test('saved at any moment on the way out to a place he goes on to the last bit', () => {
  const at = (shen: Shen): Vec => plus(shen.place, [0.12 * L, -0.12 * L, 0.3 * L]),
    limbs = ['arm1, left', 'arm2, left', 'feeler, left'],
    shen = new Shen(creature, { lengthM: L, seed: 4 });
  shen.advance(4 * shen.scaledS);
  const place = at(shen);
  shen.wishes.reach = [{ limbs, at: place }];
  for (let k = 0; k < 8; k++) {
    shen.advance(0.4 * shen.scaledS);
    const twin = new Shen(creature, { lengthM: L, seed: 4 });
    twin.restore(shen.save());
    twin.wishes.reach = [{ limbs, at: place }];
    const go = [shen, twin].map((one) => {
      one.advance(0.25 * one.scaledS);
      return one.skin().slice();
    }) as [Float32Array, Float32Array];
    assert.equal(farthest(...go), 0, `saved ${(0.65 * k + 0.4).toFixed(2)} scaled s after he was told`);
  }
});
