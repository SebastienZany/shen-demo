/**
 * Owns: the relaxed fin, worked back out of the moment in which Huang caught it. How far its blade reaches out, how thick it is
 *   and how it lies in folds are a state of motion. Relaxed it is as wide everywhere, but for the tail, which he made longer; it
 *   is the same on both sides, tapers evenly from root to rim, is rounded there, and lies along a calm line. Every point of the
 *   skin goes to its place on that even blade: the same place along the root, the same share of the way from the upper root over
 *   the rim to the lower root. So no skin can fold through skin. What he carved goes along whole (carving-on.ts). Toward the
 *   root all of this fades out.
 * Does not own: the surface of the fin (fit.ts, ../src/surface.ts), how it moves (../src/fin.ts).
 */
import { CHOSEN, fitFin, type FinSurface } from './fit.ts';
import { carvedOn, finestOn, withoutFinest } from './carving-on.ts';
import { evenOut, netOf, untangle, type Net } from './flat.ts';
import { normalsOf } from './refine.ts';
import type { Sculpture } from './sculpture.ts';
import { FinSkin, planesOf } from '../src/fin-skin.ts';
import { placeOnNet, poseNet } from '../src/surface.ts';
import { smooth } from '../src/vec.ts';

/** Folds longer than this are unfolded, m. Calm: the line seen through a window of half a fold of his. */
const FOLD_M = 14,
  CALM_M = 150;
/** The calm line is that of the blade so far out, m; a ray turns no further than this to reach it, rad. */
const BLADE_M = 60,
  MOST_TURN = 1;
/** The outline: from where the blade begins behind the neck, over so much of the fin it rounds up to its width, m, and how square that corner is (2: a circle); the tail is by this share longer than the rest, and that fades over so many m to both sides (Huang's reaches out 140 m there and 70 elsewhere). */
const BEGINS_M = 14,
  ROUNDS_UP_M = 75,
  FRONT = 2.4,
  TAIL_LONGER = 1,
  TAIL_OVER_M = 34;
/** At its front the sculpted blade ends in a steep edge across the root: up to so far back, m, the skin is told by how far it lies behind that edge, and goes to the round front of the outline. From so far back on the blade is as wide as it gets there. What reaches out less than so belongs to the neck. */
const FRONT_TO_M = 140,
  FRONT_WIDE_M = 70,
  NECK_M = 22;
/** Half the thickness of a blade: beside the flank, where it is thicker still as it grows out of that, and at the rim before it is rounded off, m; over what share of the way the former fades. */
const { halfThickM: THICK_IN_M, thickerM: GROWS_M } = CHOSEN,
  THICK_OUT_M = 7.5,
  GROWS_OVER = 0.13;
/** Over so much of the way to the rim a blade is rounded; and so much of its skin lies around that edge, on either face. */
const ROUNDED = 0.09,
  EDGE = 0.13;
/** From this share of the way out on it is not measured but goes over evenly from the upper to the lower face: around a sharp edge no measured place is worth much. */
const AROUND = 0.72;
/**
 * What is carving on the blade and what is form (carving-on.ts): it is some 30 m thick, and 15 at the edge. What is longer than
 * three times the first window, m, is stretch, and goes; what is shorter than three times the second one is his hand everywhere.
 */
const CARVING_M = 20,
  FINEST_M = 10;
/**
 * The edge is thinner than the blade, so it folds and swells over less: where he caught the rim in a short steep fold, it would
 * be left as a knob that the wave cannot run through. So toward the edge, over these shares of the way out, only what is shorter
 * than three times this, m, is taken for his hand.
 */
const EDGE_FINEST_M = 4.5,
  EDGE_FROM = [0.55, 0.85] as const;
/** Between the two hardly anything stands higher than so, m; and it fades where the edge is rounded, over these shares of the way out. */
const CARVED_HIGH_M = 14,
  CARVED_FADES = [0.86, 0.98] as const;
/** In the corner between flank and blade skin goes along with its neighbors: wholly up to so far out, m, and less and less up to there; in so many rounds. */
const CORNER_M = [8, 38] as const,
  TOGETHER = 24;
