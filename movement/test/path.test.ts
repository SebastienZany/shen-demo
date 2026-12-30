/** Given a line and times, he swims it by himself. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Path, type Station } from '../src/path.ts';
import { Shen, type Vec } from '../src/shen.ts';

/** Without his soft limbs: they hardly change his way, and he is reckoned much faster. */
const creature = { ...readCreature(), limbs: [] },
  L = creature.lengthM;
/** How far a place lies beside the line. */
const beside = (path: Path, at: Vec): number => {
  const near = path.placeAt(path.nearest(at, 0, path.length));
  return Math.hypot(...near.map((x, c) => x - at[c]!));
};

test('the line runs through every station, and its times pass from rest to rest without going back', () => {
  const stations: Station[] = [
      { at: [0, 0, 0], when: 0 },
      { at: [900, 200, 2500] },
      { at: [3000, 100, 4000], when: 500 },
      { at: [6000, 900, 4200], when: 640 },
      { at: [6500, 900, 9000], when: 1600 },
    ],
    path = new Path(stations);
  for (const { at } of stations) assert.ok(beside(path, at) < 1, `${at} lies ${beside(path, at)} m beside it`);
  let was = 0;
  for (let time = 0; time <= 1600; time += 5) {
    const { far, pace } = path.dueAt(time)!,
      later = path.dueAt(time + 0.01)!;
    assert.ok(far >= was - 1e-9 && pace >= -1e-9, `at ${time} s`);
    if (time < 1599) assert.ok(Math.abs((later.far - far) / 0.01 - pace) < 0.05, `pace at ${time} s`);
    was = far;
  }
  assert.ok(path.dueAt(0)!.pace < 1e-9 && path.dueAt(1599.99)!.pace < 0.05);
  assert.throws(() => new Path([{ at: [0, 0, 0] }]));
  assert.throws(() => new Path([{ at: [0, 0, 0] }, { at: [NaN, 0, 9] }]), TypeError);
  assert.throws(
    () =>
      new Path([
        { at: [0, 0, 0], when: 5 },
        { at: [0, 0, 9], when: 5 },
      ]),
  );
});

test('he swims a winding line that climbs and sinks, stays near it, and comes to rest at its end', () => {
  const shen = new Shen(creature),
    places: Vec[] = [
      [0, 0, 0],
      [0.2 * L, 0, 1.5 * L],
      [1.6 * L, 0.3 * L, 2.6 * L],
      [3 * L, 0.5 * L, 1.5 * L],
      [4.2 * L, 0.3 * L, 1.2 * L],
    ],
    path = new Path(places.map((at) => ({ at })));
  shen.travel(places.map((at) => ({ at })));
  let most = 0,
    time = 0;
  for (; shen.traveled < 0.97 && time < 400; time++) {
    shen.advance(shen.scaledS);
    most = Math.max(most, beside(path, shen.place));
  }
  assert.ok(shen.traveled >= 0.97, `after ${time} scaled s he has come ${shen.traveled} of the way`);
  assert.ok(most < 0.25 * L, `once ${(most / L).toFixed(2)} lengths beside it`);
  shen.advance(30 * shen.scaledS);
  const end = Math.hypot(...shen.place.map((x, c) => x - places.at(-1)![c]!)) / L;
  assert.ok(end < 0.35, `he rests ${end.toFixed(2)} lengths from the end`);
});

test('he is where he shall be when he shall be there', () => {
  const shen = new Shen(creature, { seed: 3 }),
    S = shen.scaledS,
    stations: Station[] = [
      { at: [0, 0, 0], when: 0 },
      { at: [0.3 * L, 0.1 * L, 2 * L], when: 45 * S },
      { at: [2 * L, 0.4 * L, 3.5 * L], when: 95 * S },
      { at: [4.5 * L, 0.2 * L, 3 * L], when: 160 * S },
    ];
  shen.travel(stations);
  let time = 0;
  for (const { at, when } of stations.slice(1)) {
    shen.advance(when! - time);
    time = when!;
    const off = Math.hypot(...shen.place.map((x, c) => x - at[c]!)) / L;
    assert.ok(off < 0.3, `at ${(when! / S).toFixed(0)} scaled s he is ${off.toFixed(2)} lengths off`);
  }
});

test('a line may begin where he is, go on behind its last time, or lead nowhere at all', () => {
  const S = new Shen(creature).scaledS,
    far = (shen: Shen, at: Vec): number => Math.hypot(...shen.place.map((x, c) => x - at[c]!)) / L;
  // the time counts, whether the first station says when it is or not
  const timed = new Shen(creature);
  timed.travel([{ at: [0, 0, 0] }, { at: [0, 0, 1.2 * L], when: 70 * S }]);
  timed.advance(35 * S);
  assert.ok(Math.abs(timed.place[2] / L - 0.6) < 0.2, `halfway he is at ${timed.place[2] / L}`);
  // behind the last station that has a time he goes on by himself
  const goesOn = new Shen(creature);
  goesOn.travel([{ at: [0, 0, 0.8 * L], when: 30 * S }, { at: [0, 0, 1.8 * L] }]);
  goesOn.advance(75 * S);
  assert.ok(far(goesOn, [0, 0, 1.8 * L]) < 0.2 && goesOn.traveled === 1, `he is at ${goesOn.place[2] / L}`);
  assert.equal(goesOn.late, 0);
  // to where he is already
  const stays = new Shen(creature);
  for (const line of [[{ at: stays.place }], [{ at: stays.place }, { at: stays.place }]]) {
    stays.travel(line);
    stays.advance(S);
    assert.equal(stays.traveled, 1);
  }
  assert.ok(far(stays, [0, 0, 0]) < 0.05);
  const strange =
    (station: object): (() => void) =>
    () => {
      stays.travel([station as Station]);
    };
  assert.throws(strange({ at: [0, 4] }), /Station 1 of the path is no place of three numbers/);
  assert.throws(strange({ at: [0, 0, 4], wen: 30 }), /station 0 of a line, "wen", only at, when/);
});

