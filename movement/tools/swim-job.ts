/**
 * Owns: a swim that another program orders: he follows a line of its world, looks and reaches where he is told, feels what stands
 *   there, and its mesh of him goes along, picture by picture; and what came of it, for that program to tell.
 * Does not own: how he moves (../src/shen.ts), how the mesh goes along (hang.ts), the file (point-cache.ts).
 */
import { readFileSync, rmSync } from 'node:fs';
import { RIPPLE, type Ripple } from '../src/nerve.ts';
import { Path } from '../src/path.ts';
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Vec } from '../src/shen.ts';
import { WHIMS, type Whims } from '../src/whims.ts';
import { Hanging, type Laying } from './hang.ts';
import { PointCache } from './point-cache.ts';
import { farFrom, fromThing, holdOf, type Hold } from './touching.ts';

/** All places in meters, in the axes of the other program's world: z up. A list that goes with the pictures holds one entry for each, or one for all. */
export interface Job {
  /** The mesh as it stands in its own axes: its points, three float32 each, and its triangles, three int32 each. It may be any version of the sculpture, moved, turned and scaled as you like. */
  readonly points: string;
  readonly triangles: string;
  /** Where each of its points belongs on the relaxed body, three float32 each, if the mesh tells that (hang.ts). */
  readonly relaxed?: string;
  /** So many meters of the world a unit of the mesh is: that says how long he is there. */
  readonly metersInUnit: number;
  readonly out: string;
  /** The number of the program that waits for this. When that is not there any more he stops, and what lies in all these files goes. */
  readonly waits?: number;
  readonly count: number;
  /** Pictures a second of his time. */
  readonly pictures: number;
  readonly seed: number;
  /** Share of his full pace. */
  readonly pace: number;
  /** The line he swims; he is on it in the first picture, already at his pace. */
  readonly path: readonly Vec[];
  /** 'sculpture': in the first picture he stands at its beginning just as he was carved, and comes to life from there. */
  readonly begins?: 'sculpture';
  /** Where he looks, by pictures; none: where he goes. */
  readonly look?: readonly Vec[];
  /** What limbs reach for (shen.ts: Reaching), by pictures: a place, or around one of `solids` (its number). */
  readonly reach?: readonly {
    readonly limbs: readonly string[];
    readonly at?: readonly Vec[];
    readonly around?: number;
    readonly tip?: boolean;
    readonly much?: readonly number[];
  }[];
  /** What stands in the world, by pictures: the line through a thing, place after place, and half its thickness at every place; one place is a ball. Its name, for whoever has to be told of it. */
  readonly solids?: readonly {
    readonly name?: string;
    readonly line: readonly (readonly Vec[])[];
    readonly radius: readonly (readonly number[])[];
  }[];
  readonly ripple?: Partial<Ripple>;
  /** What he does by himself (../src/whims.ts). */
  readonly whims?: Partial<Whims>;
  /** What takes a place of the world into the mesh, by pictures: twelve numbers, by rows. */
  readonly toMesh: readonly (readonly number[])[];
}

/** What came of it: the last line that the program writes. Pictures are counted from 0. */
export interface Came {
  /** How long he is there, m. */
  readonly lengthM: number;
  /** Share of the line that he has swum, and how many pictures the whole of it takes. */
  readonly swum: number;
  readonly needs: number;
  /** Shares of his length: how far he was beside the line at most, and how far beside him lies what he left out of it. */
  readonly beside: number;
  readonly leavesOut: number;
  /** So many pictures a wave takes to pass a place of his fins, where they beat the fastest. */
  readonly wave: number;
  /** Pictures in which something struck him so hard that he did not find his balance at once. */
  readonly struck: readonly number[];
  /** The number of what he stands before at the end and does not get round, or none. */
  readonly before: number | null;
  /** For everything that he was to reach for: the first picture in which he touches it, or none, and in which share of the pictures from there on; and the one in which he comes nearest, and how near, m. When he was to wind round it: how every one of these limbs holds it, and in which picture, the last in which he goes as far for it as he is told to at most. */
  readonly reached: readonly {
    readonly touches: number | null;
    readonly stays: number;
    readonly nearest: number;
    readonly picture: number;
    readonly held?: { readonly picture: number; readonly by: readonly Hold[] };
  }[];
  readonly megabytes: number;
}