/** Where the sculpted blade is no wider than this, m, it stays as it is; twice as wide it is made even. */
const RUNS_OUT_M = 14;
/** Skin that looks up or down so squarely (the cosine) lies on the blade and not on the rim. */
const SQUARE = 0.85;
/** So often a point listens to its neighbors before it says on which face it lies. */
const LISTENS = 24;
/** The relaxed blade is whole from here on, m out from the root. The flank stays as he carved it. */
const WHOLE_M = 40;

/** Where every point of the skin lies on the relaxed body, m; where there is no fin, as before. */
export interface FinRelaxed {
  /** How wide the blade is along the flanks, m; how far off its even outline the sculpture was at most, as a share. */
  readonly wide: number;
  readonly off: number;
  readonly to: Float32Array;
}

export function relaxFin(body: Sculpture): FinRelaxed {
  const normal = normalsOf(body.position, body.index, body.weld),
    fin = fitFin(body, FOLD_M),
    { grid, skin, turnShare } = fin,
    rim = rimOf(fin),
    count = skin.point.length;
  // that one side hangs lower than the other belongs to the moment as well
  const stands = calmly(fin),
    standsAt = (s: number): number => {
      const x = Math.min(Math.max((s - grid.s0) / grid.ds, 0), stands.length - 1.001),
        i = Math.floor(x);
      return stands[i]! + (x - i) * (stands[i + 1]! - stands[i]!);
    },
    turns = grid.lean
      .map((lean, i) => {
        const s = grid.s0 + i * grid.ds;
        return (standsAt(s) + standsAt(across(fin, s))) / 2 - lean;
      })
      .map((turn, i) => fin.sewn(grid.s0 + i * grid.ds) * turn);
  const wide = evenWidth(fin, rim),
    lies = new Float64Array(count * 3),
    net = poseNet(grid, (i, j) => turnShare[j]! * turns[i]!),
    turnedBack = body.position.slice(),
    horns = body.shareOf(/^(horn|tendril).*_[LR]$/),
    isHorn = (k: number): boolean => horns[skin.point[k]!]! > 0.02,
    faces = facesOf(body, fin, rim, normal),
    at = new Float64Array(4);
  // the skin laid flat: along the root, and from the upper root (1) over the rim (0) to the lower root (-1)
  const along = Float64Array.from(skin.s),
    over = new Float64Array(count),
    outward = new Float64Array(count),
    blends = new Float64Array(count),
    flat = netOf(body, skin.point);
  new FinSkin(fin, planesOf(grid, fin.planeAt)).lay(
    turns.map((turn) => [turn, 0, 0]),
    turnedBack,
  );
  const fronts = [false, true].map((isRight) => frontOf((m) => rim(placeFrom(fin, isRight, m))));
  skin.point.forEach((_, k) => {
    const has = rim(skin.s[k]!),
      out = skin.r[k]! + skin.offset[k * 2]!,
      isRight = skin.s[k]! > fin.tailM,
      // so far from the neck on its side
      m = placeFrom(fin, isRight, skin.s[k]!);
    if (m < FRONT_TO_M) {
      const share = Math.max(0, out) / rim(placeFrom(fin, isRight, Math.max(m, FRONT_WIDE_M))),
        begins = frontAt(share),
        was = fronts[Number(isRight)]!(out);
      along[k] = placeFrom(fin, isRight, begins + ((m - was) * (FRONT_TO_M - begins)) / (FRONT_TO_M - was));
      outward[k] = Math.min(share / Math.max(outline(fin, along[k]!), 0.05), 1.05);
    } else outward[k] = out / has;
    over[k] = Math.sign(faces[k]!) * (1 - (1 - EDGE) * Math.min(outward[k]! / (1 - ROUNDED), 1));
    // what stands high beside the root belongs to the flank, however far out it is: the net of the fin says so by itself;
    // and where the blade runs out at the neck there is nothing left to make even
    blends[k] = smooth(skin.r[k]! / WHOLE_M) * smooth((has - RUNS_OUT_M) / RUNS_OUT_M);
  });
  evenOut(flat, [along, over], (k) => outward[k]! > AROUND && blends[k]! > 0);
  untangle(flat, along, over, { isRound: false, inside: (k) => blends[k]! > 0, stays: (k) => blends[k]! < 0.05 });
  const places = { along, over, wideM: wide },
    edge = Float64Array.from(over, (at) => smooth((aroundEdge(at)[0] - EDGE_FROM[0]) / (EDGE_FROM[1] - EDGE_FROM[0]))),
    onBlade = carvedOn(body, skin.point, flat, places, CARVING_M, isHorn),
    atEdge = carvedOn(body, skin.point, flat, places, CARVING_M, isHorn, withoutFinest(body, skin.point, flat, FINEST_M, isHorn)),
    carved = onBlade.map((high, k) => high + edge[k]! * (atEdge[k]! - high));
  let off = 0;
  for (let s = 60; s < placeFrom(fin, true, 60); s += 10) off = Math.max(off, Math.abs(rim(s) / (wide * outline(fin, s)) - 1));
  skin.point.forEach((p, k) => {
    for (let c = 0; c < 3; c++) lies[k * 3 + c] = turnedBack[p * 3 + c]!;
    if (!blends[k]) return;
    // and its place on the even blade
    const s = along[k]!,
      [share, high01] = aroundEdge(over[k]!),
      reach = wide * outline(fin, s),
      // on it, whole, what he carved there
      fades = 1 - smooth((share - CARVED_FADES[0]) / (CARVED_FADES[1] - CARVED_FADES[0])),
      stands = Math.sign(over[k]!) * fades * CARVED_HIGH_M * Math.tanh(carved[k]! / CARVED_HIGH_M),
      up = high01 * halfThick(share) * Math.min(1, reach / wide) + stands,
      plane = fin.planeAt(s);
    placeOnNet(grid, net, s, share * reach, at);
    const out = at[0]! - up * at[3]!,
      high = at[1]! + up * at[2]!;
    for (let c = 0; c < 3; c++) {
      const there = plane.at[c]! + out * plane.out[c]! + high * plane.up[c]!;
      lies[k * 3 + c]! += blends[k]! * (there - lies[k * 3 + c]!);
    }
  });
  const ways = evenWays(body, fin, flat, lies),
    form = lies.map((_, i) => body.position[skin.point[Math.floor(i / 3)]! * 3 + (i % 3)]! + ways[i % 3]![Math.floor(i / 3)]!),
    [finer, finestAtEdge] = [FINEST_M, EDGE_FINEST_M].map((windowM) => finestOn(body, skin.point, flat, form, windowM, isHorn)) as [
      Float64Array,
      Float64Array,
    ],
    finest = finer.map((x, i) => x + edge[Math.floor(i / 3)]! * (finestAtEdge[i]! - x)),
    to = body.position.slice();
  skin.point.forEach((p, k) => {
    for (let c = 0; c < 3; c++) to[p * 3 + c] = finest[k * 3 + c]!;
  });
  return { wide, off, to };
}

