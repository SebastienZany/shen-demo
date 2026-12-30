/**
 * Owns: how far a ray may turn down and up in every plane before skin meets skin, measured on the relaxed Shen for every
 *   curl of the outer blade.
 * Why it holds for any movement: a point never leaves its plane, so what happens in a plane hangs on nothing but the turn
 *   and curl of that plane; and all turns of all planes have been tried here.
 * Does not own: the test for crossings (crossings.ts), the flesh that presses back before the end is reached (../src/fin.ts).
 * Run: node measure/room.ts   writes data/room.json (some minutes)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fitFin, type FinSurface } from './fit.ts';
import { Posed } from './posed.ts';
import { readSculpture, type Sculpture } from './sculpture.ts';

const RAD = Math.PI / 180;
/** No bend presses the inner skin of a ray together by more than this share of its length, and no blade curls farther than so, deg. */
const MOST_LOST = 0.5,
  MOST_CURL = 72;
/** How finely the turns are tried, deg. A crossing stops the planes this near, a triangle and a half. */
const STEP_DEG = 3,
  NEAR_M = 15;
/**
 * The room is made smooth without ever growing: first the least within LEAST_M on both sides, then the mean over MEAN_M.
 * Whoever reads it between the rays with a spline averages over two rays more. As long as LEAST_M is not less than both
 * together, every number that goes into a mean has already seen the measured room at that place, and so none can exceed it.
 */
const LEAST_M = 60,
  MEAN_M = 40;
/** The curls tried, as parts of the most that a ray may curl: down below 0, up above. */
export const PARTS = [-1, -0.5, 0, 0.5, 1] as const;

/**
 * Degrees for every ray of the net, before the sewn ends are taken in. `curl`: the most it may curl to either side, half of
 * what skin allows (at the full curl there would be hardly room left to turn). `low`, `high`: how far it may turn then, one list a part.
 */
export interface Room {
  readonly curl: readonly number[];
  readonly low: readonly (readonly number[])[];
  readonly high: readonly (readonly number[])[];
}

const FILE = new URL('../data/room.json', import.meta.url);
export const readRoom = (): Room => JSON.parse(readFileSync(FILE, 'utf8'));

export function measureRoom(body: Sculpture, fin: FinSurface): Room {
  const { grid } = fin,
    posed = new Posed(body, fin),
    rays = grid.lean.length,
    placeOf = (i: number): number => grid.s0 + i * grid.ds;
  const ends = grid.lean.map((_, i) => fin.sewn(placeOf(i))),
    none = grid.lean.map(() => 0),
    free = ends.map((x) => x > 0),
    first = free.indexOf(true),
    last = free.lastIndexOf(true);
  /** The end of the room where nothing is met. */
  const mostTurn = MOST_LOST / fin.squeezes.turn / RAD,
    mostCurl = Math.min(MOST_CURL, MOST_LOST / fin.squeezes.curl / RAD);
  const lay = (turns: readonly number[], curls: readonly number[]): void => {
    posed.lay(ends.map((held, i) => [held * turns[i]! * RAD, held * curls[i]! * RAD, 0]));
  };

  /** A smooth curve along the root that nowhere leaves the measured room. */
  const smoothWithin = (deg: readonly number[]): number[] => {
    const around = (list: readonly number[], i: number, reach: number): number[] =>
      Array.from({ length: 2 * reach + 1 }, (_, k) => list[Math.min(last, Math.max(first, i + k - reach))]!);
    const least = deg.map((_, i) => around(deg, i, LEAST_M / grid.ds).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)));
    const n = MEAN_M / grid.ds,
      weights = Array.from({ length: 2 * n + 1 }, (_, k) => 1 + Math.cos((Math.PI * (k - n)) / (n + 1))),
      all = weights.reduce((a, b) => a + b);
    return least.map((_, i) => around(least, i, n).reduce((sum, x, k) => sum + x * weights[k]!, 0) / all);
  };
  /** Opens every plane step by step until skin meets skin near it; that plane goes back one step and stays, the others go on. */
  const opened = (sign: 1 | -1, most: number, layAt: (deg: readonly number[]) => void): number[] => {
    const deg = none.slice(),
      open = free.slice();
    for (let now = STEP_DEG; now < most && open.some(Boolean); now += STEP_DEG) {
      for (let i = 0; i < rays; i++) if (open[i]) deg[i] = sign * now;
      for (let again = true; again; ) {
        again = false;
        layAt(deg);
        for (const hit of posed.crossed())
          for (const t of [hit.a, hit.b])
            for (let e = 0; e < 3; e++) {
              const s = posed.s[body.index[t * 3 + e]!]!;
              for (let i = 0; i < rays; i++)
                if (open[i] && Math.abs(s - placeOf(i)) < NEAR_M) {
                  open[i] = false;
                  deg[i]! -= sign * STEP_DEG;
                  again = true;
                }
            }
      }
    }
    return smoothWithin(deg);
  };
  const down = opened(-1, mostCurl, (deg) => lay(none, deg)),
    up = opened(1, mostCurl, (deg) => lay(none, deg)),
    curl = up.map((x, i) => Math.min(x, -down[i]!) / 2);
  const turned = (sign: 1 | -1): number[][] =>
    PARTS.map((part) =>
      opened(sign, mostTurn, (deg) =>
        lay(
          deg,
          curl.map((x) => part * x),
        ),
      ),
    );
  return { curl, low: turned(-1), high: turned(1) };
}

if (import.meta.main) {
  const begun = performance.now(),
    body = readSculpture(),
    fin = fitFin(body),
    room = measureRoom(body, fin);
  writeFileSync(FILE, JSON.stringify(room));
  console.log(`${((performance.now() - begun) / 1000).toFixed(0)} s. Every 80 m, deg:`);
  fin.grid.lean.forEach((lean, i) => {
    const s = fin.grid.s0 + i * fin.grid.ds;
    if (fin.sewn(s) > 0 && i % 8 === 0)
      console.log(
        `  s ${s}: leans ${Math.round(lean / RAD)}; curls ${room.curl[i]!.toFixed(0)}; turns then, from full curl down to full curl up: ${PARTS.map((_, k) => `${room.low[k]![i]!.toFixed(0)} to ${room.high[k]![i]!.toFixed(0)}`).join(', ')}`,
      );
  });
}