/** So many scaled s before the line begins he sets out: then he has his pace when it does. He gives up when he comes no nearer to it for as long. */
const RUN_UP = 40,
  /** With less swing than this his fin does not drive him, rad. */
  DRIVES = 20 * (Math.PI / 180),
  /** He touches a place, and a thing, when his skin comes so near to it, lengths. */
  AT_PLACE = 0.01,
  AT_THING = 0.003,
  /** He is taken to go on as fast as in so many last scaled s, unless he has hardly set out; and before the end he slows down, which takes so many longer. */
  LATELY = 10,
  SLOWS = 6,
  /** Slower than this share of his pace he does not get on: when a thing lies so near to his middle then, lengths, he stands before it. */
  STANDS = 0.15,
  BEFORE = 0.5;

/** How his files lie on the sculpture as Blender and others read them, when nobody has moved them: both 1/400 as large; of the GLB z is up, and he looks along -x; the points of the OBJ stay as they are in the file, and only the object is turned. */
const AS_IMPORTED: readonly Laying[] = [
  [
    [0, -1, 0],
    [0, 0, 1],
    [-1, 0, 0],
  ] as const,
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as const,
].map((turn) => ({ turn, size: 400, at: [0, 0, 0] }));
/** From the axes of the other program to ours and back: there z is up, and x is where he looks from. */
const ours = ([x, y, z]: Vec): Vec => [-y, z, -x],
  theirs = ([x, y, z]: Vec): Vec => [-z, -x, y];

