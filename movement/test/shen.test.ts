/** The door that games and films use. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';

const creature = readCreature();
const apart = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let most = 0;
  for (let k = 0; k < a.length; k++) most = Math.max(most, Math.abs(a[k]! - b[k]!));
  return most;
};

test('he moves the same however many pictures are shown', () => {
  const film = new Shen(creature, { lengthM: 4 }),
    game = new Shen(creature, { lengthM: 4 });
  let lot = 9;
  film.wishes.pace = game.wishes.pace = 0.4;
  film.wishes.turn = game.wishes.turn = 3;
  for (let k = 0; k < 96; k++) film.advance(1 / 24);
  for (let time = 0; time < 4 - 1e-9; ) {
    lot = (lot * 48271) % 2147483647;
    const s = Math.min(0.004 + (0.03 * lot) / 2147483647, 4 - time);
    game.advance(s);
    time += s;
  }
  assert.ok(apart(film.skin(), game.skin()) < 1e-4, `${apart(film.skin(), game.skin())} m apart`);
});

test('a great one moves like a small one, only slower', () => {
  const small = new Shen(creature, { lengthM: 4 }),
    great = new Shen(creature, { lengthM: 1600 }),
    slower = Math.sqrt(400);
  small.wishes.pace = 0.8 * small.fullPace;
  great.wishes.pace = 0.8 * great.fullPace;
  for (let k = 0; k < 60; k++) {
    small.advance(1 / 30);
    great.advance(slower / 30);
  }
  const a = small.skin(),
    b = great.skin();
  assert.ok(
    apart(
      a,
      Array.from(b, (x) => x / 400),
    ) < 1e-4,
  );
  assert.ok(Math.abs(great.pace / small.pace - slower) < 1e-6);
});

test('he can be saved and goes on from there as if nothing had happened', () => {
  const shen = new Shen(creature, { lengthM: 4 });
  shen.wishes.pace = 0.4;
  shen.advance(2.03);
  const saved = shen.save(),
    then = shen.skin();
  shen.wishes.turn = -5;
  shen.advance(1.5);
  const once = shen.skin();
  shen.restore(saved);
  assert.equal(apart(shen.skin(), then), 0);
  shen.advance(1.5);
  assert.equal(apart(shen.skin(), once), 0);
  assert.throws(() => {
    shen.restore(saved.slice(1));
  }, RangeError);
});

test('also from the middle of a wild performance, to the last bit', () => {
  const shen = new Shen(creature, { lengthM: 4, seed: 5 });
  let lot = 17;
  const draw = (): number => ((lot = (lot * 48271) % 2147483647) / 2147483647) * 2 - 1,
    wild = (): void => {
      shen.wishes.pace = 0.5 * draw();
      shen.wishes.turn = 12 * draw();
      shen.wishes.climb = 0.1 * draw();
      shen.wishes.look = [8 * draw(), 8 * draw(), 8 * draw()];
      shen.advance(0.5);
    };
  for (let k = 0; k < 8; k++) wild();
  const saved = shen.save(),
    from = lot;
  for (let k = 0; k < 5; k++) wild();
  const once = shen.skin();
  shen.restore(saved);
  lot = from;
  for (let k = 0; k < 5; k++) wild();
  assert.equal(apart(shen.skin(), once), 0);
});

test('a wish that is no number is named, and does him no harm', () => {
  const shen = new Shen(creature, { lengthM: 4 }),
    twin = new Shen(creature, { lengthM: 4 });
  shen.advance(0.3);
  twin.advance(0.3);
  shen.wishes.look = [NaN, 0, 5];
  assert.throws(() => shen.advance(0.1), /look\[0\] is NaN/);
  shen.wishes.look = undefined;
  shen.wishes.pace = Infinity;
  assert.throws(() => shen.advance(0.1), /pace is Infinity/);
  shen.wishes.pace = 0;
  assert.throws(() => (shen.lengthM = NaN), /lengthM/);
  shen.advance(0.4);
  twin.advance(0.4);
  assert.equal(apart(shen.skin(), twin.skin()), 0);
});

test('a slip is named, and not passed over in silence', () => {
  const options =
    (told: object): (() => Shen) =>
    () =>
      new Shen(creature, told);
  assert.throws(options({ seed: 'seven' }), /seed is seven/);
  assert.throws(options({ begins: 'sculptured' }), /begins is "sculptured", neither "relaxed" nor "sculpture"/);
  assert.throws(options({ length: 30 }), /no option "length", only lengthM/);
  assert.throws(options({ lengthM: '30' }), /lengthM is 30, not a length/);
  assert.throws(options({ at: { x: 1, y: 2, z: 3 } }), /at\[0\] is undefined/);
  const shen = new Shen(creature, { lengthM: 4 }),
    wishes = shen.wishes as unknown as Record<string, unknown>;
  assert.throws(() => shen.advance(-1), /cannot go back in time/);
  wishes['speed'] = 2;
  assert.throws(() => shen.advance(0.1), /no wish "speed", only pace, turn/);
  delete wishes['speed'];
  wishes['reach'] = [{ limb: ['arm1, left'], at: [0, 0, 5] }];
  assert.throws(() => shen.advance(0.1), /reach\[0\], "limb", only limbs, at/);
  wishes['reach'] = [{ at: [0, 0, 5] }];
  assert.throws(() => shen.advance(0.1), /reach\[0\] does not say which limbs/);
  delete wishes['reach'];
  shen.ripple = { ...shen.ripple, wave: 2 } as typeof shen.ripple;
  assert.throws(() => shen.advance(0.1), /no part of the ripple "wave", only waves/);
  shen.ripple = { ...shen.ripple, waves: 2 };
  delete (shen.ripple as unknown as Record<string, unknown>)['wave'];
  assert.throws(() => {
    shen.travel([{ at: [0, 0, 9] }], 5);
  }, /pace of a path is 5: it is a share/);
  shen.advance(0.1);
});

test('wherever he begins and wherever he looks then, he moves the same', () => {
  const heading = 130,
    [s, c] = [Math.sin((heading * Math.PI) / 180), Math.cos((heading * Math.PI) / 180)],
    at = [7, -2, 3] as const,
    there = ([x, y, z]: readonly [number, number, number]): readonly [number, number, number] => [
      at[0] + c * x + s * z,
      at[1] + y,
      at[2] + c * z - s * x,
    ],
    one = new Shen(creature, { lengthM: 4 }),
    other = new Shen(creature, { lengthM: 4, at, heading });
  assert.deepEqual(other.place, [...at]);
  assert.ok(Math.abs(other.heading - heading) < 1e-9);
  one.wishes.look = [3, 1, 4];
  other.wishes.look = there([3, 1, 4]);
  for (const shen of [one, other]) {
    shen.wishes.pace = 0.4;
    shen.wishes.turn = 6;
    shen.advance(6);
  }
  const [was, now] = [one.skin(), other.skin()];
  let far = 0;
  for (let p = 0; p < was.length; p += 3)
    far = Math.max(far, Math.hypot(...there([was[p]!, was[p + 1]!, was[p + 2]!]).map((x, k) => x - now[p + k]!)));
  assert.ok(far < 1e-4, `one point lies ${far} m elsewhere`);
});

test('a moment holds his line, and may be written down as text', () => {
  const swims = (): Shen => new Shen(creature, { lengthM: 4, seed: 3 }),
    shen = swims();
  shen.wishes.pace = 0.3;
  shen.advance(2);
  shen.travel([{ at: [0, 0, 2] }, { at: [2, 0.5, 4], when: 30 }], 0.6);
  shen.advance(5.01);
  const moment = shen.save();
  assert.ok(!moment.some((x) => Math.abs(x) === Infinity));
  for (const text of [JSON.stringify(Array.from(moment)), JSON.stringify(moment)]) {
    const again = swims();
    again.restore(JSON.parse(text) as number[]);
    // text knows no zero below zero
    assert.deepEqual(
      again.save().map((x) => x + 0),
      moment.map((x) => x + 0),
    );
  }
  assert.throws(() => {
    swims().restore(moment.slice(0, 1000));
  }, /cut off after 1000 numbers/);
  const other = swims();
  other.restore(JSON.parse(JSON.stringify(moment)) as number[]);
  assert.equal(other.traveled, shen.traveled);
  shen.advance(4);
  other.advance(4);
  assert.equal(apart(other.skin(), shen.skin()), 0);
  const free = new Shen(creature, { lengthM: 4, seed: 3 });
  shen.restore(free.save());
  assert.equal(shen.traveled, 0);
});

test('a moment tells whose it is', () => {
  const moment = new Shen(creature, { lengthM: 30, seed: 7 }).save(),
    other = new Shen(creature, { seed: 7 });
  other.restore(moment);
  assert.equal(other.lengthM, 30);
  assert.throws(() => {
    new Shen(creature, { lengthM: 30 }).restore(moment);
  }, /with the seed 7/);
});

test('growing he stays in his place, and the water hears no other time', () => {
  let heard = 0;
  const shen = new Shen(creature, {
    lengthM: 4,
    water: (_x, _y, _z, seconds, flow) => {
      heard = seconds;
      flow.fill(0);
    },
  });
  shen.wishes.pace = 0.5;
  shen.advance(6);
  shen.wishes.pace = 0;
  const [, , z] = shen.place;
  assert.ok(z > 0.3);
  shen.lengthM = 400;
  assert.ok(Math.abs(shen.place[2] - z) < 1e-9, `${shen.place[2]} instead of ${z}`);
  const before = heard;
  shen.advance(shen.scaledS / 8);
  assert.ok(heard >= before && heard < before + shen.scaledS / 4, `${before} s, then ${heard} s`);
});

test('the skin that is shown looks where he looks', () => {
  const shen = new Shen(creature, { lengthM: 4 }),
    still = new Shen(creature, { lengthM: 4 });
  // a point between the eyes, on the skin as carved
  const nearest = (at: readonly [number, number, number]): number => {
    let best = 0,
      least = Infinity;
    for (let p = 0; p < creature.position.length; p += 3) {
      const off = Math.hypot(...at.map((x, c) => creature.position[p + c]! - x));
      if (off < least) [least, best] = [off, p];
    }
    return best;
  };
  const face = nearest([5, 200, 60]);
  for (const one of [shen, still]) one.wishes.pace = 0.4;
  shen.wishes.look = [100, 0, 100];
  shen.advance(1.5);
  still.advance(1.5);
  const [a, b] = [shen.skin(shen.place), still.skin(still.place)],
    aside = (a[face]! - b[face]!) * 400;
  assert.ok(aside > 20 && aside < 80, `the face goes ${aside} of 1,640 to his left`);
});

test('a current that is no speed is named', () => {
  const shen = new Shen(creature, { lengthM: 4, water: () => [NaN, 0, 0] });
  assert.throws(() => shen.advance(0.1), /the water gives NaN,0,0|the water gives NaN, 0, 0/);
});

test('a current may also be given back', () => {
  const [written, given] = [
    new Shen(creature, {
      lengthM: 4,
      water: (_x, _y, _z, _seconds, flow) => {
        flow.set([0.3, 0, 0]);
      },
    }),
    new Shen(creature, { lengthM: 4, water: () => [0.3, 0, 0] }),
  ];
  written.advance(4);
  given.advance(4);
  assert.ok(given.place[0] > 0.1);
  assert.deepEqual(given.place, written.place);
});

test('a current in m/s carries him along', () => {
  const shen = new Shen(creature, {
    lengthM: 4,
    water: (_x, _y, _z, seconds, flow) => {
      flow[0] = 0.3 * Math.min(1, seconds);
      flow[1] = 0;
      flow[2] = 0;
    },
  });
  for (let k = 0; k < 90; k++) shen.advance(1 / 30);
  assert.ok(Math.abs(shen.speed[0] - 0.3) < 0.05, `${shen.speed}`);
});
