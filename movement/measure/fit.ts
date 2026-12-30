/**
 * Owns: laying the middle surface of his fin into the sculpture, giving every point of its skin a place on it, and how the
 *   bend is spread over a ray. The fin is one hem: Huang let it run from the neck along his left flank, round the tail and along
 *   the right flank back to the neck, without an end between. So has the surface: its rays stand across the flanks and open
 *   like a fan behind him.
 * Does not own: the surface itself (../src/surface.ts), where his body ends and the fin begins (root.ts), how far it may turn (room.ts), its flesh (measure.ts).
 */
import { longSharesOf } from '../src/fin-skin.ts';
import { attach, type Grid, type Plane, type Sheet } from '../src/surface.ts';
import { cross, dot, plus, unit, type Vec } from '../src/vec.ts';
import type { Sculpture } from './sculpture.ts';

/** The numbers somebody chose; all else is measured on the sculpture. Meters on 1,639 m of body. */
export const CHOSEN = {
  /** The planes follow the root line seen through a window this wide, so that they never meet near the fin. */
  planesM: 90,
  /** The root line and the lean of the rays through a window this wide: his great lobes stay in the surface, the ruffles in the skin. */
  shapeM: 35,
  /** Spacing of the net. */
  raysM: 10,
  alongM: 7.5,
  /**
   * Between which places a ray bends, m out from its root: there it turns as a whole; the slices across it turn along with it
   * little by little (../src/surface.ts); and there its outer blade curls. His flanks hold still, as the firm mantle of a
   * cuttlefish does: only the fin waves.
   */
  turnsM: [0, 22.5],
  slicesTurnM: [7.5, 75],
  curlsM: [30, 75],
  /** Half the thickness of the blade, m, and how much more it is at the root, where it grows out of the flank, fading over so many m (measured 15 to 29). */
  halfThickM: 17,
  thickerM: 13,
  thickerOverM: 9,
  /** What stands off the ray farther than that is no blade but flank, horn or claw: from there on every m off counts as so many nearer to the body, at first softly over so many m. */
  falls: 1.5,
  softlyM: 6,
  /**
   * Both front corners of the fin are free flaps, the widest part of it: only the flank before them is held by the neck, so
   * the bend fades in between these two places, m along the root, and out again on the other side.
   */
  neckFromM: -60,
  neckToM: 15,
} as const;
const STEP_M = 4,
  STATION_M = 5,
  /** So far the planes, the net and the skin of the fin go on beyond the front corners. */
  PLANES_BEYOND_M = 160,
  NET_BEYOND_M = 120,
  SKIN_BEYOND_M = 60,
  /** The net begins so far inside the flank, and so far inside the skin still counts as beside the fin. */
  R0 = -120,
  COLUMNS = 40,
  FLANK_M = 105;

/** The fin with the flank beside it, which it cannot move. */
export interface FinSurface extends Sheet {
  /** Where the fin begins on his left side, where it lies straight behind him, and where it ends on his right side, m along the root. */
  readonly beginM: number;
  readonly tailM: number;
  readonly endM: number;
  /** What of all this can move: whoever lets him swim needs no more. */
  readonly moves: Sheet;
  /** How much of its length the inner skin loses where a ray turns by 1 rad, and where it curls by as much. */
  readonly squeezes: { readonly turn: number; readonly curl: number };
  /** Place and directions of the plane at s. */
  planeAt(s: number): Plane;
  /** 0 in the neck, where the fin is held by the body, 1 everywhere else. */
  sewn(s: number): number;
}

/** So near to its front corners the blade tells nothing of how its rays stand, m: there they go on as beside. */
const ENDS_M = 20;

const step01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const bell = (x: number): number => Math.exp(-0.5 * x * x);

/** The line along the root, walked in meters from the first ray to the last one and somewhat beyond both. */
class RootLine {
  private readonly line: { readonly at: Vec; s: number }[] = [];

  constructor(joints: readonly Vec[]) {
    const beyond = (end: Vec, before: Vec): Vec => plus(end, plus(end, before, -1), 4);
    const all = [beyond(joints[0]!, joints[1]!), ...joints, beyond(joints.at(-1)!, joints.at(-2)!)];
    for (let k = 0; k + 1 < all.length; k++) {
      const way = plus(all[k + 1]!, all[k]!, -1),
        long = Math.hypot(...way);
      for (let t = 0; t < long; t += STEP_M) {
        const at = plus(all[k]!, way, t / long),
          before = this.line.at(-1);
        this.line.push({ at, s: before ? before.s + Math.hypot(...plus(at, before.at, -1)) : 0 });
      }
    }
    const zero = this.nearest(joints[0]!);
    for (const one of this.line) one.s -= zero;
  }