/** The length of the root from the first ray to the last one, m. */
const lengthOf = ({ beginM, endM }: FinSurface): number => endM + beginM;
/** From meters behind the neck of one side to meters along the root, and back. */
const placeFrom = (fin: FinSurface, isRight: boolean, m: number): number => (isRight ? lengthOf(fin) - m : m);
/** The place on the other side that lies as far on the way from the neck to the tail, m along the root. */
function across(fin: FinSurface, s: number): number {
  const { tailM } = fin,
    lengthM = lengthOf(fin);
  return s < tailM ? lengthM - (s / tailM) * (lengthM - tailM) : ((lengthM - s) / (lengthM - tailM)) * tailM;
}

/**
 * How far the skin goes from where it is to where it `lies`, by the three axes: in the corner beside the root that goes over
 * evenly from the blade to the flank, which stays. What he carved there stays too, for only the way is changed.
 */
function evenWays(body: Sculpture, { skin }: FinSurface, flat: Net, lies: Float64Array): readonly Float64Array[] {
  const own = skin.point,
    { first, near, counts, seam } = flat,
    ways = [0, 1, 2].map((c) => Float64Array.from(own, (p, i) => (skin.r[i]! > 0 ? lies[i * 3 + c]! - body.position[p * 3 + c]! : 0))),
    takes = Float64Array.from(skin.r, (r) => (r > 0 ? 0.7 * (1 - smooth((r - CORNER_M[0]) / (CORNER_M[1] - CORNER_M[0]))) : 0));
  for (const way of ways) {
    for (let round = 0; round < TOGETHER; round++) {
      const next = way.slice();
      first.forEach((at, i) => {
        if (at !== i || !takes[i] || seam.has(i) || !near[i]!.length) return;
        next[i]! += takes[i]! * (near[i]!.reduce((sum, k, n) => sum + counts[i]![n]! * way[k]!, 0) - way[i]!);
      });
      way.set(next);
    }
  }
  for (const way of ways)
    first.forEach((at, i) => {
      way[i] = way[at]!;
    });
  return ways;
}

