/**
 * Owns: where the balls of the eyes lie in the sculpture, how large they are, which way their slits run, and how far the
 *   skin around them goes along when they turn (../src/eyes.ts).
 * Does not own: how they move (../src/gaze.ts).
 */
import type { EyeModel } from '../src/eyes.ts';
import { BODY_M } from './measure.ts';
import { letterOf, type Sculpture, type Side } from './sculpture.ts';
import type { Vec } from '../src/vec.ts';

/** So far beyond the ball everything goes along with it, and from here on nothing, m. */
const WITH_BALL_M = 4,
  BEYOND_M = 26;
/** What lies deeper than this under the skin of the ball belongs to its slit, m. */
const DEEP_M = 4;
/** The slit, told as angles about its own line from the way the eye looks: here lie its edges, and from here on the ball holds still when it opens, rad. */
const EDGE = 0.3,
  STILL = 1.15;

export function measureEye({ position, shareOf }: Sculpture, side: Side): EyeModel {
  const ball = shareOf(new RegExp(`^(DEF_)?(eye|lid_up|lid_low)_${letterOf(side)}$`)),
    own = [...ball.keys()].filter((p) => ball[p]! > 0.9),
    placeOf = (p: number): Vec => [position[p * 3]!, position[p * 3 + 1]!, position[p * 3 + 2]!];
  // the ball lies through the outer points; those of the slit are left out once it is known where they are
  let { middle, radius } = ballThrough(own.map(placeOf));
  const away = (p: number): number => Math.hypot(...placeOf(p).map((x, c) => x - middle[c]!));
  for (let round = 0; round < 6; round++) ({ middle, radius } = ballThrough(own.filter((p) => away(p) > radius - 1.5).map(placeOf)));
  const looks = unit(mean(own.map(placeOf)).map((x, c) => x - middle[c]!) as unknown as Vec),
    deep = own.filter((p) => away(p) < radius - DEEP_M).map(placeOf),
    slit = longestWay(deep, looks),
    across: Vec = [
      slit[1] * looks[2] - slit[2] * looks[1],
      slit[2] * looks[0] - slit[0] * looks[2],
      slit[0] * looks[1] - slit[1] * looks[0],
    ];
  const point: number[] = [],
    along: number[] = [],
    opens: number[] = [];
  for (let p = 0; p < position.length / 3; p++) {
    const share = fades((away(p) - radius - WITH_BALL_M) / (BEYOND_M - WITH_BALL_M));
    if (share <= 0) continue;
    const d = placeOf(p).map((x, c) => x - middle[c]!) as unknown as Vec,
      angle = Math.atan2(dot(d, across), dot(d, looks)),
      size = Math.abs(angle);
    point.push(p);
    along.push(share);
    opens.push(share * Math.sign(angle) * (size < EDGE ? 1 - fades(size / EDGE) : fades((size - EDGE) / (STILL - EDGE))));
  }
  return {
    at: Float64Array.from(middle, (x) => x / BODY_M),
    looks: Float64Array.from(looks),
    slit: Float64Array.from(slit),
    point: Uint32Array.from(point),
    along: Float32Array.from(along),
    opens: Float32Array.from(opens),
  };
}

/** 1 up to 0, 0 from 1 on, smooth between. */
const fades = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return 1 - x * x * (3 - 2 * x);
};
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec): Vec => {
  const size = Math.hypot(...v);
  return [v[0] / size, v[1] / size, v[2] / size];
};
const mean = (list: readonly Vec[]): Vec => [0, 1, 2].map((c) => list.reduce((sum, v) => sum + v[c]!, 0) / list.length) as unknown as Vec;

/** The ball that lies nearest to all points: |x|^2 = 2 middle x + (radius^2 - middle^2) is linear in what is looked for. */
function ballThrough(list: readonly Vec[]): { middle: Vec; radius: number } {
  const from = mean(list),
    A = Array.from({ length: 4 }, () => new Float64Array(5));
  for (const v of list) {
    const [x, y, z] = [v[0] - from[0], v[1] - from[1], v[2] - from[2]],
      row = [2 * x, 2 * y, 2 * z, 1, x * x + y * y + z * z];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) A[i]![j]! += row[i]! * row[j]!;
  }
  for (let i = 0; i < 4; i++) {
    let best = i;
    for (let j = i + 1; j < 4; j++) if (Math.abs(A[j]![i]!) > Math.abs(A[best]![i]!)) best = j;
    [A[i], A[best]] = [A[best]!, A[i]!];
    for (let j = 0; j < 4; j++) {
      if (j === i) continue;
      const share = A[j]![i]! / A[i]![i]!;
      for (let k = i; k < 5; k++) A[j]![k]! -= share * A[i]![k]!;
    }
  }
  const [x, y, z, rest] = [0, 1, 2, 3].map((i) => A[i]![4]! / A[i]![i]!) as [number, number, number, number];
  return { middle: [from[0] + x, from[1] + y, from[2] + z], radius: Math.sqrt(rest + x * x + y * y + z * z) };
}

/** The unit vector across `looks` along which the points are spread farthest. */
function longestWay(list: readonly Vec[], looks: Vec): Vec {
  const from = mean(list),
    a = unit(Math.abs(looks[1]) < 0.9 ? [looks[2], 0, -looks[0]] : [0, -looks[2], looks[1]]),
    b: Vec = [looks[1] * a[2] - looks[2] * a[1], looks[2] * a[0] - looks[0] * a[2], looks[0] * a[1] - looks[1] * a[0]];
  let aa = 0,
    ab = 0,
    bb = 0;
  for (const v of list) {
    const d: Vec = [v[0] - from[0], v[1] - from[1], v[2] - from[2]],
      [x, y] = [dot(d, a), dot(d, b)];
    aa += x * x;
    ab += x * y;
    bb += y * y;
  }
  const turn = Math.atan2(2 * ab, aa - bb) / 2;
  return unit([0, 1, 2].map((c) => Math.cos(turn) * a[c]! + Math.sin(turn) * b[c]!) as unknown as Vec);
}
