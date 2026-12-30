/**
 * Owns: putting everything that goes on from step to step into one row of numbers, and going back to it: to save a scene, to
 *   go back in a film, to try two ways on from the same moment.
 * Does not own: what has to be remembered: every part says that itself (`memory`).
 */
export interface Remembers {
  /** Lists and named numbers that the next step hangs on, always the same ones in the same order. */
  readonly memory: readonly (Float64Array | Record<string, number>)[];
}

export function remember(all: readonly Remembers[]): Float64Array {
  return Float64Array.from(
    all.flatMap(({ memory }) => memory.flatMap((one) => (one instanceof Float64Array ? [...one] : Object.values(one)))),
  );
}

export function recall(all: readonly Remembers[], row: Float64Array): void {
  const long = all.reduce(
    (sum, { memory }) => sum + memory.reduce((n, one) => n + (one instanceof Float64Array ? one.length : Object.keys(one).length), 0),
    0,
  );
  if (row.length !== long) throw new RangeError(`He remembers ${long} numbers; handed in were ${row.length}`);
  let at = 0;
  for (const { memory } of all)
    for (const one of memory) {
      if (one instanceof Float64Array) {
        one.set(row.subarray(at, at + one.length));
        at += one.length;
      } else for (const name of Object.keys(one)) one[name] = row[at++]!;
    }
}
