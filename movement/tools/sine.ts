/**
 * Owns: how much of his fin's ripple is a travelling sine, on each side from the neck to the tail. For every place along the fin the height of the rim over a stretch
 *   of beats is told by its mean, its first swing (once a beat) and what is left; and the first swings of all places by how
 *   evenly their height and their delay change along the fin.
 *   How long his beat really takes is found first: at less than full drive he beats slower.
 * Run: node tools/sine.ts FLIGHT FROM BEATS   (from a flight whose beats do not differ)
 */
import { Flight } from './flight.ts';
const [file, from = '16', beats = '4'] = process.argv.slice(2),
  flight = new Flight(file!),
  { fin } = flight,
  /** So many m of the root from the first ray to the last one. */
  lengthM = fin.endM + fin.beginM,
  PER = 48;
/** The ray at a place on one side, m from its neck. */
const rayAt = (k: number, m: number): number => Math.round(((k ? lengthM - m : m) - fin.grid.s0) / fin.grid.ds);
/** Length of a beat on side k: that of the swing which moves the middle of its rim most. */
function beatOf(k: number): number {
  const i = rayAt(k, 0.5 * fin.tailM),
    span = Number(beats) + 1,
    line = Array.from({ length: Math.floor(span * PER) }, (_, n) => flight.rimAt(Number(from) + n / PER)[i]!);
  let best = 1,
    most = 0;
  for (let long = 0.8; long < 2.5; long += 0.004) {
    const n = Math.floor(span / long) * long * PER,
      mean = line.slice(0, Math.floor(n)).reduce((a, b) => a + b, 0) / Math.floor(n);
    let c = 0,
      d = 0;
    for (let j = 0; j < Math.floor(n); j++) {
      c += (line[j]! - mean) * Math.cos((2 * Math.PI * j) / PER / long);
      d += (line[j]! - mean) * Math.sin((2 * Math.PI * j) / PER / long);
    }
    const strong = Math.hypot(c, d) / n;
    if (strong > most) {
      most = strong;
      best = long;
    }
  }
  return best;
}
for (const k of [0, 1]) {
  const long = beatOf(k),
    count = Math.floor(Number(beats) / long) * PER;
  const rims = Array.from({ length: count }, (_, n) => flight.rimAt(Number(from) + (n / PER) * long)),
    /** From the neck to the tail, m. */
    longM = k ? lengthM - fin.tailM : fin.tailM,
    rows: { s: number; high: number; phase: number; sine: number; steep: number }[] = [];
  for (let s = 0; s < longM; s += fin.grid.ds) {
    const i = rayAt(k, s);
    const line = rims.map((r) => r[i]!),
      mean = line.reduce((a, b) => a + b, 0) / count;
    let c = 0,
      d = 0,
      all = 0,
      up = 0,
      down = 0;
    line.forEach((y, n) => {
      const a = (2 * Math.PI * n) / PER;
      c += ((y - mean) * Math.cos(a) * 2) / count;
      d += ((y - mean) * Math.sin(a) * 2) / count;
      all += (y - mean) ** 2 / count;
      const v = y - line[(n + count - 1) % count]!;
      if (n) {
        up = Math.max(up, v);
        down = Math.max(down, -v);
      }
    });
    rows.push({
      s,
      high: Math.hypot(c, d),
      phase: Math.atan2(d, c),
      sine: (c * c + d * d) / 2 / all,
      steep: (Math.max(up, down) * PER) / 2 / Math.PI / Math.hypot(c, d),
    });
  }
  for (let i = 1; i < rows.length; i++) while (rows[i]!.phase - rows[i - 1]!.phase < -Math.PI) rows[i]!.phase += 2 * Math.PI;
  for (let i = 1; i < rows.length; i++) while (rows[i]!.phase - rows[i - 1]!.phase > Math.PI) rows[i]!.phase -= 2 * Math.PI;
  // a straight line through the delays, weighted by height
  let w = 0,
    x = 0,
    y = 0,
    xx = 0,
    xy = 0;
  for (const r of rows) {
    const h = r.high ** 2;
    w += h;
    x += h * r.s;
    y += h * r.phase;
    xx += h * r.s * r.s;
    xy += h * r.s * r.phase;
  }
  const lag = (w * xy - x * y) / (w * xx - x * x),
    begin = (y - lag * x) / w,
    off = Math.sqrt(rows.reduce((sum, r) => sum + r.high ** 2 * (r.phase - begin - lag * r.s) ** 2, 0) / w) / 2 / Math.PI;
  // of all movement of the rim: the share that one even travelling sine (straight delay, heights as they are) explains
  let all = 0,
    left = 0;
  rows.forEach((r, i) => {
    const n0 = rayAt(k, r.s),
      line = rims.map((q) => q[n0]!),
      mean = line.reduce((a, b) => a + b, 0) / count;
    line.forEach((v, n) => {
      const sine = r.high * Math.cos((2 * Math.PI * n) / PER - begin - lag * r.s);
      all += (v - mean) ** 2;
      left += (v - mean - sine) ** 2;
    });
    void i;
  });
  console.log(
    `${flight.name} ${k ? 'right' : 'left'}: a beat takes ${long.toFixed(2)}; ${((Math.abs(lag) * longM) / 2 / Math.PI).toFixed(2)} waves on that side, delay uneven by ${off.toFixed(3)} beat; one even travelling sine explains ${(100 * (1 - left / all)).toFixed(0)} % of the movement`,
  );
  console.log(
    `   place   ${rows
      .filter((_, i) => i % 10 === 0)
      .map((r) => (r.s / longM).toFixed(2).padStart(5))
      .join('')}\n   height m${rows
      .filter((_, i) => i % 10 === 0)
      .map((r) => r.high.toFixed(0).padStart(5))
      .join('')}\n   sine %  ${rows
      .filter((_, i) => i % 10 === 0)
      .map((r) => (100 * r.sine).toFixed(0).padStart(5))
      .join('')}\n   steep   ${rows
      .filter((_, i) => i % 10 === 0)
      .map((r) => r.steep.toFixed(1).padStart(5))
      .join('')}   (1 = a sine)`,
  );
}
