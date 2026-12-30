/**
 * Owns: the numbers of a flight: what passes through what, how far the skin is stretched, how the rim swings beside a living one.
 * Run: node tools/check.ts FLIGHT FROM_BEAT TO_BEAT EVERY   Living (New England Aquarium): 0.16 to 0.28 high, falls 0.08 to 0.16, climbs 0.4 to 0.5 of a beat
 */
import { NEIGHBORS_M } from '../measure/posed.ts';
import { Flight } from './flight.ts';
const [file, from, to, every] = process.argv.slice(2).map((x, i) => (i ? Number(x) : x)) as [string, number, number, number],
  flight = new Flight(file),
  { posed, fin } = flight,
  /** So many m of the root from the first ray to the last one. */
  lengthM = fin.endM + fin.beginM;
let poses = 0,
  bad = 0,
  folds = 0,
  mostFolds = 0,
  longest = 1;
const where = new Map<string, number>(),
  over = [0, 0];
for (let beat = from; beat < to; beat += every, poses++) {
  flight.layAt(beat);
  const hits = posed.crossed(),
    through = hits.filter((hit) => !hit.fold);
  if (through.length) bad++;
  for (const { a, b, fold } of hits) {
    const pair = `${fold ? 'fold: ' : ''}${[posed.partOf(a), posed.partOf(b)].sort().join(' through ')}`;
    where.set(pair, (where.get(pair) ?? 0) + 1);
  }
  if (hits.length > through.length) folds++;
  mostFolds = Math.max(mostFolds, hits.length - through.length);
  if (poses % 4 === 0) {
    let two = 0,
      half = 0;
    for (let t = 0; t < posed.isMoved.length; t++)
      if (posed.isMoved[t]) {
        const [long] = posed.stretch(t);
        longest = Math.max(longest, long);
        if (long > 2) two++;
        if (long > 1.5) half++;
      }
    over[0] = Math.max(over[0]!, half);
    over[1] = Math.max(over[1]!, two);
  }
}
console.log(
  `${flight.name}: ${poses} poses, something through something in ${bad}, small folds of skin onto itself (carved within ${NEIGHBORS_M} m) in ${folds}, at most ${mostFolds} pairs of triangles; triangles over 1.5 times as long at most ${over[0]}, over 2: ${over[1]}, longest ${longest.toFixed(1)}`,
);
for (const [pair, count] of [...where].sort((a, b) => b[1] - a[1]).slice(0, 12))
  console.log(`  ${pair}: ${count} pairs of triangles in all`);
const PER = 32,
  rims = Array.from({ length: Math.floor((to - from) * PER) }, (_, n) => flight.rimAt(from + n / PER)),
  /** Shares of the way from the neck to the tail. */
  SHARES = [0.2, 0.35, 0.5, 0.65, 0.8, 0.95];
for (const side of ['left', 'right']) {
  const cells = SHARES.map((share) => {
    const s = side === 'left' ? share * fin.tailM : lengthM - share * (lengthM - fin.tailM),
      i = Math.round((s - fin.grid.s0) / fin.grid.ds),
      line = rims.map((rim) => rim[i]!),
      half = Math.round(PER * 0.3),
      turns: { at: number; y: number; up: boolean }[] = [];
    line.forEach((y, n) => {
      const near = line.slice(Math.max(0, n - half), n + half + 1),
        up = y === Math.max(...near),
        down = y === Math.min(...near);
      if (n > half && n < line.length - half && (up || down) && turns.at(-1)?.up !== up) turns.push({ at: n, y, up });
    });
    let tall = 0;
    const took: [number[], number[]] = [[], []];
    for (let n = 0; n + 1 < turns.length; n++) {
      const a = turns[n]!,
        b = turns[n + 1]!,
        cross = (part: number): number => {
          const level = a.y + part * (b.y - a.y);
          for (let j = a.at; j < b.at; j++)
            if ((line[j]! - level) * (line[j + 1]! - level) <= 0) return j + (level - line[j]!) / (line[j + 1]! - line[j]! || 1);
          return b.at;
        };
      tall += Math.abs(a.y - b.y) / (turns.length - 1);
      took[a.up ? 0 : 1].push((cross(0.9) - cross(0.1)) / PER);
    }
    const mean = (list: number[]): string => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(2);
    return `${share}: ${(tall / fin.tailM).toFixed(3)} ${mean(took[0])}/${mean(took[1])}`;
  });
  console.log(`  ${side}: high, falls/climbs at ${cells.join('   ')}`);
}
