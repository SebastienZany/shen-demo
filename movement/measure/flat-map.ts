/**
 * Owns: opening out the skin of a form where its triangles lie folded over each other or wound about it. Every skin has a flat
 *   layout on which nothing is folded, and nearly as long and wide everywhere as the skin itself. So points that lie wrong go
 *   where the layout has them between their neighbors: each to the mean of those beside it, by the mean value coordinates of
 *   Floater (2003). On a form told by the way along and the direction around, that gives back exactly what lies as on the
 *   layout, and has no folds within a rim that lies right.
 *   Around a form a direction comes back to itself after a turn. For that the form is slit once from its root to its tip, along
 *   its own edges: across the slit a direction counts on by one turn and nowhere else, so that the count cannot differ from place to place.
 * Does not own: the layout, which skin that is, how far out it lies (thin-forms.ts).
 */

/** A piece of skin around a form: closed at the tip, open at the root, no edge shared by more than two triangles. */
export interface Wrapped {
  /** Triangles, by the numbers of their points, and by the numbers of the seats of those on the layout: at a seam of the layout a point has several. */
  readonly faces: readonly Three[];
  readonly seats: readonly Three[];
  readonly layout: ArrayLike<number>;
  /** Three numbers a point: how far along the form, m, in which direction, rad, how far out, m. */
  readonly lies: Float64Array;
  /** Meters a unit of the layout. */
  readonly size: number;
}
type Three = readonly [number, number, number];
type Flat = readonly [number, number];

/** A triangle lies wrong when it is turned over against the others, or some way over it is longer or shorter than on the layout by more than so many times. Once it is opened out only the first counts: where skin lay in several layers the layout has all of them side by side, and there it has to be narrower than that. */
const DISTORTED = 2.5;
/** The skin gives way in so many rings around what lies wrong, and where that is not enough in ever more, up to so many. */
const RINGS = 2,
  MOST_RINGS = 12;
/** The solution is done when no point moves any more by so much, m; each round goes so much farther than to the mean (successive over-relaxation). */
const SETTLED = 1e-7,
  FARTHER = 1.7,
  ROUNDS = 20000;
/** No corner counts as blunter than this, rad, and no edge as shorter, units of the layout: a thread has no shape. */
const BLUNT = 3,
  SHORT = 1e-7;
/** m: nearer to the middle of a form directions mean little. */
const CLOSE = 0.5;

const TURN = 2 * Math.PI;
export const wrapped = (angle: number): number => angle - TURN * Math.round(angle / TURN);

/** Changes the first two numbers of `lies` where triangles lie wrong; only for points that `may` move. */
export function openedOut(skin: Wrapped, may: (point: number) => boolean): { readonly moved: ReadonlySet<number>; readonly left: number } {
  const { faces, lies } = skin,
    beside = new Map<number, number[]>(),
    moved = new Set<number>(),
    hand = handOf(skin),
    behindSlit = slit(skin),
    wrongOnes = (most: number): readonly number[] => [...faces.keys()].filter((f) => faces[f]!.some(may) && isWrong(skin, f, hand, most));
  faces.forEach((three, f) => {
    for (const i of three) beside.set(i, [...(beside.get(i) ?? []), f]);
  });
  let wrong = wrongOnes(DISTORTED);
  for (let rings = RINGS; wrong.length && rings <= MOST_RINGS; rings++) {
    let free = new Set(wrong.flatMap((f) => faces[f]!).filter(may));
    for (let ring = 0; ring < rings; ring++) free = new Set([...free].flatMap((i) => beside.get(i)!.flatMap((f) => faces[f]!)).filter(may));
    for (const [i, [along, angle]] of between(skin, free, beside, new Set(wrong), behindSlit)) {
      lies[i * 3] = along;
      lies[i * 3 + 1] = wrapped(angle);
      moved.add(i);
    }
    wrong = wrongOnes(Infinity);
  }
  return { moved, left: wrong.length };
}