export function swimJob(job: Job): void {
  const { out, count, pictures, metersInUnit, seed, pace, begins = 'relaxed', reach = [], solids = [], ripple, whims, toMesh } = job,
    creature = readCreature(),
    hanging = new Hanging(
      {
        points: numbers(job.points, Float32Array),
        triangles: numbers(job.triangles, Int32Array),
        relaxed: job.relaxed === undefined ? undefined : numbers(job.relaxed, Float32Array),
      },
      creature,
      AS_IMPORTED,
    ),
    lengthM = (creature.lengthM / hanging.laying.size) * metersInUnit,
    shen = new Shen(creature, { lengthM, seed, begins }),
    { scaledS } = shen,
    begun = placing(
      job.path.map(ours),
      begins === 'sculpture' ? 0 : Math.max(RUN_UP * scaledS * Math.min(1, pace) * shen.fullPace, 0.1 * lengthM),
    ),
    { runUp, stations, there, back } = begun,
    tell = teller(shen, job, there);
  shen.ripple = { ...RIPPLE, ...ripple };
  shen.whims = { ...WHIMS, ...whims };
  shen.travel(stations, pace);
  tell(0);
  comeToTheBeginning(shen, runUp, pictures, solids);

  const cache = new PointCache(out, hanging.count, count),
    skin = new Float32Array(creature.position.length),
    way = new Path(runUp ? [{ at: [0, 0, 0] }, ...stations] : stations),
    places: Vec[] = [],
    struck: number[] = [],
    reached = reach.map(({ much }) => ({
      touches: null as number | null,
      since: 0,
      touched: 0,
      nearest: Infinity,
      picture: 0,
      held: { picture: lastAtMost(much, count), by: [] as readonly Hold[] },
    }));
  let [beside, fastest] = [0, 0];
  for (let k = 0; k < count; k++) {
    if (job.waits && !isRunning(job.waits)) {
      cache.close();
      for (const file of [out, job.points, job.triangles, job.relaxed]) if (file) rmSync(file, { force: true });
      throw new Error('The program that waited for him is gone');
    }
    const { unfinished } = shen.swimmer.animal;
    tell(k);
    if (k) shen.advance(1 / pictures);
    if (shen.swimmer.animal.unfinished > unfinished) struck.push(k);
    places.push(shen.place);
    beside = Math.max(beside, apart(way.placeAt(way.nearest(shen.place, 0, way.length)), shen.place) / lengthM);
    fastest = shen.swimmer.nerves.reduce((most, { rate }) => rate.reduce((a, b) => Math.max(a, Math.abs(b)), most), fastest);
    hanging.ride(shen.skin([0, 0, 0], skin), lengthM / creature.lengthM, begins === 'sculpture' ? shen.swimmer.stands : 0);
    const into = then(toMesh, k),
      outVec: [number, number, number] = [0, 0, 0];
    cache.write((p) => {
      const [x, y, z] = theirs(back(hanging.place(p)));
      outVec[0] = into[0]! * x + into[1]! * y + into[2]! * z + into[3]!;
      outVec[1] = into[4]! * x + into[5]! * y + into[6]! * z + into[7]!;
      outVec[2] = into[8]! * x + into[9]! * y + into[10]! * z + into[11]!;
      return outVec;
    });
    reach.forEach(({ limbs, at, around, much }, i) => {
      if (much && !(then(much, k) > 0)) return;
      const thing = around === undefined ? undefined : solids[around]!,
        line = (thing ? then(thing.line, k) : [then(at!, k)]).map((place) => there(ours(place))),
        solid = { line, radius: thing ? then(thing.radius, k) : [0] },
        far = farFrom(creature, skin, limbs, solid),
        one = reached[i]!;
      if (thing && k === one.held.picture)
        one.held.by = creature.limbs
          .filter(({ model }) => limbs.includes(model.name))
          .map((limb) => holdOf(limb, skin, solid, AT_THING * lengthM));
      if (far < one.nearest) Object.assign(one, { nearest: far, picture: k });
      const isOnIt = far < (thing ? AT_THING : AT_PLACE) * lengthM;
      if (isOnIt) one.touches ??= k;
      if (one.touches === null) return;
      one.since++;
      if (isOnIt) one.touched++;
    });
    if (k % 12 === 0) console.log(`${k + 1}/${count}`);
  }
  cache.close();

  const line = way.length - runUp,
    swum = Math.min(1, Math.max(0, (shen.traveled * way.length - runUp) / line)),
    lately = Math.min(places.length - 1, Math.round(LATELY * scaledS * pictures)),
    goes = lately ? (apart(places.at(-1)!, places.at(-1 - lately)!) * pictures) / lately : 0,
    told = pace * shen.fullPace,
    isStuck = swum < 0.98 && lately >= Math.round(LATELY * scaledS * pictures) && goes < STANDS * told,
    away = isStuck ? shen.solids.map((thing) => fromThing(shen.place, thing) / lengthM) : [],
    closest = away.reduce((best, far, k) => (far < (away[best] ?? Infinity) ? k : best), 0),
    left = (((1 - swum) * line) / (goes > told / 2 ? goes : told) + SLOWS * scaledS) * pictures,
    came: Came = {
      lengthM,
      swum,
      needs: count + (swum < 0.98 ? Math.round(left) : 0),
      beside,
      leavesOut: leftOut(way, runUp, runUp + swum * line, places) / lengthM,
      wave: (pictures * scaledS) / Math.max(fastest, 1e-6),
      struck,
      before: (away[closest] ?? Infinity) < BEFORE ? closest : null,
      reached: reached.map(({ touches, since, touched, nearest, picture, held }) => ({
        touches,
        stays: since ? touched / since : 0,
        nearest,
        picture,
        ...(held.by.length ? { held } : {}),
      })),
      megabytes: cache.megabytes,
    };
  console.log(JSON.stringify(came));
}

/** Unless he begins as he was carved he starts behind the line, so that he swims at his pace when it begins. That place is where he begins to count, looking along the line. `there`: a place of ours as he counts; `back`: the same back again. */
function placing(
  line: readonly Vec[],
  runUp: number,
): {
  readonly runUp: number;
  readonly stations: readonly { readonly at: Vec }[];
  readonly there: (at: Vec) => Vec;
  readonly back: (at: Vec) => Vec;
} {
  const [first, second] = line as readonly [Vec, Vec],
    course = Math.atan2(second[0] - first[0], second[2] - first[2]),
    [s, c] = [Math.sin(course), Math.cos(course)],
    from: Vec = [first[0] - runUp * s, first[1], first[2] - runUp * c],
    there = ([x, y, z]: Vec): Vec => {
      const [a, b] = [x - from[0], z - from[2]];
      return [c * a - s * b, y - from[1], s * a + c * b];
    };
  return {
    runUp,
    stations: line.map((at) => ({ at: there(at) })),
    there,
    back: ([x, y, z]) => [from[0] + c * x + s * z, from[1] + y, from[2] - s * x + c * z],
  };
}

