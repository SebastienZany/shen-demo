/**
 * Owns: how near his limbs come to a thing that stands in the world, and how far they go round it: told by his skin as it is
 *   shown and by the line through the thing with its thickness, as he feels it.
 * Does not own: how they get there (../src/reach.ts, ../src/grip.ts), what is made of it (swim-job.ts).
 */
import type { Creature, LimbOf } from '../src/creature.ts';
import type { Solid, Vec } from '../src/shen.ts';

/** A line with half its thickness at every place; one place is a ball, or without thickness a place alone. */
export type Thing = Pick<Solid, 'line' | 'radius'>;

/** How a limb holds a thing. */
export interface Hold {
  readonly limb: string;
  /** How many times it goes round the thing, from where it first lies on it to where it last does. */
  readonly turns: number;
  /** How far its skin is from that of the thing, m; 0 where it lies on it. */
  readonly off: number;
}

/** The skin of a limb belongs to it alone from this share on. */
const ITS_OWN = 0.5;

/** How far the skin of some limbs is from that of a thing, m. */
export function farFrom({ limbs }: Creature, skin: Float32Array, names: readonly string[], thing: Thing): number {
  let nearest = Infinity;
  for (const { model, skin: own } of limbs) {
    if (!names.includes(model.name)) continue;
    for (const p of own.point) nearest = Math.min(nearest, fromThing([skin[p * 3]!, skin[p * 3 + 1]!, skin[p * 3 + 2]!], thing));
  }
  return Math.max(0, nearest);
}

/** How a limb holds a thing; it lies on it where its skin comes nearer to it than `touches`, m. */
export function holdOf({ model, skin: own }: LimbOf, skin: Float32Array, thing: Thing, touches: number): Hold {
  const middle = Array.from({ length: model.pieces }, () => [0, 0, 0] as [number, number, number]),
    count = new Float64Array(model.pieces),
    off = new Float64Array(model.pieces).fill(Infinity);
  own.point.forEach((p, k) => {
    if (own.grown[k]! < ITS_OWN) return;
    const j = own.piece[k]!,
      at: Vec = [skin[p * 3]!, skin[p * 3 + 1]!, skin[p * 3 + 2]!];
    off[j] = Math.min(off[j]!, fromThing(at, thing));
    count[j]!++;
    at.forEach((x, c) => (middle[j]![c]! += x));
  });
  const nearest = off.reduce((a, b) => Math.min(a, b), Infinity),
    lies = Array.from(off, (far, j) => (far < touches ? j : -1)).filter((j) => j >= 0),
    // the pieces of the limb from the first that lies on it to the last, each told from the line through the thing
    held = middle
      .map((sum, j) => sum.map((x) => x / count[j]!) as unknown as Vec)
      .filter((_, j) => count[j] && j >= lies[0]! && j <= lies.at(-1)!)
      .map((at) => fromLine(at, thing));
  return { limb: model.name, turns: turnsOf(held), off: nearest < touches ? 0 : nearest };
}

/** How often a row of ways from a line goes round it: the angles from each to the next, seen along the line. */
function turnsOf(ways: readonly { readonly way: Vec; readonly along: Vec }[]): number {
  const pairs = ways.slice(1).map((next, k) => ({ before: ways[k]!, next })),
    // a ball has no line: there it is the axis that they go round on the whole
    round = pairs.reduce(
      ([x, y, z], { before, next }) => {
        const [u, v, w] = cross(before.way, next.way);
        return [x + u, y + v, z + w] as const;
      },
      [0, 0, 0] as Vec,
    ),
    turned = pairs.reduce((sum, { before, next }) => {
      const axis = Math.hypot(...before.along) ? before.along : round,
        size = Math.hypot(...axis) || 1,
        flat = ({ way }: { readonly way: Vec }): Vec => {
          const on = dot(way, axis) / size ** 2;
          return way.map((x, c) => x - on * axis[c]!) as unknown as Vec;
        },
        [p, q] = [flat(before), flat(next)];
      return sum + Math.atan2(dot(cross(p, q), axis) / size, dot(p, q));
    }, 0);
  return Math.abs(turned) / (2 * Math.PI);
}

/** How far a place is from the skin of a thing, m; below 0 inside. */
export function fromThing(place: Vec, thing: Thing): number {
  return nearestOn(place, thing).far;
}

/** The way to a place from the line through a thing, and which way that line runs there; it runs nowhere in a ball. */
function fromLine(place: Vec, thing: Thing): { readonly way: Vec; readonly along: Vec } {
  const { way, along } = nearestOn(place, thing);
  return { way, along };
}

function nearestOn([x0, y0, z0]: Vec, { line, radius }: Thing): { readonly far: number; readonly way: Vec; readonly along: Vec } {
  const half = (k: number): number => (typeof radius === 'number' ? radius : radius[Math.min(k, radius.length - 1)]!);
  let nearest = { far: Infinity, way: [0, 0, 0] as Vec, along: [0, 0, 0] as Vec };
  for (let k = 0; k < Math.max(1, line.length - 1); k++) {
    const [a, b] = [line[k]!, line[k + 1] ?? line[k]!],
      [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [x, y, z] = [x0 - a[0], y0 - a[1], z0 - a[2]],
      t = Math.min(1, Math.max(0, (x * ux + y * uy + z * uz) / (ux * ux + uy * uy + uz * uz || 1))),
      way: Vec = [x - t * ux, y - t * uy, z - t * uz],
      far = Math.sqrt(way[0] * way[0] + way[1] * way[1] + way[2] * way[2]) - half(k) - t * (half(k + 1) - half(k));
    if (far < nearest.far) nearest = { far, way, along: [ux, uy, uz] };
  }
  return nearest;
}

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
