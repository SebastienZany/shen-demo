/**
 * Owns: the form of his fin: from the numbers of its three splines to where its flesh is, which way it runs and how all of
 *   that goes with turn, curl and reach.
 *   The fin is one hem that runs round him, from the neck along his left flank, round the tail and along the right one back to
 *   the neck: a sheaf of rays. At every place s along the root one ray stands in a plane across it, and it never leaves
 *   that plane; its pieces point to
 *     lean(s) + turn(s) turnShare(r) + curl(s) curlShare(r).
 *   There is no bone in a ray: it reaches out long and thin or draws in short and thick, every place along the fin by itself.
 *   A piece is exp(long(s) longShare(r)) times as long as relaxed, and as much thinner.
 *   turn, curl and long are smooth functions of three splines u(s), any real numbers; turn and curl end where the flesh would
 *   lie on the body. u = 0 is the calm fin of the relaxed Shen. So these cannot be written down at all: a kink along the fin, a ray in the
 *   body, two rays that cross.
 * Does not own: what the flesh does (fin.ts), the measures (../measure/measure.ts), the skin that is drawn (coat.ts).
 */
/** Rungs: places on a ray where its flesh is weighed. */
export const RUNGS = 4;
/** What touches others is the sheet through the rungs, going on straight beyond the last one to the rim: so many times the way between the last two. One point more on every ray. */
export const ACROSS = RUNGS + 1;
export const TO_THE_RIM = 0.2665;

/** What has to be known at places along the fin to say how it bends there. */
export interface Places {
  /** Numbers of a spline along the fin; per place the first of the four that count, and their weights. */
  readonly knots: number;
  readonly knot: Uint16Array;
  readonly weight: Float64Array;
  /**
   * Per place, rad: the most the rim can curl, and how far the ray can then turn down and up (both positive) as
   * d0 + d1 c + d2 c^2 and u0 + u1 c + u2 c^2, c being the share -1..1 of that curl: where flesh is met hangs on how the
   * rim stands. Seven numbers: most, d0, d1, d2, u0, u1, u2.
   */
  readonly room: Float64Array;
  /** Per place: how much of its turn and curl the ray keeps where the fin is sewn to the body, 0 to 1. */
  readonly sewn: Float64Array;
}

/** The places at which the flesh is weighed, with all that is measured there. */
export interface FinModel extends Places {
  readonly stations: number;
  /** Pieces of a ray from deep in the body to the rim, and the share of turn and curl each takes. */
  readonly pieces: number;
  readonly turnShare: Float64Array;
  readonly curlShare: Float64Array;
  /** Per piece: how far it takes part when the ray reaches out or draws in: not at all in the body, wholly on the blade. */
  readonly longShare: Float64Array;
  /** Changes along the fin of the weights, the room and the sewn share. */
  readonly weightSlope: Float64Array;
  readonly roomSlope: Float64Array;
  readonly sewnSlope: Float64Array;
  /** Per station, each with its change along the fin: root (3), plane's `out` (3) and `up` (3), foot in the plane (2), lean. */
  readonly frame: Float64Array;
  readonly frameSlope: Float64Array;
  /** Per station, rung and piece: how far the piece carries the rung, and the direction of the ray there. */
  readonly reach: Float64Array;
  readonly pointing: Float64Array;
  /** Per station and rung: resting area, thickness, water carried per area. */
  readonly area: Float64Array;
  readonly thickness: Float64Array;
  readonly carried: Float64Array;
  /** Per station and rung: by how much the flesh along the fin is longer by nature than the calm fin draws it, as a factor. */
  readonly natural: Float64Array;
  /** Per station, for (turn, turn), (turn, curl), (curl, curl): bending and twist per unit of modulus. */
  readonly bend: Float64Array;
  readonly twist: Float64Array;
  /** Per station: the volume of flesh that a reach draws long, and that by the square of its way out: what stands against one ray reaching farther than the next. */
  readonly drawn: Float64Array;
  readonly sheared: Float64Array;
  /** Per station: place along the root, 0 at the neck on his left to 1 at the neck on his right; and at which place it lies straight behind him. */
  readonly along: Float64Array;
  readonly tail: number;
  /** Per station: how far its rim lies farther back along him than its root, as a share of the way from the neck to the tail: at the tail, where the rays point back, a wave that runs along him has to run out along them. */
  readonly behind: Float64Array;
  /** Per station: what share of the swing that the muscles are told its ray takes. The rays of the tail are longer: they take as much less, so that the edge goes up and down as far everywhere. */
  readonly takes: Float64Array;
  /** Per station and point of the sheet that touches others (ACROSS a ray): how far the carved skin stands off it, horns and folds included; and how much of the ray's reach goes into its thickness there. */
  readonly standsOff: Float64Array;
  /** Half the thickness of its flesh there. */
  readonly half: Float64Array;
  readonly slims: Float64Array;
  /** Per station: how a ray has to stand over straight out for the rims to lie on one calm line round him, rad: the root itself rises and falls along the flanks. */
  readonly level: Float64Array;
}