/** The outline of the relaxed blade: 1 along the flanks, 0 at both necks, more at the tail. */
function outline(fin: FinSurface, s: number): number {
  const corner = (m: number): number => (1 - Math.min(Math.max(1 - (m - BEGINS_M) / ROUNDS_UP_M, 0), 1) ** FRONT) ** (1 / FRONT);
  return corner(s) * corner(lengthOf(fin) - s) * (1 + TAIL_LONGER * Math.exp(-0.5 * ((s - fin.tailM) / TAIL_OVER_M) ** 2));
}

/** Where the front of the relaxed outline is, m behind the neck, at a share of the way out: the other way round than `outline`. */
const frontAt = (share: number): number => BEGINS_M + ROUNDS_UP_M * (1 - (1 - Math.min(share, 1) ** FRONT) ** (1 / FRONT));

/** Where the front edge of the sculpted blade is, m behind the neck, so far out from the root. */
function frontOf(rim: (s: number) => number): (out: number) => number {
  const at: number[] = [];
  for (let s = 0; s <= FRONT_WIDE_M; s++) for (let out = at.length; out <= rim(s); out++) at.push(s);
  return (out) => at[Math.min(Math.max(Math.round(out), NECK_M), at.length - 1)]!;
}

/** Half the thickness of the relaxed blade before its edge is rounded, m, by the share of the way from root to rim. */
const halfThick = (share: number): number => THICK_IN_M + (THICK_OUT_M - THICK_IN_M) * share + GROWS_M * Math.exp(-share / GROWS_OVER);

/** Where skin lies on the relaxed blade by its way from the upper root (1) over the rim (0) to the lower root (-1): its share of the way out, and how high it is over the middle of the blade, against half the thickness there. The edge is an even round. */
function aroundEdge(over: number): readonly [number, number] {
  const far = Math.abs(over);
  if (far >= EDGE) return [((1 - ROUNDED) * (1 - far)) / (1 - EDGE), Math.sign(over)];
  const angle = ((over / EDGE) * Math.PI) / 2;
  return [1 - ROUNDED * (1 - Math.cos(angle)), Math.sin(angle)];
}

/** How wide an even blade is that has the same area as this one, m. */
function evenWidth(fin: FinSurface, rim: (s: number) => number): number {
  let has = 0,
    even = 0;
  for (let s = BEGINS_M; s < placeFrom(fin, true, BEGINS_M); s += 5) {
    has += rim(s);
    even += outline(fin, s);
  }
  return has / even;
}

/** How far out the blade reaches in the sculpture, by the place along the root, m. */
export function rimOf({ skin, endM }: FinSurface): (s: number) => number {
  const step = 4,
    first = -100,
    count = Math.ceil((endM + 80 - first) / step),
    most = new Float64Array(count);
  skin.s.forEach((s, k) => {
    const i = Math.round((s - first) / step);
    if (i >= 0 && i < count) most[i] = Math.max(most[i]!, skin.r[k]! + Math.min(0, skin.offset[k * 2]!));
  });
  // where no point lies just at the rim its neighbors tell; and no point lies beyond it
  const highest = most.map((x, i) => Math.max(x, most[i - 1] ?? 0, most[i + 1] ?? 0)),
    held = highest.map((x, i) => ((highest[i - 1] ?? x) + 2 * x + (highest[i + 1] ?? x)) / 4);
  return (s) => {
    const x = Math.min(Math.max((s - first) / step, 0), count - 1.001),
      i = Math.floor(x);
    return held[i]! + (x - i) * (held[i + 1]! - held[i]!);
  };
}

/**
 * On which face of the blade every point of its skin lies: above 0 on the upper, below 0 on the lower; and by its size how
 * squarely it looks up or down: 1 on the blade, less where the skin turns over at the rim. A point alone can be mistaken, in
 * a fold or a groove; so each listens to its neighbors on the skin until patches agree. Only at the rim the two faces meet.
 */
