/**
 * Owns: the twist of the moment in which Huang caught him: tail and head are rolled against each other about the line
 *   through his middle. Found by how far every section across him has to be turned to be the mirror image of itself, by the
 *   roots of the fin on both flanks and by both eyes; and how every place goes back when that is undone.
 * Does not own: what limbs and fin do in that moment (measure-limb.ts, relax-fin.ts).
 */
import type { Sculpture } from './sculpture.ts';
import type { Vec } from '../src/vec.ts';

/** Sections across him: from, to, step, half thickness, m. Ahead of the last and behind the first the roll holds. */
const FROM_M = -760,
  TO_M = 140,
  STEP_M = 20,
  HALF_M = 25;
/** The roll is seen through a window this wide, m: a trunk cannot twist faster. */
const WINDOW_M = 110;
/** Directions around a section; rolls tried, deg; places of the mirror tried, m. */
const AROUND = 72,
  MOST_DEG = 15,
  ROLL_STEP_DEG = 1,
  ASIDE_M = 30,
  ASIDE_STEP_M = 3;
/** How much the line from fin root to fin root and that from eye to eye count, against a section that is its own mirror image to 5 percent. */
const ROOTS_COUNT = 0.5,
  EYES_COUNT = 6;
/** What is no trunk: it stands off to one side or the other by hand. */
const NO_TRUNK = /arm|feeler|whisker|claw|fin|horn|barbel|crest/;
const DEG = Math.PI / 180;

export interface Twist {
  /** At a place along him: how far he is rolled there, rad, left side up above 0; and where the middle line runs, m. */
  rollAt(z: number): number;
  middleAt(z: number): readonly [x: number, y: number];
}

interface Seen {
  readonly z: number;
  readonly roll: number;
  readonly x: number;
  readonly counts: number;
}

export function measureTwist(body: Sculpture): Twist {
  const { position, weld } = body,
    other = body.shareOf(NO_TRUNK),
    trunk = [...weld.keys()].filter((p) => weld[p] === p && other[p]! < 0.15),
    rolls: Seen[] = [],
    middles: { readonly z: number; readonly y: number; readonly counts: number }[] = [];
  for (let z = FROM_M; z <= TO_M; z += STEP_M) {
    const section = trunk
      .filter((p) => Math.abs(position[p * 3 + 2]! - z) < HALF_M)
      .map((p) => [position[p * 3]!, position[p * 3 + 1]!] as const);
    if (section.length < 60) continue;
    const heights = section.map(([, y]) => y),
      y = (Math.min(...heights) + Math.max(...heights)) / 2,
      best = mirrorOf(section, y);
    middles.push({ z, y, counts: 1 });
    rolls.push({ z, roll: best.roll, x: best.x, counts: (0.05 / Math.max(best.unlike, 0.02)) ** 2 });
  }
  const [left, right] = (['left', 'right'] as const).map((side) => body.rootsOn(side)) as [Vec[], Vec[]];
  for (let z = FROM_M; z <= -160; z += STEP_M) {
    const a = at(left, z),
      b = at(right, z);
    if (a && b) rolls.push({ z, roll: Math.atan2(a[1] - b[1], a[0] - b[0]), x: (a[0] + b[0]) / 2, counts: ROOTS_COUNT });
  }
  const eyes = [/^eye_L$/, /^eye_R$/].map((name) => middleOf(body, name));
  rolls.push({
    z: (eyes[0]![2] + eyes[1]![2]) / 2,
    roll: Math.atan2(eyes[0]![1] - eyes[1]![1], eyes[0]![0] - eyes[1]![0]),
    x: (eyes[0]![0] + eyes[1]![0]) / 2,
    counts: EYES_COUNT,
  });
  /** Mean of what was seen around a place. */
  const through = <T extends { readonly z: number; readonly counts: number }>(
    seen: readonly T[],
    z: number,
    of: (one: T) => number,
  ): number => {
    const held = Math.min(Math.max(z, FROM_M), TO_M);
    let sum = 0,
      all = 0;
    for (const one of seen) {
      const w = one.counts * Math.exp(-0.5 * ((one.z - held) / WINDOW_M) ** 2);
      sum += w * of(one);
      all += w;
    }
    return sum / all;
  };
  return {
    rollAt: (z) => through(rolls, z, (one) => one.roll),
    middleAt: (z) => [through(rolls, z, (one) => one.x), through(middles, z, (one) => one.y)],
  };
}