/** Splines a fin: turn, curl, and how far it reaches out; knots that count at a place; numbers that move a place. */
export const MODES = 3;
export const NEAR = 4;
export const LOCAL = NEAR * MODES;
/** What a station is told by: turn, curl, reach, and how each of them changes along the fin. */
export const WAYS = 2 * MODES;
/** How many numbers a station has in `frame`, in `room` and in `used`. */
export const FRAME = 12;
export const ROOM = 7;
export const TOUCH = 6;

/** Turn and curl at place q for the splines u, rad, and how far the ray reaches out there (the logarithm of how many times its relaxed length): the same law by which the flesh is laid (`lay`), for whoever draws the fin. */
export function bentAt({ knot, weight, room, sewn }: Places, u: ArrayLike<number>, q: number): readonly [number, number, number] {
  let turnU = 0,
    curlU = 0,
    longU = 0;
  for (let i = 0; i < NEAR; i++) {
    const k = (knot[q]! + i) * MODES,
      w = weight[q * NEAR + i]!;
    turnU += w * u[k]!;
    curlU += w * u[k + 1]!;
    longU += w * u[k + 2]!;
  }
  const k = q * ROOM,
    c = Math.tanh(curlU),
    down = room[k + 1]! + c * (room[k + 2]! + c * room[k + 3]!),
    up = room[k + 4]! + c * (room[k + 5]! + c * room[k + 6]!);
  return [sewn[q]! * ((down + up) / (1 + (up / down) * Math.exp(-turnU)) - down), sewn[q]! * room[k]! * c, sewn[q]! * longU];
}

export class FinForm {
  /** Per rung: how many times as wide the sheet is there as relaxed. */
  readonly wider: Float64Array;
  /** Per point of the sheet that touches others: how many times as thick it is as relaxed. */
  readonly thick: Float64Array;
  /** Per station: turn, curl, reach, and their changes along the fin (WAYS numbers). */
  readonly bent: Float64Array;
  /**
   * Per station: how these go with the two splines: turn by turn's, turn and curl by curl's, then the changes along the fin
   * by the same three.
   */
  readonly gain: Float64Array;
  /** Per station: how the gain of turn by turn's spline and that of curl by curl's change with these. */
  readonly veer: Float64Array;
  /** Per station, of the room: w - w0 for turn and for curl, how fast these grow with u, and the energy of pressing on the body (fin.ts). */
  readonly used: Float64Array;
  /** Per rung, told in the axes of the body: place, direction along the fin, across it; what the first two do when turn, curl and reach change (`goes`, `bends`). */
  readonly place: Float64Array;
  readonly run: Float64Array;
  readonly cross: Float64Array;
  readonly goes: Float64Array;
  readonly bends: Float64Array;
  /** What the direction of the ray does when turn and curl change. */
  readonly veers: Float64Array;
  /** The sheet that touches others, ACROSS points a ray. */
  readonly sheet: Float64Array;
  private readonly model: FinModel;
  /** Per rung: so many pieces of its ray carry it, or say where it points; those farther out have no part in it. */
  private readonly carries: Uint8Array;

