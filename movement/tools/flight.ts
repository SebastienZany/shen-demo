/** Owns: reading a flight (tools/fly.ts) and laying the whole skin at any moment of it. Does not own: judging or drawing it. */
import { readFileSync } from 'node:fs';
import { bentAt, MODES } from '../src/fin-form.ts';
import { fitFin, type FinSurface } from '../measure/fit.ts';
import { Limb } from '../src/limb.ts';
import { LIMBS, measureLimb } from '../measure/measure-limb.ts';
import { measureBreath } from '../measure/measure-breath.ts';
import { measureEye } from '../measure/measure-eyes.ts';
import { measureNeck } from '../measure/measure-neck.ts';
import { trunkSkin, trunkSolid } from '../measure/measure-trunk.ts';
import { placesAt } from '../measure/measure.ts';
import { Posed } from '../measure/posed.ts';
import { readRoom } from '../measure/room.ts';
import { readSculpture } from '../measure/sculpture.ts';
import { LIMB } from '../src/flesh.ts';

export const body = readSculpture();
/** Where the three numbers of the neck, the seven of the eyes and the one of his breath stand in a row, in flights that have them. */
const NECK = 7,
  EYES = 10,
  BREATH = 17;
/** The splines that lay the fin are read at every ray of its net. */
interface Reader {
  readonly fin: FinSurface;
  readonly places: ReturnType<typeof placesAt>;
}
const readers = new Map<number, Reader>();
function readerOf(knots: number): Reader {
  const known = readers.get(knots);
  if (known) return known;
  const fin = fitFin(body),
    made = {
      fin,
      places: placesAt(
        fin,
        readRoom(),
        knots,
        fin.grid.lean.map((_, i) => fin.grid.s0 + i * fin.grid.ds),
      ),
    };
  readers.set(knots, made);
  return made;
}

export class Flight {
  readonly body = body;
  readonly name: string;
  readonly steps: number;
  readonly beats: number;
  readonly pace: readonly number[];
  readonly fin: FinSurface;
  readonly posed: Posed;
  /** His soft limbs, laid as they were at the last `layAt`. */
  readonly limbs: readonly Limb[];
  private readonly rows: Float32Array;
  private readonly wide: number;
  private readonly poseWide: number;
  private readonly knots: number;
  private readonly places: Reader['places'];

  constructor(file: string) {
    const { steps, knots, pace, pose = 0, limbs = [] } = JSON.parse(readFileSync(`${file}.json`, 'utf8')),
      bytes = readFileSync(`${file}.f32`);
    this.name = file.split('/').at(-1)!;
    this.steps = steps;
    this.knots = knots;
    this.pace = pace;
    this.rows = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    const { fin, places } = readerOf(knots);
    this.fin = fin;
    this.places = places;
    const measured = limbs.length ? LIMBS.map((plan) => measureLimb(body, plan)) : [];
    this.limbs = measured.map(({ model }) => new Limb(model, LIMB));
    this.posed = new Posed(
      body,
      fin,
      this.limbs.map((limb, k) => ({ limb, skin: measured[k]!.skin })),
      pose >= NECK + 3 ? measureNeck(body, fin, measured) : undefined,
      pose >= EYES + 7 ? (['left', 'right'] as const).map((side) => measureEye(body, side)) : [],
      pose > BREATH ? measureBreath(body, fin, measured, trunkSolid(body, trunkSkin(body, fin, measured))) : undefined,
    );
    this.poseWide = pose;
    this.wide = pose + knots * MODES + (limbs as number[]).reduce((a, b) => a + b, 0);
    this.beats = pace.length / steps;
  }

  /** The splines of the fin at any moment. */
  splines(beat: number): Float64Array {
    return this.read(this.poseWide, this.knots * MODES, beat);
  }

  /** `count` numbers of a row from `first` on, at any moment, between two steps along a smooth curve. */
  private read(first: number, count: number, beat: number): Float64Array {
    const last = this.pace.length - 1,
      x = Math.min(Math.max(beat * this.steps - 1, 0), last),
      i = Math.min(Math.floor(x), last - 1),
      t = x - i,
      out = new Float64Array(count);
    for (let c = 0; c < count; c++) {
      const at = (step: number): number => this.rows[Math.min(Math.max(step, 0), last) * this.wide + first + c]!,
        p = at(i),
        q = at(i + 1),
        a = (q - at(i - 1)) / 2,
        b = (at(i + 2) - p) / 2;
      out[c] = p + t * (a + t * (3 * (q - p) - 2 * a - b + t * (2 * (p - q) + a + b)));
    }
    return out;
  }

  /** Place (3, lengths) and turn (4: x y z w) of the body in the world. */
  poseAt(beat: number): Float64Array {
    const pose = this.read(0, 7, beat),
      size = Math.hypot(pose[3]!, pose[4]!, pose[5]!, pose[6]!);
    for (let c = 3; c < 7; c++) pose[c]! /= size;
    return pose;
  }

  /** How the head is turned against the trunk, a rotation vector. */
  neckAt(beat: number): Float64Array {
    return this.poseWide >= NECK + 3 ? this.read(NECK, 3, beat) : new Float64Array(3);
  }

  /** Turn and curl of every ray of the fin's net, rad, and how far it reaches out. */
  bentAt(beat: number): (readonly [number, number, number])[] {
    const { places, fin } = this,
      u = this.splines(beat);
    return fin.grid.lean.map((_, i) => bentAt(places, u, i));
  }

  /** The skin at that moment: the array is used again by the next call. */
  layAt(beat: number): Float32Array {
    let first = this.poseWide + this.knots * MODES;
    for (const limb of this.limbs) {
      limb.lay(this.read(first, limb.u.length, beat));
      first += limb.u.length;
    }
    return this.posed.lay(
      this.bentAt(beat),
      this.neckAt(beat),
      this.poseWide >= EYES + 7 ? this.read(EYES, 7, beat) : undefined,
      this.poseWide > BREATH ? this.read(BREATH, 1, beat)[0] : 0,
    );
  }

  /** Height of the rim of the fin over the calm rim at every ray, m: what an eye beside him sees of the wave. */
  rimAt(beat: number, outM = 75): number[] {
    const { grid, turnShare, curlShare } = this.fin,
      bent = this.bentAt(beat),
      columns = Math.round((outM - grid.r0) / grid.dr);
    return grid.lean.map((lean, i) => {
      let up = 0;
      for (let j = 0; j < columns; j++)
        up += grid.dr * (Math.sin(lean + bent[i]![0] * turnShare[j]! + bent[i]![1] * curlShare[j]!) - Math.sin(lean));
      return up;
    });
  }
}
