/**
 * Owns: how two nerves lead one fin. The fin runs round him from neck to neck; the nerve of each side leads its half and
 *   somewhat beyond the tail. There what the two say is mixed, more of each the nearer its own side is: so the tail swings with
 *   both, straight up and down when they beat alike, and a little aside when they do not, and no ripple ever comes to an end.
 *   As long as both ripples run the same way they beat equally fast, as fast as the side that has more to do: he turns by how
 *   high they stand. Else they would get out of step in every turn and cancel each other out at the tail.
 * Does not own: the ripple of a side (nerve.ts), the flesh that follows (fin.ts).
 */
import { BEYOND, type Nerve, type Stands } from './nerve.ts';
import { smooth } from './vec.ts';

/** What one side has to say about a place of the fin: how much of the whole, and where that place lies for it (0 its neck, 1 the tail). */
interface Say {
  readonly much: number;
  readonly at: number;
}

export class Hem {
  /** Of the left and of the right side. */
  readonly nerves: readonly [Nerve, Nerve];
  /** Where the fin lies straight behind him, as a share of the way from the neck on his left to the one on his right. */
  private readonly tail: number;

  constructor(nerves: readonly [Nerve, Nerve], tail: number) {
    this.nerves = nerves;
    this.tail = tail;
  }

  /** `beats`: how much of a beat passes in this step at full drive; `drives`: how hard each side beats, -1 back .. 1 ahead. */
  step(beats: number, drives: readonly [number, number]): void {
    const [left, right] = this.nerves,
      joins = [left.towards(right), right.towards(left)] as const,
      hard = drives.map(Math.abs) as [number, number],
      together = left.wayFor(drives[0]) === right.wayFor(drives[1]);
    this.nerves.forEach((nerve, k) => {
      nerve.step(beats, drives[k]!, together ? Math.max(...hard) : hard[k]!, joins[k]!);
    });
  }

  /** The shape wished at a place of the fin, 0 to 1: how the ray stands over its middle, and how much its rim curls up from there, rad. `behind`: see nerve.ts. */
  shapeAt(along: number, behind = 0): readonly [number, number] {
    let [rise, curl] = [0, 0];
    this.sayAt(along).forEach(({ much, at }, k) => {
      if (!much) return;
      const [r, c] = this.nerves[k]!.shapeAt(at, behind);
      rise += much * r;
      curl += much * c;
    });
    return [rise, curl];
  }

  /** How far the fin reaches out there: the logarithm of how many times its relaxed width. */
  reachAt(along: number): number {
    return this.sayAt(along).reduce((sum, { much, at }, k) => (much ? sum + much * this.nerves[k]!.reachAt(at) : sum), 0);
  }

  /** The shape in which he was stood up is a moment of a movement: the ripples of both sides go on from where they are in it. */
  goOnFrom({ along, over, says }: Stands): void {
    const places = Array.from(along, (x) => this.sayAt(x));
    this.nerves.forEach((nerve, k) => {
      const own = [...places.keys()].filter((q) => places[q]![k]!.much > 0);
      // from its neck to the tail
      if (k) own.reverse();
      nerve.goOnFrom({
        along: own.map((q) => places[q]![k]!.at),
        over: own.map((q) => over[q]!),
        says: own.map((q) => says[q]! * places[q]![k]!.much),
      });
    });
  }

  private sayAt(along: number): readonly [Say, Say] {
    const { tail } = this,
      [from, to] = [1 - (1 - tail) * (1 + BEYOND), tail * (1 + BEYOND)],
      right = smooth((along - from) / (to - from));
    return [
      { much: 1 - right, at: along / tail },
      { much: right, at: (1 - along) / (1 - tail) },
    ];
  }
}