  constructor(model: FinModel) {
    const { stations } = model,
      rungs = stations * RUNGS,
      list = (length: number): Float64Array => new Float64Array(length);
    this.model = model;
    this.carries = Uint8Array.from({ length: rungs }, (_, rung) => {
      let l = model.pieces;
      while (l && !model.reach[rung * model.pieces + l - 1] && !model.pointing[rung * model.pieces + l - 1]) l--;
      return l;
    });
    this.wider = list(rungs).fill(1);
    this.thick = list(stations * ACROSS).fill(1);
    this.stretch = list(model.pieces);
    this.bent = list(stations * WAYS);
    this.gain = list(stations * 6);
    this.veer = list(stations * 2);
    this.used = list(stations * TOUCH);
    this.place = list(rungs * 3);
    this.run = list(rungs * 3);
    this.cross = list(rungs * 3);
    this.goes = list(rungs * MODES * 3);
    this.bends = list(rungs * MODES * 3);
    this.veers = list(rungs * 6);
    this.sheet = list(stations * ACROSS * 3);
    this.cosine = list(model.pieces);
    this.sine = list(model.pieces);
    this.turning = list(model.pieces);
  }
  /** Per piece of the ray in hand: its direction, and how that turns along the fin. */
  private readonly cosine: Float64Array;
  private readonly sine: Float64Array;
  private readonly turning: Float64Array;
  /** How many times as long it is as relaxed. */
  private readonly stretch: Float64Array;

