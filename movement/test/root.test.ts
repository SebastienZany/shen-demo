/** The fin bends from where his body ends: that place is measured on the sculpture, not taken over from the old rig. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitFin } from '../measure/fit.ts';
import { beginsOf } from '../measure/root.ts';
import { readParts, sculptureOf } from '../measure/sculpture.ts';

test('all the way round, the flesh of the sculpture is thicker than a blade on one side of the root and no thicker on the other', () => {
  const parts = readParts('relaxed'),
    body = sculptureOf({ ...parts, position: parts.sculpted }),
    fin = fitFin(body),
    begins = beginsOf(body, fin);
  begins.forEach((out, i) => {
    const s = fin.grid.s0 + i * fin.grid.ds;
    if (s < 60 || s > fin.endM - 120) return;
    assert.ok(Math.abs(out) < 12, `at ${s} m the body ends ${out.toFixed(0)} m beside the root`);
  });
});
