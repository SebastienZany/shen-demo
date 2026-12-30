/**
 * Owns: his movement as a file for other programs, for whichever mesh of the sculpture is given: the light file, the fine original
 *   or another version. Colors, textures and materials stay as they are.
 *   By hand: node tools/cache.ts PATH/TO/HIS.glb OUT.pc2 SECONDS [key=value ...]   (or HIS.obj)
 *     pictures=24 a second; length=4 m; seed=1; pace, turn, climb: shares of the most he can; ahead=0 s that pass before;
 *     breath, breaths, curls, looks, drifts: how much he does by himself, 0 to 2 (../src/whims.ts);
 *     begins=sculpture: in the first picture he is as he was carved, and comes to life from there; or relaxed
 *     stays=1: he moves but stays in his place; axes=blender | file (as the points stand in the file)
 *     In Blender: import the same file, give the mesh the modifier Mesh Cache, format PC2, choose the file.
 *   For another program: node tools/cache.ts JOB.json   (swim-job.ts: Job; ../blender/shen_swims.py writes one)
 * Does not own: how he moves (../src/shen.ts), how a mesh goes along with him (hang.ts), what the file looks like (point-cache.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { readCreature } from '../src/read-creature.ts';
import { Shen } from '../src/shen.ts';
import type { Vec } from '../src/vec.ts';
import { WHIMS, type Whims } from '../src/whims.ts';
import { backFrom, Hanging } from './hang.ts';
import { readMesh } from './his-file.ts';
import { PointCache } from './point-cache.ts';
import { swimJob, type Job } from './swim-job.ts';

const USAGE = 'node tools/cache.ts PATH/TO/HIS.glb OUT.pc2 SECONDS [key=value ...]',
  WORDS: Readonly<Record<string, string>> = {
    pictures: '24',
    length: '4',
    seed: '1',
    pace: '0.7',
    turn: '0',
    climb: '0',
    ahead: '0',
    ...Object.fromEntries(Object.entries(WHIMS).map(([name, much]) => [name, String(much)])),
    begins: 'relaxed',
    stays: '0',
    axes: 'blender',
  };

const [first = '', ...others] = process.argv.slice(2);
if (first.endsWith('.json')) swimJob(JSON.parse(readFileSync(first, 'utf8')) as Job);
else byHand(first, others);

function byHand(file: string, [out, seconds, ...words]: readonly string[]): void {
  if (!file || !out || seconds === undefined) throw new Error(USAGE);
  if (!existsSync(file)) throw new Error(`There is no file ${file}`);
  const told: Record<string, string> = { ...WORDS, seconds };
  for (const word of words) {
    const [key = '', value = ''] = word.split('=');
    if (!(key in WORDS)) throw new Error(`There is no "${key}", only ${Object.keys(WORDS).join(', ')}`);
    told[key] = value;
  }
  const { begins, axes } = told,
    number = (key: string): number => {
      const value = told[key]!.trim() === '' ? NaN : Number(told[key]);
      if (!Number.isFinite(value)) throw new Error(`${key} is "${told[key]}", not a number: ${USAGE}`);
      return value;
    };
  if (begins !== 'relaxed' && begins !== 'sculpture') throw new Error(`begins=${begins}: relaxed or sculpture`);
  if (axes !== 'blender' && axes !== 'file') throw new Error(`axes=${axes}: blender or file`);
  const count = Math.round(number('seconds') * number('pictures'));
  if (count < 1) throw new Error(`${seconds} seconds are no picture: ${USAGE}`);
  const creature = readCreature(),
    shen = new Shen(creature, { lengthM: number('length'), seed: number('seed'), begins }),
    { mesh, guess } = readMesh(file),
    hanging = new Hanging(mesh, creature, [guess]),
    skin = new Float32Array(creature.position.length),
    /** In his file he keeps his size, however long he is here. */
    size = creature.lengthM / shen.lengthM,
    /** Blender shows row 1 in its first picture and never row 0: so the first one stands there twice. */
    twice = axes === 'blender',
    cache = new PointCache(out, hanging.count, count + (twice ? 1 : 0));
  shen.wishes.pace = number('pace') * shen.fullPace;
  shen.wishes.turn = number('turn') * shen.fullTurn;
  shen.wishes.climb = number('climb') * shen.fullClimb;
  shen.whims = Object.fromEntries(Object.keys(WHIMS).map((name) => [name, number(name)])) as unknown as Whims;
  shen.advance(number('ahead'));
  const start = shen.place;
  for (let k = 0; k < count; k++) {
    if (k) shen.advance(1 / number('pictures'));
    hanging.ride(
      shen.skin(number('stays') ? shen.place : start, skin),
      shen.lengthM / creature.lengthM,
      begins === 'sculpture' ? shen.swimmer.stands : 0,
    );
    const place = (p: number): Vec => {
      const [u, v, w] = hanging.place(p),
        [x, y, z] = backFrom(hanging.laying, [u * size, v * size, w * size]);
      return twice ? [x, -z, y] : [x, y, z];
    };
    for (let again = 0; again < (k || !twice ? 1 : 2); again++) cache.write(place);
  }
  cache.close();
  console.log(`${out}: ${count} pictures of ${hanging.count} points, ${cache.megabytes} MB`);
}