  /** Lays the fin for the splines `u`: every rung's place, its two directions, and how they go with turn and curl. */
  lay(u: ArrayLike<number>): void {
    const { model, carries, bent, gain, veer, used, place, run, cross, goes, bends, veers, cosine, sine, turning, stretch, wider, thick } =
      this;
    const {
      stations,
      pieces,
      turnShare,
      curlShare,
      longShare,
      knot,
      weight,
      weightSlope,
      frame,
      frameSlope,
      room,
      roomSlope,
      sewn,
      sewnSlope,
      reach,
      pointing,
      slims,
    } = model;
    for (let q = 0; q < stations; q++) {
      let turnU = 0,
        curlU = 0,
        longU = 0,
        turnUS = 0,
        curlUS = 0,
        longUS = 0;
      for (let i = 0; i < NEAR; i++) {
        const k = (knot[q]! + i) * MODES,
          w = weight[q * NEAR + i]!,
          s = weightSlope[q * NEAR + i]!;
        turnU += w * u[k]!;
        curlU += w * u[k + 1]!;
        longU += w * u[k + 2]!;
        turnUS += s * u[k]!;
        curlUS += s * u[k + 1]!;
        longUS += s * u[k + 2]!;
      }
      // turn = (down + up) w - down with w = 1 / (1 + (up / down) exp(-u)): 0 at u = 0, never beyond the room
      const k = q * ROOM,
        b = q * WAYS,
        v = q * TOUCH,
        z = q * 6,
        keep = sewn[q]!,
        keepS = sewnSlope[q]!,
        most = room[k]!,
        mostS = roomSlope[k]!;
      const c = Math.tanh(curlU),
        byC = 1 - c * c,
        cS = byC * curlUS,
        cSC = -2 * c * byC * curlUS;
      const down = room[k + 1]! + c * (room[k + 2]! + c * room[k + 3]!),
        up = room[k + 4]! + c * (room[k + 5]! + c * room[k + 6]!),
        wide = down + up;
      const downC = room[k + 2]! + 2 * c * room[k + 3]!,
        upC = room[k + 5]! + 2 * c * room[k + 6]!,
        lopC = upC / up - downC / down;
      const downS = roomSlope[k + 1]! + c * (roomSlope[k + 2]! + c * roomSlope[k + 3]!) + downC * cS,
        upS = roomSlope[k + 4]! + c * (roomSlope[k + 5]! + c * roomSlope[k + 6]!) + upC * cS;
      const downSC = roomSlope[k + 2]! + 2 * c * roomSlope[k + 3]! + 2 * room[k + 3]! * cS,
        upSC = roomSlope[k + 5]! + 2 * c * roomSlope[k + 6]! + 2 * room[k + 6]! * cS;
      const lop = Math.log(up / down),
        lopS = upS / up - downS / down,
        lopSC = upSC / up - (upS * upC) / (up * up) - downSC / down + (downS * downC) / (down * down);
      const w = 1 / (1 + Math.exp(lop - turnU)),
        w0 = down / wide,
        grow = w * (1 - w),
        rate = turnUS - lopS;
      const turn = wide * w - down,
        turnC = (downC + upC) * w - downC - wide * grow * lopC,
        turnS = wide * grow * rate + (downS + upS) * w - downS;
      const turnSU = grow * (wide * (1 - 2 * w) * rate + downS + upS);
      const turnSC =
        grow * (downC + upC - wide * (1 - 2 * w) * lopC) * rate -
        wide * grow * lopSC +
        (downSC + upSC) * w -
        (downS + upS) * grow * lopC -
        downSC;
      const long = keep * longU,
        longS = keep * longUS + keepS * longU;
      bent[b] = keep * turn;
      bent[b + 1] = keep * most * c;
      bent[b + 2] = long;
      bent[b + 3] = keep * turnS + keepS * turn;
      bent[b + 4] = keep * (most * cS + mostS * c) + keepS * most * c;
      bent[b + 5] = longS;
      gain[z] = keep * wide * grow;
      gain[z + 1] = keep * turnC * byC;
      gain[z + 2] = keep * most * byC;
      gain[z + 3] = keep * turnSU + keepS * wide * grow;
      gain[z + 4] = keep * (turnSC * byC + turnC * cSC) + keepS * turnC * byC;
      gain[z + 5] = keep * (mostS * byC + most * cSC) + keepS * most * byC;
      veer[q * 2] = keep * wide * grow * (1 - 2 * w);
      veer[q * 2 + 1] = -2 * keep * most * c * byC;
      // touching, by turn's spline and by curl's (which moves the room as well): energy, slopes, how fast they grow
      used[v] = w0 * (Math.log(w0) + softly(lop - turnU)) + (1 - w0) * (Math.log(1 - w0) + softly(turnU - lop));
      used[v + 1] = w - w0;
      used[v + 2] = grow;
      used[v + 3] = lopC * byC * (turnU * w0 * (1 - w0) - (w - w0));
      used[v + 4] = softly(2 * curlU) - curlU - Math.LN2;
      used[v + 5] = c;
      const f = q * FRAME,
        lean = frame[f + 11]!,
        leanS = frameSlope[f + 11]!;
      for (let l = 0; l < carries[q * RUNGS + RUNGS - 1]!; l++) {
        const angle = lean + bent[b]! * turnShare[l]! + bent[b + 1]! * curlShare[l]!;
        cosine[l] = Math.cos(angle);
        sine[l] = Math.sin(angle);
        turning[l] = leanS + bent[b + 3]! * turnShare[l]! + bent[b + 4]! * curlShare[l]!;
        stretch[l] = Math.exp(long * longShare[l]!);
      }
      for (let m = 0; m < ACROSS; m++) thick[q * ACROSS + m] = Math.exp(-long * slims[q * ACROSS + m]!);
      for (let m = 0; m < RUNGS; m++) {
        const rung = q * RUNGS + m,
          first = rung * pieces,
          carried = carries[rung]!;
        // in the plane: place (o, h), its change along the fin (os, hs), direction of the ray (or, hr)
        let o = frame[f + 9]!,
          h = frame[f + 10]!,
          os = frameSlope[f + 9]!,
          hs = frameSlope[f + 10]!,
          or = 0,
          hr = 0;
        let to = 0,
          th = 0,
          co = 0,
          ch = 0,
          tso = 0,
          tsh = 0,
          cso = 0,
          csh = 0,
          tro = 0,
          trh = 0,
          cro = 0,
          crh = 0,
          wide = 0,
          go = 0,
          gh = 0,
          gso = 0,
          gsh = 0;
        for (let l = 0; l < carried; l++) {
          const w = reach[first + l]! * stretch[l]!,
            d = pointing[first + l]!,
            // how much more of it there is at the next place along the fin
            e = longShare[l]!,
            more = w * longS * e,
            c = cosine[l]!,
            s = sine[l]!,
            t = turnShare[l]!,
            k = curlShare[l]!,
            wheels = turning[l]!;
          o += w * c;
          h += w * s;
          or += d * c;
          hr += d * s;
          os += more * c - w * s * wheels;
          hs += more * s + w * c * wheels;
          to -= w * s * t;
          th += w * c * t;
          co -= w * s * k;
          ch += w * c * k;
          tso -= (w * c * wheels + more * s) * t;
          tsh -= (w * s * wheels - more * c) * t;
          cso -= (w * c * wheels + more * s) * k;
          csh -= (w * s * wheels - more * c) * k;
          wide += d * stretch[l]!;
          go += w * c * e;
          gh += w * s * e;
          gso += (more * c - w * s * wheels) * e;
          gsh += (more * s + w * c * wheels) * e;
          tro -= d * s * t;
          trh += d * c * t;
          cro -= d * s * k;
          crh += d * c * k;
        }
        const p = rung * 3,
          g = rung * 9,
          v = rung * 6;
        wider[rung] = wide;
        for (let axis = 0; axis < 3; axis++) {
          const ox = frame[f + 3 + axis]!,
            ux = frame[f + 6 + axis]!,
            oxS = frameSlope[f + 3 + axis]!,
            uxS = frameSlope[f + 6 + axis]!;
          place[p + axis] = frame[f + axis]! + o * ox + h * ux;
          run[p + axis] = frameSlope[f + axis]! + o * oxS + h * uxS + os * ox + hs * ux;
          cross[p + axis] = or * ox + hr * ux;
          goes[g + axis] = to * ox + th * ux;
          goes[g + 3 + axis] = co * ox + ch * ux;
          goes[g + 6 + axis] = go * ox + gh * ux;
          veers[v + axis] = tro * ox + trh * ux;
          veers[v + 3 + axis] = cro * ox + crh * ux;
          bends[g + axis] = tso * ox + tsh * ux + to * oxS + th * uxS;
          bends[g + 3 + axis] = cso * ox + csh * ux + co * oxS + ch * uxS;
          bends[g + 6 + axis] = gso * ox + gsh * ux + go * oxS + gh * uxS;
        }
      }
    }
  }