  nearest(place: Vec): number {
    let best = Infinity,
      s = 0;
    for (const one of this.line) {
      const far = Math.hypot(...plus(one.at, place, -1));
      if (far < best) {
        best = far;
        s = one.s;
      }
    }
    return s;
  }

  /** The line through a soft window of `width` meters: a straight one fitted there, its place and its direction; read from a table told meter by meter. */
  through(s: number, width: number): { readonly at: Vec; readonly ahead: Vec } {
    const table = this.told.get(width) ?? new Map<number, { readonly at: Vec; readonly ahead: Vec }>(),
      k = Math.floor(s),
      told = (one: number): { readonly at: Vec; readonly ahead: Vec } => {
        const known = table.get(one) ?? this.fitted(one, width);
        table.set(one, known);
        return known;
      },
      [a, b] = [told(k), told(k + 1)];
    this.told.set(width, table);
    return { at: plus(a.at, plus(b.at, a.at, -1), s - k), ahead: unit(plus(a.ahead, plus(b.ahead, a.ahead, -1), s - k)) };
  }
  private readonly told = new Map<number, Map<number, { readonly at: Vec; readonly ahead: Vec }>>();
  private fitted(s: number, width: number): { readonly at: Vec; readonly ahead: Vec } {
    let w = 0,
      ws = 0,
      wss = 0;
    const p = [0, 0, 0],
      q = [0, 0, 0];
    for (const one of this.line) {
      const d = one.s - s,
        k = bell(d / width);
      w += k;
      ws += k * d;
      wss += k * d * d;
      for (let c = 0; c < 3; c++) {
        p[c]! += k * one.at[c]!;
        q[c]! += k * d * one.at[c]!;
      }
    }
    const det = w * wss - ws * ws,
      solve = (f: (c: number) => number): Vec => [f(0) / det, f(1) / det, f(2) / det];
    return { at: solve((c) => wss * p[c]! - ws * q[c]!), ahead: unit(solve((c) => w * q[c]! - ws * p[c]!)) };
  }
}

