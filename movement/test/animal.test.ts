/** What the balance promises, checked on the Shen himself. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCreature } from '../src/read-creature.ts';
import { Pilot, type Wishes } from '../src/pilot.ts';
import { Swimmer } from '../src/swimmer.ts';
import { STILL } from '../src/water.ts';

const creature = readCreature();

interface Flight {
  readonly shen: Swimmer;
  readonly turns: number;
}
function fly(beats: number, wishes: Wishes, lengthOf: (step: number) => number, every?: (shen: Swimmer, time: number) => void): Flight {
  const shen = new Swimmer(creature),
    pilot = new Pilot(creature);
  let time = 0,
    turns = 0;
  for (let step = 0; time < beats - 1e-9; step++) {
    const h = Math.min(lengthOf(step), beats - time);
    shen.step(h, pilot.steer(h, wishes, shen.animal.pose, shen.animal.speed, shen.pace), STILL);
    time += h;
    turns = Math.max(turns, shen.animal.turns);
    every?.(shen, time);
  }
  return { shen, turns };
}
const even = (steps: number) => () => 1 / steps;
const cruise: Wishes = { pace: 0.8 * creature.answers.fullPace, turn: 0, climb: 0 };
const { shen: swum } = fly(32, cruise, even(32));

test('he swims as fast as wished, straight, upright and at his height', () => {
  const { pose, speed } = swum.animal;
  assert.ok(Math.abs(swum.pace / cruise.pace - 1) < 0.06, `pace ${swum.pace}`);
  assert.ok(Math.abs(Math.atan2(pose.turn[2]!, pose.turn[8]!)) < 0.05, 'heading'); // his looks aside turn him a little
  assert.ok(Math.abs(Math.atan2(pose.turn[3]!, pose.turn[4]!)) < 0.01, 'lean');
  assert.ok(Math.abs(pose.place[1]!) < 0.03, `height ${pose.place[1]}`);
  assert.ok(Math.abs(speed[1]!) < 0.003, 'rises');
});

test('the book of energy closes: what the muscles give is found again', () => {
  const { book } = swum.animal,
    used = book.heatInFlesh + book.heatInWater + book.stored,
    given = book.muscles + book.wind;
  assert.ok(Math.abs(used / given - 1) < 0.03, `${((used / given) * 100).toFixed(1)} %`);
});

test('the way hangs little on the length of the steps: by 5 percent of it as he is moved, by 13 when they are half as fine', () => {
  const coarse = fly(12, cruise, even(16)).shen,
    fine = fly(12, cruise, even(48)).shen,
    uneven = fly(12, cruise, (step) => (step % 3 ? 1 / 40 : 1 / 24)).shen,
    way = fine.animal.pose.place[2]!;
  for (const [other, off] of [
    // half as fine as he is ever moved, and about as fine
    [coarse, 0.13],
    [uneven, 0.05],
  ] as const)
    for (let c = 0; c < 3; c++)
      assert.ok(
        Math.abs(other.animal.pose.place[c]! - fine.animal.pose.place[c]!) < off * way,
        `axis ${c}: ${other.animal.pose.place[c]} and ${fine.animal.pose.place[c]}`,
      );
});

test('he turns as told and then keeps the course he was told', () => {
  const shen = new Swimmer(creature),
    pilot = new Pilot(creature),
    h = 1 / 32;
  let before = 0,
    all = 0,
    at = 0,
    ends = 0;
  for (let step = 0; step < 44 * 32; step++) {
    const turn = step < 14 * 32 ? 0.5 : 0,
      R = shen.animal.pose.turn;
    shen.step(h, pilot.steer(h, { pace: cruise.pace / 2, turn, climb: 0 }, shen.animal.pose, shen.animal.speed, shen.pace), STILL);
    const now = Math.atan2(R[2]!, R[8]!);
    all += now - before - 2 * Math.PI * Math.round((now - before) / 2 / Math.PI);
    before = now;
    if (step === 30 * 32) at = all;
    // he sways a little, so it is the mean of some beats that counts
    if (step >= 36 * 32) ends += all / (8 * 32);
  }
  const told = 0.5 * creature.answers.fullTurn * 14;
  assert.ok(Math.abs(at / told - 1) < 0.05, `turned ${at}, told ${told}`);
  assert.ok(Math.abs(ends / told - 1) < 0.03, `ends at ${ends}, told ${told}`);
});

test('at rest in still water without muscles he stays where he is', () => {
  const shen = new Swimmer(creature);
  for (let step = 0; step < 32; step++) shen.animal.step(1 / 32, STILL);
  assert.ok(Math.hypot(...shen.animal.pose.place) < 0.002, `${Math.hypot(...shen.animal.pose.place)}`);
});

test('even a short word is enough to turn him the way he is told, though his head pushes his body the other way first', () => {
  for (const [side, lasts] of [
    [1, 0.5],
    [-1, 1],
  ] as const) {
    const shen = new Swimmer({ ...creature, limbs: [] }),
      pilot = new Pilot(creature, 3);
    let before = 0;
    for (let step = 0; step < 24 * 32; step++) {
      const { pose, speed } = shen.animal;
      if (step === 8 * 32) before = Math.atan2(pose.turn[2]!, pose.turn[8]!);
      const turn = step >= 8 * 32 && step < (8 + lasts) * 32 ? side : 0;
      shen.step(1 / 32, pilot.steer(1 / 32, { pace: 0.05, turn, climb: 0 }, pose, speed, shen.pace), STILL);
    }
    const { turn } = shen.animal.pose,
      went = (Math.atan2(turn[2]!, turn[8]!) - before) / creature.answers.fullTurn;
    assert.ok(Math.abs(went - side * lasts) < 0.4, `told ${side * lasts}, went ${went} times what he turns in a scaled s`);
  }
});

test('a heading is taken by the shorter way and kept, and rising through a standstill his nose does not flip', () => {
  const bare = { ...creature, limbs: [] },
    shen = new Swimmer(bare),
    pilot = new Pilot(creature, 2),
    { fullPace } = creature.answers,
    RISES = 36;
  let least = Infinity,
    most = -Infinity;
  for (let step = 0; step < (RISES + 16) * 32; step++) {
    const { pose, speed } = shen.animal,
      time = step / 32;
    // first to 160 degrees to his right, told as 200 to his left; then up, while his pace goes from ahead to back
    shen.step(
      1 / 32,
      pilot.steer(
        1 / 32,
        {
          pace: fullPace * (time < RISES ? 0.3 : 0.3 - (time - RISES) / 40),
          turn: 0,
          course: (200 * Math.PI) / 180,
          climb: time < RISES ? 0 : 0.2 * fullPace,
        },
        pose,
        speed,
        shen.pace,
      ),
      STILL,
    );
    const nose = Math.asin(pose.turn[5]!) * 57.3;
    if (step === 8 * 32) assert.ok(Math.atan2(pose.turn[2]!, pose.turn[8]!) < 0, 'he goes to his right');
    if (step === (RISES - 1) * 32) {
      const off = ((Math.atan2(pose.turn[2]!, pose.turn[8]!) * 180) / Math.PI + 160) % 360;
      assert.ok(Math.abs(off) < 6, `he is ${off} degrees beside the heading`);
    }
    if (time > RISES) {
      least = Math.min(least, nose);
      most = Math.max(most, nose);
    }
  }
  assert.ok(most < 14 && least > -8, `his nose went from ${least} to ${most}`);
});

test('steps of changing length lead him through a turn the same way', () => {
  const bare = { ...creature, limbs: [] },
    turned = (lengthOf: (step: number) => number): number => {
      const shen = new Swimmer(bare),
        pilot = new Pilot(creature, 4);
      for (let step = 0, time = 0; time < 26; step++) {
        const h = lengthOf(step),
          { pose, speed } = shen.animal;
        shen.step(h, pilot.steer(h, { pace: 0.05, turn: time > 6 && time < 12 ? 0.6 : 0, climb: 0 }, pose, speed, shen.pace), STILL);
        time += h;
      }
      const { turn } = shen.animal.pose;
      return (Math.atan2(turn[2]!, turn[8]!) * 180) / Math.PI;
    },
    evenly = turned(() => 1 / 32);
  for (const lengthOf of [(step: number) => (step % 3 ? 1 / 40 : 1 / 22), (step: number) => (step % 17 ? 1 / 32 : 1 / 90)])
    assert.ok(Math.abs(turned(lengthOf) - evenly) < 2.5, `${turned(lengthOf)} instead of ${evenly} degrees`);
});