  /** The sheet that touches others: through all rungs of a ray and on to its rim. */
  laySheet(): void {
    const { place, sheet: points } = this;
    for (let q = 0; q < this.model.stations; q++) {
      const from = q * RUNGS * 3,
        to = q * ACROSS * 3,
        last = from + (RUNGS - 1) * 3;
      for (let k = 0; k < RUNGS * 3; k++) points[to + k] = place[from + k]!;
      for (let axis = 0; axis < 3; axis++)
        points[to + RUNGS * 3 + axis] = place[last + axis]! + TO_THE_RIM * (place[last + axis]! - place[last - 3 + axis]!);
    }
  }

  /** Unit normal of the sheet at a rung, into `normal`; returns the size of the parallelogram run x cross. */
  standAt(p: number, normal: Float64Array): number {
    const { run, cross } = this;
    const x = run[p + 1]! * cross[p + 2]! - run[p + 2]! * cross[p + 1]!,
      y = run[p + 2]! * cross[p]! - run[p]! * cross[p + 2]!,
      z = run[p]! * cross[p + 1]! - run[p + 1]! * cross[p]!;
    const size = Math.sqrt(x * x + y * y + z * z);
    normal[0] = x / size;
    normal[1] = y / size;
    normal[2] = z / size;
    return size;
  }
}

/** ln(1 + exp(x)) for any x. */
const softly = (x: number): number => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));
/** The square of the whole room of a ray that does not curl: what the energy of pressing on the body is measured with. */
export const wideAt = (room: Float64Array, q: number): number => (room[q * ROOM + 1]! + room[q * ROOM + 4]!) ** 2;
