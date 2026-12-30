/**
 * Owns: random meetings with things that stand, move, are thrown or swing, while he hangs, swims, turns, holds: what must never fail.
 * Run: node tools/meet.ts FIRST COUNT [TALK]: errors, steps beside their balance, how deep anything lies in him by how fast it comes (not
 * counting what was put into him at the beginning), slowest step. Env T: scaled s; DETAIL=t0,t1: every step.
 */
import { readCreature } from '../src/read-creature.ts';
import { Shen, type Solid, type Vec } from '../src/shen.ts';
import { wholeOf } from '../src/world.ts';

const [first, count, talk] = process.argv.slice(2).map(Number) as [number, number, number],
  detail = process.env.DETAIL?.split(',').map(Number),
  T = Number(process.env.T ?? 9),
  creature = readCreature(),
  L = creature.lengthM;
let bad = 0,
  slow = 0,
  unfinished = 0,
  sum = 0,
  steps = 0;
const told: string[] = [],
  deepBy = new Map<number, number>(),
  /** How deep one of the pairs that touch lies in each other, m. */
  deepOf = (p: any): number => (p.sunk === undefined ? -p.had : wholeOf(p) - p.sunk - p.had) * L;
for (let n = first; n < first + count; n++) {
  let s = (n * 48271 + 11) % 2147483647;
  const random = (): number => (s = (s * 16807) % 2147483647) / 2147483647,
    either = (x: number): number => x * (2 * random() - 1),
    one = <X>(list: readonly X[]): X => list[Math.floor(random() * list.length)]!;
  for (let k = 0; k < 5; k++) random();
  const shen = new Shen(creature, { lengthM: L, seed: n }),
    S = shen.scaledS,
    world = shen.swimmer.touch.world as any,
    pace = one([0, 0, 0.7, 1, -0.5]),
    turn = one([0, 0, 1, -1]),
    many = one([1, 1, 2, 3]),
    fps = one([1, 1, 2]);
  const speeds: number[] = [];
  const things = Array.from({ length: many }, () => {
    const ball = random() < 0.3,
      r = (0.004 + 0.06 * random() ** 2) * L,
      at: Vec = [either(0.35) * L, (0.05 + either(0.25)) * L, (-0.1 + either(0.6) + (pace > 0 ? 0.5 : pace < 0 ? -0.5 : 0)) * L],
      tilt = [either(1), either(1), either(1)],
      size = Math.hypot(...tilt),
      long = one([0.2, 1, 2]) * L,
      way = tilt.map((x) => (x / size) * long) as unknown as Vec,
      still = random() < 0.4,
      dir = [either(1), either(1), either(1)],
      ds = Math.hypot(...dir),
      v = one([0.02, 0.1, 0.4, 1.2]),
      swings = random() < 0.4,
      bent = !ball && random() < 0.3;
    speeds.push(still ? 0 : v);
    return (t: number): Solid => {
      const far = still ? 0 : swings ? 0.35 * Math.cos(t * v * 3) : 0.7 - v * t,
        o = [0, 1, 2].map((c) => at[c]! + (dir[c]! / ds) * far * L) as unknown as Vec,
        end = (k: number): Vec => [o[0] + k * way[0], o[1] + k * way[1], o[2] + k * way[2]];
      if (ball) return { line: [o], radius: r };
      return bent
        ? { line: [end(-1), [o[0] + r * 2, o[1], o[2]], end(1)], radius: [r, 1.6 * r, 0.5 * r] }
        : { line: [end(-1), end(1)], radius: r };
    };
  });
  const holds = random() < 0.4,
    side = one(['left', 'right']),
    inside = new Set<number>();
  let deepest = 0,
    who = '',
    most = 0,
    when = 0,
    whenSlow = 0;
  const name = (p: any): string => ('sheet' in p ? 'fin' : p.limb ? shen.limbs[shen.swimmer.limbs.indexOf(p.limb)]! : 'trunk');
  for (let k = 0; k < (T * 32) / fps; k++) {
    const t = (k * fps) / 32;
    shen.solids = things.map((f) => f(t));
    shen.wishes.pace = pace * shen.fullPace;
    shen.wishes.turn = turn * shen.fullTurn;
    shen.wishes.reach =
      holds && t > 1.5 && t < 6 ? [{ limbs: [`feeler, ${side}`, `arm1, ${side}`, `arm2, ${side}`], around: shen.solids[0]! }] : undefined;
    const c = performance.now();
    try {
      shen.advance((S * fps) / 32);
    } catch (e) {
      bad++;
      told.push(`${n} ERROR at ${t.toFixed(2)} ${(e as Error).message.slice(0, 90)}`);
      break;
    }
    const ms = (performance.now() - c) / fps;
    sum += ms;
    steps++;
    if (ms > most) {
      most = ms;
      whenSlow = t;
    }
    if (detail && t >= detail[0]! && t < detail[1]!) {
      const kinds: Record<string, [number, number, number]> = {};
      for (const p of world.both) {
        const g = (kinds[name(p)] ??= [0, 9, 0]);
        if (p.had < p.near) {
          g[0]++;
          g[1] = Math.min(g[1], p.had / p.near);
          g[2] = Math.max(g[2], deepOf(p));
        }
      }
      const a = shen.swimmer.animal;
      console.log(
        t.toFixed(2),
        'ms',
        ms.toFixed(0),
        'tries',
        a.turns,
        'unfinished',
        a.unfinished,
        Object.entries(kinds)
          .filter(([, g]) => g[0])
          .map(([k, g]) => `${k} ${g[0]} near ${g[1].toFixed(2)} deep ${g[2].toFixed(0)}m`)
          .join('; '),
      );
    }
    if (k === 0) for (const key of world.through) inside.add(Math.floor(key / 8));
    for (const p of world.both) {
      const deep = deepOf(p),
        { which } = p.piece;
      if (k === 0 && deep > -5) inside.add(which);
      if (inside.has(which) || deep <= 0) continue;
      deepBy.set(speeds[which]!, Math.max(deepBy.get(speeds[which]!) ?? 0, deep));
      if (deep > deepest) {
        deepest = deep;
        when = t;
        who = `${name(p)}, thing at ${speeds[which]}`;
      }
    }
  }
  const beside = shen.swimmer.animal.unfinished;
  unfinished += beside;
  slow = Math.max(slow, most);
  if (talk || deepest > 5 || most > 100)
    told.push(
      `${n}: ${many} things, pace ${pace} turn ${turn}${holds ? ', holds' : ''}: deepest ${deepest.toFixed(1)} m (${who} at ${when.toFixed(1)}), unfinished ${beside}, slowest ${most.toFixed(0)} ms at ${whenSlow.toFixed(1)}`,
    );
}
console.log(
  `${first}..${first + count - 1}: errors ${bad}, unfinished ${unfinished} of ${steps}, slowest ${slow.toFixed(0)} ms, mean ${(sum / steps).toFixed(1)} ms, deepest by speed ${[
    ...deepBy,
  ]
    .sort((a, b) => a[0] - b[0])
    .map(([v, d]) => `${v}: ${d.toFixed(1)} m`)
    .join(', ')}`,
);
for (const x of told) console.log('  ', x);
