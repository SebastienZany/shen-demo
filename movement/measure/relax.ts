/**
 * Owns: the relaxed Shen that all movement starts from. Huang caught him in the middle of a movement; this works back to the
 *   body behind that moment, each step a map through which no skin can fold:
 *   0. his whiskers, whose few long faces lay folded over each other, get a clean skin (thin-forms.ts);
 *   1. the twist of his trunk is undone (untwist.ts), and tips that end early in the coarser file are led out to where they
 *      end in the fine one (lead.ts);
 *   2. where his body ends and his fin begins is measured (root.ts), and which skin belongs to his short limbs
 *      (short-limbs.ts); long triangles of fin and limbs are split, so that they can bend smoothly (refine.ts);
 *   3. the fin becomes an even blade that lies along a calm line (relax-fin.ts); his flanks stay as he carved them;
 *   4. arms, feelers and whiskers taper evenly and are straight, their flesh spread as it is when nothing pulls or presses,
 *      left and right alike (measure-limb.ts). Claws and tendrils keep the form that he gave them;
 *   5. the few triangles that lay folded over their neighbors on these limbs, or came to on the fin, are spread out (unfold.ts).
 *   Only the form is changed. What he carved into it, ridges, strands and suckers, rides along whole; it is taken from his fine
 *   original, which goes the same way point by point (original.ts).
 * His own files stay as they are. Does not own: how he moves.
 * Run: node measure/relax.ts FINE.obj   writes data/relaxed.* and data/original.*; then node measure/room.ts and
 *   node measure/measure-creature.ts. Without his fine original the coarser mesh has to tell everything by itself.
 */
import { writeFileSync } from 'node:fs';
import { STEPS } from './caught.ts';
import { Chain } from '../src/chain.ts';
import { fitFin } from './fit.ts';
import { laySkin, type LimbSkin } from '../src/limb-skin.ts';
import { BODY_M } from './measure.ts';
import { catchLimbs, formOf, limbByFlesh, LIMBS, ownersOf, skinOn, sourceOf, thickOf } from './measure-limb.ts';
import { ledOut } from './lead.ts';
import { bindUpright, carryAlong, readOriginal, toldAlong, type Bound, type Original } from './original.ts';
import { normalsOf, refine, type Mesh } from './refine.ts';
import { relaxFin } from './relax-fin.ts';
import { rooted } from './root.ts';
import { readParts, sculptureOf, type Parts, type Sculpture } from './sculpture.ts';
import { withShortLimbs } from './short-limbs.ts';
import { cleaned } from './thin-forms.ts';
import { openNewFolds, unfold } from './unfold.ts';
import { measureTwist, untwisted } from './untwist.ts';
import type { Vec } from '../src/vec.ts';

/** Skin that has gone farther than so with the fin was laid anew there, m. */
const LAID_M = 0.5;
/** Longest edge of a triangle where he bends, on fin and limbs, m; and on a limb against half its thickness as well, but no shorter than the last, m. */
const EDGE_M = 8,
  LIMB_EDGE = 0.8,
  SHORTEST_M = 1.5;

export interface Relaxed {
  readonly parts: Parts;
  /** His fine original on the relaxed body, m; when it was given. */
  readonly fine: Original | undefined;
  readonly said: readonly string[];
}

