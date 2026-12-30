/**
 * Owns: the middle surface X(s, r) of his fin and how the skin rides on it.
 *   s, meters along the root, from the neck round the tail to the neck: every s has its own plane across the root.
 *   r, meters along the ray in that plane: 0 at the root, on to the rim, and below 0 into the body, where the bend fades
 *   out. The fading is part of the surface, not a mixture of poses.
 *   Every point of the skin stays in its plane for good. So no neighbor can ever be pushed through, however different the
 *   turns of two planes are; and since the section in a plane keeps its size, the flesh keeps its volume.
 *   Flesh as thick as the root of the fin does not bend like paper: there its slices slide past each other and stand nearly as
 *   they stood, while the ray through their middles turns; only farther out they turn along with it (as in a short thick beam:
 *   Timoshenko 1921). So the ray has a direction at every place, and the slice across it has one of its own.
 * Does not own: which sculpture (../measure/sculpture.ts), how the surface is laid into it (../measure/fit.ts), how far a plane may turn (../measure/room.ts).
 */
import { dot, plus, type Vec } from './vec.ts';

/** The net: in its own plane every ray starts at (footOut, footUp) deep in the body and leans by `lean` at rest. */
export interface Grid {
  readonly s0: number;
  readonly ds: number;
  readonly r0: number;
  readonly dr: number;
  readonly columns: number;
  readonly footOut: readonly number[];
  readonly footUp: readonly number[];
  readonly lean: readonly number[];
}
export interface Plane {
  readonly at: Vec;
  readonly out: Vec;
  readonly up: Vec;
}

/** Points of the skin with their place on the net and all that is needed to carry them quickly. */
export interface Skin {
  readonly point: Uint32Array;
  readonly s: Float32Array;
  readonly r: Float32Array;
  /** Two a point: how far it stands off the surface, along the ray and across it. */
  readonly offset: Float32Array;
  /** Six a point: the directions out and up of its plane. */
  readonly plane: Float32Array;
  /** Two a point: where the resting surface puts it in its plane. */
  readonly rest: Float64Array;
  readonly corner: Uint32Array;
  /** 32 a point: weights of the 16 control points around it, for the place and for the direction of the ray. */
  readonly basis: Float32Array;
}

/** A net, the skin on it, and how a bend is spread over a ray. */
export interface Sheet {
  readonly grid: Grid;
  readonly skin: Skin;
  /** What share of the turn each piece of a ray takes: 0 in the body, 1 on the blade. */
  readonly turnShare: readonly number[];
  /** The second way to bend: the outer blade curls on by itself. */
  readonly curlShare: readonly number[];
  /** What share of the turn the slices across the sheet take, at the beginning of every piece. */
  readonly sliceShare: readonly number[];
}

/** How a ray bends: radians added to the resting direction of piece `column` of ray `ray`; up is positive. */
export type Bend = (ray: number, column: number) => number;

/** Control points of a pose, two numbers each (out, up). `long`: how many times as long as relaxed a piece is. */
export function poseNet(
  grid: Grid,
  bend: Bend,
  net: Float64Array = new Float64Array(grid.lean.length * grid.columns * 2),
  long?: (ray: number, column: number) => number,
): Float64Array {
  for (let i = 0, at = 0; i < grid.lean.length; i++) {
    let out = grid.footOut[i]!,
      up = grid.footUp[i]!;
    for (let j = 0; j < grid.columns; j++) {
      net[at++] = out;
      net[at++] = up;
      const angle = grid.lean[i]! + bend(i, j),
        step = long ? grid.dr * long(i, j) : grid.dr;
      out += step * Math.cos(angle);
      up += step * Math.sin(angle);
    }
  }
  return net;
}

/** How the slices stand in a pose, two numbers each (cosine, sine) at the control points: `bend` as in `poseNet`. */
export function poseSlices(
  grid: Grid,
  bend: Bend,
  slices: Float64Array = new Float64Array(grid.lean.length * grid.columns * 2),
): Float64Array {
  for (let i = 0, at = 0; i < grid.lean.length; i++)
    for (let j = 0; j < grid.columns; j++) {
      const angle = grid.lean[i]! + bend(i, j);
      slices[at++] = Math.cos(angle);
      slices[at++] = Math.sin(angle);
    }
  return slices;
}

