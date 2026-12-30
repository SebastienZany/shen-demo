/**
 * Owns: measuring the whole creature once. Run: node measure/measure-creature.ts   writes data/shen.json and data/shen.bin
 * Does not own: how each part is measured.
 */
import { writeFileSync } from 'node:fs';
import { pack, type Creature } from '../src/creature.ts';
import { BODY_FILE, HEAD_FILE } from '../src/read-creature.ts';
import { fitFin } from './fit.ts';
import { planesOf } from '../src/fin-skin.ts';
import { BODY_M, EDGE_SURPLUS, KNOTS, measureFin, placesAt } from './measure.ts';
import { measureAnswers } from './measure-answers.ts';
import { measureBreath } from './measure-breath.ts';
import { measureClear } from './measure-clear.ts';
import { measureEye } from './measure-eyes.ts';
import { LIMBS, measureLimb } from './measure-limb.ts';
import { isOnHead, measureNeck } from './measure-neck.ts';
import { measureHull } from './measure-hull.ts';
import { measureTrunk, trunkSkin, trunkSolid } from './measure-trunk.ts';
import { momentOf, type Made } from './moment.ts';
import { readRoom } from './room.ts';
import { readSculpture } from './sculpture.ts';
import { measureTwist, twisted } from './untwist.ts';

export function measureCreature(knots = KNOTS, surplus = EDGE_SURPLUS): Creature {
  const body = readSculpture(),
    fin = fitFin(body),
    room = readRoom(),
    model = measureFin(fin, room, knots, surplus);
  const limbs = LIMBS.map((plan) => {
      const limb = measureLimb(body, plan);
      return { ...limb, swims: plan.swims, onHead: isOnHead(limb.model), clears: [0, 0] as const, leaves: [0, 0] as const };
    }),
    neck = measureNeck(body, fin, limbs),
    trunk = measureTrunk(body, fin, model, limbs, neck.at),
    closed = trunkSkin(body, fin, limbs),
    solid = trunkSolid(body, closed);
  const { beginM, tailM, endM, moves } = fin,
    { weightSlope: _, ...rays } = placesAt(
      fin,
      room,
      knots,
      moves.grid.lean.map((_, i) => moves.grid.s0 + i * moves.grid.ds),
    );
  const carvedSo: Made = {
    lengthM: BODY_M,
    position: body.position,
    index: body.index,
    weld: body.weld,
    uv: body.uv,
    trunk,
    solid,
    hull: measureHull(body.position, closed),
    neck,
    eyes: (['left', 'right'] as const).map((side) => measureEye(body, side)),
    breath: measureBreath(body, fin, limbs, solid),
    limbs,
    fin: { coat: { beginM, tailM, endM, ...moves, rays, planes: planesOf(moves.grid, fin.planeAt) }, model },
  };
  const fromFin = measureClear(carvedSo),
    made: Made = { ...carvedSo, limbs: limbs.map((limb, k) => ({ ...limb, ...fromFin[k]! })) };
  // his own file is rolled along the trunk, and the relaxed body is not
  const twist = measureTwist(readSculpture('body')),
    carved = Float32Array.from({ length: body.sculpted.length }),
    { sculpted } = body;
  for (let p = 0; p < carved.length; p += 3) carved.set(twisted(twist, [sculpted[p]!, sculpted[p + 1]!, sculpted[p + 2]!]), p);
  return { ...made, moment: momentOf(body, made, carved), answers: measureAnswers(made) };
}

if (import.meta.main) {
  const { head, body } = pack(measureCreature());
  writeFileSync(HEAD_FILE, head);
  writeFileSync(BODY_FILE, body);
  console.log(`creature: ${(body.length / 1e6).toFixed(1)} MB of numbers, ${(head.length / 1e3).toFixed(0)} KB of head`);
}