export function relaxed(caught: Parts, caughtFine?: Original): Relaxed {
  const { his, original, said } = cleaned(caught, caughtFine),
    twist = measureTwist(sculptureOf(his)),
    back = (place: Vec): Vec => untwisted(twist, place),
    straightened = (places: Float32Array): Float32Array => {
      const out = new Float32Array(places.length);
      for (let p = 0; p < places.length; p += 3) out.set(back([places[p]!, places[p + 1]!, places[p + 2]!]), p);
      return out;
    },
    roll = (z: number): string => `${((twist.rollAt(z) * 180) / Math.PI).toFixed(1)} deg`;
  said.push(`trunk: rolled by ${roll(-700)} at the tail and ${roll(100)} at the head, undone`);
  const upright = straightened(his.position),
    jointPlace = Object.fromEntries(Object.entries(his.jointPlace).map(([name, place]) => [name, back(place)])),
    points = original && straightened(original.points),
    outside =
      points &&
      normalsOf(
        points,
        original.triangles,
        Uint32Array.from({ length: points.length / 3 }, (_, p) => p),
      ),
    reaching = points && ledOut(sculptureOf({ ...his, position: upright, sculpted: upright }), upright, points, outside!),
    whole = reaching?.places ?? upright,
    split = refined(withShortLimbs(rooted({ ...his, position: whole, sculpted: whole, jointPlace }), back)),
    coarse = sculptureOf(split),
    bound = points && bindUpright(points, coarse, coarse.sculpted, outside!);
  if (reaching) said.push(`tips: ${reaching.led} points led out to where the fine original ends, by up to ${reaching.most.toFixed(1)} m`);
  said.push(
    `mesh: ${(split.position.length - upright.length) / 3} points added to ${upright.length / 3}, ${split.index.length / 3} triangles`,
  );
  if (points) said.push(`his fine original: ${points.length / 3} points, ${original.triangles.length / 3} triangles go along`);
  const limbs = catchLimbs(points ? { points, triangles: original.triangles, owner: ownersAlong(coarse, bound!) } : sourceOf(coarse)).map(
      ({ moment }) => moment,
    ),
    parts = { ...split, limbs },
    body = sculptureOf(parts),
    { wide, off, to: position } = relaxFin(body);
  said.push(`fin: an even blade ${wide.toFixed(0)} m wide; the sculpture was up to ${(off * 100).toFixed(0)} percent off that`);
  const fine = points && carryAlong(points, bound!, body, body.sculpted, position);
  if (fine) {
    const laid = Float32Array.from({ length: position.length / 3 }, (_, p) =>
        Number([0, 1, 2].some((c) => Math.abs(position[p * 3 + c]! - body.position[p * 3 + c]!) > LAID_M)),
      ),
      { moved, left } = openNewFolds(fine, points, original.triangles, toldAlong(bound!, body, laid));
    said.push(`fin: ${moved} fine points settled where they had overtaken one another; ${left} edges are still sharper than his`);
  }
  const onLimb = new Uint8Array(position.length / 3);
  for (const plan of LIMBS) {
    if (plan.keeps) continue;
    const { model, skin } = limbByFlesh(body, plan),
      { limb, relaxed: form, lies } = formOf(body, plan),
      chain = new Chain(model);
    layOver(skin, chain, position);
    skin.point.forEach((p, k) => {
      if (skin.grown[k]! > 0.5) onLimb[body.weld[p]!] = 1;
    });
    if (fine) {
      // every fine point beside skin of the limb, by how far that has grown out of the body there
      const grownThere = new Float32Array(body.position.length / 3);
      skin.point.forEach((p, k) => {
        grownThere[body.weld[p]!] = skin.grown[k]!;
      });
      const grown = toldAlong(bound!, body, grownThere),
        own = [...grown.keys()].filter((p) => grown[p]! > 0);
      layOver(
        skinOn(
          own,
          points,
          limb,
          form,
          lies,
          model.pieces,
          Float32Array.from(own, (p) => grown[p]!),
        ),
        chain,
        fine,
      );
    }
    const inside = lies.stretch.slice(STEPS / 20, -STEPS / 20);
    said.push(
      `${model.name}: relaxed ${form.longM.toFixed(0)} m long, ${(2 * form.rootM).toFixed(0)} m thick at the root; in the sculpture its flesh is stretched ${Math.min(...inside).toFixed(2)} to ${Math.max(...inside).toFixed(2)} times`,
    );
  }
  const { moved, left } = unfold(position, body.index, body.weld, onLimb);
  said.push(`${moved} points moved along the skin where triangles lay folded; ${left} triangles are still so`);
  return { parts: { ...parts, position }, fine: fine && { points: fine, triangles: original.triangles }, said };
}

