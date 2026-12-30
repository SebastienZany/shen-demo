/** The skin that a game shows (coat.ts) and the one that films and checks are made with (posed.ts) are the same. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Coat } from '../src/coat.ts';
import { bentAt, MODES } from '../src/fin-form.ts';
import { fitFin } from '../measure/fit.ts';
import { LIMB } from '../src/flesh.ts';
import { Limb } from '../src/limb.ts';
import { LIMBS, measureLimb } from '../measure/measure-limb.ts';
import { Posed } from '../measure/posed.ts';
import { readCreature } from '../src/read-creature.ts';
import { readSculpture } from '../measure/sculpture.ts';

test('fin, limbs, eyes, neck and breath are laid alike in games and in films', () => {
  const creature = readCreature(),
    body = readSculpture(),
    limbs = LIMBS.map((plan) => measureLimb(body, plan)).map(({ model, skin }) => ({ limb: new Limb(model, LIMB), skin })),
    posed = new Posed(body, fitFin(body), limbs, creature.neck, creature.eyes, creature.breath),
    wave = (count: number, size: number): Float64Array => Float64Array.from({ length: count }, (_, k) => size * Math.sin(k * 1.7)),
    // turn, curl and reach
    bends = wave(creature.fin.model.knots * MODES, 0.3),
    // bends and stretches
    curls = limbs.map(({ limb }) => wave(limb.u.length, 0.4)),
    neck = [0.1, -0.25, 0.08],
    eyes = [0.1, 0.3, 0, 0.1, 0.2, 0, 0.5];
  const shown = new Coat(creature).lay(bends, curls, neck, eyes, 0.004);
  limbs.forEach(({ limb }, k) => {
    limb.lay(curls[k]!);
  });
  const { rays, grid } = creature.fin.coat,
    filmed = posed.lay(
      grid.lean.map((_, i) => bentAt(rays, bends, i)),
      neck,
      eyes,
      0.004,
    );
  let most = 0;
  for (let p = 0; p < shown.length; p++) most = Math.max(most, Math.abs(shown[p]! - filmed[p]!));
  assert.ok(most < 0.01, `${most} m apart, on 1,640`);
});
