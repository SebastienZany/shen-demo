/** A limb relaxed: where Huang caught only one of a pair pressed flat it is as round as the other one, and every bit that he carved stays. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CaughtLimb, STEPS } from '../measure/caught.ts';
import { lieTogether, relaxedOf } from '../measure/limb-form.ts';
import { limbByFlesh, LIMBS } from '../measure/measure-limb.ts';
import { normalsOf } from '../measure/refine.ts';
import { readSculpture } from '../measure/sculpture.ts';
import type { LimbSkin } from '../src/limb-skin.ts';
import { readCreature } from '../src/read-creature.ts';
import { cross, type Vec } from '../src/vec.ts';

type Place = readonly [x: number, y: number];

/** What a section is, measured on its area: where its middle lies, the radius of a circle as large, how many times as wide as thick it is, and which way it is wide, rad. */
interface Section {
  readonly middle: Place;
  readonly radius: number;
  readonly flat: number;
  readonly wide: number;
}
function section(outline: readonly Place[]): Section {
  // as many small triangles as the outline has points, all with one corner in the mean of them
  const [mx, my] = [0, 1].map((c) => outline.reduce((sum, p) => sum + p[c]!, 0) / outline.length) as [number, number],
    parts = outline.map(([x, y], k) => {
      const [p, q] = outline[(k + 1) % outline.length]!;
      return {
        corners: [
          [mx, my],
          [x, y],
          [p, q],
        ] as const,
        area: ((x - mx) * (q - my) - (p - mx) * (y - my)) / 2,
      };
    }),
    area = parts.reduce((sum, part) => sum + part.area, 0),
    // the mean over a triangle of anything square is that over the middles of its edges
    mean = (of: (x: number, y: number) => number): number =>
      parts.reduce(
        (sum, { corners, area: own }) =>
          sum +
          (own / 3) *
            corners.reduce((all, a, k) => {
              const b = corners[(k + 1) % 3]!;
              return all + of((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
            }, 0),
        0,
      ) / area,
    [a, b] = [mean((x) => x), mean((_, y) => y)],
    [xx, yy, xy] = [mean((x) => (x - a) ** 2), mean((_, y) => (y - b) ** 2), mean((x, y) => (x - a) * (y - b))],
    [half, differ] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
  return {
    middle: [a, b],
    radius: Math.sqrt(area / Math.PI),
    flat: Math.sqrt((half + differ) / (half - differ)),
    wide: Math.atan2(2 * xy, xx - yy) / 2,
  };
}

const LONG_M = 200,
  ROWS = 200,
  AROUND = 240,
  /** A tube: half its width and half its thickness, m, and which way it is wide, rad. */
  TUBE = { wide: 21, thick: 12, way: 0.6 },
  FLAT = Math.log(TUBE.wide / TUBE.thick);
/** Its outline, once around, with its middle at (x, y). */
const tubeAt = (x: number, y: number): readonly Place[] =>
  Array.from({ length: AROUND }, (_, k) => {
    const t = (2 * Math.PI * k) / AROUND,
      [u, v, c, s] = [TUBE.wide * Math.cos(t), TUBE.thick * Math.sin(t), Math.cos(TUBE.way), Math.sin(TUBE.way)];
    return [x + u * c - v * s, y + u * s + v * c];
  });
/** A straight line, with the tube around it whose middle lies at (x, y), measured. */
function measured(x: number, y: number): CaughtLimb {
  const limb = new CaughtLimb(Array.from({ length: STEPS + 1 }, (_, k): Vec => [0, 0, (k * LONG_M) / STEPS])),
    outline = tubeAt(x, y),
    rows = Array.from({ length: ROWS }, (_, row) => ((row + 0.5) * LONG_M) / ROWS);
  limb.measure(Float64Array.from(rows.flatMap((s) => outline.flatMap(([a, b]) => [s, Math.atan2(b, a), Math.hypot(a, b)]))));
  return limb;
}

test('how flat a limb is, and which way, comes out of the area of its sections, also where its line runs beside its middle', () => {
  for (const [x, y] of [
    [0, 0],
    [7, -3],
  ] as const) {
    // what closes to a tip is told as just before it
    for (const [a, b, , wide, slant] of measured(x, y).rings) {
      const on = (a * x + b * y) / (x * x + y * y || 1);
      assert.ok(
        x ? on > 0.3 && on < 1 : Math.hypot(a, b) < 1e-3,
        `beside ${x}, ${y} the skin is said to lie at ${a}, ${b}: that leads the line astray`,
      );
      // told by 24 directions its two edges are a little blunt
      assert.ok(Math.abs(Math.hypot(wide, slant) / FLAT - 1) < 0.05, `it is said to be ${Math.hypot(wide, slant)} flat, and not ${FLAT}`);
      assert.ok(Math.abs(Math.atan2(slant, wide) / 2 - TUBE.way) < 0.02, `it is said to be wide at ${Math.atan2(slant, wide) / 2}`);
    }
  }
});

test('a section is made no flatter than told by one even stretch: every bit of it keeps its share of the area', () => {
  const limb = measured(0, 0),
    laid = (flat: number, outline: readonly Place[]): readonly Place[] =>
      outline.map(([x, y]) => limb.texture(LONG_M / 3, Math.atan2(y, x), Math.hypot(x, y), flat)),
    // a small bump on its rim
    bump = Array.from({ length: 24 }, (_, k): Place => {
      const [[x, y], t] = [tubeAt(0, 0)[33]!, (2 * Math.PI * k) / 24];
      return [x + 2 * Math.cos(t), y + 2 * Math.sin(t)];
    }),
    before = section(bump).radius / section(tubeAt(0, 0)).radius,
    whole = section(laid(FLAT, tubeAt(0, 0))).radius;
  for (const [told, is] of [
    [0, 1],
    [FLAT / 2, Math.exp(FLAT / 2)],
    [FLAT, Math.exp(FLAT)],
    [FLAT + 1, Math.exp(FLAT)],
  ] as const) {
    const { middle, radius, flat, wide } = section(laid(told, tubeAt(0, 0))),
      after = section(laid(told, bump)).radius / radius;
    assert.ok(Math.hypot(...middle) < 1e-3, `told ${told}: its middle lies at ${middle}`);
    assert.ok(
      Math.abs(radius / whole - 1) < 1e-6 && Math.abs(radius - 1) < 0.03,
      `told ${told}: it is as large as a circle of radius ${radius}`,
    );
    assert.ok(Math.abs(flat / is - 1) < 0.03, `told ${told}: it is ${flat} times as wide as thick, and not ${is}`);
    if (told) assert.ok(Math.abs(wide - TUBE.way) < 0.03, `told ${told}: it is wide at ${wide}`);
    assert.ok(Math.abs(after / before - 1) < 0.02, `told ${told}: a bump is ${after / before} times as large as it was`);
  }
});

test('of two that are the same limb the rounder one tells how flat it is relaxed, evenly along the relaxed limb; what both have stays, and the very tip', () => {
  // the same taper caught at two lengths
  const caught = (longM: number, flatAt: (share: number) => number) => {
      const half = Array.from({ length: STEPS + 1 }, (_, k) => (20 - (15 * k) / STEPS) * Math.sqrt(500 / longM));
      return { longM, half, flat: half.map((_, k) => flatAt(k / STEPS)) };
    },
    ribbon = caught(400, () => 0.3),
    // the same ribbon, pressed besides
    pressed = caught(650, (x) => (x > 0.05 && x < 0.3 ? 0.7 : 0.3)),
    // flat over its first half, then round
    other = caught(500, (x) => (x < 0.5 ? 1 : 0)),
    relaxed = relaxedOf([ribbon, pressed]),
    flatOf = (...all: readonly ReturnType<typeof caught>[]): readonly (readonly number[])[] =>
      lieTogether(
        // each with a tip of its own
        all.map((carved, k) => ({ carved, relaxed: { ...relaxed, tip: relaxed.tip * (1 + k) } })),
        relaxed,
      ).map(({ flat }) => flat);
  for (const flat of flatOf(ribbon, pressed)) for (const x of flat) assert.ok(Math.abs(x - 0.3) < 1e-9, `relaxed it is ${x} flat`);
  assert.deepEqual(flatOf(ribbon), [ribbon.flat], 'alone it is as flat as he has it');
  // each may be the rounder one, here the one and there the other
  const [one, two] = flatOf(ribbon, other) as [readonly number[], readonly number[]];
  for (const flat of [one, two]) {
    assert.ok(Math.abs(flat[20]! - 0.3) < 1e-9 && Math.abs(flat[80]!) < 1e-9, `relaxed it is ${flat[20]} and ${flat[80]} flat`);
    // it goes over from the one to the other little by little, and is nowhere flatter than either
    const steps = flat.slice(20, 80).map((x, k) => x - flat[21 + k]!);
    assert.ok(Math.max(...steps) < 0.05 && Math.min(...steps) > -1e-9, `from step to step it changes by up to ${Math.max(...steps)}`);
  }
  assert.ok(one.every((x, k) => x <= ribbon.flat[k]! + 1e-9) && two.every((x, k) => x <= other.flat[k]! + 1e-9));
  assert.ok(Math.abs(one.at(-1)! - 0.3) < 1e-9 && Math.abs(two.at(-1)!) < 1e-9, 'each ends in the tip that he gave it');
});

/** The first pieces, where a limb flares out into the body and its line runs beside its middle; and the last ones, that close to the tip which he gave each. */
const BASE = 4,
  TIP = 4;
/** Farther on the middle of a section lies no farther from its line than so many times its radius; and one of a pair is no more than so many times as flat as the other one, from the root on. */
const OFF = 0.15,
  FLATTER = 1.15,
  /** A section with a gap wider than this, rad, is not closed. */
  GAP = 1;
const BOTH = ['left', 'right'] as const;
type Sections = readonly (Section | undefined)[];
/** The skin of a limb cut across in the middle of every piece but the last ones; undefined where a cut is not closed around its line, or goes through a triangle with a point that does not count. */
function sectionsOf(
  { point, piece, along, round }: LimbSkin,
  pieces: number,
  { index, weld }: { readonly index: ArrayLike<number>; readonly weld: ArrayLike<number> },
  counts: (i: number) => boolean = () => true,
): Sections {
  const slot = new Map(Array.from(point, (p, i) => [weld[p]!, i])),
    cuts = Array.from({ length: pieces - TIP }, (): Place[] | undefined => []),
    at = (i: number): number => piece[i]! + along[i]!;
  for (let t = 0; t < index.length; t += 3) {
    const three = [0, 1, 2].map((e) => slot.get(weld[index[t + e]!]!));
    if (!three.every((i) => i !== undefined)) continue;
    three.forEach((i, e) => {
      const k = three[(e + 1) % 3]!,
        [low, high] = [Math.min(at(i), at(k)), Math.max(at(i), at(k))];
      for (let j = Math.max(0, Math.ceil(low - 0.5)); j < cuts.length && j + 0.5 < high; j++) {
        const f = (j + 0.5 - at(i)) / (at(k) - at(i));
        if (!three.every(counts)) cuts[j] = undefined;
        cuts[j]?.push([0, 1].map((c) => round[i * 2 + c]! + f * (round[k * 2 + c]! - round[i * 2 + c]!)) as unknown as Place);
      }
    });
  }
  return cuts.map((cut) => {
    const outline = cut?.map((place) => ({ place, angle: Math.atan2(place[1], place[0]) })).sort((a, b) => a.angle - b.angle) ?? [],
      gaps = outline.map(({ angle }, k) => (outline[k + 1]?.angle ?? outline[0]!.angle + 2 * Math.PI) - angle);
    return outline.length > 5 && Math.max(...gaps) < GAP ? section(outline.map(({ place }) => place)) : undefined;
  });
}
/** Where both are told they are equally flat, and beyond the base their lines run through their middles. Gives how many places were compared. */
function areAlike(limb: string, both: readonly [Sections, Sections]): number {
  both.forEach((sections, which) => {
    sections.slice(BASE).forEach((one, k) => {
      const share = one ? Math.hypot(...one.middle) / one.radius : 0;
      assert.ok(
        share < OFF,
        `${limb}, ${BOTH[which]}: at piece ${k + BASE} the middle lies ${share.toFixed(2)} of the radius beside the line`,
      );
    });
  });
  const told = both[0].flatMap((one, j) => (one && both[1][j] ? [{ j, flats: [one.flat, both[1][j].flat] as const }] : []));
  for (const { j, flats } of told)
    assert.ok(
      Math.max(...flats) / Math.min(...flats) < FLATTER,
      `${limb}: at piece ${j} the left one is ${flats.map((x) => x.toFixed(2)).join(' times as wide as thick, the right one ')}`,
    );
  return told.length;
}
const pairs = LIMBS.filter(({ keeps, side }) => !keeps && side === 'left').map(({ limb }) => limb);

test('the two of every pair of arms, feelers and whiskers are equally round from the root on, however flat he pressed the one', () => {
  const body = readSculpture();
  assert.equal(pairs.length, 6);
  for (const limb of pairs) {
    // as the limb alone takes its skin, before that goes over into the body
    const [left, right] = BOTH.map((side) => {
      const { model, skin } = limbByFlesh(body, LIMBS.find((one) => one.limb === limb && one.side === side)!);
      return sectionsOf(skin, model.pieces, body);
    });
    const compared = areAlike(limb, [left!, right!]);
    assert.ok(compared > 0.8 * left!.length, `${limb}: only ${compared} of ${left!.length} pieces are told`);
  }
});

test('so he swims: wherever their skin belongs to them alone the two of a pair are equally round', () => {
  const creature = readCreature();
  for (const limb of pairs) {
    const [left, right] = BOTH.map((side) => {
      const { model, skin } = creature.limbs.find((one) => one.model.name === `${limb}, ${side}`)!;
      return sectionsOf(skin, model.pieces, creature, (i) => skin.grown[i]! > 0.99);
    });
    const compared = areAlike(limb, [left!, right!]);
    assert.ok(compared > 0.6 * left!.length, `${limb}: only ${compared} of ${left!.length} pieces are told`);
  }
});

test('relaxed, no triangle of arms, feelers and whiskers lies folded over its neighbors', () => {
  const body = readSculpture(),
    { position, triangles, index, weld } = body,
    looks = normalsOf(position, index, weld),
    onLimb = new Uint8Array(position.length / 3),
    way = (a: number, b: number): Vec => [0, 1, 2].map((c) => position[b * 3 + c]! - position[a * 3 + c]!) as unknown as Vec;
  for (const plan of LIMBS) {
    if (plan.keeps) continue;
    const { point, grown } = limbByFlesh(body, plan).skin;
    // what has not grown out of the body yet lies as he carved it, folds and all
    point.forEach((p, i) => (onLimb[weld[p]!] = Number(grown[i]! > 0.5)));
  }
  let looked = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    if (![a, b, c].every((p) => onLimb[p]) || a === b || b === c || a === c) continue;
    looked++;
    const out = cross(way(a, b), way(a, c)),
      alike = [a, b, c].reduce((sum, p) => sum + out[0] * looks[p * 3]! + out[1] * looks[p * 3 + 1]! + out[2] * looks[p * 3 + 2]!, 0);
    assert.ok(alike >= 0, `triangle ${t / 3} at ${position.slice(a * 3, a * 3 + 3)} looks away from its corners`);
  }
  assert.ok(looked > 10000, `only ${looked} triangles were looked at`);
});