/** Uniform cubic B-spline: smooth to the second derivative. The four weights at t in 0..1 of a span, and their slopes. */
export const spline = (t: number): number[] => [
  (1 - t) ** 3 / 6,
  (3 * t ** 3 - 6 * t * t + 4) / 6,
  (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6,
  t ** 3 / 6,
];
export const splineSlope = (t: number): number[] => [
  -((1 - t) ** 2) / 2,
  (3 * t * t - 4 * t) / 2,
  (-3 * t * t + 2 * t + 1) / 2,
  (t * t) / 2,
];

/** Finds for resting points at the places (s, r) how they stand off the resting surface. */
export function attach(
  grid: Grid,
  point: Uint32Array,
  s: Float32Array,
  r: Float32Array,
  planeAt: (s: number) => Plane,
  position: ArrayLike<number>,
): Skin {
  const n = point.length,
    resting = poseNet(grid, () => 0),
    slices = poseSlices(grid, () => 0),
    frame = new Float64Array(6);
  const skin: Skin = {
    point,
    s,
    r,
    offset: new Float32Array(n * 2),
    plane: new Float32Array(n * 6),
    rest: new Float64Array(n * 2),
    corner: new Uint32Array(n),
    basis: new Float32Array(n * 32),
  };
  for (let p = 0; p < n; p++) {
    const u = (s[p]! - grid.s0) / grid.ds,
      v = (r[p]! - grid.r0) / grid.dr,
      i = Math.floor(u) - 1,
      j = Math.floor(v) - 1;
    if (i < 0 || j < 0 || i + 3 >= grid.lean.length || j + 3 >= grid.columns)
      throw new RangeError(`surface: the place s ${s[p]}, r ${r[p]} lies outside the net`);
    skin.corner[p] = i * grid.columns + j;
    const a = spline(u - i - 1),
      b = spline(v - j - 1),
      db = splineSlope(v - j - 1);
    for (let k = 0; k < 16; k++) {
      skin.basis[p * 32 + k] = a[k >> 2]! * b[k & 3]!;
      skin.basis[p * 32 + 16 + k] = a[k >> 2]! * db[k & 3]!;
    }
    const at = point[p]! * 3,
      place: Vec = [position[at]!, position[at + 1]!, position[at + 2]!],
      plane = planeAt(s[p]!),
      away = plus(place, plane.at, -1);
    skin.plane.set([...plane.out, ...plane.up], p * 6);
    frameAt(grid, resting, slices, skin, p, frame);
    const x = dot(away, plane.out) - frame[0]!,
      y = dot(away, plane.up) - frame[1]!;
    skin.offset.set([x * frame[2]! + y * frame[3]!, y * frame[2]! - x * frame[3]!], p * 2);
    inPlane(grid, resting, slices, skin, p, frame);
    skin.rest.set(frame.subarray(0, 2), p * 2);
  }
  return skin;
}

/** Any place (s, r) of a posed net: out, up, and the direction of the ray there, into `f`. */
export function placeOnNet(grid: Grid, net: Float64Array, s: number, r: number, f: Float64Array): void {
  const u = (s - grid.s0) / grid.ds,
    v = (r - grid.r0) / grid.dr,
    i = Math.min(Math.max(Math.floor(u) - 1, 0), grid.lean.length - 4),
    j = Math.min(Math.max(Math.floor(v) - 1, 0), grid.columns - 4),
    a = spline(u - i - 1),
    b = spline(v - j - 1),
    db = splineSlope(v - j - 1);
  f.fill(0);
  for (let k = 0; k < 16; k++) {
    const at = ((i + (k >> 2)) * grid.columns + j + (k & 3)) * 2,
      w = a[k >> 2]! * b[k & 3]!,
      d = a[k >> 2]! * db[k & 3]!;
    f[0]! += w * net[at]!;
    f[1]! += w * net[at + 1]!;
    f[2]! += d * net[at]!;
    f[3]! += d * net[at + 1]!;
  }
  const l = 1 / Math.hypot(f[2]!, f[3]!);
  f[2]! *= l;
  f[3]! *= l;
}

/** In the point's plane: the place on the surface, the direction of the ray there, and that across which the slice stands. */
function frameAt(grid: Grid, net: Float64Array, slices: Float64Array, { corner, basis }: Skin, p: number, f: Float64Array): void {
  let x = 0,
    y = 0,
    dx = 0,
    dy = 0,
    sx = 0,
    sy = 0;
  for (let k = 0, q = p * 32; k < 16; k++, q++) {
    const at = (corner[p]! + (k >> 2) * grid.columns + (k & 3)) * 2,
      X = net[at]!,
      Y = net[at + 1]!,
      w = basis[q]!,
      d = basis[q + 16]!;
    x += w * X;
    y += w * Y;
    dx += d * X;
    dy += d * Y;
    sx += w * slices[at]!;
    sy += w * slices[at + 1]!;
  }
  const l = 1 / Math.sqrt(dx * dx + dy * dy),
    m = 1 / Math.sqrt(sx * sx + sy * sy);
  f[0] = x;
  f[1] = y;
  f[2] = dx * l;
  f[3] = dy * l;
  f[4] = sx * m;
  f[5] = sy * m;
}

/** Where the posed surface puts a point in its plane: out, up. `thick`: how many times as thick as relaxed the sheet is at every place of the net. */
function inPlane(grid: Grid, net: Float64Array, slices: Float64Array, skin: Skin, p: number, f: Float64Array, thick?: Float64Array): void {
  frameAt(grid, net, slices, skin, p, f);
  let now = 1;
  if (thick) {
    now = 0;
    for (let k = 0, q = p * 32; k < 16; k++, q++) now += skin.basis[q]! * thick[skin.corner[p]! + (k >> 2) * grid.columns + (k & 3)]!;
  }
  const b = skin.offset[p * 2]!,
    h = skin.offset[p * 2 + 1]! * now;
  f[0] = f[0]! + b * f[2]! - h * f[5]!;
  f[1] = f[1]! + b * f[3]! + h * f[4]!;
}

/** Adds to `position` (a whole mesh, laid at rest before) the way that the posed net moves the skin: at rest that is 0 to the last digit. */
export function carry(grid: Grid, net: Float64Array, slices: Float64Array, skin: Skin, position: Float32Array, thick?: Float64Array): void {
  const { point, plane, rest } = skin,
    f = new Float64Array(6);
  for (let p = 0, q = 0; p < point.length; p++, q += 6) {
    inPlane(grid, net, slices, skin, p, f, thick);
    const x = f[0]! - rest[p * 2]!,
      y = f[1]! - rest[p * 2 + 1]!,
      at = point[p]! * 3;
    for (let c = 0; c < 3; c++) position[at + c] = position[at + c]! + x * plane[q + c]! + y * plane[q + 3 + c]!;
  }
}