/** Lays the skin of a limb where the limb takes it, as far as it has grown out of the body. */
function layOver(skin: LimbSkin, limb: Chain, position: Float32Array): void {
  const place = new Float32Array(skin.point.length * 3);
  laySkin(skin, limb, BODY_M, place);
  skin.point.forEach((p, k) => {
    for (let c = 0; c < 3; c++) position[p * 3 + c]! += skin.grown[k]! * (place[k * 3 + c]! - position[p * 3 + c]!);
  });
}

/** Which limb owns every fine point: that of the nearest corner of its triangle. */
function ownersAlong(body: Sculpture, { triangle, share }: Bound): Int8Array {
  const owner = ownersOf(body);
  return Int8Array.from(triangle, (t, p) => {
    const [b, c] = [share[p * 2]!, share[p * 2 + 1]!],
      a = 1 - b - c;
    return owner[body.triangles[t + (a >= b && a >= c ? 0 : b >= c ? 1 : 2)]!]!;
  });
}

/** Splits what is too coarse on fin and limbs. */
function refined(parts: Parts): Parts {
  const body = sculptureOf(parts),
    longest = new Array<number>(parts.position.length / 3).fill(Infinity),
    thick = thickOf(body);
  for (const p of fitFin(body).moves.skin.point) longest[p] = EDGE_M;
  thick.forEach((half, p) => {
    if (half > 0) longest[p] = Math.min(longest[p]!, EDGE_M, Math.max(LIMB_EDGE * half, SHORTEST_M));
  });
  // every point of a place on the skin has to say the same
  body.weld.forEach((first, p) => {
    longest[first] = Math.min(longest[first]!, longest[p]!);
  });
  body.weld.forEach((first, p) => {
    longest[p] = longest[first]!;
  });
  const mesh: Mesh = {
    points: Array.from(parts.position),
    uv: Array.from(parts.uv),
    layout: Array.from(parts.layout),
    joints: Array.from(parts.joints),
    weights: Array.from(parts.weights),
    weld: Array.from(body.weld),
    index: Array.from(parts.index),
    longest,
  };
  refine(mesh);
  const points = Float32Array.from(mesh.points);
  return {
    ...parts,
    position: points,
    sculpted: points,
    index: Uint32Array.from(mesh.index),
    joints: Uint32Array.from(mesh.joints),
    weights: Float32Array.from(mesh.weights),
    uv: Float32Array.from(mesh.uv),
    layout: Float32Array.from(mesh.layout),
  };
}

/** Plain numbers into one file, one behind the other, and where each begins into another beside it. */
function write(name: string, arrays: Readonly<Record<string, Float32Array | Uint32Array | undefined>>, more: object): void {
  const parts: Buffer[] = [],
    where: Record<string, { at: number; count: number }> = {};
  let at = 0;
  for (const [key, list] of Object.entries(arrays)) {
    if (!list) continue;
    where[key] = { at, count: list.length };
    parts.push(Buffer.from(list.buffer, list.byteOffset, list.byteLength));
    at += list.byteLength;
  }
  writeFileSync(new URL(`../data/${name}.bin`, import.meta.url), Buffer.concat(parts));
  writeFileSync(new URL(`../data/${name}.json`, import.meta.url), JSON.stringify({ where, ...more }));
}

if (import.meta.main) {
  const his = readParts('body'),
    [file] = process.argv.slice(2),
    { parts, fine, said } = relaxed(his, file ? readOriginal(file) : undefined),
    { names, fins, jointPlace, limbs, ...arrays } = parts;
  write('relaxed', arrays, { names, fins, jointPlace, limbs });
  if (fine) write('original', { points: fine.points, triangles: fine.triangles }, {});
  for (const line of said) console.log(line);
}