export function facesOf(
  { triangles, weld }: Sculpture,
  { grid, skin }: FinSurface,
  rim: (s: number) => number,
  normal: Float64Array,
): Float32Array {
  const slot = new Map<number, number>(),
    square = new Float32Array(skin.point.length),
    says = new Float32Array(skin.point.length),
    sure = new Float32Array(skin.point.length).fill(1);
  skin.point.forEach((p, k) => {
    if (!slot.has(weld[p]!)) slot.set(weld[p]!, k);
    const i = Math.min(Math.max(Math.round((skin.s[k]! - grid.s0) / grid.ds), 0), grid.lean.length - 1),
      c = Math.cos(grid.lean[i]!),
      d = Math.sin(grid.lean[i]!),
      w = weld[p]! * 3;
    let looks = 0;
    for (let a = 0; a < 3; a++) looks += normal[w + a]! * (skin.plane[k * 6 + 3 + a]! * c - skin.plane[k * 6 + a]! * d);
    square[k] = Math.min(Math.abs(looks) / SQUARE, 1);
    // which way it looks, and on which side of the ray it lies
    says[k] = looks + Math.max(-1, Math.min(1, skin.offset[k * 2 + 1]! / THICK_IN_M));
  });
  const near = Array.from(skin.point, (): number[] => []);
  for (let t = 0; t < triangles.length; t += 3) {
    const three = [slot.get(triangles[t]!), slot.get(triangles[t + 1]!), slot.get(triangles[t + 2]!)];
    if (three.some((k) => k === undefined)) continue;
    for (const a of three) for (const b of three) if (a !== b && !near[a!]!.includes(b!)) near[a!]!.push(b!);
  }
  // at the rim both faces are heard, so nothing is passed on over it; where the fin runs out at the neck there is none
  skin.point.forEach((_, k) => {
    const out = (skin.r[k]! + skin.offset[k * 2]!) / Math.max(rim(skin.s[k]!), RUNS_OUT_M);
    sure[k] = Math.min(Math.max(1 - out, 0), 1) ** 0.5;
  });
  for (let round = 0; round < LISTENS; round++) {
    const next = says.slice();
    near.forEach((list, k) => {
      if (!list.length) return;
      let sum = 0,
        all = 0;
      for (const other of list) {
        sum += sure[other]! * says[other]!;
        all += sure[other]!;
      }
      if (all > 1e-3) next[k] = 0.4 * says[k]! + (0.6 * sum) / all;
    });
    says.set(next);
  }
  return Float32Array.from(skin.point, (p, k) => {
    const at = slot.get(weld[p]!)!,
      // on the blade a groove that looks aside is no rim
      rim01 = smooth((skin.r[k]! + skin.offset[k * 2]!) / rim(skin.s[k]!) / 0.3 - 7 / 3);
    return (says[at]! < 0 ? -1 : 1) * (1 - rim01 * (1 - square[at]!));
  });
}

/**
 * How every ray has to stand, rad, for the blade to run along a calm line. Not its direction is made calm but its height: the
 * line where the fin leaves the flank goes up and down as well, and a ray from a high root has to lean further down.
 */
function calmly(fin: FinSurface): number[] {
  const { grid, turnShare } = fin,
    { lean, ds, dr, r0 } = grid,
    columns = (BLADE_M - r0) / dr;
  const heightAt = (i: number, turn: number): number => {
    let up = grid.footUp[i]!;
    for (let j = 0; j < columns; j++) up += dr * Math.sin(lean[i]! + turnShare[j]! * turn);
    return up;
  };
  const carved = lean.map((_, i) => heightAt(i, 0));
  const calm = carved.map((_, i) => {
    let sum = 0,
      all = 0;
    carved.forEach((x, k) => {
      const w = Math.exp(-0.5 * (((k - i) * ds) / CALM_M) ** 2);
      sum += w * x;
      all += w;
    });
    return sum / all;
  });
  const turns = calm.map((height, i) => {
    // the height grows with the turn as long as the blade does not stand upright
    let low = -MOST_TURN,
      high = MOST_TURN;
    for (let k = 0; k < 40; k++) {
      const mid = (low + high) / 2;
      if (heightAt(i, mid) < height) low = mid;
      else high = mid;
    }
    return low;
  });
  return turns.map((turn, i) => lean[i]! + turn);
}
