/**
 * Owns: the drag of a rippling fin against published flow: mean push ahead of a ribbon fin held still in still water, rays
 *   swinging as theta = A sin(2 pi (z / wave - f t)). Shirgaonkar, Curet, Patankar, MacIver 2008 (J. Exp. Biol. 211, 3490),
 *   direct flow simulation: F = 86.03 rho f^2 A^3.5 L^4 (h / L)^3.9 (1 - exp(-(L / wave) / 0.6)).
 *   Here: every piece of the sheet is pushed by C / 2 rho |c| c along its normal, c its speed through the water. Which C gives their force?
 * Run: node tools/ribbon.ts
 */
const push = (A: number, wave: number, h: number, L: number): number => {
  // for C = 1, f = 1, rho = 1
  const nz = 160,
    nr = 12,
    nt = 48;
  let sum = 0;
  for (let t = 0; t < nt; t++)
    for (let i = 0; i < nz; i++) {
      const z = ((i + 0.5) / nz) * L,
        phase = 2 * Math.PI * (z / wave - t / nt),
        th = A * Math.sin(phase),
        rate = -2 * Math.PI * A * Math.cos(phase),
        along = ((2 * Math.PI) / wave) * A * Math.cos(phase);
      for (let j = 0; j < nr; j++) {
        const r = ((j + 0.5) / nr) * h, // ray (cos, sin, 0); run (-r sin th along, r cos th along, 1); normal = run x ray, not of length one
          run = [-r * Math.sin(th) * along, r * Math.cos(th) * along, 1],
          ray = [Math.cos(th), Math.sin(th), 0],
          n = [run[1]! * ray[2]! - run[2]! * ray[1]!, run[2]! * ray[0]! - run[0]! * ray[2]!, run[0]! * ray[1]! - run[1]! * ray[0]!],
          size = Math.hypot(...n),
          c = (-r * Math.sin(th) * rate * n[0]! + r * Math.cos(th) * rate * n[1]!) / size;
        sum += (((-Math.abs(c) * c) / 2) * n[2]! * (h / nr) * (L / nz)) / nt;
      }
    }
  return sum;
};
const published = (A: number, wave: number, h: number, L: number): number =>
  86.03 * A ** 3.5 * L ** 4 * (h / L) ** 3.9 * (1 - Math.exp(-L / wave / 0.6));
console.log('their fin: L 0.1 m, h 0.01 m; C that gives the published force, by swing (deg) and number of waves:');
for (const deg of [15, 20, 25, 30, 40, 50, 60, 70])
  console.log(
    `${deg}:`.padEnd(5),
    [1, 1.5, 2, 3]
      .map((n) => `${n} waves ${Math.abs(published(deg / 57.3, 0.1 / n, 0.01, 0.1) / push(deg / 57.3, 0.1 / n, 0.01, 0.1)).toFixed(2)}`)
      .join('   '),
  );
console.log(
  'his fin: h / L 0.085, 2 waves:',
  [30, 45, 60, 70, 80]
    .map((deg) => `${deg}: ${Math.abs(published(deg / 57.3, 0.05, 0.0085, 0.1) / push(deg / 57.3, 0.05, 0.0085, 0.1)).toFixed(2)}`)
    .join('   '),
);