/** `shapeM`: folds longer than this lie in the surface and can be turned; shorter ones stay carved into the skin. */
export function fitFin(sculpture: Sculpture, shapeM: number = CHOSEN.shapeM): FinSurface {
  const { position, weld, triangles, roots } = sculpture,
    count = position.length / 3;
  const pointAt = (p: number): Vec => [position[p * 3]!, position[p * 3 + 1]!, position[p * 3 + 2]!];
  const root = new RootLine(roots),
    lastM = root.nearest(roots.at(-1)!),
    endM = lastM - CHOSEN.neckFromM;

  const planeAt = (s: number): Plane => {
    const { at, ahead } = root.through(s, CHOSEN.planesM),
      up = unit(plus([0, 1, 0], ahead, -ahead[1]));
    return { at, up, out: cross(ahead, up) };
  };
  // on his left side the planes look to his left, on the other one to his right: halved until they look straight back
  let [tailM, beyond] = [0, lastM];
  while (beyond - tailM > 0.01) {
    const middle = (tailM + beyond) / 2;
    if (planeAt(middle).out[0] > 0) tailM = middle;
    else beyond = middle;
  }

  // --- which plane goes through a point: of several the one whose root is nearest
  const stations = Array.from({ length: Math.ceil((lastM + 2 * PLANES_BEYOND_M) / STATION_M) }, (_, k) =>
    root.through(k * STATION_M - PLANES_BEYOND_M, CHOSEN.planesM),
  );
  const alongRoot = (p: Vec): number => {
    let s = NaN,
      nearest = Infinity,
      before = dot(plus(p, stations[0]!.at, -1), stations[0]!.ahead);
    for (let k = 1; k < stations.length; k++) {
      const { at, ahead } = stations[k]!,
        away = plus(p, at, -1),
        now = dot(away, ahead);
      if (before >= 0 && now < 0 && Math.hypot(...away) < nearest) {
        nearest = Math.hypot(...away);
        s = STATION_M * (k - 1 + before / (before - now)) - PLANES_BEYOND_M;
      }
      before = now;
    }
    return s;
  };
  const along = Float32Array.from({ length: count }, (_, p) => alongRoot(pointAt(p)));

  // --- the resting surface: in every plane a straight ray from the root to the middle between both faces of the blade
  const blade = sculpture.shareOf(/fin_\d+_[23]_[LR]$|fin_tail_[23]$/);
  const bladePoints = [...blade.keys()]
    .filter((p) => blade[p]! > 0.05 && along[p]! > -ENDS_M && along[p]! < lastM + ENDS_M)
    .map((p) => ({ w: blade[p]! ** 2, s: along[p]!, away: plus(pointAt(p), root.through(along[p]!, shapeM).at, -1) }));
  /** Where the ray at s starts in its plane and how it leans. Beyond both ends of the blade it goes on as at the end. */
  const rayAt = (s: number): { out: number; up: number; lean: number } => {
    const plane = planeAt(s),
      start = plus(root.through(s, shapeM).at, plane.at, -1),
      held = Math.min(Math.max(s, ENDS_M), lastM - ENDS_M);
    let out = 0,
      up = 0;
    for (const { w, s: at, away } of bladePoints) {
      const k = w * bell((at - held) / shapeM);
      out += k * dot(away, plane.out);
      up += k * dot(away, plane.up);
    }
    return { out: dot(start, plane.out), up: dot(start, plane.up), lean: Math.atan2(up, out) };
  };
  const rays = Array.from({ length: Math.ceil((lastM + 2 * NET_BEYOND_M) / CHOSEN.raysM) + 1 }, (_, i) =>
    rayAt(i * CHOSEN.raysM - NET_BEYOND_M),
  );
  const grid: Grid = {
    s0: -NET_BEYOND_M,
    ds: CHOSEN.raysM,
    r0: R0,
    dr: CHOSEN.alongM,
    columns: COLUMNS,
    lean: rays.map((ray) => ray.lean),
    footOut: rays.map((ray) => ray.out + R0 * Math.cos(ray.lean)),
    footUp: rays.map((ray) => ray.up + R0 * Math.sin(ray.lean)),
  };
  /** r: the way out along the ray; for what stands off the blade less, so that above and below the root it runs down to values below 0. */
  const placeOf = (p: Vec, s: number): number => {
    const u = (s - grid.s0) / CHOSEN.raysM,
      i = Math.floor(u),
      f = u - i,
      a = rays[i]!,
      b = rays[i + 1]!,
      mix = (x: number, y: number): number => x + f * (y - x);
    const plane = planeAt(s),
      away = plus(p, plane.at, -1),
      lean = mix(a.lean, b.lean),
      out = dot(away, plane.out) - mix(a.out, b.out),
      up = dot(away, plane.up) - mix(a.up, b.up);
    const off = Math.abs(up * Math.cos(lean) - out * Math.sin(lean)),
      r = out * Math.cos(lean) + up * Math.sin(lean),
      blade = CHOSEN.halfThickM + CHOSEN.thickerM * Math.exp(-Math.max(r, 0) / CHOSEN.thickerOverM);
    return r - CHOSEN.falls * (Math.hypot(Math.max(0, off - blade), CHOSEN.softlyM) - CHOSEN.softlyM);
  };

  // --- the fin's skin: what hangs together with the blade and lies on the net
  const s = new Float32Array(count).fill(NaN),
    r = new Float32Array(count).fill(NaN),
    innermost = -FLANK_M;
  for (let p = 0; p < count; p++)
    if (along[p]! > -SKIN_BEYOND_M && along[p]! < lastM + SKIN_BEYOND_M) {
      const place = placeOf(pointAt(p), along[p]!);
      if (place > innermost) {
        s[p] = along[p]!;
        r[p] = place;
      }
    }
  const taken = new Uint8Array(count);
  for (let p = 0; p < count; p++) if (blade[p]! > 0.5 && r[p]! > innermost) taken[weld[p]!] = 1;
  for (let grew = true; grew; ) {
    grew = false;
    for (let t = 0; t < triangles.length; t += 3) {
      const three = triangles.subarray(t, t + 3);
      if (three.some((p) => taken[p]))
        for (const p of three)
          if (!taken[p] && r[p]! > innermost) {
            taken[p] = 1;
            grew = true;
          }
    }
  }
  // --- a horn rides as one firm piece: all of it takes the place of its foot; where the skin runs into it, the place does too
  const horns = new Set(
    sculpture.jointNames.filter((name) => /horn.*_[LR]$/.test(name)).map((name) => name.replace(/_\d+_([LR])$/, '_\\d+_$1$')),
  );
  for (const horn of horns) {
    const firm = sculpture.shareOf(new RegExp(`^${horn}`)),
      foot = [...firm.keys()].filter((p) => firm[p]! > 0.2 && firm[p]! < 0.8 && taken[weld[p]!]);
    if (!foot.length) continue;
    const mean = (list: Float32Array): number => foot.reduce((sum, p) => sum + list[p]!, 0) / foot.length,
      footS = mean(s),
      footR = mean(r);
    firm.forEach((w, p) => {
      if (w > 0.9 && !taken[weld[p]!]) {
        taken[weld[p]!] = 1;
        s[p] = footS;
        r[p] = footR;
      } else if (w > 0 && taken[weld[p]!]) {
        s[p]! += w * (footS - s[p]!);
        r[p]! += w * (footR - r[p]!);
      }
    });
  }
  // a short limb that grows there goes its own way
  const onLimb = sculpture.shareOf(/^(claw|tendril)/),
    found = [...weld.keys()].filter((p) => taken[weld[p]!] && !Number.isNaN(s[p]!) && !(onLimb[p]! > 0.5));
  const skin = attach(
    grid,
    Uint32Array.from(found),
    Float32Array.from(found, (p) => s[p]!),
    Float32Array.from(found, (p) => r[p]!),
    planeAt,
    position,
  );

  // --- a bend grows along r in inverse measure to how far the skin stands off the surface: so it squeezes the inner skin alike everywhere
  const middles = Array.from({ length: COLUMNS }, (_, j) => R0 + (j + 0.5) * CHOSEN.alongM),
    standsOff = middles.map((at) => {
      const list = [...skin.r.keys()]
        .filter((p) => skin.s[p]! > 60 && skin.s[p]! < lastM - 60 && Math.abs(skin.r[p]! - at) < CHOSEN.alongM)
        .map((p) => Math.abs(skin.offset[p * 2 + 1]!))
        .sort((a, b) => a - b);
      return list[Math.floor(list.length * 0.9)] ?? Infinity;
    }),
    spread = ([from, to]: readonly [number, number]): { readonly share: readonly number[]; readonly squeeze: number } => {
      const parts = standsOff.map((h, j) => (middles[j]! > from && middles[j]! < to ? 1 / h : 0)),
        whole = parts.reduce((a, b) => a + b, 0);
      return { share: parts.map((_, j) => parts.slice(0, j).reduce((a, b) => a + b, 0) / whole), squeeze: 1 / whole / CHOSEN.alongM };
    },
    [turn, slices, curl] = [spread(CHOSEN.turnsM), spread(CHOSEN.slicesTurnM), spread(CHOSEN.curlsM)],
    sheet: Sheet = { grid, skin, turnShare: turn.share, curlShare: curl.share, sliceShare: slices.share };
  /** From the front corner at one end, m along the root. */
  const fromNeck = (m: number): number => step01((m - CHOSEN.neckFromM) / (CHOSEN.neckToM - CHOSEN.neckFromM));
  return {
    beginM: CHOSEN.neckFromM,
    tailM,
    endM,
    ...sheet,
    moves: movingPart(sheet),
    squeezes: { turn: slices.squeeze, curl: curl.squeeze },
    planeAt,
    sewn: (at) => fromNeck(at) * fromNeck(lastM - at),
  };
}