/** Which way most triangles lie on the form against the layout: +1 or -1. */
function handOf(skin: Wrapped): number {
  return skin.faces.reduce((sum, _, f) => sum + Math.sign(shapeOf(skin, f).turned), 0) < 0 ? -1 : 1;
}

function isWrong(skin: Wrapped, face: number, hand: number, distorted: number): boolean {
  const { turned, most, least, areaM } = shapeOf(skin, face);
  // what is a thread on the layout as well says nothing
  return areaM > 1e-3 && (Math.sign(turned) !== hand || most > distorted || least < 1 / distorted);
}

/** How a triangle lies on the form against the layout: by how much the longest and the shortest way over it is drawn, the sign of its side, its area on the layout, m2. */
function shapeOf(
  { faces, seats, layout, lies, size }: Wrapped,
  face: number,
): { readonly turned: number; readonly most: number; readonly least: number; readonly areaM: number } {
  const [i, j, k] = faces[face]!,
    [u, v, w] = seats[face]!,
    thick = Math.max((lies[i * 3 + 2]! + lies[j * 3 + 2]! + lies[k * 3 + 2]!) / 3, CLOSE),
    [[ax, ay], [bx, by]] = [v, w].map((seat) => wayOn(layout, u, seat).map((x) => x * size)) as [[number, number], [number, number]],
    whole = ax * by - ay * bx,
    [as, bs] = [lies[j * 3]! - lies[i * 3]!, lies[k * 3]! - lies[i * 3]!],
    [at, bt] = [thick * wrapped(lies[j * 3 + 1]! - lies[i * 3 + 1]!), thick * wrapped(lies[k * 3 + 1]! - lies[i * 3 + 1]!)],
    [xx, xy, yx, yy] = [(as * by - bs * ay) / whole, (bs * ax - as * bx) / whole, (at * by - bt * ay) / whole, (bt * ax - at * bx) / whole],
    turned = xx * yy - xy * yx,
    square = xx * xx + xy * xy + yx * yx + yy * yy,
    root = Math.sqrt(Math.max(square * square - 4 * turned * turned, 0));
  return { turned, most: Math.sqrt((square + root) / 2), least: Math.sqrt(Math.max((square - root) / 2, 0)), areaM: Math.abs(whole) / 2 };
}
const wayOn = (layout: ArrayLike<number>, from: number, to: number): Flat => [
  layout[to * 2]! - layout[from * 2]!,
  layout[to * 2 + 1]! - layout[from * 2 + 1]!,
];