/** Tells him in every picture where to look, what to reach for and what stands where. What is shown lies a little behind what he feels: so he is told where everything will be when that is shown. */
function teller(shen: Shen, { look, reach = [], solids = [], pictures }: Job, place: (at: Vec) => Vec): (k: number) => void {
  const ahead = shen.behind * pictures,
    there = (at: Vec): Vec => place(ours(at));
  return (k) => {
    shen.wishes.look = look && there(between(look, k + ahead));
    shen.solids = solids.map(({ line, radius }, id) => ({
      id,
      line: betweenAll(line, k + ahead).map(there),
      radius: between(radius, k + ahead),
    }));
    shen.wishes.reach = reach.map(({ limbs, at, around, tip, much }) => ({
      limbs,
      ...(around === undefined ? { at: there(between(at!, k + ahead)) } : { around: shen.solids[around]! }),
      tip,
      much:
        much &&
        between(
          much.map((x) => [x] as const),
          k + ahead,
        )[0],
    }));
  };
}

/** Lets him swim up to where the line begins. */
function comeToTheBeginning(shen: Shen, runUp: number, pictures: number, solids: NonNullable<Job['solids']>): void {
  let nearest = shen.place[2],
    waits = 0;
  while (shen.place[2] < runUp) {
    shen.advance(1 / pictures);
    waits += 1 / pictures / shen.scaledS;
    if (shen.place[2] > nearest + shen.lengthM / 20) [nearest, waits] = [shen.place[2], 0];
    if (waits < RUN_UP) continue;
    const names = shen.touches.map(({ solid: { id } }) => `"${solids[Number(id)]!.name ?? `thing ${id}`}"`),
      why = names.length
        ? `: ${names.join(' and ')} stands in his way`
        : shen.ripple.swing < DRIVES
          ? `: with a swing of ${Math.round((shen.ripple.swing * 180) / Math.PI)} degrees his fin does not drive him, from 20 on it does`
          : '';
    throw new Error(`He does not come to the beginning of his line${why}`);
  }
}

/** Whether there is a program with this number: a signal of 0 only asks. */
function isRunning(program: number): boolean {
  try {
    process.kill(program, 0);
    return true;
  } catch (why) {
    // one that belongs to somebody else is there too
    return (why as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The last picture in which something is at its most: how far he goes for a thing, by pictures. */
function lastAtMost(much: readonly number[] | undefined, count: number): number {
  if (!much || much.length < 2) return count - 1;
  const most = much.reduce((a, b) => Math.max(a, b), 0);
  return Math.min(
    count - 1,
    much.findLastIndex((x) => x === most),
  );
}

/** How far the part of the line that he left out the most lies from where he has been, m. */
function leftOut(way: Path, from: number, to: number, places: readonly Vec[]): number {
  let most = 0;
  for (let k = 0; k <= LOOKS_AT; k++) {
    const at = way.placeAt(from + ((to - from) * k) / LOOKS_AT);
    most = Math.max(
      most,
      places.reduce((least, place) => Math.min(least, apart(place, at)), Infinity),
    );
  }
  return most;
}
/** So many places of the line are looked at for that. */
const LOOKS_AT = 200;

const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A file as one row of numbers. */
function numbers<T>(file: string, Kind: new (buffer: ArrayBuffer) => T): T {
  const bytes = readFileSync(file);
  return new Kind(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer);
}
/** What of a list counts in picture k. */
function then<T>(list: readonly T[], k: number): T {
  return list[Math.min(k, list.length - 1)]!;
}
/** Numbers between two pictures. */
function between<T extends readonly number[]>(list: readonly T[], k: number): T {
  const [a, b, share] = [then(list, Math.floor(k)), then(list, Math.floor(k) + 1), k % 1];
  return a.map((x, i) => x + share * (b[i]! - x)) as unknown as T;
}
/** The same for a row of places. */
function betweenAll(list: readonly (readonly Vec[])[], k: number): Vec[] {
  return then(list, 0).map((_, i) =>
    between(
      [Math.floor(k), Math.floor(k) + 1].map((q) => then(list, q)[i]!),
      k % 1,
    ),
  );
}
