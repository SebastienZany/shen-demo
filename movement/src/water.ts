/**
 * Owns: what the water around him does by itself: its speed at any place and time, told by whoever makes the scene, and how
 *   fast a drop of it speeds up that passes there. For what speeds the water up pushes just as hard on flesh in its place:
 *   so somebody as heavy as water goes with a swell or a gust like the water itself.
 * Does not own: drag, friction and the water he takes along (fin.ts, trunk.ts, limb.ts).
 */
import type { Vec } from './vec.ts';

/** Speed of the water at a place of the world and at a time into `flow`; lengths and scaled s. */
export type FlowAt = (x: number, y: number, z: number, time: number, flow: Float64Array) => void;
/** The same for whoever uses him: it may also give the speed back. */
export type Current = (x: number, y: number, z: number, time: number, flow: Float64Array) => Vec | void;
export const STILL: FlowAt = (_x, _y, _z, _time, flow) => {
  flow.fill(0);
};

/** The water during one step. */
export class Around {
  /** At the place last asked for: speed at the end of the step, and how fast the drop that passes there speeds up in it. */
  readonly speed = new Float64Array(3);
  readonly gain = new Float64Array(3);
  private readonly later = new Float64Array(3);
  private readonly earlier = new Float64Array(3);
  private readonly flowAt: FlowAt;
  private readonly end: number;
  private readonly h: number;

  constructor(flowAt: FlowAt, end: number, h: number) {
    this.flowAt = flowAt;
    this.end = end;
    this.h = h;
  }

  ask(x: number, y: number, z: number): void {
    const { flowAt, end, h, speed, gain, later, earlier } = this;
    if (flowAt === STILL) return;
    flowAt(x, y, z, end, speed);
    const dx = (speed[0]! * h) / 2,
      dy = (speed[1]! * h) / 2,
      dz = (speed[2]! * h) / 2;
    flowAt(x + dx, y + dy, z + dz, end, later);
    flowAt(x - dx, y - dy, z - dz, end - h, earlier);
    for (let c = 0; c < 3; c++) gain[c] = (later[c]! - earlier[c]!) / h;
  }
}
