/**
 * Owns: when and how deep he breathes. As in a cuttlefish the mantle takes water in slowly and presses it out faster; the
 *   harder he swims, the quicker and deeper; and no breath is quite like the last.
 * Does not own: how much of that he shall do (whims.ts), which skin goes along (../measure/measure-breath.ts), the laying of it
 *   (coat.ts).
 */
import { Chance } from './chance.ts';
import type { Remembers } from './memory.ts';
import { softly, WHIMS, type Whims } from './whims.ts';

/** Beats of the fin (at full pace) in a breath: hanging, and swimming as hard as he can. */
const HANGING = 3.2,
  HARD = 2;
/** How far the belly goes out and in from its calm place: hanging, and swimming as hard as he can, lengths (7 and 10 m). */
const SHALLOW = 0.0043,
  DEEP = 0.0061;
/** Share of a breath that taking in lasts; how much one breath differs from the next. */
const TAKING_IN = 0.62,
  DIFFERS = 0.12;

export class Breath implements Remembers {
  private readonly clock = { beats: 0, breaths: 0, hard: 0, deep: NaN };
  private readonly whim: Chance;

  constructor(seed = 1) {
    this.whim = new Chance(seed, 'breath', 3);
  }

  get memory(): Remembers['memory'] {
    return [this.clock];
  }

  /** `beats`: how much of a beat at full pace passes in this step. `effort`: how hard his fin beats, 0 to 1; his breath follows it within some beats. */
  step(beats: number, effort: number, { breath, breaths }: Pick<Whims, 'breath' | 'breaths'> = WHIMS): void {
    const { clock } = this;
    clock.beats += beats;
    clock.hard += (effort - clock.hard) * (1 - Math.exp(-beats / 4));
    clock.deep = softly(clock.deep, breath, beats);
    clock.breaths += ((breaths * beats) / (HANGING + (HARD - HANGING) * clock.hard)) * (1 + DIFFERS * this.whim.at(clock.beats));
  }

  /** How far the soft belly stands out from its calm place now, lengths; below 0 in. */
  get now(): number {
    const { breaths, hard, deep } = this.clock,
      at = breaths - Math.floor(breaths),
      part = at < TAKING_IN ? at / TAKING_IN / 2 : 0.5 + (at - TAKING_IN) / (1 - TAKING_IN) / 2;
    return -(deep || 0) * (SHALLOW + (DEEP - SHALLOW) * hard) * Math.cos(2 * Math.PI * part);
  }
}