/** For every corner of every triangle whether it lies just behind the slit, that is on it and on its right side: 1, else 0. The slit runs along the shortest way over edges from the root to the tip. */
function slit({ faces, lies }: Wrapped): readonly (readonly [number, number, number])[] {
  const across = new Map<string, number>(),
    near = new Map<number, Set<number>>();
  faces.forEach((three, f) => {
    three.forEach((i, e) => {
      const j = three[(e + 1) % 3]!;
      across.set(`${i},${j}`, f);
      near.set(i, (near.get(i) ?? new Set()).add(j));
      near.set(j, (near.get(j) ?? new Set()).add(i));
    });
  });
  const far = (i: number, j: number): number => {
      const thick = (lies[i * 3 + 2]! + lies[j * 3 + 2]!) / 2;
      return Math.hypot(
        lies[i * 3]! - lies[j * 3]!,
        thick * wrapped(lies[i * 3 + 1]! - lies[j * 3 + 1]!),
        lies[i * 3 + 2]! - lies[j * 3 + 2]!,
      );
    },
    tip = [...near.keys()].reduce((best, i) => (lies[i * 3]! > lies[best * 3]! ? i : best)),
    // from the rim, whose edges have a triangle on one side only
    rim = [...across.keys()].filter((edge) => !across.has(edge.split(',').reverse().join())).flatMap((edge) => edge.split(',').map(Number)),
    away = new Map(rim.map((i) => [i, 0])),
    before = new Map<number, number>();
  let front = [...away.keys()];
  while (front.length) {
    const next = new Set<number>();
    for (const i of front)
      for (const j of near.get(i)!) {
        const to = away.get(i)! + far(i, j);
        if (to >= (away.get(j) ?? Infinity)) continue;
        away.set(j, to);
        before.set(j, i);
        next.add(j);
      }
    front = [...next];
  }
  const line = [tip];
  for (let i = before.get(tip); i !== undefined; i = before.get(i)) line.push(i);
  const behind = faces.map((): [number, number, number] => [0, 0, 0]);
  // around every point of the slit but the tip: from the triangle right of the way on to that right of the way back
  for (let k = 1; k < line.length; k++) {
    const here = line[k]!;
    let edge = line[k + 1];
    if (edge === undefined) {
      // at the rim: from its first triangle on
      edge = [...near.get(here)!].find((j) => across.has(`${here},${j}`) && !across.has(`${j},${here}`));
      if (edge === undefined) continue;
    }
    while (edge !== line[k - 1]) {
      const f = across.get(`${here},${edge}`);
      if (f === undefined) break;
      const at = faces[f]!.indexOf(here);
      behind[f]![at] = 1;
      edge = faces[f]![(at + 2) % 3]!;
    }
  }
  return behind;
}

/** A corner of a triangle as a place on the slit skin: every point once, and those of the slit once more behind it. */
const cornerOf = (faces: readonly Three[], behind: readonly Three[], f: number, e: number): number => faces[f]![e]! * 2 + behind[f]![e]!;

/**
 * The direction at every place of the slit skin, counted on without the jump of a turn: over triangles that lie right as they lie,
 * and across the others as the layout goes on from there. What lies right behind them counts on from where that leads.
 */
function countedOn(
  { faces, seats, layout, lies }: Wrapped,
  wrong: ReadonlySet<number>,
  behind: readonly Three[],
): ReadonlyMap<number, number> {
  const at = new Map<number, (readonly [face: number, corner: number])[]>(),
    /** The direction, rad, and how it goes on over the layout there, rad a unit of it. */
    told = new Map<number, { readonly angle: number; readonly goes: Flat }>();
  faces.forEach((three, f) => {
    three.forEach((_, e) => {
      const place = cornerOf(faces, behind, f, e);
      at.set(place, [...(at.get(place) ?? []), [f, e]]);
    });
  });
  const own = (place: number): number => lies[(place >> 1) * 3 + 1]!,
    goesOver = (f: number): Flat | undefined => {
      const [u, v, w] = seats[f]!,
        [i, j, k] = faces[f]!,
        [[ax, ay], [bx, by]] = [wayOn(layout, u, v), wayOn(layout, u, w)],
        [a, b] = [wrapped(own(j * 2) - own(i * 2)), wrapped(own(k * 2) - own(i * 2))],
        whole = ax * by - ay * bx;
      return Math.abs(whole) > SHORT * SHORT ? [(a * by - b * ay) / whole, (b * ax - a * bx) / whole] : undefined;
    };
  /** From these places over all triangles of one kind; `far`: on and on, or only to the next ones. */
  const spread = (from: readonly number[], isRight: boolean, far: boolean): readonly number[] => {
    const reached = [...from],
      first = from.length;
    for (let k = 0; k < (far ? reached.length : first); k++) {
      const here = reached[k]!,
        { angle, goes } = told.get(here)!;
      for (const [f, e] of at.get(here)!) {
        if (wrong.has(f) === isRight) continue;
        const on = (isRight && goesOver(f)) || goes;
        for (const to of [(e + 1) % 3, (e + 2) % 3]) {
          const place = cornerOf(faces, behind, f, to);
          if (told.has(place)) continue;
          const [x, y] = wayOn(layout, seats[f]![e]!, seats[f]![to]!);
          told.set(place, { angle: angle + (isRight ? wrapped(own(place) - own(here)) : goes[0] * x + goes[1] * y), goes: on });
          reached.push(place);
        }
      }
    }
    return reached;
  };
  const right = [...at.keys()].filter((place) => at.get(place)!.some(([f]) => !wrong.has(f)));
  for (const seed of [...right, ...at.keys()]) {
    if (told.has(seed)) continue;
    told.set(seed, { angle: own(seed), goes: [0, 0] });
    for (let known = 0; told.size > known; ) {
      known = told.size;
      spread(spread([...told.keys()], true, true), false, false);
    }
  }
  return new Map([...told].map(([place, { angle }]) => [place, angle]));
}