/** Where a place lies when the twist is undone: turned back about the middle line, which then runs in the plane between left and right. */
export function untwisted({ rollAt, middleAt }: Twist, [x, y, z]: Vec): Vec {
  const roll = -rollAt(z),
    [mx, my] = middleAt(z),
    c = Math.cos(roll),
    s = Math.sin(roll);
  return [c * (x - mx) - s * (y - my), my + s * (x - mx) + c * (y - my), z];
}

/** The same the other way: where a place of the straight body lies in the sculpture. */
export function twisted({ rollAt, middleAt }: Twist, [x, y, z]: Vec): Vec {
  const roll = rollAt(z),
    [mx, my] = middleAt(z),
    c = Math.cos(roll),
    s = Math.sin(roll);
  return [mx + c * x - s * (y - my), my + s * x + c * (y - my), z];
}

/** The line across a section on whose two sides it is most alike: how far it is rolled, how far aside it stands, and how unlike the sides remain, as a share of the radius. */
function mirrorOf(section: readonly (readonly [number, number])[], y: number): { roll: number; x: number; unlike: number } {
  let best = { roll: 0, x: 0, unlike: Infinity };
  for (let x = -ASIDE_M; x <= ASIDE_M; x += ASIDE_STEP_M) {
    const outline = outlineOf(section, x, y),
      mean = outline.reduce((a, b) => a + b, 0) / AROUND,
      reach = (angle: number): number => {
        const u = ((angle / (2 * Math.PI)) * AROUND + 10 * AROUND) % AROUND,
          k = Math.floor(u);
        return outline[k]! + (u - k) * (outline[(k + 1) % AROUND]! - outline[k]!);
      };
    for (let deg = -MOST_DEG; deg <= MOST_DEG; deg += ROLL_STEP_DEG) {
      const up = Math.PI / 2 + deg * DEG;
      let square = 0;
      for (let k = 1; k < AROUND / 2; k++) {
        const away = (k * 2 * Math.PI) / AROUND;
        square += (reach(up + away) - reach(up - away)) ** 2;
      }
      const unlike = Math.sqrt(square / (AROUND / 2 - 1)) / mean;
      if (unlike < best.unlike) best = { roll: deg * DEG, x, unlike };
    }
  }
  return best;
}

/** How far a section reaches from a place in every direction. */
function outlineOf(section: readonly (readonly [number, number])[], x0: number, y0: number): number[] {
  const far = new Array<number>(AROUND).fill(0);
  for (const [x, y] of section) {
    const k = (Math.round((Math.atan2(y - y0, x - x0) / (2 * Math.PI)) * AROUND) + AROUND) % AROUND;
    far[k] = Math.max(far[k]!, Math.hypot(x - x0, y - y0));
  }
  // a direction in which no point lies takes what its neighbors have
  const filled = far.map((r, k) => {
    if (r) return r;
    let a = 1,
      b = 1;
    while (!far[(k + a) % AROUND] && a < AROUND) a++;
    while (!far[(k - b + AROUND) % AROUND] && b < AROUND) b++;
    return (far[(k + a) % AROUND]! * b + far[(k - b + AROUND) % AROUND]! * a) / (a + b);
  });
  return filled.map((r, k) => (filled[(k + AROUND - 1) % AROUND]! + 2 * r + filled[(k + 1) % AROUND]!) / 4);
}

/** The place on a line of points where it passes z. */
function at(line: readonly Vec[], z: number): Vec | undefined {
  for (let k = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k]!, line[k + 1]!];
    if (a[2] === b[2] || (a[2] - z) * (b[2] - z) > 0) continue;
    const f = (z - a[2]) / (b[2] - a[2]);
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), z];
  }
  return undefined;
}

function middleOf(body: Sculpture, name: RegExp): Vec {
  const share = body.shareOf(name),
    sum: [number, number, number] = [0, 0, 0];
  let all = 0;
  share.forEach((w, p) => {
    if (w < 0.5) return;
    all += w;
    for (const c of [0, 1, 2] as const) sum[c] += w * body.position[p * 3 + c]!;
  });
  if (!all) throw new Error(`untwist: no skin hangs on ${name}`);
  return [sum[0] / all, sum[1] / all, sum[2] / all];
}