/** Every point of the skin lies between four columns of the net: where none of them can move, the skin cannot. */
function movingPart({ grid, skin, turnShare, curlShare, sliceShare }: Sheet): Sheet {
  const { columns, dr } = grid,
    long = longSharesOf(grid, columns),
    first = turnShare.findIndex((share, j) => share > 0 || sliceShare[j]! > 0 || long[j]! > 0) - 3,
    own = [...skin.corner.keys()].filter((p) => skin.corner[p]! % columns >= first),
    /** Of a list with `many` numbers a point what belongs to these. */
    pick = <T extends Float32Array | Float64Array>(list: T, many: number, out: T): T => {
      own.forEach((p, k) => {
        out.set(list.subarray(p * many, (p + 1) * many), k * many);
      });
      return out;
    },
    list = (many: number): Float32Array => new Float32Array(own.length * many),
    inside = first * dr;
  return {
    grid: {
      ...grid,
      r0: grid.r0 + inside,
      columns: columns - first,
      footOut: grid.footOut.map((out, i) => out + inside * Math.cos(grid.lean[i]!)),
      footUp: grid.footUp.map((up, i) => up + inside * Math.sin(grid.lean[i]!)),
    },
    skin: {
      point: Uint32Array.from(own, (p) => skin.point[p]!),
      s: pick(skin.s, 1, list(1)),
      r: pick(skin.r, 1, list(1)),
      offset: pick(skin.offset, 2, list(2)),
      plane: pick(skin.plane, 6, list(6)),
      rest: pick(skin.rest, 2, new Float64Array(own.length * 2)),
      corner: Uint32Array.from(own, (p) => {
        const column = skin.corner[p]! % columns;
        return ((skin.corner[p]! - column) / columns) * (columns - first) + column - first;
      }),
      basis: pick(skin.basis, 32, list(32)),
    },
    turnShare: turnShare.slice(first),
    curlShare: curlShare.slice(first),
    sliceShare: sliceShare.slice(first),
  };
}