/** Along and around for all free points, each the mean of its neighbors. */
function between(
  skin: Wrapped,
  free: ReadonlySet<number>,
  beside: ReadonlyMap<number, readonly number[]>,
  wrong: ReadonlySet<number>,
  behind: readonly Three[],
): ReadonlyMap<number, readonly [number, number]> {
  const { faces, seats, layout, lies } = skin,
    counted = countedOn(skin, wrong, behind),
    /** By how much a direction counts on across the slit: a turn, the one way or the other. */
    turn =
      TURN *
      (Math.sign([...counted].reduce((sum, [place, angle]) => sum + (place % 2 ? angle - (counted.get(place - 1) ?? angle) : 0), 0)) || 1),
    /** Before the slit; what stays keeps its own direction, and only its whole turns are counted. */
    countedAt = (i: number): number => counted.get(i * 2) ?? counted.get(i * 2 + 1)! - turn,
    staysAt = (i: number): Flat => {
      const angle = lies[i * 3 + 1]!;
      return [lies[i * 3]!, angle + TURN * Math.round((countedAt(i) - angle) / TURN)];
    },
    now = new Map([...free].map((i): [number, [number, number]] => [i, [lies[i * 3]!, countedAt(i)]])),
    rows = [...free].map((i) => {
      const mean = new Map<string, { readonly j: number; readonly on: number; weight: number }>();
      for (const f of beside.get(i)!) {
        const from = faces[f]!.indexOf(i),
          ends = [(from + 1) % 3, (from + 2) % 3] as const,
          [[ax, ay], [bx, by]] = [
            wayOn(layout, seats[f]![from]!, seats[f]![ends[0]]!),
            wayOn(layout, seats[f]![from]!, seats[f]![ends[1]]!),
          ],
          half = Math.tan(Math.min(Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)), BLUNT) / 2);
        ends.forEach((to, k) => {
          const j = faces[f]![to]!,
            on = turn * (behind[f]![to]! - behind[f]![from]!),
            one = mean.get(`${j},${on}`) ?? { j, on, weight: 0 };
          one.weight += half / Math.max(k ? Math.hypot(bx, by) : Math.hypot(ax, ay), SHORT);
          mean.set(`${j},${on}`, one);
        });
      }
      const near = [...mean.values()],
        all = near.reduce((sum, { weight }) => sum + weight, 0);
      return {
        own: now.get(i)!,
        near: near.map(({ j, on, weight }) => ({ at: now.get(j) ?? staysAt(j), on, share: weight / all })),
      };
    });
  for (let round = 0; round < ROUNDS; round++) {
    let most = 0;
    for (const { own, near } of rows) {
      let [along, angle] = [0, 0];
      for (const { at, on, share } of near) {
        along += share * at[0];
        angle += share * (at[1] + on);
      }
      most = Math.max(most, Math.abs(along - own[0]), Math.abs(angle - own[1]));
      own[0] += FARTHER * (along - own[0]);
      own[1] += FARTHER * (angle - own[1]);
    }
    if (most < SETTLED) return now;
  }
  throw new Error('A folded piece of skin does not come to rest');
}