test('taken away from the end of his line he comes back to it', () => {
  // a side stream that ends
  let blows = 0;
  const shen = new Shen(creature, { water: () => [blows, 0, 0] }),
    S = shen.scaledS;
  shen.travel([{ at: [0, 0, 0.5 * L] }]);
  shen.advance(25 * S);
  assert.equal(shen.traveled, 1);
  blows = (0.08 * L) / S;
  shen.advance(12 * S);
  const taken = Math.abs(shen.place[0]) / L;
  assert.ok(taken > 0.5, `he was taken ${taken} lengths away`);
  blows = 0;
  shen.advance(60 * S);
  assert.ok(Math.hypot(...shen.place.map((x, c) => x - [0, 0, 0.5 * L][c]!)) < 0.3 * L, `he is at ${shen.place.map((x) => x / L)}`);
  assert.equal(shen.traveled, 1);
});

test('a line straight up he rises hanging, and one straight down he sinks, without going in circles', () => {
  for (const way of [1, -1]) {
    const shen = new Shen(creature),
      { scaledS: S } = shen,
      path = new Path([{ at: [0, 0, 0] }, { at: [0, 1.2 * way * L, 0] }]);
    shen.travel([{ at: [0, 1.2 * way * L, 0] }]);
    let [most, turned, was, time] = [0, 0, 0, 0];
    for (; shen.traveled < 0.96 && time < 90; time++) {
      shen.advance(S);
      most = Math.max(most, beside(path, shen.place) / L);
      const [x, y, z, w] = shen.turn,
        heading = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
      turned += Math.abs(Math.atan2(Math.sin(heading - was), Math.cos(heading - was)));
      was = heading;
    }
    assert.ok(shen.traveled >= 0.96, `after ${time} scaled s he has come ${shen.traveled} of the way`);
    assert.ok(most < 0.15, `once ${most.toFixed(2)} lengths beside it`);
    assert.ok(turned < 1.5, `he has turned by ${turned.toFixed(1)} rad`);
  }
});

test('a loop narrower than he is long he swims as well as he can, and does not pass over it', () => {
  const shen = new Shen(creature),
    r = 0.3 * L,
    ring = Array.from({ length: 13 }, (_, k): Vec => [r * (1 - Math.cos((k * Math.PI) / 6)), 0, r * Math.sin((k * Math.PI) / 6)]);
  shen.travel(ring.map((at) => ({ at })));
  let farthest = 0;
  for (let k = 0; k < 90 && shen.traveled < 0.96; k++) {
    shen.advance(shen.scaledS);
    farthest = Math.max(farthest, Math.hypot(...shen.place));
  }
  assert.ok(shen.traveled >= 0.96, `he has come ${shen.traveled} of the way`);
  assert.ok(farthest > 1.4 * r, `he was never farther than ${(farthest / L).toFixed(2)} lengths from its beginning`);
});

test('when more is asked than he can, he says how late he is, and arrives nevertheless', () => {
  const shen = new Shen(creature),
    S = shen.scaledS,
    stations = (when: number): Station[] => [
      { at: [0, 0, 0], when: 0 },
      { at: [0, 0, 1.5 * L], when },
    ];
  assert.equal(shen.late, 0);
  // at full pace he needs about 25 scaled seconds for it
  shen.travel(stations(8 * S));
  shen.advance(12 * S);
  // he should have been there for 4, and lies far before it
  assert.ok(shen.late > 4 * S && shen.late < 12 * S, `${shen.late / S} scaled s late`);
  for (let k = 0; k < 90 && shen.traveled < 0.98; k++) shen.advance(S);
  assert.ok(shen.traveled >= 0.98, `he has come ${shen.traveled} of the way`);
  assert.equal(shen.late, 0);
  shen.travel(stations(60 * S).map(({ at, when }) => ({ at: at.map((x, c) => x + shen.place[c]!) as unknown as Vec, when })));
  shen.advance(30 * S);
  assert.ok(shen.late < 3 * S, `with time enough he is ${shen.late / S} scaled s late`);
});

test('a single place is enough: he goes there from where he is', () => {
  const shen = new Shen(creature),
    goal: Vec = [0.8 * L, 0.2 * L, 1.2 * L];
  shen.travel([{ at: goal }]);
  const far = (): number => Math.hypot(...shen.place.map((x, c) => x - goal[c]!)) / L,
    from = far();
  shen.advance(45 * shen.scaledS);
  assert.ok(far() < 0.3, `from ${from.toFixed(2)} he has come to ${far().toFixed(2)} lengths`);
  shen.travel();
  assert.equal(shen.traveled, 0);
});
